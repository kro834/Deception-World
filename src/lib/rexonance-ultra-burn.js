/* REXONANCE ULTRA's completion (owner, 2026-12-09):
   「レクソナンスウルトラのナノマシン装着を、この様なものではなく、普通のレクソナンス
   サーガを基準にナノマシンを途中から増量し、燃える様なエフェクトと共に完了します。」

   ULTRA is suited up exactly as the standard Rexonance Saga is (its nanites
   grow in number from partway: the scroll's surge layer and the selected
   entry's direct renderer). This is its completion: the finished standard
   suit burns into ULTRA. The fire kindles at the reactor in Rexonance's own
   sooty forest green and runs out over the whole suit (faster upward, as fire
   climbs; the body never moves), turning as it goes to the complete
   combustion every Rexonance fire ends in: the cyan-blue mantle with its
   pink-violet fringe (rexonance-fire/fire-tuning.js RAMP_SOOTY → RAMP_CLEAN),
   which is ULTRA's own violet and cyan. A thin ignition line runs out with
   the front; the armour it reaches catches and burns: flames rooted on it
   (most on its silhouette), each a white-hot root hugging the armour and
   licks that grow off it, thin out into the violet fringe and lift away,
   embers drifting up off them, a heat glow round the figure, never a tint
   over it. ULTRA's art shows through under the flames, and once they die
   nothing of the fire is left: the caller draws ULTRA's exact art at the end.

   One 2D renderer serves the scroll scene (rexonance-resonance.js, over its
   finished standard suit in ASSEMBLY_BEATS.form) and the selected entry
   (rexonance-direct-assembly.js). Every pose is a closed form of the burn's
   progress u (0 → 1), so a scroll scrubs it both ways; the flames' own
   motion runs on the wall clock (at rest too). Its canvases, sprites and buffers are made once
   on registration; a frame allocates nothing. */
import { RAMP_CLEAN, RAMP_SOOTY } from "./rexonance-fire/fire-tuning.js";

/** The burn's beats, in its own progress u (0 → 1). */
export const ULTRA_BURN = Object.freeze({
  /** The front leaves the reactor, and has reached the farthest armour
   * (from the core outward, faster upward: fire climbs). It runs fast, so
   * that the whole suit stands in fire together (the blaze) before the
   * fire dies back from the core outward. */
  front: Object.freeze([0.04, 0.4]),
  /** ULTRA begins to show this long after the front reaches a cell (the
   * old armour catches first), and is whole there `reveal` later. */
  lag: 0.03,
  reveal: 0.2,
  /** The fire on a cell catches this long before the front, burns on full
   * for `hold` after it and is out `rimFade` after it. */
  rimLead: 0.14,
  hold: 0.42,
  rimFade: 0.46,
  /** Sooty forest green to complete combustion (the cells the front
   * reaches late catch clean). */
  clean: Object.freeze([0.03, 0.36]),
  /** The blaze: the flames swell as the whole suit catches (rise, peak,
   * settle), up to `swell` taller at the peak. */
  blaze: Object.freeze([0.16, 0.43, 0.7]),
  swell: 0.28,
  /** The embers outlive the flames: every site sheds them until the whole
   * fire is out, and they die away over this much before the quiet (the
   * last of them rise as the fire dies, flung higher: `release`, and
   * settle). */
  embers: 0.07,
  release: 0.7,
  /** Once ULTRA is whole, the cut eases from the old armour ULTRA does not
   * cover to all of it, under the dying fire: from the end of this the
   * frame is composed exactly as at the hand-over to ULTRA's art. */
  settle: Object.freeze([0.66, 0.84]),
  /** The flame sites on the armour (fine, coarse): each burns as a hot
   * root, two licks and an ember, on the wall clock. */
  sites: Object.freeze({ fine: 300, coarse: 170 }),
  /** A lick's rate (cycles a second, slowest to fastest). */
  rate: Object.freeze([1.4, 2.5]),
  /** No fire after this (the last embers settle until just before it, so
   * the suit is never still for long before ULTRA's art). */
  quiet: 0.97,
});

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v) => {
  const u = clamp01(v);
  return u * u * (3 - 2 * u);
};
const hash = (i, salt) => {
  const n = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return n - Math.floor(n);
};
const ramp = (stops, t) => {
  if (t <= stops[0][0]) return stops[0];
  for (let k = 1; k < stops.length; k += 1) {
    const [b, ...hi] = stops[k];
    if (t <= b) {
      const [a, ...lo] = stops[k - 1];
      const f = (t - a) / (b - a);
      return [t, lo[0] + (hi[0] - lo[0]) * f, lo[1] + (hi[1] - lo[1]) * f, lo[2] + (hi[2] - lo[2]) * f];
    }
  }
  return stops[stops.length - 1];
};
/** The fire's colour at temperature t (0 the fringe, 1 the inner cone) and
 * combustion c (0 sooty forest green, 1 clean): `rgb(r g b / a)`. */
export function ultraFlameColour(t, c, alpha = 1) {
  const a = ramp(RAMP_SOOTY, t);
  const b = ramp(RAMP_CLEAN, t);
  const mix = (i) => Math.round(255 * (a[i] + (b[i] - a[i]) * c));
  return `rgb(${mix(1)} ${mix(2)} ${mix(3)} / ${alpha})`;
}

/** The combustion at burn progress u: 0 sooty green → 1 clean. */
export const ultraCombustion = (u) =>
  smooth((u - ULTRA_BURN.clean[0]) / (ULTRA_BURN.clean[1] - ULTRA_BURN.clean[0]));

/** The fire's reach of a figure point from the reactor (figure px): the
 * vertical counts less upward (fire climbs) than downward. */
export function ultraBurnReach(x, y, core) {
  const dx = (x - core[0]) * 1.05;
  const dy = (y - core[1]) * (y < core[1] ? 0.72 : 1);
  return Math.hypot(dx, dy);
}

/** When the front passes a figure point at reach r of the farthest `reach`
 * (u), with a ragged edge. */
export function ultraBurnAt(x, y, core, reach) {
  const r = Math.min(1, ultraBurnReach(x, y, core) / Math.max(1, reach));
  const ragged = 0.022 * Math.sin(x * 0.083 + y * 0.051) + 0.016 * Math.cos(x * 0.031 - y * 0.097);
  const [from, to] = ULTRA_BURN.front;
  return Math.min(to, Math.max(from, from + (to - from) * Math.pow(r, 0.85) + ragged * r));
}

/** ULTRA's share of a cell the front passes at `at`, at u. */
export const ultraBurnReveal = (u, at) => smooth((u - at - ULTRA_BURN.lag) / ULTRA_BURN.reveal);
/** The fire's strength on a cell the front passes at `at`: it catches just
 * ahead of the front, burns on full while ULTRA shows through, and dies. */
export const ultraBurnRim = (u, at) =>
  smooth((u - at + ULTRA_BURN.rimLead) / ULTRA_BURN.rimLead) *
  (1 - smooth((u - at - ULTRA_BURN.hold) / (ULTRA_BURN.rimFade - ULTRA_BURN.hold)));
/** The front's ignition line on a cell: a thin band that runs out with it
 * (narrow and soft: a line of light, never a ring of the armour lit up). */
export const ultraBurnBand = (u, at) => smooth((u - at + 0.035) / 0.035) * (1 - smooth((u - at) / 0.04));
/** The whole burn's heat (its glow round the figure). */
export const ultraBurnHeat = (u) => smooth(u / 0.3) * (1 - smooth((u - 0.5) / (ULTRA_BURN.quiet - 0.5)));
/** The blaze's swell at u: 0 → 1 (the whole suit ablaze) → 0. */
export const ultraBurnBlaze = (u) => {
  // (Read by index: called once a frame, it makes nothing.)
  const b = ULTRA_BURN.blaze;
  return smooth((u - b[0]) / (b[1] - b[0])) * (1 - smooth((u - b[1]) / (b[2] - b[1])));
};
/** An ember's life on a cell the front passes at `at`: it is born with the
 * flames there and outlives them by ULTRA_BURN.embers. */
export const ultraBurnEmbers = (u, at) =>
  smooth((u - at + ULTRA_BURN.rimLead) / ULTRA_BURN.rimLead) *
  (1 - smooth((u - ULTRA_BURN.quiet + 0.02 + ULTRA_BURN.embers) / ULTRA_BURN.embers));

// The sheet: the tongues (SHAPES shapes, one row of them per step of
// combustion), the hot roots, the heat glows (sooty, clean) and the embers
// (cyan, violet).
const TONES = 4;
const SHAPES = 6;
const LICK_W = 40;
const LICK_H = 128;
const ROOT = 32;
const ROOT_X = TONES * SHAPES * LICK_W;
const GLOW = 64;
const GLOW_X = ROOT_X + TONES * ROOT;
// The heat glow in steps of combustion (sooty to clean): it turns from green
// to cyan by small steps, never all at once.
const GLOWS = 6;
const EMBER = 16;
const EMBER_X = GLOW_X + GLOWS * GLOW;
const EMBERS = 3;
const SHEET_W = EMBER_X + EMBERS * EMBER;
/** The tongues' sprite layout (paintFlameTongues). */
export const FLAME_TONGUES = Object.freeze({ shapes: SHAPES, width: LICK_W, height: LICK_H });
const STRIDE = 9;
const RIM_STEPS = 16;
const TAU = Math.PI * 2;

// The tongues, painted once pixel by pixel: each a flame rooted at the
// sprite's foot, round and white-hot there, drawn out upward into a fine
// wavering tip that cools through cyan-blue into the violet fringe; some
// fork. Each shape wavers its own way (so no two neighbours match).
/** The tongues' sprites (FLAME_TONGUES: SHAPES shapes, `tones` rows of
 * them side by side, LICK_W × LICK_H each) painted into `image`, coloured
 * by `colour(tone, t)` (t: 0 the fringe, 1 the inner cone; an rgb triple,
 * 0 – 1). Made once (rexonance-max-blast.js paints MAX's with it).
 * `layered` (ULTRA's): the heat in layers — a white-hot inner cone held
 * further up, the body round it, and the cool fringe as a soft halo round
 * the tongue and its tip; left unset, the tongues are painted as before. */
export function paintFlameTongues(image, tones, colour, layered = false) {
  const TONES = tones;
  const data = image.data;
  const stride = image.width * 4;
  const reach = (v) => smooth(v / 0.16);
  // The fire's colours by temperature, one table per tone.
  const STEPS = 64;
  const colours = new Uint8Array(TONES * STEPS * 3);
  for (let tone = 0; tone < TONES; tone += 1)
    for (let k = 0; k < STEPS; k += 1) {
      const rgb = colour(tone, k / (STEPS - 1));
      for (let ch = 0; ch < 3; ch += 1) colours[(tone * STEPS + k) * 3 + ch] = Math.round(255 * rgb[ch]);
    }
  for (let shape = 0; shape < SHAPES; shape += 1) {
    const amp = LICK_W * (0.06 + 0.12 * hash(shape, 21));
    const freq = 0.8 + 1.3 * hash(shape, 22);
    const phase = TAU * hash(shape, 23);
    const half = LICK_W * (0.3 + 0.08 * hash(shape, 24));
    const fork = shape % 3 === 2 ? LICK_W * (0.12 + 0.06 * hash(shape, 25)) : 0;
    for (let py = 0; py < LICK_H; py += 1) {
      // v: 0 at the root, 1 at the tip.
      const v = 1 - (py + 0.5) / LICK_H;
      const wave = amp * Math.sin(TAU * freq * v + phase) * Math.pow(v, 1.3);
      const centre = LICK_W / 2 + wave - amp * 0.5 * Math.sin(phase) * v;
      let width = half * Math.sqrt(reach(v)) * Math.pow(1 - v, 0.85) * (1 + 0.16 * Math.sin(v * 19 + shape * 7));
      const split = fork * smooth((v - 0.3) / 0.4);
      if (split > 0) width *= 1 - 0.3 * smooth((v - 0.3) / 0.4);
      const cool = 1.05 - 0.95 * Math.pow(v, 0.8);
      const foot = smooth(v / 0.04);
      for (let px = 0; px < LICK_W; px += 1) {
        const x = px + 0.5;
        const d = split > 0 ? Math.min(Math.abs(x - centre - split), Math.abs(x - centre + split)) : Math.abs(x - centre);
        const body = width > 0.01 ? clamp01(1 - d / width) : 0;
        let t = clamp01(Math.pow(body, 0.75) * cool);
        let alpha = body > 0 ? Math.round(255 * Math.pow(body, 0.9) * (0.34 + 0.66 * t) * foot) : 0;
        if (layered) {
          // Core → body → tip: hotter for longer up the middle, and the
          // fringe a soft violet halo just outside the body.
          const hot = clamp01(Math.pow(body, 0.55) * (1.12 - 1.02 * Math.pow(v, 0.75)));
          const halo = width > 0.01 ? clamp01(1 - d / (width * 1.75)) : 0;
          const lit = body > 0 ? Math.pow(body, 0.8) * (0.42 + 0.58 * hot) * foot : 0;
          const fringe = halo * halo * 0.3 * (0.55 + 0.45 * v) * foot;
          t = lit >= fringe ? hot : 0.03;
          alpha = Math.round(255 * Math.max(lit, fringe));
        }
        const k = Math.round(t * (STEPS - 1));
        for (let tone = 0; tone < TONES; tone += 1) {
          const o = py * stride + ((tone * SHAPES + shape) * LICK_W + px) * 4;
          const c = (tone * STEPS + k) * 3;
          data[o] = colours[c];
          data[o + 1] = colours[c + 1];
          data[o + 2] = colours[c + 2];
          data[o + 3] = alpha;
        }
      }
    }
  }
}
function radial(paint, x, y, r, stops) {
  const g = paint.createRadialGradient(x, y, 0, x, y, r);
  for (const [at, colour] of stops) g.addColorStop(at, colour);
  paint.fillStyle = g;
  paint.fillRect(x - r, y - r, r * 2, r * 2);
}
function paintSheet(paint) {
  const tongues = paint.createImageData(ROOT_X, LICK_H);
  if (tongues?.data) {
    // (One table per step of combustion, sooty to clean.)
    paintFlameTongues(
      tongues,
      TONES,
      (tone, heat) => {
        // (The coolest tenth is the fringe's own violet.)
        const t = clamp01((heat - 0.1) / 0.9);
        const a = ramp(RAMP_SOOTY, t);
        const b = ramp(RAMP_CLEAN, t);
        const c = tone / (TONES - 1);
        return [0, 1, 2].map((ch) => a[ch + 1] + (b[ch + 1] - a[ch + 1]) * c);
      },
      true,
    );
    paint.putImageData(tongues, 0, 0);
  }
  paint.globalCompositeOperation = "lighter";
  for (let tone = 0; tone < TONES; tone += 1) {
    const c = tone / (TONES - 1);
    radial(paint, ROOT_X + tone * ROOT + ROOT / 2, ROOT / 2, ROOT / 2, [
      [0, ultraFlameColour(1, c, 1)],
      [0.22, ultraFlameColour(0.88, c, 0.62)],
      [0.55, ultraFlameColour(0.5, c, 0.2)],
      [1, ultraFlameColour(0.2, c, 0)],
    ]);
  }
  for (let k = 0; k < GLOWS; k += 1)
    radial(paint, GLOW_X + k * GLOW + GLOW / 2, GLOW / 2, GLOW / 2, [
      [0, ultraFlameColour(0.75, k / (GLOWS - 1), 0.55)],
      [0.45, ultraFlameColour(0.45, k / (GLOWS - 1), 0.2)],
      [1, ultraFlameColour(0.1, k / (GLOWS - 1), 0)],
    ]);
  // The embers as they cool: white-hot, cyan, violet.
  const embers = ["236 252 255", "158 240 255", "201 162 255"];
  for (let k = 0; k < EMBERS; k += 1)
    radial(paint, EMBER_X + k * EMBER + EMBER / 2, EMBER / 2, EMBER / 2, [
      [0, "rgb(255 255 255 / 1)"],
      [0.3, `rgb(${embers[k]} / 0.95)`],
      [0.62, `rgb(${embers[k]} / 0.3)`],
      [1, `rgb(${embers[k]} / 0)`],
    ]);
}

/** `size` the figure's (all art is drawn at 0, 0, width, height in the
 * caller's figure space); `core` the reactor; `coarse`: fewer sites. */
export function createRexonanceUltraBurn(doc, size, core, coarse = false) {
  const { width: W, height: H } = size;
  const cols = coarse ? 72 : 108;
  const rows = Math.ceil((cols * H) / W);
  const make = (width, height) => Object.assign(doc.createElement("canvas"), { width, height });
  const maskCanvas = make(cols, rows);
  const rimCanvas = make(cols, rows);
  const scratch = make(W, H);
  // The old armour that ULTRA does not cover (made once per pair of suits):
  // all that is cut away as the front passes, so that where both suits are
  // armour the one fades into the other and the figure never thins.
  const leftover = make(W, H);
  const sheet = make(SHEET_W, LICK_H);
  const maskBrush = maskCanvas.getContext("2d", { willReadFrequently: true });
  const rimBrush = rimCanvas.getContext("2d");
  const layer = scratch.getContext("2d");
  const rest = leftover.getContext("2d");
  const maskPixels = maskBrush?.createImageData(cols, rows) ?? null;
  const rimPixels = rimBrush?.createImageData(cols, rows) ?? null;
  maskPixels?.data.fill(255);
  const at = new Float32Array(cols * rows);
  // Each cell's armour (either suit's alpha): the ignition line on it only.
  const solid = new Uint8Array(cols * rows);
  // The mask and ignition line depend on progress, not on the fire's clock.
  // Keep their pixels and the mask's bounds while the reader holds the scroll.
  const front = { progress: -1, whole: false, lit: false, x: 0, y: 0, width: 0, height: 0 };
  let lastArrival = 0;
  // Per site: x, y (figure px), when the front reaches it, its flames'
  // height, its seed, its rate, its ember's rise and its ember's drift.
  const sites = new Float32Array((coarse ? ULTRA_BURN.sites.coarse : ULTRA_BURN.sites.fine) * STRIDE);
  let siteCount = 0;
  // The ignition line's colours, sooty to clean, as bytes (made once).
  const rimTone = new Uint8Array(RIM_STEPS * 3);
  for (let k = 0; k < RIM_STEPS; k += 1) {
    const c = k / (RIM_STEPS - 1);
    const a = ramp(RAMP_SOOTY, 0.85);
    const b = ramp(RAMP_CLEAN, 0.8);
    for (let ch = 0; ch < 3; ch += 1)
      rimTone[k * 3 + ch] = Math.round(255 * (a[ch + 1] + (b[ch + 1] - a[ch + 1]) * c));
  }
  const paint = sheet.getContext("2d");
  if (paint) paintSheet(paint);
  let from = null;
  let to = null;

  function register(standard, ultra) {
    from = standard;
    to = ultra;
    front.progress = -1;
    siteCount = 0;
    if (rest) {
      rest.globalCompositeOperation = "source-over";
      rest.clearRect(0, 0, W, H);
      rest.drawImage(standard, 0, 0, W, H);
      rest.globalCompositeOperation = "destination-out";
      rest.drawImage(ultra, 0, 0, W, H);
      rest.globalCompositeOperation = "source-over";
    }
    if (!maskBrush) return;
    // Both suits' armour together, read once at the cells' grain (drawn
    // straight into the small readable canvas: no full-size read back).
    maskBrush.globalCompositeOperation = "source-over";
    maskBrush.clearRect(0, 0, cols, rows);
    maskBrush.drawImage(standard, 0, 0, cols, rows);
    maskBrush.drawImage(ultra, 0, 0, cols, rows);
    let alpha = null;
    try {
      alpha = maskBrush.getImageData(0, 0, cols, rows).data;
    } catch {
      /* Readback is optional: the front then runs over the whole frame. */
    }
    const cx = (i) => (((i % cols) + 0.5) * W) / cols;
    const cy = (i) => ((Math.floor(i / cols) + 0.5) * H) / rows;
    let reach = 1;
    for (let i = 0; i < at.length; i += 1)
      if (!alpha || alpha[i * 4 + 3] > 40) reach = Math.max(reach, ultraBurnReach(cx(i), cy(i), core));
    lastArrival = 0;
    for (let i = 0; i < at.length; i += 1) {
      at[i] = ultraBurnAt(cx(i), cy(i), core, reach) + (hash(i, 9) - 0.5) * 0.02;
      lastArrival = Math.max(lastArrival, at[i]);
      solid[i] = alpha ? alpha[i * 4 + 3] : 255;
    }
    // The sites: most on the armour's silhouette (open above or beside:
    // the flames lick off it into the dark), the rest anywhere on it.
    const edges = [];
    const inside = [];
    const empty = (k) => !alpha || alpha[k * 4 + 3] < 60;
    for (let i = 0; i < at.length; i += 1) {
      if (alpha && alpha[i * 4 + 3] <= 150) continue;
      const c = i % cols;
      const open =
        alpha && (i < cols || empty(i - cols) || (c > 0 && empty(i - 1)) || (c < cols - 1 && empty(i + 1)));
      (open ? edges : inside).push(i);
    }
    const capacity = sites.length / STRIDE;
    const [slow, fast] = ULTRA_BURN.rate;
    for (let j = 0; j < capacity; j += 1) {
      const pool = (j % 20 < 15 && edges.length) || !inside.length ? edges : inside;
      if (!pool.length) break;
      const i = pool[Math.floor(hash(j, 1) * pool.length)];
      const o = siteCount * STRIDE;
      sites[o] = cx(i) + (hash(j, 3) - 0.5) * (W / cols);
      sites[o + 1] = cy(i) + (hash(j, 4) - 0.5) * (H / rows);
      sites[o + 2] = at[i];
      // Its flames' height (figure px): taller off the silhouette, smaller
      // on the head, and gathered into plumes (tall together over the
      // shoulders and the crest, lower between), not an even veil.
      // (Inside the silhouette, shorter: negative, so they burn fainter.)
      const plume =
        0.72 + 0.56 * smooth(0.5 + 0.5 * Math.sin(cx(i) * 0.034 + 1.1) * Math.cos(cy(i) * 0.013 - 0.6));
      sites[o + 3] =
        pool === edges
          ? (50 + 140 * hash(j, 5) * hash(j, 5)) *
            plume *
            (cy(i) < H * 0.2 ? 0.8 : 1) *
            (alpha && (i < cols || empty(i - cols)) ? 1.3 : 0.85)
          : -(30 + 44 * hash(j, 5));
      sites[o + 4] = hash(j, 6);
      sites[o + 5] = slow + (fast - slow) * hash(j, 7);
      // Every site sheds embers: how high one rises, and its drift (the
      // draught leans them, a little, either way).
      sites[o + 6] = 110 + 190 * hash(j, 10);
      sites[o + 7] = (hash(j, 11) - 0.5) * 0.5;
      sites[o + 8] = 1;
      siteCount += 1;
    }
    evenOut();
  }

  // Where the flame sites crowd (the tail, the cape's edges: thin armour is
  // all silhouette), each burns fainter, so the fire is as dense there as
  // anywhere and never burns the art out to white. (At registration.)
  function evenOut() {
    const cell = 36;
    for (let j = 0; j < siteCount; j += 1) {
      const o = j * STRIDE;
      let crowd = 0;
      for (let k = 0; k < siteCount; k += 1) {
        const p = k * STRIDE;
        if (Math.abs(sites[p] - sites[o]) < cell && Math.abs(sites[p + 1] - sites[o + 1]) < cell * 1.4) crowd += 1;
      }
      sites[o + 8] = Math.max(0.5, Math.min(1, 2.6 / Math.sqrt(crowd)));
    }
  }

  function updateFront(u, combustion) {
    if (u === front.progress) return;
    front.progress = u;
    front.lit = false;
    front.width = 0;
    const whole = ultraBurnReveal(u, lastArrival) >= 1;
    if (whole && !front.whole) maskPixels.data.fill(255);
    front.whole = whole;
    // After the last cell's ignition line goes out, every earlier one is out too.
    const light = u < lastArrival || ultraBurnBand(u, lastArrival) > 0;
    if (whole && !light) return;

    const mask = maskPixels.data;
    const rim = rimPixels.data;
    let left = cols;
    let right = -1;
    let top = rows;
    let bottom = -1;
    for (let i = 0; i < at.length; i += 1) {
      const o = i * 4;
      if (!whole) {
        const m = 255 * ultraBurnReveal(u, at[i]);
        mask[o + 3] = m;
        if (m > 0) {
          const c = i % cols;
          const row = (i - c) / cols;
          if (c < left) left = c;
          if (c > right) right = c;
          if (row < top) top = row;
          if (row > bottom) bottom = row;
        }
      }
      if (light) {
        const r = ultraBurnBand(u, at[i]) * solid[i];
        if (r > 1) {
          // The line's colour: sooty as the cell catches, cleaner as the
          // whole burn does.
          const c = Math.max(ultraCombustion(at[i]), 0.9 * combustion);
          const k = Math.round(c * (RIM_STEPS - 1)) * 3;
          rim[o] = rimTone[k];
          rim[o + 1] = rimTone[k + 1];
          rim[o + 2] = rimTone[k + 2];
          rim[o + 3] = (40 / 255) * r;
          front.lit = true;
        } else rim[o + 3] = 0;
      }
    }
    if (right >= 0) {
      maskBrush.putImageData(maskPixels, 0, 0);
      const cw = W / cols;
      const ch = H / rows;
      front.x = Math.max(0, Math.floor((left - 1) * cw));
      front.y = Math.max(0, Math.floor((top - 1) * ch));
      front.width = Math.min(W, Math.ceil((right + 2) * cw)) - front.x;
      front.height = Math.min(H, Math.ceil((bottom + 2) * ch)) - front.y;
    }
    if (front.lit) rimBrush.putImageData(rimPixels, 0, 0);
  }

  return {
    /** Draws the burn at u (0 → 1) over `standard`, which the caller has
     * already drawn at 0, 0, W, H of `ctx` (figure space): ULTRA replaces it
     * behind the front. `clock`: seconds (the flames' own motion). */
    draw(ctx, u, standard, ultra, clock = 0) {
      if (!(u > 0) || !standard || !ultra) return;
      if (!layer || !maskPixels || !rimPixels || !maskBrush || !rimBrush) {
        // No canvases of its own: ULTRA's art, faded in.
        ctx.globalAlpha = smooth(u / 0.7);
        ctx.drawImage(ultra, 0, 0, W, H);
        ctx.globalAlpha = 1;
        return;
      }
      if (standard !== from || ultra !== to) register(standard, ultra);
      const combustion = ultraCombustion(u);
      updateFront(u, combustion);
      ctx.globalAlpha = 1;
      if (front.whole) {
        // Burnt through: the old armour ULTRA does not cover out (then,
        // under the dying fire, all of it), ULTRA in, as they are.
        const all = rest ? smooth((u - ULTRA_BURN.settle[0]) / (ULTRA_BURN.settle[1] - ULTRA_BURN.settle[0])) : 1;
        ctx.globalCompositeOperation = "destination-out";
        if (all < 1) {
          ctx.globalAlpha = 1 - all;
          ctx.drawImage(leftover, 0, 0, W, H);
        }
        if (all > 0) {
          ctx.globalAlpha = all;
          ctx.drawImage(standard, 0, 0, W, H);
        }
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
        ctx.drawImage(ultra, 0, 0, W, H);
      } else if (front.width > 0) {
        const x = front.x;
        const y = front.y;
        const w = front.width;
        const h = front.height;
        // As in MAX, the scaled transfer can sample a previous, wider
        // mask on a reverse scrub. Clear its border before clipping.
        layer.clearRect(x - 2, y - 2, w + 4, h + 4);
        // The old armour goes where the front has passed and ULTRA does
        // not cover it (its own pixels only: the scene's light round it
        // stays)…
        layer.save();
        layer.beginPath();
        layer.rect(x, y, w, h);
        layer.clip();
        layer.globalCompositeOperation = "source-over";
        layer.drawImage(rest ? leftover : standard, 0, 0, W, H);
        layer.globalCompositeOperation = "destination-in";
        layer.drawImage(maskCanvas, 0, 0, W, H);
        ctx.globalCompositeOperation = "destination-out";
        ctx.drawImage(scratch, x, y, w, h, x, y, w, h);
        // …and ULTRA takes its place (over the old armour where both are
        // armour: the one fades into the other, opaque throughout).
        layer.globalCompositeOperation = "source-over";
        layer.clearRect(x, y, w, h);
        layer.drawImage(ultra, 0, 0, W, H);
        layer.globalCompositeOperation = "destination-in";
        layer.drawImage(maskCanvas, 0, 0, W, H);
        layer.restore();
        ctx.globalCompositeOperation = "source-over";
        ctx.drawImage(scratch, x, y, w, h, x, y, w, h);
      }
      if (!(u < ULTRA_BURN.quiet)) {
        ctx.globalCompositeOperation = "source-over";
        return;
      }
      // The heat round the burning figure: a glow behind it, never a tint
      // over it.
      const heat = ultraBurnHeat(u);
      if (heat > 0.004) {
        const kind = Math.round(combustion * (GLOWS - 1));
        ctx.globalCompositeOperation = "destination-over";
        ctx.globalAlpha = 0.85 * heat;
        ctx.drawImage(sheet, GLOW_X + kind * GLOW, 0, GLOW, GLOW, -W * 0.3, -H * 0.08, W * 1.6, H * 1.16);
      }
      ctx.globalCompositeOperation = "screen";
      // The reactor kindles first, in Rexonance's green.
      const kindle = smooth(u / 0.09) * (1 - smooth((u - 0.08) / 0.18));
      if (kindle > 0.004) {
        const r = 40 + 40 * smooth(u / 0.16);
        ctx.globalAlpha = 0.75 * kindle;
        ctx.drawImage(sheet, GLOW_X, 0, GLOW, GLOW, core[0] - r, core[1] - r, r * 2, r * 2);
      }
      ctx.globalCompositeOperation = "lighter";
      if (front.lit) {
        // The ignition line, running out over the armour with the front.
        ctx.globalAlpha = 1;
        ctx.drawImage(rimCanvas, 0, 0, W, H);
      }
      // The flames: each site burns as a hot root on the armour and two
      // tongues that grow off it, flicker, rise and tear away, over and
      // over on the wall clock (each time another shape); they swell as the
      // whole suit catches (the blaze) and gutter as they die. Each site
      // sheds an ember now and then.
      const swell = 1 + ULTRA_BURN.swell * ultraBurnBlaze(u);
      ctx.globalCompositeOperation = "screen";
      for (let j = 0; j < siteCount; j += 1) {
        const o = j * STRIDE;
        const at = sites[o + 2];
        const fire = ultraBurnRim(u, at);
        const glow = ultraBurnEmbers(u, at);
        if (glow <= 0.01) continue;
        const x = sites[o];
        const y = sites[o + 1];
        const edge = sites[o + 3] > 0;
        const tall = Math.abs(sites[o + 3]) * (0.55 + 0.45 * fire) * swell;
        // (Flames inside the silhouette lick over the armour faintly: the
        // suit shows through its fire, never a milky veil.)
        const strength = (edge ? 1 : 0.32) * sites[o + 8];
        const seed = sites[o + 4];
        const rate = sites[o + 5];
        if (fire > 0.01) {
          // Its colour: the burn's, a step cooler at some sites.
          const c = Math.max(0.85 * combustion, ultraCombustion(at + 0.03));
          // (Each site turns to the next tone at its own moment: the fire
          // clears by a scatter of small changes, never all at once.)
          const tone = Math.max(
            0,
            Math.min(TONES - 1, Math.floor(c * (TONES - 1) + ((seed * 3.7) % 1)) - ((seed * 7.1) % 1 < 0.3 ? 1 : 0)),
          );
          const root = tall * 0.55 * (0.85 + 0.15 * Math.sin(clock * 13 * rate + seed * 40));
          ctx.globalAlpha = 0.55 * fire * strength;
          ctx.drawImage(sheet, ROOT_X + tone * ROOT, 0, ROOT, ROOT, x - root / 2, y - root * 0.6, root, root);
          // Its lean: slow turbulence, a little; a tongue bends from its root
          // (which stays put on the armour), the more the higher it reaches.
          const bend = 0.12 * (Math.sin(clock * 1.7 + seed * 37) + 0.6 * Math.sin(clock * 3.1 + seed * 23));
          // A fast flicker on top of each tongue's own life.
          const flicker = 0.86 + 0.14 * Math.sin(clock * 17 * rate + seed * 53);
          // As it dies it gutters: lower, and its tips tear off sooner.
          const gutter = 1 - fire;
          for (let k = 0; k < 2; k += 1) {
            const turn = clock * rate + seed + k * 0.5;
            const life = Math.floor(turn);
            const phase = turn - life;
            // It swells up fast, then its tip tears off and lifts away,
            // thinning.
            const grow = smooth(phase / 0.35);
            const tear = smooth((phase - 0.55 + 0.25 * gutter) / 0.45);
            const h = tall * (0.35 + 0.75 * grow) * flicker * (k ? 0.72 : 1) * (1 - 0.35 * tear);
            if (h < 2) continue;
            const w = h * 0.56 * (1 - 0.4 * tear);
            const lift = tall * 0.55 * tear;
            const fork = (k ? 1 : -1) * tall * 0.06 * (0.5 + phase);
            const skew = bend + (k ? 0.05 : -0.05) * (0.4 + phase);
            const shape = (((life * 5 + k * 3 + Math.floor(seed * 97)) % SHAPES) + SHAPES) % SHAPES;
            ctx.globalAlpha = 0.9 * fire * strength * smooth(phase / 0.12) * (1 - tear * tear);
            ctx.save();
            ctx.translate(x + fork, y - lift);
            ctx.transform(1, 0, -skew, 1, 0, 0);
            ctx.drawImage(sheet, (tone * SHAPES + shape) * LICK_W, 0, LICK_W, LICK_H, -w / 2, -h * 0.94, w, h);
            ctx.restore();
          }
        }
        // Its ember: thrown up off the flames' tips by the draught, fast at
        // first and slowing as the air drags it (1 − (1 − a)^2.4), drifting
        // and swirling more the higher it goes, shrinking and cooling
        // white-hot → cyan → violet. As the fire dies the last of them are
        // flung higher (the release).
        const turn = clock * rate * 0.5 + seed * 7.3;
        const age = turn - Math.floor(turn);
        const reach = sites[o + 6] * (1 + ULTRA_BURN.release * (1 - fire)) * (edge ? 1 : 0.7);
        // (Once its flames are out the draught dies: it rises less and,
        // cooling, sinks a little at the end — the last embers settle.)
        const out = 1 - fire;
        const rise = reach * (1 - Math.pow(1 - age, 2.4)) - out * 46 * age * age;
        const sway =
          sites[o + 7] * reach * age + Math.sin(age * 6.5 + seed * TAU) * (3 + 12 * age) * (0.6 + 0.4 * swell);
        // A spark: drawn out along its flight while it is fast, round as
        // it slows.
        const spark = (4.2 + 4 * ((seed * 13.7) % 1)) * (1.15 - 0.55 * age);
        const streak = spark * (1 + 1.8 * Math.pow(1 - age, 2.4) * (1 - 0.6 * out));
        const twinkle = 0.75 + 0.25 * Math.sin(clock * 23 + seed * 91);
        ctx.globalCompositeOperation = "lighter";
        // (Fainter inside the blaze, where they would only add to its light;
        // they show as the fire dies and the last of them settle.)
        ctx.globalAlpha = glow * (0.55 + 0.45 * out) * Math.pow(1 - age, 1.1) * smooth(age / 0.06) * twinkle;
        ctx.drawImage(
          sheet,
          EMBER_X + (age < 0.22 ? 0 : age < 0.55 ? 1 : 2) * EMBER,
          0,
          EMBER,
          EMBER,
          x + sway - spark / 2,
          y - tall * 0.35 - rise - streak / 2,
          spark,
          streak,
        );
        ctx.globalCompositeOperation = "screen";
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    },
    /** Registers the two suits ahead of the burn (idle time): its first
     * frame then reads nothing back. */
    prepare(standard, ultra) {
      if (!standard || !ultra || (standard === from && ultra === to)) return;
      register(standard, ultra);
      // Every surface the frames draw from is made ready now (decoded,
      // uploaded) by one throwaway pass over the scratch layer.
      if (!layer) return;
      layer.globalCompositeOperation = "source-over";
      layer.drawImage(standard, 0, 0, W, H);
      layer.drawImage(ultra, 0, 0, W, H);
      layer.drawImage(leftover, 0, 0, W, H);
      layer.drawImage(maskCanvas, 0, 0, W, H);
      layer.drawImage(rimCanvas, 0, 0, W, H);
      layer.drawImage(sheet, 0, 0);
      layer.clearRect(0, 0, W, H);
    },
    dispose() {
      for (const c of [maskCanvas, rimCanvas, scratch, leftover, sheet]) c.width = c.height = 0;
      from = to = null;
      siteCount = 0;
    },
  };
}
