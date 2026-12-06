import { useEffect, useRef, useState } from "react";
import type { TeloborosEntryPlayback } from "@/lib/teloboros-form-selection";
import {
  layoutTeloborosRing,
  TELOBOROS_ENTRY_CALL_AT,
  TELOBOROS_ENTRY_END_MS,
  TELOBOROS_ENTRY_FLOW,
  TELOBOROS_ENTRY_JET,
  TELOBOROS_ENTRY_LIVE_WAIT_MS,
  teloborosEntryCallUnits,
  teloborosEntryMs,
  teloborosEntryPlane,
  teloborosEntryProgress,
  teloborosEntryStations,
} from "@/lib/teloboros-entry";
import { TELOBOROS_STAGE_BITS, TELOBOROS_STAGE_REACH, teloborosEntryAdvance, teloborosEntryStageArt } from "@/lib/teloboros-entry-stage";
import { TELOBOROS_RX_DRIVER_STANDIN, TELOBOROS_RX_FIGURE, TELOBOROS_RX_FORMS, TELOBOROS_RX_SIZE, TELOBOROS_RX_UNDERSUIT } from "@/lib/teloboros-rx-suit";
import { TRANSFORMATION_CALL } from "./teloboros-record";
import { prepareTeloborosEntryStyle, teloborosEntryStyleReady } from "./teloboros-entry-style";
import { TeloborosEntryStandIn } from "./teloboros-entry-still";
import type { TeloborosSurgeLayer } from "./teloboros-suit-surge";

/* S-Quasar — the entry suit-up under the route cover (owner,
   2026-12-03: 「レクソナンスサーガの装着をエスクエーサーにも適用して。…遷移アニメ
   ーションでは遅すぎます」). Rexonance's suit-up engine with S-Quasar's suit
   (src/lib/teloboros-rx-engine.ts), the page's own scene, on Rexonance's suit
   clock (src/lib/teloboros-entry.ts): the undersuit with the driver worn from
   the first frame, the core seeded, the armour forming under the owner's
   five calls, and the selected form whole as the cover lifts. The calls are the owner's, without the
   【】, one a beat. The full tier only; the gate skips it otherwise.

   S-Quasar's surge and crescendo (teloboros-suit-surge.ts, its own copy of
   Rexonance's) play over the engine on the same suit clock: the swarm, the
   debris, the scans and the locks on the cascade, the charge before the
   light and the completion on it. The cover lifts 120 ms after the light:
   as it does, the layer's two canvases fade out on the compositor (no
   frame of it is drawn under the reveal, where the destination renders, and
   nothing is left half lit).

   The loading screen around it (owner, 2026-12-04: 「読み込み画面も…今までにない
   デザインとアニメーションにして」) is 降着活字: the figure stands at the core of a
   tilted accretion plane, and the owner's calls are the disc — each call
   lies on the near arc as type set in the plane, water-blue on the limb
   that approaches and crimson on the one that recedes, and a beat relays the
   ring one station round, one way only (the record's 単方向 bridge and its
   閉路環流: what circulates never stops). The charge has no number: the disc
   turns faster with every call, one more of the five bits lights, and the
   jet through the core lengthens until it reaches the screen's edges. The
   cover closes on the jet's axis and opens along it. All of it is moved by
   the compositor (transforms and opacity set once a beat; the turning, the
   arrival and the reveal are animations), so the ring keeps turning while
   the engine mounts and while the destination renders. Decorative, wordless. */

/** The layer's fade as the cover lifts (ms; the reveal is 360). */
const SURGE_FADE_MS = 240;
/** A layer that joins after the fire's first lick comes up over this long. */
const SURGE_LATE_MS = 90;
const SURGE_APPEAR_MS = 160;
/** The surge's rise once the engine is live (ms on the suit clock). */
const SURGE_RISE_MS = 240;

const CALL_LINES = TRANSFORMATION_CALL.map((call) => teloborosEntryCallUnits(call));
const STATIONS = teloborosEntryStations(TRANSFORMATION_CALL);
/** The largest type on the ring, in ring radii (tall screens, wide screens). */
const TYPE_CAP = { tall: 0.14, wide: 0.155 } as const;
/** The glyphs' height against the plane's foreshortening (1 = as on paper). */
const TYPE_STAND = 0.84;
/** The type's tracking, and the room a full-width ！ takes on the ring (its
 * own box is an em wide with the mark in the middle; it stands centred). */
const TRACKING = 1.05;
const WIDE_MARK = 0.56;
const UNSTAGED = { visibility: "hidden" } as const;
/** A knot's run along the jet (ms), and its length in its own heights (a
 * knot is a twelfth of the jet). */
const KNOT_MS = 760;
const KNOT_RUN = 1200;
/** One turn of the disc at rest (ms); TELOBOROS_ENTRY_FLOW speeds it. */
const FLOW_TURN_MS = 22_000;

/** A glyph's colour for where it stands across its call (−1 the approaching
 * end … 1 the receding end): white through the middle, water-blue and
 * crimson toward the limbs. */
function dopplerShift(across: number): string {
  const depth = Math.min(1, Math.max(0, (Math.abs(across) - 0.3) / 0.62));
  if (!(depth > 0)) return "";
  const to = across < 0 ? DOPPLER_BLUE : DOPPLER_CRIMSON;
  const mix = (channel: number) => Math.round(244 + (to[channel] - 244) * depth);
  return `rgb(${mix(0)} ${mix(1)} ${mix(2)})`;
}
const DOPPLER_BLUE = [96, 208, 255] as const;
const DOPPLER_CRIMSON = [255, 104, 150] as const;

/** Places the disc, the ring of calls and the jets for this screen (once,
 * when the sheet is in), and returns the relay: `station(index)` brings a
 * station to the front. Nothing is measured: the stage follows from the
 * screen's size (the cover fills it). */
function mountStage(layer: HTMLElement) {
  const view = layer.ownerDocument.defaultView;
  const ring = layer.querySelector<HTMLElement>(".tbe-calls");
  const flow = layer.querySelector<HTMLElement>(".tbe-flow");
  const still = layer.querySelector<HTMLElement>(".tbe-rings");
  if (!view || !ring || !flow || !still) return null;
  const frame = { width: view.innerWidth, height: view.innerHeight };
  if (!(frame.width > 40) || !(frame.height > 40)) return null;
  const plane = teloborosEntryPlane(frame);
  const tilt = (Math.acos(plane.flat) * 180) / Math.PI;
  const art = teloborosEntryStageArt(view, plane.radius);
  const side = art?.side ?? plane.radius * 2 * TELOBOROS_STAGE_REACH;
  const set = (name: string, value: string) => layer.style.setProperty(name, value);
  set("--tbe-core", plane.core.toFixed(1) + "px");
  set("--tbe-feet", plane.feet.toFixed(1) + "px");
  set("--tbe-side", side + "px");
  set("--tbe-tilt", tilt.toFixed(2) + "deg");
  set("--tbe-depth", plane.perspective.toFixed(0) + "px");
  set("--tbe-bit", Math.max(9, plane.radius * 0.05).toFixed(1) + "px");
  if (art) {
    still.replaceChildren(art.rings);
    flow.prepend(art.flow);
  }
  const bits = [...flow.querySelectorAll<HTMLElement>(".tbe-bit")];
  bits.forEach((bit, index) => {
    bit.style.transform = `rotate(${TELOBOROS_STAGE_BITS.at[index]}deg) translateX(${(plane.radius * TELOBOROS_STAGE_BITS.orbit).toFixed(1)}px)`;
  });
  const units = [...ring.querySelectorAll<HTMLElement>(".tbe-chip")];
  const phone = plane.tall;
  const stand = TYPE_STAND / plane.flat;
  const lay = () => {
    const { advance, exact } = teloborosEntryAdvance(view);
    const layout = layoutTeloborosRing(STATIONS, (glyph) => (glyph === "！" ? WIDE_MARK : advance(glyph) * TRACKING), {
      radius: plane.radius,
      maxArc: ((phone ? 92 : 104) * Math.PI) / 180,
      // (A short call is set larger than a long one, but only a little: the
      // type's light on the screen stays about level from call to call —
      // well inside a tenth of any cell's range, the flash rule's measure.)
      maxSize: plane.radius * (phone ? TYPE_CAP.tall : TYPE_CAP.wide),
      lead: stand * 0.94,
    });
    units.forEach((unit, index) => {
      const size = layout.size[index];
      unit.style.fontSize = size.toFixed(2) + "px";
      const top = (layout.radius[index] - 0.8 * size * stand).toFixed(1);
      const glyphs = unit.children;
      for (let g = 0; g < glyphs.length; g += 1) {
        const glyph = glyphs[g] as HTMLElement;
        const offset = layout.glyph[index][g];
        const across = offset / layout.half[index];
        glyph.style.transform = `rotate(${(-offset).toFixed(4)}rad) translate(-50%, ${top}px) scale(1, ${stand.toFixed(3)})`;
        // The approaching limb is blue-shifted, the receding one red-shifted.
        glyph.style.color = dopplerShift(across);
      }
    });
    return exact;
  };
  let exact = lay();
  // (The turning and the knots are the stage's life, not its sense: where an
  // animation cannot be made, the ring of calls still relays.)
  const animate = (element: HTMLElement, keyframes: Keyframe[], timing: KeyframeAnimationOptions) => {
    try {
      return element.animate(keyframes, timing);
    } catch {
      return null;
    }
  };
  const turning = animate(flow, [{ transform: "rotate(0deg)" }, { transform: "rotate(-360deg)" }], {
    duration: FLOW_TURN_MS,
    iterations: Infinity,
  });
  const jets = [...layer.querySelectorAll<HTMLElement>(".tbe-jet")];
  // Knots of light run out along the jet from the core, for as long as the
  // cover is up (small marks on the compositor: the screen never stands
  // still while the page behind it is made ready).
  const knots = [...layer.querySelectorAll<HTMLElement>(".tbe-knot")].map((knot, index) => {
    const up = Boolean(knot.closest(".is-up"));
    // (Every keyframe names both properties and the rate stays 1: the
    // compositor's in every engine.)
    const at = (run: number) => {
      const y = -100 + (KNOT_RUN + 100) * (up ? 1 - run : run);
      return `translateY(${y.toFixed(1)}%)`;
    };
    return animate(
      knot,
      [
        { transform: at(0), opacity: 0 },
        { transform: at(0.2), opacity: 1, offset: 0.2 },
        { transform: at(0.7), opacity: 0.7, offset: 0.7 },
        { transform: at(1), opacity: 0 },
      ],
      { duration: KNOT_MS, delay: -((index >> 1) * KNOT_MS) / 2, iterations: Infinity },
    );
  });
  let shown = -1;
  let lapMs = FLOW_TURN_MS;
  return {
    station(index: number) {
      if (index === shown) return;
      // (The face came in after the ring was laid out: once, between beats.)
      if (!exact && teloborosEntryAdvance(view).exact) exact = lay();
      shown = index;
      const now = STATIONS[index];
      // The relay: the station swings in from the approaching limb as the
      // call before it falls in toward the core (the type is what the
      // quasar burns); only the call at the front shows. The chant's units
      // come in one by one, each as it lights, and the earlier ones stay on
      // their rings, dim, so the call reads whole. The sheet moves them.
      for (let u = 0; u < units.length; u += 1) {
        const call = STATIONS[u].call;
        const cue = call < now.call ? "gone" : call > now.call || u > index ? "" : u === index ? "on" : "dim";
        if ((units[u].dataset.cue ?? "") !== cue) units[u].dataset.cue = cue;
      }
      const from = now.call > 0 ? TELOBOROS_ENTRY_JET[now.call - 1] : 0;
      const parts = CALL_LINES[now.call].length;
      const reach = from + ((TELOBOROS_ENTRY_JET[now.call] - from) * (now.unit + 1)) / parts;
      // (Its growth takes the whole of the station's time: steady, never a step.)
      const span = (STATIONS[index + 1]?.at ?? TELOBOROS_ENTRY_END_MS) - now.at;
      for (let j = 0; j < jets.length; j += 1) {
        jets[j].style.transitionDuration = span + "ms";
        jets[j].style.transform = `scaleY(${reach.toFixed(3)})`;
      }
      for (let b = 0; b < bits.length; b += 1) {
        if (b <= now.call) bits[b].dataset.on = "";
      }
      // The disc turns faster with the call: a shorter turn from where it
      // is (the animation's rate stays 1, so it stays the compositor's).
      const lap = FLOW_TURN_MS / TELOBOROS_ENTRY_FLOW[now.call];
      if (turning && lap !== lapMs) {
        const phase = ((Number(turning.currentTime) || 0) % lapMs) / lapMs;
        lapMs = lap;
        try {
          turning.effect?.updateTiming({ duration: lap });
          turning.currentTime = phase * lap;
        } catch {
          // (It keeps its first pace.)
        }
      }
    },
    dispose() {
      turning?.cancel();
      for (const knot of knots) knot?.cancel();
      art?.rings.remove();
      art?.flow.remove();
    },
  };
}

/** How long the cover waits, clear, for its sheet before it is simply dark
 * (ms): the designed arrival needs the sheet. */
const ARRIVAL_WAIT_MS = 50;

export function TeloborosEntrySequence({
  phase,
  playback,
  late,
}: {
  phase: "covering" | "revealing";
  playback: TeloborosEntryPlayback;
  /** The gate's own dark stand-in was up before this layer could mount. */
  late?: boolean;
}) {
  const ultra = playback.form === "ultra";
  const layerRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  // The cover's arrival is designed (the halves close on the axis) when its
  // sheet is in — it is, when the entry was warmed on intent — or comes in
  // within a moment; otherwise the cover is simply dark, as before, and the
  // stage joins when the sheet does.
  const [styled, setStyled] = useState(teloborosEntryStyleReady);
  const [cover, setCover] = useState<"wait" | "arrive" | "plain">(() =>
    late ? "plain" : teloborosEntryStyleReady() ? "arrive" : "wait",
  );
  const stageRef = useRef<ReturnType<typeof mountStage>>(null);
  // Whether the stage has drawn its rings (the plain cover's stand-in keeps
  // its rings up until then, so no frame goes without them).
  const [staged, setStaged] = useState(false);

  useEffect(() => {
    const layer = layerRef.current;
    if (!styled || !layer) return;
    // The stage is decoration: one that cannot be made, or fails on a beat
    // (below), is left out and the suit-up plays on to the page.
    let stage: ReturnType<typeof mountStage> = null;
    try {
      stage = mountStage(layer);
    } catch {
      stage = null;
    }
    stageRef.current = stage;
    setStaged(true);
    return () => {
      stageRef.current = null;
      try {
        stage?.dispose();
      } catch {
        // (Nothing of it is left to undo.)
      }
    };
  }, [styled]);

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
    let relayed = false;
    const active = () => playback.state === "preparing" || playback.state === "playing";
    const fail = () => {
      if (!disposed && active()) playback.fail();
    };
    void prepareTeloborosEntryStyle().then((loaded) => {
      if (disposed || !active()) return;
      // Without its sheet the entry cannot be staged: the cover lifts onto
      // the page at once (as when the engine's chunk fails).
      if (!loaded) {
        fail();
        return;
      }
      setStyled(true);
      setCover((now) => (now === "wait" ? "arrive" : now));
    }, fail);
    const coverTimer = window.setTimeout(() => setCover((now) => (now === "wait" ? "plain" : now)), ARRIVAL_WAIT_MS);
    void import("@/lib/teloboros-rx-engine").then(
      (engine) => {
        if (disposed || !active()) return;
        dispose = engine.mountTeloborosRxEngine(host, () => shown, window, { entry: true });
      },
    ).catch(fail);
    // The layer never holds the clock back (a touch's intent is only a
    // moment ahead of its press, so its chunk can still be on its way when
    // the cover is up): it is mounted on the first frame after the clock has
    // started and its chunk is in, so its set-up overlaps the play. Nothing
    // of it shows before the fire's first lick, 94 ms in; a layer that joins
    // later than that comes up over a few frames (opacity, on the
    // compositor), never as a pop.
    let layerModule: typeof import("./teloboros-suit-surge") | null = null;
    if (playback.form === "max") {
      void import("./teloboros-suit-surge").then(
        (made) => {
          layerModule = made;
        },
        // (Without the layer the engine's own suit-up plays.)
        () => undefined,
      );
    }
    // The driver is worn from the first frame: the clock waits (briefly)
    // until the undersuit and the driver stand-ins are decoded.
    let standins = false;
    let preparationExpired = false;
    const pictures = [...host.querySelectorAll<HTMLImageElement>(".rzn-under, .rzn-driver-standin")];
    const preparationTimer = window.setTimeout(() => {
      preparationExpired = true;
    }, 1500);
    void Promise.all(pictures.map((picture) => picture.decode())).then(
      () => {
        if (disposed || !active()) return;
        if (pictures.length !== 2 || pictures.some((picture) => picture.naturalWidth === 0)) return;
        standins = true;
        host.dataset.standinsReady = "";
      },
      // The engine may still reach its own complete first frame. An absent
      // driver must not let the separate undersuit begin playing on its own.
      () => undefined,
    );
    const frame = (now: number) => {
      raf = 0;
      if (disposed || !active()) return;
      if (host.dataset.rznLoad === "error") {
        playback.fail();
        return;
      }
      const live = host.dataset.rznState === "live" && host.dataset.rznDrawnAt !== undefined && !host.dataset.rznArming;
      // The artwork is hidden until the sheet is ready. Give both prerequisites
      // the same preparation window so the stand-in cannot outlast a failed entry.
      if (layer.dataset.styled === undefined || (!standins && !live)) {
        if (preparationExpired) fail();
        else raf = window.requestAnimationFrame(tick);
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
      // The ring relays one station round on each call (the chant's units
      // in turn through its beat): a few style writes on the beat, then the
      // compositor's.
      let station = 0;
      for (let s = 1; s < STATIONS.length; s += 1) {
        if (t >= STATIONS[s].at) station = s;
      }
      // (From the clock's second frame: the stations' waiting place on the
      // approaching limb has been painted by then, so the first call swings
      // in like the others.)
      if (relayed && stageRef.current) {
        try {
          stageRef.current.station(station);
        } catch {
          stageRef.current = null;
        }
      }
      relayed = true;
      if (t < TELOBOROS_ENTRY_END_MS) {
        raf = window.requestAnimationFrame(tick);
        return;
      }
      // Give the engine the last frame and a paint before uncovering (two
      // frames on, as before the layer; it draws through them).
      finishing += 1;
      if (finishing < 3) {
        raf = window.requestAnimationFrame(tick);
        return;
      }
      layer.dataset.playback = "complete";
      completed = true;
      // The completion's light goes out with the cover.
      surge?.fade(SURGE_FADE_MS);
      playback.complete();
    };
    // A frame that throws (the engine's, the layer's or the stage's own
    // code) must never leave the cover up: the entry gives way and the cover
    // lifts onto the page at once.
    const tick = (now: number) => {
      try {
        frame(now);
      } catch {
        raf = 0;
        if (!disposed && active()) playback.fail();
      }
    };
    const visibility = () => {
      if (document.hidden) {
        playback.pause();
        if (raf) window.cancelAnimationFrame(raf);
        raf = 0;
      } else {
        playback.resume();
        if (!raf && !completed) raf = window.requestAnimationFrame(tick);
      }
    };
    document.addEventListener("visibilitychange", visibility);
    raf = window.requestAnimationFrame(tick);
    return () => {
      disposed = true;
      window.clearTimeout(preparationTimer);
      window.clearTimeout(coverTimer);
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
      className={"tbe-entry tbe-quasar is-" + phase}
      data-playback="preparing"
      data-styled={styled || undefined}
      data-arrive={cover === "arrive" || undefined}
      aria-hidden="true"
      style={{ position: "absolute", inset: 0, backgroundColor: styled || cover !== "plain" ? "transparent" : "#040b16" }}
    >
      {/* (Until the sheet is in, the plain cover shows the ground and the
          still rings where the stage will draw them, never a flat frame.) */}
      {!styled && cover === "plain" ? <TeloborosEntryStandIn /> : null}
      {styled && !staged && cover === "plain" ? <TeloborosEntryStandIn ground={false} /> : null}
      {/* The ground, in two halves that meet on the jet's axis. */}
      <span className="tbe-half is-l" hidden={!styled} />
      <span className="tbe-half is-r" hidden={!styled} />
      <span className="tbe-seam" hidden={!styled} />
      {/* The accretion plane behind the figure: the still rings, and the
          matter and the five bits that turn. */}
      <div className="tbe-back" hidden={!styled}>
        <div className="tbe-plane">
          <span className="tbe-rings" />
          <span className="tbe-flow">
            {TELOBOROS_ENTRY_JET.map((_, index) => (
              <i key={index} className="tbe-bit" />
            ))}
          </span>
        </div>
      </div>
      <span className="tbe-jets" hidden={!styled}>
        <i className="tbe-jet is-up">
          <b className="tbe-knot" />
          <b className="tbe-knot" />
        </i>
        <i className="tbe-jet is-down">
          <b className="tbe-knot" />
          <b className="tbe-knot" />
        </i>
        {/* The two fronts of light that run out from the axis as the cover
            gives way. */}
        <i className="tbe-edge is-l" />
        <i className="tbe-edge is-r" />
      </span>
      {/* (Until the sheet is in, the figure's pictures have no place: the
          cover is plain.) */}
      <div ref={hostRef} className="tbe-engine" data-form={ultra ? "ultra" : "standard"} style={styled ? undefined : UNSTAGED}>
        <div className="rzn-frame">
          <canvas className="tbs-surge is-back" width={0} height={0} />
          <img className="tbe-figure" src={ultra ? TELOBOROS_RX_FORMS.ultra : TELOBOROS_RX_FIGURE} alt="" width={TELOBOROS_RX_SIZE.width} height={TELOBOROS_RX_SIZE.height} decoding="async" />
          <img className="rzn-under" src={TELOBOROS_RX_UNDERSUIT} alt="" width={TELOBOROS_RX_SIZE.width} height={TELOBOROS_RX_SIZE.height} decoding="async" />
          <img className="rzn-driver-standin" src={TELOBOROS_RX_DRIVER_STANDIN} alt="" width={TELOBOROS_RX_SIZE.width} height={TELOBOROS_RX_SIZE.height} decoding="async" />
          <canvas className="rzn-canvas" width={0} height={0} />
          <canvas className="tbs-surge is-front" width={0} height={0} />
        </div>
      </div>
      {/* The owner's calls, set in the plane on the disc's near arc (a glyph
          a span, so each stands on the ring). */}
      <div className="tbe-front" hidden={!styled}>
        <div className="tbe-plane">
          <ol className="tbe-calls" lang="en">
            {CALL_LINES.map((units, index) => (
              <li key={index} className="tbe-line" data-chant={units.length > 1 || undefined}>
                {units.map((unit, unitIndex) => (
                  <span key={unitIndex} className="tbe-chip">
                    {[...unit].map((glyph, glyphIndex) => (
                      <span key={glyphIndex} className="tbe-glyph">
                        {glyph}
                      </span>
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
