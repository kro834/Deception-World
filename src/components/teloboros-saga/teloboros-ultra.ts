import { useEffect, useMemo, useRef } from "react";
import type { ArtRect, UltraStarsKind } from "@/lib/teloboros-ultra-stars";

/* The change into ウルトラ (owner, 2026-12-03: 「ウルトラへは宇宙の星々が集合する様な
   かっこいい壮大なエフェクトで」), for the hero's switch and the suit-up's: the
   stars' chunk (src/lib/teloboros-ultra-stars.ts) is fetched on the first
   change. The still tiers (reduced motion, forced colours, explicit economy)
   crossfade quietly instead. */

/** Whether the stars may play here (the site's terms). */
export function ultraStarsAllowed(environment: typeof globalThis = window) {
  return !(
    environment.matchMedia("(prefers-reduced-motion: reduce)").matches ||
    environment.matchMedia("(forced-colors: active)").matches ||
    environment.document.documentElement.dataset.worldEffects === "economy"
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
};

/** Starts one change; returns its stopper (stopping finishes it: the swap
 * is made). Only one plays at a time per caller. */
export function startUltraStars(play: UltraPlay): () => void {
  let cancelled = false;
  let swapped = false;
  let finish: (() => void) | null = null;
  const swap = () => {
    if (swapped) return;
    swapped = true;
    play.swap();
  };
  void import("@/lib/teloboros-ultra-stars").then(
    (stars) => {
      if (cancelled) return;
      finish = stars.playUltraStars({
        kind: play.kind,
        figure: play.figure,
        target: play.target,
        core: play.core,
        within: play.within,
        rect: (out: ArtRect) => stars.fitRect(play.figure, play.natural, play.fit, play.positionY, out),
        swap,
      });
    },
    swap,
  );
  return () => {
    cancelled = true;
    if (finish) finish();
    else swap();
  };
}

export function useUltraStars() {
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  return useMemo(
    () => ({
      play(play: UltraPlay) {
        stop.current?.();
        stop.current = startUltraStars(play);
      },
      stop() {
        stop.current?.();
        stop.current = null;
      },
    }),
    [],
  );
}

/** A quiet crossfade for an <img> whose source changes: a copy of the old
 * picture over it fades out (opacity only), then goes. */
export function crossfadeImage(image: HTMLImageElement, change: () => void, ms = 320) {
  const parent = image.parentElement;
  if (!parent || !image.complete || !image.naturalWidth) {
    change();
    return;
  }
  const ghost = image.cloneNode(false) as HTMLImageElement;
  ghost.removeAttribute("id");
  ghost.alt = "";
  ghost.setAttribute("aria-hidden", "true");
  ghost.classList.add("tb-ghost");
  ghost.style.opacity = "1";
  ghost.style.transition = `opacity ${ms}ms ease`;
  ghost.style.pointerEvents = "none";
  image.after(ghost);
  change();
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      ghost.style.opacity = "0";
    });
  });
  window.setTimeout(() => ghost.remove(), ms + 80);
}
