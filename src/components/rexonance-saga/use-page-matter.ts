import { useEffect, type RefObject } from "react";

type Connection = { saveData?: boolean };

/** Loads the assembly layer once the finished page has been painted and the
 * browser is idle; the page never waits for it. It stays out where the
 * finished page is the page: reduced motion and economy (`allowed`), forced
 * colours, and a reader who saves data. */
export function usePageMatter(
  pageRef: RefObject<HTMLElement | null>,
  seatRef: RefObject<HTMLElement | null>,
  allowed: boolean,
) {
  useEffect(() => {
    const page = pageRef.current;
    const seat = seatRef.current;
    if (!allowed || !page || !seat) return;
    const forced = window.matchMedia("(forced-colors: active)");
    if (forced.matches || (navigator as Navigator & { connection?: Connection }).connection?.saveData) return;
    const root = document.documentElement;
    let stopped = false;
    let release = () => {};
    let idle = 0;
    const start = () => {
      idle = 0;
      Promise.all([import("@/lib/rexonance-page-matter"), document.fonts?.ready])
        .then(([matter]) => {
          if (!stopped) release = matter.mountRexonancePageMatter(page, seat);
        })
        // The layer is an addition: without its chunk the page stands.
        .catch(() => {});
    };
    const queue = () => {
      if (stopped || idle || document.readyState !== "complete" || root.hasAttribute("data-loading")) return;
      cover.disconnect();
      window.removeEventListener("load", queue);
      idle = window.requestIdleCallback
        ? window.requestIdleCallback(start, { timeout: 1500 })
        : window.setTimeout(start, 400);
    };
    const cover = new MutationObserver(queue);
    cover.observe(root, { attributes: true, attributeFilter: ["data-loading"] });
    window.addEventListener("load", queue);
    queue();
    return () => {
      stopped = true;
      cover.disconnect();
      window.removeEventListener("load", queue);
      if (idle) {
        if (window.cancelIdleCallback) window.cancelIdleCallback(idle);
        else window.clearTimeout(idle);
      }
      release();
    };
  }, [allowed, pageRef, seatRef]);
}
