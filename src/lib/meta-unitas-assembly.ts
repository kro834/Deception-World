/** META UNITAS SAGA — the scroll suit-up runway's seam (2026-10-23).
 *
 * /meta-unitas-saga's #suitup (src/components/meta-unitas-saga/
 * meta-unitas-suitup.tsx) mounts this on its runway. The scene is the page's
 * Rexonance scroll engine with Meta Unitas' suit
 * (src/lib/meta-unitas-rx-engine.ts); this module stays light: the calls as the
 * HUD prints them and the mount, which imports the engine chunk only under
 * the motion gate, after the page is idle — never on the startup path, never
 * for the still tiers (prefers-reduced-motion, forced colours and explicit
 * economy keep the finished figure).
 */

import { META_UNITAS_SAGA } from "../components/meta-unitas-saga/meta-unitas-data.ts";
import { importWithRetry } from "./chunk-retry.js";

/** The calls' chips: the chant splits into its four SA-GA！EX！ (the last
 * keeps its own ！！！) and the last call into its four META UNITAS！; every
 * other call is one chip. The brackets stay with the call (the record
 * writes them). */
export function metaUnitasCallUnits(call: string): readonly string[] {
  const inner = call.replace(/^【/, "").replace(/】$/, "");
  const units = inner.match(/SA-GA！EX！(?:！+)?|META UNITAS！/g);
  return units && units.length > 1 && units.join("") === inner ? units : [inner];
}

export const META_UNITAS_CALL_LINES = META_UNITAS_SAGA.calls.map((call) =>
  metaUnitasCallUnits(call),
);

/** The forms the runway can end on, in the selector's order. */
export const META_UNITAS_FORMS = Object.freeze(["middle", "ultra"] as const);
export type MetaUnitasAssemblyForm = (typeof META_UNITAS_FORMS)[number];

export type MetaUnitasAssemblyOptions = {
  reducedMotion?: boolean;
  environment?: typeof globalThis;
  load?: () => Promise<{
    mountMetaUnitasAssemblyEngine: (
      host: HTMLElement,
      environment: typeof globalThis,
    ) => () => void;
  }>;
};

/** Whether full motion is allowed here (the site's terms). */
export function metaUnitasMotionAllowed(
  environment: typeof globalThis = window,
  reducedMotion?: boolean,
) {
  const html = environment.document.documentElement;
  return !(
    (reducedMotion ?? environment.matchMedia("(prefers-reduced-motion: reduce)").matches) ||
    environment.matchMedia("(forced-colors: active)").matches ||
    html.dataset.worldEffects === "economy"
  );
}

/** Mounts the suit-up on `host` (the runway). Returns the disposer. */
export function mountMetaUnitasAssembly(
  host: HTMLElement | null | undefined,
  options: MetaUnitasAssemblyOptions = {},
): () => void {
  if (!host) return () => {};
  const environment = options.environment ?? window;
  const html = host.ownerDocument.documentElement;
  const reduced = environment.matchMedia("(prefers-reduced-motion: reduce)");
  const forced = environment.matchMedia("(forced-colors: active)");
  const load = options.load ?? (() => import("./meta-unitas-rx-engine"));
  let disposed = false;
  let loading = false;
  // After a failed import, the chunk is fetched afresh (chunk-retry): a failed
  // chunk stays failed under its URL, so a plain retry would only reject again.
  let failed = false;
  // The module a retry brought: a restart mounts it again; importing afresh
  // would download the chunk under a new URL each time (the failed URL
  // rejects again first).
  let loaded: Awaited<ReturnType<typeof load>> | null = null;
  let dispose: (() => void) | null = null;
  let idleId = 0;
  let idleTimer: ReturnType<typeof setTimeout> | 0 = 0;
  const allowed = () => metaUnitasMotionAllowed(environment, options.reducedMotion);
  // Page preparation waits behind the existing entry cover on every viewport;
  // cyber optical telemetry and nanite convergence initiate once cleared.
  const canStart = () => allowed() && !html.dataset.routeCover;
  const stop = () => {
    if (dispose) dispose();
    dispose = null;
  };
  const start = () => {
    if (disposed || dispose || loading || !canStart()) return;
    loading = true;
    const retrying = failed;
    (loaded
      ? Promise.resolve(loaded)
      : retrying
        ? importWithRetry(load, { isCancelled: () => disposed })
        : load()
    ).then(
      (module) => {
        loading = false;
        if (retrying) loaded = module;
        if (disposed || !canStart()) return;
        try {
          dispose = module.mountMetaUnitasAssemblyEngine(host, environment);
        } catch (error) {
          // Never a silent dead end: reported, and retried as a failed import.
          console.error("[meta-unitas suit-up] the engine could not be mounted", error);
          host.dataset.rznLoad = "error";
        }
      },
      () => {
        loading = false;
        failed = true;
        if (!disposed && canStart()) host.dataset.rznLoad = "error";
      },
    );
  };
  const cancelIdle = () => {
    if (idleId) environment.cancelIdleCallback?.(idleId);
    if (idleTimer) environment.clearTimeout(idleTimer);
    idleId = 0;
    idleTimer = 0;
  };
  const sync = () => {
    if (disposed) return;
    if (!allowed()) {
      cancelIdle();
      stop();
      host.dataset.rznLoad = "static";
      return;
    }
    if (!canStart()) {
      cancelIdle();
      return;
    }
    if (dispose || loading) return;
    host.dataset.rznLoad = "waiting";
    if (idleId || idleTimer) return;
    if (typeof environment.requestIdleCallback === "function")
      idleId = environment.requestIdleCallback(
        () => {
          idleId = 0;
          start();
        },
        { timeout: 2500 },
      );
    else
      idleTimer = environment.setTimeout(() => {
        idleTimer = 0;
        start();
      }, 400);
  };
  const observer =
    typeof environment.MutationObserver === "function"
      ? new environment.MutationObserver(sync)
      : null;
  observer?.observe(html, { attributes: true, attributeFilter: ["data-world-effects", "data-route-cover"] });
  // Before the engine is mounted, the guide's 再読み込み and the auto movie's
  // retry are this module's: a failed chunk import is tried again (the
  // mounted engine answers the same event itself).
  const onRetry = () => {
    if (disposed || dispose || loading || host.dataset.rznLoad !== "error") return;
    host.dataset.rznLoad = "waiting";
    start();
  };
  host.addEventListener?.("rexonance:assembly-retry", onRetry);
  reduced.addEventListener?.("change", sync);
  forced.addEventListener?.("change", sync);
  sync();
  return () => {
    disposed = true;
    cancelIdle();
    observer?.disconnect();
    host.removeEventListener?.("rexonance:assembly-retry", onRetry);
    reduced.removeEventListener?.("change", sync);
    forced.removeEventListener?.("change", sync);
    stop();
    delete host.dataset.rznLoad;
  };
}
