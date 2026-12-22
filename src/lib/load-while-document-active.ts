// lazyRouteComponent allows one automatic reload per missing-module
// message. A retry needs a fresh URL within the document, but using that
// timestamp as the router key would make every reload look like a new failure.
function routeLoadError(page: Window, error: unknown) {
  if (!error || typeof error !== "object" || !("message" in error) || typeof error.message !== "string")
    return error;
  const { message } = error;
  if (!/^(?:Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed)/.test(message))
    return error;
  // Reloading offline would discard the reader's recovery controls.
  if (page.navigator?.onLine === false)
    return new Error("Route module unavailable offline", { cause: error });
  const stable = message.replace(/(\.m?js)\?retry=\d+-[a-z0-9]+(?=["']?$)/, "$1");
  return stable === message ? error : new TypeError(stable, { cause: error });
}

/** A cancelled import may reject before WebKit finishes leaving the document. */
export async function loadWhileDocumentActive<T>(
  page: Window & { navigation?: EventTarget },
  load: (isLeaving: () => boolean) => Promise<T>,
): Promise<T> {
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  let departure: BeforeUnloadEvent | undefined;
  let resume: (() => void) | undefined;

  const stay = () => {
    departure = undefined;
    resume?.();
    resume = undefined;
  };
  const isLeaving = () => {
    // Another beforeunload listener can prevent the event after ours ran.
    // Older handlers request a confirmation by setting a string returnValue.
    return departure !== undefined && !departure.defaultPrevented &&
      !(typeof departure.returnValue === "string" && departure.returnValue !== "");
  };
  page.addEventListener("beforeunload", (event) => { departure = event; }, options);
  page.addEventListener("pageshow", (event) => { if (event.persisted) stay(); }, options);
  page.navigation?.addEventListener("navigateerror", stay, options);
  // Browsers without the Navigation API can leave the old document active
  // after a cancelled navigation. Its next interaction can finish loading it.
  // The first input can precede the import's retry timer, when there is no
  // suspended promise yet. Capture it before a handler can start a new exit.
  const interact = () => {
    if (resume || (departure && !page.navigation)) stay();
  };
  const inputOptions = { ...options, capture: true };
  page.addEventListener("pointerdown", interact, inputOptions);
  page.addEventListener("keydown", interact, inputOptions);

  try {
    for (;;) {
      try {
        return await load(isLeaving);
      } catch (error) {
        if (!isLeaving()) throw routeLoadError(page, error);
        // The departing document keeps its existing SSR content. A cached
        // page or cancelled navigation retries with the same listener set.
        await new Promise<void>((resolve) => { resume = resolve; });
      }
    }
  } finally {
    listeners.abort();
  }
}
