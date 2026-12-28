import { useCallback, useLayoutEffect, useRef } from "react";

const EDGE = 32;
const INTENT = 12;
const AXIS_RATIO = 1.4;
const SWIPE = 52;
const FLICK = 32;
const COMPAT_CLICK_MS = 550;
type Step = -1 | 1;
type Point = Pick<Touch, "clientX" | "clientY">;
type Options = {
  onSwipe: (step: Step) => void;
  canSwipe?: () => boolean;
  exclude?: string;
  onHold?: (held: boolean) => void;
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

/** A single stream owns each stroke, even when Safari delivers both
 * Pointer and Touch Events. Never intercept wheel, scroll or pinch. */
export function watchPosterSwipe(
  stage: HTMLElement | null,
  { onSwipe, canSwipe, exclude, onHold }: Options,
) {
  const doc = stage?.ownerDocument;
  const view = doc?.defaultView;
  if (!stage || !doc || !view) return () => {};
  const lifetime = new AbortController();
  const passive = { passive: true, signal: lifetime.signal };
  let active: { type: string; cancel: () => void; stop: () => void } | undefined;
  let suppressClickUntil = -Infinity;
  const available = () =>
    stage.isConnected &&
    !doc.hidden &&
    !stage.closest("[inert]") &&
    !doc.querySelector?.("dialog[open]");
  const zoomed = () => Math.abs((view.visualViewport?.scale ?? 1) - 1) > 0.01;

  // iPad Safari can report a compatibility click as pointerType="mouse".
  // A new physical press, not the click's reported type, ends suppression.
  stage.addEventListener(
    "click",
    (event) => {
      if (!event.detail || event.timeStamp > suppressClickUntil) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    { capture: true, signal: lifetime.signal },
  );

  const begin = (event: PointerEvent | TouchEvent, point: Point, type: string) => {
    active?.stop();
    suppressClickUntil = -Infinity;
    if (event.defaultPrevented || !available()) return;
    const target = event.target as HTMLElement;
    if (exclude && target.closest?.(exclude)) return;
    const left = view.visualViewport?.offsetLeft ?? 0;
    const right = left + (view.visualViewport?.width ?? view.innerWidth);
    const { clientX: x, clientY: y } = point;
    // Observe releases at the edges and while zoomed, but never claim
    // their motion. A compatibility click can still follow a native pan.
    const nativePan = x < left + EDGE || x >= right - EDGE || zoomed();
    const { scrollX, scrollY } = view;
    const started = event.timeStamp;
    const controller = new AbortController();
    const opts = { passive: true, capture: true, signal: controller.signal };
    let direction: Step | null = null;
    // A disabled key can become enabled between press and release. Keep
    // listening for the resulting click without arming a second draw.
    let cancelled = canSwipe?.() === false;
    const clear = () => {
      if (!stage.hasAttribute("data-poster-drag")) return;
      stage.removeAttribute("data-poster-drag");
      stage.style.removeProperty("--poster-drag-x");
    };
    const cancel = () => {
      if (!cancelled) onHold?.(false);
      cancelled = true;
      clear();
    };
    const stop = () => {
      controller.abort();
      active = undefined;
      if (!cancelled) onHold?.(false);
      clear();
    };
    active = { type, cancel, stop };
    if (!cancelled) onHold?.(true);
    // Observe other contacts and changes to the viewport only during a stroke.
    view.addEventListener(
      "touchstart",
      (e) => {
        if (e.touches.length > 1) cancel();
      },
      opts,
    );
    view.addEventListener(
      "pointerdown",
      (e) => {
        if (!e.isPrimary || e.pointerType !== type || type === "mouse") cancel();
      },
      opts,
    );
    view.addEventListener(
      "scroll",
      (e) => {
        const node = e.target;
        if (node === doc || node === view || (node as Node | null)?.contains?.(stage)) cancel();
      },
      opts,
    );
    for (const name of ["resize", "orientationchange", "pagehide", "popstate", "hashchange"]) {
      view.addEventListener(name, cancel, opts);
    }
    // The previous control blurs after pointerdown when a trackpad takes
    // focus. Only losing the window itself cancels that first drag.
    view.addEventListener("blur", cancel, { passive: true, signal: controller.signal });
    view.visualViewport?.addEventListener("resize", cancel, opts);
    doc.addEventListener("visibilitychange", cancel, opts);
    stage.addEventListener("contextmenu", cancel, opts);
    const abort = (e: Event) => {
      suppressClickUntil = e.timeStamp + COMPAT_CLICK_MS;
      stop();
    };
    const move = (e: Event, at: Point) => {
      if (cancelled) return;
      if (e.defaultPrevented || canSwipe?.() === false) return cancel();
      const dx = at.clientX - x;
      const distance = Math.abs(dx);
      const dy = Math.abs(at.clientY - y);
      if (direction === null) {
        if (Math.max(distance, dy) < INTENT) return;
        if (nativePan || distance <= dy * AXIS_RATIO) return cancel();
        direction = dx < 0 ? 1 : -1;
        stage.setAttribute("data-poster-drag", "");
      } else if (dy > distance && dy >= INTENT) {
        return cancel();
      }
      const offset = Math.min(distance * 0.22, 18) * Math.sign(dx);
      stage.style.setProperty("--poster-drag-x", `${offset}px`);
    };
    const finish = (e: Event, at: Point) => {
      stop();
      const dx = at.clientX - x;
      const distance = Math.abs(dx);
      const dy = Math.abs(at.clientY - y);
      const elapsed = e.timeStamp - started;
      const step = dx < 0 ? 1 : -1;
      const horizontal = distance > dy * AXIS_RATIO;
      if (!cancelled && direction === null && Math.max(distance, dy) < INTENT) return;
      suppressClickUntil = e.timeStamp + COMPAT_CLICK_MS;
      if (
        cancelled ||
        e.defaultPrevented ||
        !horizontal ||
        nativePan ||
        zoomed() ||
        !available() ||
        canSwipe?.() === false ||
        view.scrollX !== scrollX ||
        view.scrollY !== scrollY
      )
        return;
      // Only a horizontal release may suppress the native compatibility click.
      if (e.type === "touchend" && e.cancelable) e.preventDefault();
      if (direction !== null && step !== direction) return;
      const flick = distance >= FLICK && elapsed <= 170 && distance >= elapsed * 0.24;
      if (elapsed >= 0 && (distance >= SWIPE || flick)) onSwipe(step);
    };
    if ("touches" in event) {
      // Touchend is addressed to the original node, even if a new decoded
      // print has replaced it or the finger has crossed a neighbouring key.
      const id = event.touches[0].identifier;
      // Safari may still send touchend after the native pan takes the
      // pointer. It no longer belongs to the poster, even on a reversal.
      view.addEventListener(
        "pointercancel",
        (e) => {
          if (e.pointerType === "touch") cancel();
        },
        opts,
      );
      target.addEventListener(
        "touchmove",
        (e) => {
          if (e.touches.length !== 1 || e.touches[0].identifier !== id) return cancel();
          move(e, e.touches[0]);
        },
        opts,
      );
      target.addEventListener(
        "touchend",
        (e) => {
          if (
            e.touches.length ||
            e.changedTouches.length !== 1 ||
            e.changedTouches[0].identifier !== id
          )
            return abort(e);
          finish(e, e.changedTouches[0]);
        },
        { ...opts, passive: false },
      );
      target.addEventListener("touchcancel", abort, opts);
      return;
    }

    const id = event.pointerId;
    // The window also sees a release beyond the edge of a mouse-dragged key.
    view.addEventListener(
      "pointermove",
      (e) => {
        if (e.pointerId !== id) return;
        // Some macOS WebKit event sources report buttons=0 even on a
        // primary down. Only infer a lost mouse-up from a real 1 → 0 edge.
        if (type === "mouse" && event.buttons & 1 && !(e.buttons & 1)) return abort(e);
        move(e, e);
      },
      opts,
    );
    view.addEventListener(
      "pointerup",
      (e) => {
        if (e.pointerId === id) finish(e, e);
      },
      opts,
    );
    view.addEventListener(
      "pointercancel",
      (e) => {
        if (e.pointerId === id) abort(e);
      },
      opts,
    );
  };

  stage.addEventListener(
    "pointerdown",
    (e) => {
      if (!e.isPrimary || e.button !== 0) return active?.cancel();
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      begin(e, e, e.pointerType);
    },
    passive,
  );
  stage.addEventListener(
    "touchstart",
    (e) => {
      if (e.touches.length !== 1) return active?.cancel();
      // A touchstart after pointerdown transfers ownership before either
      // release can commit. Pointer-only desktops keep the pointer path.
      begin(e, e.touches[0], "touch");
    },
    passive,
  );
  stage.addEventListener(
    "dragstart",
    (e) => {
      if (active?.type === "mouse") e.preventDefault();
    },
    { signal: lifetime.signal },
  );

  return () => {
    active?.stop();
    lifetime.abort();
  };
}
