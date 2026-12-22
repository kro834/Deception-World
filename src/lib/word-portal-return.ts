// 言葉の覗き穴: the way back. When a name's window goes to a record, the
// sentence it was read in is remembered for the rest of the document's life:
// a small ring on the record leads back to that exact line. Module state only;
// the alignment runs only after a return, briefly, and stops when the reader
// takes over (the same rule as the site's own position restoring).

export type WordPortalReturnRecord = {
  /** The source entry: its router index, path and query, and an anchor near the name. */
  sourceIndex: number | null;
  sourcePath: string;
  sourceSearch: string;
  anchor: string | null;
  /** Which name: its key and its place among the names with that key. */
  termKey: string;
  ordinal: number;
  /** Where the name's line sat in the viewport (layout position, no transforms). */
  termTop: number;
  inDetails: boolean;
  keyboard: boolean;
  /** The source record's picture and name (for the ring). */
  art?: string;
  pos?: string;
  label: string;
  /** The destination's pathname, and its entry's router index once arrived. */
  to: string;
  arrivalIndex: number | null;
  /** The tab's history length on arrival: entries added since that the router
   * did not number (a link inside the archive's frame) show as a difference. */
  arrivalLength: number | null;
};

let active: WordPortalReturnRecord | null = null;
const listeners = new Set<() => void>();

export const getWordPortalReturn = () => active;
export function setWordPortalReturn(record: WordPortalReturnRecord | null) {
  if (active === record) return;
  active = record;
  for (const listener of listeners) listener();
}
export function subscribeWordPortalReturn(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** The router's index of the current history entry, when it has a real one. */
export function wordPortalHistoryIndex(): number | null {
  const index = (window.history.state as { __TSR_index?: unknown } | null)?.__TSR_index;
  return typeof index === "number" && Number.isInteger(index) ? index : null;
}

/** An element's top in the document, from layout (the ring chain's hang is a transform). */
export function wordPortalLayoutTop(el: HTMLElement): number {
  let top = 0;
  for (let node: HTMLElement | null = el; node; node = node.offsetParent as HTMLElement | null)
    top += node.offsetTop;
  return top;
}

/** The return record for a name about to go to `to` (its term's pathname). */
export function wordPortalReturnFrom(
  term: HTMLAnchorElement,
  keyboard: boolean,
  to: string,
): WordPortalReturnRecord {
  const key = term.dataset.wpTerm ?? "";
  const same = [
    ...document.querySelectorAll<HTMLAnchorElement>(`a.wp-term[data-wp-term="${key}"]`),
  ];
  return {
    sourceIndex: wordPortalHistoryIndex(),
    sourcePath: window.location.pathname,
    sourceSearch: window.location.search,
    anchor: term.closest<HTMLElement>("[id]")?.id ?? null,
    termKey: key,
    ordinal: Math.max(0, same.indexOf(term)),
    termTop: wordPortalLayoutTop(term) - window.scrollY,
    inDetails: Boolean(term.closest("details")),
    keyboard,
    art: term.dataset.wpArt,
    pos: term.dataset.wpPos,
    label: term.dataset.wpFrom ?? "",
    to,
    arrivalIndex: null,
    arrivalLength: null,
  };
}

const TAKE_OVER = ["pointerdown", "wheel", "touchmove"] as const;
const RETURN_KEYS = new Set([
  " ", "PageUp", "PageDown", "Home", "End", "ArrowUp", "ArrowDown", "Tab", "Enter", "Escape",
]);

/**
 * Put the name's line back where it was in the viewport: reopen a folded
 * <details> first, then scroll by the difference, frame by frame while the
 * page settles (up to 4 s). Any input from the reader stops it.
 */
export function alignWordPortalReturn(
  record: WordPortalReturnRecord,
  done?: () => void,
): () => void {
  const root = document.documentElement;
  const started = performance.now();
  let frame = 0;
  const href = window.location.href;
  const key = window.history.state?.__TSR_key;
  const events = new AbortController();
  const options = { capture: true, passive: true, signal: events.signal };
  let steady = 0;
  let opened = false;
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    window.cancelAnimationFrame(frame);
    events.abort();
    done?.();
  };
  for (const type of TAKE_OVER) document.addEventListener(type, stop, options);
  window.addEventListener("pagehide", stop, options);
  document.addEventListener("keydown", (event) => {
    if (!event.isComposing && event.keyCode !== 229 && RETURN_KEYS.has(event.key)) stop();
  }, options);
  document.addEventListener("focusin", (event) => {
    // Allow router focus on a temporary non-tabbable page heading.
    if (event.target instanceof HTMLElement && event.target.tabIndex >= 0) stop();
  }, options);

  const step = () => {
    frame = 0;
    if (stopped) return;
    if (performance.now() - started > 4000) return stop();
    if (window.location.href !== href || window.history.state?.__TSR_key !== key) return stop();
    frame = window.requestAnimationFrame(step);
    if (root.hasAttribute("data-loading") || root.hasAttribute("data-route-scroll-settling"))
      return;
    const term = document.querySelectorAll<HTMLAnchorElement>(
      `a.wp-term[data-wp-term="${record.termKey}"]`,
    )[record.ordinal];
    if (!term) return;
    const details = term.closest("details");
    if (details && !details.open) {
      details.open = true;
      opened = true;
      return;
    }
    const dy = wordPortalLayoutTop(term) - window.scrollY - record.termTop;
    if (Math.abs(dy) > 2) {
      window.scrollBy({ top: dy, behavior: "instant" });
      steady = 0;
      return;
    }
    steady += 1;
    // Held for a few frames (late layout below can still shift it): done.
    if (steady >= (opened ? 8 : 6)) {
      if (record.keyboard) term.focus({ preventScroll: true });
      stop();
    }
  };
  frame = window.requestAnimationFrame(step);
  return stop;
}

/**
 * After a keyboard go to an entry (a place's or a term's on /world, the
 * archive's switcher), focus that entry once the route has settled and it
 * can take focus, as a go within the page already does: across pages the
 * route's own focus can land on the page's heading while the entry is not
 * drawn yet, or on the body while the archive's switcher is still inert
 * (behaviour review 2026-12-04, finding 2). Frame by frame for up to 4 s,
 * until focus has held for a few frames; any input from the reader stops it.
 */
export function focusWordPortalArrival(hash: string): () => void {
  const root = document.documentElement;
  const started = performance.now();
  let frame = 0;
  let held = 0;
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    window.cancelAnimationFrame(frame);
    for (const type of TAKE_OVER) document.removeEventListener(type, stop, true);
    document.removeEventListener("keydown", stop, true);
  };
  for (const type of TAKE_OVER)
    document.addEventListener(type, stop, { capture: true, passive: true });
  document.addEventListener("keydown", stop, true);
  const step = () => {
    frame = 0;
    if (stopped) return;
    if (performance.now() - started > 4000) return stop();
    frame = window.requestAnimationFrame(step);
    if (root.hasAttribute("data-loading") || root.hasAttribute("data-route-scroll-settling"))
      return;
    const entry = document.getElementById(hash);
    if (!entry || entry.closest("[inert]") || !entry.getClientRects().length) return;
    const active = document.activeElement;
    if (active && entry.contains(active)) {
      if ((held += 1) >= 6) stop();
      return;
    }
    held = 0;
    if (!entry.matches("a[href],button,input,select,textarea,summary,[tabindex]")) {
      // Focusable for this arrival only (as the site's own route focus).
      entry.tabIndex = -1;
      entry.addEventListener("blur", () => entry.removeAttribute("tabindex"), { once: true });
    }
    entry.focus({ preventScroll: true });
  };
  frame = window.requestAnimationFrame(step);
  return stop;
}

// ---- where the ring sits on the record ----
/** The record's own orbit of parts (the dossier's nav round the figure). */
const SEAT_ORBIT = "main > .dossier-orbit";
const RING = 56;
const SEAT_GAP = 8;

/** Where the ring sits: inside `host` (scrolling with it), or, with no host,
 * pinned to the screen at left/top. */
export type WordPortalSeat = {
  host: HTMLElement | null;
  left: number;
  top: number;
  /** The ring's size where it is not the full 56 px. */
  size?: number;
};

const meets = (a: DOMRect, left: number, top: number, right: number, bottom: number) =>
  a.width > 0 && a.left < right && a.right > left && a.top < bottom && a.bottom > top;

/** True where the box meets none of the words drawn inside `scope`. */
function clearOfWords(scope: Element, left: number, top: number, right: number, bottom: number) {
  const range = document.createRange();
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.nodeValue?.trim() || node.parentElement?.closest(".wp-return")) continue;
    range.selectNodeContents(node);
    for (const rect of range.getClientRects())
      if (meets(rect, left, top, right, bottom)) return false;
  }
  return true;
}

/**
 * Where a phone reading another part of the file (the figure docked beside
 * the name, no orbit) keeps the ring: at the docked head's bottom right,
 * where that meets none of its words or pictures. Null where it would.
 */
function dockedSeat(main: HTMLElement): WordPortalSeat | null {
  const hero = main.querySelector<HTMLElement>(":scope > #dossier-profile");
  if (!hero || !hero.getClientRects().length) return null;
  // The ring is placed inside the record's main, which must hold it.
  if (getComputedStyle(main).position === "static") return null;
  const h = hero.getBoundingClientRect();
  const right = Math.min(h.right, window.innerWidth) - 20;
  const bottom = h.bottom - 12;
  const left = right - RING;
  const top = bottom - RING;
  if (top < h.top || left < SEAT_GAP) return null;
  if (!clearOfWords(hero, left - 2, top - 2, right + 2, bottom + 2)) return null;
  for (const img of hero.querySelectorAll("img"))
    if (meets(img.getBoundingClientRect(), left - 2, top - 2, right + 2, bottom + 2)) return null;
  const m = main.getBoundingClientRect();
  return { host: main, left: left - m.left, top: top - m.top };
}

/** The smallest ring (a 44 px target) where the full ring has no room. */
const RING_COMPACT = 44;

/**
 * The form archive (batch 2): the page never scrolls, its frame does, and the
 * frame is sandboxed (the page cannot see what is drawn in it), so the ring
 * stays out of the frame: in the archive's toolbar, left of the switcher where
 * that has room (wide screens), else between the switcher and the next
 * control on the bar (a phone 390 px wide: the 44 px ring). Null where the bar
 * has no room (the ring keeps to the screen's corner).
 */
function archiveSeat(): WordPortalSeat | null {
  const bar = document.querySelector<HTMLElement>("main.form-archive-page .form-archive-toolbar");
  if (!bar || !bar.getClientRects().length) return null;
  const b = bar.getBoundingClientRect();
  const switcher = bar.querySelector(".form-archive-switcher")?.getBoundingClientRect();
  if (!switcher) return null;
  const middle = b.top + b.height / 2;
  if (switcher.left - 2 * SEAT_GAP >= RING + SEAT_GAP)
    return { host: null, left: b.left + 2 * SEAT_GAP, top: middle - RING / 2 };
  // The next control on the bar's row to the switcher's right (the site menu).
  let end = Math.min(b.right, window.innerWidth);
  for (const el of document.querySelectorAll("button, a[href]")) {
    // The ring pinned here is a button too: it is not the next control.
    if (el.closest(".wp-return")) continue;
    const r = el.getBoundingClientRect();
    if (r.width && r.top < b.bottom && r.bottom > b.top && r.left >= switcher.right - 1)
      end = Math.min(end, r.left);
  }
  const room = end - switcher.right;
  const size = room >= RING + 2 * SEAT_GAP ? RING : room >= RING_COMPACT + SEAT_GAP ? RING_COMPACT : 0;
  if (!size) return null;
  return {
    host: null,
    left: switcher.right + (room - size) / 2,
    top: middle - size / 2,
    size,
  };
}

/**
 * Where the way back sits on the record: on the orbit of the file's parts,
 * beside the open one along the orbit (on the approved picture, beside
 * 人物紹介 at the orbit's foot), further along if it would meet another part or
 * a picture; inside the orbit, so it moves with the record's hero. A phone
 * reading another part of the file docks the figure and draws no orbit: the
 * ring then sits in the docked head where that is clear of its words. Null
 * where neither holds: the ring then keeps to the screen's corner.
 */
export function wordPortalSeat(): WordPortalSeat | null {
  const orbit = document.querySelector<HTMLElement>(SEAT_ORBIT);
  if (!orbit) return archiveSeat();
  if (!orbit.getClientRects().length)
    return orbit.parentElement ? dockedSeat(orbit.parentElement) : null;
  const tabs = [...orbit.querySelectorAll<HTMLElement>('[role="tab"]')].filter(
    (tab) => tab.getClientRects().length > 0,
  );
  const open = tabs.find((tab) => tab.getAttribute("aria-selected") === "true");
  if (tabs.length < 2 || !open) return null;
  // The parts are spaced evenly round the figure: their centroid is its centre.
  let cx = 0;
  let cy = 0;
  for (const tab of tabs) {
    const r = tab.getBoundingClientRect();
    cx += (r.left + r.right) / 2 / tabs.length;
    cy += (r.top + r.bottom) / 2 / tabs.length;
  }
  const o = open.getBoundingClientRect();
  const ox = (o.left + o.right) / 2;
  const oy = (o.top + o.bottom) / 2;
  const radius = Math.hypot(ox - cx, oy - cy);
  if (radius < RING) return null;
  // Along the orbit at the open part: its tangent, turning clockwise first.
  const tx = -(oy - cy) / radius;
  const ty = (ox - cx) / radius;
  const avoid = [
    ...tabs.map((tab) => tab.getBoundingClientRect()),
    ...[...(orbit.parentElement ?? orbit).querySelectorAll("img")]
      .filter((img) => !img.closest(".wp-return"))
      .map((img) => img.getBoundingClientRect()),
  ];
  const frame = orbit.getBoundingClientRect();
  const step = o.width / 2 + SEAT_GAP + RING / 2;
  for (const along of [1, -1, 1.3, -1.3, 1.6, -1.6]) {
    const x = ox + tx * step * along;
    const y = oy + ty * step * along;
    const left = x - RING / 2 - 2;
    const top = y - RING / 2 - 2;
    const right = x + RING / 2 + 2;
    const bottom = y + RING / 2 + 2;
    if (left < SEAT_GAP || right > window.innerWidth - SEAT_GAP) continue;
    if (avoid.some((box) => meets(box, left, top, right, bottom))) continue;
    return { host: orbit, left: x - RING / 2 - frame.left, top: y - RING / 2 - frame.top };
  }
  return null;
}

// ---- the ring in the screen's corner, over the record's words ----
/* The site's rule for a control that floats over a page (the zeus button,
   owner 2026-11-26): resting over body text (a paragraph, a list, a quote) it
   dims, so the words under it stay legible. The same words count here: this
   selector and the exclusions below are zeus-button.tsx's ZEUS_PROSE_SELECTOR
   and readOverProse (scripts/word-portal.test.mjs keeps them in step; that
   module is the button's own chunk, so the rule is not imported from it). */
export const WORD_PORTAL_PROSE_SELECTOR =
  ".dw-prose, [data-prose], p, li, dd, q, blockquote, figcaption";

/** The form archive's sandboxed frame (src/routes/form-archive.tsx). */
export const WORD_PORTAL_ARCHIVE_FRAME = "main.form-archive-page > iframe";

/**
 * True where the ring rests over body text: a few hit tests inside its box,
 * then the glyphs of the prose found under them; over the archive's frame,
 * always. One read, for a ring at rest.
 */
export function wordPortalOverWords(ring: HTMLElement): boolean {
  if (typeof document.elementsFromPoint !== "function") return false;
  // Its resting box: the drawn centre (its entrance only scales it) and its
  // laid-out size.
  const drawnBox = ring.getBoundingClientRect();
  const width = ring.offsetWidth;
  const height = ring.offsetHeight;
  if (width <= 0 || height <= 0) return false;
  const cx = (drawnBox.left + drawnBox.right) / 2;
  const cy = (drawnBox.top + drawnBox.bottom) / 2;
  const left = cx - width / 2;
  const top = cy - height / 2;
  const right = cx + width / 2;
  const bottom = cy + height / 2;
  const points: Array<[number, number]> = [
    [cx, cy],
    [cx - width * 0.3, cy],
    [cx + width * 0.3, cy],
    [cx, cy - height * 0.3],
    [cx, cy + height * 0.3],
  ];
  const seen = new Set<Element>();
  const range = document.createRange();
  for (const [x, y] of points) {
    if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) continue;
    for (const element of document.elementsFromPoint(x, y)) {
      if (element === ring || ring.contains(element)) continue;
      // The archive's frame: its words cannot be read from here, and it
      // fills the screen under the corner, so it counts as words.
      if (element.matches(WORD_PORTAL_ARCHIVE_FRAME)) return true;
      const prose = element.closest(WORD_PORTAL_PROSE_SELECTOR);
      if (!prose || seen.has(prose)) continue;
      seen.add(prose);
      if (prose.closest("header, nav, button, a[href], [role='tab']")) continue;
      if (typeof prose.checkVisibility === "function" && !prose.checkVisibility()) continue;
      const walker = document.createTreeWalker(prose, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.nodeValue?.trim()) continue;
        range.selectNodeContents(node);
        for (const rect of range.getClientRects())
          if (rect.height > 0 && meets(rect, left, top, right, bottom)) return true;
      }
    }
  }
  return false;
}

// ---- the ring in the corner of the form archive ----
/* Below about 386 px the archive's toolbar has no room for the ring
   (archiveSeat), so it keeps to the corner, over the frame. The frame cannot
   be read from here, but it reports where its titles, control labels and
   fixed controls are (public/archive-zeus-bridge.js, the message the zeus
   button reads: zeus-button.tsx readFrameBoxes and readFrameAvoid, whose
   checks these mirror; that module is the button's own chunk). The ring keeps
   off them, and off the page's own controls: where the corner meets one, it
   rests at the lowest clear spot above it along the same edge, never above
   the archive's toolbar. */
export const WORD_PORTAL_FRAME_AVOID = "deception-world:frame-avoid";
export const WORD_PORTAL_FRAME_AVOID_REQUEST = "deception-world:frame-avoid-request";
const FRAME_AVOID_MAX = 480;

export type WordPortalBox = { left: number; top: number; right: number; bottom: number };

/** A frame's report as boxes in its viewport (words and controls alike), or
 * null when the message is not one. Validated and capped as the button does. */
export function wordPortalFrameReport(data: unknown): WordPortalBox[] | null {
  const report = data as { type?: unknown; words?: unknown; controls?: unknown } | null;
  if (!report || typeof report !== "object" || report.type !== WORD_PORTAL_FRAME_AVOID) return null;
  const boxes: WordPortalBox[] = [];
  for (const list of [report.words, report.controls]) {
    if (!Array.isArray(list)) continue;
    for (const item of list.slice(0, FRAME_AVOID_MAX)) {
      if (!Array.isArray(item) || item.length !== 4) continue;
      const [left, top, right, bottom] = item as unknown[];
      if (![left, top, right, bottom].every((n) => typeof n === "number" && Number.isFinite(n)))
        continue;
      boxes.push({
        left: left as number,
        top: top as number,
        right: right as number,
        bottom: bottom as number,
      });
    }
  }
  return boxes;
}

/**
 * The lowest top, from `top` up to `floor`, at which a box `width` by
 * `height` at `left` meets none of `avoid` (each kept `gap` away). Null where
 * no such spot is clear. Pure: the boxes are already on the page.
 */
export function wordPortalLowestClear(
  left: number,
  top: number,
  width: number,
  height: number,
  floor: number,
  avoid: readonly WordPortalBox[],
  gap = SEAT_GAP,
): number | null {
  const right = left + width;
  const near = avoid.filter((box) => box.left - gap < right && box.right + gap > left);
  const clear = (at: number) => wordPortalClearAt(left, at, width, height, near, gap);
  // The ring rests either where it is or with its foot just above a box.
  const spots = [top, ...near.map((box) => box.top - gap - height)]
    .filter((at) => at <= top && at >= floor)
    .sort((a, b) => b - a);
  return spots.find(clear) ?? null;
}

/** True where a box `width` by `height` at `left`, `at` keeps `gap` off every box. Pure. */
export function wordPortalClearAt(
  left: number,
  at: number,
  width: number,
  height: number,
  avoid: readonly WordPortalBox[],
  gap: number,
): boolean {
  return !avoid.some(
    (box) =>
      box.left - gap < left + width &&
      box.right + gap > left &&
      box.top - gap < at + height &&
      box.bottom + gap > at,
  );
}

/** A spot the ring holds while no box comes this close (review 2026-12-04:
 * it re-placed, and replayed its entrance, on every report). */
const HOLD_GAP = 2;

/** The page's own controls a ring could hide (pressable where they are drawn). */
const PAGE_CONTROLS =
  "button, a[href], input, select, textarea, summary, [role='button'], [role='tab']";

/**
 * How far the corner ring rises on the form archive. It keeps its `current`
 * rise while no reported box or page control comes within 2 px of it; else
 * it takes the lowest clear spot from the corner up (8 px clear), or the
 * corner where no spot is. `reported` are the frame's boxes in its own
 * viewport. One read, at rest.
 */
export function wordPortalArchiveLift(
  ring: HTMLElement,
  frame: HTMLIFrameElement,
  reported: readonly WordPortalBox[],
  current = 0,
): number {
  const bar = document.querySelector(".form-archive-page .form-archive-toolbar");
  if (!bar) return 0;
  // The corner, as laid out: no lift, no entrance scale.
  const style = getComputedStyle(ring);
  const left = Number.parseFloat(style.left);
  const top = Number.parseFloat(style.top);
  const width = ring.offsetWidth;
  const height = ring.offsetHeight;
  if (![left, top].every(Number.isFinite) || width <= 0 || height <= 0) return 0;
  const floor = bar.getBoundingClientRect().bottom + SEAT_GAP;
  // The frame's boxes on the page, through its box and cut to it.
  const f = frame.getBoundingClientRect();
  const fx = f.left + frame.clientLeft;
  const fy = f.top + frame.clientTop;
  const avoid: WordPortalBox[] = [];
  for (const box of reported) {
    const placed = {
      left: Math.max(fx, box.left + fx),
      top: Math.max(fy, box.top + fy),
      right: Math.min(fx + frame.clientWidth, box.right + fx),
      bottom: Math.min(fy + frame.clientHeight, box.bottom + fy),
    };
    if (placed.right > placed.left && placed.bottom > placed.top) avoid.push(placed);
  }
  // The page's controls along the ring's edge, where they can be pressed.
  for (const control of document.querySelectorAll<HTMLElement>(PAGE_CONTROLS)) {
    if (control === ring || ring.contains(control) || control.closest(".wp-layer")) continue;
    const r = control.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    if (r.left >= left + width + SEAT_GAP || r.right <= left - SEAT_GAP) continue;
    if (r.bottom <= floor - SEAT_GAP || r.top >= top + height + SEAT_GAP) continue;
    const x = Math.min(window.innerWidth - 1, Math.max(0, (r.left + r.right) / 2));
    const y = Math.min(window.innerHeight - 1, Math.max(0, (r.top + r.bottom) / 2));
    const hit = document
      .elementsFromPoint(x, y)
      .find((element) => element !== ring && !ring.contains(element));
    if (hit && (hit === control || control.contains(hit))) avoid.push(r);
  }
  const held = top - current;
  if (held >= floor && wordPortalClearAt(left, held, width, height, avoid, HOLD_GAP))
    return current;
  const spot = wordPortalLowestClear(left, top, width, height, floor, avoid);
  return spot === null ? 0 : top - spot;
}
