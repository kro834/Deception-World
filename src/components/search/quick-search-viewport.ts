import { acquireViewportScrollLock } from "../../lib/viewport-scroll-lock.js";

/** Scroll only the search surface. Its opening animation scales DOMRect
 * coordinates, while clientHeight and scrollTop stay in layout pixels. */
function itemEdges(scroller: HTMLElement, item: Element, list?: HTMLElement) {
  const bounds = scroller.getBoundingClientRect();
  const scale = bounds.height / scroller.offsetHeight || 1;
  const rect = item.getBoundingClientRect();
  // The list also rises independently. Anchor it to its final layout
  // position so a second key during that animation cannot clip a row.
  const moving = list?.offsetParent === scroller ? list : null;
  const origin = moving ? moving.getBoundingClientRect().top : bounds.top;
  const offset = moving ? moving.offsetTop - scroller.scrollTop : -scroller.clientTop;
  const above = (rect.top - origin) / scale + offset;
  const height = scroller.clientHeight;
  const below = (rect.bottom - origin) / scale + offset - height;
  return { above, below, height };
}

export function revealQuickSearchItem(
  scroller: HTMLElement,
  item: Element,
  list?: HTMLElement,
  field?: HTMLElement | null,
) {
  const { above: top, below, height } = itemEdges(scroller, item, list);
  // In a single scrolling panel, keep the query beside its active option
  // whenever both fit. Leave 4px above and below the field for its ring.
  const reserve = field && scroller === list?.parentElement ? field.offsetHeight + 8 : 0;
  const keepQuery = reserve > 0 && top - below >= reserve + 1;
  field?.toggleAttribute("data-keep-query", keepQuery);
  const above = keepQuery ? top - reserve : top;
  // A fractional edge must survive a browser rounding scrollTop to a pixel.
  // If the item itself is taller than the viewport, keep its start visible.
  if (above < 0) scroller.scrollTop += Math.floor(above);
  else if (below > 0) scroller.scrollTop += Math.min(Math.floor(above), Math.ceil(below));
  // The observer can use the same layout measurement to isolate the pinned field.
  return keepQuery ? height - reserve : 0;
}

/** Show the heading on a new query unless it would hide the caret.
 * Compute the target first so a keystroke never scrolls up and back. */
export function resetSearchScroll(list: HTMLDivElement | null) {
  if (!list) return;
  if (list.scrollTop) list.scrollTop = 0;
  const panel = list.parentElement;
  if (!panel) return;
  const input = panel.parentElement?.hasAttribute("data-short-viewport")
    ? panel.querySelector("input")
    : null;
  let top = 0;
  if (input) {
    // Measure its natural position even when clearing the selection on ArrowUp.
    input.parentElement?.removeAttribute("data-keep-query");
    const { above, below } = itemEdges(panel, input);
    top = Math.max(0, panel.scrollTop + Math.min(Math.floor(above), Math.ceil(below)));
  }
  if (panel.scrollTop !== top) panel.scrollTop = top;
}

/** Both the palette and its native GET fallback own the viewport while open. */
export function acquireQuickSearchViewport(dialog: HTMLDialogElement, view: typeof window = window) {
  const releaseScroll = acquireViewportScrollLock();
  const viewport = view.visualViewport;
  if (!viewport) return releaseScroll;

  let frame: number | null = null;
  let lastHeight = 0;
  let lastTop = 0;
  const reset = () => {
    if (!lastHeight) return;
    lastHeight = 0;
    dialog.style.removeProperty("--qs-visible-height");
    dialog.style.removeProperty("--qs-visible-top");
    delete dialog.dataset.keyboardViewport;
  };
  const measure = () => {
    frame = null;
    // Safari may leave dvh unchanged under the keyboard. Leave pinch zoom
    // and small browser-chrome movements to the browser.
    const { height, offsetTop, scale } = viewport;
    if (Math.abs(scale - 1) > 0.01 || !(height >= 1 && view.innerHeight - height >= 88)) {
      reset();
      return;
    }
    const visible = Math.floor(height);
    // Do not carry an elastic scroll offset beyond the layout viewport.
    const top = Math.max(0, Math.min(view.innerHeight - visible, Math.round(offsetTop) || 0));
    if (visible === lastHeight && top === lastTop) return;
    lastHeight = visible;
    lastTop = top;
    dialog.style.setProperty("--qs-visible-height", `${visible}px`);
    dialog.style.setProperty("--qs-visible-top", `${top}px`);
    dialog.dataset.keyboardViewport = "true";
  };
  const panel = dialog.querySelector<HTMLElement>(".quick-search-panel");
  let controls: ResizeObserver | undefined;
  let fitFrame: number | null = null;
  let fitPanel: (() => void) | undefined;
  let focusFrame: number | null = null;
  const revealFocusedControl = (event: FocusEvent) => {
    const target = event.target;
    if (!panel || !(target instanceof view.HTMLElement) || !target.matches("button, a, input") || !panel.contains(target)) return;
    if (focusFrame !== null) view.cancelAnimationFrame(focusFrame);
    focusFrame = view.requestAnimationFrame(() => {
      focusFrame = null;
      if (dialog.ownerDocument.activeElement === target) revealQuickSearchItem(panel, target);
    });
  };
  panel?.addEventListener("focusin", revealFocusedControl);
  if (panel && view.ResizeObserver) {
    fitPanel = () => {
      // A split window or interactive-widget=resizes-content can shrink
      // the panel without changing the visual/layout viewport difference.
      // Reserve a 100px result plus the controls (224px compact, 260px full).
      dialog.toggleAttribute("data-short-viewport", panel.clientHeight < (lastHeight ? 324 : 360));
      // Native Tab reveals a control on focus, not on subsequent resizes.
      const focused = dialog.ownerDocument.activeElement;
      // With a selection the active row, rather than the caret, owns the scroll.
      if (focused?.matches("button, a, input:not([aria-activedescendant])") && panel.contains(focused))
        revealQuickSearchItem(panel, focused);
    };
    // The compact footer itself changes the height of an auto-sized panel.
    // Committing that change inside ResizeObserver can lose the next resize.
    controls = new view.ResizeObserver(() => {
      fitFrame ??= view.requestAnimationFrame(() => {
        fitFrame = null;
        fitPanel?.();
      });
    });
    controls.observe(panel);
  }
  const onViewportChange = () => {
    const hadKeyboard = lastHeight > 0;
    measure();
    // The controls can change height without resizing the panel itself.
    if (hadKeyboard !== (lastHeight > 0)) fitPanel?.();
  };
  const queue = () => {
    frame ??= view.requestAnimationFrame(onViewportChange);
  };
  measure();
  viewport.addEventListener("resize", queue);
  viewport.addEventListener("scroll", queue);
  view.addEventListener("resize", queue);
  return () => {
    if (frame !== null) view.cancelAnimationFrame(frame);
    if (focusFrame !== null) view.cancelAnimationFrame(focusFrame);
    panel?.removeEventListener("focusin", revealFocusedControl);
    controls?.disconnect();
    if (fitFrame !== null) view.cancelAnimationFrame(fitFrame);
    viewport.removeEventListener("resize", queue);
    viewport.removeEventListener("scroll", queue);
    view.removeEventListener("resize", queue);
    if (controls) dialog.removeAttribute("data-short-viewport");
    reset();
    releaseScroll();
  };
}

/** A hash traversal can leave the host mounted. A native GET can freeze it
 * in the back/forward cache before React gets another render. */
export function watchQuickSearchDeparture(view: Window, dismiss: () => void) {
  view.addEventListener("popstate", dismiss);
  view.addEventListener("pagehide", dismiss);
  return () => {
    view.removeEventListener("popstate", dismiss);
    view.removeEventListener("pagehide", dismiss);
  };
}
