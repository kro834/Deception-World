import type { LoadGateApi } from "../components/shared-navigation-context";
import { guardedHref } from "./guarded-href.ts";
import { waitForVisualPaint } from "./visual-paint.ts";

// The controller is a progressive enhancement of native links. Only an
// actual activation starts this deadline, never a speculative focus/hover.
export const NAVIGATION_START_MS = 2500;

export function createNavigationStart(
  prepare: () => void,
  showPending: (active: boolean) => void,
) {
  let controller: LoadGateApi | null | undefined;
  let opening: Parameters<LoadGateApi["beginOpeningHandoff"]>[0] | undefined;
  // Waiting can already be resolved when history changes, before go resumes.
  let revision = 0;
  const readiness = new Set<(ok: boolean) => void>();
  let waiting: {
    href: string;
    finish: (api?: LoadGateApi | null) => void;
  } | undefined;

  function cancel() {
    revision++;
    opening = undefined;
    waiting?.finish();
  }

  function connect(api: LoadGateApi | null) {
    controller = api;
    readiness.forEach((finish) => finish(!!api));
    waiting?.finish(api);
    return () => {
      if (controller === api) controller = undefined;
    };
  }

  const api: LoadGateApi = {
    prepare() {
      if (controller) return true;
      if (controller === null) return Promise.resolve(false);
      // A loaded module cannot accept an opening handoff until Connect mounts.
      return new Promise<boolean>((resolve) => {
        const finish = (ok: boolean) => {
          window.clearTimeout(deadline);
          readiness.delete(finish);
          resolve(ok);
        };
        const deadline = window.setTimeout(() => finish(false), 1500);
        readiness.add(finish);
        prepare();
      });
    },
    beginOpeningHandoff(source) {
      if (opening || waiting) return false;
      cancel();
      if (controller) return controller.beginOpeningHandoff(source);
      opening = source;
      prepare();
      return true;
    },
    notifyOpeningDestination(destination) {
      controller?.notifyOpeningDestination(destination);
    },
    async go(options) {
      const source = options.transitionCovered && opening;
      if (controller && !source) {
        cancel();
        return controller.go(options);
      }
      if (options.transitionCovered && !source) return;
      const href = guardedHref(options.to, options.hash, options.search);
      if (waiting?.href === href) return;
      cancel();
      const request = revision;
      const from = window.location.href;
      const gate = controller === undefined
        ? await new Promise<LoadGateApi | null | undefined>((resolve) => {
            const finish = (value?: LoadGateApi | null) => {
              window.clearTimeout(deadline);
              waiting = undefined;
              showPending(false);
              resolve(value);
            };
            const deadline = window.setTimeout(() => finish(null), NAVIGATION_START_MS);
            waiting = { href, finish };
            showPending(true);
            prepare();
          })
        : controller;
      if (gate === undefined || request !== revision || window.location.href !== from) return;
      if (!gate) {
        // Match the controller's in-page search preservation. A fragment
        // alone keeps the current guide and the original query encoding.
        const here = window.location;
        const local = options.hash && !options.search && options.to === here.pathname && here.search;
        // Offline, another document could only be the browser's error page in
        // place of the one being read. A jump inside this one needs no network.
        const target = local ? `#${options.hash}` : href;
        const { href: to, hash } = new URL(target, from);
        if (navigator.onLine === false && !(hash && to.split("#")[0] === from.split("#")[0])) return;
        here.assign(target);
        return;
      }
      if (source) {
        if (!gate.beginOpeningHandoff(source)) return;
        // The original press may have preceded the controller's first paint.
        await waitForVisualPaint();
      }
      if (request === revision && controller === gate && window.location.href === from) {
        return gate.go(options);
      }
    },
  };
  return { api, cancel, connect };
}
