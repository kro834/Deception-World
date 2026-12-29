// 言葉の覗き穴 (word portal): the presses, holds and the ring window. Plain DOM,
// no React. While no window is open nothing runs: no document listener, no
// timer, no frame loop; the only listeners hang on the marked names themselves.
// Phone: press and hold a name still (HOLD_MS, SLOP_PX); it lifts on a thread
// and a ring window opens above it (below it near the top); dragging outward
// widens it; released at the commit size it goes, earlier it drops back.
// A tap goes. Desktop: a resting pointer (DWELL_MS) opens the window beside the
// line; the wheel widens it; a click goes; leaving or Escape closes it.
// Keyboard: Enter opens, Enter goes, Escape (or Tab away) closes; focus stays
// on the name. Springs are the ring system's own; reduced motion and economy
// have no spring (every state is reached at once). Only transform and opacity
// are written per frame, on seven elements, with no layout read.
import { RING_SPRINGS, ringSpringStep } from "./ring-motion.js";
import {
  choosePlace,
  clipSize,
  commitSize,
  deskStart,
  DESK_MIN_W,
  DWELL_MS,
  FOCUS_DESK,
  FOCUS_TOUCH,
  frameAt,
  groundRadius,
  HOLD_MS,
  HOLE,
  innerScale,
  isReady,
  KEY_L,
  L0,
  LEAVE_MS,
  newFrame,
  plateCount,
  plateFit,
  plateFits,
  plateRoom,
  PLATE_GROW,
  pull,
  RIM_BOX,
  SLOP_PX,
  STILL_MS,
  targetSize,
  TEXT_INSET,
  touchRange,
  VINSET,
  WHEEL_GAIN,
  type Mode,
  type Place,
  type PlateFit,
  type TermBox,
} from "./word-portal-geometry.ts";

export type WordPortalControllerOptions = {
  layer: HTMLElement;
  /** The reader shows intent on a name: fetch its record's head and route. */
  onIntent: (term: HTMLAnchorElement) => void;
  /** Render this name's head into the window now (synchronously). */
  onShow: (term: HTMLAnchorElement | null) => void;
  /** Go to the name's record; resolves once the navigation has been handed off. */
  onGo: (term: HTMLAnchorElement, keyboard: boolean) => Promise<void>;
  /** Calls back with each resolved pathname; returns the unsubscribe. */
  subscribeResolved: (listener: (pathname: string) => void) => () => void;
  /** The name's destination pathname (from its term, never from its href). */
  pathOf: (term: HTMLAnchorElement) => string | null;
};

/**
 * The discussion UI (comments, likes, image marks): never a place for a mark.
 * No host renders one there (PLAN-B2 §5.4); this keeps "no window" true even
 * if one ever did.
 */
export const WORD_PORTAL_NEVER =
  "[data-discussion-page], .site-discussion, .discussion-dialog, .discussion-mark-layer";

export type WordPortalController = {
  /** The shown head changed (it arrived): measure it again. */
  headChanged(): void;
  attach(term: HTMLAnchorElement): void;
  detach(term: HTMLAnchorElement): void;
  destroy(): void;
};

type Spring = { x: number; v: number };
/** A block of the record's text: how far its farthest corner lies from the
 * window's centre (squared, head px), and the scale its type needs to be
 * 12 px or more on screen. */
type Block = { el: Element; far2: number; minScale: number; held: boolean };
/** A plate head's block (a place's or a term's record): the plate and its
 * sentences, moved as one. `lines` holds each sentence's line boxes about the
 * focus as plateFit takes them; `shown` is the count, `now` the shift drawn
 * (eased from `from` to `to` since `at`). */
type Plate = {
  fit: PlateFit;
  lines: Float64Array[];
  els: HTMLElement[];
  moved: HTMLElement[];
  minScale: number;
  shown: number;
  from: number;
  to: number;
  at: number;
  now: number;
  written: number;
  visible: number;
  instant: boolean;
};

/** No text on screen under this size: it waits until the window is wide enough. */
const MIN_TEXT_PX = 12;
/** A same-page go: the window's fade (styles-word-portal.css .wp-layer.is-leaving). */
const FADE_MS = 240;
/** A plate's block eases to its new place in this long (transform only). */
const SHIFT_MS = 180;
/** The window's opening spring dips this far under its size after the
 * overshoot (bounce: 21 % over, then about 4 % under): text that waits for the
 * window holds back to here until the spring has settled, so it never shows
 * and hides again while the window bounces. */
const BOUNCE_DIP = 0.94;

const BOUNCE = RING_SPRINGS.bounce;
const SNAP = RING_SPRINGS.snap;
const STAGGER_MS = 40;
const SETTLE_X = 1e-3;
const SETTLE_V = 1e-2;

export function createWordPortalController(
  opts: WordPortalControllerOptions,
): WordPortalController {
  const { layer } = opts;
  const root = document.documentElement;
  const q = <T extends HTMLElement>(selector: string) => layer.querySelector(selector) as T;
  const dim = q(".wp-dim");
  const slot = q(".wp-slot");
  const thread = q(".wp-thread");
  const clip = q(".wp-clip");
  const inner = q(".wp-inner");
  const rim = q(".wp-rim");
  const chipEl = q(".wp-chip");
  const live = [dim, slot, thread, clip, inner, rim, chipEl];

  // ---- state (one object each, reused) ----
  const frame = newFrame();
  const chipS: Spring = { x: 0, v: 0 };
  const winS: Spring = { x: 0, v: 0 };
  let target = 0; // 1 open, 0 closed
  let phase: "closed" | "open" | "closing" | "committing" = "closed";
  let mode: Mode = "touch";
  let place: Place = "up";
  let term: HTMLAnchorElement | null = null;
  const box: TermBox = { left: 0, top: 0, width: 0, height: 0 };
  /** The text block the window opens beside on a desktop (the paragraph). */
  let block: TermBox = box;
  let W = 0;
  let H = 0;
  let D = 0;
  let chipW = 0;
  let chipH = 0;
  let L = L0;
  let size = 0; // desktop
  let still = false; // reduced motion or economy: no spring
  let openedAt = 0;
  let raf = 0;
  let last = 0;
  let headW = 360;
  let focusX = 180;
  let focusY = 200;
  let fx = 0;
  let fy = 0;
  let blocks: Block[] = [];
  let plate: Plate | null = null;
  /** A plate's block is still easing to its place: the frame loop runs on. */
  let easing = false;
  let commitAt = 0;
  /** The fixed top bar's bottom (read at open): the window stays under it where it can. */
  let top = VINSET;
  let range = touchRange(1, 1);
  let unsubscribeResolved: (() => void) | null = null;
  let resolveTimer = 0;
  let fadeTimer = 0;

  // ---- presses ----
  let press: {
    term: HTMLAnchorElement;
    id: number;
    x: number;
    y: number;
    at: number;
    held: boolean;
    moved: boolean;
  } | null = null;
  let holdTimer = 0;
  let stillTimer = 0;
  let dwellTimer = 0;
  let dwellTerm: HTMLAnchorElement | null = null;
  let leaveTimer = 0;
  let suppressClickUntil = 0;
  let enterAt = 0;
  const terms = new Set<HTMLAnchorElement>();

  const now = () => performance.now();
  const calm = () =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
    root.dataset.worldEffects === "economy";

  /** The marked name under a point whose line is nearest it (hit bands overlap between lines). */
  function nearestTerm(x: number, y: number, fallback: HTMLAnchorElement) {
    let best = fallback;
    let bestDistance = Infinity;
    for (const el of document.elementsFromPoint(x, y)) {
      if (!(el instanceof HTMLAnchorElement) || !el.classList.contains("wp-term")) continue;
      const r = el.getBoundingClientRect();
      const distance = Math.abs(y - (r.top + r.bottom) / 2);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = el;
      }
    }
    return best;
  }

  // ---- frame loop ----
  function schedule() {
    if (!raf) raf = requestAnimationFrame(tick);
  }

  function tick(time: number) {
    raf = 0;
    const dt = last ? Math.min((time - last) / 1000, 1 / 30) : 1 / 60;
    last = time;
    let moving = false;
    if (still) {
      chipS.x = winS.x = target;
      chipS.v = winS.v = 0;
    } else {
      const spring = target ? BOUNCE : SNAP;
      ringSpringStep(chipS, target, spring, dt);
      if (!target || time - openedAt >= STAGGER_MS) ringSpringStep(winS, target, spring, dt);
      moving =
        Math.abs(chipS.x - target) > SETTLE_X ||
        Math.abs(chipS.v) > SETTLE_V ||
        Math.abs(winS.x - target) > SETTLE_X ||
        Math.abs(winS.v) > SETTLE_V ||
        (target === 1 && time - openedAt < STAGGER_MS);
      if (!moving) {
        chipS.x = winS.x = target;
        chipS.v = winS.v = 0;
      }
    }
    render(time);
    if (moving || easing) schedule();
    else {
      last = 0;
      if (!target && phase === "closing") finishClose();
    }
  }

  function currentTarget() {
    return targetSize(mode, place, L, size, box, W, H, top, range);
  }

  function render(time = now()) {
    if (!term) return;
    const t = currentTarget();
    frameAt(
      frame,
      place,
      t,
      L,
      mode === "desk" ? 1 : Math.min(1, chipS.x * 1.3),
      winS.x,
      box,
      chipW,
      chipH,
      W,
      H,
      block,
      top,
    );
    const d = Math.max(frame.d, 0.5);
    const k = d / D;
    const b = Math.max(0, Math.min(1, chipS.x));
    const shown = Math.max(0, Math.min(1, winS.x * 4));
    clip.style.transform = `translate3d(${frame.cx - D / 2}px,${frame.cy - D / 2}px,0) scale(${k})`;
    clip.style.opacity = String(shown);
    const s = innerScale(mode, t);
    const scale = s / k;
    inner.style.transform = `translate3d(${D / 2 - focusX * scale}px,${D / 2 - focusY * scale}px,0) scale(${scale})`;
    const rimScale = d / HOLE / RIM_BOX;
    rim.style.transform = `translate3d(${frame.cx - RIM_BOX / 2}px,${frame.cy - RIM_BOX / 2}px,0) scale(${rimScale})`;
    const big =
      mode === "desk"
        ? Math.max(0, Math.min(1, (d - 560) / Math.max(1, commitSize(W, H, "desk") - 560)))
        : 0;
    rim.style.opacity = String(shown * (1 - big));
    chipEl.style.transform = `translate3d(${frame.chipX - chipW / 2}px,${frame.chipY - chipH / 2}px,0) scale(${1 + 0.05 * b})`;
    chipEl.style.opacity = String(Math.min(1, b * 2));
    const dx = frame.x1 - frame.x0;
    const dy = frame.y1 - frame.y0;
    const length = Math.hypot(dx, dy);
    thread.style.transform = `translate3d(${frame.x0}px,${frame.y0}px,0) rotate(${Math.atan2(dy, dx) - Math.PI / 2}rad) scaleY(${length / 100})`;
    thread.style.opacity = String(length > 2 ? b : 0);
    slot.style.opacity = String(b);
    dim.style.opacity = String(Math.max(0, Math.min(1, Math.max(b, winS.x))));
    if (plate) stepPlate(plate, t, d, s, time);
    else holdBack(d / 2 / s - 6 / s, s);
    layer.dataset.wpReady = isReady(t, mode, W, H) ? "true" : "false";
  }

  /**
   * A plate's block at this frame: the count from the window's settled size
   * (it grows only past a margin, so a resting finger never moves it), the
   * block eased to the count's place, and each counted sentence shown once the
   * drawn hole holds it whole where the block is now. Numbers only: the sizes
   * were read when the head arrived.
   */
  function stepPlate(p: Plate, t: number, d: number, s: number, time: number) {
    if (p.instant) {
      // A head that just arrived shows what fits at once, already in place.
      p.instant = false;
      p.shown = plateFits(p.fit, mode, t, p.minScale);
      p.from = p.to = p.now = p.fit.shift[p.shown];
      p.at = time;
    } else {
      const count = plateCount(
        p.fit,
        mode,
        p.shown,
        t,
        commitAt,
        p.minScale,
        mode === "key" ? 0 : PLATE_GROW,
      );
      if (count !== p.shown) {
        p.shown = count;
        p.from = p.now;
        p.to = p.fit.shift[count];
        p.at = time;
      }
    }
    const u = still ? 1 : Math.min(1, Math.max(0, (time - p.at) / SHIFT_MS));
    p.now = u >= 1 ? p.to : p.from + (p.to - p.from) * (1 - (1 - u) ** 3);
    easing = u < 1;
    if (p.now !== p.written) {
      p.written = p.now;
      const value = `translate3d(0,${p.now}px,0)`;
      for (const el of p.moved) el.style.transform = value;
    }
    const settled = winS.x === 1 && winS.v === 0;
    const hole = settled ? d : Math.min(d, BOUNCE_DIP * t);
    const r = (hole / 2 - TEXT_INSET) / s;
    let visible = 0;
    if (s >= p.minScale - 1e-9)
      for (; visible < p.shown; visible += 1) {
        const lines = p.lines[visible];
        let far2 = 0;
        for (let i = 0; i < lines.length; i += 3)
          far2 = Math.max(
            far2,
            lines[i] + Math.max((lines[i + 1] + p.now) ** 2, (lines[i + 2] + p.now) ** 2),
          );
        if (far2 > r * r) break;
      }
    if (visible !== p.visible) {
      p.visible = visible;
      for (let i = 0; i < p.els.length; i += 1) p.els[i].classList.toggle("is-held", i >= visible);
    }
  }

  /** Text of the record shows only where the whole block lies inside the hole,
   * at a readable size. */
  function holdBack(radius: number, scale: number) {
    const r2 = radius * radius;
    for (const block of blocks) {
      const held = block.far2 > r2 || scale < block.minScale;
      if (held !== block.held) {
        block.held = held;
        block.el.classList.toggle("is-held", held);
      }
    }
  }

  function measureHead() {
    const head = inner.firstElementChild as HTMLElement | null;
    blocks = [];
    plate = null;
    easing = false;
    if (!head) return;
    headW = head.offsetWidth || headW;
    const card = head.querySelector<HTMLElement>(".wp-head-card");
    // The window centres on the card's upper part: its frame's top and the
    // record's ground above it (a desktop's opening also holds the numeral).
    // A plate (a record without a picture) centres on its own focus mark.
    const mark = head.querySelector<HTMLElement>("[data-wp-focus]");
    focusX = card ? card.offsetLeft + card.offsetWidth / 2 : headW / 2;
    focusY = mark
      ? mark.offsetTop
      : card
        ? card.offsetTop + card.offsetHeight * (mode === "desk" ? FOCUS_DESK : FOCUS_TOUCH)
        : head.offsetHeight * 0.3;
    // The record's ground covers exactly what the clip can show about the
    // focus at its largest (not a page-sized layer).
    const ground = head.querySelector<HTMLElement>(".wp-head-ground");
    if (ground) {
      const r = groundRadius(mode, D);
      ground.style.left = `${focusX - r}px`;
      ground.style.top = `${focusY - r}px`;
      ground.style.width = ground.style.height = `${2 * r}px`;
      ground.style.setProperty("--wp-ox", `${r - focusX}px`);
      ground.style.setProperty("--wp-oy", `${r - focusY}px`);
    }
    // Each block's words in the head's own (layout) px: the boxes of its
    // lines, not of the block (a sentence set in the round is narrower than
    // its column), read once at open through the head's current scale.
    const at = head.getBoundingClientRect();
    const unit = at.width / (head.offsetWidth || 1) || 1;
    const words = document.createRange();
    // A plate head: its sentences' line boxes about the focus, read against
    // the text's own box so the block's shift (a transform) does not count.
    const text = head.querySelector<HTMLElement>(".wp-head-text");
    if (card && text && head.classList.contains("is-plate")) {
      const els = [...text.querySelectorAll<HTMLElement>("[data-wp-block]")];
      const read = () => {
        const box = text.getBoundingClientRect();
        return els.map((el) => {
          words.selectNodeContents(el);
          const rects = words.getClientRects();
          const out = new Float64Array(rects.length * 3);
          let i = 0;
          for (const r of rects) {
            const x0 = (r.left - box.left) / unit + text.offsetLeft - focusX;
            const x1 = (r.right - box.left) / unit + text.offsetLeft - focusX;
            out[i++] = Math.max(x0 * x0, x1 * x1);
            out[i++] = (r.top - box.top) / unit + text.offsetTop - focusY;
            out[i++] = (r.bottom - box.top) / unit + text.offsetTop - focusY;
          }
          return out;
        });
      };
      const plateCard = {
        top: card.offsetTop - focusY,
        bottom: card.offsetTop + card.offsetHeight - focusY,
        half: card.offsetWidth / 2,
        radius: parseFloat(getComputedStyle(card).borderTopLeftRadius) || 0,
      };
      const size = parseFloat(getComputedStyle(text).fontSize);
      const minScale = size > 0 ? MIN_TEXT_PX / size : 0;
      text.removeAttribute("data-wp-round");
      // The size this window settles at (a finger's: the commit size): there
      // a plate that would touch the rim gets its air (plateFit).
      const at = mode === "touch" ? commitAt : currentTarget();
      const room = plateRoom(mode, at);
      let lines = read();
      let fit = plateFit(plateCard, lines, room, minScale);
      // On a phone the text is set in the round about the old focus; with the
      // block centred, a first line set nearly full width can pass the hole
      // on a narrow phone (《主座》 at 320). Where the window's size holds fewer
      // sentences than the head has, the round is tried a little narrower,
      // once, and kept only if it holds more.
      if (mode !== "desk") {
        const most = plateFits(fit, mode, at, minScale);
        if (most < els.length) {
          text.dataset.wpRound = "narrow";
          const narrow = read();
          const narrowFit = plateFit(plateCard, narrow, room, minScale);
          if (plateFits(narrowFit, mode, at, minScale) > most) {
            lines = narrow;
            fit = narrowFit;
          } else text.removeAttribute("data-wp-round");
        }
      }
      plate = {
        fit,
        lines,
        els,
        moved: [card, text],
        minScale,
        shown: 0,
        from: 0,
        to: 0,
        at: 0,
        now: 0,
        written: NaN,
        visible: -1,
        instant: true,
      };
      return;
    }
    for (const el of head.querySelectorAll<HTMLElement>("[data-wp-block]")) {
      el.classList.remove("is-held");
      let far2 = 0;
      words.selectNodeContents(el);
      for (const r of words.getClientRects()) {
        const x0 = (r.left - at.left) / unit - focusX;
        const x1 = (r.right - at.left) / unit - focusX;
        const y0 = (r.top - at.top) / unit - focusY;
        const y1 = (r.bottom - at.top) / unit - focusY;
        far2 = Math.max(far2, Math.max(x0 * x0, x1 * x1) + Math.max(y0 * y0, y1 * y1));
      }
      const size = parseFloat(getComputedStyle(el).fontSize);
      blocks.push({ el, far2, minScale: size > 0 ? MIN_TEXT_PX / size : 0, held: false });
    }
  }

  /** The bottom of a fixed bar across the top of the screen (the site header), plus a gap. */
  function topBar(width: number, height: number) {
    for (const el of document.elementsFromPoint(width / 2, 1)) {
      const bar = el.closest("header");
      if (!bar) continue;
      const r = bar.getBoundingClientRect();
      if (r.top <= 1 && r.bottom > 0 && r.bottom < height / 4) return Math.max(VINSET, r.bottom + 4);
    }
    return VINSET;
  }

  // ---- open / close ----
  function open(next: HTMLAnchorElement, nextMode: Mode, origin?: { x: number; y: number }) {
    if (phase === "committing") return;
    if (term && term !== next) finishClose();
    cancelDwell();
    cancelLeave();
    term = next;
    mode = nextMode;
    still = calm();
    W = window.innerWidth;
    H = window.innerHeight;
    // The words' own box (the name's box is padded out to the press target).
    const rect = (next.querySelector("dw-u") ?? next).getBoundingClientRect();
    box.left = rect.left;
    box.top = rect.top;
    box.width = rect.width;
    box.height = rect.height;
    const paragraph = mode === "desk" ? next.closest("p")?.getBoundingClientRect() : undefined;
    block = paragraph
      ? {
          left: paragraph.left,
          top: paragraph.top,
          width: paragraph.width,
          height: paragraph.height,
        }
      : box;
    top = topBar(W, H);
    range = touchRange(W, H);
    place = choosePlace(box, W, H, mode, block, top);
    L = mode === "key" ? KEY_L : L0;
    size = deskStart(W, H);
    fx = origin?.x ?? rect.left + rect.width / 2;
    fy = origin?.y ?? rect.top + rect.height / 2;
    D = clipSize(mode === "desk" ? "desk" : "touch", W, H);
    commitAt = commitSize(W, H, mode === "desk" ? "desk" : "touch");
    headW = mode === "desk" ? 420 : 360;

    next.setAttribute("data-wp-lifted", "");
    opts.onShow(next);
    layer.dataset.wpMode = mode === "desk" ? "desk" : "phone";
    layer.dataset.wpPhase = "open";
    layer.dataset.wpPlace = place;
    layer.style.setProperty("--wp-x", `${fx}px`);
    layer.style.setProperty("--wp-y", `${fy}px`);
    layer.style.setProperty("--wp-head-w", `${headW}px`);
    // The rim's opening faces the name, where the thread comes in (the glass
    // frame's opening is at its top unturned).
    layer.style.setProperty(
      "--wp-rim-turn",
      `${place === "up" ? 180 : place === "down" ? 0 : place === "right" ? 270 : 90}deg`,
    );
    clip.style.width = clip.style.height = `${D}px`;
    slot.style.width = `${rect.width}px`;
    slot.style.height = `${rect.height}px`;
    slot.style.transform = `translate3d(${rect.left}px,${rect.top}px,0)`;
    const style = getComputedStyle(next);
    chipEl.style.fontSize = style.fontSize;
    chipEl.textContent = next.textContent;
    chipW = chipEl.offsetWidth;
    chipH = chipEl.offsetHeight;
    measureHead();
    for (const el of live) el.classList.add("is-live");

    phase = "open";
    target = 1;
    openedAt = now();
    if (still) {
      chipS.x = winS.x = 1;
      chipS.v = winS.v = 0;
    }
    render();
    if (!still) schedule();
    addOpenListeners();
  }

  function close() {
    if (phase !== "open") return;
    phase = "closing";
    target = 0;
    removeOpenListeners();
    if (still) finishClose();
    else schedule();
  }

  function finishClose() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
    window.clearTimeout(fadeTimer);
    fadeTimer = 0;
    layer.classList.remove("is-leaving", "is-going");
    removeOpenListeners();
    cancelLeave();
    if (unsubscribeResolved) unsubscribeResolved();
    unsubscribeResolved = null;
    window.clearTimeout(resolveTimer);
    phase = "closed";
    target = 0;
    chipS.x = winS.x = chipS.v = winS.v = 0;
    layer.dataset.wpPhase = "closed";
    for (const el of live) el.classList.remove("is-live");
    if (term) {
      term.removeAttribute("data-wp-lifted");
      term.removeAttribute("data-wp-held");
    }
    term = null;
    blocks = [];
    plate = null;
    easing = false;
    opts.onShow(null);
  }

  async function commit(next: HTMLAnchorElement, keyboard: boolean) {
    if (phase === "committing") return;
    const opened = phase === "open" && term === next;
    if (!opened && phase !== "closed") finishClose();
    phase = "committing";
    if (opened) {
      removeOpenListeners();
      layer.dataset.wpPhase = "committing";
    }
    let settled = false;
    const to = opts.pathOf(next);
    // A jump within this page has no route cover: the window gives way to the
    // entry it showed by fading out over it (opacity only). Its record's
    // plate and words leave at once, so they never lie over the words of the
    // entry the page moves to; the rim and the ground fade as they did.
    const samePage = to === window.location.pathname;
    if (opened && samePage && !still) layer.classList.add("is-going");
    const done = () => {
      if (settled) return;
      settled = true;
      unsubscribeResolved?.();
      unsubscribeResolved = null;
      window.clearTimeout(resolveTimer);
      // The window closes under the route's cover (or when the route never came).
      if (!opened) phase = "closed";
      else if (samePage && !still) {
        layer.classList.add("is-leaving");
        fadeTimer = window.setTimeout(finishClose, FADE_MS);
      } else finishClose();
    };
    unsubscribeResolved = opts.subscribeResolved((pathname) => {
      if (pathname === to) done();
    });
    resolveTimer = window.setTimeout(done, 2500);
    try {
      await opts.onGo(next, keyboard);
    } catch {
      done();
    }
  }

  // ---- open-time listeners (added on open, removed on close) ----
  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape" && phase === "open") {
      event.preventDefault();
      close();
    }
  };
  const onScroll = () => {
    if (phase === "open") close();
  };
  const onWheel = (event: WheelEvent) => {
    // Chromium sends trackpad pinches as Ctrl-wheel events for native page zoom.
    if (phase !== "open" || mode !== "desk" || event.ctrlKey) return;
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? H : 1;
    size = Math.max(
      deskStart(W, H),
      Math.min(commitSize(W, H, "desk"), size - event.deltaY * unit * WHEEL_GAIN),
    );
    schedule();
    if (isReady(currentTarget(), "desk", W, H) && term) void commit(term, false);
  };
  // A press on the window keeps focus on the name (a window opened from the
  // keyboard closes when the name loses focus), so the click that follows goes.
  const onClipDown = (event: MouseEvent) => event.preventDefault();
  const onClipClick = (event: MouseEvent) => {
    if (phase !== "open" || !term) return;
    event.preventDefault();
    void commit(term, false);
  };
  const onClipEnter = () => cancelLeave();
  const onClipLeave = (event: PointerEvent) => {
    if (event.pointerType === "mouse" && phase === "open") armLeave();
  };
  const onHidden = () => {
    if (document.visibilityState === "hidden" && phase === "open") finishClose();
  };
  // A name in a folded part (a roster profile) whose part closes under the
  // window: the window closes with it, and the press it came from is spent.
  const onToggle = (event: Event) => {
    const part = event.target;
    if (phase !== "open" || !term || !(part instanceof HTMLDetailsElement)) return;
    if (part.open || !part.contains(term)) return;
    press = null;
    cancelPress();
    finishClose();
  };
  let listening = false;
  function addOpenListeners() {
    if (listening) return;
    listening = true;
    document.addEventListener("keydown", onKey);
    document.addEventListener("visibilitychange", onHidden);
    document.addEventListener("toggle", onToggle, true);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    clip.addEventListener("wheel", onWheel, { passive: false });
    clip.addEventListener("mousedown", onClipDown);
    clip.addEventListener("click", onClipClick);
    clip.addEventListener("pointerenter", onClipEnter);
    clip.addEventListener("pointerleave", onClipLeave);
  }
  function removeOpenListeners() {
    if (!listening) return;
    listening = false;
    document.removeEventListener("keydown", onKey);
    document.removeEventListener("visibilitychange", onHidden);
    document.removeEventListener("toggle", onToggle, true);
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("resize", onScroll);
    clip.removeEventListener("wheel", onWheel);
    clip.removeEventListener("mousedown", onClipDown);
    clip.removeEventListener("click", onClipClick);
    clip.removeEventListener("pointerenter", onClipEnter);
    clip.removeEventListener("pointerleave", onClipLeave);
  }

  // ---- desktop dwell and leave ----
  // The mouse's last place in the view. When the page scrolls under a resting
  // pointer an engine may send a move of its own (WebKit, about 85 ms after
  // the scroll ends): that move arrives at the very place of the one before
  // it. The reader's own movement never does. This code arrives after the
  // page, so the first move it sees only tells the place: the pointer may
  // have come to rest there before.
  let mouseX = Number.NaN;
  let mouseY = Number.NaN;
  let mouseMoved = false;
  const onMouseTrack = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    mouseMoved = !Number.isNaN(mouseX) && (event.clientX !== mouseX || event.clientY !== mouseY);
    mouseX = event.clientX;
    mouseY = event.clientY;
  };
  window.addEventListener("pointermove", onMouseTrack, { passive: true, capture: true });
  const onDwellScroll = () => cancelDwell();
  function cancelDwell() {
    if (dwellTimer) window.clearTimeout(dwellTimer);
    if (dwellTerm) window.removeEventListener("scroll", onDwellScroll);
    dwellTimer = 0;
    dwellTerm = null;
  }
  function armLeave() {
    cancelLeave();
    leaveTimer = window.setTimeout(close, LEAVE_MS);
  }
  function cancelLeave() {
    if (leaveTimer) window.clearTimeout(leaveTimer);
    leaveTimer = 0;
  }

  // ---- per-name listeners ----
  function cancelPress() {
    window.clearTimeout(holdTimer);
    window.clearTimeout(stillTimer);
    holdTimer = stillTimer = 0;
  }

  function onPointerDown(this: HTMLAnchorElement, event: PointerEvent) {
    if (event.pointerType === "mouse" || !event.isPrimary || phase === "committing") return;
    cancelPress();
    const chosen = nearestTerm(event.clientX, event.clientY, this);
    press = {
      term: chosen,
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      at: now(),
      held: false,
      moved: false,
    };
    stillTimer = window.setTimeout(() => {
      if (press && !press.moved) opts.onIntent(press.term);
    }, STILL_MS);
    holdTimer = window.setTimeout(() => {
      if (!press || press.moved) return;
      press.held = true;
      const held = press.term;
      held.setAttribute("data-wp-held", "");
      // Touch already captures to the pressed element; a pen may not.
      try {
        this.setPointerCapture(press.id);
      } catch {
        /* the pointer is gone; pointercancel follows */
      }
      opts.onIntent(held);
      open(held, "touch", { x: press.x, y: press.y });
    }, HOLD_MS);
  }

  function onPointerMove(event: PointerEvent) {
    if (!press || event.pointerId !== press.id) return;
    if (!press.held) {
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > SLOP_PX) {
        press.moved = true;
        cancelPress();
      }
      return;
    }
    if (phase !== "open") return;
    L = pull(place, press.x, press.y, event.clientX, event.clientY);
    schedule();
  }

  function onPointerUp(event: PointerEvent) {
    if (!press || event.pointerId !== press.id) return;
    const current = press;
    cancelPress();
    if (current.held) {
      press = null;
      suppressClickUntil = now() + 600;
      current.term.removeAttribute("data-wp-held");
      if (phase !== "open" || term !== current.term) return;
      if (isReady(currentTarget(), "touch", W, H)) void commit(current.term, false);
      else close();
      return;
    }
    // A tap: the click that follows goes; fetch the head for it now.
    if (!current.moved) opts.onIntent(current.term);
  }

  function onPointerCancel(event: PointerEvent) {
    if (!press || event.pointerId !== press.id) return;
    const current = press;
    press = null;
    cancelPress();
    current.term.removeAttribute("data-wp-held");
    if (current.held && phase === "open" && term === current.term) close();
  }

  function onTouchMove(this: HTMLAnchorElement, event: TouchEvent) {
    // While a name is held, the page must not scroll under the finger.
    if (press?.held) event.preventDefault();
  }

  function onDwell() {
    const armed = dwellTerm;
    window.removeEventListener("scroll", onDwellScroll);
    dwellTimer = 0;
    dwellTerm = null;
    if (armed && phase === "closed" && armed.isConnected) open(armed, "desk");
  }

  function onPointerMoveMouse(event: PointerEvent) {
    if (event.pointerType !== "mouse") return;
    if (phase !== "closed" || dwellTimer) return;
    // Armed only by a real movement over the name: content scrolled under a
    // resting pointer fires pointerenter, and in WebKit a move at the place
    // the pointer already rests (onMouseTrack). Any scroll disarms it.
    if (!mouseMoved) return;
    const armed = event.currentTarget as HTMLAnchorElement;
    dwellTerm = armed;
    window.addEventListener("scroll", onDwellScroll, { passive: true, once: true });
    opts.onIntent(armed);
    dwellTimer = window.setTimeout(onDwell, DWELL_MS);
  }

  function onPointerEnter(this: HTMLAnchorElement, event: PointerEvent) {
    if (event.pointerType === "mouse" && phase === "open" && term === this) cancelLeave();
  }

  function onPointerLeave(this: HTMLAnchorElement, event: PointerEvent) {
    if (event.pointerType !== "mouse") return;
    if (dwellTerm === this) cancelDwell();
    if (phase === "open" && term === this && mode === "desk") armLeave();
  }

  function onKeyDown(this: HTMLAnchorElement, event: KeyboardEvent) {
    if (event.key !== "Enter" || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    // Enter never also clicks: the window opens first, the second Enter goes.
    event.preventDefault();
    enterAt = now();
    if (phase === "open" && term === this) void commit(this, true);
    else if (phase !== "committing") {
      opts.onIntent(this);
      open(this, window.innerWidth >= DESK_MIN_W ? "desk" : "key");
    }
  }

  function onClick(this: HTMLAnchorElement, event: MouseEvent) {
    // Other buttons and modified clicks keep the browser's own behaviour.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    if (now() < suppressClickUntil || phase === "committing" || now() - enterAt < 50) return;
    const chosen = press && now() - press.at < 1500 ? press.term : this;
    press = null;
    // A tap, a click, or an assistive technology's activation: go.
    void commit(chosen, event.detail === 0);
  }

  function onFocus(this: HTMLAnchorElement) {
    opts.onIntent(this);
  }

  function onBlur(this: HTMLAnchorElement) {
    if (phase === "open" && term === this && mode !== "touch") close();
  }

  function onContextMenu(event: Event) {
    event.preventDefault();
  }

  function attach(el: HTMLAnchorElement) {
    if (terms.has(el) || el.closest(WORD_PORTAL_NEVER)) return;
    terms.add(el);
    el.addEventListener("pointerdown", onPointerDown, { passive: true });
    el.addEventListener("pointermove", onPointerMove, { passive: true });
    el.addEventListener("pointermove", onPointerMoveMouse, { passive: true });
    el.addEventListener("pointerup", onPointerUp, { passive: true });
    el.addEventListener("pointercancel", onPointerCancel, { passive: true });
    el.addEventListener("pointerenter", onPointerEnter, { passive: true });
    el.addEventListener("pointerleave", onPointerLeave, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("keydown", onKeyDown);
    el.addEventListener("click", onClick);
    el.addEventListener("focus", onFocus);
    el.addEventListener("blur", onBlur);
    el.addEventListener("contextmenu", onContextMenu);
  }

  function detach(el: HTMLAnchorElement) {
    if (!terms.delete(el)) return;
    el.removeEventListener("pointerdown", onPointerDown);
    el.removeEventListener("pointermove", onPointerMove);
    el.removeEventListener("pointermove", onPointerMoveMouse);
    el.removeEventListener("pointerup", onPointerUp);
    el.removeEventListener("pointercancel", onPointerCancel);
    el.removeEventListener("pointerenter", onPointerEnter);
    el.removeEventListener("pointerleave", onPointerLeave);
    el.removeEventListener("touchmove", onTouchMove);
    el.removeEventListener("keydown", onKeyDown);
    el.removeEventListener("click", onClick);
    el.removeEventListener("focus", onFocus);
    el.removeEventListener("blur", onBlur);
    el.removeEventListener("contextmenu", onContextMenu);
    if (term === el && phase !== "committing") finishClose();
    if (press?.term === el) {
      press = null;
      cancelPress();
    }
    if (dwellTerm === el) cancelDwell();
  }

  // The first scan can reach a deferred section before its React refs mount.
  // Leaving it unread means there will never be a ref cleanup for those
  // anchors. Reconcile only after the route commits, preserving moved terms.
  function scan() {
    for (const el of terms) if (!el.isConnected) detach(el);
    for (const el of document.querySelectorAll<HTMLAnchorElement>("a.wp-term")) attach(el);
  }
  scan();
  let scanFrame: number | undefined;
  const stopScan = opts.subscribeResolved(() => {
    scanFrame ??= window.requestAnimationFrame(() => {
      scanFrame = undefined;
      scan();
    });
  });

  return {
    headChanged() {
      if (!term || phase === "closed") return;
      measureHead();
      render();
    },
    attach,
    detach,
    destroy() {
      stopScan();
      if (scanFrame !== undefined) window.cancelAnimationFrame(scanFrame);
      window.removeEventListener("pointermove", onMouseTrack, true);
      for (const el of [...terms]) detach(el);
      cancelPress();
      cancelDwell();
      finishClose();
    },
  };
}
