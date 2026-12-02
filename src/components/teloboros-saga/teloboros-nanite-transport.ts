/** Articulated delivery trains. Each paired helix wraps in front of and behind
 * the actual silhouette. Its leading clamps peel out into successive fittings,
 * so a train visibly loses length as its cells become the local armour. */
import type { RegisteredArmorSeams } from "./teloboros-armor-seams.ts";
import type { NaniteTone, TeloborosNanites } from "./teloboros-nanites.ts";

type Pair = readonly [number, number];
type Fitting = { x: number; y: number; angle: number };
type Delivery = {
  from: Pair;
  target: Pair;
  bow: number;
  radius: number;
  turns: number;
  lead: number;
  end: number;
  phase: number;
  direction: number;
  scale: number;
  outward: number;
  fittings: Fitting[];
  tones: readonly NaniteTone[];
};
const PI2 = Math.PI * 2;
const ASPECT = 1.5;
const COUNT = 11;
const GAP = 0.031;
const clamp = (t: number) => Math.max(0, Math.min(1, t));
const smooth = (lo: number, hi: number, t: number) => {
  const s = clamp((t - lo) / (hi - lo));
  return s * s * (3 - 2 * s);
};
const mix = (a: number, b: number, q: number) => a + (b - a) * q;

export function buildNaniteDeliveries(seams: RegisteredArmorSeams, waist: Pair, chest: Pair) {
  const ultra = seams.form === "ultra";
  const seats = seams.blades.flatMap((blade) => blade.seats);
  if (!seats.length) return [];
  const deliveries: Delivery[] = [];
  const tones: readonly NaniteTone[] = ultra ? ["ice", "violet"] : ["ice", "ruby"];
  function add(
    from: Pair,
    target: Pair,
    lead: number,
    end: number,
    radius: number,
    turns: number,
    phase: number,
    direction: number,
    bow: number,
    scale: number,
    outward = 0,
  ) {
    const distance = (s: Fitting) => (s.x - target[0]) ** 2 + ((s.y - target[1]) * ASPECT) ** 2;
    // The last links fan into neighbouring physical sockets instead of piling
    // onto one dot. This is computed only when the source artwork changes.
    const fittings = [...seats].sort((a, b) => distance(a) - distance(b)).slice(0, COUNT);
    deliveries.push({
      from,
      target,
      bow,
      radius,
      turns,
      lead,
      end,
      phase,
      direction,
      scale,
      outward,
      fittings,
      tones,
    });
  }
  // The trunk is wide enough to expose the rear thread outside the body's
  // silhouette. Each branch then wraps around its own limb rather than the page.
  add(waist, chest, 0.008, 0.334, 0.41, 1.52, -0.13, 1, -0.03, 1.13);
  for (const side of [-1, 1]) {
    const delay = ultra ? 0 : side < 0 ? 0 : 0.032;
    const shoulder: Pair = [0.5 + side * 0.165, ultra ? 0.207 : 0.222];
    const hip: Pair = [0.5 + side * 0.075, ultra ? 0.414 : 0.443];
    add(
      chest,
      [0.5 + side * 0.273, ultra ? 0.181 : 0.202],
      0.132 + delay,
      0.393 + delay,
      0.17,
      1.17,
      0.08,
      side,
      -0.023,
      1,
      side * 0.26,
    );
    add(
      shoulder,
      [0.5 + side * 0.252, ultra ? 0.397 : 0.428],
      0.297 + delay,
      0.564 + delay,
      0.16,
      1.46,
      0.05,
      side,
      0.035,
      1.04,
      side * 0.071,
    );
    add(
      hip,
      [0.5 + side * 0.156, ultra ? 0.737 : 0.774],
      0.376 + delay,
      0.706 + delay,
      0.155,
      1.7,
      -0.12,
      side,
      0.018,
      0.96,
    );
  }
  add(chest, [0.498, ultra ? 0.119 : 0.145], 0.648, 0.897, 0.23, 1.53, 0.16, -1, 0.016, 1.04);
  return deliveries;
}

type Position = { x: number; y: number; z: number; angle: number; roll: number; closure: number };
function pose(delivery: Delivery, lane: number, link: number, q: number, out: Position) {
  const fitting = delivery.fittings[(link + lane * 3) % delivery.fittings.length];
  const t = clamp(q / 0.87);
  const u = t * (0.79 + 0.21 * t);
  const dx = delivery.target[0] - delivery.from[0];
  const dy = (delivery.target[1] - delivery.from[1]) * ASPECT;
  const length = Math.hypot(dx, dy) || 1;
  const nx = -dy / length,
    ny = dx / length;
  const around = PI2 * (delivery.phase + delivery.direction * delivery.turns * u + lane * 0.5);
  const depth = Math.sin(around);
  const width = delivery.radius * Math.sin(Math.PI * u) ** 0.73;
  const lateral = Math.cos(around) * width;
  const longitudinal = depth * width * 0.24;
  const bow = Math.sin(Math.PI * u) * delivery.bow;
  const flightX = delivery.from[0] + dx * u + nx * (lateral + bow) + (dx / length) * longitudinal
    + delivery.outward * Math.sin(Math.PI * u) ** 2;
  const flightY =
    delivery.from[1] + (dy * u + ny * (lateral + bow) + (dy / length) * longitudinal) / ASPECT;
  const alignment = smooth(0.68, 0.955, q),
    close = smooth(0.79, 0.992, q);
  const stand = (1 - close) * (0.041 + 0.005 * (link % 3));
  const fx = fitting.x - Math.sin(fitting.angle) * stand * delivery.direction;
  const fy = fitting.y + (Math.cos(fitting.angle) * stand * delivery.direction) / ASPECT;
  out.x = mix(flightX, fx, alignment);
  out.y = mix(flightY, fy, alignment);
  out.z = mix(depth, 1, alignment);
  const pathAngle =
    Math.atan2(dy, dx) +
    Math.atan2(-Math.sin(around) * width * PI2 * delivery.turns * delivery.direction, length);
  const change = Math.atan2(
    Math.sin(fitting.angle - pathAngle),
    Math.cos(fitting.angle - pathAngle),
  );
  out.angle = pathAngle + change * alignment;
  out.roll = mix(depth, 0.97, alignment);
  out.closure = close;
}

export function drawNaniteDeliveries(
  ctx: CanvasRenderingContext2D,
  deliveries: ReturnType<typeof buildNaniteDeliveries>,
  nanites: TeloborosNanites | null,
  w: number,
  h: number,
  p: number,
  front: boolean,
) {
  if (!nanites || p <= 0 || p >= 0.97) return;
  const pos: Position = { x: 0, y: 0, z: 0, angle: 0, roll: 0, closure: 0 };
  const prior: Position = { ...pos };
  const globalPresence = smooth(0, 0.038, p) * (1 - smooth(0.926, 0.968, p));
  for (const delivery of deliveries) {
    const head = (p - delivery.lead) / (delivery.end - delivery.lead);
    if (head <= 0 || head > 1.09 + (COUNT - 1) * GAP) continue;
    for (let lane = 0; lane < 2; lane++) {
      // The bright lead is followed by two supporting clamps, then interlocked
      // smaller plates. The offset keeps the two sides of the helix readable.
      for (let link = COUNT - 1; link >= 0; link--) {
        const q = head - link * GAP - lane * 0.018;
        if (q <= 0 || q >= 1.075) continue;
        pose(delivery, lane, link, q, pos);
        if (pos.z >= 0 !== front) continue;
        const present = globalPresence * smooth(0, 0.075, q) * (1 - smooth(0.985, 1.075, q));
        const depthScale = 0.86 + 0.14 * Math.max(0, pos.z);
        const leaderSize = Math.max(24, Math.min(38, w * 0.083)) * delivery.scale;
        const tier =
          link === 0 ? 1 : link === 1 ? 0.75 : link === 2 ? 0.6 : 0.5 - (link - 3) * 0.032;
        const size =
          leaderSize * tier * depthScale * (lane === 0 ? 1 : 0.82) * (1 - 0.18 * pos.closure);
        const tone =
          link === 0 && lane === 0
            ? delivery.tones[1] === "ruby"
              ? "gold"
              : "ice"
            : delivery.tones[lane];
        ctx.save();
        ctx.globalAlpha = present * (front ? 0.99 : 0.77);
        if (link > 0 && q < 0.78) {
          pose(delivery, lane, link - 1, q + GAP, prior);
          if (prior.z >= 0 === front) {
            // An articulated dark/enamel joint gives the route a continuous
            // body between rendered 3D cells. Both endpoints follow the turn.
            ctx.beginPath();
            ctx.moveTo(pos.x * w, pos.y * h);
            ctx.lineTo(prior.x * w, prior.y * h);
            ctx.strokeStyle =
              lane === 0 ? "#5899ad" : delivery.tones[1] === "ruby" ? "#a74661" : "#8a77ae";
            ctx.lineWidth = Math.max(1.1, size * 0.16);
            ctx.stroke();
          }
        }
        nanites.draw(
          ctx,
          pos.x * w,
          pos.y * h,
          size,
          pos.angle,
          pos.roll,
          pos.closure,
          tone,
          smooth(0.79, 0.965, q) * (1 - smooth(1, 1.075, q)),
        );
        ctx.restore();
      }
    }
  }
}
