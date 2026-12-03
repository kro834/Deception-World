import { useEffect, useRef, useState } from "react";
import type { EntryPlayback } from "@/lib/entry-playback";
import { TELOBOROS_ENTRY_CALL_AT, teloborosEntryCallUnits, teloborosEntryMs, teloborosEntryProgress, TELOBOROS_ENTRY_END_MS, TELOBOROS_ENTRY_LIVE_WAIT_MS } from "@/lib/teloboros-entry";
import { TELOBOROS_RX_DRIVER_STANDIN, TELOBOROS_RX_FIGURE, TELOBOROS_RX_SIZE, TELOBOROS_RX_UNDERSUIT } from "@/lib/teloboros-rx-suit";
import { TRANSFORMATION_CALL } from "./teloboros-record";
import { prepareTeloborosEntryStyle } from "./teloboros-entry-style";
import type { TeloborosSurgeLayer } from "./teloboros-suit-surge";

/* S-Quasar — the entry suit-up under the route cover (owner,
   2026-12-03: 「レクソナンスサーガの装着をエスクエーサーにも適用して。…遷移アニメ
   ーションでは遅すぎます」). Rexonance's suit-up engine with S-Quasar's suit
   (src/lib/teloboros-rx-engine.ts), the page's own scene, on Rexonance's suit
   clock (src/lib/teloboros-entry.ts): the undersuit with the driver worn from
   the first frame, the core seeded, the skin over the body under the owner's
   five calls, the helmet, the seal and the light — マックス whole as the cover
   lifts, about 2.5 s after the press. The calls are the owner's, without the
   【】, one a beat. The full tier only; the gate skips it otherwise.

   S-Quasar's surge and crescendo (teloboros-suit-surge.ts, its own copy of
   Rexonance's) play over the engine on the same suit clock: the swarm, the
   debris, the scans and the locks on the cascade, the charge before the
   light and the completion on it. The cover lifts 120 ms after the light:
   as it does, the layer's two canvases fade out on the compositor (no
   frame of it is drawn under the reveal, where the destination renders, and
   nothing is left half lit). */

/** The layer's fade as the cover lifts (ms; the reveal is 360). */
const SURGE_FADE_MS = 240;
/** A layer that joins after the fire's first lick comes up over this long. */
const SURGE_LATE_MS = 90;
const SURGE_APPEAR_MS = 160;
/** The surge's rise once the engine is live (ms on the suit clock). */
const SURGE_RISE_MS = 240;

const CALL_LINES = TRANSFORMATION_CALL.map((call) => teloborosEntryCallUnits(call));

export function TeloborosEntrySequence({
  phase,
  playback,
}: {
  phase: "covering" | "revealing";
  playback: EntryPlayback;
}) {
  const layerRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const [styled, setStyled] = useState(false);

  useEffect(() => {
    const layer = layerRef.current;
    const host = hostRef.current;
    if (!layer || !host) return;
    let disposed = false;
    let dispose: (() => void) | null = null;
    let raf = 0;
    let shown = 0;
    let liveAt: number | null = null;
    let finishing = 0;
    let completed = false;
    let surge: TeloborosSurgeLayer | null = null;
    // The suit time at which the engine went live: until then only the
    // layer's fire is drawn (the engine prepares under the cover, and the
    // layer's canvases must not keep it waiting); the surge comes up after.
    let surgeFrom: number | null = null;
    const active = () => playback.state === "preparing" || playback.state === "playing";
    void prepareTeloborosEntryStyle().then((loaded) => {
      if (!disposed && loaded) setStyled(true);
    });
    void import("@/lib/teloboros-rx-engine").then(
      (engine) => {
        if (disposed || !active()) return;
        dispose = engine.mountTeloborosRxEngine(host, () => shown, window, { entry: true });
      },
      () => {
        if (!disposed) playback.fail();
      },
    );
    // The layer never holds the clock back (a touch's intent is only a
    // moment ahead of its press, so its chunk can still be on its way when
    // the cover is up): it is mounted on the first frame after the clock has
    // started and its chunk is in, so its set-up overlaps the play. Nothing
    // of it shows before the fire's first lick, 94 ms in; a layer that joins
    // later than that comes up over a few frames (opacity, on the
    // compositor), never as a pop.
    let layerModule: typeof import("./teloboros-suit-surge") | null = null;
    void import("./teloboros-suit-surge").then(
      (made) => {
        layerModule = made;
      },
      // (Without the layer the engine's own suit-up plays.)
      () => undefined,
    );
    // The driver is worn from the first frame: the clock waits (briefly)
    // until the undersuit and the driver stand-ins are decoded.
    let standins = false;
    const pictures = [...host.querySelectorAll<HTMLImageElement>(".rzn-under, .rzn-driver-standin")];
    const standinTimer = window.setTimeout(() => {
      standins = true;
    }, 1500);
    void Promise.all(pictures.map((picture) => picture.decode().catch(() => undefined))).then(() => {
      standins = true;
      window.clearTimeout(standinTimer);
    });
    const lines = [...layer.querySelectorAll<HTMLElement>(".tbe-line")];
    const chips = lines.map((line) => [...line.querySelectorAll<HTMLElement>(".tbe-chip")]);
    const frame = (now: number) => {
      raf = 0;
      if (disposed || !active()) return;
      if (host.dataset.rznLoad === "error") {
        playback.fail();
        return;
      }
      if (!standins) {
        raf = window.requestAnimationFrame(frame);
        return;
      }
      const elapsed = playback.frame(now);
      if (elapsed === null) return;
      if (layer.dataset.playback !== "playing") layer.dataset.playback = "playing";
      // The suit's clock runs from the first frame: the scan and the core's
      // seed play over the stand-ins (the undersuit, the driver worn) while
      // the engine, warmed ahead by the gate, joins. The build itself (from
      // the chant) never starts without it: the clock holds there until the
      // engine is live, and an engine that is not live in time gives way to
      // the finished figure.
      const live = host.dataset.rznState === "live" && host.dataset.rznDrawnAt !== undefined && !host.dataset.rznArming;
      const build = TELOBOROS_ENTRY_CALL_AT[2];
      if (live && liveAt === null) liveAt = Math.max(0, elapsed - build);
      if (liveAt === null && elapsed - build >= TELOBOROS_ENTRY_LIVE_WAIT_MS) {
        liveAt = elapsed - build;
        layer.dataset.fallback = "true";
      }
      const t = liveAt === null ? Math.min(elapsed, build) : elapsed - liveAt;
      shown = teloborosEntryProgress(t);
      if (layerModule && t > 0) {
        surge = layerModule.mountTeloborosSurge(host, {
          msAt: teloborosEntryMs,
          chargeMs: 300,
          pace: "entry",
          // (No pixel work under the cover: the lines made on intent, or none.)
          buildArt: false,
        });
        layerModule = null;
        if (t > SURGE_LATE_MS) surge?.appear(SURGE_APPEAR_MS);
      }
      host.dispatchEvent(new Event("rexonance:assembly-frame"));
      if (live && surgeFrom === null) surgeFrom = t;
      if (layer.dataset.fallback) surge?.clear();
      else surge?.draw(shown, t, surgeFrom === null ? 0 : Math.min(1, (t - surgeFrom) / SURGE_RISE_MS));
      let line = 0;
      TELOBOROS_ENTRY_CALL_AT.forEach((at, index) => {
        if (t >= at) line = index;
      });
      lines.forEach((element, index) => {
        element.dataset.cue = index === line ? "on" : index < line ? "done" : "";
        const units = chips[index];
        if (units.length < 2) return;
        // The chant's units light one by one through its beat.
        const from = TELOBOROS_ENTRY_CALL_AT[index];
        const to = TELOBOROS_ENTRY_CALL_AT[index + 1] ?? TELOBOROS_ENTRY_END_MS;
        const step = (to - from) / (units.length + 0.5);
        units.forEach((unit, unitIndex) => {
          if (t >= from + unitIndex * step) unit.dataset.cue = "on";
          else delete unit.dataset.cue;
        });
      });
      if (t < TELOBOROS_ENTRY_END_MS) {
        raf = window.requestAnimationFrame(frame);
        return;
      }
      // Give the engine the last frame and a paint before uncovering (two
      // frames on, as before the layer; it draws through them).
      finishing += 1;
      if (finishing < 3) {
        raf = window.requestAnimationFrame(frame);
        return;
      }
      layer.dataset.playback = "complete";
      completed = true;
      // The completion's light goes out with the cover.
      surge?.fade(SURGE_FADE_MS);
      playback.complete();
    };
    const visibility = () => {
      if (document.hidden) {
        playback.pause();
        if (raf) window.cancelAnimationFrame(raf);
        raf = 0;
      } else {
        playback.resume();
        if (!raf && !completed) raf = window.requestAnimationFrame(frame);
      }
    };
    document.addEventListener("visibilitychange", visibility);
    raf = window.requestAnimationFrame(frame);
    return () => {
      disposed = true;
      window.clearTimeout(standinTimer);
      if (raf) window.cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", visibility);
      surge?.dispose();
      surge = null;
      dispose?.();
    };
  }, [playback]);

  return (
    <div
      ref={layerRef}
      className={"tbe-entry is-" + phase}
      data-playback="preparing"
      data-styled={styled || undefined}
      aria-hidden="true"
      style={{ position: "absolute", inset: 0, backgroundColor: "#040b16" }}
    >
      <div ref={hostRef} className="tbe-engine" data-form="standard">
        <div className="rzn-frame">
          <canvas className="tbs-surge is-back" width={0} height={0} />
          <img className="tbe-figure" src={TELOBOROS_RX_FIGURE} alt="" width={TELOBOROS_RX_SIZE.width} height={TELOBOROS_RX_SIZE.height} decoding="async" />
          <img className="rzn-under" src={TELOBOROS_RX_UNDERSUIT} alt="" width={TELOBOROS_RX_SIZE.width} height={TELOBOROS_RX_SIZE.height} decoding="async" />
          <img className="rzn-driver-standin" src={TELOBOROS_RX_DRIVER_STANDIN} alt="" width={TELOBOROS_RX_SIZE.width} height={TELOBOROS_RX_SIZE.height} decoding="async" />
          <canvas className="rzn-canvas" width={0} height={0} />
          <canvas className="tbs-surge is-front" width={0} height={0} />
        </div>
      </div>
      <ol className="tbe-calls" lang="en">
        {CALL_LINES.map((units, index) => (
          <li key={index} className="tbe-line" data-chant={units.length > 1 || undefined}>
            {units.map((unit, unitIndex) => (
              <span key={unitIndex} className="tbe-chip">
                {unit}
              </span>
            ))}
          </li>
        ))}
      </ol>
    </div>
  );
}
