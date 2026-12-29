/* The gallery curtain's stickers must be on the cloth from its first frame.
   When the reader opens the side menu (the way into the gallery), fetch and
   decode all nine at low priority and keep the decoded images referenced, so
   the curtain's <img> elements paint from memory instead of waiting on the
   network or a decode. About 290 KB, so no page pays for them until the menu
   opens (owner's choice, 2026-10-11); skipped under Save-Data and on 2G, where
   the menu link's own warm-up (GuardedLink assets) still runs on intent. */

const STICKER_BATCH_SIZE = 3;
const STICKER_IDLE_TIMEOUT_MS = 250;
const STICKER_TIMEOUT_MS = 12000;

type PendingSticker = { cancel: () => void; retryOnFailure: boolean };
const held: HTMLImageElement[] = [];
const ready = new Set<string>();
const pending = new Map<string, PendingSticker>();
const queued = new Set<string>();
const queueOrder: string[] = [];

let batchRaf = 0;
let batchIdle = 0;
let batchTimer = 0;
let batchScheduled = false;
let warmupPaused = false;

function cancelBatchTimers() {
  if (typeof window !== "undefined") {
    if (batchRaf) window.cancelAnimationFrame(batchRaf);
    if (batchIdle && typeof window.cancelIdleCallback === "function") {
      window.cancelIdleCallback(batchIdle);
    }
    if (batchTimer) window.clearTimeout(batchTimer);
  }
  batchRaf = 0;
  batchIdle = 0;
  batchTimer = 0;
  batchScheduled = false;
}

function scheduleNextBatch(deferFrame: boolean) {
  if (warmupPaused || batchScheduled || queueOrder.length === 0) return;
  if (pending.size >= STICKER_BATCH_SIZE) return;

  if (typeof window === "undefined") {
    pumpStickerQueue();
    return;
  }

  batchScheduled = true;
  const runIdle = () => {
    batchRaf = 0;
    if (warmupPaused) {
      batchScheduled = false;
      return;
    }
    if (typeof window.requestIdleCallback === "function") {
      batchIdle = window.requestIdleCallback(
        () => {
          batchIdle = 0;
          batchScheduled = false;
          pumpStickerQueue();
        },
        { timeout: STICKER_IDLE_TIMEOUT_MS },
      );
    } else {
      batchTimer = window.setTimeout(() => {
        batchTimer = 0;
        batchScheduled = false;
        pumpStickerQueue();
      }, 16);
    }
  };

  if (deferFrame && typeof window.requestAnimationFrame === "function") {
    batchRaf = window.requestAnimationFrame(runIdle);
  } else {
    runIdle();
  }
}

function stickerConnection() {
  return (navigator as Navigator & {
    connection?: EventTarget & { saveData?: boolean; effectiveType?: string };
  }).connection;
}

function mayWarmStickers() {
  if (typeof document !== "undefined" && document.hidden) return false;
  if (typeof navigator === "undefined") return true;
  const connection = stickerConnection();
  return navigator.onLine !== false && !connection?.saveData &&
    !["slow-2g", "2g"].includes(connection?.effectiveType ?? "");
}

function queueSticker(source: string) {
  queued.add(source);
  queueOrder.push(source);
}

function pumpStickerQueue() {
  if (warmupPaused || typeof Image === "undefined" || !mayWarmStickers()) return;
  while (pending.size < STICKER_BATCH_SIZE && queueOrder.length > 0) {
    const source = queueOrder.shift()!;
    queued.delete(source);
    if (ready.has(source) || pending.has(source)) continue;
    const image = new Image();
    image.decoding = "async";
    image.fetchPriority = "low";
    // A stalled decoder cannot hold all three slots indefinitely. Each
    // completion owns one reservation, even after the menu opens again.
    const cancel = () => finish(false);
    const request = { cancel, retryOnFailure: false };
    const timer = typeof window === "undefined" ? 0 : window.setTimeout(cancel, STICKER_TIMEOUT_MS);
    const finish = (decoded: boolean) => {
      if (pending.get(source) !== request) return;
      pending.delete(source);
      if (timer) window.clearTimeout(timer);
      image.onload = image.onerror = null;
      if (decoded) {
        ready.add(source);
        held.push(image);
      } else {
        if (!image.complete) image.src = "";
        if (request.retryOnFailure && !warmupPaused) queueSticker(source);
      }
      scheduleNextBatch(false);
    };
    pending.set(source, request);
    if (typeof image.decode === "function") {
      image.src = source;
      try {
        void image.decode().then(() => finish(true), cancel);
      } catch {
        cancel();
      }
    } else {
      image.onload = () => finish(true);
      image.onerror = cancel;
      image.src = source;
    }
  }
}

/** Keep successful decodes; retry failed sources on a later menu opening or reconnect.
 * Defers the first batch by 1 animation frame and caps concurrency at 3 across
 * rapid open/close cycles without duplicating work or dropping queued items. */
export function warmGalleryStickers(sources: readonly string[], retryPending = false) {
  if (typeof Image === "undefined") return;
  warmupPaused = false;
  for (const source of sources) {
    if (!source || ready.has(source) || queued.has(source)) continue;
    const request = pending.get(source);
    if (request) {
      // An offline request may fail after the reconnect pass joins it.
      if (retryPending) request.retryOnFailure = true;
    } else queueSticker(source);
  }
  if (queueOrder.length === 0) return;
  scheduleNextBatch(true);
}

/** When the side menu first opens (html[data-side-menu-open]), warm the
 * stickers, low priority, in an idle slot. Returns a cleanup. */
export function scheduleGalleryStickerWarmup(sources: readonly string[]) {
  if (typeof window === "undefined") return () => undefined;
  const root = document.documentElement;
  let disposed = false;
  let deferred = false;
  let retryPending = false;
  let idle = 0;
  let timer = 0;
  const warm = () => {
    idle = timer = 0;
    if (disposed || !root.hasAttribute("data-side-menu-open")) return;
    deferred = !mayWarmStickers();
    if (deferred) return;
    warmGalleryStickers(sources, retryPending);
    retryPending = false;
  };
  const run = () => {
    if (disposed || idle || timer || !root.hasAttribute("data-side-menu-open")) return;
    if (typeof window.requestIdleCallback === "function") {
      idle = window.requestIdleCallback(warm, { timeout: 600 });
    } else {
      timer = window.setTimeout(warm, 120);
    }
  };
  const pause = () => {
    warmupPaused = true;
    retryPending = false;
    if (idle && typeof window.cancelIdleCallback === "function") window.cancelIdleCallback(idle);
    if (timer) window.clearTimeout(timer);
    idle = timer = 0;
    cancelBatchTimers();
  };
  const observer = new MutationObserver(() => {
    // Keep at most the current three downloads. Opening again resumes the
    // remaining queue, and entering the gallery has its own high-priority path.
    if (root.hasAttribute("data-side-menu-open")) run();
    else pause();
  });
  if (root.hasAttribute("data-side-menu-open")) run();
  observer.observe(root, { attributes: true, attributeFilter: ["data-side-menu-open"] });
  // A changing RTT alone is not a reason to retry a failed URL.
  const resume = () => {
    if (disposed || !root.hasAttribute("data-side-menu-open") || !mayWarmStickers()) return;
    if (deferred) run();
    else scheduleNextBatch(true);
  };
  const onOnline = () => {
    if (disposed || !root.hasAttribute("data-side-menu-open")) return;
    retryPending = true;
    run();
  };
  const connection = stickerConnection();
  window.addEventListener("online", onOnline);
  document.addEventListener("visibilitychange", resume);
  connection?.addEventListener?.("change", resume);
  return () => {
    disposed = true;
    pause();
    window.removeEventListener("online", onOnline);
    document.removeEventListener("visibilitychange", resume);
    connection?.removeEventListener?.("change", resume);
    observer.disconnect();
    pending.forEach((request) => request.cancel());
  };
}
