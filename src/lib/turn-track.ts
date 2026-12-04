/* The 六詠 ring's lit track (手首で裏返す, owner 2026-12-03: 「案３と案５を
   実装して」, 案５; the approved picture is the prototype's ring-rider.png).
   On the rider side the ring's own track is lit. During a turn it lights
   from I, one stretch after another, as each portrait stands up.

   The track is six arcs, one between each pair of neighbouring portraits, so
   each can fade by itself (opacity only). An arc is drawn in a box the size
   of its own 60° stretch: while the six fade they hold about a tenth of the
   texture six ring-sized layers would (measured in Chrome's layer tree:
   2.35 MB at 1440 @2x, 2.40 MB at 390 @3x, 1.64 MB at 320 @3x).

   The ellipse and the gradient's ends are given in percent of that box.
   So an arc lies on the ring's track at any size and shape (a circle on a
   desk, taller than wide on a phone) with no script and no viewBox: the
   strokes keep their width in px, and WebKit draws the gradient (under
   non-scaling-stroke it paints the last stop only).

   Two neighbours part along one straight line through their joint: up and
   down through I and IV, level through the other four. A stretch's box has
   no room for the glow on those two sides, so nothing of the track shows
   twice. (With room on all four sides the two overlap for about 14 px, and
   the glow there is twice as bright: a small square, under a portrait at
   rest but in the open while that portrait stands on edge. A wedge from the
   track's centre would cut as cleanly, but a clip-path makes Chrome draw the
   panel through its multisampled path.) */
import { CAST_SIDE_RING_ORDER } from "./cast-side-pairs.generated.ts";

export type TurnTrackSegment = {
  /** The turning portrait whose timing the stretch takes: the one at its far
      end (I → II takes II's). The last stretch, VI → I, takes VI's. */
  card: (typeof CAST_SIDE_RING_ORDER)[number];
  /** The stretch's box inside the track's box, in percent. */
  left: number;
  top: number;
  width: number;
  height: number;
  /** The track's ellipse inside the stretch's own box, in percent. */
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  /** The whole track's corners (top left, bottom right) inside the stretch's
      own box, in percent: the gradient runs between them, so the six arcs
      show one gradient. */
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** The two sides of its box where the stretch meets a neighbour (at its
      start, at its end): the box has no room for the glow there. */
  meets: readonly [TurnTrackSide, TurnTrackSide];
};

export type TurnTrackSide = "top" | "right" | "bottom" | "left";

/** Cream gold at I, gold, ice, then pink toward the lower right: the
    approved picture's gradient (the prototype's litGrad). */
export const TURN_TRACK_STOPS = [
  { offset: 0, color: "#fff3c8" },
  { offset: 0.35, color: "#f0d78a" },
  { offset: 0.7, color: "#9fe6ff" },
  { offset: 1, color: "#ff8fd8" },
] as const;

const round = (value: number) => Math.round(value * 1000) / 1000 + 0;
const SEGMENTS = 6;

/** Portrait k's place on the track (k = 0 is I, clockwise), on the unit
    circle with y down: the ring sheet's --ring-x / --ring-y. */
export function turnTrackPoint(k: number) {
  const angle = (k * Math.PI * 2) / SEGMENTS;
  return { x: Math.sin(angle), y: -Math.cos(angle) };
}

function segment(k: number): TurnTrackSegment {
  const from = turnTrackPoint(k);
  const to = turnTrackPoint(k + 1);
  // The stretch's bounding box on the unit circle. The right and left
  // stretches (II → III, V → VI) bulge out to x = ±1 half way.
  const xs = [from.x, to.x];
  if (k === 1) xs.push(1);
  if (k === 4) xs.push(-1);
  const x0 = Math.min(...xs);
  const y0 = Math.min(from.y, to.y);
  // As fractions of the track's box (the unit circle's square).
  const left = (x0 + 1) / 2;
  const top = (y0 + 1) / 2;
  const width = (Math.max(...xs) - x0) / 2;
  const height = (Math.max(from.y, to.y) - y0) / 2;
  // Where the stretch and its neighbour part at a joint. I and IV sit on the
  // track's middle line: their stretches lie left and right of it. The other
  // four joints part the stretch above from the stretch below.
  const side = (joint: { x: number; y: number }): TurnTrackSide => {
    if (Math.abs(joint.x) < 1e-9) return x0 > -1e-9 ? "left" : "right";
    return Math.abs(joint.y - y0) < 1e-9 ? "top" : "bottom";
  };
  return {
    card: CAST_SIDE_RING_ORDER[Math.min(k, CAST_SIDE_RING_ORDER.length - 1)],
    left: round(left * 100),
    top: round(top * 100),
    width: round(width * 100),
    height: round(height * 100),
    cx: round(((0.5 - left) / width) * 100),
    cy: round(((0.5 - top) / height) * 100),
    rx: round((0.5 / width) * 100),
    ry: round((0.5 / height) * 100),
    x1: round((-left / width) * 100),
    y1: round((-top / height) * 100),
    x2: round(((1 - left) / width) * 100),
    y2: round(((1 - top) / height) * 100),
    meets: [side(from), side(to)],
  };
}

/** I → II, II → III, … VI → I. */
export const TURN_TRACK_SEGMENTS: readonly TurnTrackSegment[] = Array.from(
  { length: SEGMENTS },
  (_, k) => segment(k),
);
