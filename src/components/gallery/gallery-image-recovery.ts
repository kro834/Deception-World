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
  const pending = new Map<HTMLImageElement, () => void>();
  function queue(image: HTMLImageElement) {
    if (pending.has(image) || !image.currentSrc || new URL(image.currentSrc).search) return;
    let timer: number | undefined;
    function cancel() {
      window.clearTimeout(timer);
      window.removeEventListener("online", retry);
      pending.delete(image);
    }
    function retry() {
      if (!navigator.onLine) {
        window.addEventListener("online", retry);
        return;
      }
      cancel();
      if (root.contains(image) && image.matches(selector)) retryGalleryCandidate(image);
    }
    pending.set(image, cancel);
    if (navigator.onLine) timer = window.setTimeout(retry, IMAGE_RECOVERY_DELAY);
    else window.addEventListener("online", retry);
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
    for (const cancel of pending.values()) cancel();
  };
}

export function recoverGalleryThumbnails(main: HTMLElement | null) {
  if (main) return watchCatalogue(main, "img[data-gallery-thumbnail]");
}

// The parser-started print may already be broken when React adopts it.
export function recoverGalleryPrint(link: HTMLAnchorElement | null) {
  const print = link?.querySelector("img");
  if (!link || !print) return;
  print.dataset.artworkFallback = "catalogue";
  return watchCatalogue(link, "img");
}
