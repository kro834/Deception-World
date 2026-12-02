/** Coordinates are registered to the front of the supplied 2:3 artwork.
 * Depth changes sign at each half turn so the rider can occlude the far strands. */
type Anchor = readonly [number, number];
type Vertex = { x: number; y: number; z: number; nx: number; ny: number };
type Coil = { start: number; end: number; thread: number; vertices: Vertex[] };
type Winding = { coils: Coil[]; enamel: readonly string[]; metal: string };
const STEPS = 64;
const TAU = Math.PI * 2;

export function buildWinding(waist: Anchor, chest: Anchor, ultra: boolean): Winding {
  const coils: Coil[] = [];
  function wind(from: Anchor, to: Anchor, start: number, end: number, radius: number, turns: number, tilt: number) {
    // Project a local helix around the limb axis. The tangent and normals are
    // measured in artwork pixels, then converted to unit coordinates.
    const dx = to[0] - from[0];
    const dy = (to[1] - from[1]) * 1.5;
    const length = Math.hypot(dx, dy);
    const ux = dx / length;
    const uy = dy / length;
    for (let thread = 0; thread < 2; thread++) {
      const vertices: Vertex[] = [];
      for (let i = 0; i <= STEPS; i++) {
        const t = i / STEPS;
        const spread = i === 0 || i === STEPS ? 0 : Math.sin(t * Math.PI) ** 0.63;
        const angle = (turns * t + thread * 0.5 + tilt) * TAU;
        const z = Math.sin(angle);
        const cross = radius * spread * Math.cos(angle);
        const along = radius * spread * z * 0.29;
        vertices.push({
          x: from[0] + dx * t - uy * cross + ux * along,
          y: from[1] + (dy * t + ux * cross + uy * along) / 1.5,
          z, nx: 0, ny: 0,
        });
      }
      for (let i = 0; i <= STEPS; i++) {
        const a = vertices[Math.max(0, i - 1)];
        const b = vertices[Math.min(STEPS, i + 1)];
        const vx = b.x - a.x;
        const vy = (b.y - a.y) * 1.5;
        const l = Math.hypot(vx, vy) || 1;
        vertices[i].nx = -vy / l;
        vertices[i].ny = vx / l;
      }
      coils.push({ start, end, thread, vertices });
    }
  }
  wind(waist, chest, 0.015, 0.34, 0.235, 1.95, 0.02);
  for (const side of [-1, 1]) {
    const shoulder: Anchor = [0.5 + side * 0.193, chest[1] - 0.045];
    const hip: Anchor = [0.5 + side * 0.067, waist[1] + 0.04];
    const delay = side > 0 ? 0.024 : 0;
    wind(chest, shoulder, 0.20 + delay, 0.41 + delay, 0.075, side * 0.98, 0.14);
    wind(shoulder, [0.5 + side * 0.255, 0.532], 0.31 + delay, 0.66 + delay, 0.09, side * 2.22, 0.25);
    wind(hip, [0.5 + side * 0.21, 0.948], 0.27 + delay, 0.78 + delay, 0.097, side * 2.9, -0.12);
  }
  wind(chest, [0.5, ultra ? 0.086 : 0.107], 0.674, 0.953, 0.129, -1.78, 0.12);
  return {
    coils,
    enamel: ultra ? ["#437efa", "#9967f8"] : ["#14ace8", "#e22c68"],
    metal: ultra ? "#ede5ff" : "#ffe0a0",
  };
}

export function drawWinding(ctx: CanvasRenderingContext2D, winding: Winding, p: number, w: number, h: number, front: boolean) {
  const ending = Math.min(1, Math.max(0, (0.97 - p) / 0.055));
  if (!ending || p <= 0) return;
  const tail = 0.55;
  ctx.save();
  for (const coil of winding.coils) {
    const head = (p - coil.start) / (coil.end - coil.start);
    if (head <= 0 || head >= 1 + tail) continue;
    const { vertices } = coil;
    const first = Math.max(1, Math.floor((head - tail) * STEPS) + 1);
    const last = Math.min(STEPS, Math.ceil(head * STEPS));
    for (let i = first; i <= last; i++) {
      const a = vertices[i - 1];
      const b = vertices[i];
      const depth = (a.z + b.z) / 2;
      if ((depth >= 0) !== front) continue;
      // Trim the leading edge to the fractional step; subframe scroll is continuous.
      const blend = Math.min(1, head * STEPS - i + 1);
      const bx = (a.x + (b.x - a.x) * blend) * w;
      const by = (a.y + (b.y - a.y) * blend) * h;
      const x = a.x * w;
      const y = a.y * h;
      const age = Math.max(0, head - i / STEPS) / tail;
      const light = Math.max(0, 1 - age);
      const surface = 0.64 + 0.36 * depth;
      const width = Math.max(1.3, w * 0.015) * surface * light * (0.56 + 0.44 * Math.sin(Math.PI * light));
      // A faceted enamel face with a bright bevel, pulled into a fine point at the head.
      ctx.globalAlpha = (front ? 0.91 : 0.58) * light * ending;
      ctx.fillStyle = winding.enamel[coil.thread];
      ctx.beginPath();
      ctx.moveTo(x + a.nx * width, y + a.ny * width);
      ctx.lineTo(bx + b.nx * width, by + b.ny * width);
      ctx.lineTo(bx - b.nx * width, by - b.ny * width);
      ctx.lineTo(x - a.nx * width, y - a.ny * width);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = Math.max(0.65, w * 0.0025 * surface);
      ctx.strokeStyle = i % 12 < 3 ? winding.metal : "#c9f2ff";
      ctx.beginPath();
      ctx.moveTo(x + a.nx * width, y + a.ny * width);
      ctx.lineTo(bx + b.nx * width, by + b.ny * width);
      ctx.stroke();
      if (front && i % 3 === 0 && light > 0.32) {
        // Overlapping, split-faced scales give the twist a readable pitch and direction.
        const swell = width * 1.5;
        ctx.fillStyle = winding.metal;
        ctx.globalAlpha *= 0.73;
        ctx.beginPath();
        ctx.moveTo(bx - b.nx * width, by - b.ny * width);
        ctx.lineTo(x + a.nx * swell, y + a.ny * swell);
        ctx.lineTo(x - a.nx * width * 0.28, y - a.ny * width * 0.28);
        ctx.closePath();
        ctx.fill();
      }
      if (i === last && head < 1) {
        const vx = b.x - a.x;
        const vy = (b.y - a.y) * h / w;
        const speed = Math.hypot(vx, vy) || 1;
        const dart = w * 0.023 * surface;
        const tx = vx / speed * dart;
        const ty = vy / speed * dart;
        ctx.globalAlpha = ending * Math.min(1, head * 12, (1 - head) * 12) * (front ? 1 : 0.63);
        ctx.fillStyle = winding.enamel[coil.thread];
        ctx.beginPath();
        ctx.moveTo(bx + tx, by + ty);
        ctx.lineTo(bx + b.nx * dart * 0.54, by + b.ny * dart * 0.54);
        ctx.lineTo(bx - tx * 0.78, by - ty * 0.78);
        ctx.lineTo(bx - b.nx * dart * 0.54, by - b.ny * dart * 0.54);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#eefbff";
        ctx.beginPath();
        ctx.moveTo(bx + tx, by + ty);
        ctx.lineTo(bx + b.nx * dart * 0.54, by + b.ny * dart * 0.54);
        ctx.lineTo(bx - tx * 0.42, by - ty * 0.42);
        ctx.closePath();
        ctx.fill();
      }
      // Separated facets at the tail read as individual nanites before joining the ribbon.
      if (i % 4 === 0 && age > 0.16) {
        const size = Math.max(1, w * 0.0043 * surface);
        const gap = width + size * (1 + age * 2);
        ctx.fillStyle = winding.metal;
        ctx.fillRect(bx - b.nx * gap - size / 2, by - b.ny * gap - size / 2, size, size);
      }
    }
  }
  ctx.restore();
}
