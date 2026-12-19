/** Leaving a page releases it (audit #31). An image whose request is still
 * in flight stays alive as a pending activity, and with it everything it
 * reaches: an <img> of a removed page holds that whole page, an Image()
 * loader the closures in its handlers. On a stalled connection that is every
 * visit's page. An empty src ends the request in every case (removing the
 * attribute does not: Chromium keeps the detached element waiting), and the
 * handlers go first so no closure runs for a page that has gone. A finished
 * picture, or anything that is not a real image element, is left as it is. */
export function releasePendingImage(image) {
  if (!image || image.complete !== false) return;
  image.onload = null;
  image.onerror = null;
  // WebKit can immediately fetch src when it stops considering srcset.
  // Retire the fallback first, even on a detached image.
  image.src = "";
  image.removeAttribute("srcset");
}

/** Every unfinished <img> in a removed tree (never a connected one: a
 * component's effect rehearsal must not cancel the live page's pictures). */
export function releasePendingImages(root) {
  if (!root || root.isConnected || typeof root.querySelectorAll !== "function") return;
  for (const image of root.querySelectorAll("img")) releasePendingImage(image);
}

/** A frame or gallery can be replaced without leaving the route. Observe just
 * its stable container. By delivery time moved pictures are connected again. */
export function watchRemovedImages(root) {
  const Observer = root?.ownerDocument?.defaultView?.MutationObserver;
  if (!Observer) return;
  const release = (records) => {
    for (const { removedNodes } of records) {
      for (const node of removedNodes) {
        if (node.nodeType !== 1 || node.isConnected) continue;
        if (node.localName === "img") releasePendingImage(node);
        else if (node.childElementCount) releasePendingImages(node);
      }
    }
  };
  const observer = new Observer(release);
  observer.observe(root, { childList: true, subtree: true });
  return () => {
    // A final swap and unmount can share a task. Disconnect drops queued
    // records, and the discarded frame is no longer under the removed root.
    const pending = observer.takeRecords();
    observer.disconnect();
    release(pending);
    releasePendingImages(root);
  };
}
