import type { RexonanceStage } from "./rexonance-calls";
import { REXONANCE_FORM_FIGURES } from "./rexonance-forms";
import { releasePendingImage } from "./release-pending-images.js";
import { REXONANCE_PRISM_FIGURE } from "./rexonance-prism-driver.js";
import { REXONANCE_SUIT_UNDERSUIT } from "./rexonance-suit";

export type SelectedRexonanceStage = Exclude<RexonanceStage, "standard">;
export const REXONANCE_ENTRY_DRIVER = "/rexonance-zenith-20261023/driver-standin.webp";

async function decode(src: string, signal: AbortSignal) {
  const picture = new Image();
  const cancel = () => releasePendingImage(picture);
  signal.throwIfAborted();
  signal.addEventListener("abort", cancel, { once: true });
  picture.src = src;
  try {
    await picture.decode();
    signal.throwIfAborted();
    return picture;
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}

// Runs behind the blackout. Each mounted gate owns its own preparation.
export async function prepareSelectedRexonanceEntry(
  stage: SelectedRexonanceStage,
  signal: AbortSignal,
) {
  try {
    const [renderer, wearer, driver, target, standard] = await Promise.all([
      import("./rexonance-direct-assembly.js"),
      decode(REXONANCE_SUIT_UNDERSUIT, signal),
      // HIGH already includes the clasp used from the first frame.
      stage === "excelsior" ? decode(REXONANCE_ENTRY_DRIVER, signal) : null,
      decode(REXONANCE_FORM_FIGURES[stage], signal),
      // ULTRA is the standard suit-up burnt into ULTRA, MAX the standard
      // suit-up burnt in green fire and blown apart (owner, 2026-12-09):
      // they also need the standard suit's art.
      stage === "ultra" || stage === "max" ? decode(REXONANCE_PRISM_FIGURE, signal) : null,
    ]);
    return { renderer, wearer, driver, target, standard };
  } catch {
    return null;
  }
}

export type RexonanceSelectedEntryArt = Awaited<ReturnType<typeof prepareSelectedRexonanceEntry>>;
