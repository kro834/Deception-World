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
 * component's effect rehearsal must not cancel the live page's pictures).
 * Not querySelectorAll: WebKit's document keeps its result, pictures and all,
 * until that tree changes again, and a removed one never does. */
export function releasePendingImages(root) {
  if (!root || root.isConnected || typeof root.getElementsByTagName !== "function") return;
  for (const image of [...root.getElementsByTagName("img")]) releasePendingImage(image);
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

/** The pages of a document: every page is a child of <body> and has a <main>. */
const pagesOf = (document) =>
  [...document.body.children].filter((node) => node.matches("main") || node.querySelector("main"));

const LEAVING = "[data-leaving]";
const LEAVING_RULE = `${["", "::before", "::after"]
  .flatMap((part) => [`${LEAVING}${part}`, `${LEAVING} *${part}`])
  .join(",")}{animation-timeline:auto!important}`;
let leavingSheet = null;

/** Whether the page on screen has to be released that way: in every WebKit
 * browser (on iOS Chrome and Edge too), where one of its animations runs on a
 * scroll or view timeline. Ask as a navigation starts, while style is clean:
 * the release costs a style pass over the page, and most pages need none. */
export function hasScrollTimelines(environment = window) {
  const { document, navigator, CSS } = environment;
  if (!/^Apple/.test(navigator.vendor ?? "") || !CSS?.supports?.("animation-timeline: view()"))
    return false;
  for (const page of pagesOf(document))
    for (const element of page.getElementsByTagName("*"))
      for (const { timeline } of element.getAnimations())
        if (timeline && timeline !== document.timeline) return true;
  return false;
}

/** WebKit never frees an element taken out of the document while its CSS
 * animation runs on a scroll or view timeline: the two hold each other, and the
 * animation holds the element with everything under it (Safari 26, which brought
 * these timelines; cancel() or animation: none first does not help). Each visit
 * of World left some 460 animations and their elements behind, for good. Moved
 * back to the document's own timeline while still in the document, all of it is
 * let go.
 * React takes a page's nodes out in one step: call this just before (a layout
 * effect's cleanup). Returns what to call after it, for a page that stayed. */
export function releaseScrollTimelines(environment = window) {
  const { document } = environment;
  const pages = pagesOf(document);
  if (!leavingSheet && pages.length) {
    leavingSheet = new environment.CSSStyleSheet();
    leavingSheet.replaceSync(LEAVING_RULE);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, leavingSheet];
  }
  for (const page of pages) page.setAttribute("data-leaving", "");
  // The style update moves the animations over; nothing is laid out.
  for (const page of pages) void environment.getComputedStyle(page).display;
  return () => {
    for (const page of pages) if (page.isConnected) page.removeAttribute("data-leaving");
  };
}
