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
  TELOBOROS_RX_UNDERSUIT,
} from "./teloboros-rx-suit.ts";

/** [ms on the suit clock, engine progress]. */
export const TELOBOROS_ENTRY_CLOCK: readonly (readonly [number, number])[] = [
  [REXONANCE_SUIT_BEATS[0].start, 0],
  [REXONANCE_SUIT_BEATS[1].start, 0.07],
  [REXONANCE_SUIT_BEATS[2].start, 0.16],
  [REXONANCE_SUIT_BEATS[3].start, 0.62],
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
