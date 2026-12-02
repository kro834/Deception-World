/* The route gate owns the clock and the destination. This light module only
 * describes the Max entry and waits for its actual first-frame image. */
export const TELOBOROS_ENTRY_TIMINGS = { cover: 4900, reveal: 560 } as const;
export const TELOBOROS_ENTRY_END_MS = 4900;
export const TELOBOROS_ENTRY_ART = "/teloboros-saga/armor-small.webp";
export const TELOBOROS_ENTRY_BIT = "/teloboros-saga/bit.webp";
export const TELOBOROS_ENTRY_SOURCES = [TELOBOROS_ENTRY_ART, TELOBOROS_ENTRY_BIT] as const;

/** Loading does not spend the visual clock. A broken or aborted image is
 * reported to EntryPlayback before the gate hands over to the route. */
export function waitForTeloborosEntryArt(
  image: HTMLImageElement,
  source: string,
  signal: AbortSignal,
): Promise<boolean> {
  if (signal.aborted) return Promise.resolve(false);
  image.decoding = "async";
  return new Promise<boolean>((resolve) => {
    let settled = false;
    let decoding = false;
    const finish = (ready: boolean) => {
      if (settled) return;
      settled = true;
      image.removeEventListener("load", loaded);
      image.removeEventListener("error", failed);
      signal.removeEventListener("abort", aborted);
      resolve(ready && !signal.aborted);
    };
    const loaded = () => {
      if (settled || decoding) return;
      decoding = true;
      // Cached images and load events converge here. Decode once, including
      // when the two callbacks arrive together or the decoder throws.
      void Promise.resolve()
        .then(() => image.decode?.())
        .then(() => finish(image.naturalWidth > 0), () => finish(false));
    };
    const failed = () => finish(false);
    const aborted = () => finish(false);
    image.addEventListener("load", loaded, { once: true });
    image.addEventListener("error", failed, { once: true });
    signal.addEventListener("abort", aborted, { once: true });
    image.src = source;
    if (image.complete) queueMicrotask(() => (image.naturalWidth > 0 ? loaded() : failed()));
  });
}
