import { useEffect, type RefObject } from "react";

/** One wait before a failed picture is asked for again. */
export const IMAGE_RECOVERY_DELAY = 1500;

/** The gallery viewer's cache-busting retry mark, shared by every recovering image. */
export function imageRetrySource(source: string, attempt: number): string {
  if (!attempt) return source;
  const hash = source.indexOf("#");
  const url = hash < 0 ? source : source.slice(0, hash);
  const fragment = hash < 0 ? "" : source.slice(hash);
  return `${url}${url.includes("?") ? "&" : "?"}retry=${attempt}${fragment}`;
}

/** The candidate that failed (a srcset's own pick included), as a same-origin
 * path where it can be, with one retry mark. Inline and blob data are left. */
export function imageRecoverySource(failed: string, origin?: string): string | null {
  if (!failed || /^(?:data|blob):/i.test(failed)) return null;
  let source = failed;
  if (origin) {
    try {
      const url = new URL(failed, origin);
      if (url.origin === origin) source = `${url.pathname}${url.search}${url.hash}`;
    } catch {
      return null;
    }
  }
  return imageRetrySource(source, 1);
}

type RecoveringImage = Pick<
  HTMLImageElement,
  | "currentSrc"
  | "complete"
  | "naturalWidth"
  | "isConnected"
  | "localName"
  | "matches"
  | "getAttribute"
  | "setAttribute"
  | "removeAttribute"
>;

type RecoveryRoot = Pick<HTMLElement, "addEventListener" | "removeEventListener"> & {
  querySelectorAll(selector: string): Iterable<RecoveringImage> | ArrayLike<RecoveringImage>;
};

type RecoveryView = Pick<
  Window,
  "setTimeout" | "clearTimeout" | "addEventListener" | "removeEventListener"
> & {
  navigator: { onLine?: boolean };
  location: { origin: string };
};

/**
 * Ask once more for a picture under `root` that failed to load: after a short
 * wait, or when the network comes back if the browser is offline. The retry
 * keeps the element (layout, alt text, classes) and asks for the very
 * candidate that failed, without srcset, so the browser cannot swap sizes.
 * A retry that fails too is left as it is: nothing loops.
 */
export function watchImageRecovery(
  root: RecoveryRoot,
  selector: string,
  view: RecoveryView,
  delay = IMAGE_RECOVERY_DELAY,
): () => void {
  const retried = new WeakMap<RecoveringImage, string>();
  const pending = new Map<RecoveringImage, () => void>();
  const recover = (image: RecoveringImage) => {
    if (pending.has(image) || !image.matches(selector)) return;
    const attribute = image.getAttribute("src") ?? "";
    // This element's own retry failed as well.
    if (retried.get(image) === attribute) return;
    const found = imageRecoverySource(image.currentSrc || attribute, view.location.origin);
    if (!found) return;
    const next: string = found;
    let timer: number | undefined;
    const settle = () => {
      if (timer !== undefined) view.clearTimeout(timer);
      view.removeEventListener("online", run);
      pending.delete(image);
    };
    function run() {
      settle();
      // Another picture (the next rider, work or episode) took this element.
      if (!image.isConnected || (image.getAttribute("src") ?? "") !== attribute) return;
      retried.set(image, next);
      image.removeAttribute("srcset");
      image.setAttribute("src", next);
    }
    pending.set(image, settle);
    if (view.navigator.onLine === false) view.addEventListener("online", run);
    else timer = view.setTimeout(run, delay);
  };
  const failed = (event: Event) => {
    const target = event.target as RecoveringImage | null;
    if (target?.localName === "img") recover(target);
  };
  // Load errors do not bubble; the capture phase still passes through the root.
  root.addEventListener("error", failed, true);
  // A server-rendered picture may have failed before this listener existed.
  for (const image of Array.from(root.querySelectorAll(selector))) {
    if (
      image.localName === "img" &&
      image.complete &&
      image.naturalWidth === 0 &&
      (image.currentSrc || image.getAttribute("src")) &&
      !/\.svg(?:[?#]|$)/i.test(image.currentSrc || image.getAttribute("src") || "")
    )
      recover(image);
  }
  return () => {
    root.removeEventListener("error", failed, true);
    for (const settle of Array.from(pending.values())) settle();
  };
}

/** Recover failed pictures inside the referenced element (see watchImageRecovery). */
export function useImageRecovery(rootRef: RefObject<HTMLElement | null>, selector = "img"): void {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    return watchImageRecovery(root, selector, window);
  }, [rootRef, selector]);
}
