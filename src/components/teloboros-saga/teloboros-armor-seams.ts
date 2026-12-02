/** Registration in the two supplied 2:3 front views. A blade is traced from its
 * fitting, through its curved ridge, to its tip. Left/right armour is paired. */
import { buildWinding } from "./teloboros-winding.ts";
import type { TeloborosNanites } from "./teloboros-nanites.ts";

type Form = "max" | "ultra";
type Tone = "ice" | "ruby" | "gold" | "violet";
type Part = "belt" | "chest" | "shoulder" | "arm" | "leg" | "ribbon" | "helmet";
type Trace = readonly [Part, number, number, number, number, number, number, number, number, Tone];
type Node = { x: number; y: number; nx: number; ny: number; half: number };
type Seat = {
  x: number;
  y: number;
  angle: number;
  at: number;
  size: number;
  tone: Tone;
  lane: number;
  exit: number;
  width: number;
};
type Blade = {
  nodes: Node[];
  at: number;
  sweep: number;
  side: number;
  seats: Seat[];
  bounds: [number, number, number, number];
  textureX: number;
  textureY: number;
  textureW: number;
  textureH: number;
};
const TAU = Math.PI * 2;
const ASPECT = 1.5;
const STEPS = 18;
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (a: number, b: number, p: number) => {
  const t = clamp((p - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

// root x/y, curve control x/y, tip x/y, widest half-span, centre of seating, enamel.
const BODY: readonly Trace[] = [
  ["belt", 0.475, 0.406, 0.433, 0.392, 0.382, 0.389, 0.016, 0.095, "gold"],
  ["belt", 0.473, 0.419, 0.413, 0.434, 0.357, 0.435, 0.013, 0.145, "ice"],
  ["chest", 0.49, 0.291, 0.449, 0.258, 0.364, 0.237, 0.017, 0.225, "ice"],
  ["chest", 0.49, 0.304, 0.426, 0.282, 0.362, 0.255, 0.019, 0.261, "ice"],
  ["chest", 0.494, 0.326, 0.435, 0.313, 0.374, 0.275, 0.016, 0.293, "ruby"],
  ["chest", 0.491, 0.371, 0.454, 0.331, 0.404, 0.303, 0.016, 0.327, "ruby"],
  ["arm", 0.315, 0.253, 0.323, 0.295, 0.282, 0.352, 0.021, 0.377, "ice"],
  ["arm", 0.302, 0.282, 0.273, 0.316, 0.266, 0.366, 0.015, 0.409, "ruby"],
  ["arm", 0.233, 0.338, 0.225, 0.37, 0.265, 0.411, 0.017, 0.452, "gold"],
  ["arm", 0.283, 0.353, 0.269, 0.395, 0.241, 0.435, 0.02, 0.486, "ice"],
  ["arm", 0.208, 0.367, 0.206, 0.406, 0.252, 0.454, 0.014, 0.527, "ruby"],
  ["arm", 0.265, 0.412, 0.246, 0.447, 0.252, 0.475, 0.015, 0.561, "ice"],
  ["arm", 0.24, 0.47, 0.223, 0.494, 0.248, 0.527, 0.013, 0.608, "gold"],
  ["leg", 0.458, 0.438, 0.398, 0.475, 0.345, 0.543, 0.023, 0.296, "ice"],
  ["leg", 0.429, 0.464, 0.387, 0.52, 0.365, 0.59, 0.022, 0.35, "gold"],
  ["leg", 0.47, 0.487, 0.435, 0.552, 0.424, 0.607, 0.016, 0.402, "ruby"],
  ["leg", 0.363, 0.578, 0.339, 0.616, 0.348, 0.667, 0.02, 0.454, "ice"],
  ["leg", 0.406, 0.594, 0.392, 0.64, 0.363, 0.7, 0.019, 0.497, "gold"],
  ["leg", 0.391, 0.667, 0.363, 0.711, 0.345, 0.755, 0.022, 0.555, "ruby"],
  ["leg", 0.349, 0.694, 0.307, 0.731, 0.335, 0.797, 0.016, 0.592, "ice"],
  ["leg", 0.374, 0.727, 0.354, 0.783, 0.328, 0.837, 0.017, 0.629, "ruby"],
  ["leg", 0.341, 0.801, 0.301, 0.852, 0.292, 0.886, 0.019, 0.675, "gold"],
  ["leg", 0.314, 0.881, 0.302, 0.929, 0.258, 0.955, 0.018, 0.723, "ice"],
  ["helmet", 0.483, 0.155, 0.443, 0.126, 0.42, 0.084, 0.013, 0.785, "ice"],
  ["helmet", 0.497, 0.144, 0.463, 0.109, 0.44, 0.074, 0.011, 0.839, "ice"],
  ["helmet", 0.484, 0.117, 0.428, 0.073, 0.408, 0.016, 0.012, 0.867, "ruby"],
  ["helmet", 0.486, 0.155, 0.491, 0.169, 0.498, 0.184, 0.01, 0.912, "ice"],
];
const SHOULDERS: Record<Form, readonly Trace[]> = {
  max: [
    ["shoulder", 0.346, 0.211, 0.302, 0.161, 0.231, 0.123, 0.015, 0.274, "gold"],
    ["shoulder", 0.337, 0.209, 0.221, 0.138, 0.112, 0.179, 0.022, 0.301, "ice"],
    ["shoulder", 0.335, 0.219, 0.225, 0.172, 0.11, 0.243, 0.024, 0.329, "gold"],
    ["shoulder", 0.337, 0.228, 0.233, 0.201, 0.168, 0.275, 0.023, 0.35, "ice"],
    ["shoulder", 0.342, 0.235, 0.267, 0.237, 0.224, 0.302, 0.017, 0.376, "ice"],
  ],
  ultra: [
    ["shoulder", 0.351, 0.202, 0.334, 0.149, 0.315, 0.091, 0.015, 0.28, "violet"],
    ["shoulder", 0.34, 0.202, 0.267, 0.157, 0.184, 0.101, 0.024, 0.299, "ice"],
    ["shoulder", 0.332, 0.209, 0.221, 0.164, 0.133, 0.147, 0.02, 0.318, "violet"],
    ["shoulder", 0.337, 0.22, 0.214, 0.181, 0.094, 0.2, 0.022, 0.335, "ice"],
    ["shoulder", 0.333, 0.226, 0.202, 0.224, 0.099, 0.265, 0.02, 0.353, "violet"],
    ["shoulder", 0.35, 0.232, 0.251, 0.254, 0.154, 0.298, 0.017, 0.371, "ice"],
  ],
};
const RIBBONS: Record<Form, readonly Trace[]> = {
  max: [
    ["ribbon", 0.222, 0.273, 0.119, 0.317, 0.093, 0.381, 0.017, 0.513, "ice"],
    ["ribbon", 0.093, 0.378, 0.074, 0.444, 0.172, 0.469, 0.015, 0.579, "ruby"],
    ["ribbon", 0.197, 0.484, 0.072, 0.531, 0.11, 0.6, 0.017, 0.641, "ice"],
    ["ribbon", 0.225, 0.637, 0.108, 0.706, 0.178, 0.781, 0.014, 0.703, "ruby"],
  ],
  ultra: [
    ["ribbon", 0.227, 0.267, 0.094, 0.326, 0.059, 0.401, 0.013, 0.51, "ice"],
    ["ribbon", 0.06, 0.404, 0.032, 0.446, 0.062, 0.515, 0.014, 0.574, "violet"],
    ["ribbon", 0.164, 0.486, 0.116, 0.553, 0.187, 0.598, 0.014, 0.638, "ice"],
    ["ribbon", 0.203, 0.608, 0.046, 0.692, 0.08, 0.79, 0.023, 0.701, "violet"],
    ["ribbon", 0.081, 0.783, 0.089, 0.854, 0.182, 0.908, 0.014, 0.75, "ice"],
  ],
};
const RELATIVE_ROUTES: Record<Part, number> = {
  belt: 0,
  chest: 0,
  shoulder: 2,
  arm: 4,
  leg: 6,
  ribbon: 4,
  helmet: 14,
};
const foliage = (s: number) =>
  (0.16 + 0.84 * Math.pow(Math.sin(Math.PI * s), 0.72)) * (1 - 0.76 * s * s * s);

function sourceY(y: number, part: Part, form: Form) {
  if (form === "max" || part === "shoulder" || part === "ribbon") return y;
  // Ultra's shoulders have their own tracings. The other fittings share body
  // proportions but its reactor, gauntlets and knees sit higher in the print.
  return y - 0.025 * (1 - smooth(0.66, 0.995, y)) * smooth(0.012, 0.12, y);
}

function materialTone(pixels: Uint8ClampedArray, i: number, form: Form, fallback: Tone): Tone {
  const r = pixels[i],
    g = pixels[i + 1],
    b = pixels[i + 2];
  if (form === "ultra") return b > g * 1.24 && r > g * 1.1 ? "violet" : "ice";
  if (r > g * 1.34 && r > b * 1.1) return "ruby";
  if (r > 1.08 * g && g > b * 1.15) return "gold";
  if (b > g * 1.25 && r > g * 1.13) return "violet";
  return Math.max(r, g, b) - Math.min(r, g, b) > 30 ? "ice" : fallback;
}

export function registerArmorSeams(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  form: Form,
  waist: readonly [number, number],
  chest: readonly [number, number],
) {
  const winding = buildWinding(waist, chest, form === "ultra");
  const ids = new Int16Array(width * height).fill(-1);
  const along = new Uint8Array(width * height);
  const ridge = new Uint8Array(width * height);
  const ownership = new Float32Array(width * height);
  const blades: Blade[] = [];
  for (const trace of [...BODY, ...SHOULDERS[form], ...RIBBONS[form]]) {
    const [part, ax, rawAy, bx, rawBy, cx, rawCy, half, when, tone] = trace;
    const ay = sourceY(rawAy, part, form),
      by = sourceY(rawBy, part, form),
      cy = sourceY(rawCy, part, form);
    for (const side of [-1, 1]) {
      const mirror = (x: number) => (side < 0 ? x : 1 - x);
      const sweep = form === "max" ? 0.039 : 0.021;
      const at = form === "max" ? when + (side > 0 ? 0.019 : 0) : Math.round(when / 0.032) * 0.032;
      const nodes: Node[] = [];
      let left = 1,
        right = 0,
        top = 1,
        bottom = 0;
      for (let k = 0; k <= STEPS; k++) {
        const s = k / STEPS,
          u = 1 - s;
        const x = mirror(u * u * ax + 2 * u * s * bx + s * s * cx),
          y = u * u * ay + 2 * u * s * by + s * s * cy;
        const dx = (side < 0 ? 1 : -1) * (u * (bx - ax) + s * (cx - bx)),
          dy = (u * (by - ay) + s * (cy - by)) * ASPECT;
        const length = Math.hypot(dx, dy) || 1;
        const node = { x, y, nx: -dy / length, ny: dx / length, half: half * foliage(s) };
        nodes.push(node);
        left = Math.min(left, x - Math.abs(node.nx) * node.half);
        right = Math.max(right, x + Math.abs(node.nx) * node.half);
        top = Math.min(top, y - (Math.abs(node.ny) * node.half) / ASPECT);
        bottom = Math.max(bottom, y + (Math.abs(node.ny) * node.half) / ASPECT);
      }
      const blade: Blade = {
        nodes,
        at,
        sweep,
        side,
        seats: [],
        bounds: [left, top, right, bottom],
        textureX: 0,
        textureY: 0,
        textureW: 0,
        textureH: 0,
      };
      const id = blades.length;
      blades.push(blade);
      for (let k = 1; k <= STEPS; k++) {
        const a = nodes[k - 1],
          b = nodes[k];
        const dx = b.x - a.x,
          dy = (b.y - a.y) * ASPECT,
          len2 = dx * dx + dy * dy || 1;
        const inverseLength = 1 / Math.sqrt(len2);
        const pad = Math.max(a.half, b.half);
        const x0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - pad) * width)),
          x1 = Math.min(width - 1, Math.ceil((Math.max(a.x, b.x) + pad) * width));
        const y0 = Math.max(0, Math.floor((Math.min(a.y, b.y) - pad / ASPECT) * height)),
          y1 = Math.min(height - 1, Math.ceil((Math.max(a.y, b.y) + pad / ASPECT) * height));
        for (let py = y0; py <= y1; py++)
          for (let px = x0; px <= x1; px++) {
            const i = py * width + px;
            if (pixels[i * 4 + 3] < 30) continue;
            const vx = (px + 0.5) / width - a.x,
              vy = ((py + 0.5) / height - a.y) * ASPECT;
            const t = (vx * dx + vy * dy) / len2;
            if (t < 0 || t > 1) continue;
            const d = (Math.abs(vx * dy - vy * dx) * inverseLength) / mix(a.half, b.half, t);
            const score = 1 - d;
            if (score <= ownership[i]) continue;
            ownership[i] = score;
            ids[i] = id;
            along[i] = Math.round(((k - 1 + t) / STEPS) * 255);
            ridge[i] = Math.round(clamp(d) * 255);
          }
      }
      // Stagger units across each real ridge, with both transport threads
      // meeting the same fitting. Never dock on the transparent background.
      const route =
        RELATIVE_ROUTES[part] +
        (side > 0 && ["shoulder", "arm", "leg", "ribbon"].includes(part) ? 6 : 0);
      for (let j = 0; j < 5; j++) {
        const k = 2 + j * 3,
          node = nodes[k],
          thread = j % 2;
        const transverse = (thread ? 0.44 : -0.44) * node.half;
        const x = node.x + node.nx * transverse,
          y = node.y + (node.ny * transverse) / ASPECT;
        const px = Math.floor(x * width),
          py = Math.floor(y * height),
          ix = (py * width + px) * 4;
        if (px < 0 || py < 0 || px >= width || py >= height || pixels[ix + 3] < 110) continue;
        const lane = route + thread,
          vertices = winding.coils[lane].vertices;
        let exit = 7,
          nearest = Infinity;
        for (let v = 7; v < vertices.length; v++) {
          const p = vertices[v],
            d = (x - p.x) ** 2 + ((y - p.y) * ASPECT) ** 2 + Math.max(0, -p.z) * 0.006;
          if (d < nearest) {
            nearest = d;
            exit = v;
          }
        }
        const end = nodes[Math.min(k + 1, STEPS)],
          angle = Math.atan2((end.y - node.y) * ASPECT, end.x - node.x);
        blade.seats.push({
          x,
          y,
          lane,
          exit,
          angle,
          at: at + sweep * (k / STEPS - 0.5),
          size: j === 2 ? 0.039 : 0.0185 + 0.004 * (j % 3),
          width: node.half,
          tone: materialTone(pixels, ix, form, tone),
        });
      }
    }
  }
  return { blades, ids, along, ridge, winding, form };
}
export type RegisteredArmorSeams = ReturnType<typeof registerArmorSeams>;

export function seamTime(seams: RegisteredArmorSeams, index: number, fallback: number) {
  const id = seams.ids[index];
  // The surrounding enamel follows the fitted skeleton. Its brighter source
  // pixels should arrive just after the clamps, leaving the open metal legible.
  if (id < 0) return fallback + 0.044 * smooth(0.09, 0.21, fallback) * (1 - smooth(0.70, 0.90, fallback));
  const blade = seams.blades[id];
  const time = blade.at + blade.sweep * (seams.along[index] / 255 - 0.5);
  // The edge seats first and its centre closes onto the substrate immediately after.
  return time + (1 - seams.ridge[index] / 255) * 0.006;
}

export function bakeSeamTextures(seams: RegisteredArmorSeams, image: HTMLImageElement) {
  const resolution = Math.min(820, image.naturalWidth);
  const atlas = document.createElement("canvas");
  const atlasWidth = resolution;
  const scaleY = resolution * ASPECT;
  let x = 1,
    y = 1,
    rowHeight = 0;
  for (const blade of seams.blades) {
    const [left, top, right, bottom] = blade.bounds;
    blade.textureW = Math.ceil((right - left) * resolution) + 2;
    blade.textureH = Math.ceil((bottom - top) * scaleY) + 2;
    if (x + blade.textureW + 1 > atlasWidth) {
      x = 1;
      y += rowHeight + 2;
      rowHeight = 0;
    }
    blade.textureX = x;
    blade.textureY = y;
    x += blade.textureW + 2;
    rowHeight = Math.max(rowHeight, blade.textureH);
  }
  atlas.width = atlasWidth;
  atlas.height = y + rowHeight + 2;
  const ctx = atlas.getContext("2d");
  if (!ctx) return null;
  for (const blade of seams.blades) {
    const [left, top, right, bottom] = blade.bounds;
    const w = blade.textureW - 2,
      h = blade.textureH - 2;
    ctx.save();
    ctx.beginPath();
    for (const side of [-1, 1]) {
      for (let i = 0; i < blade.nodes.length; i++) {
        const n = blade.nodes[side < 0 ? i : STEPS - i];
        const px = blade.textureX + 1 + ((n.x + side * n.nx * n.half - left) / (right - left)) * w;
        const py =
          blade.textureY + 1 + ((n.y + (side * n.ny * n.half) / ASPECT - top) / (bottom - top)) * h;
        if (side < 0 && i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
    }
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(
      image,
      left * image.naturalWidth,
      top * image.naturalHeight,
      (right - left) * image.naturalWidth,
      (bottom - top) * image.naturalHeight,
      blade.textureX + 1,
      blade.textureY + 1,
      w,
      h,
    );
    ctx.restore();
  }
  return atlas;
}

export function drawSeatingBlades(
  ctx: CanvasRenderingContext2D,
  seams: RegisteredArmorSeams,
  atlas: HTMLCanvasElement | null,
  w: number,
  h: number,
  p: number,
) {
  if (!atlas) return;
  for (const blade of seams.blades) {
    const q = (p - blade.at + 0.06) / 0.096;
    if (q <= 0 || q >= 1 || !blade.seats.length) continue;
    const settle = smooth(0.05, 0.72, q),
      alpha = smooth(0, 0.2, q) * (1 - smooth(0.68, 1, q));
    const n = blade.nodes[8],
      [left, top, right, bottom] = blade.bounds;
    const lift = (1 - settle) * w * (seams.form === "max" ? 0.074 : 0.052);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(n.x * w + n.nx * lift, n.y * h + n.ny * lift);
    ctx.rotate(blade.side * (1 - settle) * 0.22);
    const tangent = Math.atan2(-n.nx, n.ny);
    ctx.rotate(tangent);
    ctx.scale(1, 0.64 + 0.36 * settle);
    ctx.rotate(-tangent);
    ctx.drawImage(
      atlas,
      blade.textureX + 1,
      blade.textureY + 1,
      blade.textureW - 2,
      blade.textureH - 2,
      (left - n.x) * w,
      (top - n.y) * h,
      (right - left) * w,
      (bottom - top) * h,
    );
    ctx.restore();
  }
}

export function drawSeamNanites(
  ctx: CanvasRenderingContext2D,
  seams: RegisteredArmorSeams,
  nanites: TeloborosNanites | null,
  w: number,
  h: number,
  p: number,
  front: boolean,
) {
  if (!nanites || p <= 0 || p >= 0.97) return;
  const flight = seams.form === "max" ? 0.159 : 0.141;
  for (const blade of seams.blades) {
    if (p < blade.at - flight - blade.sweep || p > blade.at + blade.sweep + 0.024) continue;
    for (const seat of blade.seats) {
      const q = (p - seat.at + flight) / flight;
      if (q <= 0 || q >= 1.14) continue;
      const rail = seams.winding.coils[seat.lane].vertices;
      const u = smooth(0, 0.65, q) * seat.exit,
        i = Math.min(rail.length - 2, Math.floor(u)),
        a = rail[i],
        b = rail[i + 1],
        t = u - i;
      const railX = mix(a.x, b.x, t),
        railY = mix(a.y, b.y, t),
        railZ = mix(a.z, b.z, t);
      const align = smooth(0.45, 0.84, q),
        lock = smooth(0.77, 1, q);
      const nx = -Math.sin(seat.angle),
        ny = Math.cos(seat.angle);
      const lift = (1 - lock) * (0.025 + seat.width * 0.48) * blade.side;
      const x = mix(railX, seat.x + nx * lift, align),
        y = mix(railY, seat.y + (ny * lift) / ASPECT, align);
      const z = mix(railZ, 1, align);
      if (z >= 0 !== front) continue;
      const pathAngle = Math.atan2((b.y - a.y) * ASPECT, b.x - a.x);
      const shortest = Math.atan2(
        Math.sin(seat.angle - pathAngle),
        Math.cos(seat.angle - pathAngle),
      );
      const angle = pathAngle + shortest * align;
      const face = mix(railZ, 0.94, align) + 0.05 * Math.sin(q * TAU) * align * (1 - lock);
      const close = smooth(0.52, 0.96, q);
      const fade = smooth(0, 0.12, q) * (1 - smooth(0.91, 1.14, q));
      const diameter =
        Math.max(seat.size > 0.03 ? 8 : 4.4, w * seat.size) *
        (0.84 + 0.16 * Math.max(0, z)) *
        (1 - 0.24 * lock);
      ctx.save();
      ctx.globalAlpha = fade * smooth(0, 0.045, p) * (front ? 0.99 : 0.72);
      nanites.draw(
        ctx,
        x * w,
        y * h,
        diameter,
        angle,
        face,
        close,
        seat.tone,
        smooth(0.75, 0.94, q) * (1 - smooth(0.98, 1.14, q)),
      );
      ctx.restore();
    }
  }
}
