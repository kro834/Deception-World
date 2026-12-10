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

   Brushed up (2026-12-10: 「さらにブラッシュアップして」): the increase builds in
   steps, a current at a time (each one that joins pours in beside the
   others: the swarm visibly grows), and each current runs in packets, a
   stream of points on near-parallel arcs to one patch of the body (or into
   the reactor) and then the next: mass arriving in waves, not drizzle. The
   points are drawn in towards the body, quickening as they land, so their
   trails are longest where they strike.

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
  /** Of the points, the share that pours out of the reactor (whole
   * packets) and runs down over the armour to land on it. */
  reactor: 0.34,
  /** Each current's packets in flight at once (one in `packets` pours into
   * the reactor), and how far a packet's stream draws out behind its head
   * (of a flight). */
  packets: 6,
  stream: 0.5,
  /** The currents join one after another as the gain grows: the next a
   * step of the gain after the last, each filling over `ramp`. */
  stagger: Object.freeze({ step: 0.11, ramp: 0.3 }),
  /** The order they join in (indices into `currents`): overhead first, then
   * either side by turns. */
  order: Object.freeze([2, 0, 4, 1, 3, 5, 6]),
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

/** How far the r-th current to join (ULTRA_INRUSH.order) has filled at
 * the increase's gain: each joins a step after the last. */
export const ultraInrushCurrent = (gain, r) =>
  clamp01((gain - r * ULTRA_INRUSH.stagger.step) / ULTRA_INRUSH.stagger.ramp);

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
const STRIDE = 11;
/** The landings' bands (figure px): a packet lands on one band and its two
 * neighbours, the bands taken evenly down the whole figure. */
const BAND = 28;
const STREAK = "rgb(196 222 255)";
const STREAK_ALPHA = [0.1, 0.2, 0.32];
/** A point's way along its arc at u (0 → 1 of its flight): drawn in,
 * quickening as it lands. */
const along = (u) => u * (0.4 + 0.6 * u);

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

  // The landings in a spatial order (bands of the figure, left to right in
  // each), so a packet's points land on one patch: neighbours in `order`
  // are neighbours on the body. (Made once.)
  // (Sorted as packed numeric keys — band, x, index — in one typed array:
  // no comparator, quick even for the skin's many thousand samples.)
  const order = new Uint32Array(sites);
  {
    const SLOT = 2 ** 21;
    const keys = new Float64Array(sites);
    for (let k = 0; k < sites; k += 1) {
      const band = Math.max(0, Math.floor((landings[k * 2 + 1] - top) / BAND));
      const x = Math.max(0, Math.min(4095, Math.floor(landings[k * 2] - left)));
      keys[k] = (band * 4096 + x) * SLOT + k;
    }
    keys.sort();
    for (let k = 0; k < sites; k += 1) order[k] = keys[k] % SLOT;
  }
  // The bands that hold landings (their first slot in `order` and their
  // size), so a packet picks its band evenly down the figure — head,
  // torso and legs alike — not by where the samples are densest.
  const bandCount = Math.max(1, Math.floor((bottom - top) / BAND) + 1);
  const bandFirst = new Uint32Array(bandCount);
  const bandSize = new Uint32Array(bandCount);
  const bands = new Uint16Array(bandCount);
  let filled = 0;
  for (let k = 0; k < sites; k += 1) {
    const b = Math.min(bandCount - 1, Math.max(0, Math.floor((landings[order[k] * 2 + 1] - top) / BAND)));
    if (!bandSize[b]) bandFirst[b] = k;
    bandSize[b] += 1;
  }
  for (let b = 0; b < bandCount; b += 1) if (bandSize[b]) bands[filled++] = b;
  // Per point (point i: current ULTRA_INRUSH.order[i % K], its rank in the
  // current i / K, its packet the rank's remainder by `packets`): its
  // current's direction (with a little spread), its packet's reach, its
  // current's flight (s) and phase (the packet's, less its lag in the
  // stream), its current's swirl, its size, its tone (+8: its packet pours
  // into the reactor), its place across the stream (−1 → 1) and its
  // landing's offset in the packet's patch.
  const currents = ULTRA_INRUSH.currents;
  const K = currents.length;
  const P = ULTRA_INRUSH.packets;
  const seeds = new Float32Array(count * STRIDE);
  for (let i = 0; i < count; i += 1) {
    const o = i * STRIDE;
    const c = ULTRA_INRUSH.order[i % K];
    const rank = Math.floor(i / K);
    const packet = rank % P;
    const [angle, swirl] = currents[c];
    const near = hash(c * 7 + packet, 8);
    // (Fanned a little and staggered in reach: a stream, not a comb.)
    seeds[o] = angle + (hash(i, 1) - 0.5) * 0.36;
    seeds[o + 1] = (0.16 + 0.4 * near * near) * tall * (0.78 + 0.44 * hash(i, 2));
    seeds[o + 2] =
      ULTRA_INRUSH.flight[0] + (ULTRA_INRUSH.flight[1] - ULTRA_INRUSH.flight[0]) * hash(c, 2);
    seeds[o + 3] = hash(c, 3) + packet / P - ULTRA_INRUSH.stream * hash(i, 3);
    // (Each its own bend and pace within its packet: a stream, not a comb.)
    seeds[o + 4] = swirl * (0.7 + 0.6 * hash(i, 4));
    seeds[o + 5] = 0.8 + hash(i, 5) * hash(i, 5);
    const t = hash(i, 6);
    seeds[o + 6] =
      (t < 0.6 ? Math.floor(t / 0.2) : t < 0.85 ? 3 : 4) +
      (packet < Math.round(P * ULTRA_INRUSH.reactor) ? 8 : 0);
    seeds[o + 7] = (hash(i, 7) * 2 - 1) * (0.55 + 0.45 * hash(i, 14));
    // Its place in the packet's patch: a band either side, and across it.
    seeds[o + 8] = Math.floor(hash(i, 9) * 3) - 1;
    seeds[o + 9] = (hash(i, 15) - 0.5) * 0.4;
    // Its pace (a flight's time warped a little either way) and its
    // streak's length.
    seeds[o + 10] = 0.8 + 0.4 * hash(i, 16);
  }
  // Per current (by when it joins): the points it shows this frame.
  const shown = new Float32Array(K);
  const perCurrent = Math.ceil(count / K);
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
      // The currents join one after another (the build); the governor sheds
      // the same share of every one of them.
      const keep = clamp01(share);
      for (let r = 0; r < K; r += 1) shown[r] = perCurrent * keep * ultraInrushCurrent(gain, r);
      const cx = core[0];
      const cy = core[1];
      // Where a current may start: beside and above the figure, inside the
      // canvas, never under the head's top or the feet.
      const x0 = Math.max(bounds ? bounds[0] : -Infinity, left - wide * 0.16);
      const x1 = Math.min(bounds ? bounds[2] : Infinity, right + wide * 0.16);
      const y0 = Math.max(bounds ? bounds[1] : -Infinity, top + tall * 0.06);
      const y1 = Math.min(bounds ? bounds[3] : Infinity, bottom - tall * 0.04);
      const fade = Math.min(1, gain * 2.5);
      // (More of them, a little heavier: the mass arriving.)
      const heft = 0.88 + 0.12 * clamp01(gain);
      // (On a coarse canvas — the selected entry's, two and more figure px
      // a backing px — each point covers more of it: a little fainter, so
      // the swarm's motion never reads as flicker.)
      const grain = point > 1.6 ? 1.6 / point : 1;
      ctx.globalCompositeOperation = "lighter";
      // The reactor blooms as it takes them in.
      const bloom = ULTRA_INRUSH.bloom * (0.55 + 0.45 * fade) * (0.9 + 0.1 * Math.sin(clock * 9));
      for (let k = 0; k < 2; k += 1) {
        const d = bloom * (k ? 0.55 : 1);
        ctx.globalAlpha = (k ? 0.4 : 0.28) * fade;
        ctx.drawImage(sheet, (k ? 3 : 4) * SPOT, 0, SPOT, SPOT, cx - d / 2, cy - d / 2, d, d);
      }
      for (let i = 0; i < count; i += 1) {
        const r = i % K;
        const rank = (i - r) / K;
        const join = shown[r] - rank;
        if (join <= 0) continue;
        const o = i * STRIDE;
        const turn = clock / seeds[o + 2] + seeds[o + 3];
        const cycle = Math.floor(turn);
        // (Its pace: the flight's time warped a little either way — a
        // quadratic warp, cheaper than a power each point each frame.)
        const t = turn - cycle;
        const u = t + (1 - seeds[o + 10]) * 1.2 * t * (1 - t);
        // In from nothing, brightening as it nears the body; it flares on
        // the body as it is absorbed.
        // (Those poured out of the reactor come up out of its light more
        // slowly: they do not mass white over it.)
        const fromCore = seeds[o + 6] >= 8;
        const alpha =
          smooth(u / (fromCore ? 0.4 : 0.16)) *
          (0.8 + 0.2 * u) *
          (1 - smooth((u - 0.93) / 0.07)) *
          fade *
          (join < 1 ? join : 1);
        if (alpha <= 0.01) continue;
        // Its landing for this flight: its packet's patch of the body (the
        // packet's own, this time round), or the reactor.
        const onCore = fromCore;
        const packet = (rank % P) + r * P;
        // The packet's band (evenly down the figure) and its place across
        // it; each point a band either side and a little across.
        // (Weighted down the figure: the torso and legs, where the most
        // armour is still to come, take the most.)
        // (Those poured out of the reactor spread out from it, up over the
        // shoulders and head as much as down.)
        // (One hash a point: the packet's band, its place across it and its
        // jitter all come from it.)
        const h = hash(packet * 31 + cycle, 9);
        let band = Math.floor((onCore ? h * Math.sqrt(h) : h) * filled) + seeds[o + 8];
        band = bands[band < 0 ? 0 : band >= filled ? filled - 1 : band];
        const across_ = h * 7.31;
        let along_ = across_ - Math.floor(across_) + seeds[o + 9];
        along_ = along_ < 0 ? 0 : along_ > 0.999 ? 0.999 : along_;
        const site = order[bandFirst[band] + Math.floor(along_ * bandSize[band])] * 2;
        const lx = landings[site];
        const ly = landings[site + 1];
        // Its start: its current's way out from the landing, spread across
        // the stream, and drawn in along that way until it is in reach (so a
        // stream keeps its breadth at the canvas's edge).
        // (Lower on the body, a shorter way in: the torso and legs are
        // reached from beside them, not across the whole figure.)
        const depth = (ly - top) / tall;
        const reach = seeds[o + 1] * (1 - 0.2 * (depth > 0 ? depth : 0));
        const jitter = h * 3.17;
        const a = seeds[o] + (jitter - Math.floor(jitter) - 0.5) * 0.2;
        const across = seeds[o + 7] * 34;
        // No current starts above the head's top: one that would comes in
        // lower and more from the side instead (so the streams do not pile
        // up along that line).
        let sin = Math.sin(a);
        let cos = Math.cos(a);
        const rise = ly - y0;
        if (-sin * reach > rise * 0.9) {
          sin = -Math.max(0, rise * 0.9) / reach;
          const side = cos > 0.05 ? 1 : cos < -0.05 ? -1 : seeds[o + 7] < 0 ? -1 : 1;
          cos = side * Math.sqrt(1 - sin * sin);
        }
        let sx = lx + cos * reach;
        let sy = ly + sin * reach;
        if (onCore) {
          // Its packet pours out of the reactor instead, and runs down over
          // the armour to its patch (the reactor blooms as it throws them).
          sx = cx + seeds[o + 7] * 22;
          sy = cy + seeds[o + 9] * 65;
        }
        let inReach = 1;
        if (sx < x0) inReach = Math.min(inReach, (lx - x0) / (lx - sx));
        if (sx > x1) inReach = Math.min(inReach, (x1 - lx) / (sx - lx));
        if (sy < y0) inReach = Math.min(inReach, (ly - y0) / (ly - sy));
        if (sy > y1) inReach = Math.min(inReach, (y1 - ly) / (sy - ly));
        if (inReach < 1) {
          inReach = inReach > 0 ? inReach : 0;
          sx = lx + (sx - lx) * inReach;
          sy = ly + (sy - ly) * inReach;
        }
        // (Across the stream after: it keeps its breadth, and stays in
        // reach and above the feet.)
        if (!onCore) {
          sx -= Math.sin(a) * across;
          sy += Math.cos(a) * across;
        }
        sx = sx < x0 ? x0 : sx > x1 ? x1 : sx;
        sy = sy < y0 ? y0 : sy > y1 ? y1 : sy;
        // A short way in reads as a speck at its landing: it fades.
        const way = Math.abs(sx - lx) + Math.abs(sy - ly);
        // Along its current's arc, drawn in and quickening as it lands.
        const dx = lx - sx;
        const dy = ly - sy;
        const swirl = seeds[o + 4];
        const mx = sx + dx * 0.5 - dy * swirl;
        // (Its bend never dips under the feet: the arc stays within its
        // three points.)
        const bend = sy + dy * 0.5 + dx * swirl;
        const my = bend > bottom ? bottom : bend;
        const flare = smooth((u - 0.8) / 0.1);
        const size = point * 5 * seeds[o + 5] * (1 + 0.8 * flare) * heft;
        // (Never over 1: the canvas ignores a larger alpha and keeps the last.)
        const lit = Math.min(1, alpha * (0.72 * smooth(way / 40) + 0.4) * grain);
        const tone = (seeds[o + 6] % 8) * SPOT;
        // Where it is on its arc, and its wake: two fainter points behind it
        // where it was a moment ago (far back when it is fast), and a fine
        // streak of its path behind them.
        const go = along(u);
        {
          const t0 = along(Math.max(0, u - 0.2 * seeds[o + 10] + 0.04));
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
          const rr = 1 - go;
          streaks[s6 + 4] = rr * rr * sx + 2 * rr * go * mx + go * go * lx;
          streaks[s6 + 5] = rr * rr * sy + 2 * rr * go * my + go * go * ly;
          levels[live] = lit > 0.66 ? 2 : lit > 0.33 ? 1 : 0;
        }
        // (The second, faintest wake point only once it is fast.)
        const wakes = u > 0.45 ? 3 : 2;
        for (let k = 0; k < wakes; k += 1) {
          if (k && u - k * 0.04 <= 0) break;
          const e = k ? along(u - k * 0.04) : go;
          const rr = 1 - e;
          const x = rr * rr * sx + 2 * rr * e * mx + e * e * lx;
          const y = rr * rr * sy + 2 * rr * e * my + e * e * ly;
          const d = size * (k ? 1 - 0.22 * k : 1);
          ctx.globalAlpha = lit * (k ? 0.72 - 0.22 * k : 1);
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
