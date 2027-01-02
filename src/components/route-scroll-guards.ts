import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  useElementScrollRestoration,
  useRouter,
  useRouterState,
  type RegisteredRouter,
} from "@tanstack/react-router";
import { settleArrivalsOnScroll } from "@/lib/dossier-arrival-follow";
import { preserveInitialHashScroll } from "@/lib/route-initial-hash-scroll.js";
import { isScrollIntent, scheduleDossierFrame, SCROLL_KEYS } from "@/lib/dossier-anchor-frame";
import { isWorldReadingSection } from "@/lib/world-reading-section";
import { isFinalStageRecord } from "@/lib/sweet-war";
import { parseDreamReaderHash } from "@/lib/dream-reader-hash.js";
import {
  holdsReturnedFoot,
  pauseScrollAnchoring,
  reloadedPlace,
  watchReturnedPages,
} from "@/lib/route-return-position";
import { readRiderReturn, retireUnrelatedRiderReturn } from "./world/rider-return-state";

// Capture the initiating card even if this is the first press and its
// transition controller has yet to arrive.
// The press that started a route change: the card it lands on is where the
// shutter closes. Read once, within the slide control's completion delay.
// Held weakly (audit #31): a page left without a guarded transition (Back, a
// plain link, router navigation) never takes its press, and a strong hold
// kept that whole removed page — /rexonance-saga's canvases and all — alive.
let lastPress: { target: WeakRef<Element>; at: number } | null = null;
const PRESS_WINDOW_MS = 1400;

function notePress(event: Event) {
  if (event instanceof KeyboardEvent && event.key !== "Enter" && event.key !== " ") return;
  const target =
    event instanceof KeyboardEvent
      ? document.activeElement
      : event.target instanceof Element
        ? event.target
        : null;
  if (target) lastPress = { target: new WeakRef(target), at: performance.now() };
}

function clearPress() {
  lastPress = null;
}

function takePress() {
  const press = lastPress;
  lastPress = null;
  const target = press?.target.deref();
  if (!press || !target || performance.now() - press.at > PRESS_WINDOW_MS || !target.isConnected) {
    return null;
  }
  return target;
}

const wait = (duration: number) => new Promise((resolve) => window.setTimeout(resolve, duration));
const nextFrame = () =>
  new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));

const DETAIL_ROUTE = /^\/(?:riders|managers|characters)\//;
// The dossier reader's and contents' in-page links.
const DOSSIER_SECTION_LINK =
  /^#(?:character-section-[\w-]+|character-related-records|dossier-profile|dossier-index|identity-records|partner-record|form-records|form-record-(?:\d+|sealed)|partner-form-\d+|ruler-enigma|ruler-polaris)$/;

let routeScrollMotionLocks = 0;
// Only the latest hash landing keeps aligning: a second jump made while the
// first is settling must not be pulled back to the first section.
let routeHashSettle = 0;
let cancelLayoutWait: (() => void) | undefined;

function holdRouteScrollMotion() {
  routeScrollMotionLocks += 1;
  document.documentElement.dataset.routeScrollSettling = "true";
  let released = false;
  return () => {
    if (released) return;
    released = true;
    routeScrollMotionLocks = Math.max(0, routeScrollMotionLocks - 1);
    if (routeScrollMotionLocks === 0) {
      document.documentElement.removeAttribute("data-route-scroll-settling");
    }
  };
}

// Assistive activation can reach the skip link without a key or pointer event.
// Its handler keeps the URL, so neither pending scroll sees a location change.
function watchSkipActivation(stop: () => void) {
  const onClick = (event: MouseEvent) => {
    if (!event.isTrusted || event.defaultPrevented) return;
    if (event.target instanceof Element && event.target.closest("a.dw-skip-link")) stop();
  };
  document.addEventListener("click", onClick, true);
  return () => document.removeEventListener("click", onClick, true);
}

// The dossier button is a more precise landmark than the top of the roster.
function returningToRiderControl(hash?: string) {
  return (
    (hash === "riders" || hash === "riders-return") && readRiderReturn()?.viewportFraction != null
  );
}

// Both delayed arrivals and hash alignment must yield to the reader.
function watchReadingInput(onInput: () => void) {
  const noteInteraction = (event: Event) => {
    if (!isScrollIntent(event)) return;
    onInput();
  };
  document.addEventListener("pointerdown", noteInteraction, true);
  document.addEventListener("pointermove", noteInteraction, true);
  document.addEventListener("touchmove", noteInteraction, { capture: true, passive: true });
  document.addEventListener("wheel", noteInteraction, { capture: true, passive: true });
  document.addEventListener("keydown", noteInteraction, true);
  return () => {
    const options = { capture: true };
    document.removeEventListener("pointerdown", noteInteraction, options);
    document.removeEventListener("pointermove", noteInteraction, options);
    document.removeEventListener("touchmove", noteInteraction, options);
    document.removeEventListener("wheel", noteInteraction, options);
    document.removeEventListener("keydown", noteInteraction, options);
  };
}

// A streaming boundary can temporarily precede the mounted route in DOM
// order. Do not attach the arrival observer to a copy about to be removed.
// A folded panel *inside* the mounted main is still a valid destination.
function routeHashTarget(hash: string) {
  const first = document.getElementById(hash);
  if (!first?.closest("main")?.parentElement?.closest("[hidden]")) return first;
  for (const node of document.querySelectorAll<HTMLElement>(`#${CSS.escape(hash)}`)) {
    const main = node.closest("main");
    if (main && !main.parentElement?.closest("[hidden]")) return node;
  }
  return first;
}

// The last timer can expire before the first painted animation frame.
// Only wait on the layout that actually moves this fragment.
function hashLayoutPending(hash: string) {
  const { pathname } = window.location;
  if (pathname === "/final-stage" && isFinalStageRecord(hash)) {
    return !routeHashTarget(hash);
  }
  if (pathname === "/world" && /^manager-archive(?:-|$)/.test(hash)) {
    const shell = routeHashTarget(hash)?.closest<HTMLElement>(".site-shell");
    return !shell?.style.getPropertyValue("--film-topbar-height");
  }
  if (pathname === "/dream-chapter" && (hash === "cases" || hash === "dream-chapter-index")) {
    // Both the story entrance and the chapter index move as the preceding
    // sections and fonts settle. Neither target belongs to a chapter fold.
    const target = routeHashTarget(hash);
    return (
      !target ||
      document.documentElement.dataset.worldPageVisible === undefined ||
      target.closest<HTMLElement>("#cases")?.style.contentVisibility === "visible" ||
      document.fonts?.status === "loading"
    );
  }
  if (
    pathname === "/dream-chapter" &&
    (/^dream-case-[0-6]$/.test(hash) || parseDreamReaderHash(`#${hash}`))
  ) {
    // The open chapter and the saved bookmark above it mount together.
    const target = routeHashTarget(hash);
    if (!target?.closest("details")?.open || document.documentElement.dataset.worldPageVisible === undefined)
      return true;
    // A paragraph moves with the opening paper even after the fold is open.
    // Align once more at its full size. The chapter summary itself stays put.
    return !!target.closest(".dream-story-case-body")?.getAnimations?.().some(
      (animation) =>
        (animation.pending || animation.playState === "running") &&
        "animationName" in animation &&
        (animation.animationName === "ring-expand-child" || animation.animationName === "dream-case-open"),
    );
  }
  if (pathname === "/library" && (hash === "inquiry" || hash === "library-browser")) {
    return !document.querySelector("#my-library .library-hub-grid");
  }
  if (DETAIL_ROUTE.test(pathname) && DOSSIER_SECTION_LINK.test(`#${hash}`)) {
    const panel = routeHashTarget(hash)?.closest("#dossier-index, #identity-records, #form-records");
    return !!panel?.getAnimations?.().some(
      (animation) =>
        animation.playState === "running" &&
        "animationName" in animation &&
        (animation.animationName === "ring-d1-part" || animation.animationName === "ring-d1-part-rise"),
    );
  }
  return false;
}

async function settleRouteHash(hash: string) {
  // TanStack restores the previous document position after the destination
  // route commits, and mobile WebKit can repeat that restoration after layout.
  // Keep aligning briefly, but stop the moment the user starts scrolling.
  const settle = ++routeHashSettle;
  cancelLayoutWait?.();
  if (returningToRiderControl(hash)) return;
  const arrivalHref = window.location.href;
  let userInteracted = false;
  let stopWaiting: () => void = () => undefined;
  const userScrollIntent = new Promise<void>((resolve) => {
    stopWaiting = resolve;
  });
  const stopInput = watchReadingInput(() => {
    if (userInteracted) return;
    userInteracted = true;
    stopWaiting();
  });
  const align = () => {
    if (settle !== routeHashSettle || window.location.href !== arrivalHref) userInteracted = true;
    if (!userInteracted) {
      routeHashTarget(hash)?.scrollIntoView({ block: "start", behavior: "auto" });
    }
  };
  const waitUntilNextAlignment = async (duration: number) => {
    await Promise.race([wait(duration), userScrollIntent]);
    return !userInteracted;
  };
  try {
    // A direct chapter can be in the server HTML but still hidden behind
    // the profile. Start the alignment clock when its part opens, so it
    // spans the part's 700ms scale animation even after late hydration.
    const panel =
      DETAIL_ROUTE.test(window.location.pathname) && DOSSIER_SECTION_LINK.test(`#${hash}`)
        ? routeHashTarget(hash)?.closest("#dossier-index, #identity-records, #form-records")
        : null;
    if (panel && !panel.getClientRects().length && typeof ResizeObserver !== "undefined") {
      cancelLayoutWait = stopWaiting;
      let observer: ResizeObserver | undefined;
      let timeout = 0;
      try {
        const shown = new Promise<void>((resolve) => {
          observer = new ResizeObserver(() => {
            if (panel.getClientRects().length) resolve();
          });
          observer.observe(panel);
          timeout = window.setTimeout(resolve, 2200);
        });
        await Promise.race([shown, userScrollIntent]);
      } finally {
        observer?.disconnect();
        window.clearTimeout(timeout);
        if (cancelLayoutWait === stopWaiting) cancelLayoutWait = undefined;
      }
      if (userInteracted || settle !== routeHashSettle || !panel.getClientRects().length) return;
    }
    align();
    await nextFrame();
    if (userInteracted) return;
    align();
    await nextFrame();
    if (userInteracted) return;
    align();
    if (!(await waitUntilNextAlignment(90))) return;
    align();
    if (!(await waitUntilNextAlignment(150))) return;
    align();
    if (!(await waitUntilNextAlignment(240))) return;
    align();
    if (!(await waitUntilNextAlignment(420))) return;
    if (settle !== routeHashSettle || window.location.href !== arrivalHref) return;
    if (hashLayoutPending(hash)) {
      let frame = 0;
      let timer = 0;
      cancelLayoutWait = stopWaiting;
      try {
        const painted = new Promise<boolean>((resolve) => {
          const check = () => {
            if (window.location.href !== arrivalHref) resolve(false);
            else if (hashLayoutPending(hash)) frame = window.requestAnimationFrame(check);
            else resolve(true);
          };
          frame = window.requestAnimationFrame(check);
          timer = window.setTimeout(() => resolve(false), 2200);
        });
        if (!(await Promise.race([painted, userScrollIntent]))) return;
      } finally {
        window.cancelAnimationFrame(frame);
        window.clearTimeout(timer);
        if (cancelLayoutWait === stopWaiting) cancelLayoutWait = undefined;
      }
    }
    align();
  } finally {
    stopInput();
  }
}

function cancelHashAlignment() {
  routeHashSettle += 1;
  cancelLayoutWait?.();
}

export {
  DETAIL_ROUTE,
  cancelHashAlignment,
  clearPress,
  holdRouteScrollMotion,
  lastPress,
  returningToRiderControl,
  settleRouteHash,
  takePress,
  watchReadingInput,
};

/* 2026-10-21 sweep F34: a reload (or a return to this entry from another
   site) is not a fresh entry. The router restores the reader's position once,
   when it first renders, but a long page is still short then (the gate holds
   the body, the lower chapters mount on idle), so the restore landed at the
   top and stayed there. Where the router kept a position for this entry,
   it is applied again once the page is tall enough
   to hold it, at most once and within RELOAD_RESTORE_MS; any scroll, key,
   wheel or touch of the reader's own ends the wait. */
const RELOAD_RESTORE_MS = 4000;

function reloadPosition(saved: { scrollX: number; scrollY: number } | undefined) {
  if (typeof window === "undefined" || !saved || !Number.isFinite(saved.scrollY)) return null;
  const [navigation] = (window.performance?.getEntriesByType?.("navigation") ??
    []) as PerformanceNavigationTiming[];
  if (navigation?.type !== "reload" && navigation?.type !== "back_forward") return null;
  const { pathname, hash } = window.location;
  if (hash.length > 1) {
    // Explicit reloads still open the section. History returns to what the
    // reader last saw, even if they scrolled right back to the top.
    if (navigation.type !== "back_forward" || saved.scrollY < 0) return null;
    const worldSection =
      pathname === "/world" && (hash === "#riders-return" || isWorldReadingSection(hash));
    const dossierSection = DETAIL_ROUTE.test(pathname) && DOSSIER_SECTION_LINK.test(hash);
    const librarySection =
      pathname === "/library" && (hash === "#inquiry" || hash === "#library-browser");
    const dreamSection =
      pathname === "/dream-chapter" &&
      (/^#(?:cases|dream-chapter-index|dream-case-[0-6])$/.test(hash) || parseDreamReaderHash(hash));
    if (!worldSection && !dossierSection && !librarySection && !dreamSection) return null;
  } else if (saved.scrollY <= 0) return null;
  // Capture the entry with its offset. A fragment or query can change the URL
  // in place, and Back/Forward can reach another entry with the very same URL.
  return {
    x: Number.isFinite(saved.scrollX) ? saved.scrollX : 0,
    y: saved.scrollY,
    href: window.location.href,
    key: window.history.state?.__TSR_key,
  };
}

function restoreReloadPosition(
  target: NonNullable<ReturnType<typeof reloadPosition>>,
  dossier: boolean,
) {
  const root = document.documentElement;
  const started = performance.now();
  // The shelf can be missing altogether before hydration, not just showing
  // its placeholder. Do not signal a settled arrival while the offset is pending.
  const library = window.location.pathname === "/library" && window.location.hash.length > 1;
  let releaseShelf: (() => void) | undefined;
  // World, Dream and Library all signal their first layout via useWorldMode.
  // A long server document can already fit the saved Y while the case is
  // still folded. Scrolling then lets browser anchoring move it on hydration.
  // Library also replaces its shelf placeholder after that first layout.
  const layoutReady = () =>
    dossier ||
    window.location.hash.length <= 1 ||
    (root.dataset.scrollMotionReady === "true" &&
      (!library || document.querySelector("#my-library .library-hub-grid") !== null));
  let frame = 0;
  let done = false;
  const resumeAnchoring = pauseScrollAnchoring();
  const stop = () => {
    if (done) return;
    done = true;
    resumeAnchoring();
    stopWatchingSkip();
    releaseShelf?.();
    if (frame) window.cancelAnimationFrame(frame);
    frame = 0;
    window.removeEventListener("pagehide", stop);
    document.removeEventListener("pointerdown", readerTookOver, true);
    document.removeEventListener("touchmove", readerTookOver, true);
    document.removeEventListener("wheel", readerTookOver, true);
    document.removeEventListener("keydown", readerTookOver, true);
  };
  function readerTookOver(event: Event) {
    if (event instanceof KeyboardEvent && !SCROLL_KEYS.has(event.key)) return;
    stop();
  }
  const tick = () => {
    frame = 0;
    if (done) return;
    if (
      window.location.href !== target.href ||
      window.history.state?.__TSR_key !== target.key ||
      performance.now() - started > RELOAD_RESTORE_MS ||
      holdsReturnedFoot()
    ) {
      stop();
      return;
    }
    if (layoutReady() && root.scrollHeight - window.innerHeight >= target.y - 1) {
      if (Math.abs(window.scrollY - target.y) > 2) {
        // A dossier lays its long records out in full while the offset lands,
        // as a Back/Forward arrival does (25.css), so it lands on the words
        // it was measured on; `auto` then keeps their real sizes.
        const hold = dossier && root.dataset.routeRestoring !== "true";
        if (hold) root.dataset.routeRestoring = "true";
        window.scrollTo({ top: target.y, left: target.x, behavior: "instant" });
        if (hold) window.requestAnimationFrame(() => delete root.dataset.routeRestoring);
      }
      stop();
      return;
    }
    // Only a still-pending restore needs a hold after the cold hash is released.
    if (library) releaseShelf ??= holdRouteScrollMotion();
    frame = window.requestAnimationFrame(tick);
  };
  const stopWatchingSkip = watchSkipActivation(stop);
  window.addEventListener("pagehide", stop);
  document.addEventListener("pointerdown", readerTookOver, true);
  document.addEventListener("touchmove", readerTookOver, { capture: true, passive: true });
  document.addEventListener("wheel", readerTookOver, { capture: true, passive: true });
  document.addEventListener("keydown", readerTookOver, true);
  frame = window.requestAnimationFrame(tick);
  return stop;
}

// A BFCache return skips both the initial mount and the router's usual render.
// Safari can resume a fully laid out document at zero. Keep one offset in
// memory for this trip only, leaving regular traversals and inner panes alone.
function watchCachedReading(router: RegisteredRouter, pathname: string) {
  const root = document.documentElement;
  const readable = () => {
    if (
      window.location.pathname !== pathname ||
      (window.visualViewport?.scale ?? 1) !== 1 ||
      root.style.overflow === "hidden" ||
      document.body.style.position === "fixed" ||
      root.matches(
        "[data-loading],[data-route-cover],[data-side-menu-open],[data-dialog-open],[data-rail-lock]",
      ) ||
      document.querySelector("dialog[open]")
    )
      return false;
    // Only the atlas hands its reading to a pane of its own on a wide screen.
    if (pathname !== "/world-map") return true;
    const panel = document.querySelector('.wm-workspace[data-view="timeline"] > .wm-timeline');
    return panel && window.getComputedStyle(panel).overflowY === "visible";
  };

  let cancel: (() => void) | undefined;
  function leave(event: PageTransitionEvent) {
    cancel?.();
    if (!event.persisted || window.scrollY <= 2) return;
    const { __TSR_key: key, __TSR_index: index } = window.history.state ?? {};
    const { href } = window.location;
    const width = window.innerWidth;
    const y = window.scrollY;
    const sameVisit = () =>
      window.location.href === href &&
      window.history.state?.__TSR_key === key &&
      window.history.state.__TSR_index === index &&
      router.history.location.state.__TSR_key === key &&
      router.state.resolvedLocation?.state.__TSR_key === key;
    if (!key || !sameVisit() || !readable()) return;

    const controller = new AbortController();
    const { signal } = controller;
    let frame = 0;
    const offRender = router.subscribe("onRendered", stop);
    const offHistory = router.history.subscribe(({ action, location }) => {
      // A resumed document can also receive a pop for the very same entry.
      if (
        action.type === "PUSH" ||
        action.type === "REPLACE" ||
        location.state.__TSR_key !== key ||
        !sameVisit()
      )
        stop();
    });
    function stop() {
      controller.abort();
      offHistory();
      offRender();
      if (frame) window.cancelAnimationFrame(frame);
      cancel = undefined;
    }
    cancel = stop;
    function resume(show: PageTransitionEvent) {
      if (!show.persisted || !sameVisit()) return stop();
      for (const name of ["pointerdown", "touchstart", "touchmove", "wheel", "keydown", "click"])
        window.addEventListener(name, stop, { signal, passive: true, capture: true });
      // Give native restoration first refusal. Do not chase a later change.
      frame = window.requestAnimationFrame(() => {
        if (signal.aborted) return;
        stop();
        if (
          window.scrollY === 0 &&
          !document.hidden &&
          window.innerWidth === width &&
          sameVisit() &&
          readable() &&
          // A later pagehide handler can retire an off-screen rider opener.
          // Only the ticket still valid at this frame owns the position.
          readRiderReturn()?.viewportFraction == null &&
          root.scrollHeight - window.innerHeight >= y - 1
        )
          window.scrollTo({ top: y, left: window.scrollX, behavior: "instant" });
      });
    }
    window.addEventListener("pageshow", resume, { signal, once: true });
  }
  window.addEventListener("pagehide", leave);
  return () => {
    cancel?.();
    window.removeEventListener("pagehide", leave);
  };
}

export function AppGuards() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  useEffect(() => {
    document.addEventListener("pointerdown", notePress, true);
    document.addEventListener("keydown", notePress, true);
    // Direct links can start settling before the optional controller mounts.
    // A frozen page must not resume that jump when restored from history.
    window.addEventListener("pagehide", cancelHashAlignment);
    return () => {
      document.removeEventListener("pointerdown", notePress, true);
      document.removeEventListener("keydown", notePress, true);
      window.removeEventListener("pagehide", cancelHashAlignment);
      cancelHashAlignment();
    };
  }, []);
  // The first hash landing and AppGuards must agree on who owns the viewport.
  // Capture only the position of this document's first history entry.
  const savedWindow = useElementScrollRestoration({
    getElement: () => (typeof window === "undefined" ? undefined : window),
  });
  // The place read as the page was left goes first. The router files an offset
  // again only for a page that scrolled after its own render: one passed on the
  // way, while the app was still loading, could stay filed and win over it.
  const [reloadTarget] = useState(() => reloadPosition(reloadedPlace() ?? savedWindow));
  const reloadArrival = useRef(reloadTarget !== null);
  const locationHash = useRouterState({ select: (state) => state.location.hash });
  const previousPathname = useRef<string | null>(null);
  const router = useRouter();
  const historyTraversal = useRef(false);
  const [sameSectionVisit, setSameSectionVisit] = useState(0);

  useEffect(() => watchCachedReading(router, pathname), [router, pathname]);

  // A deep link opened from outside the site (/world#manager-archive in a new
  // tab) lands like one followed inside it: in one jump, flush under the
  // header, and aligned again while the page settles. A single landing is
  // measured while the panel is still lifted by its scroll-linked entrance,
  // so it overshot by the lift. The /world head script holds smooth scrolling
  // off from the first paint (mirage-boot-gate.js); this hold takes it over
  // before the router's landing runs, and lets it go.
  useLayoutEffect(() => {
    if (!window.location.hash) return;
    const releaseScrollMotion = holdRouteScrollMotion();
    // Back from another document can rebuild this page from scratch. Release
    // the prepaint hold, but don't overwrite its saved offset with the hash.
    if (reloadTarget || preserveInitialHashScroll()) {
      releaseScrollMotion();
      return;
    }
    let hash = "";
    try {
      hash = decodeURIComponent(window.location.hash.slice(1));
    } catch {
      /* A malformed hash names no section. */
    }
    // The server always sends Sweet War. A direct archive bookmark can
    // precede the switch to Final Stage, when none of its sections exist.
    // Keep the same bounded, input-cancellable alignment as other landings.
    const archiveArrival =
      window.location.pathname === "/final-stage" &&
      isFinalStageRecord(hash) &&
      (window.performance?.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined)
        ?.type !== "back_forward";
    if (!hash || hash === "top" || (!document.getElementById(hash) && !archiveArrival)) {
      releaseScrollMotion();
      return;
    }
    void settleRouteHash(hash).finally(() => window.setTimeout(releaseScrollMotion, 360));
    return releaseScrollMotion;
  }, [reloadTarget]);

  // A jump from a dossier's reader or contents is a native anchor. It lands
  // before the records above the section are laid out, so their
  // content-visibility placeholders give way to the real height after it and
  // 変身記録 could open 650 px short on a phone. Align again from the next
  // frame while they settle, as a route's own hash landing does; any scroll
  // stops it.
  useEffect(() => {
    if (!DETAIL_ROUTE.test(pathname)) return;
    let cancelJump: (() => void) | undefined;
    const onClick = (event: globalThis.MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (!DETAIL_ROUTE.test(window.location.pathname)) return;
      const target = event.target instanceof Element ? event.target : null;
      const href = target?.closest("a")?.getAttribute("href") ?? "";
      if (!DOSSIER_SECTION_LINK.test(href)) return;
      cancelJump?.();
      const destination = new URL(href, window.location.href).href;
      const releaseJumpMotion = holdRouteScrollMotion();
      cancelJump = scheduleDossierFrame(() => {
        if (window.location.href !== destination) return releaseJumpMotion();
        void settleRouteHash(href.slice(1)).finally(() =>
          window.setTimeout(releaseJumpMotion, 360),
        );
      }, releaseJumpMotion);
    };
    document.addEventListener("click", onClick);
    return () => {
      cancelJump?.();
      document.removeEventListener("click", onClick);
    };
  }, [pathname]);

  // History notifies subscribers before the router commits the location, so
  // the layout effect below knows whether it is answering Back/Forward.
  useEffect(() => {
    let previousLocation = router.history.location;
    return router.history.subscribe(({ action, location }) => {
      const pop = action.type === "BACK" || action.type === "FORWARD" || action.type === "GO";
      // The history menu can skip between two entries with the same URL.
      // Only a second press on the very same entry repeats the top link.
      const repeated =
        pop &&
        location.href === previousLocation.href &&
        location.state.__TSR_key === previousLocation.state.__TSR_key;
      // A native in-page link (href="#top") also arrives as a pop, but its
      // entry has no router state; only Back/Forward returns to a keyed one.
      historyTraversal.current = pop && !repeated && window.history.state?.__TSR_key != null;
      // Two different entries can have the same URL and different offsets.
      if (historyTraversal.current) cancelHashAlignment();
      if (historyTraversal.current && location.pathname === "/world") {
        retireUnrelatedRiderReturn(previousLocation.pathname, previousLocation.state.worldRiderReturn);
      }
      // Path and hash alone won't re-run the layout effect on these visits.
      // A query-only REPLACE (closing the inquiry guide) leaves the page alone.
      const sameSection =
        historyTraversal.current &&
        location.pathname === previousLocation.pathname &&
        location.hash === previousLocation.hash &&
        (location.pathname === "/world" || DETAIL_ROUTE.test(location.pathname));
      previousLocation = location;
      // That entry (the World header's #riders) then keeps the key the router
      // made up for it. The router files the reader's position under that key
      // as they leave, and with a new key made up again on Back it found
      // nothing and fell back to the section's top, not where they had read
      // to. The native replaceState leaves the router's own copy untouched.
      if (pop && window.history.state == null && location.state.__TSR_key) {
        History.prototype.replaceState.call(window.history, location.state, "");
      }
      // Back/Forward into a dossier lays its long records out in full before
      // the router restores the offset (25.css), so the offset lands on the
      // words it was measured on.
      if (historyTraversal.current && DETAIL_ROUTE.test(location.pathname)) {
        document.documentElement.dataset.routeRestoring = "true";
      }
      // Pressed again while the world is already at #top, the link changes no
      // location, so nothing below would run and the page would glide all the
      // way up. Ask for the same instant reset as the first press.
      if (sameSection || (repeated && location.pathname === "/world" && location.hash === "#top")) {
        setSameSectionVisit((count) => count + 1);
      }
    });
  }, [router]);

  useEffect(() => {
    // The reader may already have moved on the server-rendered page.
    if (preserveInitialHashScroll()) return;
    if (!reloadTarget) return;
    return restoreReloadPosition(reloadTarget, DETAIL_ROUTE.test(window.location.pathname));
  }, [reloadTarget]);

  // Back/Forward to a page that is not whole yet, and a reload at its foot. The
  // button a dossier was opened from is a more exact landmark than its offset.
  // Like the router, leave a Dream dialog's unlock and chosen link in control.
  useEffect(
    () =>
      watchReturnedPages(router, {
        watchInput: (onInput) => {
          const stops = [watchReadingInput(onInput), watchSkipActivation(onInput)];
          // A folded annex is intentionally shorter. Its restored link
          // supersedes the previous offset, even on subsequent resizes.
          window.addEventListener("dream-place", onInput);
          return () => {
            window.removeEventListener("dream-place", onInput);
            stops.forEach((stop) => stop());
          };
        },
        skip: () => document.documentElement.hasAttribute("data-dream-dialog-history") ||
          readRiderReturn()?.viewportFraction != null,
        reloaded: reloadTarget !== null,
        alreadyRead: preserveInitialHashScroll(),
      }),
    [router, reloadTarget],
  );

  // A dossier's arrival is clock-timed: the first scroll settles what is
  // still below the first screen (src/lib/dossier-arrival-follow.ts).
  useEffect(() => {
    if (!DETAIL_ROUTE.test(pathname)) return;
    return settleArrivalsOnScroll();
  }, [pathname]);

  useLayoutEffect(() => {
    // A reloaded document's first route keeps the reader's place: it is not a
    // fresh entry, so it is restored like a history arrival
    // (restoreReloadPosition), not sent to the top.
    const firstWorldAlreadyRead =
      previousPathname.current === null &&
      pathname === "/world" &&
      !locationHash &&
      window.scrollY > 0;
    const reloaded = previousPathname.current === null && reloadArrival.current;
    const firstMount = previousPathname.current === null;
    const pathnameChanged = previousPathname.current !== pathname;
    previousPathname.current = pathname;
    // Back/Forward into the world returns the reader to where they were, and
    // into a dossier to where they left it: the router restores that
    // position, so only fresh entries start at the top.
    if (reloaded) historyTraversal.current = true;
    const fromHistory = historyTraversal.current;
    historyTraversal.current = false;
    const root = document.documentElement;
    // The full layout is held while the router's delayed restoration settles
    // (set again here: the outgoing route's cleanup has just let it go), then
    // content-visibility skips the off-screen records again, now sized from
    // what was laid out.
    const historyDossier = fromHistory && DETAIL_ROUTE.test(pathname);
    let restoringTimer = 0;
    if (historyDossier) {
      root.dataset.routeRestoring = "true";
      restoringTimer = window.setTimeout(() => {
        restoringTimer = 0;
        delete root.dataset.routeRestoring;
      }, 1500);
    } else {
      delete root.dataset.routeRestoring;
    }
    const releaseRestoring = () => {
      if (restoringTimer) window.clearTimeout(restoringTimer);
      restoringTimer = 0;
      delete root.dataset.routeRestoring;
    };
    const isDossierSectionHash = DOSSIER_SECTION_LINK.test(
      locationHash.startsWith("#") ? locationHash : `#${locationHash}`,
    );
    const resetRouteTop =
      (DETAIL_ROUTE.test(pathname) && pathnameChanged && !isDossierSectionHash && !fromHistory) ||
      (pathname === "/world" &&
        (!locationHash || locationHash === "top") &&
        !fromHistory &&
        !firstWorldAlreadyRead &&
        readRiderReturn()?.viewportFraction == null);
    if (!resetRouteTop) {
      if (!historyDossier) return releaseRestoring;
      // A dossier reached by Back/Forward is left like any other: its exit is
      // covered as below.
      return () => {
        const releaseExitMotion = holdRouteScrollMotion();
        window.setTimeout(releaseExitMotion, 360);
        releaseRestoring();
      };
    }
    const releaseScrollMotion = holdRouteScrollMotion();
    const timers: number[] = [];
    let firstFrame = 0;
    let finalFrame = 0;
    let viewportFrame = 0;
    let userInteracted = false;
    let stopped = false;

    const arrivalHref = window.location.href;
    const resetDetailScroll = () => {
      if (stopped || userInteracted || window.location.href !== arrivalHref) return;
      // A document's first route has no outgoing page whose offset could have
      // been carried over, so an offset here is the reader's own: made on the
      // server-rendered page before these listeners existed. A flick whose
      // touch ended before hydration reaches none of them, so no interaction
      // event ever says so, and the resets below pulled the page back to the
      // top again and again for 1.8 s (iOS Safari, 2026-11-30). Leave it.
      if (firstMount && window.scrollY > 1) {
        userInteracted = true;
        stopResetting();
        return;
      }
      window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    };
    const stopResetting = () => {
      if (stopped) return;
      stopped = true;
      stopWatchingSkip();
      if (firstFrame) window.cancelAnimationFrame(firstFrame);
      if (finalFrame) window.cancelAnimationFrame(finalFrame);
      if (viewportFrame) window.cancelAnimationFrame(viewportFrame);
      timers.splice(0).forEach((timer) => window.clearTimeout(timer));
      document.removeEventListener("pointermove", noteInteraction, true);
      document.removeEventListener("pointerdown", noteInteraction, true);
      document.removeEventListener("touchmove", noteInteraction, true);
      document.removeEventListener("wheel", noteInteraction, true);
      document.removeEventListener("keydown", noteInteraction, true);
      window.removeEventListener("pageshow", alignAfterViewportChange);
      window.removeEventListener("resize", alignAfterViewportChange);
      window.visualViewport?.removeEventListener("resize", alignAfterViewportChange);
      releaseScrollMotion();
    };
    function noteInteraction(event: Event) {
      if (event instanceof KeyboardEvent && !SCROLL_KEYS.has(event.key)) return;
      if (event instanceof PointerEvent && event.pointerType === "mouse" && event.buttons === 0)
        return;
      userInteracted = true;
      stopResetting();
    }
    function alignAfterViewportChange() {
      if (stopped || userInteracted || viewportFrame) return;
      viewportFrame = window.requestAnimationFrame(() => {
        viewportFrame = 0;
        resetDetailScroll();
      });
    }

    // The router snapshots the outgoing world's position before this layout
    // effect runs. Keep smooth scrolling disabled until its delayed restoration
    // has settled, otherwise the outgoing world visibly races toward the top.
    const stopWatchingSkip = watchSkipActivation(stopResetting);
    resetDetailScroll();
    if (stopped) return releaseRestoring;
    document.addEventListener("pointerdown", noteInteraction, true);
    document.addEventListener("pointermove", noteInteraction, true);
    document.addEventListener("touchmove", noteInteraction, { capture: true, passive: true });
    document.addEventListener("wheel", noteInteraction, { capture: true, passive: true });
    document.addEventListener("keydown", noteInteraction, true);
    window.addEventListener("pageshow", alignAfterViewportChange);
    window.addEventListener("resize", alignAfterViewportChange);
    window.visualViewport?.addEventListener("resize", alignAfterViewportChange);
    firstFrame = window.requestAnimationFrame(() => {
      resetDetailScroll();
      if (!stopped) finalFrame = window.requestAnimationFrame(resetDetailScroll);
    });
    [90, 240, 480, 900, 1500].forEach((delay) => {
      timers.push(window.setTimeout(resetDetailScroll, delay));
    });
    timers.push(window.setTimeout(stopResetting, 1800));

    return () => {
      // Cover browser-back and native history restoration as the detail route
      // unmounts, even when navigation did not originate from GuardedLink.
      const releaseExitMotion = holdRouteScrollMotion();
      window.setTimeout(releaseExitMotion, 360);
      stopResetting();
      releaseRestoring();
    };
  }, [locationHash, pathname, sameSectionVisit]);

  return null;
}
