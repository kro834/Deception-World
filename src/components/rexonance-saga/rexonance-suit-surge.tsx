import { usesTouchBudget } from "@/lib/rendering-profile.js";
import { useEffect, useRef, type CSSProperties, type RefObject } from "react";
import {
  REXONANCE_ENTRY_SUIT_COVER_MS,
  REXONANCE_SUIT_BEATS,
  REXONANCE_SUIT_CASCADE,
  REXONANCE_SUIT_FIT,
  REXONANCE_SUIT_SNAP,
} from "@/lib/rexonance-calls";
import { createRexonanceWearerFit } from "@/lib/rexonance-direct-assembly.js";
import {
  createRexonanceUltraInrush,
  ultraInrushCount,
  ultraInrushGain,
  ultraInrushRoom,
  type UltraInrush,
} from "@/lib/rexonance-ultra-inrush.js";
import { entryCanonicalTime, entryFlamePhase, naniteFlameEnvelope } from "@/lib/rexonance-ignition.js";
import { scrollFlamePhase } from "@/lib/rexonance-field/field-clock.js";
import { drawBodyFlame, drawNaniteFlame } from "@/lib/rexonance-flame.js";
import { PRISM_WIDTH, REXONANCE_PRISM_ARRIVAL, REXONANCE_PRISM_FIGURE } from "@/lib/rexonance-prism-driver.js";
import { prismPoint } from "@/lib/rexonance-prism";
import {
  SURGE_GROUPS,
  SurgeEngine,
  createSurgeFrame,
  entrySurgeFrame,
  figureIn,
  scrollPieceWindows,
  scrollSurgeFrame,
  scrollWindows,
  surgePieces,
  surgeTier,
} from "@/lib/rexonance-suit-surge";
import {
  REXONANCE_HENSHIN_PALETTE,
  henshinEntrySheet,
  henshinOf,
  mountHenshinEntry,
} from "@/lib/rexonance-henshin";
import { REXONANCE_HENSHIN_FIGURE } from "@/lib/rexonance-henshin-figures";
import {
  REXONANCE_SUIT_ATLAS,
  REXONANCE_SUIT_FACE,
  REXONANCE_SUIT_FIGURE,
  REXONANCE_SUIT_MARKS,
  REXONANCE_SUIT_PIECES,
  REXONANCE_SUIT_SIZE,
  REXONANCE_SUIT_UNDERSUIT,
} from "@/lib/rexonance-suit";
import { prepareRexonanceClasps } from "@/lib/rexonance-clasp-atlas";
import {
  ENTRY_SEAT_GATE,
  ENTRY_SEAT_SCALE_MS,
  ENTRY_SEAT_UNIT_MS,
  EntrySeatCells,
  buildEntrySeatMap,
  type EntrySeatMap,
} from "@/lib/rexonance-entry-seat";
import type { RexonanceScrollSwarm } from "@/lib/rexonance-scroll-swarm";
import { createRexonanceScrollFlow, drawPrismWindow, scrollMaskAmount } from "@/lib/rexonance-scroll-choreography";
import type { SkinCells, SkinField, SkinFrame, SkinRenderer } from "@/lib/rexonance-suit-skin";
import { LEAVE_FADE_MS, LEAVE_FROM, LEAVE_SLACK, SuitLeave, isSeek } from "@/lib/rexonance-suit-leave";
import { rexonanceSuitPicture, rexonanceSuitSource } from "@/lib/rexonance-suit-warmup";
import { formTurn } from "@/lib/rexonance-form-play.js";
import { releasePendingImage } from "@/lib/release-pending-images";
import type { CrescendoEngine, CrescendoFrame } from "@/lib/rexonance-suit-crescendo";
import { REXONANCE_FORM_FIGURES } from "@/lib/rexonance-forms";
import { formBurst, formBurstKind } from "@/lib/rexonance-form-burst-loader";

/* REXONANCE SURGE (owner, 2026-10-30): the suit-up's extra layer of nanite
   swarm, debris, construction scans, lock-in impacts and camera shake, over
   the entry's call (rexonance-call-sequence.tsx) and the page's scroll
   suit-up (#assembly-runway), drawn by src/lib/rexonance-suit-surge.ts.
   Rexonance's only: the shared engines (rexonance-resonance.js, which
   Meta Unitas also plays; the call's nanite engine) are untouched, and this
   layer only reads their clocks. Decorative: aria-hidden canvases that
   never take input. Full motion only: the call mounts it in its full tier
   while the suit builds, and the scroll runs it only while the scene is
   live (the scene never goes live under reduced motion or economy). */

const CANVAS: CSSProperties = { position: "absolute", pointerEvents: "none", display: "block" };
// The entry's canvases bleed past the figure (its box has the art's aspect).
const BLEED = { left: 0.4, top: 0.14, width: 1.8, height: 1.28 };
const ENTRY_CANVAS: CSSProperties = {
  ...CANVAS,
  left: `${-BLEED.left * 100}%`,
  top: `${-BLEED.top * 100}%`,
  width: `${BLEED.width * 100}%`,
  height: `${BLEED.height * 100}%`,
};
const SCROLL_CANVAS: CSSProperties = {
  ...CANVAS,
  inset: 0,
  zIndex: 1,
  width: "100%",
  height: "100%",
};

const reducedMotion = () =>
  Boolean(globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches) ||
  document.documentElement.dataset.worldEffects === "economy";

/* REXONANCE CRESCENDO (owner, 2026-11-11): the cinema pass over the surge's
   own two canvases — a micro-flash
   on every plate, energy along the armour's panel lines, the charge, the
   completion's shock, visor glint and settle (rexonance-suit-crescendo.ts).
   Its chunk is fetched here, on demand, only once a suit-up is about to
   play in full motion; until it arrives (or if it never does) the surge
   plays as it did. */
type CrescendoLib = typeof import("@/lib/rexonance-suit-crescendo");
type Crescendo = { lib: CrescendoLib; engine: CrescendoEngine; frame: CrescendoFrame };
const PRISM_MARKS = {
  core: prismPoint(512, 367),
  belt: prismPoint(512, 579),
  visor: prismPoint(512, 201),
};

/** The armour's art for the crescendo's lines: the finished still when it
 * is given and decoded, else the suit's atlas, plate by plate. */
const paintSuit =
  (still: HTMLImageElement | null) => (context: CanvasRenderingContext2D, w: number, h: number) => {
    if (still?.complete && still.naturalWidth) {
      context.drawImage(still, 0, 0, w, h);
      return true;
    }
    const atlas = rexonanceSuitSource(REXONANCE_SUIT_ATLAS.src);
    if (!atlas) return false;
    const k = w / REXONANCE_SUIT_SIZE.width;
    for (const piece of REXONANCE_SUIT_PIECES)
      context.drawImage(
        atlas,
        piece.ax,
        piece.ay,
        piece.w,
        piece.h,
        piece.x * k,
        piece.y * k,
        piece.w * k,
        piece.h * k,
      );
    return true;
  };

/** Loads the crescendo and builds its engine for a surge engine; its lines
 * are taken from the art in idle time (retried while the art decodes).
 * `art`: null where the suit on screen is not the standard one. Returns its
 * canceller. */
function mountCrescendo(
  surge: SurgeEngine,
  art: ((context: CanvasRenderingContext2D, w: number, h: number) => boolean) | null,
  ready: (crescendo: Crescendo) => void,
  host: HTMLElement,
  onArt?: () => void,
) {
  let cancelled = false;
  let timer = 0;
  let engine: CrescendoEngine | null = null;
  let dropFinish = () => {};
  void import("@/lib/rexonance-suit-crescendo").then(
    (lib) => {
      const tier = lib.crescendoTier();
      if (cancelled || !tier) return;
      const pieces = surgePieces();
      const plates = new Float32Array(pieces.length * 6);
      pieces.forEach((piece, n) =>
        plates.set([piece.seat[0], piece.seat[1], piece.x, piece.y, piece.w, piece.h], n * 6),
      );
      const suit = {
        width: REXONANCE_SUIT_SIZE.width,
        height: REXONANCE_SUIT_SIZE.height,
        core: REXONANCE_SUIT_MARKS.core,
        visor: REXONANCE_SUIT_MARKS.visor,
        belt: REXONANCE_SUIT_MARKS.belt,
        prism: PRISM_MARKS,
        anchors: surge.anchors(),
        plates,
      };
      const made = new lib.CrescendoEngine(suit, tier);
      engine = made;
      ready({
        lib,
        engine: made,
        frame: lib.createCrescendoFrame(SURGE_GROUPS.length, pieces.length),
      });
      if (!tier.edge) return;
      // Sample the same decoded image as the stage. The lab can switch to
      // standard after mount, so also catch a later image load on this host.
      let pending = 0;
      const bake = () => {
        pending = 0;
        const image = host.querySelector<HTMLImageElement>(":scope > .rx-prism-finish");
        if (cancelled || !image?.complete || !image.naturalWidth) return;
        const width = suit.height * image.naturalWidth / image.naturalHeight;
        const finish = lib.buildCrescendoArt(tier, { ...suit, width }, paintSuit(image));
        if (finish) made.setFinish(finish, width);
        host.removeEventListener("load", schedule, true);
      };
      const canIdle = typeof window.requestIdleCallback === "function";
      const schedule = () => {
        const image = host.querySelector<HTMLImageElement>(":scope > .rx-prism-finish");
        if (pending || !image?.complete || !image.naturalWidth) return;
        pending = canIdle ? window.requestIdleCallback(bake, { timeout: 500 }) : window.setTimeout(bake, 100);
      };
      host.addEventListener("load", schedule, true);
      schedule();
      dropFinish = () => {
        host.removeEventListener("load", schedule, true);
        if (pending) {
          if (canIdle) window.cancelIdleCallback(pending);
          else window.clearTimeout(pending);
        }
      };
      if (!art) return;
      let tries = 0;
      const build = () => {
        timer = 0;
        if (cancelled || !made.wantsArt) return;
        const lines = lib.buildCrescendoArt(tier, suit, art);
        if (lines) {
          made.setArt(lines);
          onArt?.();
        }
        else if ((tries += 1) < 8) timer = window.setTimeout(idle, 600);
      };
      const idle = () => {
        timer = 0;
        if (typeof window.requestIdleCallback === "function")
          window.requestIdleCallback(build, { timeout: 400 });
        else timer = window.setTimeout(build, 120);
      };
      idle();
    },
    () => undefined,
  );
  return () => {
    cancelled = true;
    if (timer) window.clearTimeout(timer);
    dropFinish();
    engine?.dispose();
  };
}

/* REXONANCE SKIN (owner, 2026-11-11): the armour grown from the reactor as
   one front of liquid nanite metal (rexonance-suit-skin.ts), on a
   figure-sized WebGL canvas over the classic engines' canvases, which stand
   down (their opacity, never their clocks) while it grows and are whole
   again under it before it fades. Its chunk, the figure's picture and the
   baked field are fetched here, on demand, in full motion only; without
   WebGL, or if anything is late or fails, the classic suit-up plays.

   The retract (owner, 2026-11-11): where the suit leaves on the page — the
   「もう一度、装着を体験」 link and the auto movie's play from the start, both
   over the finished suit — the same canvas plays the build's reverse on a
   clock of its own (skinRetractFrame, about 1.6 s) before the page moves.
   Both ask with RETRACT_EVENT on the runway; the scroll hook below answers.
   A plain scroll back is never touched: it scrubs the build in reverse. */
const RETRACT_EVENT = "rexonance:assembly-leave";
/** The one who asked calls the leave off (the auto movie's scrubber moved,
 * the lab's slider): it ends at once and the scene is the playhead's. */
const RETRACT_CANCEL_EVENT = "rexonance:assembly-leave-cancel";
type RetractDetail = { done: (ok?: boolean) => void };
/** The retract plays over the finished suit: from this progress on. */
const RETRACT_FROM = LEAVE_FROM;
/** Reduced motion, economy, another form's art, no WebGL: a short fade. */
const RETRACT_FADE_MS = LEAVE_FADE_MS;
/** The reactor's disc (the scene's REACTOR_RADIUS), figure px. */
const REACTOR_DISC = 40;
type SkinLib = typeof import("@/lib/rexonance-suit-skin");
type Skin = {
  lib: SkinLib;
  renderer: SkinRenderer;
  field: SkinField;
  prism: SkinField | null;
  clasps: ReturnType<typeof prepareRexonanceClasps>;
  frame: SkinFrame;
  ratio: number;
  /** The cells the front takes in from the air (SkinCells). */
  cells: SkinCells;
  /** The scroll's second set (ULTRA's increase, SKIN_ULTRA_MORE); null on
   * the call's entry. */
  more: SkinCells | null;
  /** ULTRA's inrush (rexonance-ultra-inrush.js); null on the call's entry. */
  inrush: UltraInrush | null;
};
/** The call's cells fade in over this long once the skin engages. */
const CELLS_IN_MS = 200;

/** Leave the travelling metal visible through the foreground chips as the face seals. */
function clearVisorGlare(front: CanvasRenderingContext2D, frame: SkinFrame, prism = false) {
  const gain = Math.min(1, (frame.head - (prism ? 0.06 : 0.55)) / 0.13, (1.29 - frame.head) / 0.13);
  if (frame.flow <= 0 || gain <= 0 || !frame.shell) return;
  const { x, y, w, h } = REXONANCE_SUIT_FACE;
  front.save();
  front.translate(x + w / 2, y + h / 2);
  front.scale(w * 0.95, h * 0.88);
  const feather = front.createRadialGradient(0, 0, 0, 0, 0, 1);
  feather.addColorStop(0, "black");
  feather.addColorStop(0.62, "black");
  feather.addColorStop(1, "transparent");
  front.globalCompositeOperation = "destination-out";
  front.globalAlpha = gain * 0.94;
  front.fillStyle = feather;
  front.fillRect(-1, -1, 2, 2);
  front.restore();
}
/** The surge canvases' reach about the reactor as the cells' bounds. */
const CELL_BOUNDS = new Float32Array(4);
const cellBounds = (layers: { reachX: number; reachUp: number; reachDown: number }) => {
  const [x, y] = REXONANCE_SUIT_MARKS.core;
  CELL_BOUNDS[0] = x - layers.reachX;
  CELL_BOUNDS[1] = y - layers.reachUp;
  CELL_BOUNDS[2] = x + layers.reachX;
  CELL_BOUNDS[3] = y + layers.reachDown;
  return CELL_BOUNDS;
};
const DRIVER_STANDIN = "/rexonance-zenith-20261023/driver-standin.webp";

/* REXONANCE FORM BURST on the scene (owner, 2026-11-12; the play is
   rexonance-form-burst.ts). A form picked over a finished suit plays on a
   layer of its own, on its own clock. MAX and ULTRA now burn into place
   with the suit-up itself (owner, 2026-12-09). Scrubbing back into that
   stretch (the engine's ASSEMBLY_BEATS.form) hands the figure back to the
   scene, which also stands wherever a play cannot (its chunk or pictures
   late, no WebGL, EXCELSIOR). */
const FORM_STRETCH = [0.915, 0.975] as const;
type FormBurstPlay = NonNullable<
  ReturnType<typeof import("@/lib/rexonance-form-burst-stage").playFormBurst>
>;
const formFigure = (form: string) =>
  form === "standard"
    ? REXONANCE_PRISM_FIGURE
    : form === "max" || form === "ultra"
      ? REXONANCE_FORM_FIGURES[form]
      : null;

/** An image as a promise (null if it failed). `owned` collects it while its
 * request is in flight, so leaving can end the request (audit #31): a loader
 * still downloading on a stalled connection stays alive as a pending
 * activity, and with it the closures its promise's reactions hold, which
 * reach the page that has gone. */
const picture = (source: string, owned?: Set<HTMLImageElement>) =>
  new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image();
    owned?.add(image);
    image.decoding = "async";
    image.onload = () => {
      owned?.delete(image);
      resolve(image);
    };
    image.onerror = () => {
      owned?.delete(image);
      resolve(null);
    };
    image.src = source;
  });

const releaseLoaders = (owned: Set<HTMLImageElement>) => {
  for (const image of owned) releasePendingImage(image);
  owned.clear();
};

// The former armour canvases also carried the fire. Once the new print is
// present, keep the same flame on either side of it, on the original clock.
function prismFlame(
  layers: NonNullable<ReturnType<SurgeEngine["layers"]>>,
  phase: number,
  seconds: number,
) {
  const flame = naniteFlameEnvelope(phase);
  if (flame <= 0) return;
  drawBodyFlame(layers.back, REXONANCE_SUIT_SIZE, flame, seconds, 1, "back", phase);
  drawNaniteFlame(layers.front, PRISM_MARKS.core, flame, seconds, 1);
  drawBodyFlame(layers.front, REXONANCE_SUIT_SIZE, flame, seconds, 1, "front", phase);
}

// Decode the two arrival channels into the existing flight engine's clock.
// Only painted pixels are contacts. The distance field continues into the
// transparent gaps for the wearer's mask and must not attract any metal.
function prismContacts(art: HTMLImageElement, map: HTMLImageElement, skin: Skin, entry: boolean) {
  const sheet = document.createElement("canvas");
  const w = sheet.width = map.naturalWidth / 2;
  const h = sheet.height = map.naturalHeight / 2;
  const ctx = sheet.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(art, 0, 0, w, h);
  const mask = ctx.getImageData(0, 0, w, h).data;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(map, 0, 0, w, h);
  const rgba = ctx.getImageData(0, 0, w, h).data;
  sheet.width = sheet.height = 0;
  const lib = skin.lib;
  const frame = lib.createSkinFrame();
  const body = new Uint8ClampedArray(256);
  const head = new Uint8ClampedArray(256);
  for (let i = 1; i <= 255; i++) {
    const t = (i - 1) / 254;
    if (entry) lib.skinFrame(frame, lib.SKIN_ENTRY, 470 + 1410 * t);
    else lib.skinFrame(frame, lib.SKIN_PRISM, 0.238 + 0.498 * t);
    body[i] = frame.body * 255;
    head[i] = frame.head * 255;
  }
  for (let i = 0; i < rgba.length; i += 4) {
    const part = rgba[i + 2];
    const time = rgba[i + (entry ? 1 : 0)];
    rgba[i + 2] = mask[i + 3] < 180 || part < 2 ? 0 : part === 2 ? 255 : 128;
    rgba[i] = (part === 2 ? head : body)[time];
  }
  const original = skin.field;
  const result = lib.skinSamples(rgba, w, h, original.bodySamples + original.headSamples);
  // The new canvas is centred on the 571-wide frame, with the same painted
  // height and more room on both sides. Preserve the cell engine's units.
  const width = original.w * (1024 / 1475) * (1040 / 571);
  const s = result.samples;
  for (let i = 0; i < s.length; i += lib.SKIN_SAMPLE) {
    s[i] = original.w / 2 + (s[i] / w - 0.5) * width;
    s[i + 1] = s[i + 1] / h * original.h;
  }
  result.w = original.w;
  result.h = original.h;
  return result;
}

// Each mount owns its decoders and surface. Both calls below use the same
// clock as the surrounding effects, including seeks, pauses and the reverse.
function mountPrismGrowth(host: HTMLElement, entry: boolean, wake: () => void) {
  const canvas = host.querySelector<HTMLCanvasElement>(":scope > canvas.rx-prism-growth");
  const art = host.querySelector<HTMLImageElement>(":scope > .rx-prism-finish");
  if (!canvas || !art || reducedMotion()) return null;
  const loaders = new Set<HTMLImageElement>();
  let renderer: ReturnType<typeof import("@/lib/rexonance-prism-growth").createPrismGrowth> | null = null;
  let arrival: HTMLImageElement | null = null;
  let contacts: SkinField | null | undefined;
  let disposed = false;
  let last = -1;
  let first = -1;
  let defer = false;
  const hide = () => {
    if ("ready" in canvas.dataset) delete canvas.dataset.ready;
    last = -1;
  };
  const release = () => {
    releaseLoaders(loaders);
    renderer?.dispose();
    renderer = null;
    arrival = null;
    contacts = null;
  };
  const fail = () => {
    if (disposed) return;
    hide();
    release();
    canvas.dataset.fallback = "";
    defer = true;
  };
  const onError = () => {
    if (disposed) return;
    fail();
    wake();
  };
  canvas.addEventListener("contextlost", onError);
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    canvas.removeEventListener("contextlost", onError);
    hide();
    delete canvas.dataset.fallback;
    release();
  };
  void (async () => {
    const [lib, base, field] = await Promise.all([
      import("@/lib/rexonance-prism-growth"),
      rexonanceSuitPicture(REXONANCE_SUIT_UNDERSUIT) ?? picture(REXONANCE_SUIT_UNDERSUIT, loaders),
      picture(REXONANCE_PRISM_ARRIVAL, loaders),
      art.decode(),
    ]);
    if (disposed || !base || !field) return;
    await Promise.all([base.decode(), field.decode()]);
    if (disposed || !art.naturalWidth) return;
    renderer = lib.createPrismGrowth(canvas, art, base, field, {
      nativeResolution: host.classList.contains("lab-viewport"),
      onError,
    });
    arrival = field;
    wake();
  })().catch(fail);
  return {
    canvas, hide, dispose,
    get fallback() { return defer; },
    draw(q: number) {
      if (first < 0) first = q;
      // A slow request cannot replace an assembly already in flight. A
      // direct link resting on a single frame may still finish preparing it.
      if (q <= (entry ? 420 : 0.15)) {
        if (defer) delete canvas.dataset.fallback;
        defer = false;
      } else if (!renderer && !defer && (entry || Math.abs(q - first) > 0.002)) {
        canvas.dataset.fallback = "";
        defer = true;
      }
      if (!renderer || defer) return false;
      if (q === last) return true;
      try {
        renderer.draw(q, entry);
        if (last < 0) canvas.dataset.ready = "";
        last = q;
        defer = false;
        return true;
      } catch {
        fail();
        return false;
      }
    },
    field(skin: Skin) {
      if (contacts === undefined && arrival) {
        try {
          contacts = prismContacts(art, arrival, skin, entry);
        } catch {
          contacts = null;
        }
      }
      return contacts;
    },
  };
}

/** The masked field is ready before WebGL is tried. Even if the skin cannot
 * play, ULTRA's 2D inrush can still land on precisely the same samples. */
type ClassicInrush = Pick<Skin, "lib" | "inrush"> & { field: SkinField | null; count: number };

function scrollInrush(lib: SkinLib, field: SkinField, count: number) {
  const cell = REXONANCE_SUIT_SIZE.width / field.w;
  const total = field.bodySamples + field.headSamples;
  const landings = new Float32Array(total * 2);
  for (let i = 0; i < total; i += 1) {
    landings[i * 2] = (field.samples[i * lib.SKIN_SAMPLE] + 0.5) * cell;
    landings[i * 2 + 1] = (field.samples[i * lib.SKIN_SAMPLE + 1] + 0.5) * cell;
  }
  return createRexonanceUltraInrush(document, landings, REXONANCE_SUIT_MARKS.core, count);
}

function drawScrollInrush(
  grown: Pick<Skin, "lib" | "inrush">,
  surfaces: NonNullable<ReturnType<SurgeEngine["layers"]>>,
  gain: number,
  now: number,
  px: number,
  crescendo: Crescendo | null,
) {
  grown.inrush?.draw(
    surfaces.front,
    gain,
    now / 1000,
    px,
    cellBounds(surfaces),
    grown.lib.SKIN_CELL_SHARE[crescendo ? crescendo.engine.governor.level : 0] *
      ultraInrushRoom(px),
  );
}

/** Loads the skin for a canvas. `under`: the scroll scene, whose classic
 * canvas also carries the undersuit and the driver — the skin then draws
 * them itself while that canvas stands down. Returns its canceller. */
function mountSkin(
  canvas: HTMLCanvasElement,
  under: boolean,
  ready: (skin: Skin | null, classic?: ClassicInrush) => void,
  seat: EntrySeatMap | null = null,
) {
  let cancelled = false;
  let renderer: SkinRenderer | null = null;
  const loaders = new Set<HTMLImageElement>();
  void (async () => {
    const lib = await import("@/lib/rexonance-suit-skin");
    const budget = lib.skinBudget();
    if (cancelled || !budget) return;
    const [art, fieldPicture, undersuit, driver] = await Promise.all([
      picture(REXONANCE_SUIT_FIGURE, loaders),
      picture(lib.REXONANCE_SKIN_FIELD, loaders),
      under ? picture(REXONANCE_SUIT_UNDERSUIT, loaders) : null,
      picture(DRIVER_STANDIN, loaders),
    ]);
    if (cancelled || !art || !fieldPicture || !driver || (under && !undersuit)) return;
    // The field's pixels, for the droplets' samples.
    const scratch = document.createElement("canvas");
    scratch.width = fieldPicture.naturalWidth;
    scratch.height = fieldPicture.naturalHeight;
    const context = scratch.getContext("2d", { willReadFrequently: true });
    if (!context) return;
    context.drawImage(fieldPicture, 0, 0);
    const pixels = context.getImageData(0, 0, scratch.width, scratch.height);
    const texture = under ? lib.prismTexture(pixels.data, scratch.width, scratch.height) : undefined;
    // A driver cell already belongs to the finished belt. Exclude it from
    // the particle targets on both clocks using the registered SAM cutout.
    context.clearRect(0, 0, scratch.width, scratch.height);
    context.drawImage(driver, 0, 0, scratch.width, scratch.height);
    const driverMask = context.getImageData(0, 0, scratch.width, scratch.height).data;
    for (let i = 3; i < driverMask.length; i += 4) {
      if (driverMask[i]) pixels.data[i - 1] = 0;
    }
    const field = lib.skinSamples(pixels.data, scratch.width, scratch.height, budget.samples);
    // Reuse the masked pixels so both clocks exclude the preset driver.
    if (texture) {
      for (let i = 0; i < texture.length; i += 4) pixels.data[i] = texture[i + 3];
    }
    const prism = texture ? lib.skinSamples(pixels.data, field.w, field.h, budget.samples) : null;
    // The entry's DOM plates and the scroll's base already carry the belt.
    // Keep their native silhouette visible through the growing WebGL shell.
    scratch.width = art.naturalWidth;
    scratch.height = art.naturalHeight;
    context.drawImage(art, 0, 0);
    context.globalCompositeOperation = "destination-out";
    context.drawImage(driver, 0, 0, scratch.width, scratch.height);
    let base: HTMLCanvasElement | null = null;
    if (undersuit && driver) {
      base = document.createElement("canvas");
      base.width = REXONANCE_SUIT_SIZE.width;
      base.height = REXONANCE_SUIT_SIZE.height;
      const paint = base.getContext("2d");
      paint?.drawImage(undersuit, 0, 0, base.width, base.height);
      paint?.drawImage(driver, 0, 0, base.width, base.height);
    }
    // A breath between the pixel work and the shader's compile.
    await new Promise((resolve) => window.setTimeout(resolve, 0));
    if (cancelled) return;
    renderer = lib.SkinRenderer.create(
      canvas,
      {
        art: scratch,
        base,
        field: fieldPicture,
        prism: texture,
        fieldSize: [field.w, field.h],
        eyes: [
          REXONANCE_SUIT_FACE.x,
          REXONANCE_SUIT_FACE.y,
          REXONANCE_SUIT_FACE.x + REXONANCE_SUIT_FACE.w,
          REXONANCE_SUIT_FACE.y + REXONANCE_SUIT_FACE.h,
        ],
        reactor: [REXONANCE_SUIT_MARKS.core[0], REXONANCE_SUIT_MARKS.core[1], REACTOR_DISC],
        seat,
      },
      [REXONANCE_SUIT_SIZE.width, REXONANCE_SUIT_SIZE.height],
    );
    scratch.width = 0;
    scratch.height = 0;
    if (base) {
      base.width = 0;
      base.height = 0;
    }
    if (!renderer) {
      if (under && !cancelled)
        ready(null, { lib, field, count: ultraInrushCount(budget), inrush: null });
      return;
    }
    if (cancelled) {
      renderer.dispose();
      renderer = null;
      return;
    }
    const sheet = (width: number, height: number) => {
      const made = document.createElement("canvas");
      made.width = width;
      made.height = height;
      return made;
    };
    // ULTRA's increase is the scroll's (the call's entry has its own ULTRA).
    const clasps = prepareRexonanceClasps();
    const more = under ? lib.skinUltraMore(budget) : null;
    const inrush = under ? scrollInrush(lib, field, ultraInrushCount(budget)) : null;
    ready({
      lib,
      renderer,
      field,
      prism,
      clasps,
      frame: lib.createSkinFrame(),
      ratio: budget.ratio,
      cells: new lib.SkinCells(
        budget.large,
        budget.fine,
        lib.buildSkinCellSheet(sheet),
        REXONANCE_SUIT_SIZE.width / field.w,
        [REXONANCE_SUIT_SIZE.width, REXONANCE_SUIT_SIZE.height],
        clasps,
      ),
      more: more
        ? new lib.SkinCells(
            more.large,
            more.fine,
            lib.buildSkinCellSheet(sheet),
            REXONANCE_SUIT_SIZE.width / field.w,
            [REXONANCE_SUIT_SIZE.width, REXONANCE_SUIT_SIZE.height],
            clasps,
            lib.SKIN_ULTRA_MORE.salt,
          )
        : null,
      inrush,
    });
  })().catch(() => undefined);
  return () => {
    cancelled = true;
    releaseLoaders(loaders);
    renderer?.dispose();
    renderer = null;
  };
}

/** The skin's canvas in the call's figure (after the nanite engine's). */
export function EntrySkinCanvas() {
  return (
    <canvas
      className="rx-suit-skin"
      aria-hidden="true"
      width={0}
      height={0}
      style={{ ...CANVAS, inset: 0, width: "100%", height: "100%", background: "none" }}
    />
  );
}

/** The skin's canvas in the scroll scene (after the scene's canvas): a box
 * on the frame (it takes the camera's lean with the other layers) and the
 * figure-sized canvas in it. */
export function ScrollSkinCanvas() {
  return (
    <i className="rzn-surge is-skin" aria-hidden="true" style={SCROLL_CANVAS}>
      <canvas width={0} height={0} style={CANVAS} />
    </i>
  );
}

/** The back canvas (first in the call's figure, under the plates). */
export function EntrySurgeBack() {
  return <canvas className="rx-suit-surge is-back" aria-hidden="true" style={ENTRY_CANVAS} />;
}

/** The front canvas and the entry's driver (last in the call's figure). */
export function EntrySurge() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const front = ref.current;
    const figure = front?.parentElement;
    const back = figure?.querySelector<HTMLCanvasElement>(":scope > canvas.rx-suit-surge.is-back");
    const suit = figure?.closest<HTMLElement>(".rx-suit");
    const sequence = figure?.closest<HTMLElement>(".rx-call-sequence");
    const meter = sequence?.querySelector(".rx-call-meter > i");
    if (!front || !figure || !back || !suit || !sequence || !meter || reducedMotion()) return;
    const wearerCanvas = figure.querySelector<HTMLCanvasElement>("canvas.rx-suit-fitted-wearer");
    const wearerSlot = wearerCanvas?.parentElement;
    const wearerContext = wearerCanvas?.getContext("2d");
    const wearerPictures = new Set<HTMLImageElement>();
    const canonicalScale = entryCanonicalTime(REXONANCE_ENTRY_SUIT_COVER_MS);
    const contacts = REXONANCE_SUIT_PIECES.map((piece) => ({
      ...piece,
      contact: (REXONANCE_SUIT_FIT[piece.id] ?? canonicalScale) / canonicalScale,
    }));
    let wearer: ReturnType<typeof createRexonanceWearerFit> | null = null;
    let cancelled = false;
    let lastWearer = -1;
    if (wearerCanvas && wearerContext) {
      void Promise.all([
        picture(REXONANCE_SUIT_UNDERSUIT, wearerPictures),
        picture(REXONANCE_SUIT_FIGURE, wearerPictures),
        rexonanceSuitSource(REXONANCE_SUIT_ATLAS.src) ??
          picture(REXONANCE_SUIT_ATLAS.src, wearerPictures),
      ]).then(([under, armour, atlas]) => {
        if (cancelled || !under || !armour) return;
        wearerCanvas.width = REXONANCE_SUIT_SIZE.width;
        wearerCanvas.height = REXONANCE_SUIT_SIZE.height;
        wearer = createRexonanceWearerFit(document, REXONANCE_SUIT_SIZE, under, armour, contacts, atlas);
      }).catch(() => undefined);
    }
    const pieces = surgePieces();
    const fits = new Float32Array(pieces.map((piece) => REXONANCE_SUIT_FIT[piece.id] ?? 0));
    const windows = new Float32Array(SURGE_GROUPS.length * 2);
    SURGE_GROUPS.forEach((group, g) => {
      const step = REXONANCE_SUIT_CASCADE.find((entry) => entry.group === group);
      windows[g * 2] = step?.from ?? 0;
      windows[g * 2 + 1] = step?.to ?? 0;
    });
    const final = REXONANCE_SUIT_BEATS[4].start;
    const tier = surgeTier();
    const engine = new SurgeEngine(back, front, tier);
    // The cells each seating plate takes in (2026-11-19), under the skin.
    const seatMap = buildEntrySeatMap();
    const seatCells = new EntrySeatCells(tier.name, undefined, seatMap);
    // The bank's direction (owner, 2026-11-01: 「装着アニメーションを大きく
    // 改善して」): the camera on the figure, the overlay over the stage, on
    // the call's own beats (rexonance-henshin.ts).
    const tail = REXONANCE_SUIT_CASCADE.find((step) => step.group === "tail");
    const henshin = mountHenshinEntry(figure, suit, {
      figure: REXONANCE_HENSHIN_FIGURE,
      palette: REXONANCE_HENSHIN_PALETTE,
      // (Owner, 2026-11-11: no line effects on this suit-up.)
      linework: false,
      sheet: henshinEntrySheet(REXONANCE_HENSHIN_FIGURE, {
        rider: REXONANCE_SUIT_BEATS[1].start,
        chant: REXONANCE_SUIT_BEATS[2].start,
        snaps: [
          REXONANCE_SUIT_SNAP.legs,
          REXONANCE_SUIT_SNAP.waist,
          REXONANCE_SUIT_SNAP.arms,
          REXONANCE_SUIT_SNAP.chest,
        ],
        response: REXONANCE_SUIT_BEATS[3].start,
        tail: tail?.to ?? REXONANCE_SUIT_BEATS[3].start + 400,
        helm: REXONANCE_SUIT_SNAP.helm,
        final,
      }),
    });
    const frame = createSurgeFrame();
    let crescendo: Crescendo | null = null;
    const finish = figure.querySelector<HTMLImageElement>(":scope > .rx-prism-finish");
    const growth = mountPrismGrowth(figure, true, () => {});
    const dropCrescendo = mountCrescendo(engine, paintSuit(null), (made) => {
      crescendo = made;
    }, figure);
    // The skin: engaged only if it is ready, and the nanite engine running
    // under it, before its front is due.
    const skinCanvas = figure.querySelector<HTMLCanvasElement>("canvas.rx-suit-skin");
    const classic = figure.querySelector<HTMLElement>(".rx-suit-nanites");
    let skin: Skin | null = null;
    let engaged = false;
    let classicShown = "";
    const dropSkin = skinCanvas
      ? mountSkin(
          skinCanvas,
          false,
          (made) => {
            skin = made;
          },
          // The plates seat on their own fits under the front (2026-11-19).
          seatMap,
        )
      : () => {};
    const showClassic = (value: number) => {
      const next = value >= 0.999 ? "" : value.toFixed(3);
      if (next === classicShown || !classic) return;
      classicShown = next;
      classic.style.opacity = next;
      // Fully hidden, the engine under it stands by (it draws nothing).
      if (value <= 0.001) classic.dataset.standby = "";
      else delete classic.dataset.standby;
    };
    let raf = 0;
    let last = -1;
    let size = "";
    let shaken = false;
    let engagedAt = 0;
    const measure = () => {
      const width = figure.clientWidth;
      const height = figure.clientHeight;
      const key = `${width}x${height}`;
      if (key === size || !width) return;
      size = key;
      engine.resize({
        width: width * BLEED.width,
        height: height * BLEED.height,
        x: width * BLEED.left,
        y: height * BLEED.top,
        scale: width / 571,
      });
    };
    const rest = () => {
      henshin.rest();
      if (!shaken) return;
      shaken = false;
      suit.style.translate = "";
    };
    // A frame that throws (a lost canvas, a bad frame of the skin's) must
    // not leave the figure blank: the skin holds the classic engine's
    // canvases at opacity 0 while it grows. Reported, the classic engine
    // whole again, and this layer over for the call (it is decorative).
    const fail = (error: unknown) => {
      console.error("[surge] the entry's suit surge stopped", error);
      growth?.dispose();
      engaged = false;
      try {
        skin?.renderer.clear();
        skin?.cells.clear();
        engine.clear();
      } catch {
        // (The canvases keep their last frame: the classic suit is under it.)
      }
      if (classic) {
        classicShown = "";
        classic.style.opacity = "";
        delete classic.dataset.standby;
      }
      delete suit.dataset.skin;
      try {
        rest();
      } catch {
        suit.style.translate = "";
      }
    };
    const tick = (now: number) => {
      raf = 0;
      try {
        if (step(now)) raf = requestAnimationFrame(tick);
      } catch (error) {
        fail(error);
      }
    };
    /** One frame; false once the surge is over. */
    const step = (now: number) => {
      if (sequence.dataset.phase !== "covering") {
        rest();
        return false;
      }
      const animation = meter.getAnimations()[0];
      const elapsed = animation ? Number(animation.currentTime) : NaN;
      if (Number.isFinite(elapsed)) {
        const t = entryCanonicalTime(elapsed);
        const printing = growth?.draw(t) ?? false;
        // The legacy fallback still seats on the original seal. With live
        // material this mark no longer swaps any part of the body.
        const seated = t >= final + 90;
        if (seated !== ("prismSeated" in suit.dataset)) {
          if (seated) suit.dataset.prismSeated = "";
          else delete suit.dataset.prismSeated;
        }
        // Leave the scan and driver untouched. Trim only the transparent
        // fringe of the cosmic wearer as each bracer and boot joins.
        const wearerTime = Math.min(1, t / canonicalScale);
        if (!printing && wearer && wearerCanvas && wearerSlot && wearerContext && wearerTime !== lastWearer) {
          wearerContext.clearRect(0, 0, wearerCanvas.width, wearerCanvas.height);
          wearerContext.drawImage(wearer.at(wearerTime), 0, 0);
          wearerSlot.dataset.fitted = "";
          lastWearer = wearerTime;
        }
        measure();
        // The locks that seated since the last frame (forward only).
        if (last >= 0 && t > last)
          for (let g = 0; g < SURGE_GROUPS.length; g += 1) {
            const at = windows[g * 2 + 1];
            if (at > last && at <= t) engine.lock(g, now);
          }
        last = t;
        const grown = skin as Skin | null;
        if (grown && !engaged && !grown.renderer.lost) {
          const [from, to] = grown.lib.SKIN_ENTRY.leave;
          engaged = t < from + (to - from) * 0.4 && suit.dataset.nanites === "canvas";
          if (engaged) {
            suit.dataset.skin = "";
            engagedAt = now;
          }
        }
        const growing = engaged && grown ? grown.lib.skinFrame(grown.frame, grown.lib.SKIN_ENTRY, t) : null;
        engine.quiet = Boolean(growing?.shell);
        engine.draw(entrySurgeFrame(frame, t, now, fits, windows, final));
        const layers = engine.layers();
        if (printing && layers) prismFlame(layers, entryFlamePhase(t), elapsed / 1000);
        if (printing) showClassic(0);
        const made = crescendo as Crescendo | null;
        if (growing && grown) {
          if (grown.renderer.lost) {
            // The context went: the classic engine carries the call on.
            engaged = false;
            showClassic(1);
          } else {
            const level = made ? made.engine.governor.level : 0;
            if (!printing) {
              grown.renderer.resize(
                figure.clientWidth,
                figure.clientHeight,
                globalThis.devicePixelRatio || 1,
                grown.ratio,
                grown.lib.SKIN_QUALITY[level],
              );
              grown.renderer.seat(
                t / ENTRY_SEAT_SCALE_MS,
                (t - grown.lib.SKIN_ENTRY.lag) / ENTRY_SEAT_SCALE_MS,
                ENTRY_SEAT_UNIT_MS / ENTRY_SEAT_SCALE_MS,
                ENTRY_SEAT_GATE,
              );
              grown.renderer.render(growing, now / 1000, 0);
              showClassic(growing.classic);
            }
            if (layers) {
              // The cells the front takes in (they gather in the air before
              // it starts), then the droplets at its lip.
              const field = (printing && growth?.field(grown)) || grown.field;
              const cell = REXONANCE_SUIT_SIZE.width / field.w;
              // One backing px in figure px: the droplets' and the seat's
              // points (nano pass, 2026-11-21).
              const px = 1 / Math.max(0.05, layers.scale * layers.ratio);
              // (Nothing of them outlives the light: none after the flash.)
              if (t >= grown.lib.SKIN_ENTRY.light) grown.cells.clear();
              grown.cells.draw(
                layers.back,
                layers.front,
                field,
                grown.lib.SKIN_ENTRY,
                t,
                now,
                layers.scale,
                grown.renderer.hex,
                cellBounds(layers),
                grown.lib.SKIN_CELL_SHARE[level],
                // (A skin that engages late: its cells fade in, never pop.)
                Math.min(1, (now - engagedAt) / CELLS_IN_MS),
                layers.ratio,
              );
              if (growing.shell) {
                grown.lib.drawSkinDroplets(layers.front, field, growing, cell, now, px);
                if (!printing) seatCells.draw(
                  layers.front,
                  t,
                  grown.lib.SKIN_CELL_SHARE[level],
                  growing.alpha * Math.min(1, (now - engagedAt) / CELLS_IN_MS),
                  0,
                  px,
                );
              }
              layers.back.globalCompositeOperation = "source-over";
              layers.front.globalCompositeOperation = "source-over";
            }
          }
        }
        if (!printing && !engaged) showClassic(1);
        if (made && layers) {
          const pass = made.lib.entryCrescendoFrame(
            made.frame,
            t,
            now,
            fits,
            windows,
            final,
          );
          const posed = printing || (!growth?.fallback && seated && Boolean(finish?.complete && finish.naturalWidth));
          made.engine.draw(layers, growing?.shell || posed ? made.lib.quietCrescendo(pass) : pass, false, posed);
        }
        if (growing && layers) clearVisorGlare(layers.front, growing);
        // The locks' shake rides the bank's camera (one transform).
        const [x, y] = engine.shake(now);
        henshin.frame(t, x, y);
        if (t > final + 1400) {
          henshin.rest();
          return false;
        }
      }
      return true;
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      cancelled = true;
      releaseLoaders(wearerPictures);
      wearer?.dispose();
      growth?.dispose();
      delete suit.dataset.prismSeated;
      if (wearerSlot) delete wearerSlot.dataset.fitted;
      if (wearerCanvas) wearerCanvas.width = wearerCanvas.height = 0;
      rest();
      henshin.dispose();
      dropCrescendo();
      dropSkin();
      showClassic(1);
      delete suit.dataset.skin;
      engine.dispose();
      back.width = 0;
      back.height = 0;
      front.width = 0;
      front.height = 0;
    };
  }, []);
  return <canvas ref={ref} className="rx-suit-surge is-front" aria-hidden="true" style={ENTRY_CANVAS} />;
}

/** The scroll scene's canvases: the back one before the figure's still,
 * the front one after the scene's canvas. */
export function ScrollSurgeCanvas({ layer }: { layer: "back" | "front" }) {
  return <canvas className={`rzn-surge is-${layer}`} aria-hidden="true" width={0} height={0} style={SCROLL_CANVAS} />;
}

/** Where the scene is not the page's scroll runway (the transformation lab,
 * 2026-11-11): the same layer on the lab's own stage. */
export type ScrollSurgeOptions = {
  /** The element whose children the scene's layers are (default: the
   * runway's frame). */
  box?: HTMLElement | null;
  /** The scene's playhead, given directly (the engine's `directProgress`):
   * no scroll is read and nothing eases — the skin stands exactly where the
   * scene does, at any speed and either way. */
  progress?: () => number;
};

/** Runs the surge over the scroll suit-up while its scene is live. */
export function useScrollSurge(runwayRef: RefObject<HTMLDivElement | null>, enabled = true) {
  useEffect(() => {
    const runway = runwayRef.current;
    return runway && enabled ? mountScrollSurge(runway) : undefined;
  }, [runwayRef, enabled]);
}

/** The surge layer on a runway whose scene the shared engine plays; returns
 * its disposer. The page's own scroll scene by default (useScrollSurge). */
export function mountScrollSurge(runway: HTMLElement, options: ScrollSurgeOptions = {}) {
  {
    const frameBox = runway.querySelector<HTMLElement>(":scope > .rzn-frame");
    const layerBox = options.box ?? frameBox;
    const direct = typeof options.progress === "function" ? options.progress : null;
    // The host sends `rexonance:assembly-frame` after every move of `progress`:
    // this layer may then stop its frames while the playhead stands.
    const announced = Boolean(direct) && "rznAnnounced" in runway.dataset;
    const back = layerBox?.querySelector<HTMLCanvasElement>(":scope > canvas.rzn-surge.is-back");
    const front = layerBox?.querySelector<HTMLCanvasElement>(":scope > canvas.rzn-surge.is-front");
    const scene = layerBox?.querySelector<HTMLCanvasElement>(":scope > .rzn-canvas");
    if (!frameBox || !layerBox || !back || !front || !scene) return () => {};
    const coarse = Boolean(globalThis.matchMedia?.("(pointer: coarse), (any-pointer: coarse)").matches);
    // The 30 fps rest is the lightweight renderer's (owner, 2026-11-23); the
    // playhead's touch spring keeps following the real pointer (feel).
    const restPaced = usesTouchBudget(coarse);
    const windows = scrollWindows();
    const pieceWindows = scrollPieceWindows(windows);
    // Rexonance uses the same standard-form choreography on the page and
    // the lab's direct playhead. Other riders never mount this layer.
    const drawSagaFlow = createRexonanceScrollFlow();
    const findDriver = () => layerBox.querySelector<HTMLImageElement>(":scope > .rx-prism-driver");
    let driver = findDriver();
    const findFinish = () => layerBox.querySelector<HTMLImageElement>(":scope > .rx-prism-finish");
    let finish = findFinish();
    let growth: ReturnType<typeof mountPrismGrowth> = null;
    let engine: SurgeEngine | null = null;
    let crescendo: Crescendo | null = null;
    let crescendoClock: InstanceType<CrescendoLib["CrescendoScrollClock"]> | null = null;
    let dropCrescendo = () => {};
    const still = layerBox.querySelector<HTMLImageElement>(":scope > img.rzn-still");
    // The standard suit's own picture, where the still shows ULTRA's or MAX's
    // (its crescendo's lines are the standard's: their suit-ups are the
    // standard's).
    let standard: HTMLImageElement | null = null;
    const standardStill = () => {
      if (!standard) {
        standard = new Image();
        standard.decoding = "async";
        standard.src = REXONANCE_SUIT_FIGURE;
      }
      return standard;
    };
    const skinBox = layerBox.querySelector<HTMLElement>(":scope > .rzn-surge.is-skin");
    const skinCanvas = skinBox?.querySelector<HTMLCanvasElement>("canvas") ?? null;
    let skin: Skin | null = null;
    let classicInrush: ClassicInrush | undefined;
    let scrollSwarm: RexonanceScrollSwarm | null = null;
    let boundField: SkinField | null = null;
    const syncSwarmClock = (field: SkinField, clock: SkinLib["SKIN_SCROLL"]) => {
      if (!skin || !scrollSwarm || field === boundField) return;
      const { lib } = skin;
      scrollSwarm.bindSkin(field, (value, head) => lib.skinReach(clock, value, head));
      boundField = field;
    };
    let dropSkin = () => {};
    let classicShown = "";
    let skinPlaced = "";
    // The skin is live over the scene: the engine lights the HUD's parts by
    // its front and stops drawing under it (SUIT_UP hudParts, covered).
    const flagSkin = (on: boolean) => {
      if (on === "rznSkin" in runway.dataset) return;
      if (on) runway.dataset.rznSkin = "";
      else delete runway.dataset.rznSkin;
      runway.dispatchEvent(new Event("rexonance:assembly-redraw"));
    };
    // The scene's canvases are held at opacity 0 by this layer: the engine
    // draws nothing meanwhile. Set only after they are hidden, and cleared
    // (the engine told to draw again) before they are raised.
    const flagCovered = (on: boolean) => {
      if (on === "rznCovered" in runway.dataset) return;
      if (on) runway.dataset.rznCovered = "";
      else {
        delete runway.dataset.rznCovered;
        runway.dispatchEvent(new Event("rexonance:assembly-redraw"));
      }
    };
    // The leave in play (rexonance-suit-leave.ts): the retract, or the fade.
    const leave = new SuitLeave();
    // A playhead given directly has no scroll's noise: any move is the reader's.
    const slack = direct ? 0 : LEAVE_SLACK;
    // The fade's animations (they hold the figure hidden until the page has
    // moved) and its timers. Animations, not a transition: the reduced-motion
    // sheet zeroes every transition's duration, and the fade was a cut.
    let fading: Animation[] = [];
    let fadeTimer = 0;
    let fadeFrame = 0;
    // A leave that ended with the playhead where it was (called off, or the
    // page never moved) leaves its last frame on the canvases: the next
    // frame is drawn whether or not anything moves.
    let redraw = false;
    const releaseFade = () => {
      if (fadeTimer) window.clearTimeout(fadeTimer);
      if (fadeFrame) cancelAnimationFrame(fadeFrame);
      fadeTimer = fadeFrame = 0;
      for (const animation of fading) animation.cancel();
      fading = [];
    };
    /** The leave ends, whatever its state: answered (once), nothing of it
     * left — no cell in the air, no figure held hidden. */
    const endLeave = (ok: boolean) => {
      delete runway.dataset.rznRetract;
      if (leave.end(ok)) {
        skin?.cells.clear();
        redraw = true;
      }
      releaseFade();
    };
    // The classic scene's canvases under the skin: their opacity is this
    // layer's while the skin grows (and their own sheet's again after).
    const classicLayers = () =>
      layerBox.querySelectorAll<HTMLElement>(":scope > :is(.rzn-canvas, .rzn-field)");
    let snapFrame = 0;
    const showClassic = (value: number) => {
      const next = value >= 0.999 ? "" : value.toFixed(3);
      if (next === classicShown) return;
      // Raised whole from well under (a seek out from under the skin, a
      // leave called off): at once. The sheet's own fade-in for these
      // canvases would show the figure empty while it ran, the skin being
      // gone already; its transition is theirs again a frame later.
      const snap = next === "" && Number(classicShown) < 0.5;
      classicShown = next;
      const hidden = value <= 0.001;
      if (!hidden) flagCovered(false);
      for (const element of classicLayers()) {
        element.style.opacity = next;
        element.style.transition = next || snap ? "none" : "";
      }
      if (hidden) flagCovered(true);
      if (snap && !snapFrame)
        snapFrame = requestAnimationFrame(() => {
          snapFrame = 0;
          if (classicShown === "") for (const element of classicLayers()) element.style.transition = "";
        });
    };
    /** The scene has the figure (MAX's and ULTRA's change, and their art):
     * the print is hidden by its flag, wherever this layer's own playhead is.
     * (Given directly, both layers stand at the very same playhead.) */
    const burning = () => !direct && "rznPrismBurn" in runway.dataset;
    // The form burst: its play, the pictures it needs, and the form whose
    // art the scene's end now shows ("": not yet known).
    let burst: { play: FormBurstPlay; from: string; to: string; leaving: number } | null = null;
    let stageAsked = false;
    let askedFor = "";
    let formOn = "";
    // The playhead came up through the suit-up (not a form picked at its end).
    let rising = false;
    let gone = false;
    const formArt = new Map<string, HTMLImageElement | null>();
    const formLoaders = new Set<HTMLImageElement>();
    const askBurst = (...forms: string[]) => {
      if (!stageAsked) {
        stageAsked = true;
        void formBurst.load().then((stage) => {
          // The scroll may already have left the stretch while loading.
          if (!stage || !askedFor || gone) stageAsked = false;
          else stage.warmFormBurst();
        });
      }
      for (const form of forms) {
        const source = formFigure(form);
        if (!source || formArt.has(form)) continue;
        // Only the mounted print shares the coloured figures' exact pose.
        if (form === "standard" && finish?.complete && finish.naturalWidth > 0) {
          formArt.set(form, finish);
          continue;
        }
        formArt.set(form, null);
        void picture(source, formLoaders).then((image) => {
          if (!gone && image) formArt.set(form, image);
          else if (!image) formArt.delete(form);
        });
      }
    };
    const endBurst = () => {
      if (!burst) return;
      burst.play.cancel();
      burst = null;
      redraw = true;
      delete runway.dataset.rznBurst;
    };
    const frame = createSurgeFrame();
    let raf = 0;
    let visible = false;
    let filmFrame: number | null = null;
    let shown = -1;
    let lastQ = -1;
    let lastSkinQ = -1;
    const turn = formTurn(runway);
    let lastStamp = 0;
    let lastDraw = -Infinity;
    let drawnWith: unknown[] = [];
    let alike = 0;
    let lastFinaleAt = -Infinity;
    let size = "";
    let pinTop = 0;
    let travel = 0;
    const measure = () => {
      if (size || !engine) return;
      const width = scene.clientWidth;
      const height = scene.clientHeight;
      if (!width || !height) return;
      size = `${width}x${height}`;
      pinTop = Number.parseFloat(getComputedStyle(frameBox).top) || 0;
      travel = runway.offsetHeight - frameBox.offsetHeight;
      const style = getComputedStyle(scene);
      const read = (name: string, fallback: number) =>
        Number.parseFloat(style.getPropertyValue(name)) || fallback;
      const figure = figureIn(
        width,
        height,
        read("--rzn-fig-w", 0.9),
        read("--rzn-fig-h", 0.84),
        read("--rzn-fig-x", 0.5),
        read("--rzn-fig-b", 0.05),
      );
      engine.resize({ width, height, ...figure });
    };
    const live = () =>
      runway.dataset.rznState === "live" && !document.hidden && visible && !reducedMotion();
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      growth?.hide();
      engine?.clear();
      skin?.renderer.clear();
      skin?.cells.clear();
      // (A form burst cut short: the scene's own picture stands.)
      askedFor = "";
      endBurst();
      formOn = "";
      // (A leave cut short: the page moves on as it was asked to.)
      endLeave(true);
      flagSkin(false);
      showClassic(1);
      crescendoClock?.reset();
      shown = -1;
      lastQ = -1;
    };
    // A frame that throws must not leave the figure blank: this layer holds
    // the scene's canvases at opacity 0 under the skin (and the engine told
    // to draw nothing). Reported, the scene's own canvases whole again and
    // drawing, and this layer over until it is mounted anew (decorative).
    let broken = false;
    const fail = (error: unknown) => {
      console.error("[surge] the scroll's suit surge stopped", error);
      broken = true;
      growth?.dispose();
      try {
        stop();
      } catch {
        // (Whatever could not be cleared: the restore below does not need it.)
      }
      raf = 0;
      releaseFade();
      delete runway.dataset.rznBurst;
      classicShown = "";
      for (const element of classicLayers()) {
        element.style.opacity = "";
        element.style.transition = "";
      }
      flagSkin(false);
      flagCovered(false);
      runway.dispatchEvent(new Event("rexonance:assembly-redraw"));
    };
    const tick = (now: number) => {
      raf = 0;
      try {
        if (step(now)) raf = requestAnimationFrame(tick);
      } catch (error) {
        fail(error);
      }
    };
    /** One frame; false when stopped or waiting on the page's next input. */
    const step = (now: number) => {
      if (!live()) {
        stop();
        return false;
      }
      if (!engine) {
        const tier = surgeTier();
        engine = new SurgeEngine(back, front, tier);
        void import("@/lib/rexonance-scroll-swarm").then(({ RexonanceScrollSwarm }) => {
          if (gone) return;
          scrollSwarm = new RexonanceScrollSwarm(tier.name, surgePieces(), pieceWindows);
          redraw = true;
          wake();
        }).catch(() => undefined);
        // The lines are the standard suit's: another form ends the scene on
        // its own art, so it plays the crescendo without them.
        if (skinCanvas)
          dropSkin = mountSkin(skinCanvas, true, (made, classic) => {
            skin = made;
            if (made && !made.renderer.lost) skinCanvas.style.visibility = "";
            classicInrush = classic;
            wake();
          });
        dropCrescendo = mountCrescendo(
          engine,
          // (ULTRA and MAX are the standard suit until their burns: the
          // standard's lines, from the standard's own picture — the still
          // shows the form's.)
          runway.dataset.form === "standard"
            ? paintSuit(still)
            : runway.dataset.form === "ultra" || runway.dataset.form === "max"
              ? paintSuit(standardStill())
              : null,
          (made) => {
            crescendo = made;
            crescendoClock = new made.lib.CrescendoScrollClock(windows, pieceWindows);
            wake();
          },
          layerBox,
          () => wake(),
        );
      }
      measure();
      const precise = runway.dataset.form === "standard" ? filmFrame : null;
      const raw = direct
        ? Math.min(1, Math.max(0, Number(direct()) || 0))
        : precise ?? (travel > 0
          ? Math.min(1, Math.max(0, (pinTop - runway.getBoundingClientRect().top) / travel))
          : 1);
      // The bank's stepped clock (rexonance-henshin.ts), as the scene plays it.
      const director = henshinOf(runway);
      const target = director ? director.stepped(raw) : raw;
      const dt = Math.min(50, Math.max(1, lastStamp ? now - lastStamp : 16.7));
      lastStamp = now;
      // The scene's own playhead, in short: a spring that never trails far.
      if (direct || precise !== null || shown < 0 || Math.abs(target - shown) > 0.2) shown = target;
      else shown += (target - shown) * (1 - Math.exp(-dt * (coarse ? 0.044 : 0.032)));
      if (Math.abs(target - shown) < 0.0005) shown = target;
      const q = shown;
      const grown = skin as Skin | null;
      const skinLive = Boolean(grown && !grown.renderer.lost);
      flagSkin(skinLive);
      // Under MAX's or ULTRA's change the suit's last light leaves with it,
      // wherever the scroll rests. The standard form's own print and nanites
      // read the scroll (or the movie's exact frame) alone.
      const skinQ = runway.dataset.form === "standard" ? q : Math.max(q, turn.at);
      const moving =
        lastQ < 0 || Math.abs(q - lastQ) > 0.00005 || Math.abs(skinQ - lastSkinQ) > 0.00005;
      lastSkinQ = skinQ;
      // A seek (the scrubber, a jump): the cells in the air were the old
      // playhead's.
      if (isSeek(lastQ, q)) grown?.cells.clear();
      lastQ = q;
      // The form burst at the scene's end.
      const form = runway.dataset.form || "standard";
      // The lab warms early for picks in place. On the runway only a
      // finished suit can change: the standard suit under MAX / ULTRA
      // during assembly is not a pick. Ready every form for the next pick
      // (owner, 2026-11-13). A failed request can retry on a new pick or
      // visit, never on every tick while the playhead stands still.
      const warmFor = !leave.active && (direct ? q > 0.4 : q >= FORM_STRETCH[1]) ? form : "";
      if (warmFor !== askedFor) {
        askedFor = warmFor;
        if (warmFor) askBurst("standard", "max", "ultra");
      }
      if (q < FORM_STRETCH[1]) {
        // Not yet on the final art, or scrubbed back into the burn. The
        // scene will finish its own change from the standard suit, even
        // if the reader picks a form and seeks to the end in one frame.
        endBurst();
        formOn = "standard";
        rising = true;
      } else if (!formOn || leave.active) {
        // Come upon at its end, or the assembly picker's replay. Remember
        // the selection so ending a leave cannot trigger a second change.
        endBurst();
        formOn = form;
        rising = false;
      } else if (rising && !burst && formOn === "standard" && (form === "ultra" || form === "max")) {
        // ULTRA's suit-up reaching its end (owner, 2026-12-09): the scene
        // burns the standard suit into ULTRA itself (rexonance-ultra-burn.js)
        // on the playhead; no play is laid over it. MAX's likewise: the scene
        // burns it in green fire and blows it apart (rexonance-max-blast.js).
        formOn = form;
        rising = false;
      } else {
        rising = false;
        if (burst && burst.to !== form) {
          // Another form picked mid-play: this one ends where it is, and
          // the next starts from whichever form was on screen.
          formOn = burst.play.swapped ? burst.to : burst.from;
          endBurst();
        }
        if (burst && burst.play.done && !burst.leaving) {
          // Over, and the scene's own picture is this form's: the scene is
          // raised under the layer, and the layer goes two frames on.
          burst.leaving = 1;
          formOn = burst.to;
          redraw = true;
        } else if (burst?.leaving && (burst.leaving += 1) > 3) endBurst();
        if (!burst && formOn !== form) {
          const kind = formBurstKind(formOn, form);
          const from = formArt.get(formOn);
          const to = formArt.get(form);
          const stage = formBurst.stage;
          const scene = engine;
          const play =
            kind && stage && from && to && scene && size
              ? stage.playFormBurst({
                  kind,
                  host: layerBox,
                  after: front,
                  // The figure's box in the frame (the surge's own measure).
                  art: () => ({
                    left: scene.view.x + (REXONANCE_SUIT_SIZE.width - PRISM_WIDTH) * scene.view.scale / 2,
                    top: scene.view.y,
                    width: PRISM_WIDTH * scene.view.scale,
                    height: REXONANCE_SUIT_SIZE.height * scene.view.scale,
                  }),
                  bleed: { x: 0.55, top: 0.26, bottom: 0.05 },
                  air: () => ({ left: 0, top: 0, width: layerBox.clientWidth, height: layerBox.clientHeight }),
                  clip: () => ({ left: 0, top: 0, width: layerBox.clientWidth, height: layerBox.clientHeight }),
                  from,
                  to,
                  body: "alpha",
                  origin: [0.5, 367 / 1475],
                  unit: PRISM_WIDTH / REXONANCE_SUIT_SIZE.height,
                })
              : null;
          if (play && kind) {
            burst = { play, from: formOn, to: form, leaving: 0 };
            runway.dataset.rznBurst = kind;
          }
          // (No play: the scene's own change stands.)
          else formOn = form;
          redraw = true;
        }
      }
      // The scene's canvases stand hidden under the play.
      const bursting = Boolean(burst && !burst.leaving);
      scrollSurgeFrame(frame, q, now, windows, pieceWindows);
      // The leave, on its own clock, until it is over or the reader moves
      // (the retract needs the skin; the fade ends with its own animations).
      const retracting = leave.mode === "retract";
      const step = leave.step(
        now,
        target,
        !retracting || skinLive,
        retracting && grown ? grown.lib.SKIN_RETRACT_MS : Number.POSITIVE_INFINITY,
        slack,
      );
      if (step === "moved") {
        // The scrub again (or the page has moved): nothing in flight; the
        // figure is raised only once the scene has drawn where it now is.
        grown?.cells.clear();
        redraw = true;
        if (fading.length && !fadeFrame) fadeFrame = requestAnimationFrame(releaseFade);
      } else if (step === "hold" && retracting) {
        // Over: the page moves on; the bare body stands until it has.
        grown?.cells.clear();
      }
      const leaving = step !== "" && step !== "moved" && retracting;
      // A retract runs on its own clock while the HUD still says complete.
      if (leaving !== ("rznRetract" in runway.dataset)) {
        if (leaving) runway.dataset.rznRetract = "";
        else delete runway.dataset.rznRetract;
      }
      // A replay peels the same print back to its driver. Its reverse uses
      // the established 1600 ms leave; a seek cancels it on this very frame.
      // Leave the common print in place until the scene has both burn
      // paintings decoded. Seeking back uncovers that same print immediately.
      const standardPrint = form !== "excelsior" && !bursting;
      const printQ = leaving && grown
        ? 0.85 * Math.max(0, 1 - leave.ms / grown.lib.SKIN_RETRACT_MS)
        : q;
      if (!standardPrint) growth?.hide();
      const printing = standardPrint && Boolean(growth?.draw(printQ));
      const sagaFlow = standardPrint && !leaving && !("rznPrismBurn" in runway.dataset);
      const clock = sagaFlow ? grown?.lib.SKIN_PRISM : grown?.lib.SKIN_SCROLL;
      const field = (printing && grown && growth?.field(grown)) || (sagaFlow ? grown?.prism : grown?.field);
      if (field && clock && skinLive) syncSwarmClock(field, clock);
      // The skin at this playhead (closed-form: it scrubs both ways).
      const growing =
        grown && skinLive && clock
          ? leaving
            ? grown.lib.skinRetractFrame(grown.frame, leave.ms)
            : grown.lib.skinFrame(grown.frame, clock, skinQ)
          : null;
      const shellOn = Boolean(growing?.shell);
      engine.quiet = shellOn;
      const flowing =
        (printing && !direct && naniteFlameEnvelope(scrollFlamePhase(q)) > 0) ||
        (frame.swarm > 0.01 && frame.implode < 1) ||
        shellOn ||
        leaving ||
        Boolean(
          // A lost skin's last cell counts must not keep repainting the still.
          skinLive &&
            grown &&
            (grown.cells.live > 0 || (grown.more?.live ?? 0) > 0 || (grown.inrush?.live ?? 0) > 0),
        );
      // The crescendo's events strike on the same playhead, every frame.
      const pass =
        crescendo && crescendoClock
          ? crescendoClock.frame(crescendo.frame, q, now)
          : null;
      if (pass && crescendo) {
        // Seating is shown by the swarm and the surface. Skip the old
        // plate flashes and rate-limit the completion pulse on re-scrubs.
        crescendo.lib.quietCrescendo(pass);
        if (pass.finale === 0 && now - lastFinaleAt >= 1000) lastFinaleAt = now;
        if (pass.finale >= 0 && now - pass.finale > lastFinaleAt + 0.1) pass.finale = -1;
      }
      const playing = Boolean(pass && crescendo?.lib.crescendoBusy(pass));
      const busy = engine.busy(now) || playing;
      // Under the lab's own playhead the print, its cells and its flame read
      // that playhead alone: held still, every frame is the last one again.
      // A few frames more let the last flash and the easing leave the canvases;
      // after them it is drawn only for what can still come in (a picture, the art).
      const drawsWith = [q, skinQ, form, crescendo, crescendo?.engine.wantsArt, scrollSwarm, grown,
        grown?.clasps.current, field, finish?.naturalWidth, driver?.naturalWidth];
      const unchanged =
        !redraw && !moving && !busy && !leaving &&
        Boolean(direct && printing && sagaFlow && shellOn && grown) &&
        !(form === "ultra" && ultraInrushGain(q) > 0) &&
        !((pass?.charge ?? 0) > 0.01) && !grown?.more?.live && !grown?.inrush?.live && engine.eased &&
        drawsWith.every((value, i) => value === drawnWith[i]);
      alike = unchanged ? alike + 1 : 0;
      // At rest the swarm keeps flowing (lightweight touch screens at about
      // 30 fps).
      const due =
        redraw || moving || busy || leaving ||
        (flowing && alike < 4 && (!restPaced || now - lastDraw > 31));
      if (due) {
        redraw = false;
        drawnWith = drawsWith;
        const paced = !moving && !busy;
        lastDraw = now;
        engine.draw(frame, sagaFlow);
        const surfaces = engine.layers();
        if (printing && surfaces && sagaFlow)
          prismFlame(surfaces, scrollFlamePhase(q), direct ? q * 12 : now / 1000);
        const rushGain = form === "ultra" && !leaving ? ultraInrushGain(q) : 0;
        if (grown && growing && skinCanvas && field && clock) {
          if (size !== skinPlaced && size) {
            // The figure's box in the frame (the surge's own measure).
            skinPlaced = size;
            const view = engine.view;
            Object.assign(skinCanvas.style, {
              left: `${view.x}px`,
              top: `${view.y}px`,
              width: `${REXONANCE_SUIT_SIZE.width * view.scale}px`,
              height: `${REXONANCE_SUIT_SIZE.height * view.scale}px`,
            });
          }
          if (printing) showClassic(leaving || (q < 0.9 && !burning()) ? 0 : 1);
          else {
            const view = engine.view;
            grown.renderer.resize(
              REXONANCE_SUIT_SIZE.width * view.scale,
              REXONANCE_SUIT_SIZE.height * view.scale,
              globalThis.devicePixelRatio || 1,
              grown.ratio,
              grown.lib.SKIN_QUALITY[crescendo ? crescendo.engine.governor.level : 0],
            );
            grown.renderer.render(growing, now / 1000, 1, sagaFlow ? scrollMaskAmount(q) : -1);
            showClassic(bursting ? 0 : growing.classic);
          }
          if (surfaces) {
            // The cells the front takes in (they gather in the air before
            // it starts; a retract sheds them), then the droplets at its lip.
            const cell = REXONANCE_SUIT_SIZE.width / field.w;
            // One backing px in figure px: the droplets' and specks' unit
            // (nano pass, 2026-11-21: they are points, not beads).
            const px = 1 / Math.max(0.05, surfaces.scale * surfaces.ratio);
            // (Nothing of them outlives the light: none after the flash.)
            if (!leaving && q >= grown.lib.SKIN_SCROLL.light) grown.cells.clear();
            grown.cells.draw(
              surfaces.back,
              surfaces.front,
              field,
              leaving ? null : clock,
              leaving ? leave.ms : q,
              now,
              surfaces.scale,
              grown.renderer.hex,
              cellBounds(surfaces),
              sagaFlow ? engine.swarmShare : grown.lib.SKIN_CELL_SHARE[crescendo ? crescendo.engine.governor.level : 0],
              1,
              surfaces.ratio,
              sagaFlow,
            );
            // ULTRA: more of them from partway (SKIN_ULTRA_MORE), the same
            // cells on the same clock, faded in, shed with the same governor.
            const more = grown.more;
            const moreGain = form === "ultra" && !leaving ? grown.lib.skinUltraGain(q) : 0;
            if (more && moreGain > 0 && q < grown.lib.SKIN_SCROLL.light)
              more.draw(
                surfaces.back,
                surfaces.front,
                grown.field,
                grown.lib.SKIN_SCROLL,
                q,
                now,
                surfaces.scale,
                grown.renderer.hex,
                cellBounds(surfaces),
                grown.lib.SKIN_CELL_SHARE[crescendo ? crescendo.engine.governor.level : 0],
                moreGain,
                surfaces.ratio,
              );
            else more?.clear();
            // …and the swarm that rushes in to make them (owner: 「途中から
            // 増量」), on the same governor.
            drawScrollInrush(grown, surfaces, rushGain, now, px, crescendo);
            if (shellOn)
              grown.lib.drawSkinDroplets(surfaces.front, field, growing, cell, now, px, 1, sagaFlow);
            surfaces.back.globalCompositeOperation = "source-over";
            surfaces.front.globalCompositeOperation = "source-over";
          } else if (grown.cells.live) grown.cells.clear();
          if (!surfaces) grown.more?.clear();
        } else if (printing && q < 0.9 && !burning()) showClassic(0);
        else if (bursting) showClassic(0);
        else showClassic(1);
        // A lost context keeps its original inrush. If WebGL was refused,
        // make one only when ULTRA actually needs it, then reuse it on seeks.
        if (!skinLive && surfaces) {
          if (classicInrush?.field && rushGain > 0) {
            const { lib, field, count } = classicInrush;
            classicInrush.inrush = scrollInrush(lib, field, count);
            classicInrush.field = null;
          }
          const source = grown ?? classicInrush;
          if (source?.inrush && (rushGain > 0 || source.inrush.live > 0)) {
            const px = 1 / Math.max(0.05, surfaces.scale * surfaces.ratio);
            drawScrollInrush(source, surfaces, rushGain, now, px, crescendo);
            surfaces.front.globalCompositeOperation = "source-over";
          }
        }
        // Keep the surrounding effects off the active face before drawing
        // the few cheek/visor packets, which protect the eye line themselves.
        if (crescendo && pass && surfaces) {
          const seated = printing || (!growth?.fallback && sagaFlow && Boolean(finish?.complete && finish.naturalWidth) &&
            (runway.dataset.rznPhase === "ignite" || runway.dataset.rznPhase === "complete"));
          crescendo.engine.draw(surfaces, pass, paced, seated);
        }
        if (growing && surfaces) clearVisorGlare(surfaces.front, growing, sagaFlow);
        if (surfaces && scrollSwarm && !leaving && !bursting) {
          const share = Math.min(engine.swarmShare, grown && crescendo
            ? grown.lib.SKIN_CELL_SHARE[crescendo.engine.governor.level] : 1);
          scrollSwarm.draw(
            surfaces.back,
            surfaces.front,
            q,
            skinLive,
            surfaces.scale,
            sagaFlow ? engine.swarmShare * 0.72 : share,
            surfaces.ratio,
            sagaFlow,
          );
        }
        if (surfaces && sagaFlow) {
          if (printing || driver?.naturalWidth) drawPrismWindow(surfaces.front, q, printing);
          drawSagaFlow(surfaces.front, q, surfaces.back, engine.swarmShare,
            skinLive ? grown?.clasps.current : null, skinLive || printing, printing);
        }
      }
      // At either end the page can keep this frame without reading layout
      // on every refresh. The movie and scrubber scroll the page too. A
      // direct clock can change without a scroll, so it is sampled on; one
      // that announces its moves rests, also anywhere before the forms' change
      // once nothing more is drawn, unless something that arrives without a
      // call of its own is still on its way.
      const ended = q === 0 || q >= FORM_STRETCH[1];
      const awaited = !grown?.clasps.current || finish?.complete === false ||
        driver?.complete === false;
      const parked = announced && !due && alike >= 4 && q < FORM_STRETCH[0] && !awaited;
      const settled =
        (!direct || announced) && q === target && ((ended && !flowing) || parked) && !busy && !burst && !leave.active;
      if (settled) lastStamp = 0;
      return !settled;
    };
    const wake = () => {
      if (gone) return;
      if (!raf && !broken && live()) raf = requestAnimationFrame(tick);
    };
    // The suit is asked to leave (the replay link, the movie's play from the
    // start, the lab's replay). Over the finished standard suit, with the
    // skin in hand: the retract. Another form's art, no skin, or the still
    // tiers (reduced motion, economy: the finished figure in view): a short
    // fade, then the page moves.
    const onLeave = (event: Event) => {
      const detail = (event as CustomEvent<RetractDetail>).detail;
      if (typeof detail?.done !== "function" || leave.active) return;
      const extraLayers = layerBox.querySelectorAll<HTMLElement>(":scope > :is(.rx-prism-finish, .rx-prism-driver, .rx-prism-growth)");
      const fadeOut = (elements: Iterable<HTMLElement>) => {
        const faded = [...elements, ...extraLayers].filter((element) => typeof element.animate === "function");
        if (!faded.length || !leave.begin("fade", performance.now(), detail.done)) return false;
        fading = faded.map((element) =>
          element.animate([{ opacity: getComputedStyle(element).opacity }, { opacity: 0 }], {
            duration: RETRACT_FADE_MS,
            easing: "ease-out",
            fill: "forwards",
          }),
        );
        // Faded (the animations' own end: under load they start a frame or
        // more after they are made; a timer of the same length cut them
        // short): the page moves, and the figure is back once it has (the
        // live scene's own frames see to it; the still tiers' two frames on).
        const mine = fading;
        const fadedOut = () => {
          if (fading !== mine || leave.over) return;
          window.clearTimeout(fadeTimer);
          leave.finish();
          // The answer can synchronously cancel this fade.
          if (fading !== mine) return;
          fadeTimer = window.setTimeout(() => endLeave(true), live() ? 600 : 34);
        };
        void mine[0].finished.then(fadedOut, () => undefined);
        // (An animation that never runs is not waited for.)
        fadeTimer = window.setTimeout(fadedOut, RETRACT_FADE_MS + 400);
        // A live scene follows any seek during the fade. Still tiers have no clock.
        wake();
        return true;
      };
      if (!live()) {
        // The still tiers: the finished figure, if it is in view, fades.
        if (!visible || !still || !reducedMotion()) return;
        const box = still.getBoundingClientRect();
        if (box.bottom < 0 || box.top > window.innerHeight) return;
        if (fadeOut([still])) event.preventDefault();
        return;
      }
      if (lastQ < RETRACT_FROM) return;
      const grown = skin as Skin | null;
      if (grown && !grown.renderer.lost && runway.dataset.form === "standard") {
        // The frame back on its pin if the reader has scrolled it part away.
        const box = frameBox.getBoundingClientRect();
        if (!direct && box.top < -0.4 * box.height && travel > 0)
          window.scrollTo({
            top: window.scrollY + runway.getBoundingClientRect().top - pinTop + travel,
            behavior: "instant" as ScrollBehavior,
          });
        if (!leave.begin("retract", performance.now(), detail.done)) return;
        event.preventDefault();
        wake();
        return;
      }
      // Another form's art, or no skin: the figure fades, then the page moves.
      if (fadeOut(classicLayers())) event.preventDefault();
    };
    // Called off by the one who asked: it ends at once, unanswered there.
    const onLeaveCancel = () => {
      if (!leave.active) return;
      endLeave(false);
      wake();
    };
    runway.addEventListener(RETRACT_EVENT, onLeave);
    runway.addEventListener(RETRACT_CANCEL_EVENT, onLeaveCancel);
    // A resting frame has no next tick to notice that its scene went away.
    const sync = () => {
      if (gone || broken) return;
      // The stage itself persists when the reader changes form. The
      // standard form owns its print, including pending loads and samples.
      const surface = !reducedMotion() && runway.dataset.form !== "excelsior"
        ? layerBox.querySelector<HTMLCanvasElement>(":scope > canvas.rx-prism-growth")
        : null;
      if (surface !== (growth?.canvas ?? null)) {
        growth?.dispose();
        growth = surface ? mountPrismGrowth(layerBox, false, () => {
          redraw = true;
          wake();
        }) : null;
        redraw = true;
      }
      // The movie may register its visibility listener after this one.
      // Cancel first: a successful leave would rewind the hidden page and
      // start playback on return. This also releases a still image's fade.
      if (document.hidden && leave.active) endLeave(false);
      if (shown >= 0 && !live()) stop();
      else wake();
    };
    const intersection = new IntersectionObserver((entries) => {
      visible = entries.some((entry) => entry.isIntersecting);
      sync();
    });
    intersection.observe(runway);
    const state = new MutationObserver(() => {
      redraw = true;
      // Handed over in this very frame: never one frame without a figure.
      if (burning() && !burst && !leave.active) showClassic(1);
      driver = findDriver();
      finish = findFinish();
      // Read the previous painting before the engine draws the new pick.
      // At the end of the scroll, "evolve" means the scene still shows
      // standard, even if the burst's own copy of the final art loaded.
      if (
        !direct && !burst && (formOn === "max" || formOn === "ultra") &&
        formOn !== runway.dataset.form && runway.dataset.rznPhase === "evolve"
      ) formOn = "standard";
      sync();
    });
    state.observe(runway, { attributes: true, attributeFilter: ["data-rzn-state", "data-form", "data-rzn-prism-burn"] });
    sync();
    const relayout = () => {
      size = "";
      redraw = true;
      wake();
    };
    const resize = new ResizeObserver(relayout);
    resize.observe(frameBox);
    if (layerBox !== frameBox) resize.observe(layerBox);
    resize.observe(runway);
    const motion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
    motion?.addEventListener?.("change", sync);
    document.addEventListener("visibilitychange", sync);
    const hideLostSkin = () => {
      // A lost surface can paint the browser's broken-image placeholder
      // over the classic scene even after its drawing has stopped.
      if (skinCanvas) skinCanvas.style.visibility = "hidden";
      wake();
    };
    skinCanvas?.addEventListener("webglcontextlost", hideLostSkin);
    const onFilmFrame = (event: Event) => {
      const at = (event as CustomEvent<number | null>).detail;
      filmFrame = typeof at === "number" && at >= 0 && at <= 1 ? at : null;
      wake();
    };
    if (announced) runway.addEventListener("rexonance:assembly-frame", wake);
    if (!direct) {
      runway.addEventListener("rexonance:assembly-film-frame", onFilmFrame);
      window.addEventListener("scroll", wake, { passive: true });
      window.addEventListener("resize", wake);
      window.addEventListener("pageshow", relayout);
    }
    return () => {
      intersection.disconnect();
      state.disconnect();
      resize.disconnect();
      motion?.removeEventListener?.("change", sync);
      document.removeEventListener("visibilitychange", sync);
      skinCanvas?.removeEventListener("webglcontextlost", hideLostSkin);
      if (announced) runway.removeEventListener("rexonance:assembly-frame", wake);
      if (!direct) {
        runway.removeEventListener("rexonance:assembly-film-frame", onFilmFrame);
        window.removeEventListener("scroll", wake);
        window.removeEventListener("resize", wake);
        window.removeEventListener("pageshow", relayout);
      }
      runway.removeEventListener(RETRACT_EVENT, onLeave);
      runway.removeEventListener(RETRACT_CANCEL_EVENT, onLeaveCancel);
      // Nothing of this layer stays on a stage that outlives it (the lab's
      // canvas plays the next rider): no leave, no flag, no held opacity.
      gone = true;
      growth?.dispose();
      growth = null;
      releaseLoaders(formLoaders);
      releasePendingImage(standard);
      stop();
      flagCovered(false);
      if (snapFrame) cancelAnimationFrame(snapFrame);
      for (const element of classicLayers()) element.style.transition = "";
      dropCrescendo();
      dropSkin();
      skin?.inrush?.dispose();
      classicInrush?.inrush?.dispose();
      classicInrush = undefined;
      scrollSwarm = null;
      boundField = null;
      skin = null;
      crescendo = null;
      crescendoClock = null;
      engine?.dispose();
      engine = null;
      back.width = 0;
      back.height = 0;
      front.width = 0;
      front.height = 0;
    };
  }
}
