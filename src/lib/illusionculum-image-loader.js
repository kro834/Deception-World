/** Compact Illusionculum's full-resolution sources, decoded once and in pairs.
 * Completed sources belong to the caller; this loader retains only pending work. */
export function createIllusionculumImageLoader(environment = globalThis) {
  const pending = new Map();
  const queue = [];
  const active = new Set();
  const decoding = new Set();
  let wakeTimer;
  let disposed = false;
  const timers = {
    set: environment.setTimeout?.bind(environment) ?? setTimeout,
    clear: environment.clearTimeout?.bind(environment) ?? clearTimeout,
  };
  const cancelError = () => new Error("Illusionculum image request cancelled");
  const fallback = (src, signal) =>
    new Promise((resolve, reject) => {
      const ImageClass = environment.Image;
      if (!ImageClass || signal.aborted) {
        reject(cancelError());
        return;
      }
      const image = new ImageClass();
      image.decoding = "async";
      let done = false;
      let decoding = false;
      let decodeTimer = 0;
      const finish = (error) => {
        if (done) return;
        done = true;
        if (decodeTimer) timers.clear(decodeTimer);
        image.onload = image.onerror = null;
        signal.removeEventListener("abort", abort);
        // A successful image is the source itself: retain its src until the
        // engine releases it. Failed/cancelled requests must release theirs.
        if (error) {
          image.src = "";
          reject(error);
        } else resolve(image);
      };
      const abort = () => finish(cancelError());
      signal.addEventListener("abort", abort, { once: true });
      const ready = () => finish(image.naturalWidth > 0 ? null : new Error("Empty image"));
      image.onload = () => {
        if (done || decoding) return;
        if (image.naturalWidth <= 0 || typeof image.decode !== "function") {
          ready();
          return;
        }
        decoding = true;
        // Safari may use the Image path when bitmap conversion is unavailable.
        // Decode before the first canvas draw when possible, with the shared
        // engine's 500ms optimisation deadline so a stalled decoder cannot
        // hold an already loaded figure or the entry's clock indefinitely.
        decodeTimer = timers.set(ready, 500);
        void Promise.resolve().then(() => image.decode()).then(ready, ready);
      };
      image.onerror = () => finish(new Error("Illusionculum image failed"));
      image.src = src;
    });
  const read = async (job) => {
    const signal = job.controller.signal;
    // createImageBitmap cannot be aborted. While a timed-out conversion
    // drains, use the existing Image path instead of stacking more decoders.
    if ([...decoding].some((other) => other.settled)) return fallback(job.src, signal);
    if (
      typeof environment.createImageBitmap === "function" &&
      typeof environment.fetch === "function"
    ) {
      try {
        const response = await environment.fetch(job.src, {
          cache: "force-cache",
          mode: "same-origin",
          credentials: "same-origin",
          signal,
        });
        if (signal.aborted) throw cancelError();
        if (!response.ok) throw new Error("Illusionculum image fetch failed");
        const blob = await response.blob();
        if (signal.aborted) throw cancelError();
        decoding.add(job);
        let bitmap;
        try {
          bitmap = await environment.createImageBitmap(blob);
        } finally {
          decoding.delete(job);
        }
        if (signal.aborted || disposed || job.settled) {
          bitmap.close?.();
          throw cancelError();
        }
        return bitmap;
      } catch (error) {
        if (signal.aborted || disposed || job.settled) throw error;
        return fallback(job.src, signal);
      }
    }
    return fallback(job.src, signal);
  };
  const pump = () => {
    while (!disposed && active.size < 2 && queue.length) {
      const job = queue.shift();
      if (job.settled) continue;
      active.add(job);
      void read(job)
        .then(
          (source) => {
            if (job.settled || disposed) source.close?.();
            else job.finish(null, source);
          },
          (error) => job.finish(error),
        )
        .finally(() => {
          if (active.delete(job)) pump();
        });
    }
  };
  return {
    load(src) {
      if (disposed) return Promise.reject(cancelError());
      if (pending.has(src)) return pending.get(src).promise;
      const controller = new AbortController();
      const job = { src, controller, settled: false, promise: null, finish: null };
      job.promise = new Promise((resolve, reject) => {
        job.finish = (error, source) => {
          if (job.settled) return;
          job.settled = true;
          timers.clear(job.timer);
          if (pending.get(src) === job) pending.delete(src);
          if (error) {
            controller.abort();
            reject(error);
          } else resolve(source);
        };
        job.timer = timers.set(() => {
          // Free this slot for a fresh attempt even when the old API never
          // settles. Do not start the rest of an expiring batch here.
          if (!active.delete(job)) {
            const index = queue.indexOf(job);
            if (index >= 0) queue.splice(index, 1);
          }
          job.finish(new Error("Illusionculum image timeout"));
          // Let simultaneous deadlines run first. A later selection in the
          // queue still has time left and must not wait for another input.
          if (!queue.length) {
            timers.clear(wakeTimer);
            wakeTimer = undefined;
          } else if (wakeTimer === undefined) {
            wakeTimer = timers.set(() => {
              wakeTimer = undefined;
              pump();
            }, 0);
          }
        }, 8000);
      });
      pending.set(src, job);
      queue.push(job);
      pump();
      return job.promise;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      timers.clear(wakeTimer);
      for (const job of pending.values()) job.finish(cancelError());
      queue.length = 0;
    },
  };
}
