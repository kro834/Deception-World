import type { PagePeak } from "../../lib/page-peak.ts";

type Mount = (root: HTMLElement, host: HTMLElement) => PagePeak | null;

/** While one of these stands on `<html>`, something lies over the page. */
const COVERS = ["data-loading", "data-route-cover", "data-side-menu-open", "data-dialog-open"];

/** The life of the engine behind <PagePeak/>. It is fetched when the page has
 * loaded, no cover lies over it and the browser is idle; it stays out, and
 * leaves mid-visit, under reduced motion, economy and forced colours. Until
 * then, and wherever it does not run, the finished pictures stand. */
export function keepPeak(host: HTMLElement, load: () => Promise<Mount>, paused: () => boolean) {
  const page = host.parentElement;
  const html = document.documentElement;
  const modes = ["(prefers-reduced-motion: reduce)", "(forced-colors: active)"].map((query) =>
    window.matchMedia(query),
  );
  let engine: PagePeak | null = null;
  let waiting: (() => void) | null = null;
  let asked = false;
  let left = false;

  const calm = () => html.dataset.worldEffects === "economy" || modes.some((mode) => mode.matches);
  const covered = () => COVERS.some((name) => html.hasAttribute(name));

  const start = () => {
    waiting = null;
    asked = true;
    load()
      .then((mount) => {
        if (left || engine || calm() || !page) return;
        engine = mount(page, host);
        engine?.setPaused(paused() || covered());
      })
      .catch(() => {
        /* The finished pictures stand. */
      });
  };

  const sync = () => {
    if (left) return;
    if (calm()) {
      waiting?.();
      waiting = null;
      engine?.dispose();
      engine = null;
      asked = false;
    } else if (engine) {
      engine.setPaused(paused() || covered());
    } else if (!asked && !waiting && document.readyState === "complete" && !covered()) {
      if (window.requestIdleCallback) {
        const idle = window.requestIdleCallback(start, { timeout: 1500 });
        waiting = () => window.cancelIdleCallback(idle);
      } else {
        const timer = window.setTimeout(start, 400);
        waiting = () => window.clearTimeout(timer);
      }
    }
  };

  const watch = new MutationObserver(sync);
  watch.observe(html, { attributes: true, attributeFilter: ["data-world-effects", ...COVERS] });
  for (const mode of modes) mode.addEventListener("change", sync);
  window.addEventListener("load", sync);
  sync();

  return {
    sync,
    leave() {
      left = true;
      watch.disconnect();
      for (const mode of modes) mode.removeEventListener("change", sync);
      window.removeEventListener("load", sync);
      waiting?.();
      engine?.dispose();
      engine = null;
    },
  };
}

const loadEngine = () =>
  import("@/lib/page-peak")
    .catch(async () => {
      const { keepRetriedImport } = await import("@/lib/chunk-retry.js");
      return keepRetriedImport(() => import("@/lib/page-peak"))();
    })
    .then(({ mountPagePeak }) => mountPagePeak);

export const startPeak = (host: HTMLElement, paused: () => boolean) =>
  keepPeak(host, loadEngine, paused);
