/* A phone turned sideways and back should show the page where it was. The
   browser finds the place again from what it saw sideways, and there one row of
   the gallery holds what are two or three rows upright: the way back landed up
   to 700 px off. So the place is noted before each turn and taken again when
   the same width returns, unless the reader has touched the page in between.
   A picture opened over the page keeps the place: the page stands still under
   it, whatever is pressed in the viewer. */

const WATCH_MS = 1000;
const GESTURES = ["pointerdown", "touchstart", "wheel", "keydown", "hashchange", "popstate"];
// These hold or place the page themselves.
const HELD =
  "[data-loading], [data-route-cover], [data-route-restoring], [data-route-scroll-settling], [data-dialog-open], [data-side-menu-open]";

export function returnAfterTurn(
  page: HTMLElement | null,
  view: Window & typeof globalThis = window,
) {
  if (!page || !view.matchMedia("(pointer: coarse)").matches) return () => {};
  const { documentElement: root, body } = view.document;
  const places = new Map<number, { top: number; height: number }>();
  const viewing = () => body.hasAttribute("data-gallery-viewer-lock");
  const held = () => (view.visualViewport?.scale ?? 1) > 1.01 || root.matches(HELD) || viewing();
  let width = view.innerWidth;
  // Unknown (null) once the page has been turned while something held it.
  let top: number | null = view.scrollY;
  let height = 0;
  let back: number | null = null;
  let timer = 0;
  const settle = () => {
    view.clearTimeout(timer);
    back = null;
  };
  const forget = () => {
    settle();
    places.clear();
    for (const type of GESTURES) view.removeEventListener(type, touched, true);
  };
  // A press in the viewer, or the Back that closes it, is not a touch on the page.
  const touched = () => {
    if (!viewing()) forget();
  };
  // An iPhone that turns a frozen page keeps some grid rows as tall as they were
  // the other way round, and leaves gaps. Only a changed style lays them out
  // again, so change one that every line inherits, and take it back at once.
  const layOutAgain = () => {
    const { lineHeight } = page.style;
    page.style.lineHeight = "3";
    void page.offsetHeight;
    page.style.lineHeight = lineHeight;
  };
  const go = (to: number) => view.scrollTo({ top: to, behavior: "instant" });
  const scrolled = () => {
    // The browser's own move for a turn can come before the turn is announced.
    if (view.innerWidth !== width || held()) return;
    if (back !== null && Math.abs(view.scrollY - back) > 1) return go(back);
    top = view.scrollY;
  };
  const turned = () => {
    if (view.innerWidth === width) return;
    const from = width;
    width = view.innerWidth;
    settle();
    if (held() && !viewing()) {
      top = null;
      return forget();
    }
    if (top !== null) places.set(from, { top, height });
    for (const type of GESTURES)
      view.addEventListener(type, touched, { capture: true, passive: true });
    const place = places.get(width);
    if (viewing()) layOutAgain();
    height = page.offsetHeight;
    const known = place && Math.abs(height - place.height) <= 1;
    // Under the viewer the page is frozen at 0, and closing it places the page.
    if (viewing()) {
      top = known ? place.top : null;
      return;
    }
    top = view.scrollY;
    if (!known) return;
    top = back = place.top;
    timer = view.setTimeout(settle, WATCH_MS);
    if (Math.abs(view.scrollY - back) > 1) go(back);
  };
  const size = new view.ResizeObserver(() => {
    // Safari lays the turned page out before it announces the turn.
    if (view.innerWidth === width) height = page.offsetHeight;
  });
  size.observe(page);
  view.addEventListener("scroll", scrolled, { passive: true });
  view.addEventListener("resize", turned);
  return () => {
    forget();
    size.disconnect();
    view.removeEventListener("scroll", scrolled);
    view.removeEventListener("resize", turned);
  };
}
