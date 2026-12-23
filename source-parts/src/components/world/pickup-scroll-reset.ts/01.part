type ScrollResetTarget = HTMLElement | HTMLDialogElement;

function resetTarget(target: ScrollResetTarget) {
  const previousScrollBehavior = target.style.scrollBehavior;
  target.style.scrollBehavior = "auto";
  target.scrollTop = 0;
  target.scrollLeft = 0;
  target.scrollTo?.({ top: 0, left: 0, behavior: "auto" });
  if (previousScrollBehavior) target.style.scrollBehavior = previousScrollBehavior;
  else target.style.removeProperty("scroll-behavior");
}

export function resetPickupScroll(dialog: HTMLDialogElement, selectors: readonly string[]) {
  resetTarget(dialog);
  selectors.forEach((selector) => {
    const target = dialog.querySelector<HTMLElement>(selector);
    if (target) resetTarget(target);
  });
}

/* Turning a tablet while a record is open reflows the page under it, and
   WebKit can shift that page to follow its own idea of what was being read, so
   closing the record left the reader somewhere else. Returns what puts the
   opener back at its height in the window, if the window changed meanwhile;
   `leave(false)` only stops watching: Back and Forward have their own place. */
export function keepOpenerPlace(opener: HTMLElement | null) {
  // iOS measures the window through a pinch zoom, which is no turn.
  const zoomed = () => Math.abs((window.visualViewport?.scale ?? 1) - 1) > 0.01;
  if (!opener || zoomed()) return (_stay?: boolean) => undefined;
  const { top } = opener.getBoundingClientRect();
  const { innerWidth: width, innerHeight: height } = window;
  const turned = () => window.innerWidth !== width || window.innerHeight !== height;
  let resized = false;
  let pinched = false;
  // On a busy tablet a turn there and back reports itself once, at the old
  // size, so the event counts by itself, unless a zoom could have sent it.
  const note = () => {
    pinched ||= zoomed();
    resized ||= !zoomed() && (!pinched || turned());
  };
  window.addEventListener("resize", note);
  return (stay = true) => {
    if (turned()) note();
    window.removeEventListener("resize", note);
    if (!stay || !resized || zoomed() || !opener.isConnected) return;
    const now = opener.getBoundingClientRect();
    // A shorter window still shows the whole control.
    const place = Math.max(0, Math.min(top, window.innerHeight - now.height));
    if (Math.abs(now.top - place) > 1)
      window.scrollBy({ top: now.top - place, behavior: "instant" });
  };
}

export function settlePickupScroll(
  dialog: HTMLDialogElement,
  selectors: readonly string[],
  afterFirstFrame?: () => void,
) {
  let firstFrame = 0;
  let finalFrame = 0;
  let layoutFrame = 0;
  let watcherStopTimer = 0;
  const delayedResets: number[] = [];
  let resizeObserver: ResizeObserver | null = null;
  let cancelled = false;
  let userInteracted = false;
  let watching = false;
  const reset = () => {
    if (!cancelled && !userInteracted && dialog.open) resetPickupScroll(dialog, selectors);
  };
  // Tab can scroll a distant close button into view just like a scroll key.
  // Once the reader moves focus, delayed startup resets must not hide it.
  const scrollKeys = new Set(["ArrowDown", "ArrowLeft", "ArrowRight", "ArrowUp", "End", "Home", "PageDown", "PageUp", "Tab", " "]);

  const stopWatching = () => {
    if (!watching) return;
    watching = false;
    dialog.removeEventListener("pointerdown", noteInteraction, true);
    dialog.removeEventListener("touchstart", noteInteraction, true);
    dialog.removeEventListener("wheel", noteInteraction, true);
    dialog.removeEventListener("keydown", noteInteraction, true);
    dialog.removeEventListener("load", requestLayoutReset, true);
    resizeObserver?.disconnect();
    resizeObserver = null;
    delayedResets.splice(0).forEach((timer) => window.clearTimeout(timer));
    if (watcherStopTimer) window.clearTimeout(watcherStopTimer);
    watcherStopTimer = 0;
    if (layoutFrame) window.cancelAnimationFrame(layoutFrame);
    layoutFrame = 0;
  };

  function noteInteraction(event: Event) {
    if (event instanceof KeyboardEvent && !scrollKeys.has(event.key)) return;
    userInteracted = true;
    if (finalFrame) window.cancelAnimationFrame(finalFrame);
    finalFrame = 0;
    stopWatching();
  }

  function requestLayoutReset() {
    if (layoutFrame || cancelled || userInteracted) return;
    layoutFrame = window.requestAnimationFrame(() => {
      layoutFrame = 0;
      reset();
    });
  }

  const startWatching = () => {
    if (cancelled || userInteracted || !dialog.open) return;
    watching = true;
    dialog.addEventListener("pointerdown", noteInteraction, true);
    dialog.addEventListener("touchstart", noteInteraction, { capture: true, passive: true });
    dialog.addEventListener("wheel", noteInteraction, { capture: true, passive: true });
    dialog.addEventListener("keydown", noteInteraction, true);
    dialog.addEventListener("load", requestLayoutReset, true);

    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(requestLayoutReset);
      resizeObserver.observe(dialog);
      selectors.forEach((selector) => {
        const target = dialog.querySelector<HTMLElement>(selector);
        if (target) resizeObserver?.observe(target);
      });
    }

    [90, 240, 520, 900].forEach((delay) => {
      const timer = window.setTimeout(reset, delay);
      delayedResets.push(timer);
    });
    watcherStopTimer = window.setTimeout(stopWatching, 1200);
  };

  // Reset immediately after showModal(), after React commits, throughout
  // WebKit's delayed focus/layout restoration, and when late images resize the
  // panel. Real pointer/scroll input cancels the delayed phase immediately.
  resetPickupScroll(dialog, selectors);
  firstFrame = window.requestAnimationFrame(() => {
    if (cancelled || !dialog.open) return;
    reset();
    afterFirstFrame?.();
    finalFrame = window.requestAnimationFrame(() => {
      finalFrame = 0;
      reset();
    });
    startWatching();
  });

  return () => {
    cancelled = true;
    stopWatching();
    if (firstFrame) window.cancelAnimationFrame(firstFrame);
    if (finalFrame) window.cancelAnimationFrame(finalFrame);
    if (layoutFrame) window.cancelAnimationFrame(layoutFrame);
  };
}
