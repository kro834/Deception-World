export const SCROLL_KEYS = new Set([
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "End",
  "Home",
  "PageDown",
  "PageUp",
  // Tab can scroll to the next focusable control. A delayed route landing
  // must not pull that control back off-screen after keyboard navigation.
  "Tab",
  " ",
]);

export function isScrollIntent(event: Event) {
  if (event instanceof KeyboardEvent) return SCROLL_KEYS.has(event.key);
  return !(event instanceof PointerEvent && event.pointerType === "mouse" && event.buttons === 0);
}

// Firefox can report detail 1 for Enter on a native anchor. Keep keyboard
// focus on its destination without treating pointer taps as keyboard input.
export function isKeyboardDossierLink(event: MouseEvent, link: HTMLAnchorElement) {
  return (
    event.detail === 0 ||
    (link === document.activeElement && link.matches(":focus-visible") &&
      !("pointerType" in event && event.pointerType))
  );
}

// A native jump takes effect after the click. The orbit and the reader
// both follow on the next frame, which may be delayed until a page returns
// from the back/forward cache. Listen only while either is still pending.
const pendingDossierFrames = new Set<() => void>();
let dossierFrameListeners: AbortController | undefined;

export function scheduleDossierFrame(run: () => void, onCancel?: () => void) {
  const finish = () => {
    if (!pendingDossierFrames.delete(cancel)) return false;
    if (!pendingDossierFrames.size) dossierFrameListeners?.abort();
    return true;
  };
  const frame = window.requestAnimationFrame(() => {
    if (finish()) run();
  });
  function cancel() {
    if (!finish()) return;
    window.cancelAnimationFrame(frame);
    onCancel?.();
  }
  pendingDossierFrames.add(cancel);
  if (pendingDossierFrames.size === 1) {
    dossierFrameListeners = new AbortController();
    const options = { capture: true, passive: true, signal: dossierFrameListeners.signal };
    const interrupt = (event: Event) => {
      if (isScrollIntent(event)) pendingDossierFrames.forEach((stop) => stop());
    };
    window.addEventListener("pagehide", interrupt, options);
    // The native jump itself can fire popstate with a null state.
    window.addEventListener(
      "popstate",
      (event) => {
        if (event.state?.__TSR_key) interrupt(event);
      },
      options,
    );
    for (const type of ["pointerdown", "pointermove", "touchmove", "wheel", "keydown"]) {
      document.addEventListener(type, interrupt, options);
    }
  }
  return cancel;
}
