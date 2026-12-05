import { useEffect, useRef, type CSSProperties, type RefObject } from "react";
import {
  ILLUSIONCULUM_ENTRY_CALLS,
  ILLUSIONCULUM_ENTRY_CALL_TIMES,
  ILLUSIONCULUM_ENTRY_CLOCK,
  ILLUSIONCULUM_ENTRY_HOLD_MS,
  illusionculumEntryProgress,
} from "@/lib/illusionculum-entry";
import type { IllusionculumEntryPlayback } from "@/lib/illusionculum-entry-playback";
import { ILLUSIONCULUM_SUIT_FORMS } from "@/lib/illusionculum-suit";
import { releasePendingImage } from "@/lib/release-pending-images";
import {
  ILLUSIONCULUM_SUIT_DRIVER_STANDIN,
  ILLUSIONCULUM_SUIT_SIZE,
  ILLUSIONCULUM_SUIT_UNDERSUIT,
} from "@/lib/illusionculum-suit-tiny";

/* ILLUSIONCULUM SAGA's entry transformation: the route transition screen of
   an in-site navigation to /illusionculum-saga (load-gate.tsx, the
   "illusionculum" dive), as Rexonance's and FAR FROM's calls play in theirs.

   Under the cover, on one clock (styles-illusionculum-entry.css, the gate's
   ILLUSIONCULUM_ENTRY_TIMINGS): the gold sigil draws; the owner's four calls
   come in one after another; over the bare undersuit (the same wearer as
   Rexonance) the armour is generated from nanite cells away from the body
   (owner, 2026-10-23: 「ナノマシンで生成された装甲をしてから装着する方式」),
   then flies in and locks on — the scroll suit-up's own engine (below);
   the reactor surges and lights. Then the gate reveals the page.

   Decorative (aria-hidden); the gate owns the tier (only "full" plays this;
   economy and reduced motion get the gate's short calm shutter), the
   timing and the reveal. Preparation never consumes the assembly clock;
   the gate waits for completion, bounded by its watchdog. Runs once: no loop, no flash (the reactor's light is a small, slow glow). */

/* The engine's runway (owner, 2026-10-24: 「イリュージョンクルムの遷移アニメー
   ションでも、ナノマシン装着される様にして」): the same scene as #suitup — the
   Rexonance scroll engine with this suit (illusionculum-assembly-engine.ts),
   mounted on one full-screen layer whose progress the clock drives
   directly: the plates built by nanite cells off
   the body, then flown in and attached onto the undersuit, the driver on it
   from frame one. Inline styles: the gate is global. */
const SIZE = ILLUSIONCULUM_SUIT_SIZE;
const LAYER: CSSProperties = {
  position: "absolute",
  inset: 0,
  overflow: "hidden",
  pointerEvents: "none",
};
const RUNWAY: CSSProperties = { position: "relative", height: "100%" };
const FRAME: CSSProperties = { position: "absolute", inset: 0, height: "100%", overflow: "hidden" };
const FILL: CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%" };

/* The figure where the old stage stood (right of centre on wide screens,
   raised over the calls on phones and portrait tablets). */
const STAGING = `.ice-entry-engine::-webkit-scrollbar{display:none}
.ice-entry-engine .rzn-frame{--rzn-fig-x:.64;--rzn-fig-h:.84;--rzn-fig-b:.08}
.ice-entry-engine .rzn-suitup[data-rzn-state="live"]:not([data-rzn-arming]) .ice-entry-fig{visibility:hidden}
.ice-entry-engine .ice-entry-fig{position:absolute;left:calc(var(--rzn-fig-x) * 100% - 50%);bottom:calc(var(--rzn-fig-b) * 100%);width:100%;height:calc(var(--rzn-fig-h) * 100%);object-fit:contain;object-position:50% 100%}
@media (max-width:760px){.ice-entry-engine .rzn-frame{--rzn-fig-x:.5;--rzn-fig-h:.62;--rzn-fig-b:.25}}
@media (min-width:761px) and (max-width:1099.98px) and (orientation:portrait){.ice-entry-engine .rzn-frame{--rzn-fig-x:.5;--rzn-fig-h:.66;--rzn-fig-b:.22}}`;

function useEngineClock(
  runwayRef: RefObject<HTMLDivElement | null>,
  sceneRef: RefObject<HTMLDivElement | null>,
  playback: IllusionculumEntryPlayback,
) {
  useEffect(() => {
    const runway = runwayRef.current;
    if (!runway) return;
    let disposed = false;
    let dispose: (() => void) | null = null;
    let raf = 0;
    let progress = 0;
    const ultra = playback.form === "ultra" || playback.form === "ultraMore";
    let moreReady = playback.form !== "more";
    const more = moreReady ? null : new Image();
    if (more) {
      more.src = ILLUSIONCULUM_SUIT_FORMS.more;
      void more.decode().then(
        () => { moreReady = true; },
        () => { if (!disposed) playback.fail(); },
      );
    }
    const scene = sceneRef.current;
    // CSS stays at frame zero while the engine prepares. Start every finite
    // decoration once, on the renderer's clock, without per-frame DOM writes.
    const decorations = scene?.getAnimations({ subtree: true }) ?? [];
    for (const animation of decorations) animation.pause();
    const settled = () => playback.state !== "preparing" && playback.state !== "playing";
    void import("@/lib/illusionculum-assembly-engine")
      .then((module) => {
        if (disposed || settled()) return;
        dispose = module.mountIllusionculumAssemblyEngine(runway, window, {
          entry: true,
          progress: () => progress,
        });
      })
      .catch(() => {
        if (!disposed) playback.fail();
      });
    const [baseEnd, baseProgress] = ILLUSIONCULUM_ENTRY_CLOCK[ILLUSIONCULUM_ENTRY_CLOCK.length - 1];
    const tail = playback.form === "standard" ? 0 : 520;
    const drawnEnd = tail ? 1 : baseProgress;
    let playing = false;
    const frame = (now: number) => {
      raf = 0;
      if (disposed) return;
      if (runway.dataset.rznLoad === "error" || runway.dataset.rznFormLoad === "error") playback.fail();
      if (runway.dataset.rznLoad === "static") playback.skip();
      if (settled()) {
        dispose?.();
        dispose = null;
        return;
      }
      // No elapsed time is consumed by decoding or preparation. The gate
      // waits for complete (or the playback's bounded failure/explicit skip).
      if (runway.dataset.rznLoad !== "ready" || !moreReady || (ultra && runway.dataset.rznFormLoad !== "ready")) {
        raf = window.requestAnimationFrame(tick);
        return;
      }
      const elapsed = playback.frame(now);
      if (elapsed === null) return;
      if (!playing) {
        playing = true;
        for (const animation of decorations) {
          animation.play();
          animation.startTime = now;
        }
      }
      progress = tail && elapsed > baseEnd
        ? baseProgress + (drawnEnd - baseProgress) * Math.min(1, (elapsed - baseEnd) / tail)
        : illusionculumEntryProgress(elapsed);
      runway.dispatchEvent(new Event("rexonance:assembly-frame"));
      const formReady = playback.form === "standard" || runway.dataset.rznFormLoad === "ready";
      const drawn = Number(runway.dataset.rznDrawnAt) >= drawnEnd - 0.001;
      if (formReady && drawn && elapsed >= baseEnd + tail + ILLUSIONCULUM_ENTRY_HOLD_MS) playback.complete();
      else raf = window.requestAnimationFrame(tick);
    };
    // A frame that throws (the engine's progress hook or the decorations')
    // must never hold the cover until the watchdog: the entry gives way and
    // the cover lifts at once (as the S-Quasar entry does).
    const tick = (now: number) => {
      try {
        frame(now);
      } catch {
        raf = 0;
        if (disposed) return;
        playback.fail();
        // No next frame comes to release the engine, as a settled one would.
        try {
          dispose?.();
        } catch {
          // (Its own cleanup failed; the unmount tries nothing further.)
        }
        dispose = null;
      }
    };
    raf = window.requestAnimationFrame(tick);
    return () => {
      disposed = true;
      if (raf) window.cancelAnimationFrame(raf);
      if (more) releasePendingImage(more);
      dispose?.();
    };
  }, [runwayRef, sceneRef, playback]);
}

export function IllusionculumEntrySequence({
  phase,
  playback,
}: {
  phase: "covering" | "revealing";
  playback: IllusionculumEntryPlayback;
}) {
  const runwayRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<HTMLDivElement | null>(null);
  useEngineClock(runwayRef, sceneRef, playback);
  return (
    <div
      ref={sceneRef}
      className="ice-entry"
      data-clock="shared"
      data-phase={phase}
      aria-hidden="true"
    >
      <span className="ice-entry-ground" />
      {/* Far cells, drifting behind the figure (the depth's back plane). */}
      <span className="ice-entry-far" aria-hidden="true" />
      <svg className="ice-entry-sigil" viewBox="0 0 400 400">
        <circle cx="200" cy="200" r="190" pathLength="1" />
        <circle cx="200" cy="200" r="132" pathLength="1" />
        <path d="M200 10 L364 295 L36 295 Z" pathLength="1" />
        <path d="M200 390 L36 105 L364 105 Z" pathLength="1" />
      </svg>
      <div className="ice-entry-engine" style={LAYER}>
        <style>{STAGING}</style>
        <div ref={runwayRef} className="rzn-suitup" data-form={playback.form} style={RUNWAY}>
          <div className="rzn-frame" style={FRAME}>
            <img
              className="rzn-under ice-entry-fig"
              src={ILLUSIONCULUM_SUIT_UNDERSUIT}
              alt=""
              width={SIZE.width}
              height={SIZE.height}
            />
            {/* The driver, on the undersuit from the first frame (owner). */}
            <img
              className="rzn-driver-standin ice-entry-fig"
              src={ILLUSIONCULUM_SUIT_DRIVER_STANDIN}
              alt=""
              width={SIZE.width}
              height={SIZE.height}
            />
            <canvas className="rzn-canvas" width={0} height={0} style={FILL} />
          </div>
        </div>
      </div>
      <div className="ice-entry-stage">
        <div className="ice-entry-figure">
          {/* The reactor's ice surge and its core, over the engine's figure. */}
          <span className="ice-entry-surge" />
          <span className="ice-entry-core" />
        </div>
      </div>
      {/* The calls, one at a time, large and centred under the figure (as
          Rexonance's entry stages them); a chant's units light in turn. */}
      <ol className="ice-entry-calls">
        {ILLUSIONCULUM_ENTRY_CALLS.map((call, index) => {
          const units = call.match(/[^！]+！/g) ?? [call];
          return (
            <li
              key={call}
              style={
                {
                  "--ice-call-start": `${ILLUSIONCULUM_ENTRY_CALL_TIMES[index].start}ms`,
                  "--ice-call-hold": `${ILLUSIONCULUM_ENTRY_CALL_TIMES[index].hold}ms`,
                  "--ice-unit-step": `${ILLUSIONCULUM_ENTRY_CALL_TIMES[index].unit}ms`,
                } as CSSProperties
              }
              data-last={index === ILLUSIONCULUM_ENTRY_CALLS.length - 1 || undefined}
            >
              {units.map((unit, k) => (
                <span key={k} style={{ ["--ice-unit" as string]: k }}>
                  {unit}
                </span>
              ))}
            </li>
          );
        })}
      </ol>
      {/* The frame: corner ticks, the scan line down the undersuit, and the
          lock's ring at the reactor once the suit is whole. */}
      {/* The orbit plane, tilted, the orbs' path round the figure. */}
      <span className="ice-entry-orbit" />
      <span className="ice-entry-frame" />
      <span className="ice-entry-scan" />
      <span className="ice-entry-lock" />
    </div>
  );
}
