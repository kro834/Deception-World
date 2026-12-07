import { type RefObject, useEffect } from "react";

export function DreamLiquidOptics({ pageRef }: { pageRef: RefObject<HTMLElement | null> }) {
  useEffect(() => {
    const root = document.documentElement;
    const page = pageRef.current;
    if (!page) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const transparency = matchMedia("(prefers-reduced-transparency: reduce)");
    const colors = matchMedia("(forced-colors: active)");
    let generation = 0;
    let pending = false;
    let disposed = false;
    let stop: (() => void) | undefined;
    const allowed = () =>
      root.dataset.buttonStyle === "liquid" &&
      root.dataset.worldEffects !== "economy" &&
      !transparency.matches &&
      !colors.matches;
    const sync = () => {
      if (!allowed()) {
        generation += 1;
        pending = false;
        stop?.();
        stop = undefined;
        return;
      }
      if (pending || stop) return;
      const stamp = ++generation;
      pending = true;
      void import("./dream-poster-refraction")
        .then(({ installPosterRefraction }) => {
          if (disposed || generation !== stamp || !allowed() || !page.isConnected) return;
          pending = false;
          stop = installPosterRefraction(page, motion);
        })
        .catch(() => {
          if (generation === stamp) pending = false;
          // The CSS material remains available if the optional renderer fails.
        });
    };

    const settings = new MutationObserver(sync);
    settings.observe(root, {
      attributes: true,
      attributeFilter: ["data-button-style", "data-world-effects"],
    });
    transparency.addEventListener("change", sync);
    colors.addEventListener("change", sync);
    sync();
    return () => {
      disposed = true;
      generation += 1;
      settings.disconnect();
      transparency.removeEventListener("change", sync);
      colors.removeEventListener("change", sync);
      stop?.();
    };
  }, [pageRef]);

  return null;
}
