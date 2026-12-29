import type { RefObject } from "react";
import type { RegisteredRouter } from "@tanstack/react-router";
import { isScrollIntent } from "@/lib/dossier-anchor-frame";
import { readMapQuery, validateMapSearch, type MapKind } from "@/lib/world-map-data";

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

type ReadingJump = {
  key: string;
  href: string;
  opener: WeakRef<HTMLElement>;
  target: string;
  position?: { y: number; width: number; keyboard: boolean };
};

type Visit = {
  href: string;
  graph: MapSnapshot;
  jump?: { key: string; index: number };
  reading?: ReadingJump;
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

// The same person can be listed in several eras. Keep the exact keyboard
// opener without retaining a removed timeline or matching a different copy.
function rememberButton(key: string | undefined, href: string, search: string) {
  const button = document.activeElement;
  if (
    !key ||
    !button?.matches(
      ".wm-chrono-presets > button:focus-visible, .wm-timeline-node:focus-visible",
    ) ||
    !(button instanceof HTMLButtonElement)
  )
    return;
  const params = new URLSearchParams(search);
  if (params.get("view") !== "timeline" || params.get("node") !== button.value) return;
  const target = button.matches(".wm-timeline-node")
    ? "wm-selected-record"
    : button.getAttribute("formaction")?.split("#")[1];
  if (target) return { key, href, opener: new WeakRef(button), target };
}

function readingBlocked() {
  return (
    document.hidden ||
    document.documentElement.matches(
      "[data-loading],[data-route-cover],[data-side-menu-open],[data-dialog-open],[data-rail-lock]",
    )
  );
}

function pageTimeline(link: HTMLElement) {
  const panel = link.closest(".wm-timeline");
  return (
    panel &&
    (window.visualViewport?.scale ?? 1) === 1 &&
    window.getComputedStyle(panel).overflowY === "visible"
  );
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
  // Native fragment navigation may scroll before WebKit notifies history.
  // Measure only an actual activation on the document-scrolling timeline.
  let arrival:
    | {
        key: string;
        source: Element;
        target?: HTMLElement | string | null;
        position?: ReadingJump["position"];
        departureY?: number;
      }
    | undefined;
  let anchor: ReadingJump | undefined;
  let readingInterrupted = false;
  let input: { key: string; release: () => void } | undefined;
  const stopInput = () => {
    input?.release();
    input = undefined;
  };
  const interruptReading = () => {
    readingInterrupted = true;
    if (arrival?.target) arrival = undefined;
    stopInput();
  };
  const watchInput = (key: string) => {
    const types = ["pointerdown", "touchstart", "touchmove", "wheel", "keydown"];
    const handleInput = (event: Event) => {
      if (isScrollIntent(event)) interruptReading();
    };
    const options = { capture: true, passive: true };
    for (const type of types) window.addEventListener(type, handleInput, options);
    input = {
      key,
      release() {
        for (const type of types) window.removeEventListener(type, handleInput, options);
      },
    };
  };
  const noteAnchor = (event: MouseEvent) => {
    anchor = undefined;
    if (input) interruptReading();
    else if (arrival?.target) arrival = undefined;
    const key = previous.state.__TSR_key;
    if (
      !key ||
      !event.isTrusted ||
      event.defaultPrevented ||
      event.button ||
      event.ctrlKey ||
      event.altKey ||
      event.metaKey ||
      event.shiftKey ||
      !(event.target instanceof Element)
    )
      return;
    const link = event.target.closest<HTMLAnchorElement>(
      '.wm-timeline-nav > a[href^="#era-"], .wm-timeline-up[href="#wm-timeline-title"]',
    );
    const hash = link?.getAttribute("href");
    if (
      !link ||
      !hash ||
      hash.length < 2 ||
      hash === previous.hash ||
      (link.target && link.target !== "_self") ||
      link.hasAttribute("download") ||
      readingBlocked() ||
      !pageTimeline(link)
    )
      return;
    anchor = {
      key,
      href: previous.href.split("#")[0] + hash,
      opener: new WeakRef(link),
      target: hash.slice(1),
      position: {
        y: window.scrollY,
        width: window.innerWidth,
        keyboard:
          event.detail === 0 && link === document.activeElement && link.matches(":focus-visible"),
      },
    };
  };
  window.addEventListener("click", noteAnchor);
  const leave = () => {
    if (input) interruptReading();
    anchor = undefined;
    arrival = undefined;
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
  const stopHistory = router.history.subscribe(({ action, location }) => {
    const from = previous;
    const pressed = anchor;
    anchor = undefined;
    const replaced = edit;
    previous = location;
    stopInput();
    readingInterrupted = false;
    restore = undefined;
    arrival = undefined;
    edit = undefined;
    if (from.pathname !== "/world-map") return;
    const key = from.state.__TSR_key;
    const destination = location.state.__TSR_key;
    const resolved = router.state.resolvedLocation?.state.__TSR_key;
    const committed = key === resolved;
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
      // Navigation state still applies even if a later gesture takes over
      // document scroll or focus before the route is ready to render.
      if (restore && destination && resolved) {
        const departing = visits.get(resolved);
        if (restore.visit?.reading?.key === resolved || departing?.reading?.key === destination)
          watchInput(destination);
      }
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
    const prior = visits.get(key);
    let reading = prior?.href === from.href ? prior.reading : undefined;
    if (
      pressed?.key === key &&
      destination &&
      destination !== key &&
      pressed.href === location.href
    )
      reading = { ...pressed, key: destination };
    else if (action.type === "PUSH")
      reading = rememberButton(destination, location.href, location.search);
    visits.delete(key);
    visits.set(key, {
      reading,
      href: from.href,
      graph: snapshot,
      jump: reading?.key === destination ? undefined : rememberJump(destination, location.hash),
    });
    if (visits.size > 64) visits.delete(visits.keys().next().value!);
  });

  // Only apply a traversal that actually commits. Capture keyboard ownership
  // before a disappearing node or pager can drop focus to the document body.
  const stopRestore = router.subscribe("onBeforeRouteMount", ({ fromLocation, toLocation }) => {
    if (!restore || restore.key !== toLocation.state.__TSR_key) return;
    const { key, visit } = restore;
    restore = undefined;
    // A rebuilt document receives the router's raw search values. Match the
    // route's numeric query conversion before comparing the saved page.
    const search: Record<string, unknown> = toLocation.search;
    const snapshot = visit?.graph ?? returnedPosition(key, validateMapSearch({
      ...search, q: readMapQuery(search.q),
    }));
    if (!snapshot) return;
    const source = document.activeElement;
    const from = fromLocation?.state.__TSR_key;
    const departing = from ? visits.get(from) : undefined;
    const back = visit?.reading;
    const forward = departing?.reading;
    const redo = forward && forward.key === key && forward.href === visit?.href;
    if (!readingInterrupted && back && back.key === from && back.href === departing?.href && source) {
      const target = back.opener.deref();
      // A tap can leave focus on the body. It owns an offset, not focus.
      if (
        back.position &&
        (source.id === back.target ||
          source === document.body ||
          source === document.documentElement ||
          source === target)
      )
        arrival = { key, source, target, position: back.position, departureY: window.scrollY };
      else if (!back.position && source.id === back.target && source.matches(":focus-visible"))
        arrival = { key, source, target };
    }
    if (source?.matches(":focus-visible")) {
      if (
        !readingInterrupted &&
        redo &&
        forward.position?.keyboard !== false &&
        source === forward.opener.deref()
      ) {
        // The destination era may not exist until React mounts the timeline.
        arrival = { key, source, target: forward.target };
      }
      if (svgRef.current?.parentElement?.contains(source)) {
        graphFocus.current = source;
        arrival = { key, source };
      }
      if (
        !readingInterrupted &&
        !redo &&
        !arrival?.target &&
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
        if (target || source.matches(".wm-search input")) arrival = { key, source, target };
      }
    }
    apply(snapshot);
  });

  const stopResolved = router.subscribe("onResolved", ({ toLocation }) => {
    const pending = input;
    if (!pending || pending.key !== toLocation.state.__TSR_key) return;
    // The router emits onRendered in this batch if React acknowledged the commit.
    queueMicrotask(() => {
      if (input !== pending) return;
      if (arrival?.key === pending.key) arrival = undefined;
      interruptReading();
    });
  });

  // TanStack restores document scroll after layout. Leave a later input alone.
  const stopScroll = router.subscribe("onRendered", ({ toLocation }) => {
    if (input?.key === toLocation.state.__TSR_key) stopInput();
    if (!arrival || arrival.key !== toLocation.state.__TSR_key) return;
    const { source, position, departureY } = arrival;
    const target =
      typeof arrival.target === "string" ? document.getElementById(arrival.target) : arrival.target;
    arrival = undefined;
    const active = document.activeElement;
    if (target && readingBlocked()) return;
    if (position) {
      if (
        !target ||
        source !== active ||
        position.width !== window.innerWidth ||
        !pageTimeline(target) ||
        !target.getClientRects().length
      )
        return;
      // Keep a native restoration and any newer scroll. Correct only a visit
      // still stuck at the outgoing offset with its opener entirely offscreen.
      const rect = target.getBoundingClientRect();
      if (rect.bottom <= 0 || rect.top >= window.innerHeight) {
        if (window.scrollY !== departureY) return;
        if (window.scrollY !== position.y)
          window.scrollTo({ top: position.y, behavior: "instant" });
      }
      if (position.keyboard && source.matches(":focus-visible"))
        target.focus({ preventScroll: true });
      return;
    }
    // Leaving the timeline removes the focused era, dropping focus to body.
    // Only its original, still-mounted preset may reclaim that lost focus.
    const removedEra =
      active === document.body &&
      !source.isConnected &&
      target instanceof HTMLButtonElement &&
      target.matches(".wm-chrono-presets > button");
    if (target && (source === active || removedEra) && target.getClientRects().length) {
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
    stopInput();
    window.removeEventListener("click", noteAnchor);
    window.removeEventListener("pagehide", leave);
    stopHistory();
    stopRestore();
    stopResolved();
    stopScroll();
  };
}
