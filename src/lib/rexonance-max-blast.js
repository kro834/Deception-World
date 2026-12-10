/* REXONANCE MAX's completion (owner, 2026-11-12, the form change's own note):
   「レクソナンスサーガ・マックスは緑の炎に焼かれて爆散して変身する。」
   — and 2026-12-09: 「マックスへの変身アニメーションも大幅に改善して。」

   MAX is suited up exactly as the standard Rexonance Saga is; this is its
   completion, drawn over the finished standard suit. Rexonance's own forest
   green fire (rexonance-fire/fire-tuning.js RAMP_SOOTY: shaded tips, a
   forest body, pale green only in its rare cores) kindles slowly at the
   reactor and runs out over the whole figure — head, feet and the floor
   under them — and burns it: the armour chars dark under the flames. The
   fire swells white-hot at the reactor, and the armour explodes apart: a
   flash from the reactor, a shock ring, charred plates of the old armour
   and sparks thrown out. MAX stands in the blast, revealed from its middle
   out, and the fire on it subsides slowly until nothing is left of it (the
   caller draws MAX's exact art at the end). ULTRA's completion is another
   thing (its fire turns cyan-blue and violet; nanites pour in): MAX's fire
   stays green, chars, and blows the old armour off.

   One 2D renderer serves the scroll scene (rexonance-resonance.js, over the
   finished standard suit in ASSEMBLY_BEATS.form) and the selected entry
   (rexonance-direct-assembly.js). Every pose is a closed form of the play's
   progress u (0 → 1), so a scroll scrubs it both ways; the flames' own
   motion runs on the wall clock (at rest too). The body never moves: only
   the fire, the light and what is blown off it do. Its canvases, sprites
   and buffers are made once on registration; a frame allocates nothing. */
import { RAMP_SOOTY } from "./rexonance-fire/fire-tuning.js";
import { FLAME_TONGUES, paintFlameTongues } from "./rexonance-ultra-burn.js";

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
  /** White heat at the reactor and through the fire, just before it goes. */
  swell: Object.freeze([0.47, 0.58]),
  /** It explodes apart. */
  burst: 0.58,
  flash: Object.freeze([0.58, 0.68]),
  /** MAX, from the blast's middle out. */
  reveal: Object.freeze([0.585, 0.645]),
  /** The old armour's plates and the sparks thrown off. */
  debris: Object.freeze([0.58, 0.9]),
  /** MAX's shade in its fire at the blast (it comes up as the fire clears). */
  shade: 0.5,
  /** The fire on MAX subsides (slowly) and is out. */
  clear: Object.freeze([0.66, 0.95]),
  /** Nothing of the play after this. */
  quiet: 0.96,
  /** Flame sites on the outline and the floor (fine, coarse): two tongues
   * each, and now and then an ember. (Over the body the fire is one sheet:
   * the curtain, never tufts dotted over it.) */
  sites: Object.freeze({ fine: 220, coarse: 130 }),
  /** Plates of the old armour blown off (fine, coarse). */
  plates: Object.freeze({ fine: 120, coarse: 64 }),
  /** Sparks thrown out by the blast (fine, coarse). */
  sparks: Object.freeze({ fine: 220, coarse: 110 }),
  /** A tongue's rate (cycles a second, slowest to fastest). */
  rate: Object.freeze([1.1, 2.1]),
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

// The sheet: the tongues (three tones of the forest fire: shaded, body,
// hot), the glows (the forest heat, the pale flash), an ember,
// the shock ring and the old armour's plates (cut from its art on
// registration).
const TONES = 3;
const { shapes: SHAPES, width: LICK_W, height: LICK_H } = FLAME_TONGUES;
const TONGUES_W = TONES * SHAPES * LICK_W;
const GLOW = 64;
const GLOW_X = TONGUES_W;
const EMBER = 16;
const EMBER_X = GLOW_X + 2 * GLOW;
const RING = 128;
const RING_X = EMBER_X + EMBER;
const PLATE = 40;
const PLATES = 10;
const PLATE_X = RING_X + RING;
const SHEET_W = PLATE_X + PLATES * PLATE;
const SHEET_H = Math.max(LICK_H, RING);
const HEAT = [0.7, 0.86, 1];
const STRIDE = 7;
const PLATE_STRIDE = 8;
const SPARK_STRIDE = 5;
const TAU = Math.PI * 2;

function radial(paint, x, y, r, stops) {
  const g = paint.createRadialGradient(x, y, 0, x, y, r);
  for (const [at, colour] of stops) g.addColorStop(at, colour);
  paint.fillStyle = g;
  paint.fillRect(x - r, y - r, r * 2, r * 2);
}
function paintSheet(paint) {
  const tongues = paint.createImageData(TONGUES_W, LICK_H);
  if (tongues?.data) {
    paintFlameTongues(tongues, TONES, (tone, t) => ramp(RAMP_SOOTY, t * HEAT[tone]).slice(1));
    paint.putImageData(tongues, 0, 0);
  }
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
  // The fire over the body, one sheet of it: a curtain of tongues (half
  // scale, tiling upward) drawn through the plume (the figure's shape drawn
  // up into the air above it, quarter scale) where the fire has caught.
  const HEAD = Math.round(H * 0.18);
  const headRows = Math.ceil((rows * HEAD) / H);
  const curtainW = Math.ceil(W / 2);
  const curtainH = Math.ceil(H / 2);
  const burnH = Math.ceil((H + HEAD) / 2);
  const plumeW = Math.ceil(W / 4);
  const plumeH = Math.ceil((H + HEAD) / 4);
  const curtain = make(curtainW, curtainH);
  const burn = make(curtainW, burnH);
  const plume = make(plumeW, plumeH);
  const outline = make(plumeW, plumeH);
  const fireCanvas = make(cols, rows + headRows);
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
  const burnBrush = burn.getContext("2d");
  const fireBrush = fireCanvas.getContext("2d");
  const revealPixels = revealBrush?.createImageData(cols, rows) ?? null;
  const charPixels = charBrush?.createImageData(cols, rows) ?? null;
  const glowPixels = glowBrush?.createImageData(cols, rows) ?? null;
  const firePixels = fireBrush?.createImageData(cols, rows + headRows) ?? null;
  // Per cell: when the front reaches it, and its reach from the reactor.
  const at = new Float32Array(cols * rows);
  const reachOf = new Float32Array(cols * rows);
  // Per column: when the fire above it catches (its topmost armour's).
  const headAt = new Float32Array(cols);
  const pick = coarse ? "coarse" : "fine";
  // Per site: x, y, when it catches, its flames' height (negative: inside
  // the silhouette), its seed, its rate, its ember's rise (0: none).
  const sites = new Float32Array(MAX_BLAST.sites[pick] * STRIDE);
  // Per plate: x, y, its way out (unit x, y), its throw (px), its spin,
  // its size, its sprite.
  const plates = new Float32Array(MAX_BLAST.plates[pick] * PLATE_STRIDE);
  // Per spark: x, y, its angle, its throw, its seed.
  const sparks = new Float32Array(MAX_BLAST.sparks[pick] * SPARK_STRIDE);
  let siteCount = 0;
  let plateCount = 0;
  let sparkCount = 0;
  let floorY = H;
  const paint = sheet.getContext("2d");
  if (paint) paintSheet(paint);
  const weave = curtain.getContext("2d");
  if (weave) paintCurtain(weave);
  // The curtain: tongues packed edge to edge and overlapping, every tone,
  // painted once; it wraps top to bottom, so it can rise for ever.
  function paintCurtain(brush) {
    brush.globalCompositeOperation = "screen";
    const count = Math.round((curtainW * curtainH) / 520);
    for (let j = 0; j < count; j += 1) {
      const h = 30 + 50 * hash(j, 63);
      const w = h * 0.95;
      const x = hash(j, 61) * curtainW;
      const y = hash(j, 62) * curtainH;
      const tone = hash(j, 64) < 0.06 ? 2 : hash(j, 64) < 0.6 ? 0 : 1;
      const shape = Math.floor(hash(j, 65) * SHAPES);
      brush.globalAlpha = 0.45 + 0.4 * hash(j, 66);
      for (const wrap of [-curtainH, 0, curtainH])
        brush.drawImage(
          sheet,
          (tone * SHAPES + shape) * LICK_W,
          0,
          LICK_W,
          LICK_H,
          x - w / 2,
          y + wrap - h,
          w,
          h,
        );
    }
    brush.globalAlpha = 1;
    brush.globalCompositeOperation = "source-over";
  }
  let from = null;
  let to = null;

  function register(standard, max) {
    from = standard;
    to = max;
    siteCount = plateCount = sparkCount = 0;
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
    // The plume: both suits' shape (quarter scale, below the headroom),
    // drawn up into the air above it, fading as it rises: where the fire's
    // sheet can be.
    const outlineBrush = outline.getContext("2d");
    const plumeBrush = plume.getContext("2d");
    if (outlineBrush && plumeBrush) {
      const top = (HEAD / 4) * (plumeH / ((H + HEAD) / 4));
      const figH = plumeH - top;
      outlineBrush.globalCompositeOperation = "source-over";
      outlineBrush.clearRect(0, 0, plumeW, plumeH);
      outlineBrush.drawImage(standard, 0, top, plumeW, figH);
      outlineBrush.drawImage(max, 0, top, plumeW, figH);
      outlineBrush.globalCompositeOperation = "source-in";
      outlineBrush.fillStyle = "#fff";
      outlineBrush.fillRect(0, 0, plumeW, plumeH);
      outlineBrush.globalCompositeOperation = "source-over";
      plumeBrush.globalCompositeOperation = "source-over";
      plumeBrush.clearRect(0, 0, plumeW, plumeH);
      const steps = 12;
      for (let k = steps; k >= 0; k -= 1) {
        plumeBrush.globalAlpha = Math.pow(1 - k / (steps + 1), 2.6);
        const dy = (k * top) / steps;
        const dx = k ? 0.5 : 0;
        plumeBrush.drawImage(outline, -dx, -dy);
        plumeBrush.drawImage(outline, dx, -dy);
      }
      plumeBrush.globalAlpha = 1;
    }
    for (let c = 0; c < cols; c += 1) {
      headAt[c] = at[c];
      for (let r = 0; r < rows; r += 1)
        if (solid(r * cols + c)) {
          headAt[c] = at[r * cols + c];
          break;
        }
    }
    // The flame sites: on the silhouette (open above or beside) and on the
    // floor.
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
    const capacity = sites.length / STRIDE;
    const [slow, fast] = MAX_BLAST.rate;
    const floorSites = Math.round(capacity * 0.14);
    for (let j = 0; j < capacity; j += 1) {
      const o = siteCount * STRIDE;
      const seed = hash(j, 6);
      if (j < floorSites) {
        // The floor: a band under the feet, from them outward.
        const x = core[0] + (hash(j, 3) - 0.5) * W * 1.15;
        const out = Math.min(1, Math.abs(x - core[0]) / (W * 0.58));
        sites[o] = x;
        sites[o + 1] = floorY + (hash(j, 4) - 0.3) * H * 0.012;
        sites[o + 2] = MAX_BLAST.floor[0] + (MAX_BLAST.floor[1] - MAX_BLAST.floor[0]) * out;
        sites[o + 3] = (34 + 70 * hash(j, 5) * hash(j, 5)) * (1 - 0.45 * out);
      } else {
        const pool = edges.length ? edges : inside;
        if (!pool.length) break;
        const i = pool[Math.floor(hash(j, 1) * pool.length)];
        sites[o] = cx(i) + (hash(j, 3) - 0.5) * (W / cols);
        sites[o + 1] = cy(i) + (hash(j, 4) - 0.5) * (H / rows);
        sites[o + 2] = at[i];
        sites[o + 3] =
          pool === edges
            ? (54 + 150 * hash(j, 5) * hash(j, 5)) *
              (alpha && (i < cols || empty(i - cols)) ? 1.3 : 0.85)
            : -(40 + 60 * hash(j, 5));
      }
      sites[o + 4] = seed;
      sites[o + 5] = slow + (fast - slow) * hash(j, 7);
      sites[o + 6] = hash(j, 8) < 0.2 ? 70 + 130 * hash(j, 10) : 0;
      siteCount += 1;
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
        paint.drawImage(standard, sx, sy, PLATE, PLATE, x0, 0, PLATE, PLATE);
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

  // Draws `art` through `mask` (cells) into the scratch layer within x, y,
  // w, h (figure px).
  // (`over`, at `overAlpha`: drawn over the art first, on its own shape.)
  const masked = (art, maskCanvas, x, y, w, h, over = null, overAlpha = 0) => {
    layer.globalCompositeOperation = "source-over";
    layer.clearRect(x, y, w, h);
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
     * figure px), inside which the flames, the glows and the ring stay. */
    draw(ctx, u, standard, max, clock = 0, bounds = null) {
      reachL = bounds ? bounds[0] : -Infinity;
      reachT = bounds ? bounds[1] : -Infinity;
      reachR = bounds ? bounds[2] : Infinity;
      reachB = bounds ? bounds[3] : Infinity;
      if (!(u > 0) || !standard || !max) return;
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
      const reveal = revealPixels.data;
      const char = charPixels.data;
      const lit = glowPixels.data;
      let left = cols;
      let right = -1;
      let top = rows;
      let bottom = -1;
      let whole = true;
      let charring = false;
      let glowing = false;
      let burning = 0;
      const flame = firePixels.data;
      for (let c = 0; c < cols; c += 1) {
        const f = 255 * maxBlastFire(u, headAt[c]);
        for (let r = 0; r < headRows; r += 1) {
          const o = (r * cols + c) * 4;
          flame[o] = flame[o + 1] = flame[o + 2] = 255;
          flame[o + 3] = f;
        }
      }
      for (let i = 0; i < at.length; i += 1) {
        const o = i * 4;
        const m = 255 * maxBlastReveal(u, reachOf[i]);
        reveal[o] = reveal[o + 1] = reveal[o + 2] = char[o] = char[o + 1] = char[o + 2] = 255;
        reveal[o + 3] = m;
        if (m < 255) whole = false;
        const c = 255 * 0.85 * maxBlastChar(u, at[i]) * (1 - m / 255);
        char[o + 3] = c;
        if (c > 0) charring = true;
        lit[o] = lit[o + 1] = lit[o + 2] = 255;
        const f = maxBlastFire(u, at[i]);
        const q = o + headRows * cols * 4;
        flame[q] = flame[q + 1] = flame[q + 2] = 255;
        flame[q + 3] = 255 * f;
        if (f > burning) burning = f;
        const g = 255 * maxBlastGlow(u, at[i]) * (1 - m / 255);
        lit[o + 3] = g;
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
      ctx.globalAlpha = 1;
      const shade = maxBlastShade(u);
      if (whole) {
        ctx.globalCompositeOperation = "destination-out";
        ctx.drawImage(standard, 0, 0, W, H);
        ctx.globalCompositeOperation = "source-over";
        ctx.drawImage(max, 0, 0, W, H);
        if (shade > 0.004) {
          ctx.globalAlpha = shade;
          ctx.drawImage(smoked, 0, 0, W, H);
          ctx.globalAlpha = 1;
        }
      } else if (right >= 0) {
        const cw = W / cols;
        const ch = H / rows;
        const x = Math.max(0, Math.floor((left - 1) * cw));
        const y = Math.max(0, Math.floor((top - 1) * ch));
        const w = Math.min(W, Math.ceil((right + 2) * cw)) - x;
        const h = Math.min(H, Math.ceil((bottom + 2) * ch)) - y;
        layer.save();
        layer.beginPath();
        layer.rect(x, y, w, h);
        layer.clip();
        // The armour chars under the fire…
        if (charring) {
          charBrush.putImageData(charPixels, 0, 0);
          masked(charred, charCanvas, x, y, w, h);
          ctx.globalCompositeOperation = "source-over";
          ctx.drawImage(scratch, x, y, w, h, x, y, w, h);
        }
        // …lit by it: one continuous light spreading over the armour from
        // the reactor, its edge the hottest (no fire starts on its own).
        if (glowing) {
          glowBrush.putImageData(glowPixels, 0, 0);
          masked(kindled, glowCanvas, x, y, w, h);
          ctx.globalCompositeOperation = "screen";
          ctx.globalAlpha = 0.5;
          ctx.drawImage(scratch, x, y, w, h, x, y, w, h);
          ctx.globalAlpha = 1;
        }
        if (u > MAX_BLAST.reveal[0]) {
          revealBrush.putImageData(revealPixels, 0, 0);
          // …and is blown off: the old armour's pixels go (the scene's light
          // round them stays)…
          masked(standard, revealCanvas, x, y, w, h);
          ctx.globalCompositeOperation = "destination-out";
          ctx.drawImage(scratch, x, y, w, h, x, y, w, h);
          // …and MAX stands in the blast (dark in the flames at first).
          masked(max, revealCanvas, x, y, w, h, smoked, shade);
          ctx.globalCompositeOperation = "source-over";
          ctx.drawImage(scratch, x, y, w, h, x, y, w, h);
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
      // The reactor kindles, and swells white-hot before the blast.
      const swell = maxBlastSwell(u);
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
      const floorLit = smooth(span(u, MAX_BLAST.floor)) * (1 - smooth(span(u, MAX_BLAST.clear)));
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
      // The fire over the body: one sheet of it, rising, wherever it has
      // caught (higher as it swells and roars up with the blast).
      if (burning > 0.01 && burnBrush && fireBrush) {
        fireBrush.putImageData(firePixels, 0, 0);
        burnBrush.globalCompositeOperation = "source-over";
        burnBrush.globalAlpha = 1;
        burnBrush.clearRect(0, 0, curtainW, burnH);
        const rise = (clock * H * 0.2) % curtainH;
        for (let y = -rise; y < burnH; y += curtainH) burnBrush.drawImage(curtain, 0, y);
        burnBrush.globalCompositeOperation = "screen";
        burnBrush.globalAlpha = 0.5;
        burnBrush.save();
        burnBrush.translate(curtainW, 0);
        burnBrush.scale(-1, 1);
        const rise2 = (clock * H * 0.29 + curtainH * 0.37) % curtainH;
        for (let y = -rise2; y < burnH; y += curtainH) burnBrush.drawImage(curtain, 0, y);
        burnBrush.restore();
        burnBrush.globalAlpha = 1;
        burnBrush.globalCompositeOperation = "destination-in";
        // (The plume fades out before the curtain's top: never cut flat.)
        const plumeTall = (H + HEAD) / 2;
        burnBrush.drawImage(
          plume,
          0,
          0,
          plumeW,
          plumeH,
          0,
          (H + HEAD) / 2 - plumeTall,
          W / 2,
          plumeTall,
        );
        const fireTop = (headRows * H) / rows;
        burnBrush.drawImage(
          fireCanvas,
          0,
          0,
          cols,
          rows + headRows,
          0,
          (HEAD - fireTop) / 2,
          W / 2,
          (H + fireTop) / 2,
        );
        burnBrush.globalCompositeOperation = "source-over";
        ctx.save();
        if (bounds) {
          ctx.beginPath();
          ctx.rect(reachL, reachT, reachR - reachL, reachB - reachT);
          ctx.clip();
        }
        ctx.globalCompositeOperation = "screen";
        ctx.globalAlpha = Math.min(1, 0.6 + 0.25 * swell + 0.2 * roar);
        ctx.drawImage(burn, 0, 0, curtainW, burnH, 0, -HEAD, curtainW * 2, burnH * 2);
        ctx.restore();
      }
      // The flames: each site a hot root and two tongues that grow, flicker,
      // tear off and lift away (each time another shape); an ember now and
      // then. Higher and hotter as it swells; roaring up with the blast.
      for (let j = 0; j < siteCount; j += 1) {
        const o = j * STRIDE;
        const fire = maxBlastFire(u, sites[o + 2]);
        if (fire <= 0.01) continue;
        const x = sites[o];
        const y = sites[o + 1];
        const edge = sites[o + 3] > 0;
        // (A tongue reaches at most about 1.6 × tall above its site.)
        const tall = Math.min(
          Math.abs(sites[o + 3]) * (0.5 + 0.5 * fire) * (1 + 0.45 * swell + 0.6 * roar),
          (sites[o + 1] - reachT) / 1.7,
        );
        const strength = edge ? 1 : 0.62;
        const seed = sites[o + 4];
        const rate = sites[o + 5];
        // Mostly the forest body; shaded at some sites, hot at a rare few
        // (and as it swells).
        const tone = swell > 0.5 || seed < 0.08 ? 2 : seed < 0.42 ? 0 : 1;
        // (No hot root of its own: the armour's glow under it is the fire's
        // body, so no site reads as a spot.)
        ctx.globalCompositeOperation = "screen";
        const bend =
          0.12 * (Math.sin(clock * 1.5 + seed * 37) + 0.6 * Math.sin(clock * 2.9 + seed * 23));
        const flicker = 0.84 + 0.16 * Math.sin(clock * 16 * rate + seed * 53);
        for (let k = 0; k < 2; k += 1) {
          const turn = clock * rate + seed + k * 0.5;
          const life = Math.floor(turn);
          const phase = turn - life;
          const grow = smooth(phase / 0.35);
          const tear = smooth((phase - 0.55) / 0.45);
          const h = tall * (0.38 + 0.75 * grow) * flicker * (k ? 0.74 : 1) * (1 - 0.35 * tear);
          if (h < 2) continue;
          const w = h * 0.58 * (1 - 0.4 * tear);
          const lift = tall * 0.55 * tear;
          const fork = (k ? 1 : -1) * tall * 0.06 * (0.5 + phase);
          const skew = bend + (k ? 0.05 : -0.05) * (0.4 + phase);
          const shape = (((life * 5 + k * 3 + Math.floor(seed * 97)) % SHAPES) + SHAPES) % SHAPES;
          ctx.globalAlpha = fire * strength * smooth(phase / 0.12) * (1 - tear * tear);
          ctx.save();
          ctx.translate(x + fork, y - lift);
          ctx.transform(1, 0, -skew, 1, 0, 0);
          ctx.drawImage(
            sheet,
            (tone * SHAPES + shape) * LICK_W,
            0,
            LICK_W,
            LICK_H,
            -w / 2,
            -h * 0.94,
            w,
            h,
          );
          ctx.restore();
        }
        const rise = sites[o + 6];
        if (rise > 0) {
          const turn = clock * rate * 0.4 + seed * 7.3;
          const phase = turn - Math.floor(turn);
          const spark = 2 + 2.4 * ((seed * 13.7) % 1);
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha =
            0.8 * smooth((fire - 0.6) / 0.4) * Math.pow(1 - phase, 1.4) * smooth(phase / 0.08);
          ctx.drawImage(
            sheet,
            EMBER_X,
            0,
            EMBER,
            EMBER,
            x + Math.sin(phase * 5 + seed * TAU) * tall * 0.18 - spark / 2,
            y - tall * 0.5 - rise * phase - spark / 2,
            spark,
            spark,
          );
        }
      }
      // The blast: its flash and shock ring from the reactor, the old
      // armour's plates and the sparks thrown out.
      if (u >= MAX_BLAST.burst && u < MAX_BLAST.debris[1]) {
        const t = (u - MAX_BLAST.burst) / (MAX_BLAST.debris[1] - MAX_BLAST.burst);
        const flash = maxBlastFlash(u);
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
    /** Registers the two suits ahead of the play (idle time): its first
     * frame then reads nothing back. */
    prepare(standard, max) {
      if (!standard || !max || (standard === from && max === to)) return;
      register(standard, max);
      if (!layer) return;
      layer.globalCompositeOperation = "source-over";
      layer.drawImage(standard, 0, 0, W, H);
      layer.drawImage(max, 0, 0, W, H);
      layer.drawImage(charred, 0, 0, W, H);
      layer.drawImage(smoked, 0, 0, W, H);
      layer.drawImage(kindled, 0, 0, W, H);
      layer.drawImage(revealCanvas, 0, 0, W, H);
      layer.drawImage(charCanvas, 0, 0, W, H);
      layer.drawImage(glowCanvas, 0, 0, W, H);
      layer.drawImage(curtain, 0, 0);
      layer.drawImage(plume, 0, 0);
      layer.drawImage(fireCanvas, 0, 0);
      layer.drawImage(sheet, 0, 0);
      layer.clearRect(0, 0, W, H);
    },
    dispose() {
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
        curtain,
        burn,
        plume,
        outline,
        fireCanvas,
      ])
        c.width = c.height = 0;
      from = to = null;
      siteCount = plateCount = sparkCount = 0;
    },
  };
}
