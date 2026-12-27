import { useEffect, useRef, type CSSProperties } from "react";
import { importWithRetry } from "@/lib/chunk-retry.js";
import { UNITAS_DRIVER } from "@/lib/meta-unitas-driver-assets.js";
import { UNITAS_TINY } from "@/lib/meta-unitas-driver-tiny";
import { META_UNITAS_CALL_LINES } from "@/lib/meta-unitas-assembly";
import { mountMetaUnitasBoost } from "@/lib/meta-unitas-boost";
import {
  createMetaUnitasCallClock,
  META_UNITAS_CALL_AT as CALL_AT,
  META_UNITAS_ENTRY_DURATION_MS,
  type MetaUnitasEntryPlayback,
} from "@/lib/meta-unitas-entry-playback";
import {
  META_UNITAS_RX_UNDERSUIT_TINY,
} from "@/lib/meta-unitas-rx-suit-tiny";
import {
  META_UNITAS_RX_SIZE,
  META_UNITAS_RX_UNDERSUIT,
} from "@/lib/meta-unitas-rx-suit";

/* META UNITAS SAGA — the entry transformation (2026-10-23; owner: 「メタ・
   ウニタスはレクソナンスと同じ装着です」), played by the route transition
   screen (load-gate.tsx) under its cover. The same scene as #suitup: the
   Rexonance scroll engine with Meta Unitas' suit (meta-unitas-rx-engine.ts),
   mounted on a runway inside this layer, whose own scroll the clock drives —
   the undersuit scanned, the fire, the nanites landing plate by plate, the
   seal, the light, the helix and the eyes in pixel squares: ミドル complete as
   the cover lifts. The full tier only. Styles are inline: the gate is global
   and this page's sheets are not loaded on the departure page. */

const LAYER: CSSProperties = {
  position: "fixed",
  inset: 0,
  zIndex: 2,
  overflowX: "hidden",
  overflowY: "scroll",
  scrollbarWidth: "none",
  background:
    "radial-gradient(44% 56% at 50% 52%, rgb(55 198 192 / 14%), transparent 70%), linear-gradient(180deg, #02070a, #03080c 70%, #020507)",
  transition: "opacity 0.5s ease",
  pointerEvents: "none",
};
const RUNWAY: CSSProperties = { position: "relative", height: "600vh" };
const FRAME: CSSProperties = {
  position: "sticky",
  top: 0,
  height: "100vh",
  overflow: "hidden",
};
const FILL: CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%" };

/* The entry's staging (the Rexonance entry's grammar, in Meta Unitas'
   light): the figure stands right of centre in a halo of thin orbits; each
   call takes the stage alone at the left, set large, and gives way to the
   next; the chant's four SA-GA！DEUS！ light one by one. Phones stack the
   call over the figure. Opacity and transforms only. */
const STAGING = `.mus-entry::-webkit-scrollbar{display:none}
.mus-entry[data-playback="preparing"] .mus-entry-scan{animation-play-state:paused}
.mus-entry .mus-entry-loading{position:absolute;left:20px;right:20px;bottom:9%;margin:0;text-align:center;font:14px/1.6 sans-serif;color:#c3dedc}
.mus-entry:not([data-playback="preparing"]) .mus-entry-loading{display:none}
.mus-entry .mus-entry-scan{position:absolute;left:calc((var(--rzn-fig-x) - .2) * 100%);width:40%;height:2px;top:8%;background:linear-gradient(90deg,transparent,rgb(70 206 200 / .9),transparent);box-shadow:0 0 14px rgb(70 206 200 / .7);animation:mus-entry-scan 1s cubic-bezier(.4,0,.2,1) both}
@keyframes mus-entry-scan{from{transform:translateY(0);opacity:0}15%{opacity:1}to{transform:translateY(78vh);opacity:0}}
.mus-entry .mus-entry-line:first-child{animation:mus-entry-first .35s ease-out backwards}
@keyframes mus-entry-first{from{opacity:0;transform:translateY(-36%)}to{opacity:1;transform:translateY(-50%)}}
@media (prefers-reduced-motion:reduce){.mus-entry *{animation:none!important}}
.mus-entry .rzn-frame{--rzn-fig-x:.7;--rzn-fig-h:.86;--rzn-fig-b:.05}
.mus-entry .mus-entry-fig{position:absolute;left:calc((var(--rzn-fig-x) - .46) * 100%);bottom:5%;width:92%;height:86%;object-fit:contain;object-position:50% 100%}
.mus-entry [data-form="ultra"] .rzn-driver-standin{filter:grayscale(1) brightness(1.16) drop-shadow(0 0 5px #dceaff)}
.mus-entry .rzn-suitup[data-rzn-state="live"]:not([data-rzn-arming]) .mus-entry-fig{visibility:hidden}
.mus-entry .mus-entry-orbit{position:absolute;left:calc(var(--rzn-fig-x) * 100%);top:50%;width:min(110vh,90vw);aspect-ratio:1;border:1px solid rgb(255 154 74 / 18%);border-radius:50%;transform:translate(-50%,-50%) rotate(-12deg) scaleY(.38)}
.mus-entry .mus-entry-orbit.is-b{width:min(78vh,70vw);border-color:rgb(55 198 192 / 20%);transform:translate(-50%,-56%) rotate(18deg) scaleY(.52)}
.mus-entry .mus-entry-orbit.is-c{width:min(94vh,82vw);border:1px dashed rgb(233 239 242 / 16%);border-radius:50%;transform:translate(-50%,-52%) rotate(34deg) scaleY(.46)}
.mus-entry .mus-entry-telemetry{position:absolute;inset:16px;pointer-events:none;border:1px solid rgb(55 198 192 / 14%);box-shadow:inset 0 0 40px rgb(55 198 192 / 6%)}
.mus-entry .mus-entry-calls{position:absolute;left:clamp(24px,6vw,96px);top:50%;width:min(40vw,600px);height:0;margin:0;padding:0;list-style:none}
.mus-entry .rzn-line{position:absolute;left:0;top:0;transform:translateY(-40%);display:flex;flex-wrap:wrap;gap:0 .32em;font:640 clamp(32px,4.4vw,84px)/1.06 "Rexonance Forge","Helvetica Neue",Arial,sans-serif;letter-spacing:.01em;color:#f4f8fa;opacity:0;transition:opacity .28s ease,transform .5s cubic-bezier(.2,.7,.1,1)}
.mus-entry .rzn-line[data-chant]{flex-direction:column;font-size:clamp(30px,4.4vw,76px)}
.mus-entry .rzn-line:not([data-chant]) .rzn-chip{display:flex;flex-direction:column}
.mus-entry .rzn-chip>span{white-space:nowrap}
.mus-entry .rzn-line[data-cue="on"]{opacity:1;transform:translateY(-50%);transition-delay:.12s}
.mus-entry .rzn-line[data-cue="done"]{opacity:0;transform:translateY(-62%);transition-duration:.16s,.3s}
.mus-entry .rzn-line:last-child[data-cue="on"]{opacity:1;transform:translateY(-50%)}
.mus-entry .rzn-chip{background:linear-gradient(100deg,#fff 10%,#ffc98f 55%,#ff9a4a);-webkit-background-clip:text;background-clip:text;color:transparent}
.mus-entry .rzn-line[data-chant] .rzn-chip{opacity:.22;transition:opacity .2s ease}
.mus-entry .rzn-line[data-chant] .rzn-chip[data-cue]{opacity:1}
.mus-entry .rzn-line:last-child .rzn-chip{background:linear-gradient(100deg,#fff,#9ff0ea 60%,#37c6c0);-webkit-background-clip:text;background-clip:text}
@media (max-width:760px),(orientation:portrait){
.mus-entry .rzn-frame{--rzn-fig-x:.5;--rzn-fig-h:.6;--rzn-fig-b:.3}
.mus-entry .mus-entry-fig{bottom:30%;height:60%}
.mus-entry .mus-entry-calls{left:20px;right:20px;top:auto;bottom:16%;width:auto}
.mus-entry .rzn-line{left:0;right:0;justify-content:center;text-align:center;transform:translateY(-20%);font-size:clamp(30px,8.4vw,72px)}
.mus-entry .rzn-line[data-cue="on"],.mus-entry .rzn-line:last-child[data-cue="on"]{transform:translateY(-50%)}
.mus-entry .rzn-line[data-chant]{align-items:center;font-size:clamp(22px,6vw,52px)}
.mus-entry .rzn-line:not([data-chant]) .rzn-chip{align-items:center}}`;

/** The entry's clock (owner, 2026-10-24: 「装着が駆け足すぎる」), set to the
 * Rexonance entry's pacing: the scan, the fire, each part's landing a call's
 * stage long, the bits and the head, the seal and the light — [ms, p] keys
 * along the engine's scroll beats (ASSEMBLY_BEATS). */
const CLOCK: readonly (readonly [number, number])[] = [
  [0, 0],
  [284, 0.07],
  [673, 0.16],
  [1032, 0.275],
  [1391, 0.39],
  [1750, 0.505],
  [2110, 0.62],
  [2558, 0.85],
  [2917, 0.95],
];
/** The calls on the same clock (ms), one stage each; the chant's four
 * units light one by one (Rexonance's entry staging). The owner's canon of
 * 2026-11-23 has four lines (the old third, 【DIVINEST！RIDER！】, is gone):
 * the scan and the motes keep their stages, the chant and the last call
 * keep the beats they had on the clock (1384 and 2468), so every plate lands
 * under the same words as before and only the text beats moved. The last
 * call's four 【META UNITAS！】 light a little quicker than the chant's (the
 * clock ends at 3090 ms). */
const CHANT_STEP = 250;
const FINAL_STEP = 150;
/** The plates' shortest run once the engine is live (ms). */
const ASSEMBLY_MIN_MS = 2000;
const progressAt = (ms: number) => {
  for (let i = 1; i < CLOCK.length; i += 1) {
    const [t1, p1] = CLOCK[i];
    const [t0, p0] = CLOCK[i - 1];
    if (ms <= t1) return p0 + ((p1 - p0) * (ms - t0)) / (t1 - t0);
  }
  return CLOCK[CLOCK.length - 1][1];
};

export function MetaUnitasEntrySequence({
  phase,
  playback,
}: {
  phase: "covering" | "revealing";
  playback: MetaUnitasEntryPlayback;
  tier?: "full" | "calm" | "reduced";
}) {
  const layerRef = useRef<HTMLDivElement | null>(null);
  const runwayRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const layer = layerRef.current;
    const runway = runwayRef.current;
    if (!layer || !runway) return;
    let disposed = false;
    let dispose: (() => void) | null = null;
    let raf = 0;
    let progress = 0;
    const direct = playback.form === "ultra";
    layer.dataset.playback = "preparing";
    const motion = window.matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active)");
    const preference = () => {
      if (motion.matches || document.documentElement.dataset.worldEffects === "economy")
        playback.skip();
    };
    const preferences = new MutationObserver(preference);
    preferences.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-world-effects"],
    });
    motion.addEventListener("change", preference);
    preference();
    const lines = [...layer.querySelectorAll<HTMLElement>(".mus-entry-calls > li")];
    const chantChips = [
      ...layer.querySelectorAll<HTMLElement>(".mus-entry-calls > li[data-chant]"),
    ].map((line) => [...line.querySelectorAll<HTMLElement>(".rzn-chip")]);
    // Owner (2026-10-24): the transformation moves from the cover's first
    // frame; the engine (warmed ahead by the gate) joins the running clock
    // as soon as it is in, and completion waits for it.
    const settled = () => playback.state !== "preparing" && playback.state !== "playing";
    // The nanite boost (meta-unitas-boost.ts): the swarm streams in from
    // the first frame, then follows the engine's beats.
    const disposeBoost = direct ? () => {} : mountMetaUnitasBoost(runway, window, { entry: true });
    // A failed engine chunk stays failed under its URL (a prefetch that
    // dropped, or an earlier entry): retried under a fresh one, briefly; the
    // playback's watchdog still bounds the cover (chunk-retry.js).
    void importWithRetry(() => import("@/lib/meta-unitas-rx-engine"), {
      attempts: 3,
      delays: [250, 900],
      timeoutMs: 8000,
      isCancelled: () => disposed || settled(),
    })
      .then((module) => {
        if (disposed || settled()) return;
        dispose = module.mountMetaUnitasAssemblyEngine(runway, window, {
          eager: true,
          ...(direct ? { progress: () => progress } : {}),
        });
      })
      .catch(() => {
        if (!disposed) playback.fail();
      });
    const callTime = createMetaUnitasCallClock();
    let finishing = false;
    let liveAt: number | null = null;
    const frame = (now: number) => {
      raf = 0;
      if (disposed || settled()) return;
      if (runway.dataset.rznLoad === "error") playback.fail();
      if (runway.dataset.rznLoad === "static") playback.skip();
      if (direct && runway.dataset.rznFormLoad === "error") playback.fail();
      if (settled()) return;
      if (direct && runway.dataset.rznFormLoad !== "ready") {
        raf = window.requestAnimationFrame(tick);
        return;
      }
      const elapsed = playback.frame(now);
      if (elapsed === null) return;
      if (layer.dataset.playback !== "playing") layer.dataset.playback = "playing";
      const t = callTime(elapsed);
      let line = 0;
      CALL_AT.forEach((at, index) => {
        if (t >= at) line = index;
      });
      lines.forEach((element, index) => {
        element.dataset.cue = index === line ? "on" : index < line ? "done" : "";
      });
      chantChips.forEach((chips, row) => {
        const at = CALL_AT[row + 2];
        const step = row === 0 ? CHANT_STEP : FINAL_STEP;
        chips.forEach((chip, index) => {
          if (t >= at + index * step) chip.dataset.cue = "on";
          else delete chip.dataset.cue;
        });
      });
      // The live engine has removed its stand-in and painted its canvas.
      const ready = runway.dataset.rznState === "live" && !runway.dataset.rznArming;
      // Owner (2026-10-24): the whole assembly is seen. The plates' clock
      // starts when the engine goes live (the calls and the scan run from
      // frame 1); a late engine gets at least ASSEMBLY_MIN_MS, so the scene
      // ends at max(3.09 s, live + 2.0 s) — Rexonance's pacing when warm.
      if (ready && liveAt === null) liveAt = elapsed;
      const end =
        liveAt === null
          ? Infinity
          : Math.max(META_UNITAS_ENTRY_DURATION_MS, liveAt + ASSEMBLY_MIN_MS);
      const p =
        liveAt === null
          ? 0
          : progressAt(
              Math.min(
                META_UNITAS_ENTRY_DURATION_MS,
                ((elapsed - liveAt) * META_UNITAS_ENTRY_DURATION_MS) / (end - liveAt),
              ),
            );
      if (direct) {
        progress = p;
        runway.dispatchEvent(new Event("rexonance:assembly-frame"));
      } else {
        const travel = runway.offsetHeight - layer.clientHeight;
        layer.scrollTop = Math.round(travel * p);
        window.dispatchEvent(new Event("scroll"));
      }
      if (elapsed < end || finishing) {
        // Past the clock without the engine: hold the last beat under the
        // cover (never cut short) until it joins or the watchdog fails.
        if (!finishing) raf = window.requestAnimationFrame(tick);
        return;
      }
      if (t < META_UNITAS_ENTRY_DURATION_MS) {
        raf = window.requestAnimationFrame(tick);
        return;
      }
      finishing = true;
      // Give the engine the scroll frame and a paint before uncovering.
      raf = window.requestAnimationFrame(() => {
        raf = window.requestAnimationFrame(() => {
          if (disposed) return;
          layer.dataset.playback = "complete";
          playback.complete();
        });
      });
    };
    // A frame that throws (the engine's scroll listeners run inside it)
    // must never hold the cover until the watchdog: the entry gives way and
    // the cover lifts at once (as the S-Quasar entry does).
    const tick = (now: number) => {
      try {
        frame(now);
      } catch {
        raf = 0;
        if (!disposed) playback.fail();
      }
    };
    raf = window.requestAnimationFrame(tick);
    return () => {
      disposed = true;
      if (raf) window.cancelAnimationFrame(raf);
      preferences.disconnect();
      motion.removeEventListener("change", preference);
      disposeBoost();
      dispose?.();
    };
  }, [playback]);
  return (
    <div
      ref={layerRef}
      className="mus-entry"
      data-playback="preparing"
      aria-hidden="true"
      style={{ ...LAYER, opacity: phase === "revealing" ? 0 : 1 }}
    >
      <style>{STAGING}</style>
      <div ref={runwayRef} className="rzn-suitup" data-form={playback.form === "middle" ? "standard" : playback.form} style={RUNWAY}>
        <div className="rzn-frame" style={FRAME}>
          <img
            className="rzn-under mus-entry-fig"
            style={{
              background: `url(${META_UNITAS_RX_UNDERSUIT_TINY}) 50% 100% / contain no-repeat`,
            }}
            src={META_UNITAS_RX_UNDERSUIT}
            alt=""
            width={META_UNITAS_RX_SIZE.width}
            height={META_UNITAS_RX_SIZE.height}
          />
          <img
            className="rzn-driver-standin mus-entry-fig"
            style={{
              background: `url(${UNITAS_TINY}) 50% 100% / contain no-repeat`,
            }}
            src={UNITAS_DRIVER}
            alt=""
            width={META_UNITAS_RX_SIZE.width}
            height={META_UNITAS_RX_SIZE.height}
          />
          <i className="mus-entry-scan" />
          <canvas className="rzn-canvas" width={0} height={0} style={FILL} />
          <i className="mus-entry-orbit" />
          <i className="mus-entry-orbit is-b" />
          <i className="mus-entry-orbit is-c" />
          <i className="mus-entry-telemetry" />
          <p className="mus-entry-loading">変身演出を準備しています</p>
          <ol className="rzn-lines mus-entry-calls">
            {META_UNITAS_CALL_LINES.map((units, index) => (
              <li
                key={index}
                className="rzn-line mus-entry-line"
                data-chant={units.length > 1 || undefined}
              >
                {units.map((unit, unitIndex) => (
                  <span key={`${unit}-${unitIndex}`} className="rzn-chip">
                    {(units.length > 1
                      ? [
                          `${unitIndex === 0 ? "【" : ""}${unit}${unitIndex === units.length - 1 ? "】" : ""}`,
                        ]
                      : (`【${unit}】`.match(/[^！]+！+】?|[^！]+$/g) ?? [unit])
                    ).map((part, partIndex) => (
                      <span key={partIndex}>{part}</span>
                    ))}
                  </span>
                ))}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}
