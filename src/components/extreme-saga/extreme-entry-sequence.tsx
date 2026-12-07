import { useEffect } from "react";
import type { EntryPlayback } from "@/lib/entry-playback";
import type { ExtremeEntrySurfaceRefs } from "./extreme-entry-stage";

/* EXTREME SAGA's entry suit-up (owner, 2026-11-11: 「エクスプリームに変身
   アニメーションを遷移アニメーションのみに追加して。ナノマシンではなく、細かい
   機械パーツが展開するシステム」): the route transition screen of an in-site
   navigation to /extreme-saga (load-gate.tsx, the "extreme" dive), as
   ILLUSIONCULUM's entry plays in its own.

   The page carries no suit-up of its own. The gate puts up the backdrop,
   canvas and pilot before loading this controller. The renderer
   (src/lib/extreme-suitup-engine.ts) and the owner's suit art
   (public/extreme-suitup-20261111/) are fetched only when this controller mounts, so
   no other route downloads them. Under the cover: the belt core ignites,
   small plates deploy out of the belt and lock along the body (chest,
   shoulders and arms, legs and boots, gauntlets), the glow lines trace on,
   the star gems flash, the helmet folds closed and the horns extend, the
   cape unfurls, one light sweep — then the gate reveals the page.

   Decorative (aria-hidden). The gate owns the tier (only "full" plays
   this; reduced motion and economy get its short calm shutter), the skip
   (its button and Escape) and the reveal. Preparation never spends the
   suit-up's clock; the gate waits for the playback, bounded by its
   watchdog. */

export function ExtremeEntrySequence({
  playback,
  canvasRef,
  pilotRef,
}: ExtremeEntrySurfaceRefs & { playback: EntryPlayback }) {
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let disposed = false;
    let dispose: (() => void) | null = null;
    let lit = false;
    void import("@/lib/extreme-suitup-engine")
      .then((engine) => {
        if (disposed) return;
        dispose = engine.mountExtremeSuitup(canvas, playback, {
          onFrame: () => {
            if (lit) return;
            lit = true;
            if (pilotRef.current) pilotRef.current.style.opacity = "0";
          },
        });
      })
      .catch(() => {
        if (!disposed) playback.fail();
      });
    return () => {
      disposed = true;
      dispose?.();
    };
  }, [canvasRef, pilotRef, playback]);
  return null;
}
