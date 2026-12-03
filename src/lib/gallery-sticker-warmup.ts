/* The gallery curtain's stickers must be on the cloth from its first frame.
   When the reader opens the side menu (the way into the gallery), fetch and
   decode all nine at low priority and keep the decoded images referenced, so
   the curtain's <img> elements paint from memory instead of waiting on the
   network or a decode. About 290 KB, so no page pays for them until the menu
   opens (owner's choice, 2026-10-11); skipped under Save-Data and on 2G, where
   the menu link's own warm-up (GuardedLink assets) still runs on intent. */

const STICKER_BATCH_SIZE = 3;
const STICKER_IDLE_TIMEOUT_MS = 250;

const held: HTMLImageElement[] = [];
const ready = new Set<string>();
const pending = new Set<string>();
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

function pumpStickerQueue() {
  if (warmupPaused || typeof Image === "undefined") return;
  while (pending.size < STICKER_BATCH_SIZE && queueOrder.length > 0) {
    const source = queueOrder.shift()!;
    queued.delete(source);
    if (ready.has(source) || pending.has(source)) continue;
    pending.add(source);
    const image = new Image();
    image.decoding = "async";
    image.fetchPriority = "low";
    image.src = source;
    const onDone = () => {
      pending.delete(source);
      if (!warmupPaused && queueOrder.length > 0 && pending.size < STICKER_BATCH_SIZE) {
        scheduleNextBatch(false);
      }
    };
    if (typeof image.decode === "function") {
      void image
        .decode()
        .then(() => {
          ready.add(source);
          held.push(image);
        })
        .catch(() => undefined)
        .finally(onDone);
    } else {
      image.onload = () => {
        ready.add(source);
        held.push(image);
        onDone();
      };
      image.onerror = onDone;
    }
  }
}

/** Keep successful decodes; retry only failed sources on a later menu opening.
 * Defers the first batch by 1 animation frame and caps concurrency at 3 across
 * rapid open/close cycles without duplicating work or dropping queued items. */
export function warmGalleryStickers(sources: readonly string[]) {
  if (typeof Image === "undefined") return;
  warmupPaused = false;
  for (const source of sources) {
    if (!source || ready.has(source) || pending.has(source) || queued.has(source)) continue;
    queued.add(source);
    queueOrder.push(source);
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
  let idle = 0;
  let timer = 0;
  const warm = () => {
    idle = timer = 0;
    if (disposed || !root.hasAttribute("data-side-menu-open")) return;
    const connection = (
      navigator as Navigator & {
        connection?: { saveData?: boolean; effectiveType?: string };
      }
    ).connection;
    if (
      navigator.onLine === false ||
      connection?.saveData ||
      ["slow-2g", "2g"].includes(connection?.effectiveType ?? "")
    )
      return;
    warmGalleryStickers(sources);
  };
  const run = () => {
    if (disposed || idle || timer || !root.hasAttribute("data-side-menu-open")) return;
    if (typeof window.requestIdleCallback === "function") {
      idle = window.requestIdleCallback(warm, { timeout: 600 });
    } else {
      timer = window.setTimeout(warm, 120);
    }
  };
  const observer = new MutationObserver(() => {
    if (root.hasAttribute("data-side-menu-open")) {
      run();
    }
  });
  if (root.hasAttribute("data-side-menu-open")) run();
  observer.observe(root, { attributes: true, attributeFilter: ["data-side-menu-open"] });
  window.addEventListener("online", run);
  return () => {
    disposed = true;
    warmupPaused = true;
    window.removeEventListener("online", run);
    observer.disconnect();
    if (idle && typeof window.cancelIdleCallback === "function") window.cancelIdleCallback(idle);
    if (timer) window.clearTimeout(timer);
    cancelBatchTimers();
  };
}
