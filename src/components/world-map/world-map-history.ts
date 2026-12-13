import type { RefObject } from "react";
import type { RegisteredRouter } from "@tanstack/react-router";
import { validateMapSearch, type MapKind } from "@/lib/world-map-data";

export type MapView = { x: number; y: number; zoom: number };
export type MapSnapshot = {
  node: string;
  q: string;
  kind: MapKind | "all";
  view: MapView;
  page: number;
  size: { width: number; height: number };
  recordOrigin: { node: string; occurrence: number };
};

type Visit = {
  href: string;
  graph: MapSnapshot;
  jump?: { key: string; index: number };
};

// Leaving via WORLD unmounts the component. Keep visits local to the router
// and only for the lifetime of this document. Identical URLs can be distinct.
const byRouter = new WeakMap<RegisteredRouter, Map<string, Visit>>();

// A source or evidence link can load another document. Attach only the reading
// position to the existing entry. Its URL remains the authority for the query,
// filters, display mode and selected record. No new navigation or storage key.
function savePosition(key: string, graph: MapSnapshot) {
  const state = window.history.state;
  if (state?.__TSR_key !== key) return;
  const { page, size, view, recordOrigin, node } = graph;
  const occurrence = recordOrigin.node === node ? recordOrigin.occurrence : 0;
  const changed = page || occurrence || view.zoom !== 1 || view.x || view.y;
  if (!changed && !state.worldMapPosition) return;
  const worldMapPosition = changed ? { key, page, size, view, occurrence } : undefined;
  try {
    History.prototype.replaceState.call(window.history, { ...state, worldMapPosition }, "");
  } catch {
    // Some browsers have already deactivated the document at pagehide.
  }
}

function returnedPosition(
  key: string,
  selection: Pick<MapSnapshot, "node" | "q" | "kind">,
  initial = false,
): MapSnapshot | undefined {
  const saved = window.history.state?.worldMapPosition;
  if (!saved || saved.key !== key || window.history.state.__TSR_key !== key) return;
  if (initial) {
    const [navigation] = performance.getEntriesByType(
      "navigation",
    ) as PerformanceNavigationTiming[];
    if (navigation?.type !== "back_forward") return;
  }
  const { view, page, size, occurrence } = saved;
  if (
    !Number.isSafeInteger(page) ||
    page < 0 ||
    !Number.isSafeInteger(occurrence) ||
    occurrence < 0 ||
    !Number.isFinite(view?.x) ||
    !Number.isFinite(view?.y) ||
    !Number.isFinite(view?.zoom) ||
    view.zoom < 0.45 ||
    view.zoom > 2 ||
    !Number.isFinite(size?.width) ||
    !Number.isFinite(size?.height)
  )
    return;
  return { ...selection, view, page, size, recordOrigin: { node: selection.node, occurrence } };
}

const jumpLinks = () => [...document.querySelectorAll<HTMLAnchorElement>('.wm-page a[href^="#"]')];

// A filtered phone layout has two anchors to the same detail panel. Remember
// the exact opener without keeping DOM nodes alive in the history cache.
function rememberJump(key: string | undefined, hash: string) {
  const active = document.activeElement;
  if (
    !key ||
    !hash ||
    !(active instanceof HTMLAnchorElement) ||
    active.getAttribute("href") !== hash
  )
    return;
  const index = jumpLinks().indexOf(active);
  return index < 0 ? undefined : { key, index };
}

function jumpTarget(
  active: Element,
  jump: Visit["jump"],
  fromKey: string | undefined,
  fromHash: string,
  toHash: string,
) {
  if (jump && jump.key === fromKey && document.getElementById(fromHash)?.contains(active)) {
    const link = jumpLinks()[jump.index];
    if (link?.getAttribute("href") === "#" + fromHash) return link;
  }
  if (toHash && active.getAttribute("href") === "#" + toHash && active.closest(".wm-page"))
    return document.getElementById(toHash);
}

type Controls = {
  graph: RefObject<MapSnapshot>;
  svgRef: RefObject<SVGSVGElement | null>;
  graphFocus: RefObject<Element | null>;
  pendingQuery: () => string | undefined;
  cancelRequests: () => void;
  apply: (graph: MapSnapshot) => void;
};

export function watchMapHistory(router: RegisteredRouter, controls: Controls) {
  const { graph, svgRef, graphFocus, apply } = controls;
  const visits = byRouter.get(router) ?? new Map<string, Visit>();
  byRouter.set(router, visits);
  let previous = router.history.location;
  const initialKey = previous.state.__TSR_key;
  if (initialKey && previous.pathname === "/world-map") {
    const visit = visits.get(initialKey);
    const saved =
      visit?.href === previous.href
        ? visit.graph
        : returnedPosition(initialKey, graph.current, true);
    if (saved) apply(saved);
  }
  const leave = () => {
    const key = previous.state.__TSR_key;
    if (
      previous.pathname === "/world-map" &&
      key &&
      key === router.state.resolvedLocation?.state.__TSR_key
    )
      savePosition(key, graph.current);
  };
  window.addEventListener("pagehide", leave);

  let restore: { key: string; visit?: Visit } | undefined;
  let edit: { key: string; q: string } | undefined;
  let keyboard: { key: string; source: Element; target?: HTMLElement | null } | undefined;
  const stopHistory = router.history.subscribe(({ action, location }) => {
    const from = previous;
    const replaced = edit;
    previous = location;
    restore = undefined;
    keyboard = undefined;
    edit = undefined;
    if (from.pathname !== "/world-map") return;
    const key = from.state.__TSR_key;
    const destination = location.state.__TSR_key;
    const committed = key === router.state.resolvedLocation?.state.__TSR_key;
    if (action.type === "REPLACE") {
      // An IME confirmation can be followed by a push or Back before React renders.
      // Only a chain of our own edits may inherit the committed camera.
      if (key) visits.delete(key);
      const q = controls.pendingQuery();
      if (destination && q !== undefined && (committed || key === replaced?.key))
        edit = { key: destination, q };
      return;
    }
    if (action.type !== "PUSH" && location.pathname === "/world-map") {
      controls.cancelRequests();
      const visit = destination && visits.get(destination);
      if (destination && visit && visit.href === location.href)
        restore = { key: destination, visit };
      // After a document rebuild, earlier entries are absent from this
      // router's cache. A real traversal can still restore their own state.
      else if (destination && !visit && window.history.state?.worldMapPosition?.key === destination)
        restore = { key: destination };
    }
    if (!key) return;
    let snapshot = graph.current;
    if (!committed) {
      // Back can leave the just-replaced entry before the router commits it.
      // Forward still needs that entry's view. Never copy a stale navigation.
      if (replaced?.key !== key) return;
      if (snapshot.q !== replaced.q) snapshot = { ...snapshot, q: replaced.q, page: 0 };
    }
    // The native push is queued. Update only the departing entry while
    // it is still current, including a position reset since the last return.
    if (action.type === "PUSH") savePosition(key, snapshot);
    visits.delete(key);
    visits.set(key, {
      href: from.href,
      graph: snapshot,
      jump: rememberJump(destination, location.hash),
    });
    if (visits.size > 64) visits.delete(visits.keys().next().value!);
  });

  // Only apply a traversal that actually commits. Capture keyboard ownership
  // before a disappearing node or pager can drop focus to the document body.
  const stopRestore = router.subscribe("onBeforeRouteMount", ({ fromLocation, toLocation }) => {
    if (!restore || restore.key !== toLocation.state.__TSR_key) return;
    const { key, visit } = restore;
    restore = undefined;
    const snapshot = visit?.graph ?? returnedPosition(key, validateMapSearch(toLocation.search));
    if (!snapshot) return;
    const source = document.activeElement;
    if (source?.matches(":focus-visible")) {
      if (svgRef.current?.parentElement?.contains(source)) {
        graphFocus.current = source;
        keyboard = { key, source };
      }
      if (
        fromLocation &&
        fromLocation.searchStr === toLocation.searchStr &&
        fromLocation.hash !== toLocation.hash
      ) {
        const target = jumpTarget(
          source,
          visit?.jump,
          fromLocation.state.__TSR_key,
          fromLocation.hash,
          toLocation.hash,
        );
        if (target || source.matches(".wm-search input")) keyboard = { key, source, target };
      }
    }
    apply(snapshot);
  });

  // TanStack restores document scroll after layout. Leave a later input alone.
  const stopScroll = router.subscribe("onRendered", ({ toLocation }) => {
    if (!keyboard || keyboard.key !== toLocation.state.__TSR_key) return;
    const { source, target } = keyboard;
    keyboard = undefined;
    const active = document.activeElement;
    if (target && source === active && target.getClientRects().length) {
      target.focus({ preventScroll: true });
      if (target instanceof HTMLAnchorElement)
        target.scrollIntoView({ block: "nearest", inline: "nearest" });
      return;
    }
    if (!active?.matches(":focus-visible")) return;
    const node = active.matches(".wm-node") && svgRef.current?.contains(active);
    if (!node && !(source === active && active.matches(".wm-search input"))) return;
    const box = active.getBoundingClientRect();
    if (box.top < 0 || box.bottom > window.innerHeight)
      active.scrollIntoView({ block: "nearest", inline: "nearest" });
  });
  return () => {
    window.removeEventListener("pagehide", leave);
    stopHistory();
    stopRestore();
    stopScroll();
  };
}
