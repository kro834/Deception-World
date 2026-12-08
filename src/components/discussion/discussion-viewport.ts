const boundsProperties = [
  "--discussion-viewport-height",
  "--discussion-viewport-top",
  "--discussion-viewport-bottom",
] as const;

/** Keep a fixed dialog within the part of the layout viewport the reader can see. */
export function watchDiscussionViewport(dialog: HTMLDialogElement, view: Window = window) {
  const viewport = view.visualViewport;
  if (!viewport) return () => {};
  let frame: number | null = null;
  let lastBounds = "";

  const clearBounds = () => {
    if (!lastBounds) return;
    lastBounds = "";
    for (const property of boundsProperties) dialog.style.removeProperty(property);
  };
  const update = () => {
    frame = null;
    // Keep the browser's zoom/pan behavior when the reader uses pinch zoom.
    if (Math.abs(viewport.scale - 1) > 0.01 || viewport.height <= 0) {
      clearBounds();
      return;
    }
    const height = Math.round(viewport.height);
    const top = Math.max(0, Math.round(viewport.offsetTop));
    const bottom = Math.max(0, view.document.documentElement.clientHeight - height - top);
    const bounds = [height, top, bottom];
    const key = bounds.join(",");
    if (key === lastBounds) return;
    lastBounds = key;
    boundsProperties.forEach((property, index) => {
      dialog.style.setProperty(property, String(bounds[index]) + "px");
    });
  };
  const schedule = () => {
    frame ??= view.requestAnimationFrame(update);
  };

  update();
  viewport.addEventListener("resize", schedule, { passive: true });
  viewport.addEventListener("scroll", schedule, { passive: true });
  view.addEventListener("resize", schedule, { passive: true });
  return () => {
    if (frame !== null) view.cancelAnimationFrame(frame);
    frame = null;
    viewport.removeEventListener("resize", schedule);
    viewport.removeEventListener("scroll", schedule);
    view.removeEventListener("resize", schedule);
    clearBounds();
  };
}
