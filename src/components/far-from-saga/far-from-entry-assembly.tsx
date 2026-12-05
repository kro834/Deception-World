import { useEffect, useRef } from "react";
import type { CSSProperties } from "react";
import type { FarFromStageKey } from "@/lib/far-from-saga-artwork";
import { FAR_FROM_SUIT_DRIVER_STANDIN, FAR_FROM_SUIT_SIZE, FAR_FROM_SUIT_UNDERSUIT } from "@/lib/far-from-suit";
import { farFromEntryAssemblyProgress, farFromEntryFallbackArt, farFromEntryForm } from "@/lib/far-from-entry-stage";

/** Runs the page's scroll assembly in the call's clock and keeps its painted form as fallback. */
export function FarFromEntryAssembly({ stage, enabled, onReady }: { stage: FarFromStageKey; enabled: boolean; onReady: () => void }) {
  const runwayRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const runway = runwayRef.current;
    if (!enabled || !runway) return;
    let dispose: (() => void) | undefined;
    let tickFrame = 0;
    let dead = false;
    let readinessReported = false;
    let abandoned = false;
    const reportReady = () => {
      if (readinessReported || dead) return;
      readinessReported = true;
      onReady();
    };
    const showFinishedFallback = () => {
      if (dead) return;
      abandoned = true;
      dispose?.();
      dispose = undefined;
      if (tickFrame) cancelAnimationFrame(tickFrame);
      tickFrame = 0;
      observer.disconnect();
      runway.dataset.entryFallback = "true";
      window.clearTimeout(readyTimeout);
      reportReady();
    };
    const readyTimeout = window.setTimeout(() => {
      showFinishedFallback();
    }, 1800);
    const readyIfComplete = () => {
      if (runway.dataset.rznFormLoad === "error") {
        showFinishedFallback();
        return;
      }
      const drawn = Number(runway.dataset.rznDrawnAt);
      const formReady = runway.dataset.rznFormLoad === "ready";
      if (formReady && Number.isFinite(drawn) && drawn <= 0.001) {
        runway.dataset.entryPainted = "true";
        observer.disconnect();
        window.clearTimeout(readyTimeout);
        reportReady();
      }
    };
    const observer = new MutationObserver(readyIfComplete);
    observer.observe(runway, {
      attributes: true,
      attributeFilter: ["data-rzn-drawn-at", "data-rzn-form-load"],
    });
    const meter = runway.closest(".rx-call-sequence")?.querySelector<HTMLElement>(".rx-call-meter > i");
    const configProgress = () => {
      const animation = meter?.getAnimations?.()[0];
      return farFromEntryAssemblyProgress(typeof animation?.currentTime === "number" ? animation.currentTime : 0);
    };
    void Promise.all([
      import("@/lib/far-from-assembly-engine"),
      import("@/lib/rexonance-resonance.js"),
    ]).then(([farFrom, resonance]) => {
      if (dead || abandoned) return;
      const config = farFrom.farFromAssemblyConfig();
      config.eager = true;
      config.field = false;
      config.directProgress = true;
      config.progress = configProgress;
      dispose = resonance.mountRexonanceAssembly(runway, config);
      if (!runway.querySelector("canvas.rzn-canvas")) {
        showFinishedFallback();
        return;
      }
      const tick = () => {
        if (dead || abandoned) return;
        runway.dispatchEvent(new Event("rexonance:assembly-frame"));
        tickFrame = requestAnimationFrame(tick);
      };
      tickFrame = requestAnimationFrame(tick);
      readyIfComplete();
    }).catch(showFinishedFallback);
    return () => {
      dead = true;
      window.clearTimeout(readyTimeout);
      observer.disconnect();
      cancelAnimationFrame(tickFrame);
      dispose?.();
    };
  }, [enabled, onReady]);

  const form = farFromEntryForm(stage);
  return (
    <div
      ref={runwayRef}
      className="rzn-suitup ffe-assembly"
      data-form={form}
      data-entry-stage={stage}
      style={{ "--rzn-aspect": `${FAR_FROM_SUIT_SIZE.width} / ${FAR_FROM_SUIT_SIZE.height}` } as CSSProperties}
      aria-hidden="true"
    >
      <div className="rzn-frame">
        <img className="rzn-still" src={farFromEntryFallbackArt(stage)} alt="" width={FAR_FROM_SUIT_SIZE.width} height={FAR_FROM_SUIT_SIZE.height} />
        <img className="rzn-under" src={FAR_FROM_SUIT_UNDERSUIT} alt="" width={FAR_FROM_SUIT_SIZE.width} height={FAR_FROM_SUIT_SIZE.height} />
        <img className="rzn-driver-standin" src={FAR_FROM_SUIT_DRIVER_STANDIN} alt="" width={FAR_FROM_SUIT_SIZE.width} height={FAR_FROM_SUIT_SIZE.height} />
        <canvas className="rzn-canvas" width={0} height={0} />
      </div>
    </div>
  );
}
