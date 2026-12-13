import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useElementScrollRestoration, useRouter, useRouterState } from "@tanstack/react-router";
import { readRiderReturn } from "./world/rider-return-state";
import { settleArrivalsOnScroll } from "@/lib/dossier-arrival-follow";
import {
  DETAIL_ROUTE,
  DOSSIER_SECTION_LINK,
  SCROLL_KEYS,
  holdRouteScrollMotion,
  settleRouteHash,
} from "./route-scroll-landing";

/* 2026-10-21 sweep F34: a reload (or a return to this entry from another
   site) is not a fresh entry. The router restores the reader's position once,
   when it first renders, but a long page is still short then (the gate holds
   the body, the lower chapters mount on idle), so the restore landed at the
   top and stayed there. Where the router kept a position for this entry, and
   the URL names no section, it is applied again once the page is tall enough
   to hold it, at most once and within RELOAD_RESTORE_MS; any scroll, key,
   wheel or touch of the reader's own ends the wait. */
const RELOAD_RESTORE_MS = 4000;

function reloadPosition(saved: { scrollX: number; scrollY: number } | undefined) {
  if (typeof window === "undefined" || !saved || !(saved.scrollY > 0)) return null;
  if (window.location.hash.length > 1) return null;
  const [navigation] = (window.performance?.getEntriesByType?.("navigation") ??
    []) as PerformanceNavigationTiming[];
  if (navigation?.type !== "reload" && navigation?.type !== "back_forward") return null;
  return { x: Number.isFinite(saved.scrollX) ? saved.scrollX : 0, y: saved.scrollY };
}

function restoreReloadPosition(target: { x: number; y: number }, dossier: boolean) {
  const root = document.documentElement;
  const path = window.location.pathname;
  const started = performance.now();
  let frame = 0;
  let done = false;
  const stop = () => {
    if (done) return;
    done = true;
    if (frame) window.cancelAnimationFrame(frame);
    frame = 0;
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
    if (window.location.pathname !== path || performance.now() - started > RELOAD_RESTORE_MS) {
      stop();
      return;
    }
    if (root.scrollHeight - window.innerHeight >= target.y - 1) {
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
    frame = window.requestAnimationFrame(tick);
  };
  document.addEventListener("pointerdown", readerTookOver, true);
  document.addEventListener("touchmove", readerTookOver, { capture: true, passive: true });
  document.addEventListener("wheel", readerTookOver, { capture: true, passive: true });
  document.addEventListener("keydown", readerTookOver, true);
  frame = window.requestAnimationFrame(tick);
  return stop;
}

export function AppGuards() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const savedWindow = useElementScrollRestoration({
    getElement: () => (typeof window === "undefined" ? undefined : window),
  });
  // Read once, on the first render of this document.
  const [reloadTarget] = useState(() => reloadPosition(savedWindow));
  const reloadArrival = useRef(reloadTarget !== null);
  const locationHash = useRouterState({ select: (state) => state.location.hash });
  const previousPathname = useRef<string | null>(null);
  const router = useRouter();
  const historyTraversal = useRef(false);
  const [topRepeat, setTopRepeat] = useState(0);

  // A jump from a dossier's reader or contents is a native anchor. It lands
  // before the records above the section are laid out, so their
  // content-visibility placeholders give way to the real height after it and
  // 変身記録 could open 650 px short on a phone. Align again from the next
  // frame while they settle, as a route's own hash landing does; any scroll
  // stops it.
  useEffect(() => {
    const onClick = (event: globalThis.MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (!DETAIL_ROUTE.test(window.location.pathname)) return;
      const target = event.target instanceof Element ? event.target : null;
      const href = target?.closest("a")?.getAttribute("href") ?? "";
      if (!DOSSIER_SECTION_LINK.test(href)) return;
      const releaseJumpMotion = holdRouteScrollMotion();
      window.requestAnimationFrame(() => {
        void settleRouteHash(href.slice(1)).finally(() =>
          window.setTimeout(releaseJumpMotion, 360),
        );
      });
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  // History notifies subscribers before the router commits the location, so
  // the layout effect below knows whether it is answering Back/Forward.
  useEffect(() => {
    let previousHref = router.history.location.href;
    return router.history.subscribe(({ action, location }) => {
      const pop = action.type === "BACK" || action.type === "FORWARD" || action.type === "GO";
      const repeated = pop && location.href === previousHref;
      previousHref = location.href;
      // A native in-page link (href="#top") also arrives as a pop, but its
      // entry has no router state; only Back/Forward returns to a keyed one.
      historyTraversal.current = pop && !repeated && window.history.state?.__TSR_key != null;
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
      if (repeated && location.pathname === "/world" && location.hash === "#top") {
        setTopRepeat((count) => count + 1);
      }
    });
  }, [router]);

  useEffect(() => {
    if (!reloadTarget) return;
    return restoreReloadPosition(reloadTarget, DETAIL_ROUTE.test(window.location.pathname));
  }, [reloadTarget]);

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
    resetDetailScroll();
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
      finalFrame = window.requestAnimationFrame(resetDetailScroll);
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
  }, [locationHash, pathname, topRepeat]);

  return null;
}
