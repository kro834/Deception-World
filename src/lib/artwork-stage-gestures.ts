export function gallerySwipeStep(
  start: { x: number; y: number; at: number },
  end: { x: number; y: number; at: number },
  width: number,
  maximumThreshold = Infinity,
): -1 | 0 | 1 {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  // Leave edge gestures to browser Back and multi-touch/vertical motion to zoom/scroll.
  if (
    start.x < 24 ||
    start.x > width - 24 ||
    end.at - start.at > 700 ||
    end.at < start.at ||
    Math.abs(dx) < Math.min(maximumThreshold, Math.max(60, width * 0.12)) ||
    Math.abs(dx) < Math.abs(dy) * 1.6
  )
    return 0;
  return dx < 0 ? 1 : -1;
}

// A reader may turn the phone while looking at a picture embedded in a long
// article. Only follow a picture which was already mostly in view. No scroll
// listener or measurements on scroll, and browser zoom always takes priority.
export function watchArtworkStage(
  stage: HTMLElement | null,
  move: ((step: -1 | 1) => void) | null,
  maximumThreshold?: number,
) {
  if (!stage) return;
  const view = stage.ownerDocument.defaultView;
  if (!view) return;
  const doc = stage.ownerDocument;
  const clear = new AbortController();
  const options = { passive: true, signal: clear.signal };
  const available = () =>
    stage.isConnected &&
    !doc.hidden &&
    (view.visualViewport?.scale ?? 1) <= 1.01 &&
    !doc.documentElement.matches(
      "[data-loading], [data-route-cover], [data-dialog-open], [data-side-menu-open], [data-route-restoring]",
    ) &&
    !stage.closest("[inert]") &&
    !doc.querySelector(
      'dialog[open], [role="dialog"][aria-modal="true"]:not([aria-hidden="true"])',
    );

  // On rotation Chrome's innerHeight can still describe a scaled, transient
  // viewport. The root's client box already matches the picture's CSS layout.
  const viewport = doc.documentElement;
  let width = viewport.clientWidth;
  let visible = false;
  let start: { id: number; x: number; y: number; at: number; scroll: number } | null = null;
  const cancel = () => {
    start = null;
  };
  const resize = () => {
    if (viewport.clientWidth === width) return;
    cancel();
    width = viewport.clientWidth;
    if (!visible || !available()) return;
    const bar = doc.querySelector(".manager-topbar, .gallery-topbar");
    const top = Math.max(0, bar?.getBoundingClientRect().bottom ?? 0);
    const box = stage.getBoundingClientRect();
    if (box.top >= top && box.bottom <= viewport.clientHeight) return;
    const space = viewport.clientHeight - top;
    view.scrollBy({
      top: box.top - top - Math.max(0, (space - box.height) / 2),
      behavior: "instant",
    });
  };
  view.addEventListener("resize", resize, options);
  const observer =
    typeof IntersectionObserver === "function"
      ? new IntersectionObserver(
          (entries) => {
            // WebKit can report the new intersection before window.resize.
            // Align from the old visibility before accepting the new one.
            resize();
            visible = entries[entries.length - 1].intersectionRatio >= 0.65;
          },
          { threshold: 0.65 },
        )
      : null;
  observer?.observe(stage);

  if (move) {
    // A second finger can land and lift outside the stage before the first
    // moves. Observe that start even if the other target stops propagation.
    view.addEventListener(
      "touchstart",
      (event) => {
        if (event.touches.length > 1) cancel();
      },
      { ...options, capture: true },
    );
    view.addEventListener("pagehide", cancel, options);
    view.addEventListener("blur", cancel, options);
    doc.addEventListener("visibilitychange", cancel, options);
    stage.addEventListener(
      "touchstart",
      (event) => {
        cancel();
        if (event.touches.length !== 1 || event.defaultPrevented || !available()) return;
        if (
          (event.target as Element).closest("button, a, input, select, textarea, [contenteditable]")
        )
          return;
        const touch = event.touches[0];
        // The iPhone side menu also owns the outer 32px of the viewport.
        if (touch.clientX < 32 || touch.clientX > width - 32) return;
        start = {
          id: touch.identifier,
          x: touch.clientX,
          y: touch.clientY,
          at: event.timeStamp,
          scroll: view.scrollY,
        };
      },
      options,
    );
    stage.addEventListener(
      "touchmove",
      (event) => {
        if (!start) return;
        const touch = event.touches[0];
        if (
          event.touches.length !== 1 ||
          touch.identifier !== start.id ||
          event.defaultPrevented ||
          Math.abs(touch.clientY - start.y) > Math.max(12, Math.abs(touch.clientX - start.x))
        )
          cancel();
      },
      options,
    );
    stage.addEventListener("touchcancel", cancel, options);
    stage.addEventListener("contextmenu", cancel, options);
    stage.addEventListener(
      "touchend",
      (event) => {
        const first = start;
        cancel();
        const touch = event.changedTouches[0];
        if (
          !first ||
          event.defaultPrevented ||
          event.touches.length ||
          event.changedTouches.length !== 1 ||
          touch.identifier !== first.id ||
          view.scrollY !== first.scroll ||
          !available()
        )
          return;
        const step = gallerySwipeStep(
          first,
          { x: touch.clientX, y: touch.clientY, at: event.timeStamp },
          width,
          maximumThreshold,
        );
        if (step) move(step);
      },
      options,
    );
  }
  return () => {
    observer?.disconnect();
    clear.abort();
  };
}
