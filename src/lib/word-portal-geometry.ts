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

/** The touch drag's range at this viewport: commitSize is always inside it. */
export function touchRange(W: number, H: number) {
  const commit = commitSize(W, H, "touch");
  const dMax = Math.min(Math.max(D0 + 1.1 * LMAX, commit * 1.18), H - 2 * VINSET, W - 2 * EDGE);
  return { commit, dMax, k: (dMax - D0) / LMAX };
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

/** The head's scale on screen. */
export function innerScale(mode: Mode, target: number) {
  return mode === "desk" ? 0.96 : 0.94 + 0.06 * clamp((target - 200) / 160, 0, 1);
}

/**
 * Where the window opens. Above or below the line where the room on that side
 * holds the whole pull to commit size (a name near the top opens below);
 * beside the line on a desktop, and on a touch screen too short for either.
 */
export function choosePlace(
  term: TermBox,
  W: number,
  H: number,
  mode: Mode,
  block: TermBox = term,
): Place {
  // Beside the line: on the side of the text block (desktop: the paragraph)
  // with more room, so the window leaves the sentence readable where it can.
  const side: Place = W - (block.left + block.width) >= block.left ? "right" : "left";
  if (mode === "desk") return side;
  const { commit, k } = touchRange(W, H);
  const mid = term.top + term.height / 2;
  const up = mid - VINSET;
  const down = H - VINSET - mid;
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

/** The window's settled diameter for a pull (touch and keyboard) or a size (desktop). */
export function targetSize(
  mode: Mode,
  place: Place,
  L: number,
  size: number,
  term: TermBox,
  W: number,
  H: number,
) {
  if (mode === "desk") return clamp(size, 0, commitSize(W, H, "desk"));
  const { k } = touchRange(W, H);
  let d = D0 + k * L;
  if (place === "up" || place === "down") {
    const mid = term.top + term.height / 2;
    const room = place === "up" ? mid - VINSET : H - VINSET - mid;
    d = Math.min(d, room - MIN_LIFT);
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
    const room = place === "up" ? mid - VINSET : H - VINSET - mid;
    const lift = Math.max(Math.min(LIFT + L, room - target), Math.min(MIN_LIFT, LIFT + L));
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
    out.x0 = chipX + (s * chipW) / 2;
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
