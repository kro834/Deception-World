/* S-QUASAR CRESCENDO — S-Quasar's own copy of Rexonance's crescendo (owner,
   2026-12-03: 「レクソナンスのアニメーションに使われているコードや機能をコピー
   してエスクエーサーに流用する」).

   COPIED FROM src/lib/rexonance-suit-[crescendo].ts AT COMMIT 3a1419f6 (881
   lines). A copy, not a share: Rexonance's file is untouched; a later fix
   there is ported here by hand. (The brackets are not part of the name:
   scripts/rexonance-crescendo.test.mjs pins every mention of that module's
   name under src/ to Rexonance's own files, and this copy must not weaken
   that test.)

   As in the source: the suit-up's cinema pass, drawn onto the surge layer's
   own two canvases (no new compositor layer) after the surge has drawn, in
   the figure's coordinates —
   - plate lock-in: every plate, as it settles, a four-point glint on its
     seat;
   - energy lines: the armour's own panel lines (an edge map taken from the
     art once, in idle time) lit in a band that runs out from each group's
     lock, and from the core through the whole suit on completion;
   - anticipation: a charge-up on the core and the driver before the light
     (contracting rings, a growing bloom);
   - impact: on completion a bloom, a thin shock shell and a broad soft one
     behind it, a ground ring, motes of light thrown out from the core, a
     scale-punch echo of the armour's lines (the body itself never moves), a
     lens glint on the visor;
   - the settle: a rim light on the silhouette and the core's and driver's
     bloom easing to rest.

   What is S-Quasar's (the rewiring):
   - the tones: water-blue, violet and gold with star-white cores; the rim
     is water-blue from the key side and violet from the fill (no pink);
   - the clock: closed-form in the ages the caller passes, and those ages
     are functions of the playhead in both S-Quasar scenes (the page's
     scroll and the entry play the same engine on an exact playhead) — the
     charge's rings turn on the caller's clock, never on wall time, so the
     same playhead draws the same frame and scrubbing back undoes it;
   - the budget is the device's alone: no frame-time governor (it made the
     same playhead draw differently);
   - `frame.bloom` (0–1) scales the completion's large light: the layer
     holds it back where another large light is due within the second (the
     gathering stars of ウルトラ, a scrub back and forth over the light).

   Not carried over: CrescendoScrollClock (wall-time strikes), the governor,
   the plates' corner ticks (S-Quasar's plates are regions of one liquid
   skin, not panels with corners).

   Nothing is allocated per frame (scripts/teloboros-surge.test.mjs). This
   module imports nothing: the suit's landmarks come in through
   `CrescendoSuit`, and it is fetched on its own, lazily, only where
   S-Quasar's suit-up plays in full motion. */

export type CrescendoSuit = {
  width: number;
  height: number;
  core: readonly [number, number];
  visor: readonly [number, number];
  belt: readonly [number, number];
  /** Each group's anchor (figure px). */
  anchors: ReadonlyArray<readonly [number, number]>;
  /** The plates: seat x, seat y, box x, y, w, h — six numbers each. */
  plates: Float32Array;
  /** Each group's own plates as one region (figure px), where there is a
   * Path2D: a group's lines light only on the armour it has just become
   * (the edge map is the finished suit's; the rest is not there yet). */
  regions?: ReadonlyArray<Path2D | null>;
};

/* ---------------- small maths ---------------- */

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const outCubic = (x: number) => 1 - Math.pow(1 - clamp01(x), 3);
const span = (x: number, from: number, to: number) =>
  to > from ? clamp01((x - from) / (to - from)) : x >= to ? 1 : 0;
const hash = (a: number, b: number) => {
  const h = Math.imul(a * 374761393 + b * 668265263, 1274126177) >>> 0;
  return ((h ^ (h >>> 13)) % 10007) / 10007;
};

/* ---------------- the device budget ---------------- */

export type CrescendoTier = {
  name: "desktop" | "tablet" | "phone" | "low";
  /** The completion's motes of light (once its rays: the budget's name
   * stays). */
  rays: number;
  /** The edge map's width in px (0: no energy lines, no rim light). */
  edge: number;
  /** The highest backing-store ratio its canvases may use. */
  dpr: number;
  /** The share of the budget drawn (CRESCENDO_LEVELS index). */
  level: number;
};

type TierEnvironment = {
  navigator?: { deviceMemory?: number; hardwareConcurrency?: number; connection?: unknown };
  matchMedia?: (query: string) => { matches: boolean };
  innerWidth?: number;
  innerHeight?: number;
  devicePixelRatio?: number;
  renderQuality?: string;
};

/** The lightweight renderer (rendering-profile.js usesTouchBudget, written
 * out here because this chunk imports nothing). */
const lightweight = (environment: { renderQuality?: string }) =>
  environment.renderQuality === "lightweight" ||
  (environment.renderQuality !== "high" &&
    typeof document !== "undefined" &&
    document.documentElement?.dataset.worldEffects === "economy");

/** The budget by device. Reduced motion has no crescendo at all (null).
 * (Owner, 2026-11-23: in high quality a phone and a tablet draw the desktop
 * budget; the touch tiers below are the lightweight renderer's.) */
export function crescendoTier(environment: TierEnvironment = globalThis): CrescendoTier | null {
  const media = (query: string) => Boolean(environment.matchMedia?.(query).matches);
  if (media("(prefers-reduced-motion: reduce)")) return null;
  const coarse = media("(pointer: coarse), (any-pointer: coarse)") && lightweight(environment);
  const ratio = environment.devicePixelRatio || 1;
  const memory = environment.navigator?.deviceMemory;
  const cores = environment.navigator?.hardwareConcurrency ?? 0;
  const connection = environment.navigator?.connection as { saveData?: boolean } | undefined;
  const short = Math.min(environment.innerWidth || 0, environment.innerHeight || 0);
  if (!coarse)
    return {
      name: "desktop",
      rays: 28,
      edge: 420,
      dpr: Math.min(ratio, 1.5),
      level: 0,
    };
  if (
    (memory !== undefined && memory <= 4) ||
    (cores > 0 && cores <= 4) ||
    connection?.saveData === true
  )
    return { name: "low", rays: 12, edge: 0, dpr: 1, level: 2 };
  if (short >= 700)
    return { name: "tablet", rays: 22, edge: 360, dpr: 1, level: 0 };
  return { name: "phone", rays: 18, edge: 300, dpr: 1, level: 0 };
}

/** The share of a tier's budget each level keeps (the device's level: it
 * never changes with frame timing). */
export const CRESCENDO_LEVELS = [
  { rays: 1, edges: true, echo: true, rim: true },
  { rays: 0.6, edges: true, echo: true, rim: true },
  { rays: 0.5, edges: true, echo: false, rim: false },
  { rays: 0.4, edges: false, echo: false, rim: false },
] as const;

/* ---------------- the choreography ---------------- */

/** The completion's play, ms. */
export const CRESCENDO_FINALE_MS = 1600;
/** A plate's micro-flash and a group's line pulse, ms. */
export const CRESCENDO_PLATE_MS = 260;
export const CRESCENDO_GROUP_MS = 620;

export type CrescendoFrame = {
  /** The caller's clock, ms (a function of the playhead). */
  now: number;
  /** The completion's large light (its bloom, shells and motes), 0–1. */
  bloom: number;
  /** The charge before completion, 0–1. */
  charge: number;
  /** ms since completion (< 0: not yet). */
  finale: number;
  /** ms since each group's lock and each plate's seat (< 0: idle). */
  groups: Float32Array;
  plates: Float32Array;
};

export function createCrescendoFrame(groups: number, plates: number): CrescendoFrame {
  return {
    now: 0,
    bloom: 1,
    charge: 0,
    finale: -1,
    groups: new Float32Array(groups).fill(-1),
    plates: new Float32Array(plates).fill(-1),
  };
}

/** The completion runs faster than its own 1600 ms on both clocks: the
 * entry's cover lifts 120 ms after the light (the layer fades out with
 * it), and the page's scene ends on the owner's art at 100 %. */
export const CRESCENDO_ENTRY_PACE = 1.45;
export const CRESCENDO_SCROLL_PACE = 1.6;

/** The frame at time t on a clock in ms (the entry's suit clock, or the
 * page's playhead × its play's length). `fits` are the plates' fit times,
 * `locks` each group's seat (< 0: none), `final` the light's start, all on
 * that clock; `chargeMs` how long before the light the charge builds, and
 * `pace` the completion's speed. */
export function clockCrescendoFrame(
  frame: CrescendoFrame,
  t: number,
  fits: Float32Array | Float64Array,
  locks: Float32Array | Float64Array,
  final: number,
  chargeMs: number,
  pace: number,
) {
  frame.now = t;
  // (Only before the light: the completion takes the charge's bloom over.)
  frame.charge = t < final ? smooth(span(t, final - chargeMs, final - chargeMs * 0.07)) : 0;
  frame.finale = t >= final ? (t - final) * pace : -1;
  if (frame.finale >= CRESCENDO_FINALE_MS) frame.finale = -1;
  for (let g = 0; g < frame.groups.length; g += 1) {
    const at = locks[g];
    const age = t - at;
    frame.groups[g] = at > 0 && age >= 0 && age < CRESCENDO_GROUP_MS ? age : -1;
  }
  for (let n = 0; n < frame.plates.length; n += 1) {
    const age = t - fits[n];
    frame.plates[n] = fits[n] > 0 && age >= 0 && age < CRESCENDO_PLATE_MS ? age : -1;
  }
  return frame;
}

/** Only the charge and the completion remain (kept from the source; S-Quasar
 * plays the plates and the groups over its skin). */
export function quietCrescendo(frame: CrescendoFrame) {
  frame.groups.fill(-1);
  frame.plates.fill(-1);
  return frame;
}

/** Whether a frame still has anything of the crescendo's to animate while
 * the caller's own inputs are still. */
export function crescendoBusy(frame: CrescendoFrame) {
  if (frame.finale >= 0 || frame.charge > 0.02) return true;
  for (let g = 0; g < frame.groups.length; g += 1) if (frame.groups[g] >= 0) return true;
  for (let n = 0; n < frame.plates.length; n += 1) if (frame.plates[n] >= 0) return true;
  return false;
}

/* The completion's envelopes, each 0 outside its window and continuous
   inside it, in ms since completion. Exported for the tests: nothing pops in
   and nothing is left on when the play ends. */
export const finale = {
  /** The reactor's flash: the charge's bloom carried over, then gone. */
  flash: (a: number) => (a < 0 || a >= 300 ? 0 : Math.pow(1 - a / 300, 2)),
  /** The shock shells' reach (0–1) and light. */
  shockReach: (a: number, ms: number) => (a < 0 ? 0 : outCubic(a / ms)),
  shockLight: (a: number, ms: number) =>
    a < 0 || a >= ms ? 0 : smooth(a / 40) * Math.pow(1 - a / ms, 1.5),
  /** The scale-punch echo of the armour's lines: its scale and light. */
  echoScale: (a: number) => 1 + 0.085 * outCubic(a / 460),
  echoLight: (a: number) => (a < 0 || a >= 460 ? 0 : smooth(a / 50) * Math.pow(1 - a / 460, 2)),
  /** The line wave from the reactor: its reach and light. */
  waveReach: (a: number) => (a < 0 ? 0 : outCubic(a / 780)),
  waveLight: (a: number) => (a < 0 || a >= 780 ? 0 : smooth(a / 60) * (1 - Math.pow(a / 780, 3))),
  /** The whole suit's lines, glowing, then settling. */
  linesGlow: (a: number) => smooth(span(a, 60, 380)) * (1 - smooth(span(a, 480, 1500))),
  /** The rim light on the silhouette. */
  rim: (a: number) => smooth(span(a, 0, 220)) * (1 - smooth(span(a, 620, CRESCENDO_FINALE_MS))),
  /** The visor's lens glint. */
  glint: (a: number) => smooth(span(a, 170, 270)) * (1 - smooth(span(a, 330, 900))),
  /** The reactor's and driver's bloom, easing to rest. */
  settle: (a: number) =>
    smooth(span(a, 0, 120)) *
    (1 - smooth(span(a, 300, CRESCENDO_FINALE_MS))) *
    (0.82 + 0.18 * Math.cos(a / 150)),
} as const;

/* ---------------- the armour's lines, from the art ---------------- */

/** The rim's two lights: water-blue (key), violet (fill). */
export const RIM_KEY = [120, 208, 255] as const;
export const RIM_FILL = [178, 120, 255] as const;

/** From the figure's pixels (straight RGBA, w x h): the panel lines as a
 * star-white edge map, and the silhouette's rim (water-blue where the key
 * light from the upper left catches it, violet where the fill from the
 * right does). Both straight RGBA, w x h. */
export function crescendoLines(rgba: Uint8ClampedArray, w: number, h: number) {
  const size = w * h;
  const luma = new Float32Array(size);
  for (let i = 0; i < size; i += 1) {
    const o = i * 4;
    luma[i] = ((rgba[o] * 0.299 + rgba[o + 1] * 0.587 + rgba[o + 2] * 0.114) * rgba[o + 3]) / 255;
  }
  const edge = new Uint8ClampedArray(size * 4);
  const rim = new Uint8ClampedArray(size * 4);
  const d = Math.max(2, Math.round(w / 110));
  const alphaAt = (x: number, y: number) =>
    x < 0 || y < 0 || x >= w || y >= h ? 0 : rgba[(y * w + x) * 4 + 3];
  for (let y = 0; y < h; y += 1)
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x;
      const o = i * 4;
      if (x > 0 && y > 0 && x < w - 1 && y < h - 1) {
        const gx =
          luma[i - w + 1] +
          2 * luma[i + 1] +
          luma[i + w + 1] -
          luma[i - w - 1] -
          2 * luma[i - 1] -
          luma[i + w - 1];
        const gy =
          luma[i + w - 1] +
          2 * luma[i + w] +
          luma[i + w + 1] -
          luma[i - w - 1] -
          2 * luma[i - w] -
          luma[i - w + 1];
        const g = Math.sqrt(gx * gx + gy * gy);
        if (g > 110) {
          edge[o] = 206;
          edge[o + 1] = 236;
          edge[o + 2] = 255;
          edge[o + 3] = Math.min(255, (g - 110) * 0.7);
        }
      }
      const a = rgba[o + 3];
      if (a > 40) {
        const key = 1 - alphaAt(x - d, y - d) / 255;
        const fill = 1 - alphaAt(x + d, y) / 255;
        const light = Math.max(key, fill);
        if (light > 0.04) {
          const total = key + fill;
          const k = key / total;
          rim[o] = RIM_KEY[0] * k + RIM_FILL[0] * (1 - k);
          rim[o + 1] = RIM_KEY[1] * k + RIM_FILL[1] * (1 - k);
          rim[o + 2] = RIM_KEY[2] * k + RIM_FILL[2] * (1 - k);
          rim[o + 3] = light * a;
        }
      }
    }
  return { edge, rim };
}

/* ---------------- the engine ---------------- */

/** Water-blue, violet, gold. */
export const CRESCENDO_TONES = ["132 214 255", "178 120 255", "255 222 150"] as const;
const TONES = CRESCENDO_TONES;
const GLINT = "rgb(244 250 255)";
const RING = "rgb(132 214 255)";
const SHELL = "rgb(244 250 255)";
const SHELL_FRINGE = "rgb(170 150 255)";
const GROUND = "rgb(176 226 255)";
const GROUND_GOLD = "rgb(255 214 140)";

export type CrescendoLayers = {
  back: CanvasRenderingContext2D;
  front: CanvasRenderingContext2D;
  /** The figure's scale in CSS px (for hairlines) and how far the canvas
   * reaches left/right of the figure's axis and above/below the reactor,
   * in figure px (so nothing meets a canvas edge while still lit). */
  scale: number;
  reachX: number;
  reachUp: number;
  reachDown: number;
};

export type CrescendoArt = {
  edge: CanvasImageSource | null;
  rim: CanvasImageSource | null;
};

export class CrescendoEngine {
  private suit: CrescendoSuit;
  private tier: CrescendoTier;
  private sprites: HTMLCanvasElement[] = [];
  private flare: HTMLCanvasElement | null = null;
  private art: CrescendoArt = { edge: null, rim: null };
  private level: (typeof CRESCENDO_LEVELS)[number];

  constructor(suit: CrescendoSuit, tier: CrescendoTier) {
    this.suit = suit;
    this.tier = tier;
    this.level = CRESCENDO_LEVELS[Math.min(CRESCENDO_LEVELS.length - 1, Math.max(0, tier.level))];
    // The sprites are the kit's (one set for every engine).
    const kit = crescendoKit();
    if (kit) {
      this.sprites = kit.sprites;
      this.flare = kit.flare;
    }
  }

  /** The armour's lines (crescendoLines, as canvases), once they are
   * ready. The engine does not own them (the layer shares one set between
   * the entry and the page). */
  setArt(art: CrescendoArt) {
    this.art = art;
  }

  /* -- draw passes: allocation-free from here -- */

  get wantsArt() {
    return this.tier.edge > 0 && !this.art.edge;
  }

  draw(layers: CrescendoLayers, frame: CrescendoFrame) {
    const level = this.level;
    const back = layers.back;
    const front = layers.front;
    const px = 1 / Math.max(0.05, layers.scale);
    back.globalCompositeOperation = "lighter";
    front.globalCompositeOperation = "lighter";
    this.drawPlates(front, frame);
    if (level.edges && this.art.edge) this.drawGroupLines(front, frame);
    if (frame.charge > 0.01 && frame.finale < 0) this.drawCharge(back, front, frame, layers, px);
    if (frame.finale >= 0) this.drawFinale(back, front, frame, layers, level, px);
    back.globalAlpha = 1;
    front.globalAlpha = 1;
    back.globalCompositeOperation = "source-over";
    front.globalCompositeOperation = "source-over";
  }

  /** Each settling plate's micro-flash: a four-point glint on its seat. */
  private drawPlates(front: CanvasRenderingContext2D, frame: CrescendoFrame) {
    const plates = this.suit.plates;
    front.fillStyle = GLINT;
    for (let n = 0; n < frame.plates.length; n += 1) {
      const age = frame.plates[n];
      if (age < 0) continue;
      const k = age / CRESCENDO_PLATE_MS;
      const o = n * 6;
      const sx = plates[o];
      const sy = plates[o + 1];
      const light = smooth(k * 6) * (1 - k) * (1 - k);
      // The glint: a four-point star on the seat.
      const reach = (10 + 26 * outCubic(k * 1.6)) * (0.8 + 0.4 * hash(n, 61));
      const thin = 1.6 + 2.2 * (1 - k);
      front.globalAlpha = light;
      front.beginPath();
      front.moveTo(sx - reach, sy);
      front.lineTo(sx, sy - thin);
      front.lineTo(sx + reach, sy);
      front.lineTo(sx, sy + thin);
      front.closePath();
      front.moveTo(sx, sy - reach * 0.7);
      front.lineTo(sx + thin, sy);
      front.lineTo(sx, sy + reach * 0.7);
      front.lineTo(sx - thin, sy);
      front.closePath();
      front.fill();
      if (this.sprites.length) {
        const r = 16 + 22 * k;
        front.globalAlpha = 0.8 * light;
        front.drawImage(this.sprites[n % 3 === 2 ? 2 : 0], sx - r, sy - r, r * 2, r * 2);
      }
    }
    front.globalAlpha = 1;
  }

  /** The armour's lines inside a band about (x, y): radius r, width w. */
  private band(
    context: CanvasRenderingContext2D,
    image: CanvasImageSource,
    x: number,
    y: number,
    r: number,
    w: number,
    alpha: number,
  ) {
    if (alpha <= 0.01) return;
    context.save();
    context.beginPath();
    context.arc(x, y, r + w / 2, 0, Math.PI * 2);
    if (r > w / 2) context.arc(x, y, r - w / 2, 0, Math.PI * 2, true);
    context.clip();
    context.globalAlpha = alpha;
    context.drawImage(image, 0, 0, this.suit.width, this.suit.height);
    context.restore();
  }

  /** A group's lock: its light runs out along the panel lines. */
  private drawGroupLines(front: CanvasRenderingContext2D, frame: CrescendoFrame) {
    const edge = this.art.edge;
    if (!edge) return;
    for (let g = 0; g < frame.groups.length; g += 1) {
      const age = frame.groups[g];
      if (age < 0) continue;
      const k = age / CRESCENDO_GROUP_MS;
      const anchor = this.suit.anchors[g];
      const x = anchor[0];
      const y = anchor[1];
      const r = 20 + 300 * outCubic(k);
      const region = this.suit.regions ? this.suit.regions[g] : null;
      front.save();
      if (region) front.clip(region);
      this.band(front, edge, x, y, r, 70, smooth(k * 8) * (1 - k) * (1 - k));
      this.band(front, edge, x, y, r * 0.5, r, 0.4 * smooth(k * 8) * Math.pow(1 - k, 3));
      front.restore();
    }
  }

  /** The charge: rings draw in on the reactor; it and the driver bloom.
   * (No spokes, no streaks: the matter that converges is the skin's cells.) */
  private drawCharge(
    back: CanvasRenderingContext2D,
    front: CanvasRenderingContext2D,
    frame: CrescendoFrame,
    layers: CrescendoLayers,
    px: number,
  ) {
    const c = frame.charge;
    const t = frame.now;
    const cx = this.suit.core[0];
    const cy = this.suit.core[1];
    const reach = Math.min(layers.reachX * 0.92, this.suit.height * 0.34);
    // Two rings drawing in.
    for (let ring = 0; ring < 2; ring += 1) {
      const u = (t / 460 + ring * 0.5) % 1;
      const r = 14 + reach * 0.7 * (1 - u) * (1 - u);
      back.lineWidth = (1 + 2.4 * u) * px;
      back.globalAlpha = 0.55 * c * smooth(u * 4) * (1 - u * 0.3);
      back.strokeStyle = RING;
      back.beginPath();
      back.arc(cx, cy, r, 0, Math.PI * 2);
      back.stroke();
    }
    back.globalAlpha = 1;
    // (Faint: at half light the whole chest went frost-white before the light.)
    if (this.art.edge) this.band(front, this.art.edge, cx, cy, 0, 150 + 190 * c, 0.32 * c);
    this.bloom(front, c * (0.5 + 0.12 * Math.sin(t / 37)), 0.6 + 0.5 * c);
  }

  /** The reactor's and the driver's bloom. */
  private bloom(front: CanvasRenderingContext2D, light: number, size: number) {
    if (!this.sprites.length || light <= 0.01) return;
    const H = this.suit.height;
    const cx = this.suit.core[0];
    const cy = this.suit.core[1];
    const bx = this.suit.belt[0];
    const by = this.suit.belt[1];
    const r = 0.085 * H * size;
    front.globalAlpha = Math.min(1, light);
    front.drawImage(this.sprites[0], cx - r, cy - r, r * 2, r * 2);
    const d = r * 0.62;
    front.globalAlpha = Math.min(1, light * 0.8);
    front.drawImage(this.sprites[2], bx - d * 1.5, by - d * 0.8, d * 3, d * 1.6);
    front.globalAlpha = 1;
  }

  private drawFinale(
    back: CanvasRenderingContext2D,
    front: CanvasRenderingContext2D,
    frame: CrescendoFrame,
    layers: CrescendoLayers,
    level: (typeof CRESCENDO_LEVELS)[number],
    px: number,
  ) {
    const a = frame.finale;
    const large = clamp01(frame.bloom);
    const W = this.suit.width;
    const H = this.suit.height;
    const cx = this.suit.core[0];
    const cy = this.suit.core[1];
    const rx = layers.reachX * 0.97;
    const up = Math.min(layers.reachUp * 0.97, H * 0.62);
    const down = Math.min(layers.reachDown * 0.97, H * 0.62);
    // The settle first (under the impact): the silhouette's rim, the lines.
    if (level.rim && this.art.rim) {
      const rim = finale.rim(a);
      if (rim > 0.01) {
        front.globalAlpha = 0.5 * rim;
        front.drawImage(this.art.rim, 0, 0, W, H);
      }
    }
    if (level.edges && this.art.edge) {
      const glowing = finale.linesGlow(a);
      if (glowing > 0.01) {
        front.globalAlpha = 0.22 * glowing;
        front.drawImage(this.art.edge, 0, 0, W, H);
        // Inner hot-core reinforcement along armor lines
        front.globalAlpha = 0.12 * Math.pow(glowing, 1.8);
        front.drawImage(this.art.edge, 0, 0, W, H);
      }
      this.band(
        front,
        this.art.edge,
        cx,
        cy,
        finale.waveReach(a) * H * 0.8,
        130,
        0.75 * finale.waveLight(a),
      );
      // The punch: the lines' echo swells off the armour (the body is still).
      if (level.echo) {
        const light = finale.echoLight(a);
        if (light > 0.01) {
          const k = finale.echoScale(a);
          front.globalAlpha = 0.45 * light;
          front.drawImage(this.art.edge, cx - cx * k, cy - cy * k, W * k, H * k);
        }
      }
      front.globalAlpha = 1;
    }
    // The shock: a fast thin shell, then a broad one with a violet fringe.
    // (Two shells: four at once, with the ground's two, crowded the beat.)
    this.shell(front, a, 620, 1, 2.4, SHELL, 0.95 * large, cx, cy, rx, up, down, px);
    this.shell(back, a, 1080, 0.86, 10, SHELL_FRINGE, 0.26 * large, cx, cy, rx, up, down, px);
    // The ground ring, under the feet: sharp inner core + broader soft thermal surge
    const ground = finale.shockLight(a, 860) * large;
    if (ground > 0.01) {
      const g = finale.shockReach(a, 860);
      const gy = H * 0.972;
      back.lineWidth = 3 * px;
      back.globalAlpha = 0.7 * ground;
      back.strokeStyle = GROUND;
      back.beginPath();
      back.ellipse(cx, gy, 20 + rx * 0.95 * g, (20 + rx * 0.95 * g) * 0.13, 0, 0, Math.PI * 2);
      back.stroke();
      // Secondary outer dissipation ring
      if (g > 0.15) {
        back.lineWidth = 1.4 * px;
        back.globalAlpha = 0.42 * ground * (1 - g * 0.5);
        back.strokeStyle = GROUND_GOLD;
        back.beginPath();
        back.ellipse(cx, gy, (20 + rx * 0.95 * g) * 0.82, (20 + rx * 0.95 * g) * 0.11, 0, 0, Math.PI * 2);
        back.stroke();
      }
      back.globalAlpha = 1;
    }
    // The motes: a few small lights carried out just behind the thin shell
    // and gone with it (sprites: no ray, no stroke; half the old rays).
    if (a < 620 && large > 0.01 && this.sprites.length) {
      const k = a / 620;
      const count = Math.max(4, Math.floor(this.tier.rays * level.rays * 0.5));
      const reach = finale.shockReach(a, 620);
      const light = 0.7 * finale.shockLight(a, 620) * large;
      for (let i = 0; i < count; i += 1) {
        const angle = (i / count) * Math.PI * 2 + hash(i, 83) * 0.5;
        const share = reach * (0.8 + 0.17 * hash(i, 89));
        const r = (3.5 + 5 * hash(i, 97)) * (1 - 0.4 * k);
        const sin = Math.sin(angle);
        const x = cx + Math.cos(angle) * (6 + rx * share);
        const y = cy + sin * (6 + (sin < 0 ? up : down) * share);
        back.globalAlpha = light * (0.5 + 0.5 * hash(i, 101));
        back.drawImage(this.sprites[0], x - r, y - r, r * 2, r * 2);
      }
      back.globalAlpha = 1;
    }
    // The core and the driver: the bloom, then its easing to rest.
    const flash = finale.flash(a) * large;
    if (flash > 0.01 && this.sprites.length) {
      const r = H * (0.12 + 0.2 * outCubic(a / 300));
      front.globalAlpha = 0.95 * flash;
      front.drawImage(this.sprites[0], cx - r, cy - r, r * 2, r * 2);
      front.globalAlpha = 1;
    }
    this.bloom(front, 0.8 * finale.settle(a), 1.25 - 0.35 * span(a, 0, CRESCENDO_FINALE_MS));
    // The visor's lens glint: a long anamorphic streak, a short cross, the
    // lens's ghosts toward the frame's centre.
    const glint = finale.glint(a);
    if (glint > 0.01 && this.flare && this.sprites.length) {
      const vx = this.suit.visor[0];
      const vy = this.suit.visor[1];
      const k = span(a, 170, 900);
      const long = Math.min(
        rx * 0.98,
        W * (0.3 + 0.45 * Math.sin(Math.PI * Math.min(1, k * 1.5) * 0.5)),
      );
      const thick = 9 + 12 * glint;
      front.globalAlpha = glint;
      front.drawImage(this.flare, vx - long, vy - thick / 2, long * 2, thick);
      front.globalAlpha = 0.7 * glint;
      front.drawImage(this.flare, vx - long * 0.45, vy - thick * 0.22, long * 0.9, thick * 0.44);
      // Secondary needle sharp horizontal core
      front.globalAlpha = 0.85 * Math.pow(glint, 1.4);
      front.drawImage(this.flare, vx - long * 0.75, vy - thick * 0.12, long * 1.5, thick * 0.24);
      front.save();
      front.translate(vx, vy);
      front.rotate(Math.PI / 2);
      front.globalAlpha = 0.6 * glint;
      front.drawImage(this.flare, -long * 0.2, -thick * 0.3, long * 0.4, thick * 0.6);
      front.restore();
      const r = 20 + 20 * glint;
      front.globalAlpha = glint;
      front.drawImage(this.sprites[0], vx - r, vy - r, r * 2, r * 2);
      // Ghosts, down the line from the visor through the reactor.
      for (let ghost = 0; ghost < 3; ghost += 1) {
        const along = 0.42 + ghost * 0.5;
        const gr = (9 + ghost * 7) * (0.7 + 0.3 * glint);
        front.globalAlpha = (0.3 - ghost * 0.07) * glint;
        front.drawImage(
          this.sprites[ghost === 1 ? 1 : 2],
          vx - gr + (ghost - 1) * 5,
          vy + (cy - vy) * along * 2 - gr,
          gr * 2,
          gr * 2,
        );
      }
      front.globalAlpha = 1;
    }
  }

  /** A shock shell: an egg about the standing body, taller than wide, the
   * canvas's own reach on each side. */
  private shell(
    context: CanvasRenderingContext2D,
    a: number,
    ms: number,
    share: number,
    width: number,
    tone: string,
    light: number,
    cx: number,
    cy: number,
    rx: number,
    up: number,
    down: number,
    px: number,
  ) {
    const alpha = finale.shockLight(a, ms) * light;
    if (alpha <= 0.01) return;
    const k = finale.shockReach(a, ms) * share;
    context.lineWidth = width * px * (1.2 - 0.6 * (a / ms));
    context.globalAlpha = alpha;
    context.strokeStyle = tone;
    context.beginPath();
    context.ellipse(cx, cy, 6 + rx * k, 6 + up * k, 0, Math.PI, Math.PI * 2);
    context.ellipse(cx, cy, 6 + rx * k, 6 + down * k, 0, 0, Math.PI);
    context.stroke();
    context.globalAlpha = 1;
  }

  /* -- end of the draw passes -- */

  dispose() {
    // (The sprites are the kit's: released by its owner, releaseCrescendoKit.)
    this.sprites = [];
    this.flare = null;
    this.art = { edge: null, rim: null };
  }
}

/* The engines' sprites (the three glows, the glint's streak): the same for
   every engine, so one set — made ahead where it can be (the layer does, on
   the entry's intent) and released by whoever mounts the engines. */
type CrescendoKit = { sprites: HTMLCanvasElement[]; flare: HTMLCanvasElement };
let KIT: CrescendoKit | null = null;

export function crescendoKit(): CrescendoKit | null {
  if (KIT || typeof document === "undefined") return KIT;
  KIT = {
    sprites: [glow("240 248 255", TONES[0]), glow("246 240 255", TONES[1]), glow("255 246 216", TONES[2])],
    flare: streak(),
  };
  return KIT;
}

export function releaseCrescendoKit() {
  if (!KIT) return;
  for (const canvas of KIT.sprites) canvas.width = canvas.height = 0;
  KIT.flare.width = KIT.flare.height = 0;
  KIT = null;
}

/** A soft round glow: a white-hot centre in `core`, a halo in `tone`. */
function glow(core: string, tone: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const context = canvas.getContext("2d");
  if (context) {
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, `rgb(${core} / 0.98)`);
    gradient.addColorStop(0.12, `rgb(${core} / 0.88)`);
    gradient.addColorStop(0.24, `rgb(${tone} / 0.68)`);
    gradient.addColorStop(0.52, `rgb(${tone} / 0.15)`);
    gradient.addColorStop(1, `rgb(${tone} / 0)`);
    context.fillStyle = gradient;
    context.fillRect(0, 0, 64, 64);
  }
  return canvas;
}

/** The glint's streak: white along the middle, water-blue toward one end,
 * violet toward the other. */
function streak() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 16;
  const context = canvas.getContext("2d");
  if (context) {
    const along = context.createLinearGradient(0, 0, 256, 0);
    along.addColorStop(0, "rgb(132 214 255 / 0)");
    along.addColorStop(0.3, "rgb(132 214 255 / 0.5)");
    along.addColorStop(0.5, "rgb(255 255 255 / 1)");
    along.addColorStop(0.7, "rgb(178 120 255 / 0.5)");
    along.addColorStop(1, "rgb(178 120 255 / 0)");
    context.fillStyle = along;
    context.fillRect(0, 0, 256, 16);
    const across = context.createLinearGradient(0, 0, 0, 16);
    across.addColorStop(0, "rgb(0 0 0 / 0)");
    across.addColorStop(0.5, "rgb(0 0 0 / 1)");
    across.addColorStop(1, "rgb(0 0 0 / 0)");
    context.globalCompositeOperation = "destination-in";
    context.fillStyle = across;
    context.fillRect(0, 0, 256, 16);
  }
  return canvas;
}

/** The armour's lines as canvases, from a painter of the figure (it paints
 * the art into a w x h box and returns false if the art is not here yet).
 * Returns null until then, or where pixels cannot be read. */
export function buildCrescendoArt(
  tier: CrescendoTier,
  suit: CrescendoSuit,
  paint: (context: CanvasRenderingContext2D, w: number, h: number) => boolean,
): CrescendoArt | null {
  if (!tier.edge || typeof document === "undefined") return null;
  const w = tier.edge;
  const h = Math.round((w * suit.height) / suit.width);
  const scratch = document.createElement("canvas");
  scratch.width = w;
  scratch.height = h;
  const context = scratch.getContext("2d", { willReadFrequently: true });
  try {
    if (!context || !paint(context, w, h)) return null;
    const pixels = context.getImageData(0, 0, w, h);
    const { edge, rim } = crescendoLines(pixels.data, w, h);
    const make = (data: Uint8ClampedArray) => {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const image = new ImageData(w, h);
      image.data.set(data);
      canvas.getContext("2d")?.putImageData(image, 0, 0);
      return canvas;
    };
    return { edge: make(edge), rim: make(rim) };
  } catch {
    return null;
  } finally {
    scratch.width = 0;
    scratch.height = 0;
  }
}
