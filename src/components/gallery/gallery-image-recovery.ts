import { IMAGE_RECOVERY_DELAY, imageRetrySource } from "../../lib/image-recovery.ts";

// Change just the failed width. Replacing src before dropping srcset would
// make WebKit request the original again, and pin the retry across rotations.
export function retryGalleryCandidate(image: HTMLImageElement) {
  if (!image.complete || image.naturalWidth || !image.currentSrc) return;
  const { pathname, search } = new URL(image.currentSrc);
  if (search || !pathname.startsWith("/gallery/")) return;
  const retry = imageRetrySource(pathname, 1);
  if (image.srcset) {
    const next = image.srcset.replace(`${pathname} `, `${retry} `);
    if (next !== image.srcset) image.srcset = next;
  } else if (image.getAttribute("src") === pathname) image.src = retry;
}

function watchCatalogue(root: HTMLElement, selector: string) {
  const pending = new Map<HTMLImageElement, number>();
  // Search/filter can replace every card while offline. Keep one listener per
  // container and inspect only the images still present when connectivity returns.
  // A frozen tab may not receive online. Listen for its return only while
  // there is an offline failure, then retire all listeners before retrying.
  const signals = ["online", "pageshow", "focus"] as const;
  function stopWaiting() {
    for (const type of signals) window.removeEventListener(type, reconnect);
    document.removeEventListener("visibilitychange", reconnect);
  }
  function reconnect() {
    if (!navigator.onLine || document.hidden) return;
    stopWaiting();
    for (const image of root.querySelectorAll<HTMLImageElement>(selector))
      retryGalleryCandidate(image);
  }
  function waitForConnection() {
    for (const type of signals) window.addEventListener(type, reconnect);
    document.addEventListener("visibilitychange", reconnect);
  }
  function queue(image: HTMLImageElement) {
    if (pending.has(image) || !image.currentSrc || new URL(image.currentSrc).search) return;
    if (!navigator.onLine) return waitForConnection();
    const timer = window.setTimeout(() => {
      pending.delete(image);
      if (!root.contains(image) || !image.matches(selector)) return;
      if (!navigator.onLine) return waitForConnection();
      retryGalleryCandidate(image);
    }, IMAGE_RECOVERY_DELAY);
    pending.set(image, timer);
  }
  function failed(event: Event) {
    if (event.target instanceof HTMLImageElement && event.target.matches(selector))
      queue(event.target);
  }
  root.addEventListener("error", failed, true);
  for (const image of root.querySelectorAll<HTMLImageElement>(selector))
    if (image.complete && !image.naturalWidth) queue(image);
  return () => {
    root.removeEventListener("error", failed, true);
    stopWaiting();
    for (const timer of pending.values()) window.clearTimeout(timer);
  };
}

export function recoverGalleryThumbnails(main: HTMLElement | null) {
  if (main) return watchCatalogue(main, "img[data-gallery-thumbnail]");
}

// The parser-started print may already be broken when React adopts it.
export function recoverGalleryPrint(link: HTMLAnchorElement | null) {
  if (link) return watchCatalogue(link, "img");
}
