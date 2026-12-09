/* REXONANCE ULTRA's increase (owner, 2026-12-09: 「…普通のレクソナンスサーガを
   基準にナノマシンを途中から増量し…」). From partway through the standard
   suit-up more nanites flow in: fine points (the nanites' own grain, in the
   standard swarm's silver with a hint of ULTRA's violet and cyan; never a
   plate, a square or confetti) taken in from the air round the figure in a
   few steady currents, curving in along arcs to land on the body and the
   reactor, where they are absorbed with a flare. Each point trails a short
   wake of two fainter points along its own flight, so the currents read as
   flows; they are densest at the silhouette and thin out away from it, and
   come from above and beside the figure, never from under it (the HUD sits
   there). Their number grows with the increase's gain; the body never moves.

   One renderer serves the scroll's surge layer (rexonance-suit-surge.tsx, on
   its front canvas, in figure px) and the selected entry's direct renderer
   (rexonance-direct-assembly.js). Each point's flight is a closed form of
   the clock (its cycle picks its landing), so nothing is simulated; its
   seeds are made once, and a frame allocates nothing. */

/** The scroll's increase (assembly progress): the swarm flows in, holds
 * while the armour grows, and tapers off before the armour closes. The
 * HUD's count for ULTRA follows it (ultraInrushHud). */
export const ULTRA_INRUSH = Object.freeze({
  scroll: Object.freeze({ in: Object.freeze([0.38, 0.47]), out: Object.freeze([0.66, 0.8]) }),
  /** The selected entry's (its own 0 → 1 clock). */
  entry: Object.freeze({ in: Object.freeze([0.14, 0.24]), out: Object.freeze([0.4, 0.5]) }),
  /** A flight's length (seconds), shortest to longest. */
  flight: Object.freeze([1.1, 2]),
  /** The currents: the directions they come from (radians, y down: above
   * and beside the figure only) and their swirl (each bends its arcs one
   * way). */
  currents: Object.freeze([
    Object.freeze([-2.62, 0.5]),
    Object.freeze([-2.0, -0.42]),
    Object.freeze([-1.57, 0.36]),
    Object.freeze([-1.14, -0.44]),
    Object.freeze([-0.52, 0.5]),
    Object.freeze([-3.0, -0.3]),
    Object.freeze([-0.14, 0.3]),
  ]),
  /** Of the points, the share that lands on the reactor. */
  reactor: 0.25,
  /** The points in the air at full gain, per tier: the full renderer (a
   * desktop, or a touch screen in high quality), the lightweight one, a
   * low-memory phone. Each is drawn with its wake (three sprites). */
  count: Object.freeze({ full: 1100, light: 520, low: 260 }),
  /** The reactor's bloom while it takes them in (figure px across). */
  bloom: 150,
  /** Figure px per backing px at which the whole swarm fits the figure (a
   * desktop's, or a phone's at its own pixel ratio); a coarser canvas (a
   * small figure at one backing px per CSS px) takes fewer, not a wash. */
  room: 1.45,
});

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v) => {
  const u = clamp01(v);
  return u * u * (3 - 2 * u);
};
const span = (q, [a, b]) => (q - a) / (b - a);
const hash = (i, salt) => {
  const n = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return n - Math.floor(n);
};

/** The increase's gain at progress q of a clock ({ in, out }). */
export const ultraInrushGain = (q, beats = ULTRA_INRUSH.scroll) =>
  smooth(span(q, beats.in)) * (1 - smooth(span(q, beats.out)));

/** ULTRA's HUD: the nanites the increase adds to the count and to the
 * total at progress q, for a standard total of `total` (ULTRA doubles it).
 * The total grows as the swarm joins; the count as it lands. */
export function ultraInrushHud(q, total) {
  const { in: rush, out } = ULTRA_INRUSH.scroll;
  const joined = smooth(span(q, [rush[0], (rush[1] + out[0]) / 2]));
  const landed = smooth(span(q, [rush[0] + 0.03, out[1]]));
  return [Math.round(total * landed), Math.round(total * joined)];
}

/** The share of the swarm a canvas has room for, `point` being one backing
 * px in figure px (never below half). */
export const ultraInrushRoom = (point) =>
  Math.min(1, Math.max(0.45, ULTRA_INRUSH.room / point));

/** The points in the air at full gain for a skin budget (skinBudget): the
 * full tier's (a desktop, or a touch screen in high quality), the
 * lightweight touch tier's, or a low-memory phone's. */
export const ultraInrushCount = (budget) =>
  budget.large >= 44
    ? ULTRA_INRUSH.count.full
    : budget.large >= 20
      ? ULTRA_INRUSH.count.light
      : ULTRA_INRUSH.count.low;

// The points' sheet: soft round spots, the standard swarm's silver with a
// hint of ULTRA's violet and cyan.
const SPOT = 16;
const TONES = ["232 238 255", "236 242 255", "214 228 255", "170 232 255", "205 178 255"];
const STRIDE = 7;
const STREAK = "rgb(196 222 255)";
const STREAK_ALPHA = [0.06, 0.12, 0.2];

/** `landings`: figure px (x, y pairs) of the body the points land on;
 * `core`: the reactor; `count`: points in the air at full gain. */
export function createRexonanceUltraInrush(doc, landings, core, count) {
  const sheet = Object.assign(doc.createElement("canvas"), {
    width: SPOT * TONES.length,
    height: SPOT,
  });
  const paint = sheet.getContext("2d");
  if (paint?.createRadialGradient)
    TONES.forEach((tone, k) => {
      const cx = k * SPOT + SPOT / 2;
      const glow = paint.createRadialGradient(cx, SPOT / 2, 0, cx, SPOT / 2, SPOT / 2);
      glow.addColorStop(0, `rgb(255 255 255 / 1)`);
      glow.addColorStop(0.16, `rgb(${tone} / 0.95)`);
      glow.addColorStop(0.42, `rgb(${tone} / 0.3)`);
      glow.addColorStop(1, `rgb(${tone} / 0)`);
      paint.fillStyle = glow;
      paint.fillRect(k * SPOT, 0, SPOT, SPOT);
    });
  const sites = landings.length >> 1;
  // The figure's box (from its landings): the currents' reach and limits.
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (let k = 0; k < sites * 2; k += 2) {
    left = Math.min(left, landings[k]);
    right = Math.max(right, landings[k]);
    top = Math.min(top, landings[k + 1]);
    bottom = Math.max(bottom, landings[k + 1]);
  }
  const tall = Math.max(1, bottom - top);
  const wide = Math.max(1, right - left);
  // Per point: its current's direction (with its own spread), its reach
  // (mostly near), its flight (s), its phase, its swirl, its size, its tone
  // (+8: it lands on the reactor).
  const seeds = new Float32Array(count * STRIDE);
  const currents = ULTRA_INRUSH.currents;
  for (let i = 0; i < count; i += 1) {
    const o = i * STRIDE;
    const [angle, swirl] = currents[i % currents.length];
    const near = hash(i, 8);
    seeds[o] = angle + (hash(i, 1) - 0.5) * 0.44;
    seeds[o + 1] = (0.14 + 0.44 * near * near) * tall;
    seeds[o + 2] =
      ULTRA_INRUSH.flight[0] + (ULTRA_INRUSH.flight[1] - ULTRA_INRUSH.flight[0]) * hash(i, 2);
    seeds[o + 3] = hash(i, 3);
    seeds[o + 4] = swirl * (0.8 + 0.4 * hash(i, 4));
    seeds[o + 5] = 0.8 + hash(i, 5) * hash(i, 5);
    const t = hash(i, 6);
    seeds[o + 6] = (t < 0.6 ? Math.floor(t / 0.2) : t < 0.85 ? 3 : 4) + (hash(i, 7) < ULTRA_INRUSH.reactor ? 8 : 0);
  }
  // Per point drawn: its streak's tail, bend and head on its arc (figure
  // px), and how bright it is (0–2); made once, filled each frame.
  const streaks = new Float32Array(count * 6);
  const levels = new Uint8Array(count);
  let live = 0;
  return {
    /** Points drawn last frame. */
    get live() {
      return live;
    },
    /** Draws the swarm at `gain` (0 → 1) on `ctx` (figure px) at `clock`
     * (seconds). `point`: one backing px in figure px; `bounds`: the canvas's
     * reach in figure px (x0, y0, x1, y1), which no point leaves;
     * `share`: the frame governor's. */
    draw(ctx, gain, clock, point, bounds, share = 1) {
      live = 0;
      if (!(gain > 0.004) || !sites || !paint) return;
      const n = Math.floor(count * clamp01(gain) * clamp01(share));
      const [cx, cy] = core;
      // Where a current may start: beside and above the figure, inside the
      // canvas, never under the head's top or the feet.
      const x0 = Math.max(bounds ? bounds[0] : -Infinity, left - wide * 0.16);
      const x1 = Math.min(bounds ? bounds[2] : Infinity, right + wide * 0.16);
      const y0 = Math.max(bounds ? bounds[1] : -Infinity, top + tall * 0.06);
      const y1 = Math.min(bounds ? bounds[3] : Infinity, bottom - tall * 0.04);
      const fade = Math.min(1, gain * 2.5);
      ctx.globalCompositeOperation = "lighter";
      // The reactor blooms as it takes them in.
      const bloom = ULTRA_INRUSH.bloom * (0.55 + 0.45 * fade) * (0.9 + 0.1 * Math.sin(clock * 9));
      for (let k = 0; k < 2; k += 1) {
        const d = bloom * (k ? 0.55 : 1);
        ctx.globalAlpha = (k ? 0.4 : 0.28) * fade;
        ctx.drawImage(sheet, (k ? 3 : 4) * SPOT, 0, SPOT, SPOT, cx - d / 2, cy - d / 2, d, d);
      }
      for (let i = 0; i < n; i += 1) {
        const o = i * STRIDE;
        const turn = clock / seeds[o + 2] + seeds[o + 3];
        const cycle = Math.floor(turn);
        const u = turn - cycle;
        // In from nothing; it flares on the body as it is absorbed.
        const alpha = smooth(u / 0.12) * (1 - smooth((u - 0.9) / 0.1)) * fade;
        if (alpha <= 0.01) continue;
        // Its landing for this flight: on the body, or on the reactor.
        const onCore = seeds[o + 6] >= 8;
        const site = Math.floor(hash(i * 31 + cycle, 9) * sites) * 2;
        const lx = onCore ? cx + (hash(i, 11) - 0.5) * 36 : landings[site];
        const ly = onCore ? cy + (hash(i, 12) - 0.5) * 36 : landings[site + 1];
        // Its start: its current's way out from the landing, kept in reach.
        const reach = seeds[o + 1] * (onCore ? 1.25 : 1);
        const a = seeds[o] + (hash(i * 17 + cycle, 13) - 0.5) * 0.2;
        let sx = lx + Math.cos(a) * reach;
        let sy = ly + Math.sin(a) * reach;
        sx = sx < x0 ? x0 : sx > x1 ? x1 : sx;
        sy = sy < y0 ? y0 : sy > y1 ? y1 : sy;
        // Along its current's arc, slowing as it lands.
        const dx = lx - sx;
        const dy = ly - sy;
        const swirl = seeds[o + 4];
        const mx = sx + dx * 0.5 - dy * swirl;
        const my = sy + dy * 0.5 + dx * swirl;
        const flare = smooth((u - 0.8) / 0.1);
        const size = point * 5 * seeds[o + 5] * (1 + 0.8 * flare);
        const tone = (seeds[o + 6] % 8) * SPOT;
        // Where it is on its arc (slowing as it lands), and its wake: two
        // fainter points behind it on the arc, as far back as it is fast,
        // and a fine streak of its path behind them.
        const go = 1 - (1 - u) * (1 - u);
        const wake = 0.02 + 0.1 * (1 - u) * (1 - u);
        {
          const t0 = Math.max(0, go - 2.5 * wake);
          const r0 = 1 - t0;
          const px = r0 * r0 * sx + 2 * r0 * t0 * mx + t0 * t0 * lx;
          const py = r0 * r0 * sy + 2 * r0 * t0 * my + t0 * t0 * ly;
          // The sub-arc's bend: its tangent at the tail, over half its span.
          const half = (go - t0) / 2;
          const s6 = live * 6;
          streaks[s6] = px;
          streaks[s6 + 1] = py;
          streaks[s6 + 2] = px + half * 2 * (r0 * (mx - sx) + t0 * (lx - mx));
          streaks[s6 + 3] = py + half * 2 * (r0 * (my - sy) + t0 * (ly - my));
          const r = 1 - go;
          streaks[s6 + 4] = r * r * sx + 2 * r * go * mx + go * go * lx;
          streaks[s6 + 5] = r * r * sy + 2 * r * go * my + go * go * ly;
          levels[live] = alpha > 0.66 ? 2 : alpha > 0.33 ? 1 : 0;
        }
        for (let k = 0; k < 3; k += 1) {
          const e = go - k * wake;
          if (e <= 0) break;
          const r = 1 - e;
          const x = r * r * sx + 2 * r * e * mx + e * e * lx;
          const y = r * r * sy + 2 * r * e * my + e * e * ly;
          const d = size * (k ? 1 - 0.22 * k : 1);
          ctx.globalAlpha = alpha * (k ? 0.62 - 0.26 * k : 1);
          ctx.drawImage(sheet, tone, 0, SPOT, SPOT, x - d / 2, y - d / 2, d, d);
        }
        live += 1;
      }
      // The streaks: the currents' flow, as fine light lines (one stroke
      // per brightness).
      if (live && ctx.stroke) {
        ctx.strokeStyle = STREAK;
        ctx.lineWidth = point;
        ctx.lineCap = "round";
        for (let level = 0; level < 3; level += 1) {
          ctx.beginPath();
          for (let k = 0; k < live; k += 1) {
            if (levels[k] !== level) continue;
            const s6 = k * 6;
            ctx.moveTo(streaks[s6], streaks[s6 + 1]);
            ctx.quadraticCurveTo(streaks[s6 + 2], streaks[s6 + 3], streaks[s6 + 4], streaks[s6 + 5]);
          }
          ctx.globalAlpha = STREAK_ALPHA[level];
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    },
    dispose() {
      sheet.width = sheet.height = 0;
      live = 0;
    },
  };
}
