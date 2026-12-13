/**
 * Share in-flight poster requests and only publish decoded images. Failed or
 * timed-out requests remain retryable; disposing also settles their callers.
 * @param {(image: HTMLImageElement, source: string) => void} prepare
 * @param {{ ImageClass?: typeof Image, clock?: Pick<typeof globalThis, 'setTimeout' | 'clearTimeout'>, timeout?: number }} options
 */
export function createReadyPosterLoader(prepare, options = {}) {
  const ImageClass = options.ImageClass ?? globalThis.Image;
  const clock = options.clock ?? globalThis;
  const pending = new Map();
  let disposed = false;

  return {
    /** @param {string} source @param {'high' | 'low'} priority @returns {Promise<boolean>} */
    load(source, priority = "high") {
      if (disposed) return Promise.resolve(false);
      const existing = pending.get(source);
      if (existing) {
        if (priority === "high") existing.image.fetchPriority = priority;
        return existing.promise;
      }
      const image = new ImageClass();
      image.decoding = "async";
      image.fetchPriority = priority;
      let settle;
      const promise = new Promise((resolve) => { settle = resolve; });
      let finished = false;
      let timer;
      let decoding;
      const finish = (ready) => {
        if (finished) return;
        finished = true;
        clock.clearTimeout(timer);
        image.removeEventListener("load", loaded);
        image.removeEventListener("error", failed);
        pending.delete(source);
        // Detached warm-ups must not select another file on a later resize.
        // Pin the decoded file (or cancel) before releasing the width set,
        // otherwise the full-size fallback can start another request.
        if (!ready) image.src = "";
        else if (image.currentSrc && image.src !== image.currentSrc) image.src = image.currentSrc;
        image.removeAttribute?.("srcset");
        image.removeAttribute?.("sizes");
        settle(ready);
      };
      const failed = () => finish(false);
      const loaded = () => {
        if (finished || !image.complete) return;
        if (typeof image.decode !== "function") {
          finish(image.naturalWidth > 0);
          return;
        }
        // A cache hit and its load event can arrive together. A different
        // responsive candidate needs its own decode, even on the same Image.
        const candidate = image.currentSrc || image.src;
        if (decoding?.candidate === candidate) return;
        const request = { candidate };
        decoding = request;
        const decoded = () => {
          if (finished || decoding !== request) return;
          decoding = undefined;
          if (!image.complete || (image.currentSrc || image.src) !== candidate) return;
          // Preserve the load fallback for browsers that reject decode()
          // despite a complete image with usable pixels.
          finish(image.naturalWidth > 0);
        };
        try {
          void image.decode().then(decoded, decoded);
        } catch {
          failed();
        }
      };
      pending.set(source, { promise, image, cancel: failed });
      image.addEventListener("load", loaded);
      image.addEventListener("error", failed, { once: true });
      timer = clock.setTimeout(failed, options.timeout ?? 8000);
      prepare(image, source);
      if (image.complete && image.naturalWidth > 0) loaded();
      return promise;
    },
    dispose() {
      disposed = true;
      for (const request of pending.values()) request.cancel();
    },
  };
}
