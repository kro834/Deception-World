import { DREAM_CHAPTER_HERO_ART, DREAM_CHAPTER_LOGO, WORLD_ENTER_ASSETS } from "./entry-artwork.ts";
import { SWEET_WAR_LOGO, SWEET_WAR_SIZES, SWEET_WAR_SRCSET } from "./sweet-war.ts";
import { preloadIllusionculumAssembly } from "./illusionculum-preload.ts";
import { rexonanceImage } from "./rexonance-images.ts";
import { REXONANCE_SITE_ARTWORK } from "./rexonance-site-artwork.ts";
import { FAR_FROM_SAGA_KEY_VISUAL, farFromImage } from "./far-from-saga-artwork.ts";
import { ILLUSIONCULUM_ENTRY_CUTOUT, ILLUSIONCULUM_HERO, illusionculumCutoutImage, illusionculumHeroImage } from "./illusionculum-saga-artwork.ts";
import { META_UNITAS_KEY_VISUAL, metaUnitasImage } from "./meta-unitas-saga-artwork.ts";
import { TELOBOROS_FORMS, TELOBOROS_PORTRAIT_SIZES } from "./teloboros-artwork.ts";
// Keep these lightweight delivery paths local: importing the generated suit
// registries here would pull full rig and atlas metadata into the global entry.
const ILLUSIONCULUM_RX_UNDERSUIT = "/illusionculum-suit-20261023/undersuit-cosmic-20261205.webp";
const META_UNITAS_RX_UNDERSUIT = "/meta-unitas-rx-suit-20261023/undersuit-cosmic-20261205.webp";
const TELOBOROS_RX_UNDERSUIT = "/teloboros-rx-suit-20261203/undersuit-cosmic-20261205.webp";
import { UNITAS_DRIVER as META_UNITAS_RX_DRIVER_STANDIN } from "./meta-unitas-driver-assets.js";
import { dossierImage, riderPortraitImage } from "./dossier-images.ts";
import { DREAM_COVER_IMAGE, DREAM_COVER_LOGO, episodeHeroImage, posterImage, WORLD_BACKDROP_SIZES } from "./thumbnail-images.ts";

const KNOWN_BYTES: Record<string, number> = {
  "/deception-world-poster-delivery.webp": 314382,
  "/poster-card-03.jpeg": 293500,
  "/poster-card-04.jpeg": 369600,
  "/poster-card-05.jpeg": 537900,
  "/poster-card-06.jpeg": 535600,
  "/poster-card-07.jpeg": 343800,
  "/poster-card-08.jpeg": 453700,
  "/poster-card-10.jpeg": 382400,
  "/episode-05-farce.jpeg": 320800,
  "/manager-lejas.jpeg": 283500,
  "/manager-lejas-portrait.jpeg": 280014,
  "/manager-lejas-rider.jpeg": 570400,
  "/manager-rex-loi.jpeg": 516600,
  "/manager-shuza.jpeg": 572000,
  "/manager-reemu.jpeg": 801600,
  "/manager-zeus.jpeg": 478105,
  "/manager-zeus-detail.jpeg": 508258,
  "/manager-opus.jpeg": 342588,
  "/manager-opus-rider.jpeg": 451880,
  "/rider-saga.jpeg": 298800,
  "/dream-chapter-logo-delivery.webp": 69332,
  "/dream-chapter-poster-05-delivery.webp": 138154,
  [REXONANCE_SITE_ARTWORK.standard]: 502462,
  "/saga-extreme-middle-20261006.webp": 332708,
  "/final-stage-logo.webp": 106600,
  [SWEET_WAR_LOGO]: 80038,
  [assetKey(FAR_FROM_SAGA_KEY_VISUAL.src)]: 475884,
  [ILLUSIONCULUM_HERO.src]: 434218,
  [ILLUSIONCULUM_ENTRY_CUTOUT.src]: 315494,
  [ILLUSIONCULUM_RX_UNDERSUIT]: 83972,
  "/illusionculum-suit-20261023/driver-standin.webp": 29826,
  "/illusionculum-saga-20261023/orb-left-standard-256.webp": 19416,
  "/illusionculum-saga-20261023/orb-right-standard-256.webp": 19212,
  [META_UNITAS_KEY_VISUAL.src]: 323252,
  [META_UNITAS_RX_UNDERSUIT]: 83396,
  [TELOBOROS_RX_UNDERSUIT]: 86386,
};

export { DREAM_CHAPTER_HERO_ART, DREAM_CHAPTER_LOGO, WORLD_ENTER_ASSETS };

export const DREAM_CHAPTER_ENTER_ASSETS = [DREAM_CHAPTER_LOGO, DREAM_CHAPTER_HERO_ART] as const;

export const REXONANCE_SAGA_ENTER_ASSETS = [REXONANCE_SITE_ARTWORK.standard] as const;

export const EXTREME_SAGA_ENTER_ASSETS = ["/saga-extreme-middle-20261006.webp"] as const;

export const SWEET_WAR_ENTER_ASSETS = [SWEET_WAR_LOGO] as const;
export const FINAL_STAGE_ENTER_ASSETS = ["/final-stage-logo.webp"] as const;

export const FAR_FROM_SAGA_ENTER_ASSETS = [FAR_FROM_SAGA_KEY_VISUAL.src] as const;

// The destination hero and entry's first painted frame. The full cutout and
// orbit sprites belong to later page views; decoding them beside assembly
// delayed the first call even though the entry does not render them.
export const ILLUSIONCULUM_SAGA_ENTER_ASSETS = [
  ILLUSIONCULUM_HERO.src,
  ILLUSIONCULUM_RX_UNDERSUIT,
  "/illusionculum-suit-20261023/driver-standin.webp",
] as const;
// META UNITAS SAGA (2026-10-23): its key visual, ミドル (meta-unitas-saga-artwork.ts).
// The entry's first frame (the wearer and the driver) warm with the key
// visual, on intent, through the same preloadAssets as every site's.
export const META_UNITAS_SAGA_ENTER_ASSETS = [
  META_UNITAS_RX_UNDERSUIT,
  META_UNITAS_RX_DRIVER_STANDIN,
  META_UNITAS_KEY_VISUAL.src,
] as const;

// The entry's first suit frame (Rexonance's undersuit with S-Quasar's driver
// worn, src/lib/teloboros-rx-suit.ts) and the Max portrait are shared with
// the destination. The portrait warms through the hero's own srcset and
// sizes (responsiveImage below), so it fetches the file the hero paints.
// Keep this warm-up separate from the suit's plates.
export const TELOBOROS_SAGA_ENTER_ASSETS = [
  TELOBOROS_RX_UNDERSUIT,
  "/teloboros-rx-suit-20261203/driver-standin.webp?v=20261205",
  TELOBOROS_FORMS.max.portrait,
] as const;

export const MANAGER_ASSETS = {
  zeus: ["/manager-zeus-detail.jpeg?v=20260823-2"],
  lejas: ["/manager-lejas.jpeg"],
  opus: ["/manager-opus.jpeg"],
  "rex-loi": ["/manager-rex-loi.jpeg"],
  shuza: ["/manager-shuza.jpeg"],
  reemu: ["/manager-reemu.jpeg"],
} as const;

// Every width set the site publishes, keyed by its canonical file.
function responsiveImage(url: string) {
  if (url === SWEET_WAR_LOGO) return { srcSet: SWEET_WAR_SRCSET, sizes: SWEET_WAR_SIZES };
  if (url === DREAM_CHAPTER_HERO_ART) return DREAM_COVER_IMAGE;
  if (url === DREAM_CHAPTER_LOGO) return DREAM_COVER_LOGO;
  // The handoff and its WebGL texture cover the viewport, unlike the
  // height-limited poster on a direct visit.
  if (url === WORLD_ENTER_ASSETS[0]) return posterImage(url, WORLD_BACKDROP_SIZES);
  if (url === FAR_FROM_SAGA_KEY_VISUAL.src) return farFromImage("middle");
  if (url === ILLUSIONCULUM_HERO.src) return illusionculumHeroImage();
  if (url === ILLUSIONCULUM_ENTRY_CUTOUT.src) return illusionculumCutoutImage("standard");
  if (url === META_UNITAS_KEY_VISUAL.src) return metaUnitasImage("middle");
  if (url === TELOBOROS_FORMS.max.portrait)
    return { srcSet: TELOBOROS_FORMS.max.srcSet, sizes: TELOBOROS_PORTRAIT_SIZES };
  return episodeHeroImage(url) ?? { ...dossierImage(url), ...riderPortraitImage(url), ...rexonanceImage(url) };
}

const warmed = new Set<string>();
// A joined title warm-up can take the same detached image. Only the in-flight
// promise carries it; the settled URL and readiness caches stay metadata-only.
type AssetResult = boolean | HTMLImageElement;
const inFlight = new Map<string, Promise<AssetResult>>();
// The file each image warm-up picked (its Image's currentSrc), and the
// warm-ups still choosing. A covered entry paints the destination as a CSS
// background, which cannot follow a srcset: it asks here for the same file.
const picked = new Map<string, string>();
const warmImages = new Map<string, HTMLImageElement>();

// The landing image is mounted only after the suit finishes. Keep its single
// decoded candidate available across that gap, even on a cache revalidation.
// The displayed image takes over on load. A failed arrival releases it too.
export function releaseRexonanceHero() {
  return warmImages.delete(REXONANCE_SITE_ARTWORK.standard);
}

// The file a warm-up of `url` fetches: the one it picked, else (a single
// candidate with no descriptor, as every rider's delivery WebP) the file
// every device picks. A width set still choosing falls back to the URL.
export function warmedSource(url: string) {
  const known = picked.get(url) || warmImages.get(url)?.currentSrc;
  if (known) return known;
  const { srcSet, sizes } = responsiveImage(url);
  const only = srcSet?.trim();
  if (only && !sizes && !/[\s,]/.test(only)) return only;
  return url;
}

function assetReady(url: string) {
  return warmed.has(url);
}

export function assetsWarmed(urls: readonly string[]) {
  return urls.length > 0 && urls.every(assetReady);
}

function assetKey(url: string) {
  return url.split("?")[0];
}

const IMAGE_ASSET_PATTERN = /\.(?:avif|gif|jpe?g|png|svg|webp)(?:[?#]|$)/i;
export const ASSET_REQUEST_TIMEOUT_MS = 12000;

type AssetPriority = "auto" | "low" | "high";

async function decodeImageAsset(url: string, signal: AbortSignal, priority: AssetPriority) {
  if (!IMAGE_ASSET_PATTERN.test(url) || typeof Image === "undefined") return true;

  const image = new Image();
  image.decoding = "async";
  image.fetchPriority = priority;

  return new Promise<AssetResult>((resolve) => {
    let settled = false;
    const finish = (loaded: boolean) => {
      if (settled) return;
      settled = true;
      image.onload = null;
      image.onerror = null;
      signal.removeEventListener("abort", abort);
      const selected = loaded && !signal.aborted ? image.currentSrc : "";
      if ((!selected || url !== REXONANCE_SITE_ARTWORK.standard) && warmImages.get(url) === image)
        warmImages.delete(url);
      if (selected) {
        picked.set(url, selected);
        // Pin the decoded candidate before dropping responsive selection:
        // Chromium releases its viewport listener without a fallback request.
        // Removing every source instead leaves its native Image listener alive.
        image.src = selected;
      } else if (image.complete === false) {
        // As in releasePendingImage: an empty source ends native waiting
        // in Chromium. Set it before WebKit can fall back to the full art.
        image.src = "";
      } else image.removeAttribute?.("src");
      image.removeAttribute?.("srcset");
      image.removeAttribute?.("sizes");
      resolve(
        selected && url === WORLD_ENTER_ASSETS[0] && typeof image.decode === "function"
          ? image
          : loaded && !signal.aborted,
      );
    };
    const abort = () => {
      finish(false);
    };
    if (signal.aborted) {
      abort();
      return;
    }
    // Starting decode during a stalled transfer can keep a native image
    // alive after its URL is cleared. Let load start the decode instead.
    let decoding = false;
    const decodeLoaded = () => {
      if (settled || decoding) return;
      if (typeof image.decode !== "function") {
        finish(image.naturalWidth > 0);
        return;
      }
      decoding = true;
      try {
        void image.decode().then(
          () => finish(image.naturalWidth > 0),
          () => finish(false),
        );
      } catch {
        // A decoder may throw before returning its promise. Release the same
        // responsive candidate and abort listener as an asynchronous failure;
        // otherwise a failed image can still be picked by an entry cover.
        finish(false);
      }
    };
    signal.addEventListener("abort", abort, { once: true });
    image.onerror = () => finish(false);
    image.onload = decodeLoaded;
    warmImages.set(url, image);
    const responsive = responsiveImage(url);
    if (responsive.srcSet) {
      if (responsive.sizes) image.sizes = responsive.sizes;
      image.srcset = responsive.srcSet;
    }
    image.src = url;
    // A complete cache hit needn't wait for a second task. An image backed
    // only by a decoder may not expose a network-completion flag at all.
    if (image.complete !== false && typeof image.decode === "function") decodeLoaded();
  });
}

// The shared promise must settle even when a browser decoder or stream ignores
// cancellation. Failed attempts are then released from inFlight and retryable.
function withAssetDeadline(task: (signal: AbortSignal) => Promise<AssetResult>) {
  return new Promise<AssetResult>((resolve) => {
    const controller = new AbortController();
    let settled = false;
    const finish = (loaded: AssetResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(loaded);
    };
    const timer = setTimeout(() => {
      controller.abort();
      finish(false);
    }, ASSET_REQUEST_TIMEOUT_MS);
    void Promise.resolve()
      .then(() => task(controller.signal))
      .then(finish, () => finish(false));
  });
}

function emitProgress(received: number[], totals: number[], onProgress: (percent: number) => void) {
  const rec = received.reduce((a, b) => a + b, 0);
  const tot = totals.reduce((a, b) => a + b, 0) || 1;
  onProgress(Math.min(99, Math.round((rec / tot) * 100)));
}

async function pullOne(
  url: string,
  index: number,
  received: number[],
  totals: number[],
  onProgress: (percent: number) => void,
  priority: AssetPriority,
  onWorldImage?: (image: HTMLImageElement) => void,
) {
  if (assetReady(url)) {
    received[index] = totals[index];
    emitProgress(received, totals, onProgress);
    return;
  }
  const key = url;
  let request = inFlight.get(key);
  if (request) {
    promoteQueuedAsset(key, priority);
  } else {
    request = scheduleDecode(key, priority, (demand) => withAssetDeadline(async (signal) => {
      try {
        // Use the browser's image request/cache once. Fetching the same URL
        // first can cause a second request before the decoded image is used.
        if (IMAGE_ASSET_PATTERN.test(url) && typeof Image !== "undefined") {
          return await decodeImageAsset(url, signal, demand);
        }
        const res = await fetch(url, { cache: "force-cache", signal });
        if (signal.aborted) return false;
        if (!res.ok) throw new Error(`Asset request failed: ${res.status}`);
        const headerLen = Number(res.headers.get("content-length"));
        if (Number.isFinite(headerLen) && headerLen > 0) totals[index] = headerLen;
        if (!res.body) {
          received[index] = totals[index];
          emitProgress(received, totals, onProgress);
        } else {
          const reader = res.body.getReader();
          const cancelRead = () => {
            void reader.cancel().catch(() => undefined);
          };
          signal.addEventListener("abort", cancelRead, { once: true });
          let rec = 0;
          try {
            for (;;) {
              const { done, value } = await reader.read();
              if (signal.aborted) return false;
              if (done) break;
              rec += value.byteLength;
              received[index] = rec;
              if (rec > totals[index]) totals[index] = rec;
              emitProgress(received, totals, onProgress);
            }
          } finally {
            signal.removeEventListener("abort", cancelRead);
            reader.releaseLock();
          }
          received[index] = Math.max(received[index], totals[index]);
          emitProgress(received, totals, onProgress);
        }
        const decoded = await decodeImageAsset(url, signal, demand);
        return decoded;
      } catch {
        return false;
      }
    }));
    inFlight.set(key, request);
    void request.finally(() => {
      if (inFlight.get(key) === request) inFlight.delete(key);
    });
  }

  const loaded = await request;
  received[index] = totals[index];
  emitProgress(received, totals, onProgress);
  if (loaded) {
    warmed.add(url);
    if (loaded !== true) onWorldImage?.(loaded);
  }
}

const MAX_CONCURRENT_DECODES_DEFAULT = 4;
const MAX_CONCURRENT_DECODES_LOW = 2;
const priorities = { low: 0, auto: 1, high: 2 };
let activeGlobalDecodes = 0;

// A queue entry belongs to a file, not a caller. A tap can promote an
// unstarted hover without occupying a second slot or restarting a decode.
type DecodeTask = { priority: AssetPriority; start: () => void };
const queued = new Map<string, DecodeTask>();

/** Promote an existing reservation without requesting an unselected file. */
export function promoteQueuedAsset(url: string, priority: AssetPriority = "high") {
  const task = queued.get(url);
  if (!task || priorities[priority] <= priorities[task.priority]) return;
  task.priority = priority;
  startNextDecode();
}

function startNextDecode() {
  if (activeGlobalDecodes >= MAX_CONCURRENT_DECODES_DEFAULT) return;
  let next: DecodeTask | undefined;
  for (const task of queued.values()) {
    if (!next || priorities[task.priority] > priorities[next.priority]) next = task;
    if (next.priority === "high") break;
  }
  if (!next || (next.priority === "low" && activeGlobalDecodes >= MAX_CONCURRENT_DECODES_LOW)) return;
  next.start();
}

function scheduleDecode(
  key: string,
  priority: AssetPriority,
  run: (priority: AssetPriority) => Promise<AssetResult>,
) {
  return new Promise<AssetResult>((resolve) => {
    const task = {
      priority,
      start() {
        queued.delete(key);
        // Connection policy can change while a speculative image waits.
        // Respect taps that promoted it, and let a later intent retry a skip.
        if (task.priority === "low" && skipSpeculation()) {
          resolve(false);
          queueMicrotask(startNextDecode);
          return;
        }
        activeGlobalDecodes++;
        resolve(run(task.priority).finally(() => {
          activeGlobalDecodes--;
          startNextDecode();
        }));
      },
    };
    queued.set(key, task);
    startNextDecode();
  });
}

export function isConstrainedConnection(): boolean {
  if (typeof navigator === "undefined") return false;
  if (navigator.onLine === false) return true;
  const connection = (
    navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }
  ).connection;
  if (!connection) return false;
  return Boolean(
    connection.saveData ||
      connection.effectiveType === "slow-2g" ||
      connection.effectiveType === "2g",
  );
}

function skipSpeculation() {
  return isConstrainedConnection() || (typeof document !== "undefined" && document.hidden);
}

export async function preloadAssets(
  urls: readonly string[],
  onProgress: (percent: number) => void,
  priority: AssetPriority = "auto",
  onWorldImage?: (image: HTMLImageElement) => void,
): Promise<void> {
  // Navigation intent warms compressed assembly bytes alongside the existing
  // first-frame images; it never extends the navigation progress deadline.
  const unique = [...new Set(urls.filter(Boolean))];
  if (unique.length === 0) {
    onProgress(100);
    return;
  }
  if (priority === "low" && skipSpeculation()) {
    onProgress(100);
    return;
  }
  if (urls.includes(ILLUSIONCULUM_HERO.src)) void preloadIllusionculumAssembly({ entry: true });
  const received = unique.map(() => 0);
  const totals = unique.map((u) => KNOWN_BYTES[assetKey(u)] ?? 400000);
  onProgress(0);
  await Promise.all(
    unique.map((url, i) => pullOne(url, i, received, totals, onProgress, priority, onWorldImage)),
  );
  onProgress(100);
}
