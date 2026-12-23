import { useEffect, useRef, type RefObject } from "react";
import type { WorldAssembly } from "@/lib/world-assembly";

/* The page's pictures build themselves while the reader scrolls
   (src/lib/world-assembly.ts). The engine is fetched once the page is painted
   and idle. Until it arrives, and wherever it does not run (reduced motion,
   forced colours, economy, no WebGL2), the finished page simply stands. */
export function useWorldAssembly(root: RefObject<HTMLElement | null>, reduced: boolean) {
  const engine = useRef<WorldAssembly | null>(null);
  useEffect(() => {
    const page = root.current;
    if (!page || reduced) return;
    const html = document.documentElement;
    const forced = window.matchMedia("(forced-colors: active)");
    const calm = () =>
      forced.matches ||
      html.dataset.worldEffects === "economy" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let left = false;
    let asked = false;
    const sync = () => {
      if (calm()) {
        engine.current?.dispose();
        engine.current = null;
        asked = false;
        return;
      }
      if (asked) return;
      asked = true;
      import("@/lib/world-assembly")
        .catch(async () => {
          const { keepRetriedImport } = await import("@/lib/chunk-retry.js");
          return keepRetriedImport(() => import("@/lib/world-assembly"))();
        })
        .then(({ mountWorldAssembly }) => {
          if (left || engine.current || calm()) return;
          engine.current = mountWorldAssembly(page);
        })
        .catch(() => {
          /* The finished pictures stand. */
        });
    };
    const idle = window.requestIdleCallback?.(sync, { timeout: 1500 });
    const timer = idle === undefined ? window.setTimeout(sync, 400) : undefined;
    const modes = new MutationObserver(() => sync());
    modes.observe(html, { attributes: true, attributeFilter: ["data-world-effects"] });
    forced.addEventListener?.("change", sync);
    return () => {
      left = true;
      if (idle !== undefined) window.cancelIdleCallback(idle);
      window.clearTimeout(timer);
      modes.disconnect();
      forced.removeEventListener?.("change", sync);
      engine.current?.dispose();
      engine.current = null;
    };
  }, [root, reduced]);
  return engine;
}
