import type { FarFromEntrySequence } from "../components/far-from-saga/far-from-entry-sequence";
import { importWithRetry } from "./chunk-retry.js";

/* FAR FROM SAGA's entry transformation, as the route transition screen
   sees it (owner, 2026-10-22: 「遷移画面にもレクソナンスと同じ様に変身アニメ
   ーションをつけ」). The shared gate (load-gate.tsx) plays the call under
   its cover on an in-site navigation to /far-from-saga, the way it plays
   Rexonance's (rexonance-transition-loader.ts, rexonance-suit-warmup.ts),
   and this light module is all the gate imports of it: the sequence's
   chunk, prepared with a deadline and cancellation; the warm-up of the
   suit's images and the nanite kits, behind a dynamic import so the
   gate's own chunk carries none of the fire, the plan or the atlas data;
   the still tiers; and the release after the reveal. */

export type FarFromTransitionRenderer = typeof FarFromEntrySequence;
type CallModule = { FarFromEntrySequence: FarFromTransitionRenderer };
type WarmModule = typeof import("./far-from-entry-warmup.ts");
type Priority = "low" | "high";

/** Caches a successful import and lets a failed one be retried; each
 * caller owns its deadline and cancellation, so an old transition can never
 * be revived by a late chunk. prefetch() starts (or shares) the import. */
export function createFarFromTransitionLoader(load: () => Promise<CallModule>) {
  let pending: Promise<CallModule | null> | null = null;
  const fetchModule = () => {
    if (!pending) {
      pending = Promise.resolve()
        .then(load)
        .then(
          (module) => module,
          () => {
            pending = null;
            return null;
          },
        );
    }
    return pending;
  };
  const prepare = (deadlineMs = 1800) => {
    const loading = fetchModule();
    let cancel = () => {};
    const promise = new Promise<FarFromTransitionRenderer | null>((resolve) => {
      let settled = false;
      const finish = (renderer: FarFromTransitionRenderer | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(renderer);
      };
      const timer = setTimeout(() => finish(null), deadlineMs);
      cancel = () => finish(null);
      void loading.then((module) => finish(module ? module.FarFromEntrySequence : null));
    });
    return { promise, cancel };
  };
  return Object.assign(prepare, { prefetch: fetchModule });
}

/** A failed or stalled chunk is retried under a fresh URL (chunk-retry.js),
 * a few times and briefly: the gate's own deadline still bounds the cover,
 * and a later entry tries again. */
const loadSequence = () => import("../components/far-from-saga/far-from-entry-sequence");
export const prepareFarFromTransition = createFarFromTransitionLoader(() =>
  importWithRetry(loadSequence, { attempts: 3, delays: [250, 900], timeoutMs: 8000 }),
);

type Connection = { saveData?: boolean; effectiveType?: string };
const prefetchRestricted = () => {
  const connection = (navigator as Navigator & { connection?: Connection }).connection;
  return connection?.saveData || ["slow-2g", "2g"].includes(connection?.effectiveType || "");
};
const onFarFromPage = () =>
  typeof location !== "undefined" && /^\/far-from-saga\/?$/.test(location.pathname);
/** The still tiers: the call rests on the finished figure under accessibility
 * or explicit economy settings. Save-Data gates prefetch below. */
export function isFarFromEntryStill() {
  if (typeof window === "undefined") return true;
  const media = (query: string) => Boolean(window.matchMedia?.(query).matches);
  if (media("(prefers-reduced-motion: reduce)") || media("(forced-colors: active)")) return true;
  return document.documentElement.dataset.worldEffects === "economy";
}

let warmModule: Promise<WarmModule | null> | null = null;
const loadWarm = () => {
  if (!warmModule)
    warmModule = importWithRetry(() => import("./far-from-entry-warmup.ts"), {
      attempts: 3,
      delays: [250, 900],
      timeoutMs: 8000,
    }).then(
      (module) => module,
      () => {
        warmModule = null;
        return null;
      },
    );
  return warmModule;
};

/** The suit's images, the kits' sheets, the fire's tables and the plan,
 * decoded once (far-from-entry-warmup.ts, its own chunk). Resolves true
 * when every one is there; false on a still tier or a failed file (the
 * call then plays with the finished figure). */
export function warmFarFromEntry(priority: Priority = "high"): Promise<boolean> {
  if (isFarFromEntryStill()) return Promise.resolve(false);
  return loadWarm().then((module) => (module ? module.warmFarFromEntry(priority) : false));
}

/** Intent (a hover, a focus, a touch on a link to /far-from-saga): the
 * sequence's chunk and the images start now, so the tap finds them. */
export function prefetchFarFromEntry(priority: Priority = "high"): Promise<boolean> {
  if (prefetchRestricted()) return Promise.resolve(false);
  // Not on the page itself (a menu link to it): no entry plays there, and
  // the decoded images would be held beside the page's own engines.
  if (onFarFromPage()) return Promise.resolve(false);
  if (isFarFromEntryStill()) return Promise.resolve(false);
  const chunk = prepareFarFromTransition.prefetch();
  const images = warmFarFromEntry(priority);
  return Promise.all([chunk, images]).then(([module, decoded]) => Boolean(module) && decoded);
}

/** The call's own files come first on intent: the destination's route and
 * art (needed only after the call, under its cover) wait until the call is
 * ready, or `capMs` at most, so they never share the first frame's
 * bandwidth on a slow connection. */
export function afterFarFromEntry(capMs = 1500): Promise<void> {
  if (isFarFromEntryStill()) return Promise.resolve();
  return Promise.race([
    prefetchFarFromEntry("high").then(() => undefined),
    new Promise<void>((resolve) => setTimeout(resolve, capMs)),
  ]);
}

type IdleWindow = Window & {
  requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
  cancelIdleCallback?: (id: number) => void;
};
/** Speculative prefetch (a link to /far-from-saga near the viewport, the
 * side menu opened, /final-stage settled): the chunk at once and the images
 * once the main thread is idle; skip constrained connections and still tiers.
 * Returns the cancel. */
export function prefetchFarFromEntryWhenIdle(delayMs = 0, priority: Priority = "low") {
  // Not on the page itself (as prefetchFarFromEntry): no entry plays there.
  if (typeof window === "undefined" || prefetchRestricted() || onFarFromPage()) return () => {};
  if (isFarFromEntryStill()) return () => {};
  void prepareFarFromTransition.prefetch();
  const idle = window as IdleWindow;
  let handle = 0;
  const timer = window.setTimeout(() => {
    const run = () => prefetchFarFromEntry(priority);
    if (idle.requestIdleCallback) handle = idle.requestIdleCallback(run, { timeout: 2500 });
    else handle = window.setTimeout(run, 200);
  }, delayMs);
  return () => {
    window.clearTimeout(timer);
    if (!handle) return;
    if (idle.cancelIdleCallback) idle.cancelIdleCallback(handle);
    else window.clearTimeout(handle);
  };
}

/** After the reveal (far-from-entry-warmup: kept for the session, let go
 * on a low-memory device). */
export function releaseFarFromEntry() {
  if (!warmModule) return;
  void warmModule.then((module) => module?.releaseFarFromEntry());
}
