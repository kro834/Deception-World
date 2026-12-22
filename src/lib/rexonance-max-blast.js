/* REXONANCE MAX's completion (owner, 2026-11-12, the form change's own note):
   「レクソナンスサーガ・マックスは緑の炎に焼かれて爆散して変身する。」
   — and 2026-12-09: 「マックスへの変身アニメーションも大幅に改善して。」

   MAX is suited up exactly as the standard Rexonance Saga is; this is its
   completion, drawn over the finished standard suit. Rexonance's own forest
   green fire (rexonance-fire/fire-tuning.js RAMP_SOOTY: shaded tips, a
   forest body, pale green only in its rare cores) kindles slowly at the
   reactor and runs out over the whole figure — head, feet and the floor
   under them — and burns it: the armour chars dark under the flames. Then
   the reactor draws the whole fire back in: it falls into the chest,
   white-hot, and bares the charred armour, cracking from the reactor
   outward with the light showing through. The armour explodes apart along
   those cracks (rexonance-max-shards.js): a flash from the reactor, a shock
   ring in the air and one over the floor, shards and sparks thrown out, and
   the fire blown off with them. MAX stands clear in the blast, revealed
   from its middle out, still glowing from it, the fire raging on behind
   him; it subsides until nothing is left of it (the caller draws MAX's
   exact art at the end). ULTRA's completion is another thing (its fire
   turns cyan-blue and violet; nanites pour in): MAX's fire stays green,
   chars, and blows the old armour off.

   One 2D renderer serves the scroll scene (rexonance-resonance.js, over the
   finished standard suit in ASSEMBLY_BEATS.form) and the selected entry
   (rexonance-direct-assembly.js). Every pose is a closed form of the play's
   progress u (0 → 1), so a scroll scrubs it both ways; the flames' own
   motion runs on the wall clock (at rest too). The body never moves: only
   the fire, the light and what is blown off it do. Its canvases, sprites
   and buffers are made once on registration; a frame allocates nothing. */
import { RAMP_SOOTY } from "./rexonance-fire/fire-tuning.js";
import { createRexonanceMaxFireGL } from "./rexonance-max-fire-gl.js";
import { planShards, traceShard } from "./rexonance-max-shards.js";

/** The play's beats, in its own progress u (0 → 1). */
export const MAX_BLAST = Object.freeze({
  /** The reactor kindles (slowly). */
  ignite: Object.freeze([0, 0.1]),
  /** The fire's front leaves the reactor and has covered the whole figure,
   * head and feet (faster upward: fire climbs). */
  front: Object.freeze([0.04, 0.38]),
  /** The floor under the feet catches, from the feet outward. */
  floor: Object.freeze([0.2, 0.36]),
  /** A cell's fire grows to full over this after the front reaches it. */
  catch: 0.1,
  /** The flames rise this far behind the glowing front (it leads: one
   * fire spreading over the armour, never flames popping up ahead of it). */
  lead: 0.025,
  /** The glowing front's band on the armour (its hot edge, then the
   * steady glow of the burning armour behind it). */
  band: Object.freeze([0.02, 0.07]),
  /** The armour chars under the fire (this long after the front, over this). */
  charLag: 0.04,
  charRun: 0.16,
  /** The charred armour cracks, from the reactor outward. */
  cracks: Object.freeze([0.4, 0.57]),
  /** The reactor draws the fire in, faster and faster, until the blast
   * (rexonance-max-fire-shader.js keeps the same beat). */
  draw: Object.freeze([0.44, 0.575]),
  /** White heat at the reactor and through the fire, just before it goes. */
  swell: Object.freeze([0.47, 0.58]),
  /** It explodes apart. */
  burst: 0.58,
  flash: Object.freeze([0.58, 0.68]),
  /** MAX, from the blast's middle out. */
  reveal: Object.freeze([0.585, 0.645]),
  /** The old armour's plates and the sparks thrown off. */
  debris: Object.freeze([0.58, 0.9]),
  /** MAX still glows from the blast as he stands in it, and cools to his
   * own colours. */
  glow: Object.freeze([0.6, 0.78]),
  /** MAX's shade in its fire at the blast (it comes up as the fire clears). */
  shade: 0.34,
  /** The fire on MAX subsides (slowly) and is out. */
  clear: Object.freeze([0.66, 0.95]),
  /** Nothing of the play after this. */
  quiet: 0.96,
  /** Plates of the old armour blown off (fine, coarse). */
  plates: Object.freeze({ fine: 72, coarse: 36 }),
  /** Sparks thrown out by the blast (fine, coarse). */
  sparks: Object.freeze({ fine: 220, coarse: 110 }),
});

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v) => {
  const u = clamp01(v);
  return u * u * (3 - 2 * u);
};
const span = (v, range) => clamp01((v - range[0]) / (range[1] - range[0]));
const hash = (i, salt) => {
  const n = Math.sin(i * 157.31 + salt * 271.9) * 43758.5453;
  return n - Math.floor(n);
};
const ramp = (stops, t) => {
  if (t <= stops[0][0]) return stops[0];
  for (let k = 1; k < stops.length; k += 1) {
    const [b, ...hi] = stops[k];
    if (t <= b) {
      const [a, ...lo] = stops[k - 1];
      const f = (t - a) / (b - a);
      return [
        t,
        lo[0] + (hi[0] - lo[0]) * f,
        lo[1] + (hi[1] - lo[1]) * f,
        lo[2] + (hi[2] - lo[2]) * f,
      ];
    }
  }
  return stops[stops.length - 1];
};
/** Rexonance's forest fire at temperature t (0 the shaded tip, 1 the rare
 * pale core): `rgb(r g b / a)`. */
export function maxFlameColour(t, alpha = 1) {
  const c = ramp(RAMP_SOOTY, clamp01(t));
  return `rgb(${Math.round(255 * c[1])} ${Math.round(255 * c[2])} ${Math.round(255 * c[3])} / ${alpha})`;
}

/** The fire's reach of a figure point from the reactor (figure px): the
 * vertical counts less upward (fire climbs). */
export function maxBlastReach(x, y, core) {
  const dx = (x - core[0]) * 1.05;
  const dy = (y - core[1]) * (y < core[1] ? 0.75 : 1);
  return Math.hypot(dx, dy);
}
/** When the front reaches a point at `r` (0 – 1 of the farthest reach). */
export const maxBlastLit = (r) =>
  MAX_BLAST.front[0] + (MAX_BLAST.front[1] - MAX_BLAST.front[0]) * Math.pow(clamp01(r), 0.9);
/** The fire's strength on a cell the front reaches at `at`, at u: it
 * catches, burns (it roars up with the blast: maxBlastRoar) and subsides. */
export function maxBlastFire(u, at) {
  const lit = smooth((u - at - MAX_BLAST.lead) / MAX_BLAST.catch);
  return lit * (1 - smooth(span(u, MAX_BLAST.clear)));
}
/** The glow of the burning armour on a cell the front reaches at `at`
 * (0 – 1): its hot edge as the front passes, then the steady glow behind
 * it, out as the fire clears. One continuous light over the armour. */
export function maxBlastGlow(u, at) {
  const [edge, settle] = MAX_BLAST.band;
  const lit = smooth((u - at) / edge);
  const hot = 1 - 0.72 * smooth((u - at - edge) / settle);
  return lit * hot * (1 - smooth(span(u, MAX_BLAST.clear)));
}
/** The char on a cell the front reaches at `at` (0 – 1). */
export const maxBlastChar = (u, at) => smooth((u - at - MAX_BLAST.charLag) / MAX_BLAST.charRun);
/** MAX's share of a cell at `r` from the reactor (0 – 1 reach), at u. */
export const maxBlastReveal = (u, r) =>
  smooth(
    (u - MAX_BLAST.reveal[0] - (MAX_BLAST.reveal[1] - MAX_BLAST.reveal[0] - 0.03) * clamp01(r)) /
      0.03,
  );
/** The white heat (0 – 1). */
export const maxBlastSwell = (u) => (u < MAX_BLAST.burst ? smooth(span(u, MAX_BLAST.swell)) : 0);
/** How far the reactor has drawn the fire in (0 – 1; let go at the blast). */
export const maxBlastDraw = (u) => (u < MAX_BLAST.burst ? smooth(span(u, MAX_BLAST.draw)) : 0);
/** The light in the armour's cracks at `r` (0 the reactor, 1 the farthest
 * piece), gone with the armour. */
export const maxBlastCracks = (u, r) => {
  const [from, to] = MAX_BLAST.cracks;
  return smooth((u - from - (to - from) * 0.6 * clamp01(r)) / ((to - from) * 0.4));
};
/** MAX's glow from the blast (0 – 1). */
export const maxBlastGlowing = (u) =>
  u < MAX_BLAST.reveal[0] ? 0 : 1 - smooth(span(u, MAX_BLAST.glow));
/** The blast's flash: up in a moment, falling away (0 – 1). */
export const maxBlastFlash = (u) =>
  u < MAX_BLAST.flash[0] || u > MAX_BLAST.flash[1]
    ? 0
    : smooth(0.6 + (u - MAX_BLAST.flash[0]) / 0.003) * Math.pow(1 - span(u, MAX_BLAST.flash), 1.6);
/** The fire still on MAX after the blast, roaring up off it and dying
 * down (a flame's height factor above 1). */
export const maxBlastRoar = (u) =>
  u < MAX_BLAST.burst
    ? 0
    : smooth((u - MAX_BLAST.burst) / 0.008) * (1 - smooth(span(u, [0.6, 0.84])));
/** MAX's shade in its fire: dark in the flames as it stands in the blast,
 * its colours coming up as the fire clears (0 – 1 of MAX_BLAST.shade). */
export const maxBlastShade = (u) =>
  u < MAX_BLAST.reveal[0] ? 0 : MAX_BLAST.shade * (1 - smooth(span(u, [0.63, 0.9])));
/** The whole play's heat (its glow round the figure). */
export const maxBlastHeat = (u) =>
  smooth(u / 0.16) * (1 - smooth(span(u, [MAX_BLAST.burst, MAX_BLAST.quiet])));

// The sheet: the glows (the forest heat, the pale flash), an ember, the
// shock ring and the old armour's plates (cut from its art on
// registration).
const GLOW = 64;
const GLOW_X = 0;
const EMBER = 16;
const EMBER_X = GLOW_X + 2 * GLOW;
const RING = 128;
const RING_X = EMBER_X + EMBER;
const PLATE = 40;
const PLATES = 10;
const PLATE_X = RING_X + RING;
const SHEET_W = PLATE_X + PLATES * PLATE;
const SHEET_H = RING;
const PLATE_STRIDE = 8;
/** A crack's light: wide and forest green, down to its pale line (px on the
 * half-size sheet, colour). */
const CRACK = [
  [9, maxFlameColour(0.5, 0.1)],
  [4, maxFlameColour(0.72, 0.28)],
  [1.5, maxFlameColour(1, 0.9)],
];
const SPARK_STRIDE = 5;
const TAU = Math.PI * 2;

function radial(paint, x, y, r, stops) {
  const g = paint.createRadialGradient(x, y, 0, x, y, r);
  for (const [at, colour] of stops) g.addColorStop(at, colour);
  paint.fillStyle = g;
  paint.fillRect(x - r, y - r, r * 2, r * 2);
}
function paintSheet(paint) {
  paint.globalCompositeOperation = "lighter";
  // The forest heat, and the blast's pale flash.
  radial(paint, GLOW_X + GLOW / 2, GLOW / 2, GLOW / 2, [
    [0, maxFlameColour(0.62, 0.6)],
    [0.45, maxFlameColour(0.4, 0.22)],
    [1, maxFlameColour(0.1, 0)],
  ]);
  radial(paint, GLOW_X + GLOW + GLOW / 2, GLOW / 2, GLOW / 2, [
    [0, "rgb(246 255 236 / 1)"],
    [0.18, maxFlameColour(0.95, 0.85)],
    [0.5, maxFlameColour(0.6, 0.3)],
    [1, maxFlameColour(0.3, 0)],
  ]);
  radial(paint, EMBER_X + EMBER / 2, EMBER / 2, EMBER / 2, [
    [0, "rgb(240 255 226 / 1)"],
    [0.25, maxFlameColour(0.85, 0.9)],
    [0.6, maxFlameColour(0.6, 0.25)],
    [1, maxFlameColour(0.4, 0)],
  ]);
  radial(paint, RING_X + RING / 2, RING / 2, RING / 2, [
    [0, maxFlameColour(0.6, 0)],
    [0.7, maxFlameColour(0.6, 0)],
    [0.86, maxFlameColour(0.92, 0.75)],
    [0.93, maxFlameColour(0.6, 0.35)],
    [1, maxFlameColour(0.3, 0)],
  ]);
  paint.globalCompositeOperation = "source-over";
}

/** `size` the figure's (all art is drawn at 0, 0, width, height in the
 * caller's figure space); `core` the reactor; `coarse`: fewer of each. */
export function createRexonanceMaxBlast(doc, size, core, coarse = false) {
  const { width: W, height: H } = size;
  const cols = coarse ? 72 : 108;
  const rows = Math.ceil((cols * H) / W);
  const make = (width, height) => Object.assign(doc.createElement("canvas"), { width, height });
  const revealCanvas = make(cols, rows);
  const charCanvas = make(cols, rows);
  const glowCanvas = make(cols, rows);
  const scratch = make(W, H);
  const charred = make(W, H);
  const smoked = make(W, H);
  const kindled = make(W, H);
  const sheet = make(SHEET_W, SHEET_H);
  // The cracks (near the reactor, and further out) and the shards.
  const cracked = [make(W / 2, H / 2), make(W / 2, H / 2)];
  const broken = make(1, 1);
  let shards = [];
  // The break still to be planned and painted, after the registration.
  let unbroken = null;
  // The fire: a field of heat on the cells' grid and the rows above the
  // figure that it rises into, stepped every frame. The burning armour
  // feeds it; the heat climbs, wavers sideways and cools as it goes, so the
  // whole figure burns as one fire and its tongues lick up off it.
  const HEAD = Math.round(H * 0.18);
  const headRows = Math.ceil((rows * HEAD) / H);
  const fieldRows = rows + headRows;
  const fireCanvas = make(cols, fieldRows);
  const field = new Float32Array(cols * fieldRows);
  // Per figure cell: the armour is there (it can burn), how much of it has
  // caught, and what it feeds the fire this frame. Keep the strength in
  // double precision, before the ripple and the existing Float32 feed.
  const body = new Uint8Array(cols * rows);
  const fuel = new Float64Array(cols * rows);
  const fed = new Float32Array(cols * rows);
  // A tongue can be well above its source. Carry that armour cell's index
  // with the rising heat so rewinding cools just the cells that lost fuel.
  const origin =
    body.length <= 65536 ? new Uint16Array(field.length) : new Uint32Array(field.length);
  // Each column cools at its own rate.
  const cooling = new Float32Array(cols);
  // The fire's colour by heat (0 – 255): the forest ramp, pale only at its
  // hottest.
  const fireColours = new Uint8Array(256 * 3);
  for (let k = 0; k < 256; k += 1) {
    const c = ramp(RAMP_SOOTY, 0.12 + 0.82 * (k / 255));
    for (let ch = 0; ch < 3; ch += 1) fireColours[k * 3 + ch] = Math.round(255 * c[ch + 1]);
  }
  const initialNoise = 0x2545f491;
  let noise = initialNoise;
  const random = () => {
    noise ^= noise << 13;
    noise ^= noise >>> 17;
    noise ^= noise << 5;
    return (noise >>> 0) / 4294967296;
  };
  let stepped = null;
  let smouldering = false;
  function quench() {
    if (stepped === null) return;
    field.fill(0);
    stepped = null;
    smouldering = false;
    noise = initialNoise;
  }
  // (The masks are drawn from every frame: on the GPU. The suits are read
  // back once, at registration, from a canvas of their own.)
  const probe = make(cols, rows);
  const reader = probe.getContext("2d", { willReadFrequently: true });
  const revealBrush = revealCanvas.getContext("2d");
  const charBrush = charCanvas.getContext("2d");
  const glowBrush = glowCanvas.getContext("2d");
  const layer = scratch.getContext("2d");
  const soot = charred.getContext("2d");
  const smoke = smoked.getContext("2d");
  const kindleBrush = kindled.getContext("2d");
  const fireBrush = fireCanvas.getContext("2d");
  const revealPixels = revealBrush?.createImageData(cols, rows) ?? null;
  const charPixels = charBrush?.createImageData(cols, rows) ?? null;
  const glowPixels = glowBrush?.createImageData(cols, rows) ?? null;
  const firePixels = fireBrush?.createImageData(cols, fieldRows) ?? null;
  for (const mask of [revealPixels, charPixels, glowPixels]) mask?.data.fill(255);
  const pose = {
    progress: -1,
    maskProgress: -1,
    whole: false,
    charring: false,
    glowing: false,
    x: 0,
    y: 0,
    width: 0,
    height: 0,
  };
  // Per cell: when the front reaches it, and its reach from the reactor.
  const at = new Float32Array(cols * rows);
  const reachOf = new Float32Array(cols * rows);
  const pick = coarse ? "coarse" : "fine";
  // Per plate: x, y, its way out (unit x, y), its throw (px), its spin,
  // its size, its sprite.
  const plates = new Float32Array(MAX_BLAST.plates[pick] * PLATE_STRIDE);
  // Per spark: x, y, its angle, its throw, its seed.
  const sparks = new Float32Array(MAX_BLAST.sparks[pick] * SPARK_STRIDE);
  let plateCount = 0;
  let sparkCount = 0;
  let floorY = H;
  let firstIgnition = Infinity;
  const paint = sheet.getContext("2d");
  if (paint) paintSheet(paint);
  let from = null;
  let to = null;
  let fireGL = null;

  function register(standard, max) {
    from = standard;
    to = max;
    pose.progress = pose.maskProgress = -1;
    plateCount = sparkCount = 0;
    if (!revealBrush) return;
    // Both suits' armour, read once at the cells' grain.
    let alpha = null;
    try {
      if (!reader) throw new Error("no reader");
      reader.globalCompositeOperation = "source-over";
      reader.clearRect(0, 0, cols, rows);
      reader.drawImage(standard, 0, 0, cols, rows);
      reader.drawImage(max, 0, 0, cols, rows);
      alpha = reader.getImageData(0, 0, cols, rows).data;
    } catch {
      /* Readback is optional: the front then runs over the whole frame. */
    }
    const cx = (i) => (((i % cols) + 0.5) * W) / cols;
    const cy = (i) => ((Math.floor(i / cols) + 0.5) * H) / rows;
    const solid = (i) => !alpha || alpha[i * 4 + 3] > 150;
    let reach = 1;
    let feet = 0;
    for (let i = 0; i < at.length; i += 1)
      if (!alpha || alpha[i * 4 + 3] > 40) {
        reach = Math.max(reach, maxBlastReach(cx(i), cy(i), core));
        if (solid(i)) feet = Math.max(feet, cy(i));
      }
    floorY = feet || H * 0.97;
    for (let i = 0; i < at.length; i += 1) {
      const r = maxBlastReach(cx(i), cy(i), core) / reach;
      const ragged =
        0.02 * Math.sin(cx(i) * 0.07 + cy(i) * 0.043) +
        0.015 * Math.cos(cx(i) * 0.029 - cy(i) * 0.09);
      reachOf[i] = r;
      at[i] = maxBlastLit(r) + ragged * r;
    }
    // The charred armour: the old suit's own art, burnt dark forest green.
    if (soot) {
      soot.globalCompositeOperation = "source-over";
      soot.clearRect(0, 0, W, H);
      soot.drawImage(standard, 0, 0, W, H);
      soot.globalCompositeOperation = "source-atop";
      soot.fillStyle = "rgb(5 22 10 / 0.8)";
      soot.fillRect(0, 0, W, H);
      soot.globalCompositeOperation = "source-over";
    }
    // The burning armour's light: the old suit's shape in the forest fire's
    // body colour (laid over it, lighter, where the front has passed).
    if (kindleBrush) {
      kindleBrush.globalCompositeOperation = "source-over";
      kindleBrush.clearRect(0, 0, W, H);
      kindleBrush.drawImage(standard, 0, 0, W, H);
      kindleBrush.globalCompositeOperation = "source-atop";
      kindleBrush.fillStyle = maxFlameColour(0.55, 0.8);
      kindleBrush.fillRect(0, 0, W, H);
      kindleBrush.globalCompositeOperation = "source-over";
    }
    // MAX in its fire: its own art, shaded the fire's darkest green.
    if (smoke) {
      smoke.globalCompositeOperation = "source-over";
      smoke.clearRect(0, 0, W, H);
      smoke.drawImage(max, 0, 0, W, H);
      smoke.globalCompositeOperation = "source-atop";
      smoke.fillStyle = "rgb(4 20 10 / 1)";
      smoke.fillRect(0, 0, W, H);
      smoke.globalCompositeOperation = "source-over";
    }
    // Fire strength decreases with arrival time. The earliest solid cell
    // gives the CPU fallback its peak even when no masks are needed.
    firstIgnition = Infinity;
    for (let i = 0; i < body.length; i += 1) {
      body[i] = solid(i) ? 1 : 0;
      if (body[i]) firstIgnition = Math.min(firstIgnition, at[i]);
    }
    quench();
    if (!alpha || (fireGL && !fireGL.available())) {
      fireGL?.dispose();
      fireGL = null;
    }
    if (alpha) fireGL ??= createRexonanceMaxFireGL(doc, W, H, coarse);
    if (fireGL && !fireGL.register(body, at, cols, rows, core, floorY)) {
      fireGL.dispose();
      fireGL = null;
    }
    unbroken = () => {
      unbroken = null;
      breakArmour(standard, solid, reach);
    };
    // The armour's cells, on its outline (open above or beside) or inside
    // (the plates are cut from inside where there is any).
    const edges = [];
    const inside = [];
    const empty = (k) => !alpha || alpha[k * 4 + 3] < 60;
    for (let i = 0; i < at.length; i += 1) {
      if (!solid(i)) continue;
      const c = i % cols;
      const open =
        alpha &&
        (i < cols || empty(i - cols) || (c > 0 && empty(i - 1)) || (c < cols - 1 && empty(i + 1)));
      (open ? edges : inside).push(i);
    }
    // The old armour's plates: ten pieces cut from its own art (irregular,
    // charred, a green-hot rim), and where each is thrown from.
    if (paint && inside.length + edges.length) {
      const all = inside.length ? inside : edges;
      paint.save();
      for (let k = 0; k < PLATES; k += 1) {
        const i = all[Math.floor(hash(k, 31) * all.length)];
        const x0 = PLATE_X + k * PLATE;
        paint.clearRect(x0, 0, PLATE, PLATE);
        paint.save();
        paint.beginPath();
        const corners = 5 + (k % 3);
        for (let c = 0; c < corners; c += 1) {
          const a = (c / corners) * TAU + hash(k * 7 + c, 33) * 0.7;
          const r = PLATE * (0.22 + 0.24 * hash(k * 7 + c, 34));
          const px = x0 + PLATE / 2 + Math.cos(a) * r;
          const py = PLATE / 2 + Math.sin(a) * r;
          if (c) paint.lineTo(px, py);
          else paint.moveTo(px, py);
        }
        paint.closePath();
        paint.clip();
        const sx = cx(i) - PLATE / 2;
        const sy = cy(i) - PLATE / 2;
        const px = (standard.naturalWidth || standard.width || W) / W;
        const py = (standard.naturalHeight || standard.height || H) / H;
        paint.drawImage(standard, sx * px, sy * py, PLATE * px, PLATE * py, x0, 0, PLATE, PLATE);
        paint.globalCompositeOperation = "source-atop";
        paint.fillStyle = "rgb(8 30 14 / 0.55)";
        paint.fillRect(x0, 0, PLATE, PLATE);
        paint.globalCompositeOperation = "source-over";
        paint.strokeStyle = maxFlameColour(0.82, 0.9);
        paint.lineWidth = 2.2;
        paint.stroke();
        paint.restore();
      }
      paint.restore();
      const capacityPlates = plates.length / PLATE_STRIDE;
      for (let j = 0; j < capacityPlates; j += 1) {
        const i = all[Math.floor(hash(j, 41) * all.length)];
        const o = plateCount * PLATE_STRIDE;
        const x = cx(i);
        const y = cy(i);
        let dx = x - core[0] + (hash(j, 42) - 0.5) * W * 0.2;
        let dy = y - core[1] + (hash(j, 43) - 0.5) * H * 0.1 - H * 0.05;
        const d = Math.hypot(dx, dy) || 1;
        dx /= d;
        dy /= d;
        plates[o] = x;
        plates[o + 1] = y;
        plates[o + 2] = dx;
        plates[o + 3] = dy;
        plates[o + 4] = H * (0.22 + 0.5 * hash(j, 44));
        plates[o + 5] = (hash(j, 45) - 0.5) * 9;
        plates[o + 6] = 14 + 28 * hash(j, 46) * hash(j, 46);
        plates[o + 7] = Math.floor(hash(j, 47) * PLATES);
        plateCount += 1;
      }
    }
    const capacitySparks = sparks.length / SPARK_STRIDE;
    for (let j = 0; j < capacitySparks; j += 1) {
      const o = sparkCount * SPARK_STRIDE;
      const r = Math.sqrt(hash(j, 51)) * H * 0.16;
      const a = hash(j, 52) * TAU;
      sparks[o] = core[0] + Math.cos(a) * r * 0.7;
      sparks[o + 1] = core[1] + Math.sin(a) * r;
      sparks[o + 2] = a + (hash(j, 53) - 0.5) * 0.5;
      sparks[o + 3] = H * (0.3 + 0.55 * hash(j, 54));
      sparks[o + 4] = hash(j, 55);
      sparkCount += 1;
    }
  }

  // Where the old armour breaks, painted once: the light in its cracks, and
  // each shard cut from its own charred art with its edge still hot.
  function breakArmour(standard, solid, farthest) {
    const plan = planShards(size, core, cols, rows, solid, coarse);
    shards = plan.pieces;
    broken.width = plan.width;
    broken.height = plan.height;
    const piece = broken.getContext("2d");
    const light = cracked.map((canvas) => canvas.getContext("2d"));
    if (!piece || light.some((paint) => !paint)) {
      shards = [];
      return;
    }
    for (const paint of light) {
      paint.setTransform(1, 0, 0, 1, 0, 0);
      paint.globalCompositeOperation = "source-over";
      paint.clearRect(0, 0, W / 2, H / 2);
      paint.globalCompositeOperation = "lighter";
      paint.lineJoin = "round";
    }
    for (const [k, shard] of shards.entries()) {
      // It leaves its place as the reveal reaches it: MAX is under it.
      shard.leaves =
        MAX_BLAST.reveal[0] +
        (MAX_BLAST.reveal[1] - MAX_BLAST.reveal[0] - 0.03) *
          clamp01(maxBlastReach(shard.cx, shard.cy, core) / farthest);
      const paint = light[shard.reach < 0.3 ? 0 : 1];
      traceShard(paint, shard.shape, 0, 0, 0.5);
      for (const [width, colour] of CRACK) {
        // (No two alike: some are hairlines, some gape.)
        paint.lineWidth =
          width * (0.35 + 1.3 * hash(k, 61)) * (1.2 - 0.5 * Math.min(1, shard.reach * 1.6));
        paint.strokeStyle = colour;
        paint.stroke();
      }
      const { grain } = plan;
      piece.save();
      piece.beginPath();
      piece.rect(shard.sx, shard.sy, shard.tw, shard.th);
      piece.clip();
      traceShard(piece, shard.shape, shard.sx / grain - shard.x, shard.sy / grain - shard.y, grain);
      piece.clip();
      piece.globalCompositeOperation = "source-over";
      piece.drawImage(
        standard,
        shard.sx - shard.x * grain,
        shard.sy - shard.y * grain,
        W * grain,
        H * grain,
      );
      piece.globalCompositeOperation = "source-atop";
      piece.fillStyle = "rgb(5 22 10 / 0.6)";
      piece.fillRect(shard.sx, shard.sy, shard.tw, shard.th);
      piece.strokeStyle = maxFlameColour(0.6, 0.5);
      piece.lineWidth = 9 * grain;
      piece.stroke();
      piece.strokeStyle = maxFlameColour(0.93, 0.95);
      piece.lineWidth = 3.4 * grain;
      piece.stroke();
      piece.restore();
    }
    for (const paint of light) {
      paint.globalCompositeOperation = "destination-in";
      paint.drawImage(standard, 0, 0, W / 2, H / 2);
      paint.globalCompositeOperation = "source-over";
    }
  }

  // Scrubbing changes these masks and the fuel. At the same progress only
  // the clock-dependent heat field changes, so the mask canvases stay put.
  function updatePose(u) {
    const rewinding = stepped !== null && u < pose.progress && u < MAX_BLAST.clear[0];
    const wasClearing = pose.progress > MAX_BLAST.clear[0];
    const revealStarted = u > MAX_BLAST.reveal[0];
    const revealed = u >= MAX_BLAST.reveal[1];
    // Keep the last partial pose intact while the final art is shown.
    const reuseMasks = revealed || u === pose.maskProgress;
    const reveal = reuseMasks ? null : revealPixels.data;
    const char = reuseMasks ? null : charPixels.data;
    const lit = reuseMasks ? null : glowPixels.data;
    let left = cols;
    let right = -1;
    let top = rows;
    let bottom = -1;
    let whole = true;
    let charring = false;
    let glowing = false;
    let burning = 0;
    // After the reveal the shader alone supplies the fire.
    // Preserve the last partial mask and its bounds during the full reveal.
    // CPU heat still follows the current progress when seeking backwards.
    const cells = reuseMasks && fireGL ? 0 : at.length;
    for (let i = 0; i < cells; i += 1) {
      const alpha = i * 4 + 3;
      if (!fireGL) {
        const strength = body[i] ? maxBlastFire(u, at[i]) : 0;
        if (rewinding) {
          // Use the feed buffer for these ratios until the next simulation
          // step. During clearing the front had covered all the armour.
          const previous = wasClearing ? 1 : fuel[i];
          fed[i] = strength < previous ? strength / previous : 1;
        }
        fuel[i] = strength;
        burning = Math.max(burning, strength);
      }
      // The centre-out reveal is zero before its beat and complete
      // everywhere at its end. Only the fire still needs the fuel then.
      if (reuseMasks) continue;
      const m = revealStarted ? 255 * maxBlastReveal(u, reachOf[i]) : 0;
      if (revealStarted) reveal[alpha] = m;
      if (m < 255) whole = false;
      const c = 255 * 0.85 * maxBlastChar(u, at[i]) * (1 - m / 255);
      char[alpha] = c;
      if (c > 0) charring = true;
      const g = 255 * maxBlastGlow(u, at[i]) * (1 - m / 255);
      lit[alpha] = g;
      if (g > 0) glowing = true;
      if (m > 0 || c > 0 || g > 0) {
        const col = i % cols;
        const row = (i - col) / cols;
        if (col < left) left = col;
        if (col > right) right = col;
        if (row < top) top = row;
        if (row > bottom) bottom = row;
      }
    }
    // Cool only the heat from armour the front has receded from. Keep
    // the rest of the sheet moving, including the tongues in the air.
    if (!burning) quench();
    else if (rewinding)
      for (let i = 0; i < field.length; i += 1) field[i] *= fed[origin[i]];
    pose.progress = u;
    if (reuseMasks) return;
    pose.maskProgress = u;
    pose.whole = whole;
    pose.charring = charring;
    pose.glowing = glowing;
    pose.width = 0;
    if (whole || right < 0) return;

    const cw = W / cols;
    const ch = H / rows;
    pose.x = Math.max(0, Math.floor((left - 1) * cw));
    pose.y = Math.max(0, Math.floor((top - 1) * ch));
    pose.width = Math.min(W, Math.ceil((right + 2) * cw)) - pose.x;
    pose.height = Math.min(H, Math.ceil((bottom + 2) * ch)) - pose.y;
    if (charring) charBrush.putImageData(charPixels, 0, 0);
    if (glowing) glowBrush.putImageData(glowPixels, 0, 0);
    if (revealStarted) revealBrush.putImageData(revealPixels, 0, 0);
  }

  let scratchDirty = false;
  // Draws `art` through `mask` (cells) into the scratch layer within x, y,
  // w, h (figure px).
  // (`over`, at `overAlpha`: drawn over the art first, on its own shape.)
  const masked = (art, maskCanvas, x, y, w, h, over = null, overAlpha = 0) => {
    layer.globalCompositeOperation = "source-over";
    if (scratchDirty) layer.clearRect(x, y, w, h);
    scratchDirty = true;
    layer.drawImage(art, 0, 0, W, H);
    if (over && overAlpha > 0.004) {
      layer.globalAlpha = overAlpha;
      layer.drawImage(over, 0, 0, W, H);
      layer.globalAlpha = 1;
    }
    layer.globalCompositeOperation = "destination-in";
    layer.drawImage(maskCanvas, 0, 0, W, H);
  };

  // The canvas's reach about the figure this frame (figure px: left, top,
  // right, bottom; unbounded without one).
  let reachL = -Infinity;
  let reachT = -Infinity;
  let reachR = Infinity;
  let reachB = Infinity;
  // A glow (a sheet sprite) centred at x, y with radii rx, ry, each radius
  // shortened to the canvas's reach: never cut by its edge.
  const glow = (ctx, sx, x, y, rx, ry) => {
    const kx = Math.max(1, Math.min(rx, x - reachL, reachR - x));
    const ky = Math.max(1, Math.min(ry, y - reachT, reachB - y));
    ctx.drawImage(sheet, sx, 0, GLOW, GLOW, x - kx, y - ky, kx * 2, ky * 2);
  };

  return {
    /** Draws the play at u (0 → 1) over `standard`, which the caller has
     * already drawn at 0, 0, W, H of `ctx` (figure space): MAX replaces it
     * from the blast. `clock`: seconds (the flames' own motion); `bounds`:
     * the canvas's reach about the figure ([left, top, right, bottom],
     * figure px), inside which the flames, the glows and the ring stay;
     * `glare`: how much of its flash and white heat shows (0 to 1; one shone
     * a moment ago). */
    draw(ctx, u, standard, max, clock = 0, bounds = null, glare = 1) {
      reachL = bounds ? bounds[0] : -Infinity;
      reachT = bounds ? bounds[1] : -Infinity;
      reachR = bounds ? bounds[2] : Infinity;
      reachB = bounds ? bounds[3] : Infinity;
      if (!(u > 0) || !standard || !max) {
        quench();
        return;
      }
      if (
        !layer ||
        !revealPixels ||
        !charPixels ||
        !glowPixels ||
        !firePixels ||
        !revealBrush ||
        !charBrush ||
        !glowBrush ||
        !soot ||
        !smoke ||
        !kindleBrush
      ) {
        // No canvases of its own: MAX's art, faded in.
        ctx.globalAlpha = smooth(span(u, MAX_BLAST.reveal));
        ctx.drawImage(max, 0, 0, W, H);
        ctx.globalAlpha = 1;
        return;
      }
      if (standard !== from || max !== to) register(standard, max);
      unbroken?.();
      const poseChanged = u !== pose.progress;
      if (poseChanged) updatePose(u);
      ctx.globalAlpha = 1;
      const shade = maxBlastShade(u);
      const white = 0.15 + 0.85 * glare;
      const glowing = maxBlastGlowing(u) * white;
      const drawn = maxBlastDraw(u);
      if (u >= MAX_BLAST.reveal[1] || pose.whole) {
        ctx.globalCompositeOperation = "destination-out";
        ctx.drawImage(standard, 0, 0, W, H);
        ctx.globalCompositeOperation = "source-over";
        ctx.drawImage(max, 0, 0, W, H);
        if (shade > 0.004) {
          ctx.globalAlpha = shade;
          ctx.drawImage(smoked, 0, 0, W, H);
          ctx.globalAlpha = 1;
        }
        if (glowing > 0.004) {
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = 0.6 * glowing;
          ctx.drawImage(max, 0, 0, W, H);
          ctx.globalAlpha = 1;
        }
      } else if (pose.width > 0) {
        const { x, y, width: w, height: h } = pose;
        // A scaled draw can sample just outside its source rectangle. On a
        // reverse scrub the previous, wider mask still occupies that border.
        // Clear it before the clip, keeping the actual cut-out unchanged.
        layer.clearRect(x - 2, y - 2, w + 4, h + 4);
        scratchDirty = false;
        layer.save();
        layer.beginPath();
        layer.rect(x, y, w, h);
        layer.clip();
        // The armour chars under the fire…
        if (pose.charring) {
          masked(charred, charCanvas, x, y, w, h);
          ctx.globalCompositeOperation = "source-over";
          ctx.drawImage(scratch, x, y, w, h, x, y, w, h);
        }
        // …lit by it: one continuous light spreading over the armour from
        // the reactor, its edge the hottest (no fire starts on its own).
        if (pose.glowing) {
          masked(kindled, glowCanvas, x, y, w, h);
          ctx.globalCompositeOperation = "screen";
          // (Less of it once the fire has left the armour.)
          ctx.globalAlpha = 0.5 - 0.36 * drawn;
          ctx.drawImage(scratch, x, y, w, h, x, y, w, h);
          ctx.globalAlpha = 1;
        }
        if (u > MAX_BLAST.reveal[0]) {
          // …and is blown off: the old armour's pixels go (the scene's light
          // round them stays)…
          masked(standard, revealCanvas, x, y, w, h);
          ctx.globalCompositeOperation = "destination-out";
          ctx.drawImage(scratch, x, y, w, h, x, y, w, h);
          // …and MAX stands in the blast (dark in the flames at first).
          masked(max, revealCanvas, x, y, w, h, smoked, shade);
          ctx.globalCompositeOperation = "source-over";
          ctx.drawImage(scratch, x, y, w, h, x, y, w, h);
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = 0.6 * glowing;
          ctx.drawImage(scratch, x, y, w, h, x, y, w, h);
          ctx.globalAlpha = 1;
        }
        layer.restore();
      }
      if (!(u < MAX_BLAST.quiet)) {
        ctx.globalCompositeOperation = "source-over";
        return;
      }
      // The heat round the burning figure: behind it, never a tint over it.
      const heat = maxBlastHeat(u);
      if (heat > 0.004) {
        ctx.globalCompositeOperation = "destination-over";
        ctx.globalAlpha = 0.9 * heat;
        glow(ctx, GLOW_X, W * 0.5, H * 0.44, W * 0.7, H * 0.56);
      }
      // The light in the charred armour's cracks, over it and under the fire.
      if (u > MAX_BLAST.cracks[0] && u < MAX_BLAST.burst && shards.length) {
        ctx.globalCompositeOperation = "lighter";
        for (let k = 0; k < cracked.length; k += 1) {
          ctx.globalAlpha = maxBlastCracks(u, k);
          if (ctx.globalAlpha > 0.004) ctx.drawImage(cracked[k], 0, 0, W, H);
        }
      }
      // The reactor kindles, and swells white-hot before the blast.
      const swell = maxBlastSwell(u) * glare;
      ctx.globalCompositeOperation = "screen";
      const kindle = smooth(span(u, MAX_BLAST.ignite)) * (1 - 0.5 * smooth(span(u, [0.12, 0.3])));
      if (kindle + swell > 0.004 && u < MAX_BLAST.burst) {
        const r = 46 + 50 * smooth(u / 0.2) + 150 * swell;
        ctx.globalAlpha = Math.min(1, 0.7 * kindle + 0.8 * swell);
        glow(ctx, GLOW_X + (swell > 0.5 ? GLOW : 0), core[0], core[1], r, r);
      }
      const roar = maxBlastRoar(u);
      // The floor's glow: one band under the feet, spreading outward as the
      // floor catches (its flames stand in it).
      const remaining = 1 - smooth(span(u, MAX_BLAST.clear));
      const floorLit = smooth(span(u, MAX_BLAST.floor)) * remaining * (1 - drawn);
      if (floorLit > 0.004) {
        ctx.globalAlpha = 0.55 * Math.min(1, floorLit * 2);
        // (Kept off the canvas's bottom edge, where it would be cut.)
        glow(
          ctx,
          GLOW_X,
          core[0],
          Math.min(floorY, reachB - H * 0.02),
          W * (0.16 + 0.42 * floorLit),
          H * 0.035,
        );
      }
      // The fire: one fire over the whole figure, its tongues rising off it
      // into the air, wherever it has caught (taller and hotter as it
      // swells and roars up with the blast). Nothing is drawn on its own,
      // so nothing reads as a spot.
      if (fireGL && u > MAX_BLAST.ignite[0] && u < MAX_BLAST.clear[1]) {
        if (!fireGL.draw(ctx, u, clock, floorLit, swell, roar, bounds)) {
          fireGL.dispose();
          fireGL = null;
          // Even a held pose needs CPU fuel immediately on context loss.
          // Keep the current masks and seed the first step at this progress.
          for (let i = 0; i < at.length; i += 1) {
            fuel[i] = body[i] ? maxBlastFire(u, at[i]) : 0;
          }
        }
      }
      // A second paint at the very same time and progress reuses this
      // frame, including its noise sequence. A scrub can change either.
      const burning = !fireGL && (maxBlastFire(u, firstIgnition) > 0.01 || smouldering) && fireBrush;
      if (burning && (poseChanged || clock !== stepped)) {
        const steps =
          stepped === null ? 1 : Math.max(1, Math.min(3, Math.round((clock - stepped) * 60)));
        stepped = clock;
        const feed = 0.6 * (1 + 0.3 * swell + 0.35 * roar);
        const cool = 0.019 * (1 - 0.3 * swell - 0.35 * roar);
        // This frame's feed from the armour (wavering bands rippling up it:
        // smooth, so the fire never looks grainy) and each column's
        // cooling (less up some columns than others, those columns
        // wandering: tongues that lick up and fall back, never a ragged row).
        for (let i = 0; i < fuel.length; i += 1) {
          const f = fuel[i];
          if (f > 0) {
            const c = i % cols;
            const r = (i - c) / cols;
            const ripple = Math.sin(0.55 * c + 2.1 * Math.sin(0.11 * r - 4.3 * clock + 0.23 * c));
            fed[i] = f * feed * (0.62 + 0.38 * ripple);
          } else fed[i] = 0;
        }
        for (let c = 0; c < cols; c += 1)
          cooling[c] =
            cool *
            (0.25 +
              1.3 * (0.5 + 0.5 * Math.sin(1.37 * c + 3.1 * Math.sin(0.21 * c + 1.9 * clock))));
        let hottest = 0;
        for (let k = 0; k < steps; k += 1)
          for (let r = 0; r < fieldRows; r += 1) {
            const below = r + 1 < fieldRows ? (r + 1) * cols : -1;
            const figure = r - headRows;
            for (let c = 0; c < cols; c += 1) {
              // The heat from the cell below (wavering a cell either way),
              // cooled a little as it climbs…
              let h = 0;
              let cell = 0;
              if (below >= 0) {
                const lean = random();
                const source = Math.min(
                  cols - 1,
                  Math.max(0, c + (lean < 0.18 ? -1 : lean > 0.82 ? 1 : 0)),
                );
                h = field[below + source] - cooling[c] - cool * 0.35 * random();
                cell = origin[below + source];
              }
              // …and the burning armour feeding it.
              if (figure >= 0) {
                const here = figure * cols + c;
                if (fed[here] > h) {
                  h = fed[here];
                  cell = here;
                }
              }
              h = h > 0 ? h : 0;
              field[r * cols + c] = h;
              origin[r * cols + c] = cell;
              if (h > hottest) hottest = h;
            }
          }
        smouldering = hottest > 0.01;
        const pixels = firePixels.data;
        // (Drawn softened over its neighbours: one fire, never a grain.)
        for (let r = 0; r < fieldRows; r += 1)
          for (let c = 0; c < cols; c += 1) {
            const i = r * cols + c;
            const l = c > 0 ? field[i - 1] : 0;
            const rt = c < cols - 1 ? field[i + 1] : 0;
            const up = r > 0 ? field[i - cols] : 0;
            const dn = r < fieldRows - 1 ? field[i + cols] : 0;
            const h = 0.4 * field[i] + 0.15 * (l + rt + up + dn);
            const k = Math.min(255, Math.floor(h * 255));
            const o = i * 4;
            pixels[o] = fireColours[k * 3];
            pixels[o + 1] = fireColours[k * 3 + 1];
            pixels[o + 2] = fireColours[k * 3 + 2];
            pixels[o + 3] = h < 0.05 ? 0 : 255 * Math.pow(Math.min(1, (h - 0.05) / 0.75), 1.2);
          }
        fireBrush.putImageData(firePixels, 0, 0);
      }
      if (burning) {
        const fireTop = (headRows * H) / rows;
        ctx.save();
        if (bounds) {
          ctx.beginPath();
          ctx.rect(reachL, reachT, reachR - reachL, reachB - reachT);
          ctx.clip();
        }
        ctx.globalCompositeOperation = "screen";
        // The fire's feed already subsides. Only in the second half of
        // clearing, fade the heat still aloft to zero along with the floor.
        // (Without the shader the reactor cannot draw it in: it thins out.)
        ctx.globalAlpha = 0.85 * smooth(2 * remaining) * (1 - 0.8 * drawn);
        ctx.drawImage(fireCanvas, 0, 0, cols, fieldRows, 0, -fireTop, W, H + fireTop);
        ctx.restore();
      }
      // All of the fire in the reactor: its white heat stands over it.
      if (drawn > 0.004) {
        const r = H * (0.05 + 0.15 * drawn * drawn);
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = drawn * white;
        glow(ctx, GLOW_X + GLOW, core[0], core[1], r, r);
        ctx.globalAlpha = 0.6 * drawn;
        glow(ctx, GLOW_X, core[0], core[1], r * 2.6, r * 2.6);
      }
      // The blast: its flash and shock ring from the reactor, the old
      // armour's shards and plates and the sparks thrown out.
      if (u >= MAX_BLAST.burst && u < MAX_BLAST.debris[1]) {
        const t = (u - MAX_BLAST.burst) / (MAX_BLAST.debris[1] - MAX_BLAST.burst);
        const flash = maxBlastFlash(u) * glare;
        ctx.globalCompositeOperation = "lighter";
        if (flash > 0.004) {
          // (A pale core over the figure, in a wide forest-green bloom.)
          const r = H * (0.3 + 0.5 * span(u, MAX_BLAST.flash));
          ctx.globalAlpha = 0.9 * flash;
          glow(ctx, GLOW_X + GLOW, core[0], core[1], r, r);
          ctx.globalAlpha = 0.7 * flash;
          glow(ctx, GLOW_X, core[0], core[1] + r * 0.2, r * 2, r * 1.8);
        }
        const ringT = span(u, [MAX_BLAST.burst, MAX_BLAST.burst + 0.12]);
        if (ringT > 0 && ringT < 1) {
          // (It stops at the canvas's reach and is gone there.)
          const wide = Math.min(
            core[0] - reachL,
            reachR - core[0],
            (core[1] - reachT) / 0.92,
            (reachB - core[1]) / 0.92,
          );
          const r = Math.min(wide, H * (0.06 + 0.95 * (1 - Math.pow(1 - ringT, 2.2))));
          ctx.globalAlpha =
            0.85 * Math.pow(1 - ringT, 1.3) * (r < wide ? 1 : 1 - smooth(ringT * 2 - 0.4));
          ctx.drawImage(
            sheet,
            RING_X,
            0,
            RING,
            RING,
            core[0] - r,
            core[1] - r * 0.92,
            r * 2,
            r * 1.84,
          );
          // …and over the floor, from under the feet.
          const along = Math.min(wide, W * (0.2 + 1.1 * (1 - Math.pow(1 - ringT, 2))));
          const deep = Math.min(along * 0.13, reachB - floorY);
          if (deep > 1) {
            ctx.globalAlpha = 0.6 * Math.pow(1 - ringT, 1.5);
            ctx.drawImage(
              sheet,
              RING_X,
              0,
              RING,
              RING,
              core[0] - along,
              floorY - deep,
              along * 2,
              deep * 2,
            );
          }
        }
        // The armour itself, off along its cracks: from its own place, out
        // and slowing, turning over, a few of them at the reader.
        ctx.globalCompositeOperation = "source-over";
        const left = 1 - smooth((t - 0.2) / 0.55);
        if (left > 0.004)
          for (let j = 0; j < shards.length; j += 1) {
            const s = shards[j];
            const gone = Math.max(0, (u - s.leaves) / (MAX_BLAST.debris[1] - MAX_BLAST.burst));
            const off = 1 - Math.pow(1 - Math.min(1, gone * 1.2), 2.6);
            const x = s.cx + s.dx * s.throw * off;
            const y = s.cy + s.dy * s.throw * off + H * 0.2 * gone * gone;
            // (Flying, it is gone before the canvas would cut it.)
            const room = clamp01(Math.min(x - reachL, reachR - x, y - reachT, reachB - y) / 70);
            const shown = left * (1 - (1 - room) * Math.min(1, 4 * off));
            if (!(shown > 0.004)) continue;
            const turnOver = Math.cos(s.flip * off * 1.6);
            const grown = 1 + s.grow * off;
            ctx.globalAlpha = shown;
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(s.spin * off);
            ctx.scale(grown * (Math.abs(turnOver) < 0.12 ? 0.12 : turnOver), grown);
            ctx.drawImage(broken, s.sx, s.sy, s.tw, s.th, -s.w / 2, -s.h / 2, s.w, s.h);
            ctx.restore();
          }
        // Plates: thrown out fast and slowing, turning, the rim's heat fading.
        ctx.globalCompositeOperation = "source-over";
        const go = 1 - Math.pow(1 - Math.min(1, t * 1.35), 2.4);
        const fade = 1 - smooth((t - 0.35) / 0.55);
        if (fade > 0.004)
          for (let j = 0; j < plateCount; j += 1) {
            const o = j * PLATE_STRIDE;
            const throwOut = plates[o + 4] * go;
            const x = plates[o] + plates[o + 2] * throwOut;
            const y = plates[o + 1] + plates[o + 3] * throwOut + H * 0.05 * t * t;
            const s = plates[o + 6] * (1 - 0.25 * t);
            ctx.globalAlpha = fade;
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(plates[o + 5] * go);
            ctx.drawImage(
              sheet,
              PLATE_X + plates[o + 7] * PLATE,
              0,
              PLATE,
              PLATE,
              -s / 2,
              -s / 2,
              s,
              s,
            );
            ctx.restore();
          }
        // (The light in the cracks goes out as they open, and the flash
        // shines through between the shards and for a moment over them.)
        ctx.globalCompositeOperation = "lighter";
        const opening = 1 - smooth((u - MAX_BLAST.burst) / 0.026);
        if (opening > 0.004) {
          ctx.globalAlpha = opening;
          ctx.drawImage(cracked[1], 0, 0, W, H);
        }
        if (flash > 0.3) {
          ctx.globalAlpha = Math.min(1, 1.5 * (flash - 0.3));
          glow(ctx, GLOW_X + GLOW, core[0], core[1], H * 0.4, H * 0.4);
          glow(ctx, GLOW_X + GLOW, core[0], core[1], H * 0.2, H * 0.2);
        }
        // Sparks: fine points of the fire, out and gone.
        ctx.globalCompositeOperation = "lighter";
        for (let j = 0; j < sparkCount; j += 1) {
          const o = j * SPARK_STRIDE;
          const seed = sparks[o + 4];
          const life = 0.45 + 0.55 * seed;
          const s = t / life;
          if (s >= 1) continue;
          const out = sparks[o + 3] * (1 - Math.pow(1 - s, 2.2));
          const size = 2.2 + 3 * ((seed * 7.7) % 1);
          ctx.globalAlpha = 0.95 * (1 - s) * smooth(s / 0.04);
          ctx.drawImage(
            sheet,
            EMBER_X,
            0,
            EMBER,
            EMBER,
            sparks[o] + Math.cos(sparks[o + 2]) * out - size / 2,
            sparks[o + 1] + Math.sin(sparks[o + 2]) * out * 0.9 - size / 2,
            size,
            size,
          );
        }
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    },
    // A seek can skip both cold ends of the play. Forget the previous
    // fire when the scene leaves MAX, retaining the registered suits.
    resetHeat: quench,
    /** Registers the two suits ahead of the play (idle time): its first
     * frame then reads nothing back. `inSteps`: only a share of it in this
     * call; true while there is more to do. */
    prepare(standard, max, inSteps = false) {
      if (!standard || !max) return false;
      if (standard !== from || max !== to) {
        register(standard, max);
        if (inSteps && unbroken) return true;
      } else if (!unbroken) return false;
      unbroken?.();
      if (!layer) return false;
      layer.globalCompositeOperation = "source-over";
      layer.drawImage(standard, 0, 0, W, H);
      layer.drawImage(max, 0, 0, W, H);
      layer.drawImage(charred, 0, 0, W, H);
      layer.drawImage(smoked, 0, 0, W, H);
      layer.drawImage(kindled, 0, 0, W, H);
      layer.drawImage(revealCanvas, 0, 0, W, H);
      layer.drawImage(charCanvas, 0, 0, W, H);
      layer.drawImage(glowCanvas, 0, 0, W, H);
      layer.drawImage(fireCanvas, 0, 0);
      layer.drawImage(sheet, 0, 0);
      for (const canvas of cracked) layer.drawImage(canvas, 0, 0);
      layer.drawImage(broken, 0, 0);
      layer.clearRect(0, 0, W, H);
      return false;
    },
    dispose() {
      fireGL?.dispose();
      fireGL = null;
      for (const c of [
        probe,
        revealCanvas,
        charCanvas,
        glowCanvas,
        scratch,
        charred,
        smoked,
        kindled,
        sheet,
        fireCanvas,
        ...cracked,
        broken,
      ])
        c.width = c.height = 0;
      shards = [];
      unbroken = null;
      from = to = null;
      plateCount = sparkCount = 0;
    },
  };
}
