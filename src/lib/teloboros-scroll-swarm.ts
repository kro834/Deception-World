/* S-QUASAR SCROLL FLOCKS — S-Quasar's own copy (owner, 2026-12-04: 「レクソ
   ナンスの残りの豊かさも移植して」). COPIED FROM
   src/lib/rexonance-scroll-swarm.ts AT COMMIT 5012090e (337 lines). A copy,
   not a share: Rexonance's file is untouched and a later fix there is ported
   here by hand. S-Quasar's:
   - the seams. Rexonance's plates carry authored seams; S-Quasar's are cut
     by body regions, so a plate's contour is taken here from its own
     micro-tiles (the tiles on its edge, in order round its middle);
   - four paired seats sampled in the single helmet plate for the cheeks and visor;
   - its tones: water-blue, violet and star white (no pink);
   - its marks (the quasar core's disc and the visor are kept clear).
   The fire's fragments, the hash and the scene's clock are the shared ones.

   A cooled fragment of the fire splits into a flock, banks round the body
   and docks along a short stretch of a plate's edge just ahead of the
   surface that then takes it in. A closed form of the playhead: the same
   progress draws the same flock, forward, back and at rest. */
import { naniteHash } from "./rexonance-assembly-nanites.js";
import { REXONANCE_SCROLL_FLAME, scrollFlameAt } from "./rexonance-field/field-clock.js";
import {
  fireFragmentPose,
  NANITE_FIRE_FRAGMENTS,
  NANITE_FIRE_PHASES,
} from "./rexonance-ignition.js";
import { TELOBOROS_RX_MARKS, TELOBOROS_RX_SIZE, TELOBOROS_RX_TILE } from "./teloboros-rx-suit.ts";
import type { SkinField } from "./teloboros-suit-skin.ts";
import type { SurgePiece } from "./teloboros-suit-surge.ts";

const { width, height } = TELOBOROS_RX_SIZE;
const [axis, coreY] = TELOBOROS_RX_MARKS.core;
const [eyeX, eyeY] = TELOBOROS_RX_MARKS.visor;
const tau = Math.PI * 2;
const families = { desktop: 192, tablet: 96, phone: 60, low: 24 };
const perFamily = 12;
const grainStride = 6;
const facetStride = 3;
const dockHold = 0.006;
const colours = ["#6fd0f5", "#a48cf0", "#e6f6ff"];
const ease = (x: number) => {
  const u = Math.min(1, Math.max(0, x));
  return u * u * (3 - 2 * u);
};

type Family = {
  head: boolean;
  face: boolean;
  birth: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  side: number;
  radius: number;
  drift: number;
  targetX: number;
  targetY: number;
  seamAngle: number;
  facetCos: number;
  facetSin: number;
  classic: number;
  skin: number;
};

type Context = Pick<
  CanvasRenderingContext2D,
  | "beginPath"
  | "moveTo"
  | "lineTo"
  | "closePath"
  | "fill"
  | "fillStyle"
  | "globalAlpha"
  | "globalCompositeOperation"
>;

/** A plate's contour from its micro-tiles: the middles of the tiles on its
 * edge (one with a side on no other tile), in order round the plate's
 * middle. x, y pairs in figure px; empty for a plate of fewer than three. */
function contourOf(piece: Pick<SurgePiece, "tiles">): Float32Array {
  const tiles = piece.tiles;
  const count = tiles.length / 3;
  const tile = TELOBOROS_RX_TILE;
  const has = new Set<number>();
  const key = (x: number, y: number) => Math.round(x / tile) * 4096 + Math.round(y / tile);
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < count; i++) {
    has.add(key(tiles[i * 3], tiles[i * 3 + 1]));
    cx += tiles[i * 3];
    cy += tiles[i * 3 + 1];
  }
  cx = cx / Math.max(1, count) + tile / 2;
  cy = cy / Math.max(1, count) + tile / 2;
  const edge: [number, number, number][] = [];
  for (let i = 0; i < count; i++) {
    const x = tiles[i * 3];
    const y = tiles[i * 3 + 1];
    if (has.has(key(x - tile, y)) && has.has(key(x + tile, y)) && has.has(key(x, y - tile)) && has.has(key(x, y + tile)))
      continue;
    edge.push([x + tile / 2, y + tile / 2, Math.atan2(y + tile / 2 - cy, x + tile / 2 - cx)]);
  }
  if (edge.length < 3) return new Float32Array(0);
  edge.sort((p, q) => p[2] - q[2]);
  const out = new Float32Array(edge.length * 2);
  edge.forEach(([x, y], i) => {
    out[i * 2] = x;
    out[i * 2 + 1] = y;
  });
  return out;
}

/** A cooled fire fragment splits into a flock. Each grain docks at a distinct
 * point on a short stretch of the plate's own edge or at its keyed seat. */
export class TeloborosScrollSwarm {
  readonly count: number;
  private groups: Family[] = [];
  // Each grain's landing offset, two orbital offsets, phase lag and size.
  private grains: Float32Array;
  // Once per frame: projected centre, facet width. Signed width selects
  // the far/near canvas. The six colour/depth batches reuse these buffers.
  private screen: Float32Array;

  constructor(
    tier: string,
    pieces: readonly Pick<SurgePiece, "id" | "seat" | "tiles">[],
    windows: Float32Array,
  ) {
    const groups = pieces.length ? (families[tier as keyof typeof families] ?? families.low) : 0;
    this.count = groups * perFamily;
    this.grains = new Float32Array(this.count * grainStride);
    this.screen = new Float32Array(this.count * facetStride);
    const contours = pieces.map(contourOf);
    const helmet = pieces
      .map((piece, i) => (piece.id.startsWith("helmet") ? i : -1))
      .filter((i) => i >= 0);
    const pose = new Float64Array(6);
    for (let g = 0; g < groups; g++) {
      const face = helmet.length > 0 && g < 4;
      const cheek = g < 2;
      const side = g % 2 === 0 ? -1 : 1;
      const p = face
        ? helmet[0]
        : g % 7 === 0 && helmet.length
          ? helmet[(g / 7) % helmet.length]
          : Math.floor(naniteHash(g, 71) * pieces.length);
      const piece = pieces[p];
      const loop = contours[p];
      const points = loop.length / 2;
      const seam = !face && points > 0 && g % 5 !== 0;
      const index = Math.floor(naniteHash(g, 7) * points);
      let tx = seam ? loop[index * 2] : piece.seat[0];
      let ty = seam ? loop[index * 2 + 1] : piece.seat[1];
      if (face) {
        // Use an occupied tile near the keyed face landmark. The outer
        // silhouette alone cannot locate the visor inside this helmet plate.
        const aimX = eyeX + side * (cheek ? 34 : 13);
        const aimY = eyeY + (cheek ? 28 : 8);
        let nearest = Infinity;
        for (let j = 0; j < piece.tiles.length; j += 3) {
          const x = piece.tiles[j] + TELOBOROS_RX_TILE / 2;
          const y = piece.tiles[j + 1] + TELOBOROS_RX_TILE / 2;
          const distance = (x - aimX) ** 2 + (y - aimY) ** 2;
          if (distance >= nearest) continue;
          nearest = distance;
          tx = x;
          ty = y;
        }
      }
      const next = (index + 1) % points;
      const angle = seam ? Math.atan2(loop[next * 2 + 1] - ty, loop[next * 2] - tx) : face && cheek ? side * .7 : 0;
      // Align the long edge without turning the packet through a half circle.
      const seamAngle = angle > Math.PI / 2 ? angle - Math.PI : angle < -Math.PI / 2 ? angle + Math.PI : angle;
      const seed = (((g * 79) % NANITE_FIRE_FRAGMENTS) + 0.5) / NANITE_FIRE_FRAGMENTS;
      // The first cold position and velocity of the very same visible ember.
      let low: number = NANITE_FIRE_PHASES.materialStart;
      let high: number = NANITE_FIRE_PHASES.flameEnd;
      for (let n = 0; n < 10; n++) {
        const phase = (low + high) / 2;
        fireFragmentPose(seed, phase, pose);
        if (pose[4] > 0) low = phase;
        else high = phase;
      }
      fireFragmentPose(seed, high, pose);
      const seating = face ? (cheek ? .53 : .67) : 0.25 + 0.72 * naniteHash(g, 9);
      const classic = windows[p * 2] + (windows[p * 2 + 1] - windows[p * 2]) * seating;
      this.groups.push({
        head: piece.id.startsWith("helmet"),
        face,
        birth: scrollFlameAt(high),
        x: width * pose[0],
        y: height * pose[1],
        vx: (width * pose[2]) / REXONANCE_SCROLL_FLAME.span,
        vy: (height * pose[3]) / REXONANCE_SCROLL_FLAME.span,
        phase: tau * naniteHash(g, 13),
        side: face ? side : tx < axis ? -1 : 1,
        radius: 230 + 207 * naniteHash(g, 14),
        drift: 0.6 + naniteHash(g, 15),
        targetX: tx,
        targetY: ty,
        seamAngle,
        facetCos: 1,
        facetSin: 0,
        classic,
        skin: classic,
      });
      for (let k = 0; k < perFamily; k++) {
        const i = g * perFamily + k;
        const a = i * grainStride;
        // Fan along adjacent outline segments. The packet on a seat clicks
        // into a much smaller socket instead.
        const along = (k / (perFamily - 1) - 0.5) * Math.min(points / 3, 3);
        const knot = Math.floor(along);
        const b = seam ? ((index + knot + points) % points) * 2 : 0;
        const c = seam ? (b + 2) % loop.length : 0;
        const f = along - knot;
        this.grains[a] = seam
          ? loop[b] + (loop[c] - loop[b]) * f - tx
          : (naniteHash(i, 17) - 0.5) * 6;
        this.grains[a + 1] = seam
          ? loop[b + 1] + (loop[c + 1] - loop[b + 1]) * f - ty
          : (naniteHash(i, 18) - 0.5) * 6;
        this.grains[a + 2] = (naniteHash(i, 19) - 0.5) * 65;
        this.grains[a + 3] = (naniteHash(i, 20) - 0.5) * 34;
        this.grains[a + 4] = naniteHash(i, 21);
        this.grains[a + 5] = 1.9 + naniteHash(i, 23) ** 2 * 4.1;
      }
    }
    this.orderFaceSeats("classic");
  }

  private orderFaceSeats(clock: "classic" | "skin") {
    const [leftCheek, rightCheek, leftVisor, rightVisor] = this.groups;
    if (!rightVisor?.face) return;
    const close = Math.max(leftVisor[clock], rightVisor[clock]);
    const cheekToVisor = 0.012;
    // An early cheek sample can be on the opening rim. In the skin
    // renderer it must not make the central flock dock ahead of its metal.
    const cheek = clock === "skin"
      ? close - cheekToVisor
      : Math.min(leftCheek[clock], rightCheek[clock], close - cheekToVisor);
    leftCheek[clock] = rightCheek[clock] = cheek;
    leftVisor[clock] = rightVisor[clock] = clock === "skin" ? close : cheek + cheekToVisor;
  }

  /** Sample the same signed body/head front as the skin. Resolve once after
   * the skin decodes. The classic renderer keeps its own plate windows. */
  bindSkin(field: SkinField, reach: (value: number, head: boolean) => number) {
    const s = field.samples;
    const scale = width / field.w;
    for (const group of this.groups) {
      const first = group.head ? field.bodySamples : 0;
      const last = group.head ? field.bodySamples + field.headSamples : field.bodySamples;
      let best = Infinity;
      const x = group.targetX / scale,
        y = group.targetY / scale;
      for (let i = first * 6; i < last * 6; i += 6) {
        const distance = (s[i] - x) ** 2 + (s[i + 1] - y) ** 2;
        if (distance >= best) continue;
        best = distance;
        group.skin = s[i + 2];
      }
      if (best < Infinity) group.skin = reach(group.skin, group.head);
    }
    this.orderFaceSeats("skin");
  }

  draw(
    back: Context,
    front: Context,
    q: number,
    skin: boolean,
    scale: number,
    share: number,
    ratio = 1.5,
  ) {
    if (q <= scrollFlameAt(NANITE_FIRE_PHASES.materialStart) || q >= 0.86) return 0;
    const groups = Math.floor(this.groups.length * Math.max(0, Math.min(1, share)));
    const screen = this.screen;
    const grains = this.grains;
    // Nano pass (2026-11-21): a grain is a nanite cluster far below a
    // pixel, so it is drawn a backing pixel at most (`ratio`: the layer's
    // backing px per CSS px) and dimmer — a fine haze docking on the seam.
    const point = 1 / Math.max(0.05, scale * ratio);
    const minWidth = Math.min(1.2 / Math.max(0.05, scale), point);
    let live = 0;
    for (let g = 0; g < groups; g++) {
      const group = this.groups[g];
      const land = skin ? group.skin : group.classic;
      const age = q - group.birth;
      const first = g * perFamily;
      if (age <= 0 || land <= group.birth || q >= land + dockHold) {
        for (let i = first; i < first + perFamily; i++) screen[i * facetStride + 2] = 0;
        continue;
      }
      const open = ease(age / 0.042);
      const capture = Math.min(0.195, (land - group.birth) * 0.72);
      // Seat just ahead of the surface and let it take over at the same
      // mark. The hold follows scroll progress in both directions.
      // The visor particles meet the incoming metal without an early hold.
      const lead = group.face ? 0 : Math.min(0.026, capture * 0.4);
      const dock = ease(1 - (land - lead - q) / (capture - lead));
      const facetAngle = group.seamAngle * dock;
      group.facetCos = Math.cos(facetAngle);
      group.facetSin = Math.sin(facetAngle);
      const angle = group.phase + age * (16 + 8 * group.drift);
      const cos = Math.cos(angle),
        sin = Math.sin(angle);
      // Eject, bank around the body in depth, then peel off the flank. The
      // whole school turns before its grains fan out along the seam.
      const coast = Math.min(age, 0.04) * (1 - open);
      const radius = group.radius + 76 * cos;
      const orbitX = axis + group.side * radius;
      const orbitY = group.y * 0.38 + group.targetY * 0.62 + sin * 122;
      const startX = group.x + group.vx * coast;
      const startY = group.y + group.vy * coast;
      const x = startX + (orbitX - startX) * open;
      const y = startY + (orbitY - startY) * open;
      // The incoming stream bends parallel to the contour at an outside
      // gate. Its two branches close on neighbouring samples of the edge.
      const gateX = group.face
        ? eyeX + group.side * 49
        : group.targetX + group.side * (78 + 50 * group.drift);
      const gateY = group.face ? group.targetY + 17 : group.targetY + 96 * cos;
      for (let i = first; i < first + perFamily; i++) {
        const a = i * grainStride,
          b = i * facetStride;
        const lag = grains[a + 4];
        const fadeStart = land - 0.004 * lag;
        const fade = ease((q - fadeStart) / (land + dockHold - fadeStart));
        const presence = ease(age / 0.007) * (1 - fade);
        const approach = dock * (1 - 0.65 * lag * (1 - dock));
        const free = 1 - approach;
        const spread = free * (0.12 + 1.18 * open);
        const dx = grains[a + 2],
          dy = grains[a + 3];
        const bend = 2 * free * approach;
        const fork = (i % 2 ? 1 : -1) * bend * (group.face ? 8 : 21 + 18 * lag);
        const px =
          free * free * x +
          bend * gateX +
          approach * approach * (group.targetX + grains[a]) +
          (dx * cos - dy * sin) * spread +
          fork * sin;
        const py =
          free * free * y +
          bend * gateY +
          approach * approach * (group.targetY + grains[a + 1]) +
          (dy * cos + dx * sin) * spread +
          fork * cos;
        // Protect the unlit visor and the stationary reactor disc throughout
        // flight. Grains on their outskirts can still trace the real seam.
        const behind =
          (sin < -0.24 && approach < 0.75) ||
          (px - axis) ** 2 + (py - coreY) ** 2 < 38 ** 2 ||
          ((px - eyeX) / 39) ** 2 + ((py - eyeY) / (group.face ? 9 : 20)) ** 2 < 1;
        const width =
          Math.min(point, Math.max(minWidth, grains[a + 5] * (behind ? 0.7 : 1))) * presence;
        screen[b] = px;
        screen[b + 1] = py;
        screen[b + 2] = width < 0.25 ? 0 : behind ? -width : width;
        if (screen[b + 2]) live++;
      }
    }
    if (!live) return 0;
    for (let side = 0; side < 2; side++) {
      const context = side ? front : back;
      context.globalCompositeOperation = "source-over";
      context.globalAlpha = side ? 0.62 : 0.36;
      for (let tone = 0; tone < colours.length; tone++) {
        context.beginPath();
        for (let g = 0; g < groups; g++) {
          const { facetCos, facetSin } = this.groups[g];
          const first = g * perFamily;
          for (let i = first + tone; i < first + perFamily; i += colours.length) {
            const b = i * facetStride;
            const r = screen[b + 2] * (side ? 1 : -1);
            if (r <= 0) continue;
            const x = screen[b],
              y = screen[b + 1];
            const dx = r * facetCos;
            const dy = r * facetSin;
            context.moveTo(x - dx, y - dy);
            context.lineTo(x - dx * 0.45 + dy * 0.65, y - dy * 0.45 - dx * 0.65);
            context.lineTo(x + dx + dy * 0.2, y + dy - dx * 0.2);
            context.lineTo(x + dx * 0.5 - dy * 0.63, y + dy * 0.5 + dx * 0.63);
            context.closePath();
          }
        }
        context.fillStyle = colours[tone];
        context.fill();
      }
      context.globalAlpha = 1;
    }
    return live;
  }
}
