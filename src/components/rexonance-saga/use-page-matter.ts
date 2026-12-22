import { useEffect, type RefObject } from "react";

type Connection = { saveData?: boolean };

/** Loads the assembly layer once the finished page has been painted and the
 * browser is idle; the page never waits for it. It stays out, and leaves
 * mid-visit, where the finished page is the page: reduced motion (`allowed`),
 * economy, forced colours, and a reader who saves data. */
export function usePageMatter(
  pageRef: RefObject<HTMLElement | null>,
  seatRef: RefObject<HTMLElement | null>,
  allowed: boolean,
) {
  useEffect(() => {
    const page = pageRef.current;
    const seat = seatRef.current;
    if (!allowed || !page || !seat) return;
    const root = document.documentElement;
    const forced = window.matchMedia("(forced-colors: active)");
    const connection = (navigator as Navigator & { connection?: Connection }).connection;
    const calm = () =>
      forced.matches || root.dataset.worldEffects === "economy" || Boolean(connection?.saveData);
    let stopped = false;
    let release: (() => void) | null = null;
    let idle = 0;
    const start = () => {
      idle = 0;
      Promise.all([import("@/lib/rexonance-page-matter"), document.fonts?.ready])
        .then(([matter]) => {
          if (!stopped && !release && !calm()) release = matter.mountRexonancePageMatter(page, seat);
        })
        // The layer is an addition: without its chunk the page stands.
        .catch(() => {});
    };
    const cancel = () => {
      if (!idle) return;
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
      idle = 0;
    };
    // The cover lifting, the load, or a preference changed mid-visit.
    const sync = () => {
      if (stopped) return;
      if (calm()) {
        cancel();
        release?.();
        release = null;
        return;
      }
      if (release || idle || document.readyState !== "complete" || root.hasAttribute("data-loading")) return;
      idle = window.requestIdleCallback
        ? window.requestIdleCallback(start, { timeout: 1500 })
        : window.setTimeout(start, 400);
    };
    const watch = new MutationObserver(sync);
    watch.observe(root, { attributes: true, attributeFilter: ["data-loading", "data-world-effects"] });
    window.addEventListener("load", sync);
    forced.addEventListener("change", sync);
    sync();
    return () => {
      stopped = true;
      watch.disconnect();
      window.removeEventListener("load", sync);
      forced.removeEventListener("change", sync);
      cancel();
      release?.();
    };
  }, [allowed, pageRef, seatRef]);
}
