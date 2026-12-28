/** A viewport resize does not reliably dispatch pointercancel for a captured
 * touch. Drop the old sheet offset before a rotation or split-width change
 * gives it a different coordinate system. Height changes keep their native
 * gesture while the dial stays in the same layout. No layout is measured
 * while moving the pointer.
 * @param {() => void} cancel
 * @param {Window & typeof globalThis} [win]
 * @param {Document} [doc]
 * @param {{ cancelOnAdditionalTouch?: boolean, activePointerId?: () => number | undefined, isSideLayout?: () => boolean, onViewportChange?: () => void }} [options]
 */
export function watchSideMenuSwipeLifecycle(cancel, win = window, doc = document, options = {}) {
  let width = win.innerWidth;
  let height = win.innerHeight;
  let sideLayout = options.isSideLayout?.();
  const onResize = () => {
    if (win.innerWidth === width && win.innerHeight === height) return;
    const nextLayout = options.isSideLayout?.();
    if (Math.abs(win.innerWidth - width) >= 1 || nextLayout !== sideLayout) cancel();
    sideLayout = nextLayout;
    width = win.innerWidth;
    height = win.innerHeight;
    options.onViewportChange?.();
  };
  const onVisibility = () => {
    if (doc.hidden) cancel();
  };
  // Catch a second finger even on the dial (which stops propagation) or
  // the scrim. The closed iPhone edge gesture already counts touchstart.
  const onPointerDown = (event) => {
    const active = options.activePointerId?.();
    if ((event.pointerType === "touch" && !event.isPrimary) ||
        (active != null && event.pointerId !== active && event.isPrimary && event.button === 0))
      cancel();
  };
  if (options.cancelOnAdditionalTouch) {
    win.addEventListener("pointerdown", onPointerDown, { capture: true, passive: true });
  }
  win.addEventListener("resize", onResize, { passive: true });
  win.addEventListener("orientationchange", cancel);
  win.addEventListener("blur", cancel);
  win.addEventListener("pagehide", cancel);
  doc.addEventListener("visibilitychange", onVisibility);
  return () => {
    if (options.cancelOnAdditionalTouch) {
      win.removeEventListener("pointerdown", onPointerDown, { capture: true });
    }
    win.removeEventListener("resize", onResize);
    win.removeEventListener("orientationchange", cancel);
    win.removeEventListener("blur", cancel);
    win.removeEventListener("pagehide", cancel);
    doc.removeEventListener("visibilitychange", onVisibility);
    cancel();
  };
}
