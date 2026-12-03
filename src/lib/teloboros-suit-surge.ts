import { usesTouchBudget } from "./rendering-profile.js";
import {
  NANITE_SKIN,
  NANITE_SKIN_GROUP_BEAT,
  NANITE_SKIN_SCENE_BEATS,
  naniteBodyKnots,
  naniteKnotTime,
  naniteSkinTimeline,
} from "./nanite-skin.ts";
import { fitLiquidFront, liquidProgress } from "./rexonance-liquid-front.js";
import {
  TELOBOROS_RX_DRIVER,
  TELOBOROS_RX_MARKS,
  TELOBOROS_RX_PIECES,
  TELOBOROS_RX_SIZE,
  TELOBOROS_RX_TILE,
  type TeloborosRxGroup,
} from "./teloboros-rx-suit.ts";

/* S-QUASAR SURGE — S-Quasar's own copy of Rexonance's surge (owner,
   2026-12-03: 「レクソナンスのアニメーションに使われているコードや機能をコピー
   してエスクエーサーに流用する」).

   COPIED FROM src/lib/rexonance-suit-surge.ts AT COMMIT 3a1419f6 (1009
   lines). A copy, not a share: Rexonance's file is untouched and stays wired
   to its own suit; a later fix there is ported here by hand.

   As in the source: a light layer over the suit-up engine, two 2D canvases
   (one behind the figure, one in front) in the figure's own coordinates
   (693 x 1040 here) —
   - the swarm: nanite cells round the body, with depth (the far half behind
     the figure, small and dim; the near half in front, with a glow head),
     streaking as they turn;
   - attraction: while a group forms, part of the swarm is pulled off its
     path into a tight vortex on that group, and shards of debris fly in
     from outside along curved paths and dock on its seats;
   - construction scans: a band of each plate's own texels lit as the front
     sweeps it, with a hot leading edge;
   - lock-in: as a group seats, a small impact (rings, a glint, a tight
     bloom) and its plates' afterglow. Small-area light only;
   - the device tier (surgeTier), the sprite, the shard's path, figureIn.

   What is S-Quasar's (the rewiring):
   - the suit: TELOBOROS_RX_* (scripts/build-teloboros-rx-suit.mjs), nine
     groups; the driver (the belt) is worn from the first frame; the ribbons
     run the body's length and have no one seat, so they are fed by the
     debris but have no lock and no scan; the debris docks on a plate's own
     texels;
   - the cascade: S-Quasar's armour is the nanite skin (nanite-skin.ts), one
     liquid front leaving the quasar core — chest and shoulders, waist, arms,
     legs, then the tail, bits and ribbons, the helmet last. The windows are
     read from that skin's own timeline, each plate's from its distance from
     the core, so the scans and the locks land where the liquid is;
   - the clock: both S-Quasar scenes play the engine on an exact playhead, so
     every value here is closed-form in what the caller passes (the progress
     and a clock in ms that is itself a function of the playhead). Nothing
     flows or strikes on wall time, nothing is governed by frame timing: the
     same playhead draws the same frame, and scrubbing back undoes it;
   - the tones: water-blue and deep blue, violet and crimson crystals, gold
     edges, star-white glints (no pink; nothing saturated red lights);
   - the motif: the swarm rides the ouroboros — one closed coil, up the body
     on one strand and down on the other, meeting at the crown and the soles
     — and the body's bands, with the bits as satellites on wide orbits; a
     lock's spikes are a star glint; a scan ends in a gold lip, not brackets;
   - the cost: Rexonance's surge stands down while its skin grows, S-Quasar's
     plays through the whole build, so its two busiest passes are drawn the
     cheap way — a plate's scan is one sheen strip laid along its fitted
     front and cut to the armour's silhouette (the source clips each ring to
     the plate's texels), and the dust's heads are filled points, one batch
     a tone (the source draws a sprite a head).

   Not carried over: the camera's shake and the scroll's push (an S-Quasar
   suit-up never moves the body), the final lock's larger bloom and embers
   (the one large light is the crescendo's completion), the frame governor
   (it made the same playhead draw differently), the corner brackets, and the
   entry's own frame (the entry plays the same engine on the same progress).

   Nothing is allocated per frame (scripts/teloboros-surge.test.mjs). */

const W = TELOBOROS_RX_SIZE.width;
const H = TELOBOROS_RX_SIZE.height;
const AXIS = TELOBOROS_RX_MARKS.core[0];
const CORE_Y = TELOBOROS_RX_MARKS.core[1];
const TILE = TELOBOROS_RX_TILE;

/** The groups in the order the skin's front completes them. */
export const SURGE_GROUPS: readonly TeloborosRxGroup[] = [
  "chest",
  "shoulders",
  "waist",
  "arms",
  "legs",
  "tail",
  "bits",
  "ribbon",
  "helm",
];
/** Groups whose seat is no one place (the ribbons run the body's length):
 * they are scanned and fed, but have no lock-in impact. */
const NO_LOCK: readonly TeloborosRxGroup[] = ["ribbon"];

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
export const surgeSpan = (x: number, from: number, to: number) =>
  to > from ? clamp01((x - from) / (to - from)) : x >= to ? 1 : 0;
const hash = (a: number, b: number) => {
  const h = Math.imul(a * 374761393 + b * 668265263, 1274126177) >>> 0;
  return ((h ^ (h >>> 13)) % 10007) / 10007;
};
const frac = (x: number) => x - Math.floor(x);

/* ---------------- the suit's data, prepared once ---------------- */

/** How far the skin's front has to run from the core to (x, y): straight,
 * except down an arm, which it reaches through that side's shoulder. */
function reachOf(group: TeloborosRxGroup, x: number, y: number) {
  if (group === "arms") {
    const joint = TELOBOROS_RX_MARKS.joints[x < AXIS ? 1 : 2];
    return (
      Math.hypot(joint[0] - AXIS, joint[1] - CORE_Y) + Math.hypot(x - joint[0], y - joint[1])
    );
  }
  return Math.hypot(x - AXIS, y - CORE_Y);
}

export type SurgePiece = {
  id: string;
  group: number;
  x: number;
  y: number;
  w: number;
  h: number;
  seat: readonly [number, number];
  /** The nearest and the farthest of its texels from the core (reachOf). */
  near: number;
  far: number;
  /** Its micro-tiles: x, y (figure px, top left) and `along` (0 where the
   * front enters it, 1 where it leaves). */
  tiles: Float32Array;
};

let PIECES: SurgePiece[] | null = null;
/** The plates that assemble (the driver is on the body from the start). */
export function surgePieces(): SurgePiece[] {
  if (PIECES) return PIECES;
  PIECES = TELOBOROS_RX_PIECES.filter((piece) => !TELOBOROS_RX_DRIVER.includes(piece.id)).map(
    (piece) => {
      const bits = Uint8Array.from(atob(piece.tiles), (c) => c.charCodeAt(0));
      const cols = Math.ceil(piece.w / TILE);
      const rows = Math.ceil(piece.h / TILE);
      const out: number[] = [];
      let near = Infinity;
      let far = -Infinity;
      for (let row = 0; row < rows; row += 1)
        for (let col = 0; col < cols; col += 1) {
          const i = row * cols + col;
          if (!(bits[i >> 3] & (1 << (i & 7)))) continue;
          const cx = piece.x + (col + 0.5) * TILE;
          const cy = piece.y + (row + 0.5) * TILE;
          // The helmet rises from the neck (its own seam); every other
          // plate is met by the front on its way out from the core.
          const reach = piece.group === "helm" ? piece.y + piece.h - cy : reachOf(piece.group, cx, cy);
          near = Math.min(near, reach);
          far = Math.max(far, reach);
          out.push(piece.x + col * TILE, piece.y + row * TILE, reach);
        }
      const run = Math.max(1, far - near);
      for (let i = 2; i < out.length; i += 3) out[i] = (out[i] - near) / run;
      return {
        id: piece.id,
        group: SURGE_GROUPS.indexOf(piece.group),
        x: piece.x,
        y: piece.y,
        w: piece.w,
        h: piece.h,
        seat: piece.seat,
        near: Number.isFinite(near) ? near : 0,
        far: Number.isFinite(far) ? far : 1,
        tiles: new Float32Array(out),
      };
    },
  );
  return PIECES;
}

/** Each group's anchor (its plates' centre) and box. */
function groupFrames(pieces: SurgePiece[]) {
  return SURGE_GROUPS.map((_, g) => {
    const own = pieces.filter((piece) => piece.group === g);
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    let sx = 0;
    let sy = 0;
    for (const piece of own) {
      x0 = Math.min(x0, piece.x);
      y0 = Math.min(y0, piece.y);
      x1 = Math.max(x1, piece.x + piece.w);
      y1 = Math.max(y1, piece.y + piece.h);
      sx += piece.x + piece.w / 2;
      sy += piece.y + piece.h / 2;
    }
    const n = Math.max(1, own.length);
    const anchor = own.length ? [sx / n, sy / n] : [AXIS, H / 2];
    // Where its lock strikes: a group with plates on both sides of the body
    // (shoulders, arms, legs) seats on each side, not in the air between.
    const sides = [0, 0, 0, 0, 0, 0];
    for (const piece of own) {
      const cx = piece.x + piece.w / 2;
      if (Math.abs(cx - AXIS) < 60) continue;
      const side = cx < AXIS ? 0 : 3;
      sides[side] += cx;
      sides[side + 1] += piece.y + piece.h / 2;
      sides[side + 2] += 1;
    }
    const spots =
      sides[2] > 0 && sides[5] > 0 && sides[2] + sides[5] === own.length
        ? [sides[0] / sides[2], sides[1] / sides[2], sides[3] / sides[5], sides[4] / sides[5]]
        : [anchor[0], anchor[1]];
    return {
      anchor,
      spots,
      box: own.length ? [x0, y0, x1 - x0, y1 - y0] : [AXIS - 40, H / 2 - 40, 80, 80],
      pieces: own,
    };
  });
}

/** The armour's half width at figure height y (for the swarm's paths). */
function bodyHalf(y: number) {
  const k = y / H;
  if (k < 0.14) return 80;
  if (k < 0.32) return 230;
  if (k < 0.56) return 215;
  return 175;
}

/* ---------------- the device tier ---------------- */

export type SurgeTier = { swarm: number; shards: number; dpr: number; name: string };

/** Particle counts by device, as the source's. (Owner, 2026-11-23: in high
 * quality every device draws the desktop tier; tablet, phone and constrained
 * phone (≤ 4 GB or ≤ 4 cores on touch) are the lightweight renderer's
 * tiers.) */
export function surgeTier(): SurgeTier {
  const nav = globalThis.navigator as
    | (Navigator & { deviceMemory?: number; hardwareConcurrency?: number })
    | undefined;
  const coarse = usesTouchBudget(
    globalThis.matchMedia?.("(pointer: coarse), (any-pointer: coarse)").matches,
  );
  const memory = nav?.deviceMemory;
  const cores = nav?.hardwareConcurrency ?? 0;
  const short = Math.min(globalThis.innerWidth || 0, globalThis.innerHeight || 0);
  const ratio = globalThis.devicePixelRatio || 1;
  if (!coarse) return { swarm: 1100, shards: 160, dpr: Math.min(ratio, 1.5), name: "desktop" };
  if ((memory !== undefined && memory <= 4) || (cores > 0 && cores <= 4))
    return { swarm: 240, shards: 48, dpr: 1, name: "low" };
  const touch = Math.min(ratio, 1.5);
  if (short >= 700) return { swarm: 560, shards: 96, dpr: touch, name: "tablet" };
  return { swarm: 380, shards: 64, dpr: touch, name: "phone" };
}

/* ---------------- the frame's inputs ---------------- */

export type SurgeFrame = {
  /** The caller's clock (ms), itself a function of the playhead: the
   * swarm's flow. */
  now: number;
  /** The swarm's presence, 0–1. */
  swarm: number;
  /** The swarm's implosion into the core, 0–1. */
  implode: number;
  /** Each group's pull on the swarm, 0–1 (SURGE_GROUPS order). */
  pull: Float32Array;
  /** Each group's debris flight, 0–1 (0: not yet, 1: docked). */
  debris: Float32Array;
  /** Each plate's construction scan, 0–1 (surgePieces order; ≤0 or ≥1 idle). */
  scans: Float32Array;
  /** ms since each group seated on the caller's clock (< 0: not yet or none). */
  locks: Float32Array;
};

export function createSurgeFrame(): SurgeFrame {
  return {
    now: 0,
    swarm: 0,
    implode: 0,
    pull: new Float32Array(SURGE_GROUPS.length),
    debris: new Float32Array(SURGE_GROUPS.length),
    scans: new Float32Array(surgePieces().length),
    locks: new Float32Array(SURGE_GROUPS.length).fill(-1),
  };
}

/* ---------------- the engine ---------------- */

/** Water-blue, violet, gold (the swarm, the sprites). */
export const SURGE_TONES = ["104 204 255", "178 120 255", "255 222 150"] as const;
const TONE_CSS = SURGE_TONES.map((tone) => `rgb(${tone})`);
/** The debris: violet crystal, gold, water-blue, crimson crystal — the
 * streak, then the shard itself. */
export const SHARD_TONES = [
  ["rgb(178 120 255)", "rgb(226 208 255)"],
  ["rgb(255 214 140)", "rgb(255 238 196)"],
  ["rgb(120 208 255)", "rgb(212 240 255)"],
  ["rgb(196 64 112)", "rgb(236 156 184)"],
] as const;
const SCAN_BAND = "104 204 255";
const SCAN_EDGE = "236 246 255";
const SCAN_LIP = "255 214 140";
const SHEEN_W = 64;
/** The dust's heads, a tone lighter than its streaks. */
const HEAD_CSS = ["rgb(206 236 255)", "rgb(226 208 255)", "rgb(255 240 206)"] as const;
/** The scan's band behind its head, in the plate's along. */
const SCAN_RUN = 0.2;
const LOCK_GLOW = "rgb(120 196 255)";
const LOCK_RING = "rgb(132 214 255)";
const LOCK_GOLD = "rgb(255 214 140)";
const LOCK_GLINT = "rgb(240 248 255)";
/** A lock's play on the caller's clock, ms, and how long after one side of
 * a two-sided group the other strikes. */
export const SURGE_LOCK_MS = 820;
export const LOCK_STAGGER_MS = 70;
/** An expanding ring's reach over its play: out past 1 (about 6 %) and back
 * (owner: expanding things bounce, with a spring's overshoot). */
const spring = (k: number) => {
  const u = clamp01(k) - 1;
  return 1 + 2.3 * u * u * u + 1.3 * u * u;
};

/** The swarm's three paths. */
const COIL = 0;
const BAND = 1;
const SATELLITE = 2;
/** The ouroboros: turns of each strand up the body, and one loop's time. */
const COIL_TURNS = 2.5;
const COIL_LOOP_MS = 24000;
/** The body's bands (shares of the figure's height). */
const BANDS = [0.16, 0.27, 0.41, 0.6, 0.8] as const;
/** The bits' satellites. */
const SATELLITES = 5;

export type SurgeView = {
  /** The canvases' CSS size. */
  width: number;
  height: number;
  /** Where the figure's (0, 0) sits on the canvases (CSS px), and its scale. */
  x: number;
  y: number;
  scale: number;
};

export type SurgeLayers = {
  back: CanvasRenderingContext2D;
  front: CanvasRenderingContext2D;
  scale: number;
  ratio: number;
  reachX: number;
  reachUp: number;
  reachDown: number;
};

export class SurgeEngine {
  private back: CanvasRenderingContext2D | null;
  private front: CanvasRenderingContext2D | null;
  private backCanvas: HTMLCanvasElement;
  private frontCanvas: HTMLCanvasElement;
  private tier: SurgeTier;
  /** The canvases' box and the figure in it, as last measured. */
  view: SurgeView = { width: 0, height: 0, x: 0, y: 0, scale: 1 };
  private ratio = 1;
  private pieces = surgePieces();
  /** Each piece's scan as a liquid front over its texels (fitted to the
   * tiles' `along`): the scan sweeps as a band, no tile ever shows. */
  private scanFronts = surgeFronts();
  /** Plates that are scanned: all but those of a group with no one seat
   * (a ribbon's box spans the body; its sheen would sweep the armour). */
  private scanned = this.pieces.map((piece) => !NO_LOCK.includes(SURGE_GROUPS[piece.group]));
  /** The scan's sheen across its front, tail to head: the water-blue band,
   * the hot leading edge, the gold lip. Drawn once. */
  private sheen: HTMLCanvasElement | null = null;
  private groups = surgeGroups();
  /** Swarm: phase, speed, band height or satellite, path, radius, tone,
   * size, seed. */
  private swarm: Float32Array;
  private swarmCount: number;
  /** Each cell's place this frame: x, y, depth, and its streak's tail. */
  private pos: Float32Array;
  /** Depth bands per canvas: two on desktop, one on touch tiers (half the
   * stroke batches). */
  private bands: number;
  private focusGroup = -1;
  private focusPull = 0;
  /** Shards: group, angle, distance, bend, delay, target x, target y, size. */
  private shards: Float32Array;
  private shardCount: number;
  private sprites: HTMLCanvasElement[] = [];
  private glows: (SurgeGlow | null)[] = [];
  private drawn = false;
  private surfaces: SurgeLayers | null = null;
  /** The finished figure (its alpha is the armour's silhouette): the scans
   * are cut to it, so a plate's sheen never shows its 9 px texels in the
   * air. Until it is given there are no scans. */
  silhouette: CanvasImageSource | null = null;
  /** Stands the swarm, the debris, the scans and the locks down: the
   * canvases are still cleared and set to figure space for the passes drawn
   * over them. */
  quiet = false;

  constructor(backCanvas: HTMLCanvasElement, frontCanvas: HTMLCanvasElement, tier: SurgeTier) {
    this.backCanvas = backCanvas;
    this.frontCanvas = frontCanvas;
    this.tier = tier;
    this.back = backCanvas.getContext("2d");
    this.front = frontCanvas.getContext("2d");
    this.swarmCount = tier.swarm;
    this.swarm = new Float32Array(tier.swarm * 8);
    this.pos = new Float32Array(tier.swarm * 5);
    this.bands = tier.name === "desktop" ? 2 : 1;
    for (let i = 0; i < tier.swarm; i += 1) {
      const o = i * 8;
      const k = hash(i, 11);
      // Eleven in twenty ride the coil, six the bands, three the satellites.
      const path = i % 20 < 11 ? COIL : i % 20 < 17 ? BAND : SATELLITE;
      this.swarm[o + 3] = path;
      if (path === COIL) {
        this.swarm[o] = hash(i, 3);
        this.swarm[o + 1] = 1 / COIL_LOOP_MS;
        this.swarm[o + 2] = 0;
        // (Close to the strand: the coil reads as one body, not as dust.)
        this.swarm[o + 4] = 2 + 22 * Math.pow(hash(i, 17), 1.6);
      } else if (path === BAND) {
        this.swarm[o] = hash(i, 3) * Math.PI * 2;
        // Most turn one way; a few against it, for depth.
        this.swarm[o + 1] = (k < 0.86 ? 1 : -0.7) * (0.0011 + 0.0016 * hash(i, 5));
        this.swarm[o + 2] = BANDS[Math.floor(hash(i, 7) * BANDS.length) % BANDS.length] * H;
        this.swarm[o + 4] = 4 + 22 * Math.pow(hash(i, 17), 1.6);
      } else {
        const satellite = Math.floor(hash(i, 7) * SATELLITES) % SATELLITES;
        this.swarm[o] = hash(satellite, 131) * Math.PI * 2;
        this.swarm[o + 1] = (satellite % 2 ? -1 : 1) * (0.0009 + 0.0005 * hash(satellite, 137));
        this.swarm[o + 2] = satellite;
        this.swarm[o + 4] = 2 + 11 * hash(i, 17);
      }
      this.swarm[o + 5] = i % 9 === 0 ? 2 : i % 3 === 0 ? 1 : 0;
      this.swarm[o + 6] = 0.6 + 1.6 * hash(i, 19);
      this.swarm[o + 7] = hash(i, 23);
    }
    this.shardCount = tier.shards;
    this.shards = new Float32Array(tier.shards * 8);
    for (let i = 0; i < tier.shards; i += 1) {
      const o = i * 8;
      const g = i % SURGE_GROUPS.length;
      const own = this.groups[g].pieces;
      const piece = own[Math.floor(hash(i, 29) * own.length) % Math.max(1, own.length)];
      // It docks on the plate itself: one of its texels (S-Quasar's plates
      // are regions of one skin; a ribbon's seam is the frame's top edge).
      const texel = piece ? (Math.floor(hash(i, 61) * (piece.tiles.length / 3)) % (piece.tiles.length / 3)) * 3 : 0;
      const target = piece
        ? [piece.tiles[texel] + TILE / 2, piece.tiles[texel + 1] + TILE / 2]
        : this.groups[g].anchor;
      this.shards[o] = g;
      this.shards[o + 1] = hash(i, 31) * Math.PI * 2;
      this.shards[o + 2] = H * (0.32 + 0.38 * hash(i, 37));
      this.shards[o + 3] = (hash(i, 41) - 0.5) * 1.6;
      this.shards[o + 4] = hash(i, 43) * 0.62;
      this.shards[o + 5] = target[0] + (hash(i, 47) - 0.5) * TILE;
      this.shards[o + 6] = target[1] + (hash(i, 53) - 0.5) * TILE;
      this.shards[o + 7] = 2.2 + 3.4 * hash(i, 59);
    }
    // The sprites are the kit's (one set for every engine; never made in a
    // frame, and not at a mount when the kit was made ahead).
    const kit = surgeKit();
    if (kit) {
      this.sheen = kit.sheen;
      this.sprites = kit.sprites;
      this.glows = kit.glows;
    }
  }

  /** The canvases' box and the figure in it (CSS px). */
  resize(view: SurgeView) {
    this.view = view;
    const ratio = this.tier.dpr;
    this.ratio = ratio;
    const width = Math.max(1, Math.round(view.width * ratio));
    const height = Math.max(1, Math.round(view.height * ratio));
    if (this.backCanvas.width !== width) this.backCanvas.width = width;
    if (this.backCanvas.height !== height) this.backCanvas.height = height;
    if (this.frontCanvas.width !== width) this.frontCanvas.width = width;
    if (this.frontCanvas.height !== height) this.frontCanvas.height = height;
    this.drawn = true;
    const { back, front } = this;
    if (!back || !front || !view.width) {
      this.surfaces = null;
      return;
    }
    const [cx, cy] = TELOBOROS_RX_MARKS.core;
    const left = view.x / view.scale + cx;
    const right = (view.width - view.x) / view.scale - cx;
    this.surfaces = {
      back,
      front,
      scale: view.scale,
      // Backing px per CSS px (the device tier's cap): the unit of a point.
      ratio,
      reachX: Math.max(1, Math.min(left, right)),
      reachUp: Math.max(1, view.y / view.scale + cy),
      reachDown: Math.max(1, (view.height - view.y) / view.scale - cy),
    };
  }

  /** The groups' anchors (figure px), in SURGE_GROUPS order. */
  anchors() {
    return surgeAnchors();
  }

  /* -- draw passes: allocation-free from here -- */

  /** The canvases as the last draw left them (figure space), for the
   * crescendo's pass over the same two layers (teloboros-suit-crescendo.ts):
   * the figure's scale, and how far the canvases reach from the core in
   * figure px. Null before the first draw. */
  layers(): SurgeLayers | null {
    return this.drawn ? this.surfaces : null;
  }

  clear() {
    if (!this.drawn) return;
    this.drawn = false;
    this.wipe(this.back);
    this.wipe(this.front);
  }

  private wipe(context: CanvasRenderingContext2D | null) {
    if (!context) return;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, context.canvas.width, context.canvas.height);
  }

  /** Cleared, in figure space, adding light. */
  private begin(context: CanvasRenderingContext2D) {
    const r = this.ratio;
    const s = this.view.scale * r;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, context.canvas.width, context.canvas.height);
    context.setTransform(s, 0, 0, s, this.view.x * r, this.view.y * r);
    context.globalCompositeOperation = "lighter";
    context.globalAlpha = 1;
  }

  draw(frame: SurgeFrame) {
    const back = this.back;
    const front = this.front;
    if (!back || !front || !this.view.width) return;
    const scale = this.view.scale;
    this.begin(back);
    this.begin(front);
    this.drawn = true;
    if (!this.quiet) {
      // The scans first, alone on the front canvas, cut to the armour.
      if (this.silhouette && this.drawScans(front, frame)) {
        front.globalAlpha = 1;
        front.globalCompositeOperation = "destination-in";
        front.drawImage(this.silhouette, 0, 0, W, H);
        front.globalCompositeOperation = "lighter";
      }
      this.drawSwarm(back, front, frame, scale);
      this.drawShards(front, frame, scale);
      this.drawLocks(back, front, frame, scale);
    }
    back.globalAlpha = 1;
    front.globalAlpha = 1;
    back.globalCompositeOperation = "source-over";
    front.globalCompositeOperation = "source-over";
  }

  /* A cell's position at clock time `t`, into out[0..2] (x, y, depth). */
  private place(i: number, t: number, frame: SurgeFrame, out: Float32Array) {
    const p = this.swarm;
    const o = i * 8;
    const seed = p[o + 7];
    const path = p[o + 3];
    let x: number;
    let y: number;
    let z: number;
    let angle: number;
    if (path === COIL) {
      // The ouroboros: one closed coil. A cell climbs the body on one
      // strand and comes down on the other, the two meeting on the axis at
      // the crown and at the soles.
      const s = frac(p[o] + p[o + 1] * t);
      const u = s < 0.5 ? s * 2 : 2 - s * 2;
      y = H * (0.97 - 0.93 * u);
      angle = COIL_TURNS * Math.PI * 2 * u + (s < 0.5 ? 0 : Math.PI);
      const taper = Math.sqrt(Math.sin(Math.PI * u));
      const radius = (bodyHalf(y) * 0.86 + p[o + 4] * (1.15 - 0.25 * frame.swarm)) * (0.2 + 0.8 * taper);
      x = AXIS + Math.cos(angle) * radius;
      z = Math.sin(angle);
      y += z * 10;
    } else if (path === BAND) {
      // A band round the body at its own height.
      angle = p[o] + p[o + 1] * t;
      y = p[o + 2];
      const radius = bodyHalf(y) + p[o + 4] * (1.15 - 0.25 * frame.swarm);
      x = AXIS + Math.cos(angle) * radius + Math.sin(t * 0.0021 + seed * 9) * 6;
      z = Math.sin(angle);
      // Squash the orbit's height a little with depth (a perspective tilt).
      y += z * 14 + Math.sin(angle * 2 + seed * 6) * 4;
    } else {
      // A bit's satellite: a tight cluster on a wide, tilted orbit about
      // the upper body.
      const satellite = p[o + 2];
      angle = p[o] + p[o + 1] * t;
      const local = seed * Math.PI * 2 + t * 0.004;
      const rx = W * (0.36 + 0.035 * satellite);
      z = Math.sin(angle);
      x = AXIS + Math.cos(angle) * rx + Math.cos(local) * p[o + 4];
      y = H * (0.1 + 0.06 * satellite) + z * (46 + 12 * satellite) + Math.sin(local) * p[o + 4] * 0.7;
    }
    // Attraction: every second cell answers the forming group's pull.
    if ((i & 1) === 0) {
      const g = this.focusGroup;
      const best = this.focusPull;
      if (g >= 0) {
        const group = this.groups[g];
        const ax = group.anchor[0];
        const ay = group.anchor[1];
        const bw = group.box[2];
        const bh = group.box[3];
        const spin = angle * 2.6 + seed * 6;
        const rr = 10 + Math.min(bw, bh) * 0.36 * (0.4 + seed);
        const tx = ax + Math.cos(spin) * rr * (bw > bh ? 1.4 : 0.8);
        const ty = ay + Math.sin(spin) * rr * (bh > bw ? 1.2 : 0.55);
        const k = smooth(best) * (0.55 + 0.45 * seed);
        x += (tx - x) * k;
        y += (ty - y) * k;
        z = z * (1 - k) + Math.sin(spin) * k;
      }
    }
    if (frame.implode > 0) {
      const k = Math.pow(frame.implode, 1.4);
      const spin = angle * 3 + seed * 5;
      const rr = (1 - k) * 60;
      x += (AXIS + Math.cos(spin) * rr - x) * k;
      y += (CORE_Y + Math.sin(spin) * rr * 0.6 - y) * k;
    }
    out[0] = x;
    out[1] = y;
    out[2] = z;
  }

  private drawSwarm(
    back: CanvasRenderingContext2D,
    front: CanvasRenderingContext2D,
    frame: SurgeFrame,
    scale: number,
  ) {
    const presence = frame.swarm * (1 - Math.pow(frame.implode, 3));
    if (presence <= 0.01) return;
    const t = frame.now;
    const a = SCRATCH_A;
    const b = SCRATCH_B;
    // One backing px in figure px: each nanite is a point at most this
    // wide; its streak is its motion, never its body.
    const px = 1 / Math.max(0.05, scale * this.ratio);
    // Every cell's place now and a moment ago, once; then a stroke batch per
    // canvas (far half behind, near half in front), tone and depth band.
    const pos = this.pos;
    const live = this.swarmCount;
    this.focusGroup = -1;
    this.focusPull = 0;
    for (let g = 0; g < frame.pull.length; g += 1)
      if (frame.pull[g] > this.focusPull) {
        this.focusPull = frame.pull[g];
        this.focusGroup = g;
      }
    const lag = 34 + 30 * frame.implode;
    for (let i = 0; i < live; i += 1) {
      this.place(i, t, frame, a);
      this.place(i, t - lag, frame, b);
      const o = i * 5;
      pos[o] = a[0];
      pos[o + 1] = a[1];
      pos[o + 2] = a[2];
      // A cell that wrapped has no streak.
      const wrapped = Math.abs(a[1] - b[1]) > 80 || Math.abs(a[0] - b[0]) > 80;
      pos[o + 3] = wrapped ? a[0] : b[0];
      pos[o + 4] = wrapped ? a[1] : b[1];
    }
    for (let layer = 0; layer < 2; layer += 1) {
      const context = layer === 0 ? back : front;
      context.lineCap = "round";
      for (let tone = 0; tone < 3; tone += 1) {
        for (let band = 0; band < this.bands; band += 1) {
          context.beginPath();
          let any = false;
          for (let i = 0; i < live; i += 1) {
            if (this.swarm[i * 8 + 5] !== tone) continue;
            const o = i * 5;
            const z = pos[o + 2];
            if ((layer === 1) !== z >= 0) continue;
            if (this.bands > 1 && (z > 0.5 || z < -0.5 ? 1 : 0) !== band) continue;
            context.moveTo(pos[o + 3], pos[o + 4]);
            context.lineTo(pos[o] + 0.01, pos[o + 1]);
            any = true;
          }
          if (!any) continue;
          context.lineWidth = 1.6 * (layer === 1 ? (band ? 1 : 0.85) : band ? 0.6 : 0.7) * px;
          // (A haze of many, not a cloud of dots.)
          context.globalAlpha =
            0.9 *
            (this.bands === 1
              ? layer === 1
                ? 0.76
                : 0.34
              : layer === 1
                ? band
                  ? 0.85
                  : 0.62
                : band
                  ? 0.26
                  : 0.38) *
            presence;
          context.strokeStyle = TONE_CSS[tone];
          context.stroke();
        }
      }
      context.globalAlpha = 1;
    }
    // The near cells' heads: star dust, every other one of the near half a
    // filled point a backing px or two wide (one batch a tone).
    const size = 1.3 * px;
    for (let tone = 0; tone < 3; tone += 1) {
      front.beginPath();
      for (let i = 0; i < live; i += 2) {
        const o = i * 5;
        if (pos[o + 2] < 0.15 || this.swarm[i * 8 + 5] !== tone || this.swarm[i * 8 + 3] === SATELLITE) continue;
        const k = this.swarm[i * 8 + 6] * size;
        front.rect(pos[o] - k / 2, pos[o + 1] - k / 2, k, k);
      }
      front.globalAlpha = Math.min(1, presence * 0.9);
      front.fillStyle = HEAD_CSS[tone];
      front.fill();
    }
    // A satellite's near cells glow (a sprite each): the bits read as
    // bodies, not dust.
    if (this.sprites.length) {
      const glow = 3.4 * px;
      front.globalAlpha = Math.min(1, presence * 0.6);
      for (let i = 0; i < live; i += 1) {
        if (this.swarm[i * 8 + 3] !== SATELLITE || (i & 1) === 0) continue;
        const o = i * 5;
        if (pos[o + 2] < 0.15) continue;
        const k = this.swarm[i * 8 + 6] * glow;
        front.drawImage(this.sprites[this.swarm[i * 8 + 5]], pos[o] - k, pos[o + 1] - k, k * 2, k * 2);
      }
    }
    front.globalAlpha = 1;
  }

  private drawShards(front: CanvasRenderingContext2D, frame: SurgeFrame, scale: number) {
    // Backing px: the debris is matter at nanite scale, a streak a pixel
    // wide and a head under a pixel.
    const px = 1 / Math.max(0.05, scale * this.ratio);
    const p = this.shards;
    front.lineCap = "round";
    for (let tone = 0; tone < SHARD_TONES.length; tone += 1) {
      front.beginPath();
      let heads = false;
      for (let i = 0; i < this.shardCount; i += 1) {
        if ((i & 3) !== tone) continue;
        const o = i * 8;
        const g = p[o];
        const flight = frame.debris[g];
        if (flight <= 0 || flight >= 1) continue;
        const delay = p[o + 4];
        const u = surgeSpan(flight, delay, delay + 0.38);
        if (u <= 0 || u >= 1) continue;
        heads = true;
        shardAt(p, o, u, SCRATCH_A);
        // (A short tail: the scene rests on any frame, and a long one read
        // as a scratch across the still.)
        shardAt(p, o, Math.max(0, u - 0.035), SCRATCH_B);
        front.moveTo(SCRATCH_B[0], SCRATCH_B[1]);
        front.lineTo(SCRATCH_A[0], SCRATCH_A[1]);
      }
      if (!heads) continue;
      front.lineWidth = px;
      front.globalAlpha = 0.42;
      front.strokeStyle = SHARD_TONES[tone][0];
      front.stroke();
      // The shards themselves: small turning diamonds (crystals).
      front.beginPath();
      for (let i = 0; i < this.shardCount; i += 1) {
        if ((i & 3) !== tone) continue;
        const o = i * 8;
        const flight = frame.debris[p[o]];
        if (flight <= 0 || flight >= 1) continue;
        const u = surgeSpan(flight, p[o + 4], p[o + 4] + 0.38);
        if (u <= 0 || u >= 1) continue;
        shardAt(p, o, u, SCRATCH_A);
        const k = Math.min(0.6, p[o + 7] * 0.12) * px * (0.6 + 0.6 * (1 - u));
        const turn = p[o + 1] + u * 9;
        const c = Math.cos(turn) * k;
        const s = Math.sin(turn) * k;
        front.moveTo(SCRATCH_A[0] + c, SCRATCH_A[1] + s);
        front.lineTo(SCRATCH_A[0] - s * 0.5, SCRATCH_A[1] + c * 0.5);
        front.lineTo(SCRATCH_A[0] - c, SCRATCH_A[1] - s);
        front.lineTo(SCRATCH_A[0] + s * 0.5, SCRATCH_A[1] - c * 0.5);
        front.closePath();
      }
      front.globalAlpha = 0.6;
      front.fillStyle = SHARD_TONES[tone][1];
      front.fill();
    }
    front.globalAlpha = 1;
  }

  /** The construction scans: a sheen running with the liquid, plate by
   * plate — the strip laid along the plate's fitted front, from `SCAN_RUN`
   * behind its head to the head, across the plate's own extent. (The caller
   * cuts the whole pass to the armour's silhouette.) */
  private drawScans(front: CanvasRenderingContext2D, frame: SurgeFrame) {
    const strip = this.sheen;
    if (!strip) return false;
    let any = false;
    for (let n = 0; n < this.pieces.length; n += 1) {
      const u = frame.scans[n];
      if (u <= 0 || u >= 1 || !this.scanned[n]) continue;
      const scan = this.scanFronts[n];
      if (!scan) continue;
      const head = u * 1.15;
      const k1 = liquidProgress(scan, head);
      const k0 = liquidProgress(scan, head - SCAN_RUN);
      if (k1 <= 0 || k0 >= 1 || k1 - k0 < 0.002) continue;
      const run = scan[3] - scan[2];
      front.save();
      // Along the front's normal (x) and its tangent (y).
      front.transform(scan[0], scan[1], -scan[1], scan[0], 0, 0);
      front.globalAlpha = Math.min(1, u * 5, (1 - u) * 5);
      front.drawImage(strip, 0, 1, SHEEN_W, 2, scan[2] + run * k0, scan[6], run * (k1 - k0), scan[7] - scan[6]);
      front.restore();
      any = true;
    }
    return any;
  }

  private drawLocks(
    back: CanvasRenderingContext2D,
    front: CanvasRenderingContext2D,
    frame: SurgeFrame,
    scale: number,
  ) {
    const px = 1 / Math.max(0.05, scale);
    for (let g = 0; g < frame.locks.length; g += 1) {
      const age = frame.locks[g];
      if (age < 0 || age >= SURGE_LOCK_MS + LOCK_STAGGER_MS) continue;
      const group = this.groups[g];
      // The plates' afterglow, behind the impact.
      const glow = this.glows[g];
      if (glow && age < SURGE_LOCK_MS) {
        const k = age / SURGE_LOCK_MS;
        // (A lock's light comes up over its first 40 ms: nothing pops in.)
        const rise = smooth(age / 40);
        const gw = glow.canvas.width / glow.k;
        const gh = glow.canvas.height / glow.k;
        back.globalAlpha = 0.7 * rise * Math.pow(1 - k, 1.5);
        back.drawImage(glow.canvas, glow.x, glow.y, gw, gh);
        front.globalAlpha = 0.32 * rise * Math.pow(1 - Math.min(1, k * 1.6), 2);
        front.drawImage(glow.canvas, glow.x, glow.y, gw, gh);
      }
      if (!this.sprites.length) continue;
      const spots = group.spots;
      const share = spots.length > 2 ? 0.82 : 1;
      for (let spot = 0; spot < spots.length; spot += 2) {
        // The second side strikes a beat after the first (a stagger).
        const own = age - (spot >> 1) * LOCK_STAGGER_MS;
        if (own < 0 || own >= SURGE_LOCK_MS) continue;
        const k = own / SURGE_LOCK_MS;
        const fall = (1 - k) * (1 - k);
        const rise = smooth(own / 40);
        const sx = spots[spot];
        const sy = spots[spot + 1];
        // A tight bloom (small: the one large light is the completion's).
        const bloomK = Math.min(1, k * 2.4);
        const bloom = 0.075 * H * share * (0.6 + 0.4 * bloomK);
        front.globalAlpha = 0.54 * rise * (1 - bloomK) * (1 - bloomK);
        front.drawImage(this.sprites[2], sx - bloom, sy - bloom, bloom * 2, bloom * 2);
        // Its inner spark.
        const inner = bloom * 0.45;
        front.globalAlpha = 0.4 * rise * Math.pow(1 - bloomK, 3);
        front.drawImage(this.sprites[0], sx - inner, sy - inner, inner * 2, inner * 2);
        // The rings: water-blue, then gold a beat behind. They spring out a
        // little past their reach and settle back (the source eases out).
        const ease = spring(k);
        const reach = 0.17 * H * share;
        front.lineWidth = 2.2 * px * (1 - k * 0.6);
        front.globalAlpha = 0.75 * rise * fall;
        front.strokeStyle = LOCK_RING;
        front.beginPath();
        front.ellipse(sx, sy, 8 + reach * ease, (8 + reach * ease) * 0.62, 0, 0, Math.PI * 2);
        front.stroke();
        const k2 = clamp01(k * 1.25 - 0.1);
        if (k2 > 0) {
          const e2 = spring(k2);
          front.globalAlpha = 0.6 * (1 - k2) * (1 - k2);
          front.strokeStyle = LOCK_GOLD;
          front.beginPath();
          front.ellipse(sx, sy, 6 + reach * 0.7 * e2, (6 + reach * 0.7 * e2) * 0.62, 0, 0, Math.PI * 2);
          front.stroke();
        }
        // The glint: a four-point star (where the source throws spikes),
        // long across, shorter upright, thinning as it fades.
        const long = (14 + 0.085 * H * share * ease) * (0.85 + 0.3 * hash(g, 77 + spot));
        const thin = (1.4 + 2.4 * (1 - k)) * Math.max(1, px);
        front.globalAlpha = 0.8 * rise * fall;
        front.fillStyle = LOCK_GLINT;
        front.beginPath();
        front.moveTo(sx - long, sy);
        front.lineTo(sx, sy - thin);
        front.lineTo(sx + long, sy);
        front.lineTo(sx, sy + thin);
        front.closePath();
        front.moveTo(sx, sy - long * 0.7);
        front.lineTo(sx + thin, sy);
        front.lineTo(sx, sy + long * 0.7);
        front.lineTo(sx - thin, sy);
        front.closePath();
        front.fill();
      }
    }
    back.globalAlpha = 1;
    front.globalAlpha = 1;
  }

  /* -- end of the draw passes -- */

  dispose() {
    this.clear();
    // (The sprites are the kit's: released by its owner, releaseSurgeKit.)
    this.glows = [];
    this.sprites = [];
    this.sheen = null;
    this.silhouette = null;
    this.surfaces = null;
    this.back = null;
    this.front = null;
  }
}

/* ---------------- the kit: the engines' sprites, made once ---------------- */

let FRONTS: (Float32Array | null)[] | null = null;
/** Each plate's fitted scan front (surgePieces order), fitted once. */
export function surgeFronts(): (Float32Array | null)[] {
  if (FRONTS) return FRONTS;
  FRONTS = surgePieces().map((piece, n) =>
    fitLiquidFront(
      piece.tiles.length / 3,
      (i, out) => {
        out[0] = piece.tiles[i * 3] + TILE / 2;
        out[1] = piece.tiles[i * 3 + 1] + TILE / 2;
        out[2] = TILE / 2;
        out[3] = piece.tiles[i * 3 + 2];
      },
      n + 1501,
    ),
  );
  return FRONTS;
}

type SurgeGlow = { canvas: HTMLCanvasElement; x: number; y: number; k: number };
/** The three glows, the scan's sheen and each group's afterglow: the same
 * for every engine, so one set. Whoever mounts engines makes it ahead where
 * it can (the layer does, on the entry's intent, in idle time: mounting
 * under the route cover then creates no canvas but the engine's own two)
 * and releases it when its last engine has gone. */
export type SurgeKit = {
  sprites: HTMLCanvasElement[];
  sheen: HTMLCanvasElement;
  glows: (SurgeGlow | null)[];
};
let KIT: SurgeKit | null = null;
let GROUPS: ReturnType<typeof groupFrames> | null = null;
const surgeGroups = () => (GROUPS ??= groupFrames(surgePieces()));
/** The groups' anchors (figure px), in SURGE_GROUPS order. */
export const surgeAnchors = () => surgeGroups().map((group) => [group.anchor[0], group.anchor[1]] as const);

export function surgeKit(): SurgeKit | null {
  // (The plates' fits are made with it: ahead, where the kit is.)
  surgeFronts();
  if (KIT || typeof document === "undefined") return KIT;
  const groups = surgeGroups();
  KIT = {
    sprites: SURGE_TONES.map((tone) => sprite(tone)),
    sheen: sheen(),
    glows: SURGE_GROUPS.map((group, g) => (NO_LOCK.includes(group) ? null : glowOf(groups[g]))),
  };
  return KIT;
}

export function releaseSurgeKit() {
  if (!KIT) return;
  for (const canvas of KIT.sprites) canvas.width = canvas.height = 0;
  KIT.sheen.width = KIT.sheen.height = 0;
  for (const glow of KIT.glows) if (glow) glow.canvas.width = glow.canvas.height = 0;
  KIT = null;
}

/** A group's afterglow: its plates' texels in light, drawn once — at an
 * eighth of the figure's scale, so that drawing it back up softens it into
 * a glow (the source blurs with a canvas filter, which Safari does not have:
 * there the texels showed as 9 px blocks). */
function glowOf(own: ReturnType<typeof groupFrames>[number]): SurgeGlow | null {
  if (!own.pieces.length) return null;
  const [bx, by, bw, bh] = own.box;
  const k = 0.125;
  const margin = 16;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil((bw + margin * 2) * k));
  canvas.height = Math.max(1, Math.ceil((bh + margin * 2) * k));
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.scale(k, k);
  context.translate(margin - bx, margin - by);
  context.fillStyle = LOCK_GLOW;
  context.globalAlpha = 0.32;
  context.beginPath();
  for (const piece of own.pieces) {
    const tiles = piece.tiles;
    for (let i = 0; i < tiles.length; i += 3) context.rect(tiles[i], tiles[i + 1], TILE, TILE);
  }
  context.fill();
  return { canvas, x: bx - margin, y: by - margin, k };
}

const SCRATCH_A = new Float32Array(3);
const SCRATCH_B = new Float32Array(3);

/** A shard on its curved path at u (0: out in the air, 1: docked). */
function shardAt(p: Float32Array, o: number, u: number, out: Float32Array) {
  const tx = p[o + 5];
  const ty = p[o + 6];
  const angle = p[o + 1];
  const distance = p[o + 2];
  const sx = tx + Math.cos(angle) * distance;
  const sy = ty + Math.sin(angle) * distance * 0.7;
  // The bend: a control point off the straight line, so it curls in.
  const mx = (sx + tx) / 2 - Math.sin(angle) * distance * p[o + 3] * 0.5;
  const my = (sy + ty) / 2 + Math.cos(angle) * distance * p[o + 3] * 0.35;
  const e = 1 - Math.pow(1 - u, 2.2);
  const q = 1 - e;
  out[0] = q * q * sx + 2 * q * e * mx + e * e * tx;
  out[1] = q * q * sy + 2 * q * e * my + e * e * ty;
}

/** The scan's sheen strip (tail at x = 0, head at its right edge). */
function sheen() {
  const canvas = document.createElement("canvas");
  canvas.width = SHEEN_W;
  canvas.height = 4;
  const context = canvas.getContext("2d");
  if (context) {
    const band = context.createLinearGradient(0, 0, SHEEN_W, 0);
    band.addColorStop(0, `rgb(${SCAN_BAND} / 0)`);
    band.addColorStop(0.35, `rgb(${SCAN_BAND} / 0.1)`);
    band.addColorStop(1, `rgb(${SCAN_BAND} / 0.12)`);
    context.globalCompositeOperation = "lighter";
    context.fillStyle = band;
    context.fillRect(0, 0, SHEEN_W, 4);
    // The hot leading edge (the last quarter), then the gold lip.
    const edge = context.createLinearGradient(SHEEN_W * 0.72, 0, SHEEN_W, 0);
    edge.addColorStop(0, `rgb(${SCAN_EDGE} / 0)`);
    edge.addColorStop(0.3, `rgb(${SCAN_EDGE} / 0.2)`);
    edge.addColorStop(1, `rgb(${SCAN_EDGE} / 0.24)`);
    context.fillStyle = edge;
    context.fillRect(SHEEN_W * 0.72, 0, SHEEN_W * 0.28, 4);
    context.fillStyle = `rgb(${SCAN_LIP} / 0.36)`;
    context.fillRect(SHEEN_W - 5, 0, 5, 4);
  }
  return canvas;
}

/** A soft round glow in a tone (32 px), drawn once. */
function sprite(tone: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 32;
  const context = canvas.getContext("2d");
  if (context) {
    const gradient = context.createRadialGradient(16, 16, 0, 16, 16, 16);
    gradient.addColorStop(0, "rgb(255 255 255 / 0.98)");
    gradient.addColorStop(0.12, "rgb(240 248 255 / 0.90)");
    gradient.addColorStop(0.28, `rgb(${tone} / 0.65)`);
    gradient.addColorStop(0.55, `rgb(${tone} / 0.16)`);
    gradient.addColorStop(1, `rgb(${tone} / 0)`);
    context.fillStyle = gradient;
    context.fillRect(0, 0, 32, 32);
  }
  return canvas;
}

/* ---------------- the cascade, from the skin's own timeline ---------------- */

/** [from, to] per index, in the scene's progress. */
export type SurgeWindows = Float32Array;

/** The scene's beats this layer plays on (rexonance-resonance.js
 * ASSEMBLY_BEATS; pinned equal by scripts/teloboros-surge.test.mjs). */
export const SURGE_BEATS = Object.freeze({
  motes: Object.freeze([0.07, 0.16] as const),
  clamp: NANITE_SKIN_SCENE_BEATS.clamp,
  light: 0.9,
  form: 0.915,
});
const TIMELINE = naniteSkinTimeline(NANITE_SKIN_SCENE_BEATS);
/** The liquid settles into the armour this long after its front. */
const SETTLE = NANITE_SKIN.front.lag + NANITE_SKIN.front.click;
const ORNAMENT_BEAT = TIMELINE.ornamentBeat;
const HELM_BEAT = TIMELINE.helmBeat;
const beatOf = (group: number) => NANITE_SKIN_GROUP_BEAT[SURGE_GROUPS[group]];

/** The body's time over its distance from the core, as the skin lays it
 * (naniteBodyKnots): the front leaves on the first beat and each of chest,
 * waist, arms, legs is whole a beat later. */
function bodyKnots(pieces: readonly SurgePiece[]) {
  const reach = TIMELINE.order.map((beat) => {
    let far = NaN;
    for (const piece of pieces)
      if (beatOf(piece.group) === beat && !(piece.far <= far)) far = piece.far;
    return far;
  });
  return naniteBodyKnots(reach, TIMELINE.body);
}

/** Each plate's window: from the front reaching it to the front leaving it
 * ([from, to] per surgePieces() index). */
export function scrollPieceWindows(): SurgeWindows {
  const pieces = surgePieces();
  const knots = bodyKnots(pieces);
  let least = Infinity;
  let most = -Infinity;
  for (const piece of pieces)
    if (beatOf(piece.group) === ORNAMENT_BEAT) {
      least = Math.min(least, piece.near);
      most = Math.max(most, piece.far);
    }
  const run = Math.max(1, most - least);
  const out = new Float32Array(pieces.length * 2);
  pieces.forEach((piece, n) => {
    const beat = beatOf(piece.group);
    let from: number;
    let to: number;
    if (beat === HELM_BEAT) [from, to] = TIMELINE.helm;
    else if (beat === ORNAMENT_BEAT) {
      const [o0, o1] = TIMELINE.ornaments;
      from = o0 + ((o1 - o0) * (piece.near - least)) / run;
      to = o0 + ((o1 - o0) * (piece.far - least)) / run;
    } else {
      from = naniteKnotTime(knots, piece.near);
      to = naniteKnotTime(knots, piece.far);
    }
    out[n * 2] = from;
    out[n * 2 + 1] = Math.max(from + 0.01, to);
  });
  return out;
}

/** Each group's cascade window ([from, to] per SURGE_GROUPS index): its own
 * beat on the body (one group pulls the swarm at a time), its plates' span
 * off it. */
export function scrollWindows(pieceWindows: SurgeWindows = scrollPieceWindows()): SurgeWindows {
  const pieces = surgePieces();
  const out = new Float32Array(SURGE_GROUPS.length * 2);
  for (let g = 0; g < SURGE_GROUPS.length; g += 1) {
    const beat = beatOf(g);
    const slot = TIMELINE.order.indexOf(beat);
    let from = Infinity;
    let to = -Infinity;
    pieces.forEach((piece, n) => {
      if (piece.group !== g) return;
      from = Math.min(from, pieceWindows[n * 2]);
      to = Math.max(to, pieceWindows[n * 2 + 1]);
    });
    if (slot >= 0) {
      from = TIMELINE.body[slot];
      to = TIMELINE.body[slot + 1];
    }
    out[g * 2] = Number.isFinite(from) ? from : 0;
    out[g * 2 + 1] = Number.isFinite(to) ? to : 0;
  }
  return out;
}

/** When each plate is armour (its last texel settled), per surgePieces()
 * index: the crescendo's glint. */
export function scrollFits(pieceWindows: SurgeWindows = scrollPieceWindows()): Float32Array {
  const out = new Float32Array(pieceWindows.length / 2);
  for (let n = 0; n < out.length; n += 1)
    out[n] = Math.min(SURGE_BEATS.clamp - 0.004, pieceWindows[n * 2 + 1] + SETTLE);
  return out;
}

/** When each group seats (its last plate armour), per SURGE_GROUPS index;
 * −1 for a group without a lock. */
export function scrollLocks(pieceWindows: SurgeWindows = scrollPieceWindows()): Float32Array {
  const pieces = surgePieces();
  const fits = scrollFits(pieceWindows);
  const out = new Float32Array(SURGE_GROUPS.length).fill(-1);
  pieces.forEach((piece, n) => {
    if (NO_LOCK.includes(SURGE_GROUPS[piece.group])) return;
    out[piece.group] = Math.max(out[piece.group], fits[n]);
  });
  return out;
}

/** Fills the frame at progress q. `now` is the caller's clock (ms) at q,
 * and `lockMs` each group's seat on that same clock (< 0: none). */
export function scrollSurgeFrame(
  frame: SurgeFrame,
  q: number,
  now: number,
  windows: SurgeWindows,
  pieceWindows: SurgeWindows,
  lockMs: Float32Array | Float64Array,
) {
  frame.now = now;
  // Born as the core is seeded, at full strength by the first beat,
  // imploding into the core as the helmet clamps.
  frame.swarm = smooth(surgeSpan(q, SURGE_BEATS.motes[0], SURGE_BEATS.motes[1]));
  frame.implode = smooth(surgeSpan(q, 0.82, 0.885));
  for (let g = 0; g < SURGE_GROUPS.length; g += 1) {
    const from = windows[g * 2];
    const to = windows[g * 2 + 1];
    frame.pull[g] =
      smooth(surgeSpan(q, from - 0.025, from + 0.01)) * (1 - smooth(surgeSpan(q, to - 0.01, to + 0.02)));
    frame.debris[g] = surgeSpan(q, from - 0.03, to);
    const at = lockMs[g];
    frame.locks[g] = at >= 0 && now >= at ? now - at : -1;
  }
  for (let n = 0; n < frame.scans.length; n += 1)
    frame.scans[n] = surgeSpan(q, pieceWindows[n * 2] - 0.012, pieceWindows[n * 2 + 1] + 0.02);
  return frame;
}

/** Whether a frame has anything of the surge's to draw. */
export function surgeLive(frame: SurgeFrame) {
  if (frame.swarm > 0.01 && frame.implode < 1) return true;
  for (let g = 0; g < frame.locks.length; g += 1)
    if (frame.locks[g] >= 0 && frame.locks[g] < SURGE_LOCK_MS + LOCK_STAGGER_MS) return true;
  return false;
}

/** The figure's box inside a canvas box, per the scene's CSS variables. */
export function figureIn(width: number, height: number, w: number, h: number, cx: number, bottom: number) {
  const figureHeight = Math.min(height * h, (width * w * H) / W);
  const scale = figureHeight / H;
  return { x: width * cx - (W * scale) / 2, y: height * (1 - bottom) - figureHeight, scale };
}
