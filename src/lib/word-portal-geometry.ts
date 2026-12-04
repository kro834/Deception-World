// 言葉の覗き穴: where the lifted name and its ring window sit. Pure numbers in
// CSS px, read once at open and then per frame without allocation (the frame
// object is reused). One commit size serves every input: two thirds of the
// width, or less where the screen is short (a phone on its side), and a
// touch drag can always reach it.

export const HOLD_MS = 450;
/** A press this still for this long starts fetching the record's head. */
export const STILL_MS = 150;
export const SLOP_PX = 8;
export const DWELL_MS = 600;
export const LEAVE_MS = 420;
export const DESK_MIN_W = 900;

/** The drag's reach: the pull L runs L0..LMAX px; the window is D0 + k·L across
 * (on a phone held upright about 90 px of pull reaches the commit size). */
export const L0 = 0;
export const LMAX = 200;
export const D0 = 170;
/** The finger's first pull counts this much. */
export const FY = 0;
/** The name rises this much above its slot, plus the pull. */
export const LIFT = 28;
export const MIN_LIFT = 30;
/** The keyboard's window: a fixed pull. */
export const KEY_L = L0 + 60;
/** The window stays this far inside the top and bottom edges, and the sides. */
export const VINSET = 12;
export const EDGE = 6;
/** Beside the line (desktop), this far from the name. */
export const GAP = 28;
export const WHEEL_GAIN = 0.8;
/** The glass frame picture: a 300 px box whose hole is 73 % of it. */
export const RIM_BOX = 300;
export const HOLE = 0.73;

export type Place = "up" | "down" | "left" | "right";
export type Mode = "touch" | "desk" | "key";
export type TermBox = { left: number; top: number; width: number; height: number };
export type Frame = {
  /** Window diameter as drawn, and as it will settle (no spring). */
  d: number;
  target: number;
  cx: number;
  cy: number;
  chipX: number;
  chipY: number;
  /** The thread, from the slot to the lifted name. */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
};

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), Math.max(min, max));

export const outerRadius = (d: number) => d / HOLE / 2;
/** How far the glass rim reaches past the hole's edge. */
export const rimExt = (d: number) => outerRadius(d) - d / 2;
/** From the hole's near edge to the rim's far edge: d + rimExt(d). */
const span = (d: number) => (d + d / HOLE) / 2;

/** The head's portrait card as the head lays it out (styles-word-portal.css). */
export const CARD_W = 210;
/** On a touch screen the card keeps this much of the hole's width, so its
 * frame and the record's ground around it show (the approved pictures). */
export const CARD_FILL = 0.8;
export const DESK_SCALE = 0.96;
/** Where the window centres on the card, as a share of its height from its
 * top: on a phone the card's top and the ground above it; on a desktop the
 * file numeral beside it too. */
export const FOCUS_TOUCH = 0.3;
export const FOCUS_DESK = 0.22;

/** A lifted name's nominal box (a 15 px name of up to nine characters). */
const CHIP_H = 32;
const CHIP_HALF_W = 80;

/**
 * Released at or past this diameter, the window goes to the record: two
 * thirds of the width, or less where the screen is short. A touch window
 * must also clear the name wherever the name sits, so on a tablet or a phone
 * on its side it is held to what fits above, below or beside a name in the
 * middle of the screen (on a phone held upright that is still ⅔ of the width).
 */
export function commitSize(W: number, H: number, mode: Mode = "touch") {
  const wide = Math.min((W * 2) / 3, (H - 2 * VINSET) * 0.88);
  if (mode === "desk") return wide;
  const stackFit = (H - 2 * VINSET) / 2 - MIN_LIFT - CHIP_H / 2;
  const sideFit = (W - 2 * EDGE) / 2 - GAP - CHIP_HALF_W;
  return Math.min(wide, Math.max(stackFit, sideFit));
}

export type TouchRange = { commit: number; dMax: number; k: number };

/**
 * The touch drag's range at this viewport: commitSize is always inside it.
 * The gain k comes from the drag's full reach (about 90 px of pull to commit
 * on a phone held upright); the window itself stops growing where its rim
 * would pass the screen's sides, and never below the commit size.
 */
export function touchRange(W: number, H: number): TouchRange {
  const commit = commitSize(W, H, "touch");
  const reach = Math.min(Math.max(D0 + 1.1 * LMAX, commit * 1.18), H - 2 * VINSET, W - 2 * EDGE);
  const dMax = Math.max(commit, Math.min(reach, HOLE * (W - 2 * EDGE)));
  return { commit, dMax, k: (reach - D0) / LMAX };
}

/** The desktop window's opening size (the wheel widens it to commitSize). */
export function deskStart(W: number, H: number) {
  return Math.min(clamp(Math.round(0.29 * W), 300, 440), commitSize(W, H, "desk") * 0.75);
}

export const isReady = (target: number, mode: Mode, W: number, H: number) =>
  target >= commitSize(W, H, mode === "desk" ? "desk" : "touch") - 0.5;

/** The largest window a mode draws, overshoot included: the clip's box. */
export function clipSize(mode: Mode, W: number, H: number) {
  return Math.ceil((mode === "desk" ? commitSize(W, H, "desk") : touchRange(W, H).dMax) * 1.25);
}

/** The head's scale on screen: on a touch screen the card keeps CARD_FILL of
 * the hole, up to page scale. */
export function innerScale(mode: Mode, target: number) {
  return mode === "desk" ? DESK_SCALE : clamp((CARD_FILL * target) / CARD_W, 0.62, 1);
}

// ---------------------------------------------------------------- a plate's block
// A place's or a glossary term's window (a plate head) shows one block: the
// plate, then as many of its record's sentences as the window holds whole.
// The block moves as one (a transform on the plate and the text); the sizes
// are read once when the head arrives, so a frame only compares numbers.

/** A sentence stays this far inside the hole (screen px), as before. */
export const TEXT_INSET = 6;
/** The plate's rounded corners stay this far inside the hole (screen px): at
 * the 6 px of the text, 碧栄's plate (the longest whole entry) would push its
 * second sentence out at every phone commit size. */
export const PLATE_INSET = 2;
/** A finger's window joins a sentence only this much (window px) past the
 * size where it fits, and leaves it only below that size: a hand resting on
 * the threshold never moves the block back and forth. */
export const PLATE_GROW = 6;
/** A plate keeps this much air (head px) to the rim at the size its window
 * settles at: a centred block whose plate would come nearer sits lower. */
export const PLATE_AIR = 9;

/** The plate's card about the window's focus (head px): its top and bottom,
 * half its width, its corner radius. */
export type PlateCard = { top: number; bottom: number; half: number; radius: number };
/** For each count n of leading sentences (0: the plate alone): the shift
 * (head px, down) the block is drawn at, and the radius (head px) about the
 * focus its sentences and its plate need with the block's middle on the focus. */
export type PlateFit = { shift: number[]; text: number[]; plate: number[] };

/**
 * A plate head's table from its laid-out sizes. `sentences` holds, per
 * sentence, one triple per line box about the focus: the larger squared x of
 * its two ends, its top and its bottom (head px, block unshifted). For every
 * count the block (the plate, then that many sentences) is centred on the
 * focus, the window's centre: from the plate's top to the last line's bottom
 * (it is centred across already), and what a window holds is counted on that
 * centred block.
 *
 * `room` is the hole's radius about the focus (head px) at the size the
 * window settles at. Where the centred block would bring the plate's corners
 * nearer the rim than PLATE_AIR there (碧栄 on a phone: six lines under the
 * plate), the block is drawn lower, by just enough: never past where its text
 * would be nearer the rim than its plate, and never so low that a sentence
 * the centred block holds would pass the text's own margin (at any scale
 * from `minScale` up, the lowered text needs less room than the centred
 * plate did). The plate alone stays the centre.
 */
export function plateFit(
  card: PlateCard,
  sentences: ArrayLike<number>[],
  room = Infinity,
  minScale = 1,
): PlateFit {
  const fit: PlateFit = { shift: [], text: [], plate: [] };
  const r = Math.min(card.radius, card.half, (card.bottom - card.top) / 2);
  // The plate's farthest point is on one of its corners' arcs.
  const plateAt = (shift: number) =>
    Math.hypot(
      card.half - r,
      Math.max(Math.abs(card.top + r + shift), Math.abs(card.bottom - r + shift)),
    ) + r;
  const textAt = (n: number, shift: number) => {
    let need = 0;
    for (let k = 0; k < n; k += 1) {
      const lines = sentences[k];
      for (let i = 0; i < lines.length; i += 3)
        need = Math.max(
          need,
          lines[i] + Math.max((lines[i + 1] + shift) ** 2, (lines[i + 2] + shift) ** 2),
        );
    }
    return Math.sqrt(need);
  };
  for (let n = 0; n <= sentences.length; n += 1) {
    let bottom = card.bottom;
    for (let k = 0; k < n; k += 1)
      for (let i = 2; i < sentences[k].length; i += 3) bottom = Math.max(bottom, sentences[k][i]);
    const centred = -(card.top + bottom) / 2;
    const plate = plateAt(centred);
    let shift = centred;
    if (n > 0 && room - plate < PLATE_AIR) {
      const most = plate - (TEXT_INSET - PLATE_INSET) / minScale;
      for (let lower = 0.25; lower <= 2 * PLATE_AIR; lower += 0.25) {
        const plateLow = plateAt(centred + lower);
        const textLow = textAt(n, centred + lower);
        if (textLow > plateLow || textLow > most) break;
        shift = centred + lower;
        if (room - plateLow >= PLATE_AIR) break;
      }
    }
    fit.shift.push(shift);
    fit.text.push(textAt(n, centred));
    fit.plate.push(plate);
  }
  return fit;
}

/** The hole's radius about the focus (head px) in a window `d` across. */
export const plateRoom = (mode: Mode, d: number) => d / 2 / innerScale(mode, d);

/** The most leading sentences a window `d` across holds whole, at 12 px or
 * more, with the block centred and its plate inside the hole too. */
export function plateFits(fit: PlateFit, mode: Mode, d: number, minScale: number) {
  const s = innerScale(mode, d);
  if (s < minScale - 1e-9) return 0;
  const text = (d / 2 - TEXT_INSET) / s;
  const plate = (d / 2 - PLATE_INSET) / s;
  let most = 0;
  for (let n = 1; n < fit.shift.length; n += 1)
    if (fit.text[n] <= text && fit.plate[n] <= plate) most = n;
  return most;
}

/**
 * The count a plate window shows at the settled size `size`, given the count
 * it shows now: it grows to what fits `margin` px below `size` (at the commit
 * size, what fits there), and drops only to what still fits at `size`. So
 * while the window widens the count only grows, and it falls again only once
 * the window is narrowed past where it grew, by the margin.
 */
export function plateCount(
  fit: PlateFit,
  mode: Mode,
  shown: number,
  size: number,
  commit: number,
  minScale: number,
  margin = PLATE_GROW,
) {
  const at =
    size >= commit - 0.5 ? Math.min(size, Math.max(size - margin, commit - 0.5)) : size - margin;
  const grow = plateFits(fit, mode, at, minScale);
  if (grow > shown) return grow;
  const keep = plateFits(fit, mode, size, minScale);
  return keep < shown ? keep : shown;
}

/** The record's ground about the focus: what a clip box `D` can show at its largest. */
export const groundRadius = (mode: Mode, D: number) =>
  Math.ceil(D / 2 / innerScale(mode, D / 1.25)) + 4;

/**
 * Where the window opens. Above or below the line where the room on that side
 * holds the whole pull to commit size (a name near the top opens below);
 * beside the line on a desktop, and on a touch screen too short for either.
 * The keyboard's window (a fixed size; it goes by Enter) opens above where it
 * fits whole, rim included, under the top bar (`top`), else below.
 */
export function choosePlace(
  term: TermBox,
  W: number,
  H: number,
  mode: Mode,
  block: TermBox = term,
  top = VINSET,
): Place {
  // Beside the line: on the side of the text block (desktop: the paragraph)
  // with more room, so the window leaves the sentence readable where it can.
  const side: Place = W - (block.left + block.width) >= block.left ? "right" : "left";
  if (mode === "desk") return side;
  const { commit, dMax, k } = touchRange(W, H);
  const mid = term.top + term.height / 2;
  const up = mid - VINSET;
  const down = H - VINSET - mid;
  if (mode === "key") {
    const fit = MIN_LIFT + span(Math.min(D0 + k * KEY_L, dMax));
    if (mid - Math.max(top, VINSET) >= fit) return "up";
    if (down >= fit) return "down";
  }
  const need = LIFT + (commit - D0) / k + commit;
  if (up >= need) return "up";
  if (down >= need) return "down";
  if (Math.max(up, down) >= commit + MIN_LIFT + CHIP_H / 2 - 0.5) return up >= down ? "up" : "down";
  return side;
}

/** The pull L for a finger at (fx, fy) after pressing at (px, py). */
export function pull(place: Place, px: number, py: number, fx: number, fy: number) {
  const raw = place === "up" ? py - fy : place === "down" ? fy - py : Math.hypot(fx - px, fy - py);
  return clamp(FY + raw, L0, LMAX);
}

/**
 * The window's settled diameter for a pull (touch and keyboard) or a size
 * (desktop). Above or below the line the window and its rim stay in the room
 * on that side (under the top bar `top`); where that room is shorter than the
 * commit size needs, the hole alone still reaches commit.
 */
export function targetSize(
  mode: Mode,
  place: Place,
  L: number,
  size: number,
  term: TermBox,
  W: number,
  H: number,
  top = VINSET,
  range?: TouchRange,
) {
  if (mode === "desk") return clamp(size, 0, commitSize(W, H, "desk"));
  const { commit, dMax, k } = range ?? touchRange(W, H);
  let d = Math.min(D0 + k * L, dMax);
  if (place === "up" || place === "down") {
    const mid = term.top + term.height / 2;
    const screen = place === "up" ? mid - VINSET : H - VINSET - mid;
    const room = place === "up" ? mid - Math.max(top, VINSET) : screen;
    const rimFit = ((room - MIN_LIFT) * 2 * HOLE) / (1 + HOLE);
    d = Math.min(d, Math.max(rimFit, Math.min(screen - MIN_LIFT, commit)));
  }
  return Math.max(0, Math.min(d, H - 2 * VINSET));
}

/**
 * The frame for one moment. `chip` is the lifted name's progress (it leads),
 * `win` the window's (a beat behind); both settle at 1 and may overshoot.
 */
export function frameAt(
  out: Frame,
  place: Place,
  target: number,
  L: number,
  chip: number,
  win: number,
  term: TermBox,
  chipW: number,
  chipH: number,
  W: number,
  H: number,
  block: TermBox = term,
  top = VINSET,
): Frame {
  const mid = term.top + term.height / 2;
  const midX = term.left + term.width / 2;
  const d = Math.max(0, target * win);
  const b = Math.min(1, Math.max(0, chip));
  const ro = outerRadius(d);
  const half = d / 2;
  const chipX = clamp(midX, chipW / 2 + 4, W - chipW / 2 - 4);
  let chipY = mid;
  let cx: number;
  let cy: number;
  if (place === "up" || place === "down") {
    const s = place === "up" ? 1 : -1;
    // The name rises with the pull while the window and its rim still fit
    // above it (under the top bar), never less than MIN_LIFT.
    const room = place === "up" ? mid - Math.max(top, VINSET) : H - VINSET - mid;
    const lift = Math.max(
      Math.min(LIFT + L, room - target - rimExt(target)),
      Math.min(MIN_LIFT, LIFT + L),
    );
    chipY = mid - s * lift * b;
    cy = chipY - s * half;
    cx =
      2 * ro <= W - 2 * EDGE
        ? clamp(chipX, ro + EDGE, W - ro - EDGE)
        : clamp(chipX, half + EDGE, W - half - EDGE);
    out.x0 = midX;
    out.y0 = place === "up" ? term.top + term.height - 1 : term.top + 1;
    out.x1 = chipX;
    out.y1 = chipY + (s * chipH) / 2;
  } else {
    const s = place === "right" ? 1 : -1;
    // Just past the text block's edge (the name's own box on a touch screen).
    const edge =
      block === term
        ? chipX + (s * chipW) / 2
        : s > 0
          ? Math.max(block.left + block.width, chipX + chipW / 2)
          : Math.min(block.left, chipX - chipW / 2);
    const ideal = edge + s * (GAP + ro);
    cx = clamp(ideal, half + EDGE, W - half - EDGE);
    // The whole rim in view where that keeps the window off the name.
    const rim = clamp(ideal, ro + EDGE, W - ro - EDGE);
    if (2 * ro <= W - 2 * EDGE && Math.abs(rim - chipX) >= half + chipW / 2 + 2) cx = rim;
    cy = mid;
    // The thread starts past the paragraph's edge, so it never runs through
    // the sentence (the lit slot marks where the name sat).
    out.x0 = block === term ? edge : edge + s * 4;
    out.y0 = mid;
    out.x1 = cx - s * half;
    out.y1 = mid;
  }
  // The circle itself never leaves the screen (the rim may, past a narrow
  // edge). Above or below the line it stays on the name's side; beside the
  // line the whole rim stays in view where it fits.
  if (place === "left" || place === "right") {
    cy =
      2 * ro <= H - 2 * VINSET
        ? clamp(cy, ro + VINSET, H - ro - VINSET)
        : clamp(cy, half + VINSET, H - half - VINSET);
    out.y1 = cy;
  } else cy = clamp(cy, half + VINSET, H - half - VINSET);
  out.d = d;
  out.target = target;
  out.cx = cx;
  out.cy = cy;
  out.chipX = chipX;
  out.chipY = chipY;
  return out;
}

export const newFrame = (): Frame => ({
  d: 0,
  target: 0,
  cx: 0,
  cy: 0,
  chipX: 0,
  chipY: 0,
  x0: 0,
  y0: 0,
  x1: 0,
  y1: 0,
});
