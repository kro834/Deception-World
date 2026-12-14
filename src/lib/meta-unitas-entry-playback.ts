/** One navigation owns both the scene's clock and the cover's lifetime.
 * Owner (2026-10-24): 「他と同じく、事前にデータを読み込む方式にして」 — the
 * clock starts on the renderer's first frame, as Rexonance/Illusionculum;
 * the engine is warmed ahead (menu open, hover, idle) and joins the running
 * scene when ready. A slow download never cuts the scene short: completion
 * waits for the live engine (the cover is held), bounded by the watchdog.
 * A failed/stalled scene returns to the source page with a retry link;
 * only completion or an explicit skip may advance to the destination. */
import { createEntryPlayback } from "./entry-playback.ts";
import type { MetaUnitasStageKey } from "./meta-unitas-saga-artwork.ts";

export const META_UNITAS_ENTRY_DURATION_MS = 3090;
export const META_UNITAS_CALL_AT = [0, 389, 1384, 2468] as const;

// Keep the authored timeline unless a stalled renderer would skip a line
// or leave it less than its .12s delay + .28s fade. Resume at that line,
// independently of the assembly clock and the real-time watchdog.
export function createMetaUnitasCallClock() {
  let next = 1;
  let delay = 0;
  let last = 0;
  return (elapsed: number) => {
    const time = elapsed - delay;
    const start = META_UNITAS_CALL_AT[next];
    // If the first paint stalled inside the CSS delay, give the current
    // line a visible frame before marking it done (including line one).
    const current = META_UNITAS_CALL_AT[next - 1];
    if (last <= current + 120 && time >= (start ?? META_UNITAS_ENTRY_DURATION_MS)) {
      last = current + 200;
      delay = elapsed - last;
      return last;
    }
    if (start !== undefined && time >= start) {
      next += 1;
      const end = META_UNITAS_CALL_AT[next] ?? META_UNITAS_ENTRY_DURATION_MS;
      if (end - time < 400) {
        delay = elapsed - start;
        last = start;
        return last;
      }
    }
    last = Math.min(time, META_UNITAS_ENTRY_DURATION_MS);
    return last;
  };
}

export {
  ENTRY_PREPARE_MS as META_UNITAS_ENTRY_PREPARE_MS,
  type EntryResult as MetaUnitasEntryResult,
} from "./entry-playback.ts";

export function createMetaUnitasEntryPlayback(
  clock?: Parameters<typeof createEntryPlayback>[0],
  form: MetaUnitasStageKey = "middle",
) {
  return Object.assign(createEntryPlayback(clock), { form });
}

export type MetaUnitasEntryPlayback = ReturnType<typeof createMetaUnitasEntryPlayback>;
