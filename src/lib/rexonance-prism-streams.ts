// The owner's locked-camera film: two banks of light feed the mould, first
// across the shoulders, then down both flanks. Positions are painting pixels.
// The last two values are the actual local contacts on the scroll and call
// clocks, read from the same arrival map that prints the armour.
type Rail = readonly [
  x: number, y: number, ax: number, ay: number, bx: number, by: number,
  endX: number, endY: number, scroll: number, entry: number,
];
export const PRISM_STREAMS: readonly Rail[] = [
  [38, 174, 96, 380, 310, 205, 512, 367, .240, 476],
  [28, 416, 165, 520, 194, 274, 380, 350, .314, 637],
  [154, 62, 40, 266, 355, 139, 345, 297, .332, 675],
  [28, 305, 118, 510, 364, 316, 281, 453, .360, 825],
  [38, 662, 150, 728, 110, 488, 220, 578, .385, 920],
  [41, 485, 199, 569, 103, 833, 241, 720, .409, 1014],
  [75, 823, 75, 590, 338, 828, 420, 780, .420, 847],
  [30, 888, 227, 1058, 233, 818, 380, 943, .483, 986],
  [91, 962, 290, 1012, 91, 1229, 350, 1170, .560, 1136],
  [97, 1154, 241, 1250, 121, 1377, 337, 1395, .607, 1314],
  [245, 57, 328, 79, 373, 254, 455, 179, .663, 1669],
  [305, 136, 406, 139, 418, 27, 458, 70, .711, 1819],
];
// Wider, longer trails establish the wearer before the first plates arrive.
const ignition: readonly Rail[] = [
  [25, 122, 268, -48, 272, 356, 475, 340, 0, 0],
  [24, 620, 184, 432, 326, 708, 456, 522, 0, 0],
  [38, 1150, 212, 810, 375, 1230, 341, 763, 0, 0],
  [161, 1430, 43, 1216, 403, 1304, 350, 1080, 0, 0],
];
const lead = .79;
const flight = (entry: boolean) => entry ? 318 : .132;
export function prismStreamStart(entry: boolean) {
  return PRISM_STREAMS[0][entry ? 9 : 8] - lead * flight(entry);
}

const colours = ["#52ddff", "#ff78e0", "#ffcc8c", "#f4fbff"];
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => x * x * (3 - 2 * x);
const count = 192;
// Fixed offsets, never the time since the last RAF. Moving backwards follows
// the same thread, including the scattered grains trailing each curl.
const seeds = new Float32Array(count * 4);
let seed = 173;
for (let i = 0; i < seeds.length; i++) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  seeds[i] = seed / 4294967296;
}

function cubic(a: number, b: number, c: number, d: number, t: number) {
  const s = 1 - t;
  return s * s * s * a + 3 * s * t * (s * b + t * c) + t * t * t * d;
}

function feed(ctx: CanvasRenderingContext2D, rail: Rail, u: number, index: number, fine: boolean, scan: boolean, intensity: number) {
  const [x, y, ax, ay, bx, by, tx, ty] = rail;
  const gain = intensity * ease(clamp(u * 4)) * ease(clamp((1 - u) * 4.8));
  const phase = u * 1.58;
  const face = index >= 10;
  const reach = face ? .72 : 1;
  // A narrow filament traces the centre of the stream. Both ends move,
  // leaving the engraved face and the already seated material clear.
  for (let side = 0; side < 2; side++) {
    const colour = colours[scan && index === 2 ? 2 : side];
    const left = clamp(phase - .58);
    const right = Math.min(1, phase);
    const sparkX = cubic(x, ax, bx, tx, right);
    const sparkY = cubic(y, ay, by, ty, right);
    // Split the leading edge into a few hairline filaments; the glint
    // rides the curve rather than being fixed above the shoulder.
    const cx = side ? 1024 - sparkX : sparkX;
    const radius = (scan ? 54 : 72) * reach;
    const light = ctx.createRadialGradient(cx, sparkY, 0, cx, sparkY, radius);
    light.addColorStop(0, "#efffff");
    light.addColorStop(.18, colour);
    light.addColorStop(1, "transparent");
    ctx.globalAlpha = gain * (scan ? .85 : .59);
    ctx.fillStyle = light;
    ctx.fillRect(cx - radius, sparkY - radius, 2 * radius, 2 * radius);
    ctx.strokeStyle = colour;
    for (let filament = -1; filament <= 1; filament++) {
      ctx.beginPath();
      for (let j = 0; j <= 16; j++) {
        const t = left + (right - left) * j / 16;
        const spread = Math.sin(j * Math.PI / 16) * filament * reach;
        const px = cubic(x, ax, bx, tx, t) + 9 * spread;
        const py = cubic(y, ay, by, ty, t) + spread * (scan ? 20 : 13) * Math.sin(9 * t + index);
        if (j === 0) ctx.moveTo(side ? 1024 - px : px, py);
        else ctx.lineTo(side ? 1024 - px : px, py);
      }
      ctx.globalAlpha = gain * (scan ? .22 : .12);
      ctx.lineWidth = (scan ? 14 : 19) * reach;
      ctx.stroke();
      ctx.globalAlpha = gain * (scan ? .84 : .48);
      ctx.lineWidth = (filament ? 1.35 : 3.3) * reach;
      ctx.stroke();
    }
    const grains = scan ? 64 : fine ? count : 144;
    for (let band = 0; band < 3; band++) {
      ctx.fillStyle = band === 0 ? colour : band === 1 ? colours[3] : colours[2];
      ctx.globalAlpha = gain * (band === 0 ? .78 : .9);
      ctx.beginPath();
      const start = band === 0 ? 0 : band === 1 ? 0.65 : 0.92;
      const end = band === 0 ? .65 : band === 1 ? .92 : 1;
      for (let i = Math.floor(grains * start); i < Math.floor(grains * end); i++) {
        const k = ((i + index * 31 + side * 71) % count) * 4;
        const t = phase - seeds[k] * .58;
        if (t <= 0 || t >= 1) continue;
        const spread = Math.sin(t * Math.PI);
        const angle = seeds[k + 1] * 6.283 + t * 8;
        const radius = reach * spread * (scan ? 42 : 65) * seeds[k + 2] ** 2;
        const px = cubic(x, ax, bx, tx, t) + Math.cos(angle) * radius;
        const py = cubic(y, ay, by, ty, t) + Math.sin(angle) * radius;
        const cx = side ? 1024 - px : px;
        const r = reach * (1.85 + 3.2 * seeds[k + 3]) * Math.min(1, spread * 4);
        ctx.moveTo(cx, py - r);
        ctx.lineTo(cx + r, py);
        ctx.lineTo(cx, py + r);
        ctx.lineTo(cx - r, py);
        ctx.closePath();
      }
      ctx.fill();
    }
  }
}

export function drawPrismStreams(ctx: CanvasRenderingContext2D, q: number, entry: boolean, fine: boolean) {
  const scan = entry ? (q - 70) / 250 : q / .07;
  // The short entry has its own full-suit ignition. A second bloom here
  // would fall inside the same second, particularly over the chest.
  const intensity = entry ? .36 : 1;
  const pulse = (q - .728) / .109;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  if (scan > 0 && scan < 1) {
    for (let i = 0; i < ignition.length; i++) {
      const u = (scan - i * .064) / .808;
      if (u > 0 && u < 1) feed(ctx, ignition[i], u, i, fine, true, intensity);
    }
  }
  for (let i = 0; i < PRISM_STREAMS.length; i++) {
    const rail = PRISM_STREAMS[i];
    const length = flight(entry) * (i >= 10 ? .65 : 1);
    const u = lead + (q - rail[entry ? 9 : 8]) / length;
    if (u > 0 && u < 1) feed(ctx, rail, u, i, fine, false, intensity);
  }
  if (!entry && pulse > 0 && q < .837) {
    const gain = ease(clamp(pulse / .39)) * ease(clamp((1 - pulse) / .61));
    const r = 110 + 345 * ease(pulse);
    const shine = ctx.createRadialGradient(512, 367, 0, 512, 367, r);
    shine.addColorStop(0, "#edffff");
    shine.addColorStop(.23, "#6acbfc");
    shine.addColorStop(1, "rgba(83,86,255,0)");
    ctx.globalAlpha = .77 * gain;
    ctx.fillStyle = shine;
    ctx.fillRect(512 - r, 367 - r, r * 2, r * 2);
    ctx.globalAlpha = gain * .65;
    ctx.fillStyle = colours[3];
    for (let i = 0; i < 24; i++) {
      const a = seeds[i] * Math.PI * 2;
      const d = r * (.5 + seeds[32 + i] * .9);
      const x = Math.cos(a), y = Math.sin(a);
      ctx.beginPath();
      ctx.moveTo(512 + x * d, 367 + y * d);
      ctx.lineTo(512 + x * d - y * 3, 367 + y * d + x * 3);
      ctx.lineTo(512 + x * (d + 26), 367 + y * (d + 26));
      ctx.fill();
    }
  }
  ctx.restore();
}
