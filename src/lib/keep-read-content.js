// What the reader is already looking at does not arrive again.
//
// The server's page is complete and still. Its arrivals are armed at hydration
// (html[data-dg-ready], a page's data-motion-ready or data-rsn-arrive), and each starts from
// nothing. Right after the first paint that is the page's entrance. On a slow
// line the page has been read for seconds by then, and its title, its first
// lines and its picture vanished for 0.3-0.9 s and came back: the guided
// tours, the exhibition room, Final Stage, Far From, Illusionculum.
//
// So when React takes over a page that was painted LATE_MS ago or more, what
// stands in the window counts as revealed, and an entrance that would hide it
// is put at its end before that frame is drawn. The light, rings, rays and
// shards that arming starts around it hide nothing and play as designed, and
// everything below the window, every later page and every quick load keep
// their arrivals.

const LATE_MS = 400;
const WATCH_MS = 4000;
const REVEALS = ".dg-reveal, .rxs-reveal";
const ARMED = ["data-dg-ready", "data-motion-ready", "data-rsn-arrive"];
const ARRIVES = ".rxs-rexonance-page";
const PICTURE = "img, picture, video";

/** @type {WeakSet<Element>} */
const read = new WeakSet();

/** Did this stand in the window when React took over a page already read? The
 * ring's chains ask: a part the hand-over pushes below the fold for a moment
 * is not one that has yet to arrive.
 * @param {Element} element */
export const wasRead = (element) => read.has(element);

/** Would it take away what is on screen? A reveal block, or text or a picture
 * that starts fainter than it rests.
 * @param {KeyframeEffect} effect */
function hidesContent(effect) {
  const { target, pseudoElement } = effect;
  if (!target || pseudoElement) return false;
  if (target.matches(REVEALS)) return true;
  const frames = effect.getKeyframes();
  return (
    Number(frames[0]?.opacity ?? 1) < Number(frames.at(-1)?.opacity ?? 1) &&
    Boolean(target.textContent?.trim() || target.matches(PICTURE) || target.querySelector(PICTURE))
  );
}

/**
 * Call before the page's own effects. Returns a disposer.
 * @param {Document} [doc]
 */
export function keepReadContent(doc = document) {
  const view = doc.defaultView;
  const page = doc.querySelector("main");
  const painted = view?.performance?.getEntriesByName?.("first-contentful-paint")[0]?.startTime;
  if (
    !page ||
    painted === undefined ||
    view.performance.now() - painted < LATE_MS ||
    typeof view.MutationObserver !== "function" ||
    typeof page.getAnimations !== "function"
  )
    return () => {};
  // Only a page with such blocks arms an arrival (not the World or Dream,
  // whose hundreds of scroll-linked animations are not worth listing here).
  // The Rexonance page has none, and arms its title by its own arrival.
  const reveals = page.querySelectorAll(REVEALS);
  if (!reveals.length && !page.matches(ARRIVES)) return () => {};

  /** @param {Element} element */
  const inWindow = (element) => {
    const box = element.getBoundingClientRect();
    return box.width > 0 && box.bottom > 0 && box.top < view.innerHeight;
  };
  // Here and below, read everything before writing: a write between two reads
  // would lay the whole page out again.
  const shown = [...reveals].filter(inWindow);
  /** @param {Element} parent */
  const remember = (parent) => {
    for (const child of parent.children) {
      if (!inWindow(child)) continue;
      read.add(child);
      remember(child);
    }
  };
  remember(page);
  // Motion that already runs on the server's page is not an arrival.
  const before = new Set(page.getAnimations({ subtree: true }));
  for (const element of shown) {
    if (element.matches(".dg-reveal")) element.setAttribute("data-dg-seen", "");
    else element.classList.add("is-visible");
  }

  const observer = new view.MutationObserver(() => {
    const hiding = page.getAnimations({ subtree: true }).filter((animation) => {
      if (before.has(animation) || animation.timeline !== doc.timeline) return false;
      const effect = /** @type {KeyframeEffect | null} */ (animation.effect);
      // An idle loop has no end; it starts as designed.
      if (!effect?.target || !Number.isFinite(effect.getComputedTiming().endTime)) return false;
      return inWindow(effect.target) && hidesContent(effect);
    });
    for (const animation of hiding) animation.finish();
  });
  observer.observe(doc.documentElement, { attributeFilter: ARMED });
  observer.observe(page, { attributeFilter: ARMED });
  const timer = view.setTimeout(() => observer.disconnect(), WATCH_MS);
  return () => {
    view.clearTimeout(timer);
    observer.disconnect();
  };
}
