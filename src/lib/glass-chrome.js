// The shared chrome's glass (src/styles-glass-chrome.css): the moving
// specular, the travelling lens and the grow-from-trigger origin.
//
// html[data-glass-ready] says this script runs; every rule that removes an
// existing affordance (a current tab's own pill) waits for it, so the first
// paint before hydration keeps today's chrome. Nothing here runs at rest.
//
// - Specular (fine pointers, motion allowed, not economy, read at event
//   time): one delegated, passive pointer listener. Entering a glass control
//   moves the one shared <i class="glass-spec"> into it; moving writes
//   --glass-x / --glass-y (pixels inside the control) on it in the next
//   animation frame, at most once a frame. Leaving, a scroll or a hidden tab
//   takes it out again. No allocation per move: the rect is read once on
//   enter and the element is reused.
// - Lens: a track (the special sites' chapter bar, the dossier tab bar) gets
//   data-glass-lens and --lens-x / --lens-y / --lens-w0 / --lens-h /
//   --lens-sx for its current link (aria-current). The sheet draws the lens
//   on the track's free ::after and springs it to the new link; a move
//   marks data-lens-moving for LENS_SWELL_MS so it swells while it travels.
//   Measured when aria-current or display preferences change, a track
//   appears or a track resizes.
// - Origin: the quick search panel grows out of the control that opened
//   it. The last pointerdown's point is kept, and when
//   one of those dialogs opens its --glass-ox / --glass-oy say where that
//   point sits on the panel. Opened from the keyboard, it grows from the top.
// - Refraction: Chromium draws an SVG filter in backdrop-filter; WebKit and
//   Gecko do not (CSS.supports can't tell them apart), so the lens's
//   displacement filter is turned on (html[data-glass-refract]) only where
//   navigator.userAgentData exists (Chromium's own API, as the optional
//   glass's lens test in src/lib/button-style.js) and CSS.supports agrees;
//   never as a requirement. The CSS lens stays without it.

const GLASS =
  ".topbar a[href], .topbar button, nav#saga-reading-chapters a, .saga-chapter-toggle, " +
  ".dossier-reader-links a, #site-side-panel a[href], #site-side-panel button, " +
  "dialog.quick-search button, dialog.quick-search a[href]";
const SKIP = ".zeus-button, [data-fx-skip], .liquid-swipe-tabs, [data-glass-skip]";
const TRACKS = "nav#saga-reading-chapters, .dossier-reader-links";
const GROWS = "dialog.quick-search";
const LENS_SWELL_MS = 300;
const FILTER_ID = "dw-glass-lens";

/**
 * Start the chrome glass on `doc` and return a disposer.
 * @param {Document} [doc]
 */
export function watchGlassChrome(doc = document) {
  const view = doc.defaultView;
  if (!view || typeof view.matchMedia !== "function") return () => {};
  const root = doc.documentElement;
  const fine = view.matchMedia("(hover: hover) and (pointer: fine)");
  const calm = view.matchMedia("(prefers-reduced-motion: reduce)");
  const economy = () => root.getAttribute("data-world-effects") === "economy";
  const optedOut = () => root.getAttribute("data-button-style") === "liquid";
  // A lens lies over the current label; where surfaces must be opaque the
  // current tab keeps its own pill instead (an unknown feature is false).
  const plain = view.matchMedia(
    "(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)",
  );

  /* ---- specular ---- */
  const spec = doc.createElement("i");
  spec.className = "glass-spec";
  spec.setAttribute("aria-hidden", "true");
  /** @type {HTMLElement | null} */
  let host = null;
  let left = 0;
  let top = 0;
  let px = 0;
  let py = 0;
  let frame = 0;
  const paint = () => {
    frame = 0;
    if (!host) return;
    spec.style.setProperty("--glass-x", `${px - left}px`);
    spec.style.setProperty("--glass-y", `${py - top}px`);
  };
  const release = () => {
    if (frame) view.cancelAnimationFrame(frame);
    frame = 0;
    if (host) host.removeAttribute("data-glass-hover");
    host = null;
    spec.remove();
  };
  const skipSpec = () =>
    !fine.matches || calm.matches || economy() || optedOut() || plain.matches;
  // A stationary pointer will not send another move to retire the old shine.
  const syncSpec = () => {
    if (host && skipSpec()) release();
  };
  /** @param {PointerEvent} event */
  const onMove = (event) => {
    if (event.pointerType !== "mouse" && event.pointerType !== "pen") return;
    const target = /** @type {Element | null} */ (event.target);
    const el = target && typeof target.closest === "function" ? target.closest(GLASS) : null;
    if (!el || skipSpec() || el.closest(SKIP)) {
      if (host) release();
      return;
    }
    if (el !== host) {
      release();
      if (view.getComputedStyle(el).position === "static") return;
      host = /** @type {HTMLElement} */ (el);
      const rect = host.getBoundingClientRect();
      left = rect.left + host.clientLeft;
      top = rect.top + host.clientTop;
      host.setAttribute("data-glass-hover", "");
      host.append(spec);
    }
    px = event.clientX;
    py = event.clientY;
    if (!frame) frame = view.requestAnimationFrame(paint);
  };
  const onOut = (/** @type {PointerEvent} */ event) => {
    if (host && !host.contains(/** @type {Node | null} */ (event.relatedTarget))) release();
  };
  const onScroll = () => {
    if (host) release();
  };

  /* ---- lens ---- */
  /** @type {WeakMap<Element, { x: number, y: number, width: number, height: number, w0: number }>} */
  const lenses = new WeakMap();
  /** @type {Map<Element, number>} */
  const swells = new Map();
  /** @param {Element} track */
  const stopSwell = (track) => {
    const timer = swells.get(track);
    if (timer === undefined) return;
    view.clearTimeout(timer);
    swells.delete(track);
    track.removeAttribute("data-lens-moving");
  };
  const resize = typeof view.ResizeObserver === "function"
    ? new view.ResizeObserver((entries) => {
      for (const entry of entries) {
        lenses.delete(entry.target);
        measure(entry.target, true);
      }
    })
    : null;
  /** @type {WeakSet<Element>} */
  const watched = new WeakSet();
  /** @param {Element} track @param {boolean} [resized] a new size: re-anchor, no swell */
  const measure = (track, resized = false) => {
    const el = /** @type {HTMLElement} */ (track);
    const link = /** @type {HTMLElement | null} */ (el.querySelector('a[aria-current]:not([aria-current="false"])'));
    if (!link || optedOut() || plain.matches || link.offsetWidth === 0 || el.offsetWidth === 0) {
      stopSwell(el);
      el.removeAttribute("data-glass-lens");
      lenses.delete(el);
      return;
    }
    // Layout offsets from the track's padding box (the lens's containing
    // block once data-glass-lens is on), so a press swell or another
    // transform never moves the lens.
    const r = { width: link.offsetWidth, height: link.offsetHeight };
    const x = chainLeft(link) - chainLeft(el) - el.clientLeft;
    const y = chainTop(link) - chainTop(el) - el.clientTop;
    const was = lenses.get(el);
    const w0 = was ? was.w0 : r.width;
    // Two rows of the compact chapter grid can share a column.
    if (was && was.x === x && was.y === y && was.width === r.width &&
        was.height === r.height && el.hasAttribute("data-glass-lens")) return;
    // The lens scales about its centre, so its box starts half the width
    // change earlier.
    el.style.setProperty("--lens-x", `${x + (r.width - w0) / 2}px`);
    el.style.setProperty("--lens-y", `${y}px`);
    el.style.setProperty("--lens-w0", `${w0}px`);
    el.style.setProperty("--lens-h", `${r.height}px`);
    el.style.setProperty("--lens-sx", `${r.width / w0}`);
    lenses.set(el, { x, y, ...r, w0 });
    if (!el.hasAttribute("data-glass-lens")) {
      el.setAttribute("data-glass-lens", "");
      return;
    }
    if (resized || calm.matches) {
      stopSwell(el);
      return;
    }
    // A travel: swell while it moves.
    view.clearTimeout(swells.get(el) ?? 0);
    el.setAttribute("data-lens-moving", "");
    swells.set(el, view.setTimeout(() => stopSwell(el), LENS_SWELL_MS));
  };
  // Ordinary DOM changes only discover new tracks. Revisit existing tracks
  // on a selection, size or display preference change.
  let scanQueued = 0;
  let refreshAll = false;
  /** @type {Set<Element>} */
  const pending = new Set();
  const scan = () => {
    scanQueued = 0;
    for (const track of doc.querySelectorAll(TRACKS)) {
      if (!watched.has(track)) {
        watched.add(track);
        resize?.observe(track);
      } else if (!refreshAll) continue;
      pending.add(track);
    }
    refreshAll = false;
    for (const track of pending) if (track.isConnected) measure(track);
    pending.clear();
  };
  const queueScan = () => {
    if (!scanQueued) scanQueued = view.requestAnimationFrame(scan);
  };
  const refreshTracks = () => {
    syncSpec();
    refreshAll = true;
    queueScan();
  };

  /* ---- origin ---- */
  let downX = -1;
  let downY = -1;
  let downAt = 0;
  /** @param {PointerEvent} event */
  const onDown = (event) => {
    downX = event.clientX;
    downY = event.clientY;
    downAt = event.timeStamp;
  };
  const onKey = () => {
    downAt = 0;
  };
  /** @param {HTMLElement} dialog */
  const origin = (dialog) => {
    const panel = /** @type {HTMLElement | null} */ (
      dialog.querySelector(".quick-search-panel")
    );
    if (!panel) return;
    const fresh = downAt && view.performance.now() - downAt < 1500;
    if (!fresh) {
      panel.style.removeProperty("--glass-ox");
      panel.style.removeProperty("--glass-oy");
      return;
    }
    // The panel's untransformed box: the dialog (never transformed) plus
    // the panel's layout offset, since the panel may already be scaling.
    const d = dialog.getBoundingClientRect();
    const left = d.left + dialog.clientLeft + (panel.offsetParent === dialog ? panel.offsetLeft : 0);
    const top = d.top + dialog.clientTop + (panel.offsetParent === dialog ? panel.offsetTop : 0);
    const w = panel.offsetWidth;
    const h = panel.offsetHeight;
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    panel.style.setProperty("--glass-ox", `${clamp(downX - left, -w, w * 2)}px`);
    panel.style.setProperty("--glass-oy", `${clamp(downY - top, -h, h * 2)}px`);
  };

  const observer = new view.MutationObserver((records) => {
    for (const record of records) {
      if (record.target === root) {
        if (record.attributeName === "data-world-effects") syncSpec();
        else refreshTracks();
      } else if (record.type === "attributes" && record.attributeName === "open") {
        const t = /** @type {HTMLElement} */ (record.target);
        if (t.hasAttribute("open") && t.matches(GROWS)) origin(t);
      } else if (record.type === "attributes") {
        const track = /** @type {Element} */ (record.target).closest(TRACKS);
        if (track && watched.has(track)) {
          pending.add(track);
          queueScan();
        }
      } else if (!specOnly(record)) queueScan();
    }
  });
  /** The specular's own moves are not the page changing. @param {MutationRecord} record */
  const specOnly = (record) =>
    (record.addedNodes.length === 0 || (record.addedNodes.length === 1 && record.addedNodes[0] === spec)) &&
    (record.removedNodes.length === 0 || (record.removedNodes.length === 1 && record.removedNodes[0] === spec));

  /* ---- refraction ---- */
  const brands = /** @type {{ userAgentData?: { brands?: unknown } }} */ (view.navigator).userAgentData?.brands;
  const blink =
    Array.isArray(brands) &&
    typeof view.CSS?.supports === "function" &&
    view.CSS.supports("backdrop-filter", `url(#${FILTER_ID}) blur(1px)`);
  /** @type {Element | null} */
  let defs = null;
  if (blink && !doc.getElementById(FILTER_ID)) {
    defs = lensFilter(doc);
    doc.body.append(defs);
    root.setAttribute("data-glass-refract", "");
  }

  doc.addEventListener("pointermove", onMove, { passive: true });
  doc.addEventListener("pointerout", onOut, { passive: true });
  doc.addEventListener("pointerdown", onDown, { passive: true, capture: true });
  doc.addEventListener("keydown", onKey, { passive: true, capture: true });
  view.addEventListener("scroll", onScroll, { passive: true, capture: true });
  doc.addEventListener("visibilitychange", onScroll);
  // Some WebKit builds notify matchMedia before they update the lens's
  // pseudo-element rules. Stop any transition and its swell in the same turn.
  const syncMotion = () => {
    root.setAttribute("data-glass-ready", calm.matches ? "still" : "");
    if (!calm.matches) return;
    release();
    for (const track of swells.keys()) stopSwell(track);
  };
  fine.addEventListener?.("change", syncSpec);
  calm.addEventListener?.("change", syncMotion);
  plain.addEventListener?.("change", refreshTracks);
  observer.observe(root, {
    attributes: true,
    attributeFilter: ["data-button-style", "data-world-effects"],
  });
  observer.observe(doc.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["aria-current", "open"],
  });
  syncMotion();
  scan();

  return () => {
    release();
    if (scanQueued) view.cancelAnimationFrame(scanQueued);
    fine.removeEventListener?.("change", syncSpec);
    calm.removeEventListener?.("change", syncMotion);
    plain.removeEventListener?.("change", refreshTracks);
    for (const track of swells.keys()) stopSwell(track);
    observer.disconnect();
    resize?.disconnect();
    doc.removeEventListener("pointermove", onMove);
    doc.removeEventListener("pointerout", onOut);
    doc.removeEventListener("pointerdown", onDown, { capture: true });
    doc.removeEventListener("keydown", onKey, { capture: true });
    view.removeEventListener("scroll", onScroll, { capture: true });
    doc.removeEventListener("visibilitychange", onScroll);
    defs?.remove();
    root.removeAttribute("data-glass-refract");
    root.removeAttribute("data-glass-ready");
    for (const track of doc.querySelectorAll("[data-glass-lens]")) {
      track.removeAttribute("data-glass-lens");
      track.removeAttribute("data-lens-moving");
    }
  };
}

/** @param {HTMLElement | null} node */
function chainLeft(node) {
  let x = 0;
  for (let n = node; n; n = /** @type {HTMLElement | null} */ (n.offsetParent)) x += n.offsetLeft;
  return x;
}
/** @param {HTMLElement | null} node */
function chainTop(node) {
  let y = 0;
  for (let n = node; n; n = /** @type {HTMLElement | null} */ (n.offsetParent)) y += n.offsetTop;
  return y;
}

/**
 * The lens's displacement: a rim that bends what is behind it outward and a
 * clear middle. Built once from markup (no image download): the map is a
 * rounded rectangle whose red/green channels push along the edge normal.
 * @param {Document} doc
 */
function lensFilter(doc) {
  const NS = "http://www.w3.org/2000/svg";
  const svg = doc.createElementNS(NS, "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("width", "0");
  svg.setAttribute("height", "0");
  svg.setAttribute("style", "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none");
  const map =
    "<svg xmlns='http://www.w3.org/2000/svg' width='200' height='60'>" +
    "<defs><linearGradient id='x' x1='0' x2='1'><stop offset='0' stop-color='#f00'/>" +
    "<stop offset='.12' stop-color='#800000'/><stop offset='.88' stop-color='#800000'/>" +
    "<stop offset='1' stop-color='#000'/></linearGradient>" +
    "<linearGradient id='y' y1='0' y2='1' x1='0' x2='0'><stop offset='0' stop-color='#0f0'/>" +
    "<stop offset='.3' stop-color='#008000'/><stop offset='.7' stop-color='#008000'/>" +
    "<stop offset='1' stop-color='#000'/></linearGradient></defs>" +
    "<rect width='200' height='60' fill='url(#x)'/>" +
    "<rect width='200' height='60' fill='url(#y)' style='mix-blend-mode:screen'/></svg>";
  svg.innerHTML =
    `<filter id="${FILTER_ID}" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">` +
    `<feImage href="data:image/svg+xml,${encodeURIComponent(map)}" preserveAspectRatio="none" result="map"/>` +
    `<feDisplacementMap in="SourceGraphic" in2="map" scale="7" xChannelSelector="R" yChannelSelector="G"/>` +
    `</filter>`;
  return svg;
}
