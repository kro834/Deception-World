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

type DepartingView = Pick<Window, "addEventListener" | "setTimeout" | "clearTimeout"> & {
  departing?: boolean;
  navigator?: { onLine: boolean };
};
const DEPARTURE_MS = 10_000;
const NOTICE_MS = 300;

/* Back (or a reload, or a link out) while a page is still loading its code:
   the browser drops the load a few milliseconds after `beforeunload`, the
   router takes that for a replaced release too, and its one reload replaced
   the Back the reader had pressed. WebKit left them on the page they were
   leaving. So a chunk that fails on the way out holds the page as it stands
   (React waits on anything thrown with a `then`), and if the reader stays
   after all (the page returns from the cache, is pressed, or is simply still
   here) `retry` loads it again. The startup script notes a departure from
   before this module arrived, and as the failure can also come just ahead of
   `beforeunload`, the first one waits a moment for it. WebKit's `navigateerror` is no sign of staying:
   the departure itself aborts the router's own replaceState with one. */
export function holdDepartingPage(view: DepartingView, retry: () => Promise<unknown>) {
  const listeners = new AbortController();
  const options = { signal: listeners.signal, capture: true };
  let leaving = view.departing === true;
  let waiting: { error: { then?: unknown }; render: () => void }[] = [];
  let timer = 0;
  let noticed = false;
  const wait = () => {
    view.clearTimeout(timer);
    timer = view.setTimeout(stay, leaving ? DEPARTURE_MS : NOTICE_MS);
  };
  const resume = () => {
    view.clearTimeout(timer);
    timer = 0;
    if (!waiting.length) return;
    const held = waiting;
    waiting = [];
    const wake = () => held.forEach(({ error, render }) => {
      delete error.then;
      render();
    });
    void retry().then(wake, wake);
  };
  const stay = () => {
    leaving = false;
    if (waiting.length) noticed = true;
    resume();
  };
  // A tap can also come while a slow Back is on its way: with a page held,
  // it is loaded again in place, and a second failure still holds it.
  const interact = () => {
    if (waiting.length) resume();
    else leaving = false;
  };
  view.addEventListener("beforeunload", () => {
    leaving = true;
    if (waiting.length) wait();
  }, options);
  view.addEventListener("pageshow", (event) => { if (event.persisted) stay(); }, options);
  view.addEventListener("pointerdown", interact, options);
  view.addEventListener("keydown", interact, options);
  view.addEventListener("vite:preloadError", (event) => {
    const { payload } = event as Event & { payload?: unknown };
    if (!(payload instanceof Error)) return;
    if (!leaving && (noticed || view.navigator?.onLine === false)) return;
    payload.message = `Leaving: ${payload.message}`;
    const error: Error & { then?: unknown } = payload;
    error.then = (render: () => void) => {
      waiting.push({ error, render });
      if (!timer) wait();
    };
  }, options);
  return () => {
    listeners.abort();
    view.clearTimeout(timer);
  };
}

/** Load again the code of the page being opened that has not arrived. */
export const retryRoutes = (routes: object, matches: readonly { routeId: string }[]) =>
  Promise.all(
    matches.map(({ routeId }) => {
      const preload = (routes as Record<string, PageRoute | undefined>)[routeId]?.options.component?.preload;
      return typeof preload === "function" ? preload() : undefined;
    }),
  );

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
