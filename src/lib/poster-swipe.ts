import { useCallback, useLayoutEffect, useRef } from "react";

const VIEWPORT_EDGE_PX = 32;
const INTENT_PX = 12;
const HORIZONTAL_RATIO = 1.4;
const SWIPE_PX = 52;
const FLICK_PX = 32;
const FLICK_MAX_MS = 170;
const FLICK_MIN_PX_PER_MS = 0.24;
const MAX_DRAG_PX = 18;
const DRAG_SCALE = 0.22;
const COMPAT_CLICK_MS = 550;

type Step = -1 | 1;
type Stroke = {
  id: number;
  x: number;
  y: number;
  at: number;
  scrollX: number;
  scrollY: number;
  step: Step | null;
  blocked: boolean;
};

type Options = {
  onSwipe: (step: Step) => void;
  canSwipe?: () => boolean;
  exclude?: string;
};

// A decode can re-render the poster mid-stroke. Keep the same listener
// until release, but act on the newest committed selection and settings.
export function usePosterAction(action: Options["onSwipe"]) {
  const latest = useRef(action);
  useLayoutEffect(() => {
    latest.current = action;
  }, [action]);
  return useCallback((step: Step) => latest.current(step), []);
}

/** Observe touch on a poster with touch-action: pan-y pinch-zoom. */
export function watchPosterSwipe(
  stage: HTMLElement | null,
  { onSwipe, canSwipe, exclude }: Options,
) {
  const doc = stage?.ownerDocument;
  const view = doc?.defaultView;
  if (!stage || !doc || !view) return () => {};

  const controller = new AbortController();
  const passive = { passive: true, signal: controller.signal };
  let tracking: AbortController | undefined;
  let stroke: Stroke | null = null;
  let suppressClickUntil = -Infinity;

  const clearDrag = () => {
    if (!stage.hasAttribute("data-poster-drag")) return;
    stage.removeAttribute("data-poster-drag");
    stage.style.removeProperty("--poster-drag-x");
  };
  const clearStroke = () => {
    tracking?.abort();
    tracking = undefined;
    stroke = null;
    clearDrag();
  };
  const interrupt = () => {
    if (!stroke) return;
    stroke.blocked = true;
    clearDrag();
  };
  const available = () =>
    stage.isConnected &&
    !doc.hidden &&
    !stage.closest("[inert]") &&
    !doc.querySelector?.("dialog[open]") &&
    Math.abs((view.visualViewport?.scale ?? 1) - 1) <= 0.01 &&
    (canSwipe?.() ?? true);

  // Observe the page only while a finger is down. The second contact can
  // start outside this poster, and scrolling may belong to an ancestor.
  const watchInterruptions = () => {
    tracking = new AbortController();
    const opts = { capture: true, passive: true, signal: tracking.signal };
    view.addEventListener(
      "touchstart",
      (event) => {
        if (event.touches.length > 1) interrupt();
      },
      opts,
    );
    view.addEventListener(
      "scroll",
      (event) => {
        const target = event.target;
        if (target === doc || target === view || (target as Node | null)?.contains?.(stage))
          interrupt();
      },
      opts,
    );
    for (const name of [
      "resize",
      "orientationchange",
      "blur",
      "pagehide",
      "popstate",
      "hashchange",
    ]) {
      view.addEventListener(name, interrupt, opts);
    }
    view.visualViewport?.addEventListener("resize", interrupt, opts);
    doc.addEventListener("visibilitychange", interrupt, opts);
    stage.addEventListener("contextmenu", interrupt, opts);
    return tracking.signal;
  };

  // Some mobile browsers can still synthesize a click after a noncancelable touchend.
  stage.addEventListener(
    "click",
    (event) => {
      const click = event as PointerEvent & {
        sourceCapabilities?: { firesTouchEvents: boolean } | null;
      };
      if (
        click.detail === 0 ||
        click.timeStamp > suppressClickUntil ||
        (click.pointerType
          ? click.pointerType !== "touch"
          : click.sourceCapabilities?.firesTouchEvents === false)
      )
        return;
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    { capture: true, signal: controller.signal },
  );

  stage.addEventListener(
    "touchstart",
    (event) => {
      if (event.touches.length !== 1) {
        interrupt();
        return;
      }
      suppressClickUntil = -Infinity;
      clearStroke();
      if (event.defaultPrevented || !available()) return;
      if (exclude && (event.target as Element | null)?.closest?.(exclude)) return;

      const touch = event.touches[0];
      const left = view.visualViewport?.offsetLeft ?? 0;
      const right = left + (view.visualViewport?.width ?? view.innerWidth);
      // Reserve the left edge for browser navigation and the right edge for the side menu.
      if (touch.clientX < left + VIEWPORT_EDGE_PX || touch.clientX >= right - VIEWPORT_EDGE_PX)
        return;

      stroke = {
        id: touch.identifier,
        x: touch.clientX,
        y: touch.clientY,
        at: event.timeStamp,
        scrollX: view.scrollX,
        scrollY: view.scrollY,
        step: null,
        blocked: false,
      };
      const signal = watchInterruptions();
      // Touch Events keep their original target. A decoded image can
      // replace the touched node before release, so listen on that node.
      const target = event.target as HTMLElement;
      const options = { passive: true, signal };
      target.addEventListener("touchmove", move, options);
      target.addEventListener("touchend", end, { ...options, passive: false });
      target.addEventListener("touchcancel", cancel, options);
    },
    passive,
  );

  const cancel = (event: TouchEvent) => {
    if (stroke) suppressClickUntil = event.timeStamp + COMPAT_CLICK_MS;
    clearStroke();
  };

  const move = (event: TouchEvent) => {
    if (!stroke || stroke.blocked) return;
    const touch = event.touches[0];
    if (
      event.defaultPrevented ||
      event.touches.length !== 1 ||
      touch?.identifier !== stroke.id ||
      canSwipe?.() === false
    ) {
      interrupt();
      return;
    }

    const dx = touch.clientX - stroke.x;
    const x = Math.abs(dx);
    const y = Math.abs(touch.clientY - stroke.y);

    if (stroke.step === null) {
      if (Math.max(x, y) < INTENT_PX) return;
      if (x <= y * HORIZONTAL_RATIO) {
        interrupt();
        return;
      }
      stroke.step = dx < 0 ? 1 : -1;
      stage.setAttribute("data-poster-drag", "");
    } else if (y > x && y >= INTENT_PX) {
      interrupt();
      return;
    }

    const offset = Math.min(x * DRAG_SCALE, MAX_DRAG_PX) * Math.sign(dx);
    stage.style.setProperty("--poster-drag-x", `${offset}px`);
  };

  const end = (event: TouchEvent) => {
    const start = stroke;
    if (!start) return;
    const touch = Array.from(event.changedTouches).find((item) => item.identifier === start.id);
    if (!touch) {
      interrupt();
      return;
    }

    clearStroke();
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    const distance = Math.abs(dx);
    const wasPrevented = event.defaultPrevented;
    if (start.blocked || start.step !== null || Math.max(distance, Math.abs(dy)) >= INTENT_PX) {
      suppressClickUntil = event.timeStamp + COMPAT_CLICK_MS;
      // Never cancel the browser's vertical pan or a pinch.
      if (!start.blocked && event.cancelable && distance > Math.abs(dy) * HORIZONTAL_RATIO)
        event.preventDefault();
    }
    if (
      start.blocked ||
      wasPrevented ||
      event.touches.length !== 0 ||
      event.changedTouches.length !== 1 ||
      view.scrollX !== start.scrollX ||
      view.scrollY !== start.scrollY ||
      !available()
    )
      return;

    const step = dx < 0 ? 1 : -1;
    const duration = event.timeStamp - start.at;
    const flick =
      distance >= FLICK_PX &&
      duration <= FLICK_MAX_MS &&
      distance >= duration * FLICK_MIN_PX_PER_MS;
    if (
      duration < 0 ||
      (start.step !== null && step !== start.step) ||
      distance <= Math.abs(dy) * HORIZONTAL_RATIO ||
      (distance < SWIPE_PX && !flick)
    )
      return;

    onSwipe(step);
  };

  return () => {
    clearStroke();
    controller.abort();
  };
}
