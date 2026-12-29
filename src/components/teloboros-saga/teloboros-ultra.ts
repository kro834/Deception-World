import type { ArtRect, UltraStarsKind, UltraStarsPlayback } from "@/lib/teloboros-ultra-stars";

/* The change into ウルトラ (owner, 2026-12-03: 「ウルトラへは宇宙の星々が集合する様な
   かっこいい壮大なエフェクトで」), for the hero's switch and the suit-up's: the
   stars' chunk (src/lib/teloboros-ultra-stars.ts) is fetched on the first
   change. The still tiers display the artwork without this motion. */

/** Whether the stars may play here (the site's terms). */
export function ultraStarsAllowed(environment: typeof globalThis = window) {
  return !(
    environment.matchMedia("(prefers-reduced-motion: reduce)").matches ||
    environment.matchMedia("(forced-colors: active)").matches ||
    environment.document.documentElement.dataset.worldEffects === "economy" ||
    environment.document.documentElement.hasAttribute("data-site-motion-disabled")
  );
}

export type UltraPlay = {
  kind: UltraStarsKind;
  figure: HTMLElement;
  fit: "contain" | "cover";
  positionY: number;
  natural: { readonly width: number; readonly height: number };
  target: string;
  core?: readonly [number, number];
  /** Keeps the star field inside this element's box (the suit-up's column). */
  within?: HTMLElement;
  swap: () => void;
  done?: () => void;
};

/** One field per change. Retiring before the chunk arrives must not start a stale burst. */
export function startUltraStars(play: UltraPlay): UltraStarsPlayback {
  let finished = false;
  let swapped = false;
  let playback: UltraStarsPlayback | null = null;
  const swap = () => {
    if (swapped) return;
    swapped = true;
    play.swap();
  };
  const finish = () => {
    if (finished) return;
    finished = true;
    swap();
    play.done?.();
  };
  void import("@/lib/teloboros-ultra-stars").then(
    (stars) => {
      if (finished) return;
      playback = stars.playUltraStars({
        kind: play.kind,
        figure: play.figure,
        target: play.target,
        core: play.core,
        within: play.within,
        rect: (out: ArtRect) => stars.fitRect(play.figure, play.natural, play.fit, play.positionY, out),
        swap,
        done: finish,
      });
    },
    finish,
  );
  return {
    stop: () => { if (playback) playback.stop(); else finish(); },
    retire: () => { if (playback) playback.retire(); else finish(); },
  };
}
