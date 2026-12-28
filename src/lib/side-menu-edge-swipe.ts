import { watchSideMenuSwipeLifecycle } from "./side-menu-swipe-lifecycle.js";

const EDGE_PX = 32;
const INTENT_PX = 10;
const OPEN_PX = 64;
const HORIZONTAL_RATIO = 1.4;

const viewportOwner = [
  "[data-loading]",
  "[data-route-cover]",
  "[data-opening-handoff-active]",
  "[data-dialog-open]",
  "[data-rail-lock]",
  "[data-side-menu-open]",
].join(", ");
const openDialog = 'dialog[open], [role="dialog"][aria-modal="true"]:not([aria-hidden="true"])';
const touchOwner = [
  "[inert]",
  "input, textarea, select, label, [contenteditable]:not([contenteditable='false'])",
  '[role="slider"], [role="tablist"], [draggable="true"]',
  "canvas, video, .ios-slide-open, .liquid-swipe-tabs, .zeus-button",
].join(", ");

/** Leave native horizontal scrollers and surfaces that reserve touch for drag in control. */
function hasTouchOwner(target: Element, win: Window, doc: Document) {
  if (target.closest(touchOwner)) return true;
  for (
    let element: Element | null = target;
    element && element !== doc.body;
    element = element.parentElement
  ) {
    const { touchAction, overflowX } = win.getComputedStyle(element);
    if (touchAction === "none") return true;
    if (/^(auto|scroll)$/.test(overflowX) && element.scrollWidth > element.clientWidth + 1)
      return true;
  }
  return false;
}

type Stroke = {
  id: number;
  x: number;
  y: number;
  scrollX: number;
  scrollY: number;
  url: string;
  target: Element;
  movingLeft: boolean;
  viewport: VisualViewport | null;
  viewportLeft: number;
  viewportWidth: number;
};

/** Observe a closed menu's iPhone edge swipe without intercepting its initial touch. */
export function watchSideMenuEdgeSwipe(open: () => void, win = window, doc = document) {
  if (!/\biPhone\b/i.test(win.navigator.userAgent)) return () => {};
  let stroke: Stroke | null = null;
  const capturePassive = { capture: true, passive: true };
  const pageIsBlocked = () =>
    doc.hidden ||
    doc.documentElement.matches(viewportOwner) ||
    doc.body.hasAttribute("data-gallery-viewer-lock") ||
    Boolean(doc.querySelector(openDialog));

  const cancel = () => {
    if (!stroke) return;
    const { viewport } = stroke;
    stroke = null;
    viewport?.removeEventListener("resize", onVisualViewportChange);
    viewport?.removeEventListener("scroll", onVisualViewportChange);
    win.removeEventListener("touchmove", onMove);
    win.removeEventListener("touchend", onEnd, true);
    win.removeEventListener("touchcancel", cancel, true);
    win.removeEventListener("contextmenu", cancel, true);
    win.removeEventListener("scroll", onScroll, true);
  };

  const stillOnPage = (active: Stroke) =>
    active.url === win.location.href && active.target.isConnected && !pageIsBlocked();

  const viewportIsStable = ({ viewport, viewportLeft, viewportWidth }: Stroke) =>
    !viewport ||
    (Math.abs(viewport.scale - 1) <= 0.01 &&
      viewport.offsetLeft === viewportLeft &&
      viewport.width === viewportWidth);

  function onVisualViewportChange() {
    // The address bar only changes height. Zoom and horizontal viewport
    // movement change which screen edge started the swipe.
    if (stroke && !viewportIsStable(stroke)) cancel();
  }

  function onScroll(event: Event) {
    // A native scroll has already taken this gesture. Ignore unrelated scrollers.
    const target = event.target;
    if (
      target === doc ||
      target === win ||
      (stroke && (target as Node | null)?.contains?.(stroke.target))
    ) {
      cancel();
    }
  }

  function onMove(event: TouchEvent) {
    const active = stroke;
    if (!active) return;
    const touch = event.touches[0];
    if (
      event.defaultPrevented ||
      event.touches.length !== 1 ||
      touch?.identifier !== active.id ||
      !stillOnPage(active)
    ) {
      cancel();
      return;
    }
    if (!active.movingLeft) {
      const left = active.x - touch.clientX;
      const vertical = Math.abs(touch.clientY - active.y);
      if (Math.abs(left) <= INTENT_PX && vertical <= INTENT_PX) return;
      if (left <= INTENT_PX || left <= vertical * HORIZONTAL_RATIO) {
        cancel();
        return;
      }
      active.movingLeft = true;
    }
    // WebKit may already have made a move uncancelable. Track until release
    // only while the page has not scrolled and the browser has not cancelled.
    if (event.cancelable) event.preventDefault();
  }

  function onEnd(event: TouchEvent) {
    const active = stroke;
    cancel();
    const touch = event.changedTouches[0];
    if (
      !active?.movingLeft ||
      event.touches.length !== 0 ||
      touch?.identifier !== active.id ||
      event.defaultPrevented ||
      active.scrollX !== win.scrollX ||
      active.scrollY !== win.scrollY ||
      !viewportIsStable(active) ||
      !stillOnPage(active)
    )
      return;
    const left = active.x - touch.clientX;
    if (left < OPEN_PX || left <= Math.abs(touch.clientY - active.y) * HORIZONTAL_RATIO) return;
    if (event.cancelable) event.preventDefault();
    open();
  }

  function onStart(event: TouchEvent) {
    cancel();
    if (event.defaultPrevented || event.touches.length !== 1) return;
    const touch = event.touches[0];
    const viewport = win.visualViewport;
    if (Math.abs((viewport?.scale ?? 1) - 1) > 0.01) return;
    const viewportLeft = viewport?.offsetLeft ?? 0;
    const viewportWidth = viewport?.width ?? win.innerWidth;
    const right = viewportLeft + viewportWidth;
    if (!(touch.clientX >= right - EDGE_PX && touch.clientX <= right)) return;
    const target = event.target as Element | null;
    if (!target?.closest || pageIsBlocked() || hasTouchOwner(target, win, doc)) return;

    stroke = {
      id: touch.identifier,
      x: touch.clientX,
      y: touch.clientY,
      scrollX: win.scrollX,
      scrollY: win.scrollY,
      url: win.location.href,
      target,
      movingLeft: false,
      viewport,
      viewportLeft,
      viewportWidth,
    };
    viewport?.addEventListener("resize", onVisualViewportChange, { passive: true });
    viewport?.addEventListener("scroll", onVisualViewportChange, { passive: true });
    // A permanent non-passive listener would put every page scroll on the
    // main thread. Only a candidate gets a cancellable move and release.
    win.addEventListener("touchmove", onMove, { passive: false });
    win.addEventListener("touchend", onEnd, { capture: true, passive: false });
    win.addEventListener("touchcancel", cancel, capturePassive);
    win.addEventListener("contextmenu", cancel, capturePassive);
    win.addEventListener("scroll", onScroll, capturePassive);
  }

  win.addEventListener("touchstart", onStart, capturePassive);
  win.addEventListener("popstate", cancel);
  const stopLifecycle = watchSideMenuSwipeLifecycle(cancel, win, doc);
  return () => {
    win.removeEventListener("touchstart", onStart, true);
    win.removeEventListener("popstate", cancel);
    stopLifecycle();
  };
}
