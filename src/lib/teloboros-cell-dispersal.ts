/** Coordinates follow the original artwork. The local plate changes at beat. */
export type DispersalCell = {
  x: number;
  y: number;
  beat: number;
  seed: number;
  strength: number;
  tone: number;
};

const paints = [
  ["#328da8", "#b4f7fd"],
  ["#8299b0", "#e6f4ff"],
  ["#a93a59", "#ffc2c6"],
  ["#354459", "#7fadc3"],
] as const;

export const CELL_FLIGHT_RADIUS = 0.16;

/** Integer noise shared by the mask and the fragments. */
export function cellNoise(seed: number) {
  const n = Math.imul(seed ^ (seed >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** Outgoing fragments lift off while a second population condenses in place.
 * Both trajectories have the same position whenever the playhead is revisited. */
export function drawDispersalCells(
  ctx: CanvasRenderingContext2D,
  cells: readonly DispersalCell[],
  width: number,
  height: number,
  progress: number,
) {
  ctx.save();
  for (const { x, y, beat, seed, strength, tone } of cells) {
    const local = (progress - beat) / CELL_FLIGHT_RADIUS;
    if (local <= -1 || local >= 1 || strength <= 0) continue;
    const incoming = (seed & 1) !== 0;
    const age = (1 + (incoming ? -local : local)) * 0.5;
    const variation = cellNoise(seed * 1193);
    const sideways = (x < 0.5 ? -1 : 1) * (0.028 + variation * 0.115);
    const lift = (cellNoise(seed * 7919) - 0.62) * 0.16;
    const flight = age * age;
    const cx = (x + sideways * flight) * width;
    const cy = (y + lift * flight - 0.009 * Math.sin(Math.PI * age)) * height;
    const envelope = Math.sin(Math.PI * age);
    const radius = width * (0.0025 + 0.009 * variation * variation) * (0.5 + envelope * 0.5);
    const a = (variation - 0.5) * 2 + (incoming ? -1 : 1) * age * 2.2;
    const ux = Math.cos(a) * radius,
      uy = Math.sin(a) * radius;
    const vx = -uy * 0.62,
      vy = ux * 0.62;
    const [base, rim] = paints[tone];
    ctx.globalAlpha = strength * envelope * envelope;
    ctx.fillStyle = base;
    ctx.beginPath();
    ctx.moveTo(cx - ux, cy - uy);
    ctx.lineTo(cx - ux * 0.48 + vx, cy - uy * 0.48 + vy);
    ctx.lineTo(cx + ux * 0.65 + vx, cy + uy * 0.65 + vy);
    ctx.lineTo(cx + ux, cy + uy);
    ctx.lineTo(cx + ux * 0.48 - vx, cy + uy * 0.48 - vy);
    ctx.lineTo(cx - ux * 0.65 - vx, cy - uy * 0.65 - vy);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = rim;
    ctx.beginPath();
    ctx.moveTo(cx - ux, cy - uy);
    ctx.lineTo(cx - ux * 0.65 - vx, cy - uy * 0.65 - vy);
    ctx.lineTo(cx + ux * 0.48 - vx, cy + uy * 0.48 - vy);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}
