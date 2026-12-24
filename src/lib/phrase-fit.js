// A protected phrase unit that cannot fit its line (2026-11-26, owner
// 「途中改行を根こそぎ直して」, follow-up on overflow).
//
// <dw-u> is `white-space: nowrap` (styles-name-words.css), so a unit holds
// together on every line. When its box is narrower than the unit itself (an
// 85px archive column, a 44px spec cell, a 22px heading at 320px) the text
// would run out of the box. This pass finds exactly those units after layout
// and sets `data-dw-fit` on them; the sheet then lets such a unit wrap at its
// own seams (a space, a hyphen, a middle dot) and, as a last resort, anywhere
// inside it. Every other unit stays whole, so the mid-word break count does
// not grow, and the text is never touched.
//
// Plain DOM reads and one attribute, no engine-specific CSS: it works the same
// in iOS Safari, Blink and Gecko. It runs only in the browser (never during
// server rendering), batches all reads before any write, and re-runs only
// when something can have changed: a resize, the web fonts arriving, nodes a
// later render adds, a press or a change (a tab, a disclosure or a dialog
// opening, a form being chosen), the page changing height (a panel swapped
// in) and content the browser skipped (content-visibility) coming into view.
// There is no scroll listener and no polling: two looks while the page settles.

export const FIT_ATTRIBUTE = "data-dw-fit";
const FIT_SELECTOR = `dw-u[${FIT_ATTRIBUTE}]`;
// Layout rounds to subpixels; anything below this is not an overflow.
const SLACK = 1.5;

/** Is a unit of `width` too wide for `room`? (both in CSS px along the line) */
export function overflows(width, room) {
  return width > 0 && room > 0 && width > room + SLACK;
}

const isFlow = (display) => display === "inline" || display === "contents";
const isContainer = (display) => /(^|-)(flex|grid)$/.test(display);

const CONTENT_VISIBILITY = { contentVisibilityAuto: true };

/**
 * Asks whether the browser renders a unit, and asks once for a whole skipped
 * section: 3,000 of Dream Chapter's units sit in a dozen of them (2026-12-24).
 * Good for one read phase only. Units come in document order, so the last
 * section found is the one to try first.
 * @param {(el: Element) => CSSStyleDeclaration} style
 */
function createSkipCheck(style) {
  let skipped = null;
  const isSkipped = (el) => el.checkVisibility?.(CONTENT_VISIBILITY) === false;
  return (unit) => {
    if (skipped?.contains(unit)) return true;
    if (!isSkipped(unit)) return false;
    let top = unit;
    while (top.parentElement && isSkipped(top.parentElement)) top = top.parentElement;
    // `display: contents` has no box of its own, yet its children can show.
    skipped = top !== unit && style(top).display !== "contents" ? top : null;
    return true;
  };
}

/**
 * The units in `units` that are wider than the box they sit in, from layout as
 * it stands. Read-only. A unit in a flex or grid item is also tested against
 * the container, because the item itself grows to the unit's width.
 * @param {Iterable<Element>} units
 * @param {(el: Element) => CSSStyleDeclaration} style
 * @returns {{ fit: Element[], pending: Element[] }} pending: units with no box yet
 */
export function measureOverflow(units, style) {
  const fit = [];
  const pending = [];
  const memo = new Map();
  const styleOf = (el) => {
    let value = memo.get(el);
    if (!value) memo.set(el, (value = style(el)));
    return value;
  };
  const blockOf = (el) => {
    let node = el.parentElement;
    while (node && isFlow(styleOf(node).display)) node = node.parentElement;
    return node;
  };
  // Padding and border subtracted from the box, on the line's axis.
  // Neighbouring words usually share the same line. Cache its room only
  // during this read phase: fitting a word may shrink a track in the next.
  const widths = new Map();
  const heights = new Map();
  const inner = (el, vertical) => {
    const rooms = vertical ? heights : widths;
    const cached = rooms.get(el);
    if (cached !== undefined) return cached;
    const s = styleOf(el);
    const size = vertical ? el.clientHeight : el.clientWidth;
    const pad = vertical
      ? parseFloat(s.paddingTop) + parseFloat(s.paddingBottom)
      : parseFloat(s.paddingLeft) + parseFloat(s.paddingRight);
    const room = size - (pad || 0);
    rooms.set(el, room);
    return room;
  };
  const skips = createSkipCheck(styleOf);
  for (const unit of units) {
    // Reading offsets inside skipped content forces its layout and web fonts.
    // Revisit it on the existing contentvisibilityautostatechange event.
    if (skips(unit)) {
      pending.push(unit);
      continue;
    }
    const boxWidth = unit.offsetWidth;
    const boxHeight = boxWidth ? undefined : unit.offsetHeight;
    if (!boxWidth && !boxHeight) {
      pending.push(unit);
      continue;
    }
    const block = blockOf(unit);
    if (!block) continue;
    const vertical = (styleOf(block).writingMode ?? "").startsWith("vertical");
    const width = vertical ? (boxHeight ?? unit.offsetHeight) : boxWidth;
    // The unit is measured as the page lays it out (nowrap), so its own width
    // is the width it would need. Walk from its block out through flex and
    // grid containers, stopping at anything that is meant to overflow.
    let node = block;
    let tooWide = false;
    for (let depth = 0; node && depth < 4; depth += 1) {
      const s = styleOf(node);
      if (/^(auto|scroll)$/.test(s.overflowX) && depth) break;
      // A line that is meant to run on or be cut short (a ticker, an ellipsis).
      if (/^(nowrap|pre)$/.test(s.whiteSpace)) break;
      if (s.textOverflow === "ellipsis" && s.overflowX !== "visible") break;
      const room = inner(node, vertical);
      if (!room) {
        pending.push(unit);
        break;
      }
      if (overflows(width, room)) {
        tooWide = true;
        break;
      }
      const parent = node.parentElement;
      if (!parent || !isContainer(styleOf(parent).display) || styleOf(parent).overflowX !== "visible") break;
      node = parent;
    }
    if (tooWide) fit.push(unit);
  }
  return { fit, pending };
}

/**
 * Start watching a document. Returns a function that stops it. Does nothing
 * (and returns a no-op) where there is no layout to read.
 * @param {Document} [doc]
 */
export function watchPhraseFit(doc = typeof document === "undefined" ? undefined : document) {
  const win = doc?.defaultView;
  if (!doc || !win || !win.requestAnimationFrame || !win.MutationObserver) return () => {};
  let pending = [];
  let frame = 0;
  let timer = 0;
  let full = true;
  let stopped = false;
  const style = (el) => win.getComputedStyle(el);

  const run = () => {
    frame = 0;
    if (stopped || !doc.body) return;
    const was = [...doc.querySelectorAll(FIT_SELECTOR)];
    if (!full) {
      // Nothing is fitted and nothing that waited for a box has one yet: this
      // pass would change nothing. A fitted unit is always decided again, since
      // larger or smaller text can reach us as a new page height only. The
      // units of a page that has gone are let go here too.
      pending = pending.filter((unit) => unit.isConnected);
      const skips = createSkipCheck(style);
      if (!was.length && !pending.some((unit) => !skips(unit))) return;
    }
    // Units already set are measured as the page lays them out (nowrap) too,
    // so they are released first and decided again; all reads then come
    // before the writes, within this one frame.
    for (const unit of was) unit.removeAttribute(FIT_ATTRIBUTE);
    const candidates = full
      ? [...doc.querySelectorAll("dw-u")]
      : [...new Set([...pending, ...was.filter((unit) => unit.isConnected)])];
    let result = measureOverflow(candidates, style);
    pending = result.pending;
    // A wrapped unit narrows a shrink-to-fit grid or flex track around it, and
    // that can leave a neighbour too wide: look again at the rest until
    // nothing new overflows (never more than a few rounds).
    const fitted = new Set();
    for (let round = 0; round < 4 && result.fit.length; round += 1) {
      for (const unit of result.fit) {
        unit.setAttribute(FIT_ATTRIBUTE, "");
        fitted.add(unit);
      }
      result = measureOverflow(candidates.filter((unit) => !fitted.has(unit)), style);
    }
    full = false;
  };
  const schedule = (everything, delay = 0) => {
    if (stopped) return;
    if (everything) full = true;
    else if (!pending.length && !full) return;
    if (frame || timer) return;
    const go = () => {
      timer = 0;
      frame = win.requestAnimationFrame(run);
    };
    if (delay) timer = win.setTimeout(go, delay);
    else go();
  };

  const observer = new win.MutationObserver((records) => {
    // A tab can update aria-selected before inserting its new panel in the
    // same batch. A pending-only check must not hide those newly added names.
    let stateChanged = false;
    for (const record of records) {
      if (record.type === "attributes") {
        stateChanged = true;
        continue;
      }
      for (const node of record.addedNodes)
        if (node.nodeType === 1 && (node.localName === "dw-u" || node.querySelector?.("dw-u")))
          return schedule(true, 80);
    }
    if (stateChanged) schedule(false, 60);
  });
  observer.observe(doc.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["open", "hidden", "aria-selected", "aria-expanded", "aria-hidden", "data-state"],
  });
  // Width changes and fonts change every unit; the rest re-check only units
  // that had no box (a closed tab, a dialog, skipped content).
  const onResize = () => schedule(true, 120);
  const onMaybe = () => schedule(false, 160);
  const onPress = (event) => {
    // Tapping inert copy should not measure all 3,000+ words on Dream.
    // Keep the full pass for controls nested in prose, disclosures and forms.
    if (
      event.type === "click" &&
      event.target?.closest?.("p, h1, h2, h3, h4, h5, h6, blockquote, figcaption, dt, dd") &&
      !event.target.closest('a, button, label, input, textarea, select, summary, [role], [onclick], [contenteditable], [aria-controls], [aria-expanded], [tabindex]:not([tabindex="-1"])')
    ) return;
    schedule(true, 180);
  };
  // iOS Safari fires `resize` each time its toolbar collapses or returns while
  // the page scrolls, with the same width: only a new width needs every unit
  // looked at again (a turn of the device always does).
  let windowWidth = win.innerWidth;
  const onWindowResize = () => {
    const now = win.innerWidth;
    const same = Math.abs(now - windowWidth) < 0.5;
    windowWidth = now;
    schedule(!same, 120);
  };
  win.addEventListener("resize", onWindowResize, { passive: true });
  win.addEventListener("orientationchange", onResize, { passive: true });
  // Content the browser skipped (content-visibility: auto) gets its layout as
  // it nears the viewport; a page that swaps panels changes its own height.
  doc.addEventListener("contentvisibilityautostatechange", onMaybe, { capture: true });
  // Only the page's width (or its first measure) changes what a unit needs. A
  // page that merely grew taller (content skipped by content-visibility coming
  // into layout as it scrolls) gives a box to the units that had none: those
  // are the pending ones. A full look at every unit on each such growth cost a
  // long task every few seconds of scrolling a long page (2026-11-29).
  let width = -1;
  const size = win.ResizeObserver
    ? new win.ResizeObserver((entries) => {
        const now = entries[entries.length - 1]?.contentRect.width ?? 0;
        const same = width >= 0 && Math.abs(now - width) < 0.5;
        width = now;
        schedule(!same, 120);
      })
    : null;
  size?.observe(doc.documentElement);
  doc.addEventListener("click", onPress, { passive: true, capture: true });
  doc.addEventListener("change", onPress, { passive: true, capture: true });
  doc.addEventListener("toggle", onPress, { capture: true });
  doc.addEventListener("transitionend", onMaybe, { passive: true, capture: true });
  doc.fonts?.ready.then(() => schedule(true, 0)).catch(() => {});
  doc.fonts?.addEventListener?.("loadingdone", onResize);
  // Script that lays a page out after it loads (swapping panels, sizing
  // cards) can change a box without any event this pass hears: look again
  // once the page has loaded and twice more as it settles.
  const settle = [win.setTimeout(() => schedule(true, 0), 700), win.setTimeout(() => schedule(true, 0), 2200)];
  const onLoad = () => schedule(true, 0);
  win.addEventListener("load", onLoad);
  schedule(true, 0);
  return () => {
    for (const id of settle) win.clearTimeout(id);
    win.removeEventListener("load", onLoad);
    stopped = true;
    observer.disconnect();
    win.removeEventListener("resize", onWindowResize);
    win.removeEventListener("orientationchange", onResize);
    doc.removeEventListener("contentvisibilityautostatechange", onMaybe, { capture: true });
    size?.disconnect();
    doc.removeEventListener("click", onPress, { capture: true });
    doc.removeEventListener("change", onPress, { capture: true });
    doc.removeEventListener("toggle", onPress, { capture: true });
    doc.removeEventListener("transitionend", onMaybe, { capture: true });
    doc.fonts?.removeEventListener?.("loadingdone", onResize);
    if (frame) win.cancelAnimationFrame(frame);
    if (timer) win.clearTimeout(timer);
  };
}
