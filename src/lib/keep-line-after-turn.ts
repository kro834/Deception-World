/* When an iPhone is turned, Safari lays the page out again and puts the line
   being read back in place. Up to 0.3 s later it moves the page once more, by
   itself: its scroll anchoring counts the turn a second time, and below the
   end of the shorter sideways page it uses the old position. On /world that
   lost the place by 200 to 6000 px. So the line that stands in the window
   right after the turn is noted, and put back if the page moves under it
   before anyone touches it. Nothing runs between turns. */

const WATCH_MS = 1000;
const GESTURES = ["pointerdown", "touchstart", "wheel", "keydown", "hashchange", "popstate"];
// These hold or place the page themselves.
const HELD =
  "[data-loading], [data-route-cover], [data-route-restoring], [data-route-scroll-settling], [data-dialog-open], [data-side-menu-open]";

/** An iPhone's Safari. An iPad keeps its page in place through a split view,
 * which is not a turn. */
export const isPhoneSafari = (view: Window & typeof globalThis = window) =>
  Boolean(view.CSS?.supports?.("-webkit-touch-callout", "none")) &&
  Math.min(view.screen.width, view.screen.height) <= 500;

/** The innermost block of the page's own flow at this height. */
export function lineAt(page: Element, y: number, view: Window = window): Element | null {
  let line: Element | null = null;
  let next: Element | undefined = page;
  while (next) {
    if (next !== page) line = next;
    next = [...next.children].find((child) => {
      const box = child.getBoundingClientRect();
      return (
        box.width > 0 &&
        box.top <= y &&
        box.bottom > y &&
        !/fixed|sticky|absolute/.test(view.getComputedStyle(child).position)
      );
    });
  }
  return line;
}

export function keepLineAfterTurn(
  page: HTMLElement | null,
  view: Window & typeof globalThis = window,
) {
  if (!page || !isPhoneSafari(view)) return () => {};
  const root = view.document.documentElement;
  const sideways = () => view.innerWidth > view.innerHeight;
  let was = sideways();
  let stop = () => {};
  const turn = () => {
    if (sideways() === was) return;
    was = sideways();
    stop();
    if ((view.visualViewport?.scale ?? 1) > 1.01 || root.matches(HELD)) return;
    const line = lineAt(page, view.innerHeight * 0.3, view);
    if (!line) return;
    const { top } = line.getBoundingClientRect();
    const back = () => {
      if (!line.isConnected || root.matches(HELD)) return stop();
      const moved = line.getBoundingClientRect().top - top;
      // A place, not a distance: Safari can report its own move twice before it
      // has taken the first correction, and two distances would overshoot.
      if (Math.abs(moved) > 1) view.scrollTo({ top: view.scrollY + moved, behavior: "instant" });
    };
    const timer = view.setTimeout(() => stop(), WATCH_MS);
    stop = () => {
      stop = () => {};
      view.clearTimeout(timer);
      view.removeEventListener("scroll", back);
      for (const type of GESTURES) view.removeEventListener(type, end, true);
    };
    const end = () => stop();
    view.addEventListener("scroll", back, { passive: true });
    for (const type of GESTURES) view.addEventListener(type, end, { capture: true, passive: true });
  };
  view.addEventListener("resize", turn);
  return () => {
    stop();
    view.removeEventListener("resize", turn);
  };
}
