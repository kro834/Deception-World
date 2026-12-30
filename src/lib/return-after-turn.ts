/* A phone turned sideways and back should show the page where it was. The
   browser finds the place again from what it saw sideways, and there one row of
   the gallery holds what are two or three rows upright: the way back landed up
   to 700 px off. So the place is noted before each turn and taken again when
   the same width returns, unless the reader has touched the page in between. */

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
  const held = () =>
    (view.visualViewport?.scale ?? 1) > 1.01 ||
    root.matches(HELD) ||
    body.hasAttribute("data-gallery-viewer-lock");
  let width = view.innerWidth;
  let top = view.scrollY;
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
    for (const type of GESTURES) view.removeEventListener(type, forget, true);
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
    if (held()) return forget();
    places.set(from, { top, height });
    for (const type of GESTURES)
      view.addEventListener(type, forget, { capture: true, passive: true });
    const place = places.get(width);
    top = view.scrollY;
    height = page.offsetHeight;
    if (!place || Math.abs(height - place.height) > 1) return;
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
