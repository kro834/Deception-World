import { UNITAS_DRIVER } from "./meta-unitas-driver-assets.js";
import { getMetaUnitasStage } from "./saga-form-selection";
import { assetsWarmed, preloadAssets } from "./asset-loader.ts";
import type { MetaUnitasEntrySequence } from "../components/meta-unitas-saga/meta-unitas-entry-sequence";
import { META_UNITAS_ENTRY_DURATION_MS } from "./meta-unitas-entry-playback";

/* META UNITAS SAGA's entry transformation, as the route transition screen
   sees it (2026-10-23). The shared gate (load-gate.tsx) plays it under its
   cover on an in-site navigation to /meta-unitas-saga, as it plays
   Rexonance's and Far From's; this light module is all the gate imports of
   it: the sequence's chunk (prepared with a deadline and cancellation), the
   warm-up of ミドル's pictures (behind a dynamic import, so the gate's chunk
   carries none of the scene), and the gate's two numbers. A direct load, a
   reload and Back/Forward show the page at once, with no call. */

/** Playback lasts this long after the first prepared frame (five calls,
 * ミドル complete); preparation is separate. Then reveal over `reveal`. */
export const META_UNITAS_ENTRY_TIMINGS = {
  cover: META_UNITAS_ENTRY_DURATION_MS,
  reveal: 520,
} as const;

export type MetaUnitasTransitionRenderer = typeof MetaUnitasEntrySequence;
type CallModule = { MetaUnitasEntrySequence: MetaUnitasTransitionRenderer };

let pending: Promise<CallModule | null> | null = null;
const fetchModule = () => {
  if (!pending)
    pending = import("../components/meta-unitas-saga/meta-unitas-entry-sequence").then(
      (module) => module,
      () => {
        pending = null;
        return null;
      },
    );
  return pending;
};

/** The sequence's renderer, or null after `deadlineMs` (or a cancel). */
export function prepareMetaUnitasTransition(deadlineMs = 1800) {
  let cancel = () => {};
  const promise = new Promise<MetaUnitasTransitionRenderer | null>((resolve) => {
    let settled = false;
    const finish = (renderer: MetaUnitasTransitionRenderer | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(renderer);
    };
    const timer = setTimeout(() => finish(null), deadlineMs);
    cancel = () => finish(null);
    void fetchModule().then((module) => finish(module ? module.MetaUnitasEntrySequence : null));
  });
  return { promise, cancel };
}

/** Match metaUnitasAssemblyConfig. The skin is built from the figure and
 * plate atlas, with no gold atlas or classic swarm. The shared image queue
 * also handles the driver's duplicate request, deadlines and partial retries. */
export async function warmMetaUnitasEntry(
  form = getMetaUnitasStage(),
  priority: "high" | "low" = "high",
): Promise<boolean> {
  try {
    const suit = await import("./meta-unitas-rx-suit.ts");
    if (priority === "low" && restrictedSpeculation()) return false;
    const assets = [
      suit.META_UNITAS_RX_FIGURE,
      suit.META_UNITAS_RX_UNDERSUIT,
      suit.META_UNITAS_RX_ATLAS.src,
      UNITAS_DRIVER,
      ...(form === "middle" ? [] : [suit.META_UNITAS_RX_FORMS.ultra]),
    ];
    await preloadAssets(assets, () => undefined, priority);
    return assetsWarmed(assets);
  } catch {
    // A warm-up failure does not advance or cancel the actual playback.
    return false;
  }
}

/** On intent (a hover, a focus, a touch on a link to the page): the call's
 * chunk, the engine and the suit's pictures, so the entry is ready when the
 * press lands (owner, 2026-10-24: 「メタ・ウニタスの遷移が一瞬で変わるので修正して」 —
 * a cold call missed its deadline and fell back to the plain dive). */
function restrictedSpeculation() {
  if (typeof navigator === "undefined" || navigator.onLine === false) return true;
  if (typeof document === "undefined" || document.hidden ||
      document.documentElement.dataset.worldEffects === "economy") return true;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce), (forced-colors: active)").matches)
    return true;
  const connection = (
    navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
  ).connection;
  return Boolean(
    connection?.saveData || ["slow-2g", "2g"].includes(connection?.effectiveType ?? ""),
  );
}
export function prefetchMetaUnitasEntry() {
  if (restrictedSpeculation()) return;
  // Not on the page itself (a menu link to it): no entry plays there.
  if (typeof location !== "undefined" && /^\/meta-unitas-saga\/?$/.test(location.pathname)) return;
  void fetchModule();
  void import("./meta-unitas-rx-engine.ts").catch(() => {});
  void warmMetaUnitasEntry(getMetaUnitasStage(), "low");
}
