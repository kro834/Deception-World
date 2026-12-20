// Close passes from the reference. The distant cells are handled by the
// swarm; these approach the actual painted landmarks along short rails.
type Flight = readonly [
  from: number,
  dock: number,
  tone: number,
  size: number,
  x: number,
  y: number,
  bendX: number,
  bendY: number,
  endX: number,
  endY: number,
];
export const PRISM_FLIGHTS: readonly Flight[] = [
  [0.166, 0.25, 0, 62, -104, 139, 183, 262, 284, 275],
  [0.185, 0.268, 1, 54, 687, 226, 502, 170, 305, 268],
  [0.221, 0.295, 3, 49, -54, 396, 114, 299, 255, 325],
  [0.256, 0.323, 0, 46, 657, 91, 572, 288, 395, 236],
  [0.278, 0.336, 1, 52, -73, 273, 52, 115, 158, 222],
  [0.306, 0.372, 3, 46, 640, 362, 551, 481, 452, 381],
  [0.322, 0.386, 0, 42, -53, 320, 67, 320, 117, 381],
  [0.335, 0.405, 1, 47, 670, 565, 385, 543, 315, 498],
  [0.369, 0.425, 3, 42, -76, 665, 79, 554, 199, 549],
  [0.396, 0.443, 0, 40, 667, 654, 545, 552, 472, 550],
  [0.42, 0.476, 1, 48, -82, 804, 17, 661, 185, 700],
  [0.435, 0.487, 3, 40, 678, 763, 587, 650, 384, 700],
  [0.48, 0.537, 0, 38, 624, 710, 511, 882, 415, 839],
  [0.525, 0.578, 1, 39, -60, 746, 43, 972, 140, 936],
  [0.554, 0.607, 3, 34, 639, 934, 571, 976, 466, 998],
  [0.591, 0.642, 0, 26, 7, 32, 174, 54, 248, 169],
  [0.591, 0.642, 1, 26, 561, 32, 394, 54, 320, 169],
];
const tints = ["#9bddff", "#f0a6e6", "#e2e6ff", "#ffd3a6"];
const saturate = (v: number) => Math.min(1, Math.max(0, v));
const ease = (v: number) => v * v * (3 - 2 * v);

// Progress and its derivative both settle at the ends. Delaying the
// acceleration keeps the last third quick without an impact-frame jump.
export function flightPoint(f: Flight, u: number, points: Float32Array, offset: number) {
  const t = u * u * (1 + 2 * u * (1 - u));
  const r = 1 - t;
  points[offset] = r * r * f[4] + 2 * r * t * f[6] + t * t * f[8];
  points[offset + 1] = r * r * f[5] + 2 * r * t * f[7] + t * t * f[9];
}

// Project a rotating cube. Each visible face uses its own orthogonal pair
// from the same 3D basis, so all three edges meet even on a reverse seek.
function drawCube(
  ctx: CanvasRenderingContext2D,
  atlas: CanvasImageSource,
  edge: number,
  tone: number,
  spin: number,
  pitch: number,
  alpha: number,
) {
  const c = Math.cos(spin),
    s = Math.sin(spin);
  const a = Math.cos(pitch),
    b = Math.sin(pitch);
  const h = edge / 2;
  const side = s > 0 ? -1 : 1;
  const top = b > 0 ? 1 : -1;
  // The front always faces the camera (|spin| < pi/2).
  ctx.save();
  ctx.transform(c, b * s, 0, a, s * h, -b * c * h);
  ctx.globalAlpha = alpha;
  ctx.drawImage(atlas, tone * 128, 384, 128, 128, -h, -h, edge, edge);
  ctx.restore();
  if (Math.abs(s) > 0.008) {
    ctx.save();
    ctx.transform(s, -b * c, 0, a, side * c * h, side * b * s * h);
    ctx.globalAlpha = alpha * 0.74;
    ctx.drawImage(atlas, tone * 128, 256, 128, 128, -h, -h, edge, edge);
    ctx.restore();
  }
  if (Math.abs(b) > 0.008) {
    ctx.save();
    ctx.transform(c, b * s, s, -b * c, 0, top * a * h);
    ctx.globalAlpha = alpha * 0.85;
    ctx.drawImage(atlas, tone * 128, 128, 128, 128, -h, -h, edge, edge);
    ctx.restore();
  }
}

export function drawPrismFlights(
  ctx: CanvasRenderingContext2D,
  q: number,
  atlas: CanvasImageSource,
  points: Float32Array,
) {
  for (const f of PRISM_FLIGHTS) {
    if (q <= f[0] || q >= f[1]) continue;
    const u = (q - f[0]) / (f[1] - f[0]);
    const side = f[4] < f[8] ? -1 : 1;
    const turn = 1 - ease(u);
    const spread = ease(saturate((u - 0.68) / 0.32));
    const gain = ease(saturate(u / 0.26)) * (1 - spread);
    const size = f[3] * (0.77 + 0.23 * ease(u)) * (1 - 0.86 * spread);
    const last = points.length - 2;
    for (let j = 0; j <= last; j += 2)
      flightPoint(f, Math.max(0, u - (1 - j / last) * 0.19 * (1 - spread)), points, j);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = tints[f[2]];
    for (let line = 0; line < 2; line++) {
      ctx.beginPath();
      for (let j = line * 8; j <= last; j += 2) {
        const dy = (line - 0.5) * 0.3 * size * (j / last);
        if (j === line * 8) ctx.moveTo(points[j], points[j + 1] + dy);
        else ctx.lineTo(points[j], points[j + 1] + dy);
      }
      ctx.globalAlpha = gain * (0.34 + 0.24 * line);
      ctx.lineWidth = line ? 1.45 : 2.3;
      ctx.stroke();
    }
    ctx.translate(points[last], points[last + 1]);
    ctx.rotate(0.785 + side * turn * (1.5 + f[2] * 0.28));
    // The two face couriers break into a fan before touching the eye line.
    const angle = turn * (1.24 + 0.06 * f[2]);
    drawCube(ctx, atlas, size, f[2], side * angle, 0.68 * turn, gain * 0.91);
    if (spread > 0) {
      const offset = 0.68 * f[3] * Math.sin(Math.PI * spread);
      ctx.globalAlpha = 0.92 * Math.sin(Math.PI * spread);
      const r = size * 0.26;
      for (let n = 0; n < 4; n++) {
        ctx.rotate(Math.PI / 2);
        ctx.drawImage(atlas, f[2] * 128, 384, 128, 128, offset - r / 2, -r / 2, r, r);
      }
    }
    ctx.restore();
  }
}
