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
  const interact = () => { if (resume) stay(); };
  page.addEventListener("pointerdown", interact, options);
  page.addEventListener("keydown", interact, options);

  try {
    for (;;) {
      try {
        return await load(isLeaving);
      } catch (error) {
        if (!isLeaving()) throw error;
        // The departing document keeps its existing SSR content. A cached
        // page or cancelled navigation retries with the same listener set.
        await new Promise<void>((resolve) => { resume = resolve; });
      }
    }
  } finally {
    listeners.abort();
  }
}
