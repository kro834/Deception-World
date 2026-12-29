const boundsProperties = [
  "--discussion-viewport-height",
  "--discussion-viewport-top",
  "--discussion-viewport-bottom",
] as const;

function revealFocusedEditor(dialog: HTMLDialogElement, view: Window, top: number, height: number) {
  const field = view.document.activeElement;
  if (!field?.matches("textarea") || !dialog.contains(field)) return;

  const start = dialog.getBoundingClientRect().top + dialog.clientTop;
  const head = dialog.querySelector(".discussion-dialog-head");
  const first = Math.max(top, start, head?.getBoundingClientRect().bottom ?? start) + 3;
  const last = Math.min(top + height, start + dialog.clientHeight) - 3;
  const bounds = field.getBoundingClientRect();
  if (first >= last || bounds.height <= 0) return;

  const above = bounds.top - first;
  const below = bounds.bottom - last;
  // Use the nearer edge for an editor taller than the available space.
  if (above < 0 && below <= 0) dialog.scrollTop += Math.floor(Math.max(above, below));
  else if (above >= 0 && below > 0) dialog.scrollTop += Math.ceil(Math.min(above, below));
}

/** Keep a fixed dialog within the part of the layout viewport the reader can see. */
export function watchDiscussionViewport(dialog: HTMLDialogElement, view: Window = window) {
  const viewport = view.visualViewport;
  if (!viewport) return () => {};
  let frame: number | null = null;
  let lastBounds = "";
  let lastHeight: number | null = null;

  const clearBounds = () => {
    if (!lastBounds) return;
    lastBounds = "";
    lastHeight = null;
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
    const shrinking = lastHeight !== null && height < lastHeight;
    lastBounds = key;
    lastHeight = height;
    boundsProperties.forEach((property, index) => {
      dialog.style.setProperty(property, String(bounds[index]) + "px");
    });
    // The modal can shrink after the browser has already scrolled to the field.
    // Follow the focused editor on contraction and leave subsequent pans alone.
    if (shrinking) revealFocusedEditor(dialog, view, top, height);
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

/** Fit the result in the same scroll surface as its form. If both messages
 * fit, keep the alert and the post receipt together. */
export function revealDiscussionFeedback(
  content: HTMLElement,
  origin: HTMLElement,
  result: HTMLElement,
  receipt: HTMLElement | null,
  view: Window = window,
) {
  const doc = content.ownerDocument;
  const dialog = content.closest("dialog");
  if (doc.hidden || (dialog ? !dialog.open : doc.querySelector("dialog[open]"))) return null;
  const visible = view.visualViewport;
  if (visible && visible.height <= 0) return null;
  const viewportTop = visible?.offsetTop ?? 0;
  const viewportBottom = viewportTop + (visible?.height ?? view.innerHeight);
  const heading = dialog
    ? dialog.querySelector(".discussion-dialog-head")
    : doc.querySelector(".manager-topbar, .gallery-topbar");
  const section = content.closest(".discussion-page");
  const dialogBounds = dialog?.getBoundingClientRect();
  const dialogTop = dialog && dialogBounds ? dialogBounds.top + dialog.clientTop : 0;
  const inset = section ? parseFloat(view.getComputedStyle(section).scrollMarginTop) || 0 : 0;
  const top = Math.max(viewportTop, dialogTop, heading?.getBoundingClientRect().bottom ?? inset) + 5;
  const bottom = dialog ? Math.min(viewportBottom, dialogTop + dialog.clientHeight) : viewportBottom;
  if (top >= bottom) return null;

  if (visible && Math.abs(visible.scale - 1) > 0.01) {
    // At pinch zoom leave the viewport where it is. A keyboard user can still
    // resume at a focus target already wholly inside the visible scrollport.
    const dialogLeft = dialog && dialogBounds ? dialogBounds.left + dialog.clientLeft : 0;
    const left = dialog ? Math.max(visible.offsetLeft, dialogLeft) : visible.offsetLeft;
    const viewportRight = visible.offsetLeft + visible.width;
    const right = dialog ? Math.min(viewportRight, dialogLeft + dialog.clientWidth) : viewportRight;
    if (left >= right) return null;

    const isVisible = (candidate: HTMLElement) => {
      if (!content.contains(candidate) || candidate.closest("[inert]")) return false;
      const bounds = candidate.getBoundingClientRect();
      return (
        bounds.width > 0 &&
        bounds.height > 0 &&
        bounds.left >= left &&
        bounds.right <= right &&
        bounds.top >= top &&
        bounds.bottom <= bottom &&
        (candidate.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) ??
          view.getComputedStyle(candidate).visibility === "visible")
      );
    };
    return { top, bottom, isVisible };
  }

  const resultBounds = result.getBoundingClientRect();
  if (!resultBounds.height) return null;

  const source = origin.getBoundingClientRect();
  // An alert inserted above a visible receipt can push it beyond the bottom.
  const sourceTop = origin === receipt ? Math.min(source.top, resultBounds.top) : source.top;
  if (source.bottom <= top || sourceTop >= bottom) return null;
  const receiptBounds = receipt?.getBoundingClientRect();
  let first = resultBounds.top;
  let last = resultBounds.bottom;
  if (receiptBounds?.height) {
    const combinedTop = Math.min(first, receiptBounds.top);
    const combinedBottom = Math.max(last, receiptBounds.bottom);
    if (combinedBottom - combinedTop <= bottom - top) {
      first = combinedTop;
      last = combinedBottom;
    }
  }
  const offset = first < top || last - first > bottom - top ? first - top : Math.max(0, last - bottom);
  if (offset) {
    if (dialog) dialog.scrollTop += offset;
    else view.scrollBy({ top: offset, behavior: "instant" });
  }
  return { top, bottom };
}
