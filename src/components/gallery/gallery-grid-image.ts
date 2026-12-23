import { autoSizedImageRef } from "../../lib/auto-sized-image.ts";
import type { GalleryDensity } from "./gallery-display-preferences.ts";

// The collection uses justified flex rows, not a fixed number of columns.
// Let lazy images select their existing candidates from the actual painted
// width, including the user's density choice and the surrounding works.
// Older engines keep conservative viewport fallbacks. Compact intentionally
// retains the standard fallback: flex growth can make an individual compact
// work wider than a column estimate would suggest. No source is downsampled.
// A portrait can hang alone on a phone (gallery-hang.ts), at the full measure.
const STANDARD_PORTRAIT = "(max-width: 700px) 92vw, (max-width: 1020px) 30vw, 22vw";
const STANDARD_LANDSCAPE = "(max-width: 700px) 92vw, (max-width: 1020px) 60vw, 44vw";
const SPACIOUS = "(max-width: 700px) 92vw, (max-width: 1020px) 75vw, 60vw";

// React can attach a different density ref to the same node. Retain its
// sources only for that node, without keeping any removed card alive.
const detachedSources = new WeakMap<HTMLImageElement, { src: string; srcset: string }>();

function presentation(fallback: string) {
  const sizes = `auto, ${fallback}`;
  const attachAutoSizes = autoSizedImageRef(sizes);
  return {
    sizes,
    ref(image: HTMLImageElement | null) {
      if (!image) return;
      const controller = priorityController();
      const wasPrioritized = controller.reattach(image);
      const detachAutoSizes =
        wasPrioritized || image.sizes === sizes
          ? () => image.removeAttribute("sizes")
          : attachAutoSizes(image);
      const detached = detachedSources.get(image);
      if (detached) {
        detachedSources.delete(image);
        if (!image.hasAttribute("srcset")) image.srcset = detached.srcset;
        if (!image.hasAttribute("src")) image.setAttribute("src", detached.src);
      }
      return () => {
        // Removing sizes first means 100vw. Even a disappearing card can then
        // download a larger image when filtering, navigating or leaving the page.
        const src = image.srcset && image.getAttribute("src");
        if (src) {
          detachedSources.set(image, { src, srcset: image.srcset });
          image.removeAttribute("src");
          image.removeAttribute("srcset");
        }
        controller.restore(image);
        detachAutoSizes?.();
      };
    },
  };
}

// These three refs are shared and stable across ordinary page rerenders.
// Each attachment still owns its cleanup, which removes auto sizes before
// React detaches the image (including filtering, navigation and StrictMode).
const portrait = presentation(STANDARD_PORTRAIT);
const landscape = presentation(STANDARD_LANDSCAPE);
const spacious = presentation(SPACIOUS);

// The wall's peak (gallery-hang.ts) runs to the window's edges where it hangs
// alone. In コンパクト that is on a phone only.
const peak = presentation("min(100vw, 1493px)");
const peakOnPhone = presentation("(max-width: 540px) 100vw, (max-width: 1020px) 60vw, 44vw");

/** For the peak alone, with its `fullSrcSet`: the wall's own candidates end at 900px. */
export function galleryPeakImage(everywhere: boolean) {
  return everywhere ? peak : peakOnPhone;
}

export function galleryGridImage(density: GalleryDensity, width: number, height: number) {
  if (density === "spacious") return spacious;
  return width > height ? landscape : portrait;
}

type FirstRowImageRequest = {
  original: Record<"sizes" | "loading" | "fetchpriority", string | null>;
  resizeObserver?: ResizeObserver;
  onWindowResize?: () => void;
  onLoad: () => void;
  onError: () => void;
  eager: boolean;
};

type EarlyGalleryCard = {
  opener: HTMLAnchorElement;
  id: string;
  keyboard: boolean;
  page: string;
  source: string;
};

type FirstRowPriorityController = {
  prioritize(grid: HTMLElement | null, eager?: boolean): number;
  reattach(image: HTMLImageElement): boolean;
  restore(image: HTMLImageElement): void;
  dispose(): void;
  handoff(): EarlyGalleryCard | undefined;
};

type FirstRowPriorityWindow = Window & {
  __galleryFirstRowPriorityController?: FirstRowPriorityController;
};

/** Self-contained so SSR and client callers share one request/restore routine. */
function createGalleryFirstRowPriorityController(): FirstRowPriorityController {
  const requests = new WeakMap<HTMLImageElement, FirstRowImageRequest>();
  const activeImages = new Set<HTMLImageElement>();

  function setAttribute(image: HTMLImageElement, name: string, value: string | null) {
    if (value === null) image.removeAttribute(name);
    else image.setAttribute(name, value);
  }

  function setMeasuredSize(image: HTMLImageElement) {
    const width = image.getBoundingClientRect().width;
    if (width > 0) image.setAttribute("sizes", `${width.toFixed(2)}px`);
  }

  function restore(image: HTMLImageElement) {
    const request = requests.get(image);
    if (!request) return;
    requests.delete(image);
    activeImages.delete(image);
    image.removeEventListener("load", request.onLoad);
    image.removeEventListener("error", request.onError);
    request.resizeObserver?.disconnect();
    if (request.onWindowResize && typeof window !== "undefined")
      window.removeEventListener("resize", request.onWindowResize);
    setAttribute(image, "loading", request.original.loading);
    setAttribute(image, "sizes", request.original.sizes);
    setAttribute(image, "fetchpriority", request.original.fetchpriority);
  }

  function reattach(image: HTMLImageElement) {
    const request = requests.get(image);
    if (!request) return false;
    image.setAttribute("fetchpriority", "high");
    if (request.eager) {
      setMeasuredSize(image);
      image.setAttribute("loading", "eager");
    }
    return true;
  }

  function startImage(image: HTMLImageElement, eager: boolean) {
    if (image.complete) return false;
    const current = requests.get(image);
    if (current) {
      if (!eager || current.eager) return false;
      current.eager = true;
      setMeasuredSize(image);
      if (current.resizeObserver) current.resizeObserver.observe(image);
      else if (typeof window !== "undefined") {
        current.onWindowResize = () => {
          if (requests.get(image) === current) setMeasuredSize(image);
        };
        window.addEventListener("resize", current.onWindowResize, { passive: true });
      }
      image.setAttribute("loading", "eager");
      return true;
    }

    const request: FirstRowImageRequest = {
      original: {
        sizes: image.getAttribute("sizes"),
        loading: image.getAttribute("loading"),
        fetchpriority: image.getAttribute("fetchpriority"),
      },
      onLoad: () => restore(image),
      onError: () => restore(image),
      eager,
    };
    requests.set(image, request);
    activeImages.add(image);
    image.addEventListener("load", request.onLoad, { once: true });
    image.addEventListener("error", request.onError, { once: true });
    if (eager) {
      setMeasuredSize(image);
      if (typeof ResizeObserver !== "undefined") {
        request.resizeObserver = new ResizeObserver(() => {
          if (requests.get(image) === request) setMeasuredSize(image);
        });
        request.resizeObserver.observe(image);
      } else if (typeof window !== "undefined") {
        request.onWindowResize = () => {
          if (requests.get(image) === request) setMeasuredSize(image);
        };
        window.addEventListener("resize", request.onWindowResize, { passive: true });
      }
      image.setAttribute("fetchpriority", "high");
      // Set actual width before eager starts responsive source selection.
      image.setAttribute("loading", "eager");
    } else image.setAttribute("fetchpriority", "high");
    return true;
  }

  function prioritize(grid: HTMLElement | null, requestedEager = true) {
    if (!grid) return 0;
    const eager =
      requestedEager &&
      (typeof getComputedStyle === "undefined" || getComputedStyle(grid).display === "flex");
    let firstTop: number | undefined;
    let count = 0;
    for (const child of Array.from(grid.children)) {
      const item = child as HTMLElement;
      const bounds = item.getBoundingClientRect();
      if (bounds.width <= 0 || bounds.height <= 0) continue;
      if (firstTop === undefined) firstTop = bounds.top;
      else if (bounds.top > firstTop + 1) break;
      const image = item.querySelector("img");
      if (image && startImage(image, eager)) count++;
    }
    return count;
  }

  function dispose() {
    for (const image of Array.from(activeImages)) restore(image);
  }

  return { prioritize, reattach, restore, dispose, handoff: () => undefined };
}

function installGalleryFirstRowPriorityBridge(createController: () => FirstRowPriorityController) {
  const host = window as FirstRowPriorityWindow;
  if (host.__galleryFirstRowPriorityController) return;
  const controller = createController();
  let active = true;
  // A streamed grid can accept a tap before its viewer is hydrated. Hold
  // only a trusted, unmodified catalogue selection, for this document.
  // A failed app start must still open the same ordinary image link.
  let pending: EarlyGalleryCard | undefined;
  let stopPending: (() => void) | undefined;
  const take = () => {
    const card = pending;
    stopPending?.();
    if (
      card && card.opener.isConnected && !document.hidden && !card.opener.closest("[inert],[hidden]") &&
      window.location.href === card.page && card.opener.href === card.source
    ) return card;
  };
  const hold = (opener: HTMLAnchorElement, event: MouseEvent) => {
    const id = opener.closest<HTMLElement>("[data-gallery-artwork]")?.dataset.galleryArtwork;
    if (
      !id || !/^g\d{2,3}$/.test(id) || opener.origin !== window.location.origin ||
      !opener.pathname.startsWith("/gallery/" + id + "-") ||
      !/^\/gallery\/g\d{2,3}-\d+\.webp$/.test(opener.pathname) || opener.search || opener.hash ||
      opener.hasAttribute("download") || (opener.target && opener.target !== "_self") ||
      opener.closest("[inert],[hidden]") || new URL(window.location.href).searchParams.has("work")
    ) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    stopPending?.();
    const events = new AbortController();
    const options = { capture: true, signal: events.signal };
    const fallback = window.setTimeout(() => {
      const card = take();
      if (card) window.location.assign(card.source);
    }, 3500);
    const cancel = () => {
      window.clearTimeout(fallback);
      events.abort();
      pending = undefined;
      stopPending = undefined;
    };
    stopPending = cancel;
    pending = { opener, id, keyboard: event.detail === 0, page: window.location.href, source: opener.href };
    for (const type of ["pagehide", "popstate", "hashchange", "pointerdown", "wheel"])
      window.addEventListener(type, cancel, options);
    document.addEventListener("visibilitychange", cancel, options);
    window.addEventListener("keydown", (key) => {
      if (!key.isComposing && (key.key === "Escape" || key.key === "Tab")) cancel();
    }, options);
  };
  const onClick = (event: MouseEvent) => {
    if (
      !active ||
      (window.location.pathname !== "/gallery" && window.location.pathname !== "/gallery/") ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (event.isTrusted && !document.hidden) {
      const opener = target.closest<HTMLAnchorElement>(".gallery-grid a.gallery-work-open");
      if (opener) return hold(opener, event);
    }
    if (!target.closest('a[href="#gallery-collection"]')) return;
    controller.prioritize(document.querySelector("#gallery-collection .gallery-grid"), true);
  };
  const onHashChange = () => {
    if (active && window.location.hash === "#gallery-collection")
      controller.prioritize(document.querySelector("#gallery-collection .gallery-grid"), false);
  };
  const onReady = () => {
    document.removeEventListener("DOMContentLoaded", onReady);
    onHashChange();
  };
  const handoff = () => {
    if (!active) return;
    active = false;
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("DOMContentLoaded", onReady);
    window.removeEventListener("hashchange", onHashChange);
    return take();
  };
  controller.handoff = handoff;
  host.__galleryFirstRowPriorityController = controller;
  document.addEventListener("click", onClick, true);
  window.addEventListener("hashchange", onHashChange);
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", onReady, { once: true });
  else onReady();
}

export function galleryFirstRowPriorityBridgeScript() {
  return `(${installGalleryFirstRowPriorityBridge.toString()})(${createGalleryFirstRowPriorityController.toString()});`;
}

const localPriorityController = createGalleryFirstRowPriorityController();

function priorityController() {
  return typeof window === "undefined"
    ? localPriorityController
    : ((window as FirstRowPriorityWindow).__galleryFirstRowPriorityController ??
        localPriorityController);
}

export function prioritizeGalleryFirstRow(grid: HTMLElement | null, eager = true) {
  return priorityController().prioritize(grid, eager);
}

export function handoffGalleryFirstRowPriorityBridge() {
  return priorityController().handoff();
}

export function disposeGalleryFirstRowPriorityController() {
  const controller = priorityController();
  controller.handoff();
  controller.dispose();
  if (typeof window !== "undefined") {
    const host = window as FirstRowPriorityWindow;
    if (host.__galleryFirstRowPriorityController === controller)
      delete host.__galleryFirstRowPriorityController;
  }
}
