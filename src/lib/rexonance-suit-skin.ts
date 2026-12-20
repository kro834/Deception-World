/* REXONANCE SKIN (owner, 2026-11-11: the suit-up 「ナノテクのように滑らかで
   緻密に」). The armour no longer arrives as plates and tiles: it grows from
   the reactor as one continuous front of liquid nanite metal that runs over
   the torso, down the limbs to the hands and feet, along the tail and the
   ribbons, and last of all rises from the neck and closes over the face.
   Behind the front, four bands a few tens of pixels deep travel with it:

     the lip      dark chrome with a white-hot leading edge;
     the sheen    the swarm's grain, a pixel across and streaked along the
                  flow, still unpainted metal;
     the setting  the sheet takes the art's colour where a slow density
                  wave reaches it, while the panel lines light and cool
                  (nano pass, 2026-11-21: no unit is ever drawn — a real
                  nanite is far below a pixel, so only the collective shows);
     the armour   the art itself, each of its emitters (the glow lines,
                  the gems, the reactor's details) lighting a moment after
                  the shell over it is whole; the reactor's first, the
                  trigger, and the eyes last, with the scene's own light.

   The front is a comparison against a field baked once from the art: the
   geodesic distance inside the armour's silhouette from the reactor (and the
   delayed satellite seeds at the driver, the shoulders and the knees), in
   regions taken from the suit's own plates so the helmet is last, with a
   fingered edge (noise) and veins that race ahead down each limb. One
   fragment shader draws it on a figure-sized WebGL canvas: one quad a frame,
   whatever the device. Droplets skim just ahead of the front and are drawn
   back into it, and the matter itself comes in from the air as cells the
   front takes in (SkinCells: since the nano pass, 2026-11-21, soft beads of
   liquid metal and points a backing pixel across, never a hexagon).

   Everything is closed-form in the two fronts the caller passes (the body's
   and the head's), so the entry plays it on the call's clock and the scroll
   scene scrubs it both ways. This module imports nothing and is fetched on
   its own, lazily, only where Rexonance's suit-up plays; without WebGL (or
   if anything here fails) the classic nanite engines play instead. */

/** The bands' depth in field units (wider reads as a cross-fade). */
export const SKIN_BAND = 0.06;
/** Behind the closing visor the painted metal follows the lip within a few
 * cells. The body and the opening visor keep their deeper material bands. */
export const SKIN_FACE_BAND = 0.014;
/** Start of the face in the baked head field (see SKIN_FACE_FROM). */
const FACE_FROM = 0.72;
/** A texel is finished armour this many bands behind the front. */
export const SKIN_BANDS = 5;
/** The front's value once every texel is finished. */
export const SKIN_WHOLE = 1 + (SKIN_BANDS + 0.4) * SKIN_BAND;

/* ---------------- the device budget ---------------- */

export type SkinBudget = {
  /** Droplet samples over the whole armour (about a tenth are live at once:
   * 600 on a desktop, 250 on a phone). */
  samples: number;
  /** The highest backing-store ratio of the skin's canvas. */
  ratio: number;
  /** The cells taken in from the air (SkinCells): the large plates and
   * the fine specks. */
  large: number;
  fine: number;
};

type BudgetEnvironment = {
  navigator?: { deviceMemory?: number; hardwareConcurrency?: number };
  matchMedia?: (query: string) => { matches: boolean };
  innerWidth?: number;
  innerHeight?: number;
  renderQuality?: string;
};

/** The lightweight renderer (rendering-profile.js usesTouchBudget, written
 * out here because this chunk imports nothing). */
const lightweight = (environment: { renderQuality?: string }) =>
  environment.renderQuality === "lightweight" ||
  (environment.renderQuality !== "high" &&
    typeof document !== "undefined" &&
    document.documentElement?.dataset.worldEffects === "economy");

/** The skin's budget by device; none under reduced motion. (Owner,
 * 2026-11-23: high quality gives touch screens the desktop budget; the touch
 * tiers are the lightweight renderer's.) */
export function skinBudget(environment: BudgetEnvironment = globalThis): SkinBudget | null {
  const media = (query: string) => Boolean(environment.matchMedia?.(query).matches);
  if (media("(prefers-reduced-motion: reduce)")) return null;
  if (!(media("(pointer: coarse), (any-pointer: coarse)") && lightweight(environment)))
    return { samples: 6000, ratio: 2, large: 44, fine: 400 };
  const memory = environment.navigator?.deviceMemory;
  const cores = environment.navigator?.hardwareConcurrency ?? 0;
  if ((memory !== undefined && memory <= 4) || (cores > 0 && cores <= 4))
    return { samples: 1200, ratio: 1.5, large: 14, fine: 120 };
  const short = Math.min(environment.innerWidth || 0, environment.innerHeight || 0);
  return short >= 700
    ? { samples: 3600, ratio: 2, large: 34, fine: 300 }
    : { samples: 2500, ratio: 2, large: 25, fine: 220 };
}

/** ULTRA's increase (owner, 2026-12-09: 「普通のレクソナンスサーガを基準に
 * ナノマシンを途中から増量し」): on the scroll, ULTRA plays the standard
 * suit-up, and from partway through (`ramp`, its progress: with the body
 * front about half way up) a second set of cells joins the first — this
 * share of the device's own budget, at the same grain and from the same
 * sheet, shed with the same governor. The lightweight tiers take less. */
export const SKIN_ULTRA_MORE = {
  ramp: [0.42, 0.52],
  full: { large: 1, fine: 1.25 },
  light: { large: 0.6, fine: 0.75 },
  /** The second set's seeds start here (SkinCells' salt). */
  salt: 4099,
  /** A lightweight tier's two sets together stay within the full tier's
   * own single budget (skinBudget's): no touch device on the lightweight
   * renderer draws more cells than a desktop drew before. */
  cap: { large: 44, fine: 400 },
} as const;
/** The second set's size for a budget (allocated once, with the first). */
export function skinUltraMore(budget: SkinBudget) {
  const { cap } = SKIN_ULTRA_MORE;
  const full = budget.large >= cap.large;
  const share = full ? SKIN_ULTRA_MORE.full : SKIN_ULTRA_MORE.light;
  const fit = (n: number, of: number, limit: number) =>
    Math.round(full ? n * of : Math.min(n * of, Math.max(0, limit - n)));
  return {
    large: fit(budget.large, share.large, cap.large),
    fine: fit(budget.fine, share.fine, cap.fine),
  };
}

/** The canvas's quality at each of the crescendo governor's levels. */
export const SKIN_QUALITY = [1, 1, 0.75, 0.55] as const;

/* ---------------- the field's picture ---------------- */

/** The baked field (scripts/build-rexonance-skin.mjs): an opaque RGB
 * picture, R the field, G the veins, B the armour's mask (128 the body, 255
 * the head; rexonance-suit-skin-field.ts SKIN_MASK). */
export const REXONANCE_SKIN_FIELD = "/rexonance-skin-20261111/field.png";

export type SkinField = {
  w: number;
  h: number;
  /** Droplet samples by field value, the body's then the head's: x, y
   * (cells), the field, the flow's direction x, y, a seed. */
  samples: Float32Array;
  bodySamples: number;
  headSamples: number;
};
export const SKIN_SAMPLE = 6;

const hash2 = (x: number, y: number) => {
  const h = Math.imul(Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263), 1274126177) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

/** The droplets' samples from the field picture's pixels (RGBA, w x h): a
 * share of the armour's cells, `budget` in all, each with the flow's
 * direction there (the field's gradient), sorted by field value. */
export function skinSamples(
  rgba: Uint8ClampedArray | Uint8Array,
  w: number,
  h: number,
  budget: number,
): SkinField {
  const size = w * h;
  const part = (i: number) => (rgba[i * 4 + 2] === 255 ? 2 : rgba[i * 4 + 2] === 128 ? 1 : 0);
  const pick = (want: number, count: number) => {
    let total = 0;
    for (let i = 0; i < size; i += 1) if (part(i) === want) total += 1;
    const share = total ? Math.min(1, count / total) : 0;
    const rows: number[][] = [];
    for (let i = 0; i < size; i += 1) {
      if (part(i) !== want) continue;
      const x = i % w;
      const y = (i - x) / w;
      if (hash2(x + 31, y + 57) >= share) continue;
      const at = (dx: number, dy: number) => {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) return rgba[i * 4];
        const j = ny * w + nx;
        return part(j) === want ? rgba[j * 4] : rgba[i * 4];
      };
      const gx = at(2, 0) - at(-2, 0);
      const gy = at(0, 2) - at(0, -2);
      const length = Math.hypot(gx, gy);
      rows.push([
        x + 0.5,
        y + 0.5,
        rgba[i * 4] / 255,
        length > 0 ? gx / length : 0,
        length > 0 ? gy / length : 1,
        hash2(x + 3, y + 11),
      ]);
    }
    rows.sort((a, b) => a[2] - b[2]);
    return rows;
  };
  const headBudget = Math.round(budget * 0.18);
  const body = pick(1, budget - headBudget);
  const crown = pick(2, headBudget);
  const samples = new Float32Array((body.length + crown.length) * SKIN_SAMPLE);
  body.forEach((row, n) => samples.set(row, n * SKIN_SAMPLE));
  crown.forEach((row, n) => samples.set(row, (body.length + n) * SKIN_SAMPLE));
  return { w, h, samples, bodySamples: body.length, headSamples: crown.length };
}

/* ---------------- the two clocks ---------------- */

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};

export type SkinFrame = {
  /** The body's and the head's fronts (0 → SKIN_WHOLE). */
  body: number;
  head: number;
  /** The skin's own opacity, and the classic engines' under it. */
  alpha: number;
  classic: number;
  /** Whether anything of the skin is on screen, and whether its armour is
   * (the emitters' light outlasts it: see `glow`). */
  on: boolean;
  shell: boolean;
  /** The fronts as they stood `lag` ago: an emitter lights once the shell
   * over it has been whole that long. */
  litBody: number;
  litHead: number;
  /** The lit emitters alone, over the classic engines once the armour has
   * faded, until their own light has run out through the suit. */
  glow: number;
  /** The emitters' light, the eyes', and the reactor's (0–1; the reactor's
   * last pulse a little over). Growing, the eyes are the scene's own to
   * light, last of all: 0. */
  lights: number;
  eyes: number;
  reactor: number;
  /** The droplets' way: 1 out along the flow, -1 back toward the reactor. */
  flow: 1 | -1;
};
export const createSkinFrame = (): SkinFrame => ({
  body: 0,
  head: 0,
  alpha: 0,
  classic: 1,
  on: false,
  shell: false,
  litBody: 0,
  litHead: 0,
  glow: 0,
  lights: 1,
  eyes: 0,
  reactor: 1,
  flow: 1,
});

/** The body's front: fast off the chest, easing as it reaches the hands and
 * feet, never linear and never stepped; then the bands' flush. */
const bodyFront = (u: number, ease: number) => SKIN_WHOLE * (1 - Math.pow(1 - clamp01(u), ease));
/** The jaw rises first. As it reaches the cheeks, both sides sweep straight
 * through to the visor seam; the last part of the clock settles the shell. */
const headFront = (u: number) => {
  const k = clamp01(u);
  const rise = smooth(k) * 0.72 + k * 0.28;
  const sweep = smooth((k - 0.18) / 0.5);
  const front = SKIN_WHOLE * (rise + (1 - rise) * 0.72 * sweep);
  // Keep the last bridge of exposed face moving at cheek speed. The
  // remaining metal settles on the original clock after the seam closes.
  const bridge = clamp01((front - 0.92) / (SKIN_WHOLE - 0.92));
  return front + 0.09 * bridge * (1 - bridge);
};

export type SkinTimeline = {
  /** The body's front runs over [from, to]; the head's over [from, to]. */
  body: readonly [number, number];
  head: readonly [number, number];
  /** The body's ease-out (1: linear; the call's is steeper than the
   * scroll's, whose reader sets the pace). */
  ease: number;
  /** The classic engines leave over `leave` and are back over `back`; the
   * skin is gone by the end of `fade`. */
  leave: readonly [number, number];
  back: readonly [number, number];
  fade: readonly [number, number];
  /** An emitter lights this long after the shell over it is whole, and the
   * lit emitters stay over the classic engines' held lights until those
   * have lit, fading over `glow`. */
  lag: number;
  glow: readonly [number, number];
  /** The scene's light: no cell is in the air from here on. */
  light: number;
  /** The cells (SkinCells), in this clock's units: a fine and a large
   * cell's flight, their absorption (fine, large), when the last wave
   * lands, and the cells' own entrance and exit. */
  cells: {
    fine: readonly [number, number];
    large: readonly [number, number];
    absorb: readonly [number, number];
    wave: readonly [number, number];
    from: readonly [number, number];
    out: readonly [number, number];
  };
};

/** The entry, in the call's canonical ms: the fire's burst (420) is the
 * trigger, the helmet's clamp (1890) the close, the light (1980) after it. */
export const SKIN_ENTRY: SkinTimeline = {
  // (The helmet starts to rise as the limbs' armour sets: nine tenths of
  // the body is finished by 1110, and no beat stands still between them.)
  // (Owner, 2026-11-19: under this front each plate seats on its own fit,
  // rexonance-entry-seat.ts; the front's own clock is unchanged.)
  body: [470, 1750],
  head: [1230, 1880],
  ease: 2,
  leave: [470, 600],
  back: [1880, 1900],
  fade: [1900, 1975],
  lag: 60,
  // The call's light has run out through the body by 1980 + 380.
  glow: [2360, 2440],
  light: 1980,
  cells: {
    fine: [380, 700],
    large: [560, 900],
    absorb: [110, 190],
    wave: [1800, 1945],
    from: [120, 300],
    out: [1958, 1978],
  },
};
/** The scroll scene, in its progress: after the fire's end (0.14), closed
 * before the seal (0.86) and the light (0.9). */
export const SKIN_SCROLL: SkinTimeline = {
  // The final specks gather as the visor seats and land up to the light.
  body: [0.15, 0.74],
  head: [0.535, 0.852],
  ease: 1.3,
  leave: [0.15, 0.165],
  back: [0.853, 0.858],
  fade: [0.858, 0.872],
  // 60 ms of the auto movie's 24 s, and a little for a slow hand.
  lag: 0.004,
  // The scene's light (0.9 – 0.915) is all but out through the body.
  glow: [0.906, 0.915],
  light: 0.9,
  cells: {
    fine: [0.03, 0.055],
    large: [0.045, 0.075],
    absorb: [0.006, 0.01],
    wave: [0.78, 0.8955],
    from: [0.1, 0.12],
    out: [0.8968, 0.8998],
  },
};

// The standard scroll suit follows the reference's 648-frame shot on the
// reader's existing clock. Coordinates are the registered 571 × 1040 art.
// The baked distance keeps the branches of the shoulder blades separate;
// below the belt the two leg fronts advance together, even at the ankles.
const mix = (x: number, y: number, k: number) => x + (y - x) * k;

export const PRISM_BODY = [0.238, 0.623] as const;
export const PRISM_HEAD = [0.619, 0.736] as const;
export function prismArrival(x: number, y: number, distance: number, head: boolean) {
  const side = Math.abs(x - 284.2);
  if (head) {
    // Join under the chin first, wrap the temples and extend the two horns
    // from their roots. The shader closes the visor across this rising shell.
    const rise = clamp01((214 - y) / 205);
    const jaw = smooth((y - 80) / 63) * (1 - smooth((y - 193) / 22));
    const bevel = 0.013 - 0.026 * clamp01(side / 53);
    return 0.622 + 0.103 * rise + 0.006 * distance + jaw * bevel;
  }
  const upper = 0.239 + 0.48 * distance
    + 0.022 * smooth((y - 270) / 98) * (1 - smooth((y - 418) / 100));
  const waist = 0.298 + 0.00058 * (y - 340) + 0.055 * distance;
  // Wrap around each knee instead of cutting both legs on a level line.
  const shin = 90 + (y - 600) * 0.18;
  const wrap = clamp01(Math.abs(side - shin) / 58);
  const leg = 0.39 + 0.00036 * (y - 490) + 0.028 * distance
    + 0.012 * wrap * smooth((y - 525) / 90);
  const trunk = mix(waist, leg, smooth((y - 401) / 109));
  const pelvis = smooth((y - 302) / 130) * (1 - smooth((side - 96) / 54));
  const lower = mix(mix(upper, trunk, pelvis), leg, smooth((y - 555) / 118));
  // The upper plume curls behind the right shoulder. Its distal tip must
  // wait for the current round the bend rather than light from the sleeve.
  const bend = smooth((x - 350) / 43) * (1 - smooth((y - 108) / 77))
    + smooth((x - 468) / 42) * smooth((y - 108) / 77) * (1 - smooth((y - 281) / 56));
  const plume = 0.333 + 0.052 * clamp01((x - 356) / 183)
    + 0.071 * smooth((y - 48) / 230) * smooth((x - 458) / 54) + 0.012 * distance;
  return mix(lower, plume, bend);
}

/** Store the second field in the unused alpha channel. Keep RGB byte-exact:
 * the entry, other forms and retract still use the original distances. */
export function prismTexture(rgba: Uint8ClampedArray, width: number, height: number) {
  const result = new Uint8Array(rgba);
  for (let y = 0; y < height; y++) {
    const py = (y + 0.5) * 1040 / height;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const head = result[i + 2] >= 224;
      const [start, end] = head ? PRISM_HEAD : PRISM_BODY;
      const arrival = prismArrival((x + 0.5) * 571 / width, py, result[i] / 255, head);
      result[i + 3] = Math.round(255 * clamp01((arrival - start) / (end - start)));
    }
  }
  return result;
}

// The prism fronts encode arrival time directly. After the last contact
// allow the five existing material bands to clear before handing back.
const withFlush = ([start, end]: readonly [number, number]) =>
  [start, start + (end - start) * SKIN_WHOLE] as const;

export const SKIN_PRISM: SkinTimeline = {
  ...SKIN_SCROLL,
  body: withFlush(PRISM_BODY),
  head: withFlush(PRISM_HEAD),
  ease: 1,
  cells: {
    fine: [0.028, 0.052],
    large: [0.058, 0.084],
    absorb: [0.009, 0.016],
    wave: [0.76, 0.855],
    from: [0.145, 0.181],
    out: [0.86, 0.895],
  },
};

const crownFront = (timeline: SkinTimeline, u: number) =>
  timeline === SKIN_PRISM ? SKIN_WHOLE * clamp01(u) : headFront(u);

const spanOf = (x: number, [from, to]: readonly [number, number]) =>
  clamp01((x - from) / (to - from));

/** The second set's gain at scroll progress q (0 before the increase). */
export const skinUltraGain = (q: number) => smooth(spanOf(q, SKIN_ULTRA_MORE.ramp));

/** The skin at clock x (the entry's canonical ms or the scroll's progress).
 * Monotone and continuous in x, so a reversed clock retreats over the same
 * frames. */
export function skinFrame(out: SkinFrame, timeline: SkinTimeline, x: number) {
  out.body = bodyFront(spanOf(x, timeline.body), timeline.ease);
  out.head = crownFront(timeline, spanOf(x, timeline.head));
  out.alpha =
    smooth(
      spanOf(x, [
        timeline.leave[0],
        timeline.leave[0] + (timeline.leave[1] - timeline.leave[0]) * 0.4,
      ]),
    ) *
    (1 - smooth(spanOf(x, timeline.fade)));
  out.classic = 1 - smooth(spanOf(x, timeline.leave)) * (1 - smooth(spanOf(x, timeline.back)));
  out.shell = x > timeline.leave[0] && x < timeline.fade[1];
  out.litBody = bodyFront(spanOf(x - timeline.lag, timeline.body), timeline.ease);
  out.litHead = crownFront(timeline, spanOf(x - timeline.lag, timeline.head));
  out.glow =
    x > timeline.leave[0] && x < timeline.glow[1] ? 1 - smooth(spanOf(x, timeline.glow)) : 0;
  out.on = x > timeline.leave[0] && x < timeline.glow[1];
  out.lights = 1;
  out.eyes = 0;
  out.reactor = 1;
  out.flow = 1;
  return out;
}

/** When the lip of a front reaches field value `field` (the body's, or the
 * head's): the clock value, by bisection of the same closed forms. */
export function skinReach(timeline: SkinTimeline, field: number, head = false) {
  const [from, to] = head ? timeline.head : timeline.body;
  if (timeline === SKIN_PRISM) return from + (to - from) * clamp01(field / SKIN_WHOLE);
  const front = (u: number) => (head ? headFront(u) : bodyFront(u, timeline.ease));
  let low = 0;
  let high = 1;
  for (let step = 0; step < 40; step += 1) {
    const middle = (low + high) / 2;
    if (front(middle) < field) low = middle;
    else high = middle;
  }
  return from + (to - from) * high;
}

/* ---------------- the retract ---------------- */

/** The suit leaves (owner, 2026-11-11): about 1.6 s, the build's reverse on
 * a clock of its own. The lights go out first (the eyes, then the emitters);
 * the face opens from the visor outward; the helmet sinks to the neck; the
 * limbs' armour is drawn back toward the chest, faster the nearer it gets;
 * the chest closes into the reactor, which dims last, on one last pulse. */
export const SKIN_RETRACT_MS = 1600;
/** Reduced motion and economy: a short fade instead. */
export const SKIN_RETRACT_FADE_MS = 250;
export const SKIN_RETRACT = {
  eyes: [0, 90],
  lights: [50, 220],
  face: [0, 300],
  helmet: [200, 600],
  body: [400, 1560],
  pulse: [1380, 1460],
  reactor: [1440, 1600],
} as const;
/** The pull toward the chest: the front recedes as this power of its time
 * (a cube held the limbs still for most of a second on a phone). */
export const SKIN_RETRACT_PULL = 2.4;
/** Before the pull the body's front falls from past the bands' flush to the
 * far end of the field, while the helmet sinks: the finished bands behind a
 * whole suit hold no armour, and receding through them on the pull's curve
 * left the body untouched for half a second (450 – 1000 ms). */
export const SKIN_RETRACT_FLUSH = [200, 560] as const;
const RETRACT_FROM = 1.02;
/** The retract at `ms` since it began. Closed-form and monotone: the fronts
 * only recede. The skin draws everything (the classic engines stand down). */
export function skinRetractFrame(out: SkinFrame, ms: number) {
  const t = ms < 0 ? 0 : ms > SKIN_RETRACT_MS ? SKIN_RETRACT_MS : ms;
  const gone = -SKIN_BAND;
  out.head =
    SKIN_WHOLE -
    (SKIN_WHOLE - FACE_FROM) * smooth(spanOf(t, SKIN_RETRACT.face)) -
    (FACE_FROM - gone) * smooth(spanOf(t, SKIN_RETRACT.helmet));
  // The bands' flush, then accelerating: drawn in.
  out.body = retractBody(t);
  out.litBody = SKIN_WHOLE;
  out.litHead = SKIN_WHOLE;
  out.alpha = 1;
  out.classic = 0;
  out.glow = 0;
  out.on = true;
  out.shell = true;
  out.eyes = 1 - spanOf(t, SKIN_RETRACT.eyes);
  out.lights = 1 - smooth(spanOf(t, SKIN_RETRACT.lights));
  out.reactor =
    (1 + 0.3 * Math.sin(Math.PI * spanOf(t, SKIN_RETRACT.pulse))) *
    (1 - smooth(spanOf(t, SKIN_RETRACT.reactor)));
  out.flow = -1;
  return out;
}

/* ---------------- the droplets ---------------- */

/** How far ahead of the front a droplet shows, and how far behind it is
 * drawn back in (bands). */
const DROPLET_AHEAD = 1.1;
const DROPLET_BEHIND = 0.5;

/** Draws the droplets at the two fronts into a 2D context in figure space
 * (`cell`: figure px per field cell). Each skims ahead of the lip along the
 * flow and is drawn back into the surface: matter conserved, no sparks. */
export function drawSkinDroplets(
  context: CanvasRenderingContext2D,
  field: SkinField,
  frame: SkinFrame,
  cell: number,
  now: number,
  px: number,
  share = 1,
  prism = false,
) {
  if (prism) {
    drawPrismChips(context, field, frame, cell, px);
    return;
  }
  const s = field.samples;
  const way = frame.flow;
  const grain = way > 0 ? 0.68 : 1;
  const pass = (first: number, count: number, front: number) => {
    if (front <= 0 || front >= SKIN_WHOLE || !count) return;
    const low = front - DROPLET_BEHIND * SKIN_BAND;
    const high = front + DROPLET_AHEAD * SKIN_BAND;
    // The first sample at or after `low`.
    let a = 0;
    let b = count;
    while (a < b) {
      const m = (a + b) >> 1;
      if (s[(first + m) * SKIN_SAMPLE + 2] < low) a = m + 1;
      else b = m;
    }
    context.beginPath();
    let bright = false;
    for (let n = a; n < count; n += 1) {
      const o = (first + n) * SKIN_SAMPLE;
      const t = s[o + 2];
      if (t > high) break;
      const seed = s[o + 5];
      if (seed > share) continue;
      // -DROPLET_AHEAD (far ahead) … 0 (the lip) … DROPLET_BEHIND (absorbed).
      const k = (front - t) / SKIN_BAND;
      const life = (k + DROPLET_AHEAD) / (DROPLET_AHEAD + DROPLET_BEHIND);
      // It leaves the lip, leads it, and is drawn back in.
      // (Receding, it runs the other way: back toward the reactor.)
      const lead = way * Math.sin(Math.PI * Math.min(1, life * 1.15)) * (7 + 13 * seed);
      const sway = Math.sin(now * 0.006 + seed * 40) * 2.2;
      const x = s[o] * cell + s[o + 3] * lead - s[o + 4] * sway;
      const y = s[o + 1] * cell + s[o + 4] * lead + s[o + 3] * sway;
      // (Round: squares read as confetti in a close look. Nano pass,
      // 2026-11-21: a point under a backing px — `px` is one backing px —
      // so the lip sheds a fine mist, never beads.)
      const r = (0.3 + 0.22 * seed) * px * grain * (0.6 + 0.4 * Math.sin(Math.PI * life));
      context.moveTo(x + r, y);
      context.arc(x, y, r, 0, 6.2832);
      bright = true;
    }
    if (bright) context.fill();
  };
  context.fillStyle = `rgb(226 240 250 / ${(0.62 * frame.alpha).toFixed(3)})`;
  pass(0, field.bodySamples, frame.body);
  pass(field.bodySamples, field.headSamples, frame.head);
}

// Small free facets land along the same normals as the shader. Scale
// through zero on both boundaries; outlines are batched into three paths.
const CHIP_TINT = ["#9edfff", "#ffa5de", "#ffe4c5"] as const;
function drawPrismChips(
  ctx: CanvasRenderingContext2D, field: SkinField, frame: SkinFrame, cell: number, px: number,
) {
  const samples = field.samples;
  const limit = field.bodySamples + field.headSamples;
  ctx.save();
  ctx.lineJoin = "round";
  for (let part = 0; part < 2; part++) {
    const front = part ? frame.head : frame.body;
    if (front >= 1.03) continue;
    const first = part ? field.bodySamples : 0;
    const end = part ? limit : field.bodySamples;
    const ahead = part ? 0.095 : 0.061;
    const behind = 0.018;
    let low = first, high = end;
    while (low < high) {
      const m = (low + high) >> 1;
      if (samples[m * SKIN_SAMPLE + 2] < front - behind) low = m + 1;
      else high = m;
    }
    for (let tone = 0; tone < 3; tone++) {
      ctx.beginPath();
      const start = low + (3 + tone - low % 3) % 3;
      for (let i = start * SKIN_SAMPLE; i < end * SKIN_SAMPLE; i += 3 * SKIN_SAMPLE) {
        const d = samples[i + 2] - front;
        if (d > ahead) break;
        const seed = samples[i + 5];
        if (seed < (part ? 0.7 : 0.75)) continue;
        const u = (ahead - d) / (ahead + behind);
        const fade = smooth(u * 3.5) * (1 - smooth((u - 0.63) / 0.37));
        const drift = 1 - smooth(u * 1.2);
        const distance = (part ? 37 : 39) * seed * drift;
        const twist = Math.sin(seed * 53 + u * 3) * drift * 17;
        const tx = samples[i] * cell;
        const ty = samples[i + 1] * cell;
        // Keep the visor clear. The two cheeks receive a narrow fan
        // from outside the silhouette, then the horns take over.
        const cheek = part ? smooth((ty - 83) / 46) : 0;
        const side = tx < 284 ? -1 : 1;
        const x = tx + mix(samples[i + 3] * distance - samples[i + 4] * twist,
          side * distance * 1.5, cheek);
        const y = ty + mix(samples[i + 4] * distance + samples[i + 3] * twist,
          -distance * 1.15, cheek);
        const w = fade * Math.max(px * 0.78, (part ? 3.3 : 4.6) * seed * seed);
        const h = w * (1.48 - 0.5 * drift);
        const tilt = w * drift * Math.sin(15 * seed);
        ctx.moveTo(x - tilt, y - h);
        ctx.lineTo(x + w, y);
        ctx.lineTo(x + tilt, y + h);
        ctx.lineTo(x - w, y);
        ctx.closePath();
      }
      ctx.fillStyle = CHIP_TINT[tone];
      ctx.globalAlpha = frame.alpha * (part ? 0.54 : 0.42) * smooth(front / 0.065);
      ctx.fill();
      ctx.globalAlpha *= 0.82;
      ctx.strokeStyle = CHIP_TINT[tone];
      ctx.lineWidth = Math.min(0.95, px * 0.62);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/* ---------------- the cells ---------------- */

/* REXONANCE CELLS (owner, 2026-11-11: the streams 「気持ち悪い」 — 「大きな
   セル状のものや細かいものが周囲から吸収されていくように」). The armour's
   matter arrives as cells: a few large plates and many fine glinting specks.
   (Nano pass, 2026-11-21: a plate is drawn as a soft bead of liquid metal,
   or the clasp atlas's forged hardware once it loads; a speck is a point a
   backing pixel across. The rim, honeycomb and hexagons are gone.) They come out of the air all round
   the figure, some from past the canvas's edge: each flickers in, drifts,
   and is drawn to a point of the armour just ahead of the front on a short
   spiral, quickening on its last approach, its size and its turn settling
   until it lies flat on the surface as the lip reaches it. There it is taken
   in: a rim flash, and it shrinks into the hex grid (a plate breaks into
   seven micro-cells on the shader's own lattice). Before the light a last
   wave from all round lands over the whole body, and nothing is left in the
   air at the light. On a retract the receding lip sheds them: each forms on
   the surface, lifts off and dissolves outward.

   No trail, no line, no streak: every cell is one sprite from a sheet drawn
   once (buildSkinCellSheet); a frame is drawImage calls only. Stateless and
   closed-form in the scene's clock (the entry's ms, the scroll's progress,
   the retract's ms): each slot flies again and again, each flight's landing
   chosen from where the front will be when it lands (skinReach), so the
   scroll scrubs it both ways and a seek leaves nothing behind. Wall time
   only makes them glint. Budgeted per device (skinBudget) and shed with the
   governor (SKIN_CELL_SHARE); nothing is allocated a frame. */

/** The share of the cells each governor level keeps. */
export const SKIN_CELL_SHARE = [1, 0.75, 0.55, 0.4] as const;
/** The cells' widths in figure px (flat to flat), and their least width in
 * CSS px whatever the figure's scale. */
// (Nanosuit pass, 2026-11-20: finer, the largest plate 80 from 92 and the
// largest speck 9 from 11; the smallest of each as before.)
export const SKIN_CELL_SIZE = {
  large: [46, 80],
  fine: [4.5, 9],
  largeMin: 16,
  fineMin: 2,
} as const;
/** The retract's cells, in its ms: flight lives, and the forming on the
 * surface before each lifts off. */
export const SKIN_RETRACT_CELLS = {
  fine: [340, 620],
  large: [460, 760],
  absorb: [90, 150],
} as const;
/** The helmet's plates are this share of the body's (the helmet is small),
 * and so are the plates that pass behind the figure. */
const CELL_SMALL = 0.62;
/** The lip reaches a landed cell this far into its absorption. */
const CELL_LEAD = 0.35;
/** A cell's way in at flight share p: slow out of the air, quickening onto
 * the surface. The distance left is 1 - cellEase(p): it only falls. */
export const cellEase = (p: number) => {
  const u = clamp01(p);
  const v = u * u;
  return 0.25 * u + 0.75 * v * v;
};

/* The sheet: the plates (128 px, four rims), the absorb flash (64 px), a
   micro-cell (32 px) and the specks (24 px: three tones, eight turns of the
   hexagon's 60 degrees). */
const SHEET = { width: 512, height: 264, plate: 128, flash: 64, micro: 32, speck: 24, turns: 8 };
/** The sheet's layout, for the form change's own cells (rexonance-form-burst.ts). */
export const SKIN_CELL_SHEET = SHEET;
const PLATE_R = 58;
const FLASH_R = 24;
const MICRO_R = 14;
const SPECK_R = 9;
const SPECK_GRAIN_X = SHEET.speck * SHEET.turns;
const ROOT3 = 1.7320508;
// Centre, then the six neighbouring sockets. Opposing jaws close together.
const SOCKET_X = [0, 1, 0.5, -0.5, -1, -0.5, 0.5];
const SOCKET_Y = [0, 0, ROOT3 / 2, ROOT3 / 2, 0, -ROOT3 / 2, -ROOT3 / 2];
/** The plates' rims: ice, pink, white and the armour's gold. */
const CELL_RIMS = ["214 246 255", "255 190 232", "246 250 255", "250 224 168"] as const;
const CELL_FILLS = ["178 238 255", "255 170 224", "246 251 255"] as const;

/** Draws the cells' sheet into a canvas the caller makes (once a mount).
 * (Nano pass, 2026-11-21: no hexagon, rim or honeycomb is left on it. A
 * nanite is far below a pixel, so what flies is only ever the collective:
 * a plate is a soft bead of liquid metal (a dense cloud of them), the flash
 * a soft round ring, the micro-cell and the specks gaussian points whose
 * core is drawn a backing pixel across. Same layout, same slots.) */
export function buildSkinCellSheet(
  make: (width: number, height: number) => HTMLCanvasElement | null,
): HTMLCanvasElement | null {
  const canvas = make(SHEET.width, SHEET.height);
  const context = canvas?.getContext("2d");
  if (!canvas || !context) return null;
  // A soft round spot: a radial gradient over its own square (no path).
  const spot = (x: number, y: number, r: number, stops: readonly (readonly [number, string])[]) => {
    const gradient = context.createRadialGradient(x, y, 0, x, y, r);
    for (const [at, colour] of stops) gradient.addColorStop(at, colour);
    context.fillStyle = gradient;
    context.fillRect(x - r, y - r, r * 2, r * 2);
  };
  for (let tone = 0; tone < CELL_RIMS.length; tone += 1) {
    const x = tone * SHEET.plate + SHEET.plate / 2;
    const y = SHEET.plate / 2;
    // The bead: dark liquid metal, thickest in its middle, its edge a soft
    // falloff (a cloud's density, never an outline).
    spot(x, y, PLATE_R, [
      [0, "rgb(40 50 66 / 0.92)"],
      [0.55, "rgb(24 31 44 / 0.78)"],
      [0.82, "rgb(14 19 28 / 0.34)"],
      [1, "rgb(10 14 22 / 0)"],
    ]);
    // The key's highlight on its upper left, and a faint tone of the
    // armour's light in the sheen (the old rim's colour, as a glow).
    spot(x - PLATE_R * 0.28, y - PLATE_R * 0.3, PLATE_R * 0.55, [
      [0, "rgb(206 226 246 / 0.42)"],
      [0.5, "rgb(150 172 196 / 0.14)"],
      [1, "rgb(150 172 196 / 0)"],
    ]);
    spot(x + PLATE_R * 0.2, y + PLATE_R * 0.24, PLATE_R * 0.6, [
      [0, `rgb(${CELL_RIMS[tone]} / 0.1)`],
      [1, `rgb(${CELL_RIMS[tone]} / 0)`],
    ]);
  }
  // The flash: a soft round ring of light.
  spot(SHEET.flash / 2, SHEET.plate + SHEET.flash / 2, FLASH_R * 1.25, [
    [0, "rgb(226 246 255 / 0)"],
    [0.55, "rgb(226 246 255 / 0.05)"],
    [0.78, "rgb(226 246 255 / 0.34)"],
    [0.9, "rgb(226 246 255 / 0.08)"],
    [1, "rgb(226 246 255 / 0)"],
  ]);
  // The micro-cell: a gaussian point.
  spot(SHEET.flash + SHEET.micro / 2, SHEET.plate + SHEET.micro / 2, MICRO_R, [
    [0, "rgb(236 250 255 / 0.9)"],
    [0.3, "rgb(150 214 246 / 0.35)"],
    [1, "rgb(150 214 246 / 0)"],
  ]);
  // The specks: gaussian points in three tones (all eight turns alike now:
  // a point has no turn), the advancing skin's column a touch fainter.
  for (let tone = 0; tone < 3; tone += 1)
    for (let turn = 0; turn < SHEET.turns; turn += 1)
      for (let column = 0; column < 2; column += 1) {
        const x = column * SPECK_GRAIN_X + turn * SHEET.speck + SHEET.speck / 2;
        const y = SHEET.plate + SHEET.flash + tone * SHEET.speck + SHEET.speck / 2;
        spot(x, y, SPECK_R * 1.2, [
          [0, `rgb(255 255 255 / ${column ? 0.8 : 0.9})`],
          [0.28, `rgb(${CELL_FILLS[tone]} / ${column ? 0.42 : 0.5})`],
          [1, `rgb(${CELL_FILLS[tone]} / 0)`],
        ]);
      }
  return canvas;
}

/** The retract's fronts at ms t (skinRetractFrame's). */
const retractHead = (t: number) =>
  SKIN_WHOLE -
  (SKIN_WHOLE - FACE_FROM) * smooth(spanOf(t, SKIN_RETRACT.face)) -
  (FACE_FROM + SKIN_BAND) * smooth(spanOf(t, SKIN_RETRACT.helmet));
function retractBody(t: number) {
  return (
    SKIN_WHOLE -
    (SKIN_WHOLE - RETRACT_FROM) * smooth(spanOf(t, SKIN_RETRACT_FLUSH)) -
    (RETRACT_FROM + SKIN_BAND) * Math.pow(spanOf(t, SKIN_RETRACT.body), SKIN_RETRACT_PULL)
  );
}
/** When the retract's lip falls back to field value `field`, ms. */
export function skinRetractReach(field: number, head = false) {
  let low = 0;
  let high = SKIN_RETRACT_MS;
  for (let step = 0; step < 32; step += 1) {
    const middle = (low + high) / 2;
    if ((head ? retractHead(middle) : retractBody(middle)) > field) low = middle;
    else high = middle;
  }
  return high;
}

const hash3 = (a: number, b: number, c: number) => hash2(a * 7 + c * 131, b * 13 + c * 31 + 7);
const SLOT = 10;
const MEMO = 8;
const POSE = 8;
/** A cell's pose: x, y, width, alpha, turn, tilt, its absorption (-1 in
 * flight, else 0 → 1), its flight's share. */
export const SKIN_CELL_POSE = POSE;
type CellContext = Pick<
  CanvasRenderingContext2D,
  "drawImage" | "save" | "restore" | "translate" | "rotate" | "scale"
> & { globalAlpha: number; globalCompositeOperation: string };

export class SkinCells {
  /** The large plates' slots come first, then the fine specks'. */
  readonly large: number;
  readonly fine: number;
  readonly count: number;
  /** The cells drawn last frame. */
  live = 0;
  private sheet: CanvasImageSource | null;
  private clasps?: { current: CanvasImageSource | null };
  private cell: number;
  private width: number;
  private height: number;
  /** Per slot: life, gap, offset, size (shares), spin, first turn, tone
   * (a plate's rim), behind the figure, a phase, from past the edge. */
  private slots: Float32Array;
  /** Per slot and lane (its flights; the last wave): whether it flies (its
   * plate's share of its size; 0: no), its
   * landing (figure px), where it came from, and its three times. A pure
   * cache of closed forms, keyed by the flight. */
  private memo: Float64Array;
  private memoKey: Float64Array;
  private memoFor: SkinTimeline | null | undefined = undefined;
  private memoField: SkinField | null = null;
  private pose = new Float32Array(POSE);
  private burst: Float32Array;
  /** Offsets every slot's seed: a second set of cells (ULTRA's increase)
   * flies its own flights, never the first set's again. 0: as it was. */
  private salt: number;

  /** `cell`: figure px per field cell; `figure`: the figure's size. */
  constructor(
    large: number,
    fine: number,
    sheet: CanvasImageSource | null,
    cell: number,
    figure: readonly [number, number],
    clasps?: { current: CanvasImageSource | null },
    salt = 0,
  ) {
    this.clasps = clasps;
    this.salt = salt;
    this.large = Math.max(0, Math.floor(large));
    this.fine = Math.max(0, Math.floor(fine));
    this.count = this.large + this.fine;
    this.sheet = sheet;
    this.cell = cell;
    [this.width, this.height] = figure;
    this.slots = new Float32Array(this.count * SLOT);
    for (let i = 0; i < this.count; i += 1) {
      const o = i * SLOT;
      const s = this.slots;
      s[o] = hash3(i + this.salt, 1, 1);
      s[o + 1] = hash3(i + this.salt, 2, 1);
      s[o + 2] = hash3(i + this.salt, 3, 1);
      s[o + 3] = hash3(i + this.salt, 4, 1);
      // Under half a turn of spiral, either way.
      s[o + 4] = (hash3(i + this.salt, 5, 1) < 0.5 ? -1 : 1) * (0.25 + 0.55 * hash3(i + this.salt, 6, 1));
      s[o + 5] = (hash3(i + this.salt, 7, 1) < 0.5 ? -1 : 1) * (0.7 + 1.5 * hash3(i + this.salt, 8, 1));
      // (A plate's rim: ice for two in five, then pink, white, gold.)
      s[o + 6] =
        i < this.large
          ? [0, 1, 0, 3, 2][i % 5]
          : i % 7 === 3
            ? 1
            : i % 5 === 2
              ? 2
              : 0;
      // Behind the figure: a speck in five, a plate in three or so.
      s[o + 7] = hash3(i + this.salt, 9, 1) < (i < this.large ? 0.32 : 0.22) ? 1 : 0;
      s[o + 8] = hash3(i + this.salt, 10, 1) * 6.2832;
      s[o + 9] = hash3(i + this.salt, 11, 1) < 0.14 ? 1 : 0;
    }
    this.memo = new Float64Array(this.count * 2 * MEMO);
    this.memoKey = new Float64Array(this.count * 2).fill(Number.NaN);
    this.burst = new Float32Array(Math.max(1, this.large) * 4);
  }

  /** Nothing is in the air (the scene stopped, sought, or moved on). The
   * cells keep no flight of their own: the next frame is its clock's. */
  clear() {
    this.live = 0;
  }

  /** A sample at field value `at` of a front's list (at or just past it),
   * as an offset into the samples, or -1. */
  private sampleAt(field: SkinField, head: boolean, at: number, pick: number) {
    const first = head ? field.bodySamples : 0;
    const count = head ? field.headSamples : field.bodySamples;
    if (!count) return -1;
    const s = field.samples;
    let a = 0;
    let b = count;
    while (a < b) {
      const m = (a + b) >> 1;
      if (s[(first + m) * SKIN_SAMPLE + 2] < at) a = m + 1;
      else b = m;
    }
    // Any of the cells the lip takes in the same moment.
    const from = a;
    b = count;
    while (a < b) {
      const m = (a + b) >> 1;
      if (s[(first + m) * SKIN_SAMPLE + 2] < at + 0.012) a = m + 1;
      else b = m;
    }
    const index = Math.min(count - 1, from + Math.floor(pick * Math.max(1, a - from)));
    return (first + index) * SKIN_SAMPLE;
  }

  /** Where a cell comes from (or goes to), out in the air. */
  private origin(i: number, key: number, tx: number, ty: number, wave: boolean, m: number) {
    const big = i < this.large;
    const cx = this.width / 2;
    const cy = Math.min(this.height * 0.8, Math.max(this.height * 0.22, ty));
    const dx = tx - cx;
    const dy = ty - cy;
    // Outward from the body's axis, widely spread; anywhere for the wave
    // and for the middle of the chest.
    const angle =
      wave || Math.hypot(dx, dy) < 24
        ? hash3(i + this.salt, key, 21) * 6.2832
        : Math.atan2(dy, dx) + (hash3(i + this.salt, key, 21) - 0.5) * 2.4;
    // (The wave from a ring close round the figure: seen whole, closing.)
    const reach = wave
      ? 190 + 150 * hash3(i + this.salt, key, 22)
      : this.slots[i * SLOT + 9]
        ? 420 + 150 * hash3(i + this.salt, key, 22)
        : (big ? 170 : 110) + 220 * hash3(i + this.salt, key, 22);
    this.memo[m + 3] = tx + Math.cos(angle) * reach;
    this.memo[m + 4] = ty + Math.sin(angle) * reach;
  }

  /** The slot's flight at clock x into the memo; false: none. */
  private flight(
    i: number,
    wave: boolean,
    field: SkinField,
    timeline: SkinTimeline | null,
    x: number,
  ) {
    const s = this.slots;
    const o = i * SLOT;
    const big = i < this.large;
    const clock = timeline ? timeline.cells : SKIN_RETRACT_CELLS;
    const [low, high] = big ? clock.large : clock.fine;
    const life = low + (high - low) * s[o];
    const absorb = clock.absorb[big ? 1 : 0];
    const gap = life * (big ? 0.3 + 0.5 * s[o + 1] : 0.08 + 0.14 * s[o + 1]);
    const period = life + absorb + gap;
    const key = wave ? 0 : Math.floor((x - s[o + 2] * period) / period);
    const lane = i * 2 + (wave ? 1 : 0);
    const m = lane * MEMO;
    const memo = this.memo;
    if (this.memoKey[lane] === key) return memo[m] > 0;
    this.memoKey[lane] = key;
    memo[m] = 0;
    const cell = this.cell;
    const samples = field.samples;
    const most = (head: boolean) => {
      const count = head ? field.headSamples : field.bodySamples;
      const first = head ? field.bodySamples : 0;
      return count ? samples[(first + count - 1) * SKIN_SAMPLE + 2] : -1;
    };
    if (wave) {
      // (Four specks in five join it and no plate: on finished armour a
      // plate sat like a sticker. A retract has none.)
      if (!timeline || big || i % 5 > 3) return false;
      // The last wave: one landing each, anywhere on the armour.
      const [from, to] = timeline.cells.wave;
      const land = from + (to - from) * hash3(i + this.salt, 31, 3);
      const total = field.bodySamples + field.headSamples;
      if (!total) return false;
      const at = Math.min(total - 1, Math.floor(hash3(i + this.salt, 32, 3) * total)) * SKIN_SAMPLE;
      memo[m + 1] = samples[at] * cell;
      memo[m + 2] = samples[at + 1] * cell;
      this.origin(i, 0, memo[m + 1], memo[m + 2], true, m);
      // (They form together and hang in the air before they close.)
      memo[m + 5] = land - (clock.fine[0] + clock.fine[1]) * 0.62;
      memo[m + 6] = land;
      // (All of it over before the light.)
      memo[m + 7] = Math.min(absorb, (timeline.light - land) * 0.8);
      memo[m] = 1;
      return true;
    }
    const start = s[o + 2] * period + key * period;
    if (timeline) {
      // Landing where the lip will be as the cell is taken in.
      const lip = start + life + CELL_LEAD * absorb;
      const body =
        lip > timeline.body[0] ? bodyFront(spanOf(lip, timeline.body), timeline.ease) : -1;
      const crown = lip > timeline.head[0] ? crownFront(timeline, spanOf(lip, timeline.head)) : -1;
      const bodyOn = body >= 0 && body <= most(false);
      const crownOn = crown >= 0 && crown <= most(true);
      if (!bodyOn && !crownOn) return false;
      const head = crownOn && (!bodyOn || hash3(i + this.salt, key, 12) < 0.5);
      const at = this.sampleAt(field, head, head ? crown : body, hash3(i + this.salt, key, 13));
      if (at < 0) return false;
      memo[m + 1] = samples[at] * cell;
      memo[m + 2] = samples[at + 1] * cell;
      this.origin(i, key, memo[m + 1], memo[m + 2], false, m);
      // …and landing when the lip is in fact due at that very cell.
      const due = skinReach(timeline, samples[at + 2], head) - CELL_LEAD * absorb;
      memo[m + 5] = start;
      memo[m + 6] = Math.min(start + life + gap, Math.max(start + life * 0.6, due));
      memo[m + 7] = absorb;
      memo[m] = head ? CELL_SMALL : 1;
    } else {
      // The retract: shed where the receding lip then is.
      const lip = start + 0.4 * absorb;
      const body = lip > SKIN_RETRACT_FLUSH[0] ? retractBody(lip) : -1;
      const crown = retractHead(lip);
      const bodyOn = body >= 0 && body <= most(false);
      const crownOn = crown >= 0 && crown <= most(true);
      if (!bodyOn && !crownOn) return false;
      const head = crownOn && (!bodyOn || hash3(i + this.salt, key, 12) < 0.5);
      const at = this.sampleAt(field, head, head ? crown : body, hash3(i + this.salt, key, 13));
      if (at < 0) return false;
      memo[m + 1] = samples[at] * cell;
      memo[m + 2] = samples[at + 1] * cell;
      this.origin(i, key, memo[m + 1], memo[m + 2], false, m);
      const due = skinRetractReach(samples[at + 2], head) - 0.4 * absorb;
      // It forms from memo[5], lifts off at memo[6], and has dissolved by
      // the retract's end however late it was shed.
      memo[m + 5] = Math.min(start + gap, Math.max(start, due));
      memo[m + 6] = memo[m + 5] + absorb;
      memo[m + 7] = Math.min(life, SKIN_RETRACT_MS - 20 - memo[m + 6]);
      if (memo[m + 7] < 40) return false;
      memo[m] = head ? CELL_SMALL : 1;
    }
    return true;
  }

  /** A slot's cell at clock x (the timeline's; null: the retract's ms) into
   * `out` (SKIN_CELL_POSE numbers); false: nothing of it is in the air.
   * `scale`: CSS px per figure px; `bounds`: the canvas's reach (left, top,
   * right, bottom), figure px. */
  poseAt(
    out: Float32Array,
    i: number,
    wave: boolean,
    field: SkinField,
    timeline: SkinTimeline | null,
    x: number,
    now: number,
    scale: number,
    bounds?: ArrayLike<number>,
  ) {
    if (timeline ? x >= timeline.light : x >= SKIN_RETRACT_MS || x < 0) return false;
    if (this.memoFor !== timeline || this.memoField !== field) {
      this.memoFor = timeline;
      this.memoField = field;
      this.memoKey.fill(Number.NaN);
    }
    if (!this.flight(i, wave, field, timeline, x)) return false;
    const s = this.slots;
    const o = i * SLOT;
    const big = i < this.large;
    const m = (i * 2 + (wave ? 1 : 0)) * MEMO;
    const memo = this.memo;
    if (x < memo[m + 5]) return false;
    const clock = timeline ? timeline.cells : SKIN_RETRACT_CELLS;
    const [low, high] = big ? clock.large : clock.fine;
    const life = low + (high - low) * s[o];
    const phase = s[o + 8];
    // The air's flicker (wall time): a cell shimmers as it forms. (Smooth
    // since 2026-11-20: a 70 ms on/off step read as popping.)
    const prism = timeline === SKIN_PRISM;
    const flicker = prism ? 1 : 0.62 + 0.38 * Math.sin(now * 0.021 + phase * 9.7);
    let p = 1;
    let k = -1;
    let alpha = 1;
    if (timeline) {
      if (x < memo[m + 6]) {
        p = (x - memo[m + 5]) / (memo[m + 6] - memo[m + 5]);
        alpha = smooth(p / 0.22) * (p < 0.16 ? flicker : 1);
      } else {
        k = (x - memo[m + 6]) / memo[m + 7];
        if (!(k < 1)) return false;
      }
      // The cells' own entrance and exit: none before the scene's matter
      // is in the air, none at the light.
      alpha *=
        smooth(spanOf(x, timeline.cells.from)) * (1 - smooth(spanOf(x, timeline.cells.out)));
    } else if (x < memo[m + 6]) {
      k = 1 - (x - memo[m + 5]) / (memo[m + 6] - memo[m + 5]);
    } else {
      const u = (x - memo[m + 6]) / memo[m + 7];
      if (!(u < 1)) return false;
      p = 1 - u * (memo[m + 7] / life);
      alpha = (1 - smooth(u)) * (u > 0.7 ? flicker : 1);
    }
    if (alpha <= 0.004) return false;
    // Accelerate, bank, then brake to zero speed at contact. The third
    // component (turn) uses the same easing so the rim cannot snap flat.
    const left = 1 - (prism ? p * p * (1 + 2 * p * (1 - p)) : cellEase(p));
    let sx = memo[m + 3];
    let sy = memo[m + 4];
    if (bounds) {
      // From the canvas's edge at the farthest (it fades in from there).
      sx = Math.min(bounds[2] + 30, Math.max(bounds[0] - 30, sx));
      sy = Math.min(bounds[3] + 30, Math.max(bounds[1] - 30, sy));
    }
    // Bank across the current in mid-flight, then roll flat into the socket.
    // The clock owns the geometry, including when the movie is paused or scrubbed.
    const bank = prism ? 16 * p * p * (1 - p) * (1 - p) : 4 * p * (1 - p);
    const turn = s[o + 4] * left * (prism ? 0.42 + 0.33 * bank : 1 + 0.42 * bank);
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    const dx = (sx - memo[m + 1]) * left;
    const dy = (sy - memo[m + 2]) * left;
    out[0] = memo[m + 1] + dx * cos - dy * sin;
    out[1] = memo[m + 2] + dx * sin + dy * cos;
    const range = big ? SKIN_CELL_SIZE.large : SKIN_CELL_SIZE.fine;
    const least = (big ? SKIN_CELL_SIZE.largeMin : SKIN_CELL_SIZE.fineMin) / Math.max(0.05, scale);
    // (Most are small; the wave's specks are the larger ones.)
    const share = wave && !big ? 0.55 + 0.45 * s[o + 3] : s[o + 3] * s[o + 3];
    const size = Math.max(least, (range[0] + (range[1] - range[0]) * share) * (big ? memo[m] : 1));
    // Its size settles: small as it forms, a little large in the air, true
    // on the surface.
    out[2] = size * (0.5 + 0.5 * smooth(p / 0.3)) * (1 + 0.16 * left);
    // No cell meets the canvas's edge while it shows.
    if (bounds) {
      alpha *= smooth(
        (Math.min(out[0] - bounds[0], bounds[2] - out[0], out[1] - bounds[1], bounds[3] - out[1]) -
          out[2] * 0.6) /
          (out[2] * 0.5 + 24),
      );
      if (alpha <= 0.004) return false;
    }
    out[3] = alpha * (big ? 1 : prism
      ? 0.85 + 0.15 * Math.sin(p * 4 + phase * 7)
      : 0.72 + 0.28 * Math.sin(now * 0.009 + phase * 7));
    out[4] = left > 0 ? s[o + 5] * left * left : 0;
    out[5] = 1 - left * (0.42 + 0.39 * bank) * (0.4 + 0.6 * s[o + 1]);
    out[6] = k;
    out[7] = p;
    return true;
  }

  /** Draws the cells at clock x (`timeline` null: the retract at x ms).
   * `now`: wall ms (the glints only); `scale`: CSS px per figure px; `hex`:
   * the skin's hex cell, figure px; `share`: the governor's; `gain`: the
   * whole layer's opacity (the call raises it as the skin engages); `ratio`:
   * the layers' backing px per CSS px (the specks are drawn a point). Both contexts
   * are in figure space; they are left compositing additively. */
  draw(
    back: CellContext,
    front: CellContext,
    field: SkinField,
    timeline: SkinTimeline | null,
    x: number,
    now: number,
    scale: number,
    hex: number,
    bounds?: ArrayLike<number>,
    share = 1,
    gain = 1,
    ratio = 1.5,
    fineAssembly = false,
  ) {
    const sheet = this.sheet;
    this.live = 0;
    front.globalCompositeOperation = "lighter";
    back.globalCompositeOperation = "lighter";
    if (!sheet || gain <= 0.004) return;
    const keep = share < 0 ? 0 : share > 1 ? 1 : share;
    // A point's drawn width: its gaussian's core one backing px (`ratio`:
    // the layers' backing px per CSS px).
    const point = 3.6 / Math.max(0.05, scale * ratio);
    const prism = timeline === SKIN_PRISM;
    const large = prism ? Math.ceil(this.large * keep) : Math.floor(this.large * keep);
    const fine = prism ? Math.ceil(this.fine * keep) : Math.floor(this.fine * keep);
    const pose = this.pose;
    const burst = this.burst;
    const lanes = timeline ? 2 : 1;
    let bursts = 0;
    let live = 0;
    // The plates: metal, over the scene, or passing behind the figure
    // (smaller and dimmer there: depth).
    front.globalCompositeOperation = "source-over";
    back.globalCompositeOperation = "source-over";
    const clasps = this.clasps?.current;
    const plate = SHEET.plate;
    const plateDraw = plate / (ROOT3 * PLATE_R);
    // The standard movie has a pair of visible energy streams. Keep the
    // forged chips legible, but let the contact surface show through.
    const plateScale = timeline ? (fineAssembly ? 0.46 : 0.82) : 1;
    for (let i = 0; i < large; i += 1) {
      if (!this.poseAt(pose, i, false, field, timeline, x, now, scale, bounds)) continue;
      live += 1;
      const behind = this.slots[i * SLOT + 7] > 0;
      const context = behind ? back : front;
      const k = pose[6];
      // The forged face is solid metal. Pull its footprint in as it crosses
      // the silhouette to keep the forearm, waist and knee detailing visible.
      const landingScale = clasps ? 1 - 0.16 * smooth(pose[7]) : 1;
      const size = pose[2] * plateScale;
      const weight = prism ? smooth(this.large * keep - i) : 1;
      let width = size * plateDraw * (behind ? CELL_SMALL : 1) * landingScale;
      let alpha = pose[3] * gain * (behind ? 0.62 : 1) * weight;
      if (prism) {
        // Break down into the free facets over the last approach.
        const split = smooth((pose[7] - 0.63) / 0.37);
        width *= 1.25 - 0.83 * split;
        alpha *= 0.85 - 0.55 * split;
        if (this.memo[i * 2 * MEMO] === CELL_SMALL) alpha *= 0.32;
      }
      if (k >= 0) {
        // Taken in: it shrinks into the surface under its own flash (a
        // plate behind the figure has gone under its edge: no flash).
        width *= 1 - 0.22 * smooth(k);
        alpha *= 1 - smooth(k / 0.55);
        if (!behind) {
          const b = bursts * 4;
          burst[b] = pose[0];
          burst[b + 1] = pose[1];
          burst[b + 2] = size * weight;
          burst[b + 3] = k;
          bursts += 1;
        }
      }
      if (alpha <= 0.004) continue;
      context.save();
      context.translate(pose[0], pose[1]);
      context.rotate(pose[4]);
      context.scale(1, pose[5]);
      context.globalAlpha = alpha;
      // The clasp's four forging frames cross-dissolve over the flight (they
      // switched in one frame before, 2026-11-20): the next is laid over
      // the current one as it comes, so the plate never thins between them.
      const forge = clasps ? Math.min(3, Math.max(0, pose[7] * 4 - 0.5)) : 0;
      const frameAt = Math.floor(forge);
      context.drawImage(
        clasps ?? sheet,
        this.slots[i * SLOT + 6] * plate,
        frameAt * plate,
        plate,
        plate,
        -width / 2,
        -width / 2,
        width,
        width,
      );
      const next = smooth(forge - frameAt);
      if (clasps && frameAt < 3 && next > 0.01) {
        context.globalAlpha = alpha * next;
        context.drawImage(
          clasps,
          this.slots[i * SLOT + 6] * plate,
          (frameAt + 1) * plate,
          plate,
          plate,
          -width / 2,
          -width / 2,
          width,
          width,
        );
      }
      context.restore();
    }
    front.globalCompositeOperation = "lighter";
    back.globalCompositeOperation = "lighter";
    // The plates' absorption: the rim's flash, and seven micro-cells that
    // spread onto the skin's own lattice and click out.
    const flashDraw = SHEET.flash / (ROOT3 * FLASH_R);
    const microDraw = SHEET.micro / (ROOT3 * MICRO_R);
    const row = hex * ROOT3;
    for (let n = 0; n < bursts; n += 1) {
      const b = n * 4;
      const bx = burst[b];
      const by = burst[b + 1];
      const size = burst[b + 2];
      const k = burst[b + 3];
      const ring = size * (1 + 0.24 * k) * flashDraw;
      // (A glint, not a flare: the ring, the micro-cells and the specks'
      // own flashes add up on one spot.)
      front.globalAlpha = (prism ? 0.32 * smooth(k / 0.24) : 0.6) * Math.pow(1 - k, 1.5) * gain;
      front.drawImage(
        sheet,
        0,
        plate,
        SHEET.flash,
        SHEET.flash,
        bx - ring / 2,
        by - ring / 2,
        ring,
        ring,
      );
      // The nearest centre of the shader's lattice (its two offset grids).
      const ax = (Math.floor(bx / hex) + 0.5) * hex;
      const ay = (Math.floor(by / row) + 0.5) * row;
      const ox = Math.round(bx / hex) * hex;
      const oy = Math.round(by / row) * row;
      const first = Math.hypot(bx - ax, by - ay) < Math.hypot(bx - ox, by - oy);
      const gx = first ? ax : ox;
      const gy = first ? ay : oy;
      const from = size * 0.36;
      for (let j = 0; j < 7; j += 1) {
        const delay = j ? 0.09 + ((j - 1) % 3) * 0.085 : 0;
        const closure = (k - delay) / (1 - delay);
        const light = smooth(closure / 0.24) * (1 - smooth((closure - 0.46) / 0.54));
        if (light <= 0.01) continue;
        const set = smooth(closure / 0.72);
        // (A point at nanite scale, 2026-11-21: never a visible disc.)
        const width = Math.min((from + (hex - from) * set) * microDraw, point * 1.4);
        const ux = SOCKET_X[j];
        const uy = SOCKET_Y[j];
        const mx = bx + ux * from + (gx + ux * hex - (bx + ux * from)) * set;
        const my = by + uy * from + (gy + uy * hex - (by + uy * from)) * set;
        front.globalAlpha = 0.62 * light * gain;
        front.drawImage(
          sheet,
          SHEET.flash,
          plate,
          SHEET.micro,
          SHEET.micro,
          mx - width / 2,
          my - width / 2,
          width,
          width,
        );
      }
    }
    // One sprite per slot: a group of grains on the way in, a single speck on retract.
    const speck = SHEET.speck;
    const speckDraw = speck / (ROOT3 * SPECK_R);
    const sixth = Math.PI / 3;
    const speckColumn = timeline ? SPECK_GRAIN_X : 0;

    for (let n = 0; n < fine; n += 1) {
      const i = this.large + n;
      const o = i * SLOT;
      const context = this.slots[o + 7] ? back : front;
      for (let lane = 0; lane < lanes; lane += 1) {
        if (!this.poseAt(pose, i, lane === 1, field, timeline, x, now, scale, bounds)) continue;
        live += 1;
        const k = pose[6];
        let size = pose[2];
        const weight = prism ? smooth(this.fine * keep - n) : 1;
        let alpha = pose[3] * gain * weight;
        if (prism && lane === 0 && this.memo[i * 2 * MEMO] === CELL_SMALL) alpha *= 0.43;
        if (k >= 0) {
          const ring = hex * (1.1 + 0.9 * k) * flashDraw * (timeline ? 0.72 : 1);
          context.globalAlpha = (prism ? 0.3 * smooth(k / 0.23) : timeline ? 0.32 : 0.45) * (1 - k) * (1 - k) * gain * weight;
          context.drawImage(
            sheet,
            0,
            plate,
            SHEET.flash,
            SHEET.flash,
            pose[0] - ring / 2,
            pose[1] - ring / 2,
            ring,
            ring,
          );
          const socket = timeline ? Math.min(size, hex * 0.48) : hex;
          size += (socket - size) * smooth(k);
          alpha *= 1 - k;
        }
        const turn = pose[4] - Math.floor(pose[4] / sixth) * sixth;
        // A point, not a chip (nano pass, 2026-11-21): the gaussian's core
        // is a backing pixel across whatever the speck's size, its light
        // spread thinner (more of them read as a haze, none as a dot).
        const width = Math.min(size * speckDraw, point);
        context.globalAlpha = alpha * 0.7;
        context.drawImage(
          sheet,
          speckColumn + Math.min(SHEET.turns - 1, Math.floor((turn / sixth) * SHEET.turns)) * speck,
          plate + SHEET.flash + this.slots[o + 6] * speck,
          speck,
          speck,
          pose[0] - width / 2,
          pose[1] - width / 2,
          width,
          width,
        );
      }
    }
    back.globalAlpha = 1;
    front.globalAlpha = 1;
    this.live = live;
  }
}

/* ---------------- the shader ---------------- */

const VERTEX = `attribute vec2 aPosition;
varying vec2 vUv;
void main() {
  vUv = vec2(aPosition.x * 0.5 + 0.5, 0.5 - aPosition.y * 0.5);
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

/** The grain sheet's side, texels (a power of two: WebGL 1 repeats and
 * mipmaps only those). One texel is drawn one backing px across. */
export const GRAIN_SIZE = 256;
/** Grain texels per band of the front along the flow, per backing px of the
 * figure (the streaks' length: a band is ~60 figure px, so ~6 px long). */
const GRAIN_ALONG = 10;
/** Grain texels the streaks drift per band the front advances (~0.2 a
 * frame at the entry's pace: a slow creep, never a boil). */
const GRAIN_DRIFT = 0.8;

/** The nanites' grain, baked once a renderer: white noise with every mip's
 * mean at one half (generateMipmap box-filters it), so a lookup finer than
 * a pixel resolves to the flat mean rather than to aliasing. Seeded: the
 * same sheet every time. */
export function buildSkinGrain(size = GRAIN_SIZE) {
  const data = new Uint8Array(size * size);
  let seed = 0x2f6e2b1;
  for (let i = 0; i < data.length; i += 1) {
    // xorshift32: cheap, and the same on every device.
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    data[i] = (seed >>> 0) % 256;
  }
  return data;
}

const FRAGMENT = `#ifdef DERIV
#extension GL_OES_standard_derivatives : enable
#endif
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 vUv;
uniform sampler2D uArt;
uniform sampler2D uField;
uniform sampler2D uBase;
uniform vec3 uFront; // body front, head front, visor band depth
uniform vec2 uLit;
uniform vec4 uGlow;
uniform vec4 uEyes;
uniform vec3 uCore;
uniform vec2 uFigure;
uniform vec2 uCell;
uniform float uTime;
uniform float uAlpha;
uniform float uBase01;
#ifndef SEAT
uniform float uAssemblyMask; // The saga's opposing visor fronts, or -1.
#endif
// One backing pixel, in figure px: every edge below is drawn this soft and
// no softer, so the finer lattice stays sub-pixel smooth at any DPR.
uniform float uPx;
// The nanites' grain (nano pass, 2026-11-21): a tileable white-noise sheet
// baked once (buildSkinGrain), REPEAT and mipmapped. One texel is one
// backing pixel, so the finest structure anywhere is a pixel; wherever the
// backing store is coarser than that (the governor), the mips average it to
// its mean and it fades out instead of aliasing into moire.
uniform sampler2D uGrain;
#ifdef SEAT
// The entry's seat (rexonance-entry-seat.ts): when each plate's texel is
// let go to set, and the call's clock now and a lag ago, in the map's
// units; z is one band of the material in those units, w the gate.
uniform sampler2D uSeatMap;
uniform vec4 uSeat;
#endif
const float BAND = ${SKIN_BAND.toFixed(3)};
const vec3 ICE = vec3(0.59, 0.925, 1.0);
const vec3 PINK = vec3(1.0, 0.56, 0.85);
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
// Smooth value noise (nanosuit pass, 2026-11-20): the lip's grain was a
// hash of square blocks, which read as pixels at the front.
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// The armour's emitters: its ice and pink light (never its gold).
float emitter(vec3 c) {
  float hi = max(c.r, max(c.g, c.b));
  float lo = min(c.r, min(c.g, c.b));
  float sat = hi - lo;
  float gold = step(c.b, c.g) * step(c.g, c.r);
  return smoothstep(0.16, 0.42, sat) * (1.0 - gold) * smoothstep(0.3, 0.6, hi);
}
// The armour with its lights held: they stand cold and dim.
vec3 held(vec3 c, float lit) {
  vec3 cold = vec3(luma(c)) * vec3(0.5, 0.56, 0.66);
  return mix(c, cold, lit * 0.86);
}
// The fourth channel stores the measured arrival field for the standard
// movie. Read the same field for normals, grain, lamps and moving contours.
float arrivalAt(vec2 uv) {
  vec4 field = texture2D(uField, uv);
#ifndef SEAT
  if (uAssemblyMask >= 0.0) return field.a;
#endif
  return field.r;
}
void main() {
  vec4 base = uBase01 > 0.0 ? texture2D(uBase, vUv) * uBase01 : vec4(0.0);
  vec4 art = texture2D(uArt, vUv);
  vec4 fld = texture2D(uField, vUv);
  // Blue: the head from 224 up (its dilated edge and itself), the body below.
  float crown = step(0.69, fld.b);
  float front = mix(uFront.x, uFront.y, crown);
  float visor = crown * smoothstep(${FACE_FROM.toFixed(2)}, 0.82, fld.r);
#ifndef SEAT
  float assembly = step(0.0, uAssemblyMask);
  fld.r = mix(fld.r, fld.a, assembly);
#endif
  float band = mix(BAND, uFront.z, visor);
  // Paired streams wrap up over the cheekbones and knit together on the
  // bridge. Anchor the lamellae to the artwork so scrubbing retraces them.
  vec2 face = (vUv - 0.5 * (uEyes.xy + uEyes.zw)) / max(uEyes.zw - uEyes.xy, vec2(0.001));
  float cheek = abs(face.x);
  float arc = face.y - 0.58 * cheek + 0.56 * cheek * cheek;
  float ridge = 0.5 + 0.5 * cos(arc * 48.0);
  float growth = visor * (1.0 - smoothstep(0.02, BAND, uFront.z));
  float lead = growth * (0.026 * ridge + 0.018 * smoothstep(0.02, 0.45, cheek));
  float a = (front - fld.r + lead) / band;
#ifndef SEAT
  // During the standard scroll conversion, make the two precise contact
  // lines advance together. The field still grows the crest, neck and jaw;
  // only inside the faceplate does absolute distance from the seam take over.
  if (assembly > 0.0) {
    // Extend the V across the jaw plate too. Cropping this at the atlas
    // visor rectangle leaves a horizontal ledge under the cheeks.
    float faceplate = crown * (1.0 - smoothstep(0.48, 0.67, cheek))
      * smoothstep(-0.66, -0.47, face.y) * (1.0 - smoothstep(0.39, 0.64, face.y));
    // Seal the low V first, then carry the join up the bridge.
    float contact = clamp(0.755 - 0.96 * cheek - 0.96 * face.y - 0.02 * ridge, 0.05, 0.99);
    float seam = 26.0 * (uAssemblyMask - contact);
    a = mix(a, seam, faceplate);
  }
#endif
#ifdef SEAT
  // A held plate stays liquid nanite metal under the front until its own
  // fit; from there its bands run on the call's clock, seam first. Where
  // the front has not come yet (the boots), the plate grows from its seam
  // on that clock by itself: a lip of its own runs across it.
  float seatAt = texture2D(uSeatMap, vUv).r;
  float gated = (1.0 - crown) * step(0.002, seatAt);
  float seated = (uSeat.x - seatAt) / uSeat.z;
  a = mix(a, max(min(a, uSeat.w + max(seated, 0.0)), seated * 1.6), gated);
#endif
  vec2 p = vUv * uFigure;
  // Nanomachine scale (nano pass, 2026-11-21; owner: 「実際のナノマシンと
  // 同程度の大きさに」). A real nanite is ~100 nm, far below a pixel, so no
  // unit is ever drawn: only the collective, a wetting liquid-metal sheet.
  // Its contact line is fractal: two smooth octaves for the macro fingering
  // (figure px, so it is the same shape at any size) and two from the grain
  // sheet at 3 and 1 backing px, the smallest structure a screen can show.
  // Every grain lookup sits above the early returns below: the mip level is
  // chosen from the quad's derivatives, undefined once a neighbour returns.
  vec2 gp = p / uPx;
  float o1 = texture2D(uGrain, gp * (1.0 / (3.0 * ${GRAIN_SIZE}.0)) + vec2(0.53, 0.19)).r - 0.5;
  float o0 = texture2D(uGrain, gp * (1.0 / ${GRAIN_SIZE}.0) + vec2(0.11, 0.71)).r - 0.5;
  // The sheen's streaks: stretched along the flow and carried with it. Their
  // along-flow coordinate is the field itself (so they bend with the flow),
  // drifting with the front at a tenth of a texel or so a frame: the
  // deposited sheet creeps, it never races at the lip's own speed (that
  // shifted the grain several texels a frame and boiled). Closed-form in
  // the front, so a scrub retraces it; across the flow,
  // three fixed orientations (0, 60, 120 degrees), blended below by how
  // close each lies to the flow's normal. (A lookup rotated per pixel by the
  // flow would break the mip selection wherever the flow turns.)
  float along = (${GRAIN_DRIFT.toFixed(1)} * front - ${GRAIN_ALONG.toFixed(1)} / uPx * fld.r) / band;
  float s0 = texture2D(uGrain, vec2(along, gp.y) * (1.0 / ${GRAIN_SIZE}.0) + vec2(0.37, 0.0)).r;
  float s1 = texture2D(uGrain, vec2(along, dot(gp, vec2(-0.8660254, 0.5))) * (1.0 / ${GRAIN_SIZE}.0) + vec2(0.0, 0.41)).r;
  float s2 = texture2D(uGrain, vec2(along, dot(gp, vec2(0.8660254, 0.5))) * (1.0 / ${GRAIN_SIZE}.0) + vec2(0.29, 0.83)).r;
  float finger = 0.2 * (vnoise(p * 0.045) - 0.5) + 0.13 * (vnoise(p * 0.12 + 7.3) - 0.5)
    + 0.09 * o1 + 0.06 * o0;
  float deposit = a + finger * (1.0 - smoothstep(0.5, 1.8, a));
#ifndef SEAT
  // Two families of intersecting bevels, registered in figure space.
  // The diamond's tip wets first. Neighbouring facets close at slightly
  // different depths, without changing topology as resolution changes.
  vec2 diamond = vec2(p.x / 14.5, p.y / 24.0);
  vec2 axes = vec2(diamond.x + diamond.y, diamond.x - diamond.y);
  vec2 facet = fract(axes) - 0.5;
  float edge = 0.5 - max(abs(facet.x), abs(facet.y));
  float footprint = clamp(uPx * 0.0805, 0.024, 0.37);
  float joint = 1.0 - smoothstep(0.015, 0.04 + footprint, edge);
  float prism = assembly * (1.0 - visor);
  float rank = hash(floor(axes));
  deposit += prism * (0.36 * (rank - 0.5) + 0.23 * (edge - 0.2))
    * (1.0 - smoothstep(0.0, 1.3, a));
#endif
  // How far one backing pixel moves the deposit: the lip is never sharper
  // than that (a sub-pixel front, not a stair of texels).
#ifdef DERIV
  float dw = clamp(fwidth(deposit), 0.0, 0.5);
#else
  float dw = 0.0;
#endif
  // The ripples' footprint, taken here too: derivatives are undefined once
  // a neighbouring fragment of the quad has returned (the early outs below),
  // which on some mobile GPUs speckles the lip along the silhouette.
#ifdef DERIV
  float aw = fwidth(a);
#else
  float aw = 0.0;
#endif
  if (art.a < 0.004 || a < -0.6) {
    gl_FragColor = base * uAlpha;
    return;
  }
  vec3 colour = art.rgb / max(art.a, 0.001);
  float light = luma(colour);
  // The emitters: each lights once the shell over it has been whole a
  // moment (the lagged front, the bands behind it), with a bloom that
  // settles; the reactor's as soon as its cells set (the trigger); the
  // eyes' on their own gain (growing: the scene lights them, last).
  float glowing = emitter(colour);
  float since = (mix(uLit.x, uLit.y, crown) - fld.r) / BAND - ${SKIN_BANDS.toFixed(1)};
#ifdef SEAT
  float seatLit = (uSeat.y - seatAt) / uSeat.z;
  float flowLit = since + ${SKIN_BANDS.toFixed(1)};
  since = mix(since, max(min(flowLit, uSeat.w + max(seatLit, 0.0)), seatLit * 1.6) - ${SKIN_BANDS.toFixed(1)}, gated);
#endif
  float eyes = step(uEyes.x, vUv.x) * step(vUv.x, uEyes.z) * step(uEyes.y, vUv.y) * step(vUv.y, uEyes.w);
  float lamp = smoothstep(0.0, 0.6, since);
  float gain = mix(uGlow.y, uGlow.z, eyes);
  float disc = (1.0 - smoothstep(uCore.z * 0.8, uCore.z, distance(p, uCore.xy))) * (1.0 - crown);
  float lit = max(lamp * gain * (1.0 - disc), disc * smoothstep(1.0, 2.5, a) * min(uGlow.w, 1.0));
  float bloom = lamp * gain * (1.0 - smoothstep(0.6, 3.2, since)) * 0.35 + disc * max(uGlow.w - 1.0, 0.0);
  vec3 lamps = colour * glowing * (1.0 + bloom);
  vec3 armour = held(colour, glowing * (1.0 - lit)) + colour * glowing * bloom * lit;
  // The flow's direction: the field's gradient.
  vec2 g = vec2(
    arrivalAt(vUv + vec2(uCell.x, 0.0)) - arrivalAt(vUv - vec2(uCell.x, 0.0)),
    arrivalAt(vUv + vec2(0.0, uCell.y)) - arrivalAt(vUv - vec2(0.0, uCell.y)));
  vec2 flow = length(g) > 0.0005 ? normalize(g) : vec2(0.0, 1.0);
  // Settling is collective (no cell, no socket): a slow density wave
  // decides where the sheet sets first, two smooth octaves in figure px.
  float threshold = clamp(0.62 * vnoise(p * 0.055 + 3.7) + 0.38 * vnoise(p * 0.15 + 11.1), 0.0, 1.0);
  if (deposit < -dw) {
    // The lip's shadow, just ahead of it.
    float shade = smoothstep(-0.4, 0.0, deposit);
    gl_FragColor = vec4(base.rgb * (1.0 - 0.5 * shade * art.a), max(base.a, 0.42 * shade * art.a)) * uAlpha;
    return;
  }
  // Liquid chrome: a raised bead, lit from the upper left, with the room's
  // reflection sliding over it.
  float bead = cos(clamp(deposit, 0.0, 1.0) * 3.14159);
  float facing = 0.5 + 0.5 * bead * dot(flow, normalize(vec2(-0.5, -0.8)));
#ifdef SEAT
  float room = 0.5 + 0.5 * sin(p.y * 0.11 + p.x * 0.05 + uTime * 2.6 + fld.r * 40.0);
#else
  // Two soft reflections wrap over the wet scroll shell. Their position
  // belongs to the playhead, including when a reader retraces the build.
  float reflection = dot(p, vec2(0.018, 0.031)) + 3.4 * dot(flow, vec2(0.76, -0.65))
    + fld.r * 12.0 - front * 15.0;
  float room = smoothstep(-0.76, 0.82, sin(reflection));
#endif
  // Capillary ripples parallel to the lip, locked to the distance behind it
  // (closed-form: they ride with the front forward and back), dying out as
  // the sheet thickens and wherever they would be finer than a pixel.
  float wave = 0.5 + 0.5 * cos(a * 7.5 - 1.2);
#ifdef DERIV
  float rippleAa = 1.0 - smoothstep(0.35, 0.9, aw * 7.5);
#else
  float rippleAa = 0.0;
#endif
  float ripple = (wave - 0.5) * (1.0 - smoothstep(0.2, 1.4, a)) * smoothstep(0.0, 0.25, a) * rippleAa;
  facing = clamp(facing + 0.42 * ripple, 0.0, 1.0);
  vec3 chrome = mix(vec3(0.085, 0.095, 0.115), vec3(0.6, 0.64, 0.68), facing * (0.55 + 0.45 * room));
#ifndef SEAT
  // A cool outer lip and bronze underside separate liquid matter from the
  // paint it is about to become. Leave the protected lights on their clock.
  float shellMaterial = (1.0 - disc) * (1.0 - eyes) * (1.0 - glowing);
  vec3 reflectionTint = mix(vec3(0.62, 0.78, 0.96), vec3(1.16, 0.95, 0.72), room);
  chrome = mix(chrome, chrome * reflectionTint, shellMaterial);
#endif
  chrome = mix(chrome, chrome * (0.6 + 0.9 * light), 0.5);
  // The sheen: the swarm's own grain, a pixel across and streaked along
  // the flow (the three orientations' samples, each weighted by how close
  // its across-axis lies to the flow's normal), with the 1 px grain over
  // it. Low amplitude (a sheen, never a sparkle) and gone as the sheet sets.
  float w0 = pow(abs(flow.x), 6.0);
  float w1 = pow(abs(dot(flow, vec2(0.5, 0.8660254))), 6.0);
  float w2 = pow(abs(dot(flow, vec2(-0.5, 0.8660254))), 6.0);
  float streak = (s0 * w0 + s1 * w1 + s2 * w2) / max(w0 + w1 + w2, 0.0001) - 0.5;
  float grain = 0.7 * streak + 0.3 * o0;
  float settle = 1.0 - smoothstep(2.6, 4.9, a);
  // Thickness waves: density travelling back from the lip, locked to the
  // distance behind it (closed-form), broad as the collective is.
  float swell = 0.5 + 0.5 * cos(a * 3.1 - 0.6 + 2.4 * (vnoise(p * 0.03) - 0.5));
  vec3 fibre = mix(vec3(0.1, 0.11, 0.13), vec3(light) * vec3(0.8, 0.87, 0.95), 0.42) * (0.86 + 0.18 * swell);
  fibre += ICE * 0.1 * fld.g;
  vec3 metal = mix(chrome, fibre, smoothstep(0.8, 1.5, a));
  metal *= 1.0 + 0.3 * grain * settle;
#ifndef SEAT
  if (assembly > 0.0) {
    // The contact lip separates into warm liquid metal, a cooler, scored
    // substrate and the original plate. The existing etched veins carry
    // the highest part of that profile, so it follows each painted facet.
    float contactMetal = (1.0 - crown) * (1.0 - disc)
      * smoothstep(0.42, 0.86, a) * (1.0 - smoothstep(2.65, 4.2, a));
    float hot = smoothstep(0.06, 0.36, colour.r - colour.b);
    float seamLight = fld.g * (0.32 + 0.39 * facing);
    vec3 temper = mix(vec3(0.55, 0.75, 0.90), vec3(1.0, 0.63, 0.33), 0.27 + 0.67 * hot);
    metal *= 1.0 - contactMetal * (0.35 - 0.28 * facing);
    metal += temper * contactMetal * (seamLight + 0.16 * facing + 0.19 * grain);
  }
#endif
  // Setting: the sheet takes the art's colour continuously where the
  // density wave reaches it (no unit pops in), the 1 px grain fading last.
  float k = (a - 2.4) / 2.5;
  float age = (k - threshold * 0.82) / 0.18;
#ifndef SEAT
  if (assembly > 0.0) {
    // Reference: the bright diamond scaffold precedes colour by 44/648
    // of the shot. A short bevel glides across each plate as it locks.
    float bevel = (facet.x > facet.y ? facet.x : -facet.y);
    float frost = 0.24 + 0.76 * light + 0.12 * facing + 0.2 * bevel + 0.08 * (rank - 0.5);
    float openGrid = 1.0 - smoothstep(0.16, 1.15, a);
    vec3 silver = vec3(0.91, 0.955, 1.05) * frost;
    vec3 iridescence = mix(ICE, PINK, smoothstep(-0.9, 0.9,
      sin(0.027 * p.x + 0.009 * p.y + rank * 1.55)));
    silver *= mix(vec3(1.0), iridescence, 0.75 * openGrid);
    silver += joint * (0.062 + 0.49 * openGrid) * mix(vec3(1.0), iridescence, 0.5);
    silver += 0.26 * fld.g * iridescence;
    metal = mix(metal, silver, prism * (0.95 - 0.2 * disc));
    float seatTime = 2.93 + 0.36 * (threshold - 0.5) + 0.28 * (rank - 0.5);
    age = mix(age, (a - seatTime) * 0.84 + 0.54, prism);
  }
#endif
  float solid = smoothstep(0.0, 0.6, age);
  float paint = smoothstep(0.0, 1.0, age);
  // A faint ice glint as each region sets (it swells and decays; area, not
  // a flash: a tenth of the old click's).
  vec3 celled = mix(metal, armour, paint);
  celled += (0.12 * smoothstep(0.0, 0.3, age) * exp(-max(age - 0.15, 0.0) * 2.4)) * mix(vec3(0.8, 0.9, 1.0), armour, 0.4);
  celled *= 1.0 + 0.16 * grain * (1.0 - paint);
  vec3 outc = mix(metal, celled, solid);
  // Narrow interlocking metal ribs give way to the original painted shell
  // immediately behind the travelling edge.
  float wet = growth * (1.0 - smoothstep(0.8, 3.3, a));
  vec3 film = mix(armour * 0.52, chrome, 0.32) + vec3(0.58, 0.67, 0.76) * pow(ridge, 7.0);
  outc = mix(outc, film, wet * 0.88);
#ifndef SEAT
  if (assembly > 0.0 && crown > 0.0) {
    // The reference holds the joined helmet in blue steel as the horns
    // extend. Gold and the pink V travel up from the chin only after lock.
    float height = clamp((0.235 - vUv.y) * 4.7, 0.0, 1.0);
    float settleAt = 0.77 + 0.16 * height + 0.08 * visor;
    float finish = smoothstep(settleAt, settleAt + 0.22, uFront.y);
    vec3 steel = vec3(0.055, 0.102, 0.19) + vec3(0.64, 0.77, 0.97) * light;
    steel += 0.17 * fld.g * ICE;
    outc = mix(outc, steel, (1.0 - finish) * smoothstep(0.25, 1.4, a));
  }
#endif
  // The panel lines draw in as the cells set, light, and cool.
  float glow = smoothstep(3.0, 4.2, a) * (1.0 - smoothstep(4.8, 7.5, a));
  if (glow > 0.01) {
    vec2 e = 1.2 / uFigure;
    float lx = luma(texture2D(uArt, vUv + vec2(e.x, 0.0)).rgb) - luma(texture2D(uArt, vUv - vec2(e.x, 0.0)).rgb);
    float ly = luma(texture2D(uArt, vUv + vec2(0.0, e.y)).rgb) - luma(texture2D(uArt, vUv - vec2(0.0, e.y)).rgb);
    float line = smoothstep(0.1, 0.42, length(vec2(lx, ly)));
#ifndef SEAT
    // A moving bevel picks up the actual folds of each scroll plate. One
    // side of the fold catches the flow, the recessed side stays gunmetal.
    // Keep the core and both emitters under their own lighting timeline.
    float bevel = dot(vec2(lx, ly), vec2(-0.56, -0.83));
    float seating = glow * (1.0 - disc) * (1.0 - eyes) * (1.0 - glowing);
    outc *= 1.0 - 0.52 * seating * smoothstep(0.02, 0.29, -bevel);
    outc += mix(vec3(0.57, 0.72, 0.82), colour, 0.38)
      * seating * smoothstep(0.02, 0.34, bevel) * 0.78;
    outc += ICE * line * glow * 0.36;
#else
    outc += mix(ICE, vec3(1.0), 0.35) * line * glow * 0.75;
#endif
  }
  // The lip: white-hot at the very edge.
  float lip = 1.0 - smoothstep(0.0, 0.18 + dw, deposit);
  float forming = 1.0 - step(BAND, uFront.z);
  // (Its grain is the swarm's: a pixel across, never a blotch.)
  float lipGrain = clamp(0.5 + 1.2 * mix(o1, o0, 0.5), 0.0, 1.0);
  float lipShine = mix(0.95, mix(0.76, 1.04, lipGrain), forming);
  vec3 lipTone = vec3(0.91, 0.95, 1.0);
#ifndef SEAT
  lipTone = mix(lipTone, vec3(1.0, 0.78, 0.48),
    assembly * (1.0 - crown) * (1.0 - disc) * (0.21 + 0.46 * fld.g));
#endif
  outc += lipTone * lip * lipShine;
  outc += mix(ICE, PINK, lipGrain) * lip * 0.22;
  // The veins, bright while liquid.
  outc += vec3(0.8, 0.9, 1.0) * fld.g * (1.0 - smoothstep(0.3, 1.6, a)) * 0.5;
  float alpha = art.a * smoothstep(-dw, 0.08 + dw, deposit);
#ifndef SEAT
  // Keep the registered undersuit visible through the first few rows.
  alpha *= 1.0 - prism * (1.0 - joint) * 0.65 * (1.0 - smoothstep(0.05, 1.18, a));
#endif
  // The lip's shadow carries on under the thinnest metal, so the front has
  // no seam where the shadow branch above hands over.
  float under = (1.0 - smoothstep(-dw, 0.1 + dw, deposit)) * art.a;
  base = vec4(base.rgb * (1.0 - 0.5 * under), max(base.a, 0.42 * under));
  // Once the armour has faded: the lit emitters alone, over the scene's own.
  float lone = art.a * glowing * lit * step(${SKIN_BANDS.toFixed(1)}, a) * uGlow.x * (1.0 - uAlpha);
  gl_FragColor = vec4(outc * alpha + base.rgb * (1.0 - alpha), alpha + base.a * (1.0 - alpha)) * uAlpha
    + vec4(lamps * lone, lone);
}`;

export type SkinSources = {
  /** The finished figure, what stands under it (the scroll scene), and the
   * field's picture and size. */
  art: TexImageSource;
  base: TexImageSource | null;
  field: TexImageSource;
  prism?: Uint8Array;
  fieldSize: readonly [number, number];
  /** The eyes' box (x0, y0, x1, y1), and the reactor's centre and radius,
   * in figure px. */
  eyes: readonly [number, number, number, number];
  reactor: readonly [number, number, number];
  /** The entry's seat map (rexonance-entry-seat.ts): one byte a texel, the
   * clock value its plate is let go to set at over `scale`; with it the
   * program compiles its SEAT block. The scroll scene passes none. */
  seat?: { data: Uint8Array; width: number; height: number } | null;
};

/** The skin's canvas. Null where WebGL is not to be had. */
export class SkinRenderer {
  private gl: WebGLRenderingContext;
  private canvas: HTMLCanvasElement;
  private program: WebGLProgram;
  private textures: WebGLTexture[] = [];
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private figure: readonly [number, number];
  private hasBase: boolean;
  private scale = 1;
  private seated = false;
  lost = false;
  private onLost: (event: Event) => void;

  static create(
    canvas: HTMLCanvasElement,
    sources: SkinSources,
    figure: readonly [number, number],
  ) {
    try {
      const gl = canvas.getContext("webgl", {
        alpha: true,
        premultipliedAlpha: true,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: "low-power",
      });
      if (!gl) return null;
      return new SkinRenderer(canvas, gl, sources, figure);
    } catch {
      return null;
    }
  }

  private constructor(
    canvas: HTMLCanvasElement,
    gl: WebGLRenderingContext,
    sources: SkinSources,
    figure: readonly [number, number],
  ) {
    this.canvas = canvas;
    this.gl = gl;
    this.figure = figure;
    this.hasBase = Boolean(sources.base);
    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type);
      if (!shader) throw new Error("shader");
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
        throw new Error(gl.getShaderInfoLog(shader) ?? "compile");
      return shader;
    };
    const program = gl.createProgram();
    if (!program) throw new Error("program");
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
    const seat = sources.seat ?? null;
    this.seated = Boolean(seat);
    // Screen-space derivatives antialias the front and the ripples by the
    // pixel's own footprint; without them the ripples stay off.
    const deriv = Boolean(gl.getExtension("OES_standard_derivatives"));
    gl.attachShader(
      program,
      compile(
        gl.FRAGMENT_SHADER,
        `${deriv ? "#define DERIV\n" : ""}${seat ? "#define SEAT\n" : ""}${FRAGMENT}`,
      ),
    );
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(program) ?? "link");
    this.program = program;
    gl.useProgram(program);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, "aPosition");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    for (const name of [
      "uArt",
      "uField",
      "uBase",
      "uFront",
      "uLit",
      "uGlow",
      "uEyes",
      "uCore",
      "uFigure",
      "uCell",
      "uTime",
      "uAlpha",
      "uBase01",
      "uAssemblyMask",
      "uGrain",
      "uPx",
      "uSeatMap",
      "uSeat",
    ])
      this.uniforms[name] = gl.getUniformLocation(program, name);
    const texture = (unit: number, premultiply: boolean, upload: () => void) => {
      const made = gl.createTexture();
      if (!made) throw new Error("texture");
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, made);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply ? 1 : 0);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      upload();
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.textures.push(made);
    };
    texture(0, true, () =>
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sources.art),
    );
    texture(1, false, () => {
      // Upload the four independent channels as bytes, never as premultiplied RGBA.
      if (sources.prism) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, sources.fieldSize[0], sources.fieldSize[1],
          0, gl.RGBA, gl.UNSIGNED_BYTE, sources.prism);
      } else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sources.field);
    });
    const base = sources.base;
    if (base)
      texture(2, true, () =>
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, base),
      );
    if (seat) {
      texture(3, false, () => {
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.LUMINANCE,
          seat.width,
          seat.height,
          0,
          gl.LUMINANCE,
          gl.UNSIGNED_BYTE,
          seat.data,
        );
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      });
      // A plate's edge is its own: never a blend of two plates' fits.
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.uniform1i(this.uniforms.uSeatMap, 3);
      // (The caller sets the clock before every render: seat().)
      gl.uniform4f(this.uniforms.uSeat, 0, 0, 1, 0);
    }
    {
      // The grain (unit 4): repeated, and mipmapped so its octaves fade to
      // their mean below a pixel instead of shimmering. Built once a mount.
      const grain = gl.createTexture();
      if (!grain) throw new Error("texture");
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, grain);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.LUMINANCE,
        GRAIN_SIZE,
        GRAIN_SIZE,
        0,
        gl.LUMINANCE,
        gl.UNSIGNED_BYTE,
        buildSkinGrain(),
      );
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.generateMipmap(gl.TEXTURE_2D);
      this.textures.push(grain);
      gl.uniform1i(this.uniforms.uGrain, 4);
    }
    gl.uniform1i(this.uniforms.uArt, 0);
    gl.uniform1i(this.uniforms.uField, 1);
    gl.uniform1i(this.uniforms.uBase, base ? 2 : 0);
    gl.uniform2f(this.uniforms.uFigure, figure[0], figure[1]);
    gl.uniform2f(this.uniforms.uCell, 1 / sources.fieldSize[0], 1 / sources.fieldSize[1]);
    gl.uniform4f(
      this.uniforms.uEyes,
      sources.eyes[0] / figure[0],
      sources.eyes[1] / figure[1],
      sources.eyes[2] / figure[0],
      sources.eyes[3] / figure[1],
    );
    gl.uniform3f(this.uniforms.uCore, sources.reactor[0], sources.reactor[1], sources.reactor[2]);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    this.onLost = (event) => {
      event.preventDefault();
      this.lost = true;
    };
    canvas.addEventListener("webglcontextlost", this.onLost);
  }

  /** The backing store for a box of CSS px: the device's ratio up to
   * `maxRatio`, never past the art's own pixels, times the governor's
   * `quality` (1, or less when frames run long). */
  resize(cssWidth: number, cssHeight: number, ratio: number, maxRatio: number, quality = 1) {
    const k = Math.min(Math.min(ratio, maxRatio), this.figure[0] / Math.max(1, cssWidth)) * quality;
    const width = Math.max(1, Math.round(cssWidth * k));
    const height = Math.max(1, Math.round(cssHeight * k));
    this.scale = width / this.figure[0];
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
  }

  /** Landing pitch of absorbed motes in figure px, independent of the
   * larger optical facets on the standard scroll armour. */
  get hex() {
    return Math.max(6, 3.5 / Math.max(0.1, this.scale));
  }

  /** The entry's seat clock: now and the emitters' lag ago, one band of the
   * material, all in the map's units (a byte of 255 is 1), and the gate a
   * held plate waits at. Nothing where the program has no SEAT block. */
  seat(now: number, lit: number, unit: number, gate: number) {
    if (this.lost || !this.seated) return;
    this.gl.uniform4f(this.uniforms.uSeat, now, lit, unit, gate);
  }

  render(frame: SkinFrame, seconds: number, base01: number, assemblyMask = -1) {
    const gl = this.gl;
    if (this.lost) return;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    if (!frame.on || (frame.alpha <= 0.002 && frame.glow <= 0.002)) {
      gl.clear(gl.COLOR_BUFFER_BIT);
      return;
    }
    gl.uniform3f(
      this.uniforms.uFront,
      frame.body,
      frame.head,
      frame.flow > 0 ? SKIN_FACE_BAND : SKIN_BAND,
    );
    gl.uniform2f(this.uniforms.uLit, frame.litBody, frame.litHead);
    gl.uniform4f(this.uniforms.uGlow, frame.glow, frame.lights, frame.eyes, frame.reactor);
    gl.uniform1f(this.uniforms.uTime, seconds % 1000);
    gl.uniform1f(this.uniforms.uAlpha, frame.alpha);
    gl.uniform1f(this.uniforms.uBase01, this.hasBase ? base01 : 0);
    if (!this.seated) gl.uniform1f(this.uniforms.uAssemblyMask, assemblyMask);
    gl.uniform1f(this.uniforms.uPx, 1 / Math.max(0.05, this.scale));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  clear() {
    if (this.lost) return;
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    this.gl.clear(this.gl.COLOR_BUFFER_BIT);
  }

  dispose() {
    this.canvas.removeEventListener("webglcontextlost", this.onLost);
    const gl = this.gl;
    for (const texture of this.textures) gl.deleteTexture(texture);
    this.textures = [];
    gl.deleteProgram(this.program);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    this.canvas.width = 0;
    this.canvas.height = 0;
  }
}
