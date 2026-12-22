/* A page whose chunk cannot be fetched makes the router reload the document
   once, in case a newer release has replaced it (lazyRouteComponent). Without
   a connection that reload can only trade the site for the browser's own
   error page, and the page being read goes with it. The router tells a missing
   chunk by its error's message, so a failure while offline is given a message
   of its own: the router then shows the site's recovery page in place, which
   waits for the connection (src/lib/load-error-boundary.tsx). */
export function nameOfflineChunkFailures(view: Pick<Window, "addEventListener" | "navigator">) {
  // Vite's preload helper sends this for every dynamic import of the build.
  view.addEventListener("vite:preloadError", (event) => {
    const { payload } = event as Event & { payload?: unknown };
    if (view.navigator.onLine === false && payload instanceof Error)
      payload.message = `Offline: ${payload.message}`;
  });
}

type PageRoute = { options: { component?: { preload?: unknown } } };

/** Whether a destination can open now: with no connection, only a page whose
 * code is already here. The router keeps a failed chunk to itself, so the
 * answer is read from the component, which drops its `preload` on arrival. */
export function canOpenRoute(
  router: { routesById: object },
  matches: readonly { routeId: string }[] | undefined,
) {
  if (navigator.onLine !== false || !matches) return true;
  const routes = router.routesById as Record<string, PageRoute | undefined>;
  return matches.every(
    ({ routeId }) => typeof routes[routeId]?.options.component?.preload !== "function",
  );
}
