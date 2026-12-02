import { sampleTeloborosRail, type PortraitPoint as Point } from "./teloboros-rail.ts";

type Form = "max" | "ultra";
const CIRCLE = Math.PI * 2;
const STEPS = 180;
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const ease = (n: number) => { const t = clamp(n); return t * t * (3 - 2 * t); };

// Landmarks are in the owner's full-length front views. Max has a plated
// upper tail and two visible relays. Ultra's long lower bands carry the pulse
// on that artwork, which does not show separate flying units.
const MAX_CHEST: Point = [0.517, 0.272];
const ULTRA_CHEST: Point = [0.5, 0.242];
const MAX_TAIL: readonly Point[] = [
  [0.62, 0.187], [0.633, 0.119], [0.667, 0.064], [0.728, 0.039],
  [0.786, 0.041], [0.840, 0.072], [0.857, 0.111], [0.839, 0.157], [0.831, 0.197],
];
const MAX_RIBBON: readonly Point[] = [
  MAX_CHEST, [0.594, 0.244], [0.665, 0.219], [0.743, 0.259],
  [0.858, 0.325], [0.916, 0.384], [0.889, 0.433], [0.794, 0.469],
  [0.739, 0.479], [0.632, 0.415], [0.507, 0.410], [0.490, 0.343], MAX_CHEST,
];
const ULTRA_RIBBON: readonly Point[] = [
  ULTRA_CHEST, [0.578, 0.220], [0.651, 0.207], [0.738, 0.276], [0.832, 0.374],
  [0.904, 0.465], [0.942, 0.541], [0.924, 0.604], [0.845, 0.663], [0.777, 0.722],
  [0.751, 0.827], [0.795, 0.877], [0.762, 0.779], [0.696, 0.623],
  [0.626, 0.475], [0.547, 0.397], [0.500, 0.388], [0.475, 0.31], ULTRA_CHEST,
];
const MAX_RELAY: readonly Point[] = [
  MAX_CHEST, [0.423, 0.257], [0.351, 0.218], [0.299, 0.164], [0.222, 0.119],
  [0.191, 0.069], [0.257, 0.065], [0.328, 0.092], [0.338, 0.161],
  [0.363, 0.214], [0.451, 0.246], MAX_CHEST,
];

type Rail = { x: Float32Array; y: Float32Array };

// Sample by distance in the original 2:3 portrait. Mirroring was used only
// for the paired bands, and never for the illustrated tail or external bits.
function byDistance(knots: readonly Point[]): Rail {
  const points = sampleTeloborosRail(knots, STEPS, 1.5);
  return { x: Float32Array.from(points, point => point[0]), y: Float32Array.from(points, point => point[1]) };
}

function packet(ctx: CanvasRenderingContext2D, path: Rail, travel: number,
  w: number, h: number, color: string, strength: number) {
  if (travel <= 0 || strength <= 0) return;
  const head = (travel % 1) * STEPS;
  const index = Math.floor(head);
  const f = head - index;
  const endX = (path.x[index] + (path.x[index + 1] - path.x[index]) * f) * w;
  const endY = (path.y[index] + (path.y[index + 1] - path.y[index]) * f) * h;
  for (let stroke = 0; stroke < 2; stroke++) {
    const length = stroke ? 9 : 16;
    ctx.beginPath();
    for (let j = -length; j <= 0; j++) {
      const at = (index + j + STEPS) % STEPS;
      if (j === -length) ctx.moveTo(path.x[at] * w, path.y[at] * h);
      else ctx.lineTo(path.x[at] * w, path.y[at] * h);
    }
    ctx.lineTo(endX, endY);
    ctx.strokeStyle = stroke ? "#edfbff" : color;
    ctx.lineWidth = Math.max(stroke ? 0.8 : 2.0, w * (stroke ? 0.004 : 0.015));
    ctx.globalAlpha = strength * (stroke ? 0.92 : 0.5);
    ctx.stroke();
  }
}

// A rim glints across the shingled tail only while the pulse is beside it.
function scales(ctx: CanvasRenderingContext2D, path: Rail, q: number, w: number, h: number, gain: number) {
  if (q < 0 || q > 1.2) return;
  for (let i = 1; i < 13; i++) {
    const at = Math.round(i / 13 * STEPS);
    const phase = 1 - Math.abs(q - i / 13) / 0.12;
    if (phase <= 0) continue;
    const a = Math.atan2((path.y[at + 1] - path.y[at - 1]) * h, (path.x[at + 1] - path.x[at - 1]) * w);
    const v = (0.008 + 0.009 * Math.sin(i / 13 * Math.PI)) * w;
    ctx.save();
    ctx.translate(path.x[at] * w, path.y[at] * h);
    ctx.rotate(a);
    ctx.globalAlpha = gain * phase * 0.9;
    ctx.beginPath();
    ctx.moveTo(-v * 0.65, -v); ctx.lineTo(v * 0.24, -v * 0.20);
    ctx.lineTo(v * 0.42, v * 0.12); ctx.lineTo(-v * 0.32, v);
    ctx.strokeStyle = "#fff0c9"; ctx.lineWidth = Math.max(0.8, w * 0.0038); ctx.stroke();
    ctx.restore();
  }
}

export function createTeloborosCircuit(form: Form) {
  const ultra = form === "ultra";
  const chest = ultra ? ULTRA_CHEST : MAX_CHEST;
  const ribbon = ultra ? ULTRA_RIBBON : MAX_RIBBON;
  const right = byDistance(ribbon);
  const left = byDistance(ribbon.map(([x, y], i) =>
    i === 0 || i === ribbon.length - 1 ? chest : [1 - x, y] as Point));
  const relays = ultra ? null : byDistance(MAX_RELAY);
  const tail = ultra ? null : byDistance(MAX_TAIL);
  const upper = ultra ? null : byDistance([chest, [0.586, 0.226], ...MAX_TAIL,
    [0.817, 0.17], [0.802, 0.109], [0.78, 0.062], [0.720, 0.065],
    [0.666, 0.120], [0.648, 0.203], [0.602, 0.246], chest]);
  return (ctx: CanvasRenderingContext2D, w: number, h: number, progress: number, visibility = 1) => {
    if (progress <= 0.214 || progress >= 0.958 || visibility <= 0) return;
    const gain = clamp(visibility) * ease((progress - 0.214) / 0.081) * ease((0.958 - progress) / 0.10);
    const clock = (progress - 0.263) * (ultra ? 4.4 : 3.2);
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    packet(ctx, right, clock, w, h, ultra ? "#a080ff" : "#00aaff", gain);
    packet(ctx, left, clock - (ultra ? 0 : 0.14), w, h, ultra ? "#39dcff" : "#f15b87", gain);
    if (upper && relays && tail) {
      packet(ctx, upper, clock - 0.34, w, h, "#85bbff", gain * 0.87);
      packet(ctx, relays, clock - 0.56, w, h, "#a4e8ff", gain * 0.72);
      if (clock > 0.34) scales(ctx, tail, (((clock - 0.34) % 1) - 0.15) * 2.9, w, h, gain);
    }
    // Only the blue-white energy turns. The armour and reactor housing stay seated.
    const rotor = (progress - 0.214) * (ultra ? 17 : 12);
    const cx = chest[0] * w, cy = chest[1] * h;
    for (let arm = 0; arm < 3; arm++) {
      ctx.beginPath();
      for (let j = 0; j <= 14; j++) {
        const t = j / 14, radius = w * (0.006 + 0.067 * t);
        const angle = rotor + arm * CIRCLE / 3 - t * 2.18;
        const x = cx + Math.cos(angle) * radius, y = cy + Math.sin(angle) * radius * 0.83;
        if (!j) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = arm === 1 && ultra ? "#bc9fff" : "#98edff";
      ctx.lineWidth = Math.max(0.95, w * 0.0052);
      ctx.globalAlpha = gain * 0.72; ctx.stroke();
    }
    ctx.restore();
  };
}
