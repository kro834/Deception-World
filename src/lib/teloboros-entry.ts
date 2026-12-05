/* REXONANCE SAGA S-QUASAR — the entry's clock (owner, 2026-12-03:
 * 「遷移アニメーションでは遅すぎます」). The route gate owns the cover; this light
 * module times the entry suit-up (teloboros-entry-sequence.tsx) on
 * Rexonance's suit clock (src/lib/rexonance-calls.ts REXONANCE_SUIT_BEATS):
 * the scan 0, the core's seed 330, the chant 650, the response 1300, and the
 * helmet clamping at REXONANCE_SUIT_SNAP.helm (1890) — the same marks the
 * Rexonance entry builds its suit on. The engine's beats
 * (rexonance-resonance.js ASSEMBLY_BEATS) are laid on those marks; the seal,
 * the light and the finished suit follow in 240 ms. Rexonance's blackout, its
 * face-pixel hold and its vortex hold have no S-Quasar counterpart, so the
 * whole cover is about 2.5 s from the press, never longer than Rexonance's. */
import { REXONANCE_SUIT_BEATS, REXONANCE_SUIT_SNAP } from "./rexonance-calls.ts";
import {
  TELOBOROS_RX_ATLAS,
  TELOBOROS_RX_DRIVER_STANDIN,
  TELOBOROS_RX_FIGURE,
  TELOBOROS_RX_MARKS,
  TELOBOROS_RX_SIZE,
  TELOBOROS_RX_UNDERSUIT,
} from "./teloboros-rx-suit.ts";

/** [ms on the suit clock, engine progress]. */
export const TELOBOROS_ENTRY_CLOCK: readonly (readonly [number, number])[] = [
  [REXONANCE_SUIT_BEATS[0].start, 0],
  [REXONANCE_SUIT_BEATS[1].start, 0.07],
  [REXONANCE_SUIT_BEATS[2].start, 0.16],
  [REXONANCE_SUIT_BEATS[3].start, 0.62],
  // Give the last exposed facial area one short, continuous seat while the
  // ribbons are still turning. Keep the response and final clamp on their calls.
  [REXONANCE_SUIT_SNAP.helm - 330, 0.68],
  [REXONANCE_SUIT_SNAP.helm - 156, 0.793],
  [REXONANCE_SUIT_SNAP.helm, 0.82],
  [REXONANCE_SUIT_SNAP.helm + 120, 0.9],
  // The light, the completion and the rings' last turn: the cover lifts on
  // the finished suit itself (the engine's progress 1).
  [REXONANCE_SUIT_SNAP.helm + 240, 1],
];
export const TELOBOROS_ENTRY_END_MS = TELOBOROS_ENTRY_CLOCK[TELOBOROS_ENTRY_CLOCK.length - 1][0];
/** The five calls, one a beat on the same clock (ms). */
export const TELOBOROS_ENTRY_CALL_AT = [
  REXONANCE_SUIT_BEATS[0].start,
  REXONANCE_SUIT_BEATS[1].start,
  REXONANCE_SUIT_BEATS[2].start,
  REXONANCE_SUIT_BEATS[3].start,
  REXONANCE_SUIT_SNAP.helm,
] as const;
/** The clock runs from the first frame and holds at the build's mark (the
 * chant) until the engine, prepared ahead on menu open or hover, is live; one
 * not live this long after that mark gives way to the finished figure. */
export const TELOBOROS_ENTRY_LIVE_WAIT_MS = 1200;
/** The cover's floor and the reveal (load-gate.tsx; the playback holds it). */
export const TELOBOROS_ENTRY_TIMINGS = { cover: TELOBOROS_ENTRY_END_MS, reveal: 360 } as const;
/** What the gate warms ahead of a press. */
export const TELOBOROS_ENTRY_SOURCES = [
  TELOBOROS_RX_UNDERSUIT,
  TELOBOROS_RX_DRIVER_STANDIN,
  TELOBOROS_RX_FIGURE,
  TELOBOROS_RX_ATLAS.src,
] as const;

/** The engine's progress at `ms` on the suit clock. */
export function teloborosEntryProgress(ms: number): number {
  if (!(ms > 0)) return 0;
  for (let i = 1; i < TELOBOROS_ENTRY_CLOCK.length; i += 1) {
    const [t1, p1] = TELOBOROS_ENTRY_CLOCK[i];
    const [t0, p0] = TELOBOROS_ENTRY_CLOCK[i - 1];
    if (ms <= t1) return p0 + ((p1 - p0) * (ms - t0)) / (t1 - t0);
  }
  return TELOBOROS_ENTRY_CLOCK[TELOBOROS_ENTRY_CLOCK.length - 1][1];
}

/** The suit clock's time (ms) at which the engine reaches `progress` (the
 * inverse of teloborosEntryProgress): the surge layer's clock in the entry. */
export function teloborosEntryMs(progress: number): number {
  if (!(progress > 0)) return 0;
  for (let i = 1; i < TELOBOROS_ENTRY_CLOCK.length; i += 1) {
    const [t1, p1] = TELOBOROS_ENTRY_CLOCK[i];
    const [t0, p0] = TELOBOROS_ENTRY_CLOCK[i - 1];
    if (progress <= p1) return t0 + ((t1 - t0) * (progress - p0)) / (p1 - p0);
  }
  return TELOBOROS_ENTRY_END_MS;
}

/** A call's units as the entry lights them: the chant splits into its
 * SA-GA！DEUS！ and BEYOND THE END！; every other call is one unit. */
export function teloborosEntryCallUnits(call: string): readonly string[] {
  const units = call.match(/SA-GA！DEUS！|BEYOND THE END！/g);
  return units && units.length > 1 && units.join("") === call ? units : [call];
}

/* ── The loading screen around the suit-up (owner, 2026-12-04: 「読み込み画面も…
 * 今までにないデザインとアニメーションにして」): 降着活字. The figure stands at the
 * core of a tilted accretion plane and the owner's calls are the disc: each
 * call lies on the near arc as type, and a beat relays the ring one station
 * round, one way only. Everything below is that ring's arithmetic — pure, so
 * the tests can pin it; teloboros-entry-sequence.tsx places the glyphs. */

/** A station of the ring: one call, or one unit of the chant. */
export type TeloborosEntryStation = {
  /** The call's index among the owner's five. */
  readonly call: number;
  /** The unit's index inside its call. */
  readonly unit: number;
  readonly text: string;
  /** When the ring brings it to the front (ms on the suit clock). */
  readonly at: number;
};

/** The ring's stations: a call is one station on its beat; the chant's units
 * share its beat evenly, in order. */
export function teloborosEntryStations(calls: readonly string[]): readonly TeloborosEntryStation[] {
  const stations: TeloborosEntryStation[] = [];
  calls.forEach((call, index) => {
    const units = teloborosEntryCallUnits(call);
    const from = TELOBOROS_ENTRY_CALL_AT[index] ?? TELOBOROS_ENTRY_END_MS;
    const to = TELOBOROS_ENTRY_CALL_AT[index + 1] ?? TELOBOROS_ENTRY_END_MS;
    units.forEach((text, unit) => {
      stations.push({ call: index, unit, text, at: Math.round(from + ((to - from) * unit) / units.length) });
    });
  });
  return stations;
}

/** The glyphs' advances (em) in the calls' face at its weight, measured once
 * (Teloboros Display 760): what the ring is laid out with until the face is
 * in and measured in the page. The full-width ！ is the platform's. */
export const TELOBOROS_ENTRY_ADVANCE: Readonly<Record<string, number>> = {
  " ": 0.29, "-": 0.413, "！": 1, A: 0.8, B: 0.779, C: 0.672, D: 0.788, E: 0.711, G: 0.775, H: 0.83, I: 0.356,
  N: 0.832, O: 0.82, P: 0.746, Q: 0.82, R: 0.779, S: 0.72, T: 0.687, U: 0.8, X: 0.797, Y: 0.738,
  a: 0.649, e: 0.636, l: 0.32, p: 0.667, r: 0.462, t: 0.462, u: 0.676,
};

export type TeloborosRingLayout = {
  /** Each station's type size (px in the disc's plane). */
  readonly size: readonly number[];
  /** The radius of each station's baseline (px): the chant's units are lines
   * on rings lined up inward, the last on the calls' ring itself. */
  readonly radius: readonly number[];
  /** Each station's half span (radians). */
  readonly half: readonly number[];
  /** Each glyph's offset from its station's centre (radians, + toward the
   * receding side: the reading direction on the near arc). */
  readonly glyph: readonly (readonly number[])[];
};

/** Where a station waits before its beat: this far round the ring on the
 * approaching limb (radians; the sheet's .tbe-chip). On its beat it swings
 * to the front; the call before it falls in toward the core. */
export const TELOBOROS_ENTRY_RING_STEP = 1.15;

/** Lays the stations on the ring. A call is one line on the calls' ring, as
 * large as its arc allows (never above `maxSize`); the chant is its units
 * as lines on rings lined up inward (`lead` apart, in type sizes), one size
 * for all of them, so the call reads whole. Every station is laid out at the
 * front: the sheet turns it to its waiting place and back. */
export function layoutTeloborosRing(
  stations: readonly TeloborosEntryStation[],
  advance: (glyph: string) => number,
  ring: { readonly radius: number; readonly maxArc: number; readonly maxSize: number; readonly lead: number },
): TeloborosRingLayout {
  const size: number[] = [];
  const radius: number[] = [];
  const half: number[] = [];
  const glyph: number[][] = [];
  const widths = stations.map((station) => [...station.text].map((character) => advance(character)));
  const totals = widths.map((row) => row.reduce((sum, width) => sum + width, 0));
  stations.forEach((station, index) => {
    const lines = stations.filter((other) => other.call === station.call);
    let type = Math.min(ring.maxSize, (ring.radius * ring.maxArc) / totals[index]);
    let at = ring.radius;
    if (lines.length > 1) {
      // One size for the chant: the largest at which every line fits its ring.
      const first = index - station.unit;
      type = ring.maxSize * 0.8;
      for (let pass = 0; pass < 3; pass += 1) {
        for (let line = 0; line < lines.length; line += 1) {
          const lineRadius = ring.radius - (lines.length - 1 - line) * ring.lead * type;
          type = Math.min(type, (lineRadius * ring.maxArc) / totals[first + line]);
        }
      }
      at = ring.radius - (lines.length - 1 - station.unit) * ring.lead * type;
    }
    let run = 0;
    glyph.push(
      widths[index].map((width) => {
        const mid = run + width / 2;
        run += width;
        return ((mid - totals[index] / 2) * type) / at;
      }),
    );
    size.push(type);
    radius.push(at);
    half.push((totals[index] * type) / at / 2);
  });
  return { size, radius, half, glyph };
}

/** The charge, without a number: how far the jet reaches from the core
 * toward the screen's edge at each call (0–1), and how fast the disc turns. */
export const TELOBOROS_ENTRY_JET = [0.16, 0.32, 0.54, 0.78, 1] as const;
export const TELOBOROS_ENTRY_FLOW = [1, 1.5, 2.3, 3.4, 5] as const;
/** The figure's box on the cover (fractions of the screen, as
 * styles-teloboros-entry.css places .tbe-engine: centred, the art's 2 : 3),
 * and where its core and feet are in it (the art's own). Phones and any
 * portrait screen stand it a little higher. */
export const TELOBOROS_ENTRY_FIGURE = {
  wide: { top: 0.06, height: 0.74 },
  tall: { top: 0.08, height: 0.64, heightOfWidth: 1.5 },
  core: TELOBOROS_RX_MARKS.core[1] / TELOBOROS_RX_SIZE.height,
  feet: TELOBOROS_RX_MARKS.soles / TELOBOROS_RX_SIZE.height,
} as const;

/** The stage for a screen, from its size alone (nothing is measured in the
 * page): the figure's core and feet (px from the top), the disc's radius,
 * how flat it lies (the tilt's cosine) and its perspective. The near arc
 * always ends inside the screen. */
export function teloborosEntryPlane(view: { readonly width: number; readonly height: number }) {
  const tall = view.width <= 760 || view.height >= view.width;
  const top = (tall ? TELOBOROS_ENTRY_FIGURE.tall.top : TELOBOROS_ENTRY_FIGURE.wide.top) * view.height;
  const height = tall
    ? Math.min(TELOBOROS_ENTRY_FIGURE.tall.height * view.height, TELOBOROS_ENTRY_FIGURE.tall.heightOfWidth * view.width)
    : TELOBOROS_ENTRY_FIGURE.wide.height * view.height;
  const core = top + height * TELOBOROS_ENTRY_FIGURE.core;
  const feet = top + height * TELOBOROS_ENTRY_FIGURE.feet;
  const radius = Math.min(0.59 * view.width, 0.52 * view.height);
  const near = 1.19;
  const flat = Math.max(0.3, Math.min(0.46, (view.height * 0.945 - feet) / (radius * near)));
  return { tall, core, feet, radius, flat, perspective: radius * 6 } as const;
}

/** How far the loading screen's accretion plane reaches beyond the calls'
 * ring, and its still rings ([radius in ring radii, line width px, alpha]),
 * water-blue on the approaching limb and crimson on the receding one
 * (teloboros-entry-stage.ts draws them; the gate's stand-in draws the same
 * rings while the entry's chunk and sheet are still on their way). */
export const TELOBOROS_STAGE_REACH = 1.44;
export const TELOBOROS_STAGE_RINGS = [
  [0.42, 1, 0.5],
  [0.6, 1, 0.34],
  [0.8, 1, 0.3],
  [1.035, 2, 0.92],
  [1.17, 1, 0.42],
  [1.34, 1, 0.26],
] as const;
export const TELOBOROS_STAGE_BLUE = "#39c8ff";
export const TELOBOROS_STAGE_CRIMSON = "#ff2f6e";
