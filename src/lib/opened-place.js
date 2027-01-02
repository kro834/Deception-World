/* A dialog opened upright and closed with the phone sideways (or the other way
   round) used to come back to the same number of pixels: another part of the
   page, up to 2800 px from the button that opened it. So the place is noted
   when the page is frozen, as the pressed button and the block being read. At
   another width the button is put in view; if the window then gets its old
   width back before the reader touches the page, so does the button its old
   place. At the width it was opened with, nothing here moves the page. */

const WATCH_MS = 1000;
const GESTURES = ["pointerdown", "touchstart", "wheel", "keydown", "hashchange"];
// The pages' own bars are at most this tall.
const BAR = 88;
// How far down the window the line being read stands.
const READING_AT = 0.4;

// An iPhone does not focus the button that is tapped.
/** @type {WeakRef<Element> | null} */
let pressed = null;
if (typeof window !== "undefined") {
  window.addEventListener(
    "click",
    (event) => {
      const target = event.target?.closest?.("a, button, summary");
      pressed = target ? new WeakRef(target) : null;
    },
    { capture: true, passive: true },
  );
}

/** The box of an element that stands in the window and moves with the page. */
function boxInPage(element) {
  if (!element?.isConnected || element === document.body) return null;
  const box = element.getBoundingClientRect();
  if (!box.height || box.bottom <= 0 || box.top >= window.innerHeight) return null;
  for (let node = element; node && node !== document.body; node = node.parentElement)
    if (node.matches("dialog") || /fixed|sticky/.test(window.getComputedStyle(node).position))
      return null;
  return box;
}

/** The pressed button; for a comment mark, which floats in a layer of its own, the picture it marks. */
function openerNow() {
  const opener = pressed?.deref();
  const layer = opener?.closest(".discussion-mark-layer");
  if (!layer) return { element: opener };
  const box = opener.getBoundingClientRect();
  const y = box.top + box.height / 2;
  const under = document.elementsFromPoint(box.left + box.width / 2, y);
  return { element: under.find((element) => !layer.contains(element)), y };
}

/** Not innerWidth: Chrome counts in what a turn leaves past the page's edge for a moment. */
const pageWidth = () => document.documentElement.clientWidth;

let forget = () => {};
/** The element put in view after a turn, until the reader touches the page. */
let held = null;

/** True while the page stands where its dialog was opened, not at the old number of pixels. */
export const holdsOpenedPlace = () => Boolean(held?.isConnected);

/** Call before the page is frozen; call the result with the page's old position once it is free. */
export function noteOpenedPlace() {
  forget();
  const width = pageWidth();
  const line = window.innerHeight * READING_AT;
  const places = [
    openerNow(),
    { element: document.elementFromPoint?.(width / 2, line), y: line },
  ].flatMap(({ element, y }) => {
    const box = boxInPage(element);
    return box ? [{ element, top: box.top, at: y && (y - box.top) / box.height }] : [];
  });

  const go = (top) => window.scrollTo({ top, left: window.scrollX, behavior: "instant" });
  /** Put the element at this height in the window. */
  const put = (element, height) => {
    // Twice: what the first move brings into view can still change size.
    for (let i = 0; i < 2; i++) {
      const off = element.getBoundingClientRect().top - height(element);
      if (Math.abs(off) > 1) go(window.scrollY + off);
    }
  };
  const inView = ({ element, at }) => {
    const { height } = element.getBoundingClientRect();
    const room = window.innerHeight;
    return at === undefined ? Math.max(BAR, (room - height) / 2) : room * READING_AT - height * at;
  };

  return (position) => {
    window.scrollTo({ ...position, behavior: "instant" });
    const turned = pageWidth();
    if (turned === width) return;
    const place = places.find(
      ({ element }) => element.isConnected && element.getBoundingClientRect().height,
    );
    if (!place) return;
    put(place.element, () => inView(place));

    let timer = 0;
    let frame = 0;
    const stop = () => {
      window.clearTimeout(timer);
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", back, true);
      window.removeEventListener("scroll", moved);
      for (const type of GESTURES) window.removeEventListener(type, stop, true);
      forget = () => {};
      held = null;
    };
    const home = () => {
      if (place.element.isConnected) put(place.element, () => place.top);
      else stop();
    };
    // Parts above it that come into view get their real height without a scroll event.
    const keep = () => {
      frame = window.requestAnimationFrame(keep);
      home();
    };
    // First of all listeners, so a page that keeps its own line keeps this one.
    const back = () => {
      if (pageWidth() !== width || timer) return;
      timer = window.setTimeout(stop, WATCH_MS);
      keep();
    };
    const moved = () => {
      // Safari moves the page by itself after a turn.
      if (timer) home();
      // Something else has taken the page to another part (RE DIVE's landing).
      else if (pageWidth() === turned && !boxInPage(place.element)) stop();
    };
    window.addEventListener("resize", back, true);
    window.addEventListener("scroll", moved, { passive: true });
    for (const type of GESTURES)
      window.addEventListener(type, stop, { capture: true, passive: true });
    forget = stop;
    held = place.element;
  };
}
