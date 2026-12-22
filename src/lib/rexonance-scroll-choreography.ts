import { drawPrismFlights, prismPoint } from "./rexonance-prism.ts";
import { REXONANCE_SUIT_MARKS } from "./rexonance-suit.ts";

// Artwork-space curves. The driver and both figures stay on their existing
// canvases. These tracks move material between their painted landmarks.
const [CORE_X, CORE_Y] = REXONANCE_SUIT_MARKS.core;
const [BELT_X, BELT_Y] = REXONANCE_SUIT_MARKS.belt;
const [VISOR_X, VISOR_Y] = REXONANCE_SUIT_MARKS.visor;
const [PRISM_X, PRISM_Y] = prismPoint(512, 367);
const [, PRISM_BELT_Y] = prismPoint(512, 579);
const [, PRISM_VISOR_Y] = prismPoint(512, 201);
const TAU = Math.PI * 2;
const clamp = (value: number) => Math.max(0, Math.min(1, value));
const span = (value: number, from: number, to: number) => clamp((value - from) / (to - from));
const smooth = (value: number) => value * value * (3 - 2 * value);
const mix = (a: number, b: number, amount: number) => a + (b - a) * amount;

export const REXONANCE_SCROLL_FLOW = {
  release: 0.016,
  gather: 0.135,
  vortexEnd: 0.15, // 360 ms in the existing 24-second movie.
  mask: [0.637, 0.669, 0.691],
} as const;

type Side = -1 | 1;
type Point = readonly [x: number, y: number];
type Track = { from: number; to: number; samples: Float32Array };

/** Distance through the existing face beat, including settling the metal
 * behind the seam. Shared by the WebGL deposition and the 2D leading edges. */
export function scrollMaskAmount(progress: number) {
  const [from, seal, set] = REXONANCE_SCROLL_FLOW.mask;
  return smooth(span(progress, from, seal)) + 0.21 * smooth(span(progress, seal, set));
}

/** Deterministic seed position. Both leave the already-painted driver,
 * enter its centre on opposite sides, then wind around the same column. */
export function scrollSeedPoint(side: Side, u: number, out: Float32Array, offset: number, registered = false) {
  const dock = smooth(span(u, 0, 0.45));
  const lift = span(u, 0.45, 1);
  const weave = Math.sin(lift * TAU * 1.25);
  const reach = 34 * Math.sin(Math.PI * lift);
  const y = registered ? PRISM_BELT_Y : BELT_Y - 5;
  const rise = ((registered ? PRISM_Y : CORE_Y + 11) - y) * lift;
  out[offset] = (registered ? PRISM_X : BELT_X) + side * (mix(91, 18, dock) * (1 - lift) + reach * weave);
  out[offset + 1] = y + side * Math.sin(Math.PI * dock) * 5 + rise
    + side * reach * Math.cos(lift * TAU * 1.25) * 0.28;
}

function routed(from: number, to: number, knots: readonly Point[]): Track {
  // Soften each painted corner using a short quadratic join. Keep the
  // samples evenly spaced by distance so the ions travel at one speed.
  const line: number[] = [knots[0][0], knots[0][1]];
  for (let i = 1; i < knots.length - 1; i += 1) {
    const [x, y] = knots[i];
    const [px, py] = knots[i - 1];
    const [nx, ny] = knots[i + 1];
    const ax = mix(x, px, 0.18);
    const ay = mix(y, py, 0.18);
    const bx = mix(x, nx, 0.18);
    const by = mix(y, ny, 0.18);
    for (let j = 0; j < 5; j += 1) {
      const t = j / 4;
      line.push(mix(mix(ax, x, t), mix(x, bx, t), t), mix(mix(ay, y, t), mix(y, by, t), t));
    }
  }
  line.push(...knots[knots.length - 1]);
  const distances = new Float32Array(line.length / 2);
  for (let i = 1; i < distances.length; i += 1)
    distances[i] = distances[i - 1] + Math.hypot(line[i * 2] - line[i * 2 - 2], line[i * 2 + 1] - line[i * 2 - 1]);
  const length = distances[distances.length - 1];
  const samples = new Float32Array((Math.ceil(length / 5) + 1) * 2);
  for (let i = 0, k = 1; i < samples.length; i += 2) {
    const distance = (i / (samples.length - 2)) * length;
    while (distances[k] < distance && k < distances.length - 1) k += 1;
    const t = span(distance, distances[k - 1], distances[k]);
    samples[i] = mix(line[k * 2 - 2], line[k * 2], t);
    samples[i + 1] = mix(line[k * 2 - 1], line[k * 2 + 1], t);
  }
  return { from, to, samples };
}

const core = REXONANCE_SUIT_MARKS.core;
const reflect = (knots: readonly Point[]) => knots.map(([x, y]) => [2 * CORE_X - x, y] as const);
const bilateral = (from: number, to: number, knots: readonly Point[]) =>
  [routed(from, to, knots), routed(from, to, reflect(knots))];
const goldTracks = [
  ...bilateral(0.145, 0.244, [core, [252, 260], [231, 245], [205, 231], [175, 235], [147, 212], [140, 181]]),
  ...bilateral(0.201, 0.347, [[175, 235], [166, 281], [145, 316], [137, 361], [117, 385], [109, 425], [99, 460], [98, 504], [98, 550]]),
  ...bilateral(0.145, 0.256, [core, [263, 307], [250, 333], [240, 364], [241, 389], [240, 416], [237, 454], [218, 481]]),
  ...bilateral(0.239, 0.558, [[218, 481], [201, 511], [190, 542], [175, 601], [177, 646], [180, 691], [171, 730], [159, 768], [153, 824], [142, 864], [136, 908], [121, 948], [112, 978], [95, 1012]]),
  ...bilateral(0.257, 0.566, [[218, 481], [186, 522], [158, 561], [131, 613], [98, 657], [72, 712], [58, 774], [63, 818], [79, 856]]),
  routed(0.208, 0.407, [[385, 235], [370, 204], [359, 169], [362, 129], [372, 92], [393, 64], [427, 47], [469, 40], [507, 56], [532, 81], [532, 115], [520, 158], [510, 196], [513, 244], [518, 279]]),
  ...bilateral(0.53, 0.663, [core, [276, 247], [259, 229], [248, 206], [236, 178], [245, 147], [242, 122]]),
];

// Centre lines in the owner's 1024 × 1475 image. The two long leg routes
// follow the inner knee and ankle diamonds rather than the old wide stance.
function prismPair(from: number, to: number, knots: readonly Point[]) {
  return [1, -1].map((sign) => routed(from, to,
    knots.map(([x, y]) => prismPoint(512 + sign * (x - 512), y))));
}
const prismTracks = [
  ...prismPair(0.244, 0.37, [[512, 367], [466, 331], [415, 325], [345, 297], [277, 263], [217, 212]]),
  ...prismPair(0.33, 0.443, [[345, 297], [314, 396], [286, 466], [251, 533], [223, 579], [229, 690], [241, 746], [254, 779]]),
  ...prismPair(0.245, 0.367, [[512, 367], [469, 418], [445, 463], [436, 526], [436, 545]]),
  ...prismPair(0.37, 0.616, [[431, 620], [430, 676], [423, 781], [392, 885], [398, 947], [382, 1080], [364, 1185], [354, 1290], [347, 1406], [329, 1442]]),
  ...prismPair(0.397, 0.616, [[421, 615], [375, 688], [321, 802], [282, 853], [211, 925], [168, 988], [143, 1070], [148, 1114], [155, 1140], [180, 1167], [193, 1190], [205, 1260]]),
  routed(0.318, 0.45, [[676, 283], [670, 204], [704, 130], [778, 77], [863, 77], [927, 137], [939, 227], [919, 282], [938, 373]]
    .map(([x, y]) => prismPoint(x, y))),
  ...prismPair(0.59, 0.657, [[512, 367], [480, 315], [477, 274], [478, 225], [454, 182]]),
];

function trace(
  context: CanvasRenderingContext2D,
  points: Float32Array,
  low: number,
  high: number,
  color: string,
  width: number,
  alpha: number,
) {
  if (high <= low || alpha <= 0) return;
  const count = points.length / 2 - 1;
  const start = low * count;
  const end = high * count;
  const a = Math.floor(start);
  const b = Math.ceil(end);
  context.beginPath();
  context.moveTo(
    mix(points[a * 2], points[a * 2 + 2], start - a),
    mix(points[a * 2 + 1], points[a * 2 + 3], start - a),
  );
  for (let i = a + 1; i < b; i += 1) context.lineTo(points[i * 2], points[i * 2 + 1]);
  context.lineTo(
    mix(points[(b - 1) * 2], points[b * 2], end - b + 1),
    mix(points[(b - 1) * 2 + 1], points[b * 2 + 1], end - b + 1),
  );
  context.strokeStyle = color;
  context.lineWidth = width;
  context.globalAlpha = alpha;
  context.stroke();
}

const seeds = [
  { shell: "#a31273", edge: "#f556c2", bright: "#ffcaff", side: -1 },
  { shell: "#0e658c", edge: "#5bd8ff", bright: "#bdffff", side: 1 },
] as const;

function drawSeedPair(context: CanvasRenderingContext2D, progress: number, buffer: Float32Array, registered: boolean) {
  const { release, gather } = REXONANCE_SCROLL_FLOW;
  if (progress <= release || progress >= gather + 0.003) return;
  const u = span(progress, release, gather);
  const gain = smooth(span(u, 0, 0.12)) * (1 - smooth(span(progress, gather - 0.006, gather + 0.003)));
  for (const { shell, edge, bright, side } of seeds) {
    for (let i = 0; i < buffer.length; i += 2)
      scrollSeedPoint(side, u * mix(0.37, 1, i / (buffer.length - 2)), buffer, i, registered);
    trace(context, buffer, 0, 1, shell, 19, gain * 0.25);
    trace(context, buffer, 0.04, 1, edge, 7, gain * 0.65);
    trace(context, buffer, 0.38, 1, bright, 2.6, gain * 0.87);
    const x = buffer[buffer.length - 2];
    const y = buffer[buffer.length - 1];
    context.fillStyle = edge;
    context.globalAlpha = gain * 0.38;
    context.beginPath();
    context.ellipse(x, y, 13, 9, 0, 0, TAU);
    context.fill();
    context.fillStyle = bright;
    context.globalAlpha = gain * 0.98;
    context.beginPath();
    context.ellipse(x, y, 5.8, 3.8, 0, 0, TAU);
    context.fill();
  }
}

function drawVortex(context: CanvasRenderingContext2D, progress: number, buffer: Float32Array, registered: boolean) {
  const { gather, vortexEnd } = REXONANCE_SCROLL_FLOW;
  if (progress <= gather || progress >= vortexEnd) return;
  const u = span(progress, gather, vortexEnd);
  const glow = smooth(span(u, 0, 0.15)) * (1 - smooth(span(u, 0.76, 1)));
  for (let arm = 0; arm < seeds.length; arm += 1) {
    const { shell, edge, bright } = seeds[arm];
    for (let i = 0; i < buffer.length; i += 2) {
      const along = i / (buffer.length - 2);
      const angle = (arm * 0.5 + along * 0.83 + u * 0.56) * TAU;
      const radius = (46 - along * 40) * (0.88 + 0.12 * smooth(u));
      buffer[i] = (registered ? PRISM_X : CORE_X) + Math.cos(angle) * radius;
      buffer[i + 1] = (registered ? PRISM_Y : CORE_Y) + Math.sin(angle) * radius * 0.87;
    }
    trace(context, buffer, 0, 1, shell, 15, glow * 0.33);
    trace(context, buffer, 0, 1, edge, 6, glow * 0.78);
    trace(context, buffer, 0.18, 0.94, bright, 2, glow * 0.89);
  }
}

function drawGoldTracks(context: CanvasRenderingContext2D, progress: number, intensity: number, tracks: Track[]) {
  for (const { from, to, samples } of tracks) {
    if (progress <= from || progress >= to + 0.027) continue;
    const u = span(progress, from, to);
    const gain = intensity * smooth(span(u, 0, 0.18)) * (1 - smooth(span(progress, to - 0.002, to + 0.027)));
    const tail = clamp(u - 0.42);
    trace(context, samples, tail, u, "#3d200e", 12, gain * 0.44);
    trace(context, samples, tail, u, "#ce8139", 6.7, gain * 0.75);
    trace(context, samples, clamp(u - 0.21), u, "#ffd48e", 2.7, gain * 0.93);
  }
}

// Reflect the actual bevel of the visor. These edge lights vanish at
// contact; the lighting of the original face still happens on its cue.
function drawMaskEdges(context: CanvasRenderingContext2D, progress: number, registered: boolean) {
  const [from, seal] = REXONANCE_SCROLL_FLOW.mask;
  if (progress <= from || progress >= seal) return;
  const close = scrollMaskAmount(progress);
  const gain = smooth(span(close, 0, 0.2)) * (1 - smooth(span(close, 0.82, 1)));
  const half = mix(50, 0, close);
  for (const { side, bright } of seeds) {
    const x = (registered ? PRISM_X : VISOR_X) + side * half;
    const y = registered ? PRISM_VISOR_Y : VISOR_Y;
    const top = y - 37 + 0.56 * half;
    const bottom = y + 38 - 0.61 * half;
    context.beginPath();
    context.moveTo(x + side * half * 0.17, top);
    context.bezierCurveTo(x + side * half * 0.04, top + 14, x - side * half * 0.38, bottom - 14,
      x - side * half * 0.68, bottom);
    context.strokeStyle = side < 0 ? "#328dda" : "#cd559a";
    context.lineWidth = 5;
    context.globalAlpha = gain * 0.65;
    context.stroke();
    context.strokeStyle = bright;
    context.lineWidth = 1.8;
    context.globalAlpha = gain * 0.84;
    context.stroke();
  }
}

// The return arcs bank behind the armour. A single moving segment on each
// rail carries the light, leaving the centreline and the face unobstructed.
const returnArcs = [
  routed(0.126, 0.32, [core, [345, 223], [445, 178], [556, 188], [605, 261], [561, 350], [466, 411]]),
  routed(0.246, 0.492, [[454, 388], [545, 413], [616, 498], [587, 584], [483, 654], [407, 747], [420, 935]]),
  routed(0.413, 0.68, [[422, 936], [512, 852], [595, 650], [552, 494], [500, 333], [458, 203], [384, 130], [325, 135]]),
];

function drawReturnArcs(ctx: CanvasRenderingContext2D, q: number, share: number) {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.globalCompositeOperation = "lighter";
  for (const { from, to, samples } of returnArcs) {
    if (q <= from || q >= to) continue;
    const u = span(q, from, to);
    const gain = smooth(span(u, 0, 0.17)) * smooth(span(u, 1, 0.78)) * share * 0.38;
    const head = smooth(u);
    const tail = clamp(head - 0.45);
    for (const { edge, bright, side } of seeds) {
      ctx.save();
      ctx.translate(CORE_X, 0);
      ctx.scale(side, 1);
      ctx.translate(-CORE_X, 0);
      trace(ctx, samples, tail, head, edge, 17, gain * 0.1);
      trace(ctx, samples, clamp(head - 0.34), head, edge, 5, gain * 0.36);
      trace(ctx, samples, clamp(head - 0.15), head, bright, 2, gain * 0.92);
      if (share > 0.65) {
        ctx.translate(10, 6);
        trace(ctx, samples, tail, head, "#ffbe64", 1.8, gain * 0.58 * smooth(span(share, 0.65, 0.9)));
      }
      ctx.restore();
    }
  }
  ctx.restore();
}

/** Reuses the surge canvases and a single scratch line. No additional frame
 * loop, images, filters, or state to reconstruct when the page rewinds. */
export function createRexonanceScrollFlow() {
  const buffer = new Float32Array(42);
  return (context: CanvasRenderingContext2D, progress: number, back?: CanvasRenderingContext2D, share = 1, atlas?: CanvasImageSource | null, prism = false, registered = false) => {
    const end = prism ? 0.82 : REXONANCE_SCROLL_FLOW.mask[2];
    if (progress <= REXONANCE_SCROLL_FLOW.release || progress >= end) return;
    if (back && progress > 0.126 && progress < 0.68) drawReturnArcs(back, progress, share);
    context.save();
    context.globalCompositeOperation = "source-over";
    context.lineCap = "round";
    context.lineJoin = "round";
    drawSeedPair(context, progress, buffer, registered);
    drawVortex(context, progress, buffer, registered);
    // During prism assembly, send the accents just behind the silver front.
    // A fallback without the skin still runs on the original clock.
    if (registered) drawGoldTracks(context, progress, 0.2, prismTracks);
    else drawGoldTracks(context, prism ? 0.145 + (progress - 0.301) * 1.05 : progress, prism ? 0.14 : 1, goldTracks);
    if (atlas) drawPrismFlights(context, progress, atlas, buffer, registered);
    drawMaskEdges(context, progress, registered);
    context.restore();
  };
}

/** The two charges move inside the lens, independently of the fixed case.
 * The curve is reversible. As the suit seals, the finished print underneath
 * supplies the central star. A seek to either endpoint leaves no residue. */
export function drawPrismWindow(ctx: CanvasRenderingContext2D, q: number, registered = false) {
  const gain = smooth(span(q, 0.012, 0.063)) * (1 - smooth(span(q, 0.734, 0.808)));
  if (gain <= 0) return;
  const dock = smooth(span(q, 0.33, 0.78));
  const angle = q * TAU * 2.4;
  const x = (34 + 8 * Math.sin(angle)) * (1 - dock);
  const y = 3.8 * Math.cos(angle) * (1 - dock);

  ctx.save();
  ctx.translate(registered ? PRISM_X : 284, registered ? PRISM_BELT_Y : 417);
  ctx.globalCompositeOperation = "source-over";
  // Preserve the painted rails and lens detail behind the twin charges.
  ctx.globalAlpha = (registered ? 0.52 : 0.91) * gain;
  ctx.fillStyle = "#0b0927";
  ctx.beginPath();
  ctx.moveTo(-55, -5);
  ctx.lineTo(-47, -16);
  ctx.lineTo(47, -16);
  ctx.lineTo(55, -5);
  ctx.lineTo(55, 5);
  ctx.lineTo(47, 16);
  ctx.lineTo(-47, 16);
  ctx.lineTo(-55, 5);
  ctx.fill();
  ctx.globalCompositeOperation = "lighter";
  for (const { side, edge, bright } of seeds) {
    const cx = side * x, cy = side * y;
    ctx.fillStyle = edge;
    for (let n = 3; n > 0; n--) {
      ctx.globalAlpha = gain * (0.32 - n * 0.065);
      ctx.beginPath();
      ctx.ellipse(cx, cy, 7 * n, 4 * n, 0, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = bright;
    ctx.globalAlpha = gain * 0.65;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 18, 1.1, 0, 0, TAU);
    ctx.ellipse(cx, cy, 1.1, 7, 0, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}
