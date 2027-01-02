import { createRouter, lazyRouteComponent } from "@tanstack/react-router";
import { AppErrorComponent } from "@/lib/load-error-boundary";
import { holdDepartingPage, nameOfflineChunkFailures, retryRoutes } from "@/lib/offline-chunk-failure";
import { holdsOpenedPlace } from "@/lib/opened-place.js";
import { poppedOntoShownEntry, preserveInitialHashScroll } from "@/lib/route-initial-hash-scroll.js";
import { routeTree } from "./routeTree.gen";

const NotFoundComponent = lazyRouteComponent(
  () => import("@/lib/error-component"),
  "NotFoundComponent",
);

/* The document's first render on a fresh entry (owner, 2026-10-23: 「自動変身
   再生が必ず読み込まれ、正常に動作する様にして。」): the router puts a new
   entry at the top when it first renders, but on a slow connection that
   render lands seconds after the page is shown and readable, and a reader who
   had already scrolled (to the suit-up's runway, say) was thrown back to the
   top. On that first render only, a fresh entry (not a reload or Back/Forward,
   whose saved positions the router restores) with no #section keeps the
   reader where they are. */
let firstRender = true;
function readerScrolledBeforeFirstRender() {
  if (!firstRender || typeof window === "undefined") return false;
  firstRender = false;
  // A fragment alone can move the page before hydration. Only a confirmed
  // manual scroll after that landing overrides the normal hash restoration.
  if (preserveInitialHashScroll()) return true;
  if (window.location.hash.length > 1) return false;
  const [navigation] = (window.performance?.getEntriesByType?.("navigation") ??
    []) as PerformanceNavigationTiming[];
  return (navigation?.type ?? "navigate") === "navigate" && window.scrollY > 0;
}

/* A Dream dialog's own history entry (owner, 2026-12-12: Back closes only the
   dialog): while it is pushed, or stepped back over by Back/×, the dialog's
   scroll unlock already puts the page at the reader's place. So it does when
   the window was turned under a dialog: the saved offset is another place. */
function dreamDialogHoldsScroll() {
  return (
    typeof document !== "undefined" &&
    (document.documentElement.hasAttribute("data-dream-dialog-history") || holdsOpenedPlace())
  );
}

export function getRouter() {
  if (typeof window !== "undefined") nameOfflineChunkFailures(window);
  const router = createRouter({
    routeTree,
    defaultErrorComponent: AppErrorComponent,
    defaultNotFoundComponent: NotFoundComponent,
    // A gallery modal owns restoration until its history traversal settles.
    // Never restore the frozen body's offset (scrollY = 0) over the reader's position.
    scrollRestoration: ({ location }) =>
      location.pathname !== "/gallery" ||
      typeof document === "undefined" ||
      !document.body.hasAttribute("data-gallery-viewer-lock")
        ? !dreamDialogHoldsScroll() && !readerScrolledBeforeFirstRender() && !poppedOntoShownEntry()
        : false,
    // Restore Back/Forward positions in one jump. A smooth restore is
    // cancelled by the first layout shift of the returning page.
    scrollRestorationBehavior: "instant",
    // Keep global speculative preloading off (protects initial-load budget on `/`),
    // while keeping visited and explicitly preloaded routes warm for instant Back/Forward.
    defaultPreload: false,
    defaultStaleTime: 30_000,
    defaultPreloadStaleTime: 60_000,
    defaultGcTime: 10 * 60_000,
  });
  if (typeof window !== "undefined")
    holdDepartingPage(window, () => {
      const { matches } = router.state;
      // An unknown address shows a page of its own: its code can be the one missing.
      const unknown = matches.some((match) => match._notFound || match.status === "notFound");
      return Promise.all([
        retryRoutes(router.routesById, matches),
        unknown ? NotFoundComponent.preload?.() : undefined,
      ]);
    });
  return router;
}
