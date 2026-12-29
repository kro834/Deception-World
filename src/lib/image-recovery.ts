import { useEffect, type RefObject } from "react";

/** One wait before a failed picture is asked for again. */
export const IMAGE_RECOVERY_DELAY = 1500;
// A replacement request can finish without another load/error event. Recheck
// only a known failure that became pending again, with no extra downloads.
const RESIZE_CHECK_DELAYS = [250, 500, 1000, 2000, 4000];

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

type RecoveryRoot = Node & {
  querySelectorAll(selector: string): Iterable<RecoveringImage> | ArrayLike<RecoveringImage>;
};

type RecoveryView = Pick<
  Window,
  "setTimeout" | "clearTimeout" | "addEventListener" | "removeEventListener"
> & {
  navigator: { onLine?: boolean };
  location: { origin: string };
  document: Pick<Document, "hidden" | "addEventListener" | "removeEventListener">;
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
  const pending = new Map<RecoveringImage, { matches: () => boolean; cancel: () => void }>();
  // Online retries have a short timer. An offline wait can last the entire
  // visit: discard old slides and closed exhibit frames as soon as they leave.
  let removals: MutationObserver | undefined;
  const waiting = new Set<() => void>();
  const resumeEvents = ["online", "focus", "pageshow"] as const;

  function resume() {
    if (view.navigator.onLine === false || view.document.hidden) return;
    for (const run of [...waiting]) run();
  }

  function waitForConnection(run: () => void) {
    // A suspended page can miss online. Share its resume listeners across
    // images and keep them only while a retry is waiting for connectivity.
    if (waiting.size === 0) {
      for (const type of resumeEvents) view.addEventListener(type, resume);
      view.document.addEventListener("visibilitychange", resume);
    }
    waiting.add(run);
    const Observer = root.ownerDocument?.defaultView?.MutationObserver;
    if (removals || !Observer) return;
    removals = new Observer((records) => {
      if (!records.some((record) => record.removedNodes.length)) return;
      for (const [image, job] of pending) if (!image.isConnected) job.cancel();
    });
    removals.observe(root, { childList: true, subtree: true });
  }

  function stopWaiting(run: () => void) {
    if (!waiting.delete(run) || waiting.size > 0) return;
    for (const type of resumeEvents) view.removeEventListener(type, resume);
    view.document.removeEventListener("visibilitychange", resume);
  }

  const recover = (image: RecoveringImage, pendingAtHydration = false) => {
    const previous = pending.get(image);
    if (previous?.matches()) return;
    previous?.cancel();
    if (!image.matches(selector)) return;
    const attribute = image.getAttribute("src") ?? "";
    const srcset = image.getAttribute("srcset");
    const candidate = image.currentSrc || attribute;
    const wasComplete = image.complete;
    // This element's own retry failed as well.
    if (!srcset && retried.get(image) === attribute) return;
    const found = imageRecoverySource(candidate, view.location.origin);
    if (!found) return;
    // A reused element can change work, or select a different size without
    // changing src. A second failure should replace only the old reservation.
    const sameSource = () =>
      (image.getAttribute("src") ?? "") === attribute &&
      image.getAttribute("srcset") === srcset;
    const matches = () => sameSource() && (image.currentSrc || attribute) === candidate;
    let timer: number | undefined;
    let resizeCheck = 0;
    const settle = () => {
      if (timer !== undefined) view.clearTimeout(timer);
      stopWaiting(run);
      pending.delete(image);
      if (!pending.size) {
        removals?.disconnect();
        removals = undefined;
      }
    };
    function run() {
      timer = undefined;
      // The slide may have gone away during the delay, before the offline
      // observer could see its removal. Don't keep it until the next reconnect.
      if (!image.isConnected || !image.matches(selector) || !sameSource() || image.naturalWidth > 0) {
        settle();
        return;
      }
      if (view.navigator.onLine === false) {
        waitForConnection(run);
        return;
      }
      settle();
      // During a new request currentSrc can briefly still name the old file.
      if ((wasComplete || pendingAtHydration) && !image.complete) {
        if (srcset && resizeCheck < RESIZE_CHECK_DELAYS.length)
          schedule(RESIZE_CHECK_DELAYS[resizeCheck++]);
        return;
      }
      // A resize can finish with another broken candidate but no second
      // error event. Only retry that candidate within the same source set.
      if (pendingAtHydration && !image.currentSrc) return;
      const next = matches()
        ? found
        : srcset && image.complete && imageRecoverySource(image.currentSrc, view.location.origin);
      if (!next) return;
      retried.set(image, next);
      image.setAttribute("src", next);
      image.removeAttribute("srcset");
    }
    function schedule(wait: number) {
      pending.set(image, { matches, cancel: settle });
      if (view.navigator.onLine === false) run();
      else timer = view.setTimeout(run, wait);
    }
    schedule(delay);
  };
  const failed = (event: Event) => {
    const target = event.target as RecoveringImage | null;
    if (target?.localName === "img") recover(target);
  };
  // Load errors do not bubble; the capture phase still passes through the root.
  root.addEventListener("error", failed, true);
  // A server-rendered picture may have failed before this listener existed.
  for (const image of Array.from(root.querySelectorAll(selector))) {
    // An early error can be followed by a resize before hydration. During
    // that replacement currentSrc is empty, and a second broken candidate
    // need not emit an error. Observe eager sources for the same bounded
    // interval without forcing a download or touching lazy images.
    const pendingAtHydration =
      !image.complete &&
      image.getAttribute("loading") === "eager" &&
      Boolean(image.getAttribute("srcset"));
    if (
      image.localName === "img" &&
      (image.complete || pendingAtHydration) &&
      image.naturalWidth === 0 &&
      (image.currentSrc || image.getAttribute("src")) &&
      !/\.svg(?:[?#]|$)/i.test(image.currentSrc || image.getAttribute("src") || "")
    )
      recover(image, pendingAtHydration);
  }
  return () => {
    root.removeEventListener("error", failed, true);
    for (const request of pending.values()) request.cancel();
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
