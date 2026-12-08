// ULTRA's own suit-up on the direct assembly's grid (2026-12-07, owner:
// 「レクソナンス・ウルトラの装着アニメーションを大幅にブラッシュアップして」).
// The same p domain and the same art-exact frame from 0.86 (the caller draws
// the painting itself there); before it, five beats:
//   build-up  0–0.16   hex nanites spiral into the reactor, which charges;
//   ignition  0.15–0.26 one emerald bloom (local, never white, never red)
//                       and a ring of cells thrown out from the core;
//   docking   0.17–0.84 the plates in a fixed order, each fed by a stream
//                       of cells from the reactor, knitting from its anchor
//                       and springing onto its seat (overshoot, then rest);
//   climax    0.75–0.855 the gems light in turn, a violet light runs up the
//                       finished suit, the spare cells shed;
//   settle    ≥ 0.855  nothing but the painting (exactly zero effects).
// All coordinates are the suit painting's (571 × 1040). Everything is made
// at registration; a frame allocates nothing.

const smooth = (t) => {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
};
const rand = (i) => {
  const n = Math.sin(i * 91.7311 + 17.3) * 43758.5453;
  return n - Math.floor(n);
};

/** The plate's docking window, in progress. */
export const ULTRA_DOCK = 0.09;
/** A cell's own fill, in progress. */
export const ULTRA_FILL = 0.04;
/** From here on every effect is zero (the caller switches to the art at 0.86). */
export const ULTRA_QUIET = 0.855;

/** The spring a plate docks on, t over its window: from its whole offset
 * onto the seat by a quarter of the window, about a fifth past it, then
 * still — C1 at both ends. */
export const ultraSpring = (t) =>
  t <= 0 ? 1 : t >= 1 ? 0 : Math.exp(-3.6 * t) * Math.cos(6.91 * t) * (1 - smooth((t - 0.6) / 0.4));
const spring = ultraSpring;
/** A plate's offset (in its amplitudes) at p: hovering off its seat while it
 * knits, drawn in ever faster (1.3 → 1, meeting the spring's own speed, so
 * the path is C1 into the dock), then the spring. */
export function ultraOffset(plate, p) {
  const t = (p - plate.at) / ULTRA_DOCK;
  if (t > 0) return spring(t);
  if (!(plate.lead > 0)) return 1;
  const tau = Math.min(1, (plate.at - p) / plate.lead);
  const k = (3.6 * plate.lead) / (0.3 * ULTRA_DOCK);
  return 1 + 0.3 * (1 - Math.pow(1 - tau, k));
}

const AXIS = 568.4; // 2 × the reactor's x (284.2): left and right mirror on it.
const m = (seeds) => seeds.map(([x, y]) => [AXIS - x, y]);
// A plate knits from its anchor while it hovers just off its seat (`lead`
// before `at`), then docks at `at`. The belt, the crown, the tail and the
// ribbons (small amplitude) grow in place from their roots instead, with a
// crisper fill so they are solid behind their front.
const plate = (at, anchor, seeds, from, amp = 20, spread = 0.014) => ({
  at,
  anchor,
  seeds,
  from,
  amp,
  spread,
  lead: amp > 10 ? 0.05 : 0,
  fill: amp > 10 ? ULTRA_FILL : 0.025,
});
const pair = (at, gap, anchor, seeds, from, amp, spread) => [
  plate(at, anchor, seeds, from, amp, spread),
  plate(at + gap, [AXIS - anchor[0], anchor[1]], m(seeds), [-from[0], from[1]], amp, spread),
];
/** The docking order: reactor out, then down the body, the head, and last
 * the tail and ribbons, which grow from their roots. Each shoulder comes
 * whole (roundel and feathers); the right one's seeds stand clear of the
 * tail rising behind it, the left ribbon's take the gold whip. */
export const ULTRA_PLATES = [
  plate(0.19, [284, 276], [[284, 280], [284, 236]], [0, 1], 16),
  plate(0.215, [284, 322], [[284, 345], [238, 330], [330, 330]], [0, 1], 16),
  plate(0.238, [183, 228], [[183, 228], [100, 180], [70, 250], [140, 150]], [-0.8, -0.6], 22),
  plate(0.256, [385, 228], [[385, 228], [470, 190], [455, 215], [428, 150]], [0.8, -0.6], 22),
  plate(0.3, [284, 414], [[284, 418], [214, 421], [354, 421]], [0, -1], 6, 0.05),
  ...pair(0.33, 0.016, [140, 302], [[125, 330], [104, 400], [112, 452]], [-1, 0], 20),
  ...pair(0.366, 0.016, [112, 470], [[98, 500], [104, 548]], [-1, 0.3], 18),
  ...pair(0.4, 0.016, [226, 470], [[215, 520], [206, 592]], [-1, 0.2], 18),
  plate(0.438, [284, 452], [[284, 522], [284, 622], [284, 722]], [0, -1], 16),
  ...pair(0.462, 0.016, [182, 690], [[182, 690]], [-1, 0.2], 18),
  ...pair(0.498, 0.016, [180, 762], [[165, 800], [160, 862]], [-0.8, 0.6], 18),
  ...pair(0.534, 0.016, [150, 930], [[146, 962], [120, 1004]], [0, 1], 18),
  plate(0.574, [284, 204], [[284, 152], [284, 100], [250, 172], [318, 172]], [0, -1], 16),
  plate(0.61, [284, 96], [[284, 40], [245, 46], [323, 46], [284, 76]], [0, 1], 6, 0.05),
  plate(0.636, [372, 176], [[385, 150], [395, 105], [420, 60], [455, 30], [500, 40], [530, 90], [540, 150], [530, 215], [515, 270], [505, 240], [495, 200]], [0.6, -0.8], 6, 0.07),
  plate(0.652, [122, 330], [[60, 420], [40, 560], [60, 700], [90, 822], [30, 600], [65, 490], [50, 530], [35, 640]], [-1, 0.3], 6, 0.07),
  plate(0.668, [446, 330], [[505, 430], [530, 560], [520, 700], [490, 842]], [1, 0.3], 6, 0.07),
];
/** The gems, lit in this order at the climax. */
const GEMS = [
  [284, 276, 22], [183, 228, 18], [385, 228, 18], [284, 412, 18], [215, 556, 14],
  [353, 556, 14], [182, 690, 15], [386, 690, 15], [131, 962, 12], [437, 962, 12], [284, 78, 12],
];
// The palette of the owner's ULTRA painting: violet, magenta, cyan, the
// emerald of its gems, its gold trim, a pale lilac highlight, and (atlas
// slot 8) the indigo of its body. Free-flying cells use only indigo,
// violet and emerald; cells forming on the suit take their own colour.
const PALETTE = ["#9b6bff", "#ff62d4", "#4fd6ff", "#3dff9e", "#ffd27a", "#efe6ff"];
const INDIGO = "#5a63ff";
const FREE = [8, 0, 3];
/** A cell's colour, for a cell in flight: indigo, violet or emerald. */
const FLIGHT = [0, 0, 8, 3, 3, 0, 0, 0, 8];
const SPRITE = 32;
/** The sprite atlas's opacity steps. */
const LEVELS = 16;
/** Moving plates drawn at once (the schedule never needs more). */
export const ULTRA_SLOTS = 8;
const SLOTS = ULTRA_SLOTS;
const GATHER = 200;
const STREAM = 10;
const RING = 42;
const SHED = 64;
const KNIT_MAX = 300;
const SPARKS = 8;

function hue(r, g, b) {
  if (g > 120 && g > r * 1.15 && g > b * 1.05) return 3;
  if (r > 150 && g > 110 && b < r * 0.7) return 4;
  if (r + g + b > 600) return 5;
  if (r > b * 1.05 && r > g * 1.3) return 1;
  if (b > r && g > r * 0.9 && g > 90) return 2;
  return 0;
}

// Label the original four-connected painted regions before changing any owner.
// The queue retains each region as one contiguous span for voting and transfer.
export function reassignUltraRegions(plateOf, solid, cols) {
  const n = plateOf.length;
  const seen = new Uint8Array(n);
  const cells = new Int32Array(n);
  const starts = [0];
  const largest = new Int32Array(ULTRA_PLATES.length);
  let end = 0;

  function enqueue(i, owner) {
    if (!seen[i] && solid[i] && plateOf[i] === owner) {
      seen[i] = 1;
      cells[end++] = i;
    }
  }

  for (let i = 0; i < n; i++) {
    if (seen[i] || !solid[i]) continue;
    const start = end;
    const owner = plateOf[i];
    enqueue(i, owner);
    for (let cursor = start; cursor < end; cursor++) {
      const cell = cells[cursor];
      const x = cell % cols;
      if (x > 0) enqueue(cell - 1, owner);
      if (x + 1 < cols) enqueue(cell + 1, owner);
      if (cell >= cols) enqueue(cell - cols, owner);
      if (cell + cols < n) enqueue(cell + cols, owner);
    }
    largest[owner] = Math.max(largest[owner], end - start);
    starts.push(end);
  }

  const votes = new Int32Array(ULTRA_PLATES.length);
  for (let region = 0; region + 1 < starts.length; region++) {
    const start = starts[region];
    const stop = starts[region + 1];
    const owner = plateOf[cells[start]];
    if (stop - start >= Math.max(24, largest[owner] * 0.25)) continue;
    votes.fill(0);
    for (let j = start; j < stop; j++) {
      const cell = cells[j];
      const x = cell % cols;
      if (x > 0 && solid[cell - 1]) votes[plateOf[cell - 1]]++;
      if (x + 1 < cols && solid[cell + 1]) votes[plateOf[cell + 1]]++;
      if (cell >= cols && solid[cell - cols]) votes[plateOf[cell - cols]]++;
      if (cell + cols < n && solid[cell + cols]) votes[plateOf[cell + cols]]++;
    }
    votes[owner] = 0;
    let winner = owner;
    // Equal borders use the plate order from the authored docking schedule.
    for (let r = 0; r < votes.length; r++) {
      if (votes[r] > votes[winner]) winner = r;
    }
    if (winner !== owner) {
      for (let j = start; j < stop; j++) plateOf[cells[j]] = winner;
    }
  }
}

/**
 * ULTRA's choreography over the direct assembly's grid and layers. `grid`:
 * { cols, rows, wide, pad, w, h, core } and the shared layers (the landing
 * mask, its context and pixels, the wearer and coating canvases).
 */
export function createUltraAssembly(doc, grid) {
  const { cols, rows, wide, pad, w, h, core } = grid;
  const n = cols * rows;
  const cw = wide / cols;
  const ch = h / rows;
  const P = ULTRA_PLATES.length;
  // The choreography is authored on the 571 × 1040 painting; any other
  // frame scales it (the unit: one painting pixel across).
  const ux = w / 571;
  const uy = h / 1040;
  const unit = ux;
  // Every seed of every plate, flat: x, y, plate.
  const seedList = ULTRA_PLATES.flatMap((spec, r) => spec.seeds.map(([x, y]) => [x * ux, y * uy, r]));
  const seedX = Float32Array.from(seedList, (seed) => seed[0]);
  const seedY = Float32Array.from(seedList, (seed) => seed[1]);
  const seedPlate = Uint8Array.from(seedList, (seed) => seed[2]);
  const anchorX = new Float32Array(P);
  const anchorY = new Float32Array(P);
  const amp = new Float32Array(P);
  const fillOf = Float32Array.from(ULTRA_PLATES, (spec) => spec.fill);
  ULTRA_PLATES.forEach((spec, r) => {
    anchorX[r] = spec.anchor[0] * ux;
    anchorY[r] = spec.anchor[1] * uy;
    amp[r] = spec.amp * unit;
  });
  const openAt = Float32Array.from(ULTRA_PLATES, (spec) => spec.at - spec.lead);
  const gemX = Float32Array.from(GEMS, (gem) => gem[0] * ux);
  const gemY = Float32Array.from(GEMS, (gem) => gem[1] * uy);
  const gemSize = Float32Array.from(GEMS, (gem) => gem[2] * 1.35 * unit);
  const make = (width, height) => Object.assign(doc.createElement("canvas"), { width, height });
  const canvases = [];
  const keep = (c) => (canvases.push(c), c);

  // The in-place coat (settled plates) and one flight mask per moving plate.
  const coatMask = keep(make(cols, rows));
  const coatBrush = coatMask.getContext("2d");
  const coatPixels = coatBrush?.createImageData(cols, rows);
  const slots = [];
  for (let k = 0; k < SLOTS; k++) {
    const mask = keep(make(cols, rows));
    const brush = mask.getContext("2d");
    const sheet = keep(make(1, 1));
    slots.push({ mask, brush, pixels: brush?.createImageData(cols, rows), sheet, ink: sheet.getContext("2d"), plate: -1 });
  }

  // Sprites: six hex cells (one per palette colour), an emerald bloom and a
  // light band, drawn once.
  // One row of sprites, then the atlas: that row at LEVELS opacities, so a
  // sprite is drawn with whole-pixel geometry and no globalAlpha change —
  // every argument a small integer (doubles passed to canvas calls are
  // boxed, and a frame draws a few hundred sprites).
  const row = make(SPRITE * 9, SPRITE);
  const paint = row.getContext("2d");
  if (paint) {
    for (const k of [0, 1, 2, 3, 4, 5, 8]) {
      const tone = k === 8 ? INDIGO : PALETTE[k];
      const cx = k * SPRITE + SPRITE / 2;
      const glow = paint.createRadialGradient(cx, SPRITE / 2, 0, cx, SPRITE / 2, SPRITE / 2);
      glow.addColorStop(0, tone);
      glow.addColorStop(0.45, tone + "66");
      glow.addColorStop(1, tone + "00");
      paint.fillStyle = glow;
      paint.fillRect(k * SPRITE, 0, SPRITE, SPRITE);
      // The cell itself: a flat-topped hexagon with a bright rim.
      paint.beginPath();
      for (let v = 0; v < 6; v++) {
        const a = (v * Math.PI) / 3;
        const x = cx + 7.5 * Math.cos(a);
        const y = SPRITE / 2 + 7.5 * Math.sin(a);
        if (v === 0) paint.moveTo(x, y);
        else paint.lineTo(x, y);
      }
      paint.closePath();
      paint.fillStyle = tone;
      paint.globalAlpha = 0.55;
      paint.fill();
      paint.globalAlpha = 1;
      paint.strokeStyle = "#ffffff";
      paint.lineWidth = 1.4;
      paint.stroke();
    }
    // 6: the emerald bloom; 7: a four-point glint.
    const bx = 6 * SPRITE + SPRITE / 2;
    const bloom = paint.createRadialGradient(bx, SPRITE / 2, 0, bx, SPRITE / 2, SPRITE / 2);
    bloom.addColorStop(0, "rgba(226,255,240,0.95)");
    bloom.addColorStop(0.25, "rgba(61,255,158,0.7)");
    bloom.addColorStop(0.6, "rgba(120,90,255,0.22)");
    bloom.addColorStop(1, "rgba(120,90,255,0)");
    paint.fillStyle = bloom;
    paint.fillRect(6 * SPRITE, 0, SPRITE, SPRITE);
    const gx = 7 * SPRITE + SPRITE / 2;
    const glint = paint.createRadialGradient(gx, SPRITE / 2, 0, gx, SPRITE / 2, SPRITE / 2);
    glint.addColorStop(0, "rgba(240,255,246,1)");
    glint.addColorStop(0.3, "rgba(61,255,158,0.55)");
    glint.addColorStop(1, "rgba(61,255,158,0)");
    paint.fillStyle = glint;
    paint.fillRect(7 * SPRITE, 0, SPRITE, SPRITE);
    paint.fillStyle = "#f3fff8";
    paint.fillRect(gx - 15, SPRITE / 2 - 0.75, 30, 1.5);
    paint.fillRect(gx - 0.75, 1, 1.5, SPRITE - 2);
  }
  const atlas = keep(make(SPRITE * 9, SPRITE * LEVELS));
  const stamp = atlas.getContext("2d");
  if (stamp) {
    for (let level = 0; level < LEVELS; level++) {
      stamp.globalAlpha = (level + 1) / LEVELS;
      stamp.drawImage(row, 0, level * SPRITE);
    }
    stamp.globalAlpha = 1;
  }
  row.width = row.height = 0;
  // The climax's light: a vertical band, violet into cyan, made once.
  const band = keep(make(1, 64));
  const bandInk = band.getContext("2d");
  if (bandInk) {
    const image = bandInk.createImageData(1, 64);
    for (let y = 0; y < 64; y++) {
      const t = y / 63;
      const a = Math.sin(Math.PI * t) ** 2;
      image.data[y * 4] = Math.round(150 - 70 * t);
      image.data[y * 4 + 1] = Math.round(110 + 110 * t);
      image.data[y * 4 + 2] = 255;
      image.data[y * 4 + 3] = Math.round(255 * a);
    }
    bandInk.putImageData(image, 0, 0);
  }

  // Per cell (made at registration).
  const plateOf = new Uint8Array(n);
  const colour = new Uint8Array(n);
  const solid = new Uint8Array(n);
  const knit = new Float32Array(n);
  const knitX = new Float32Array(n);
  const knitY = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    knit[i] = rand(i + 4096);
    // Off the grid: each cell's flare a little off its centre.
    knitX[i] = (rand(i + 20000) - 0.5) * 0.6 * cw;
    knitY[i] = (rand(i + 30000) - 0.5) * 0.6 * ch;
  }
  const knitList = new Int32Array(KNIT_MAX);
  // Per plate.
  const box = new Int32Array(P * 4); // c0, r0, c1, r1 over its painted cells
  const plateX = new Int32Array(P);
  const plateY = new Int32Array(P);
  const plateW = new Int32Array(P);
  const plateH = new Int32Array(P);
  const dx = new Float32Array(P);
  const dy = new Float32Array(P);
  const tOf = new Float32Array(P);
  const slotOf = new Int8Array(P).fill(-1);
  const streamCell = new Int32Array(P * STREAM);
  // The build-up's swarm, the ring and the shed cells.
  const gx0 = new Float32Array(GATHER);
  const gy0 = new Float32Array(GATHER);
  const gAt = new Float32Array(GATHER);
  const gSpin = new Float32Array(GATHER);
  const gSize = new Float32Array(GATHER);
  const gHue = new Uint8Array(GATHER);
  for (let j = 0; j < GATHER; j++) {
    // Every one is already in flight at p = 0, so the first frame is never
    // empty; where each starts is set at registration (on the suit's edge).
    gAt[j] = 0.045 + 0.13 * rand(j + 900);
    gSpin[j] = (rand(j + 1200) < 0.5 ? -1 : 1) * (0.8 + 1.1 * rand(j + 1500));
    gSize[j] = (3.6 + 3.6 * rand(j + 1800)) * unit;
    gHue[j] = FREE[Math.floor(rand(j + 2100) * FREE.length)];
  }
  const shedCell = new Int32Array(SHED);

  let beatsRef = new Float32Array(n);
  function assign(alpha, beats) {
    // Each cell to its plate: the nearest seed (all cells, so the wearer
    // clears everywhere), its landing: the plate's start plus its distance
    // from the plate's anchor, across the plate's spread.
    const far = new Float32Array(P);
    const dist = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = ((i % cols) + 0.5) * cw - pad;
      const y = (Math.floor(i / cols) + 0.5) * ch;
      let best = 0;
      let bestD = Infinity;
      for (let e = 0; e < seedX.length; e++) {
        const d = (x - seedX[e]) * (x - seedX[e]) + (y - seedY[e]) * (y - seedY[e]);
        if (d < bestD) {
          bestD = d;
          best = seedPlate[e];
        }
      }
      plateOf[i] = best;
      const a = alpha ? alpha[i * 4 + 3] : 255;
      solid[i] = a > 160 ? 2 : a > 8 ? 1 : 0;
      colour[i] = alpha ? hue(alpha[i * 4], alpha[i * 4 + 1], alpha[i * 4 + 2]) : 0;
    }
    reassignUltraRegions(plateOf, solid, cols);
    // Normalize landing times against the final painted extent of each plate.
    for (let i = 0; i < n; i++) {
      const r = plateOf[i];
      const x = ((i % cols) + 0.5) * cw - pad;
      const y = (Math.floor(i / cols) + 0.5) * ch;
      dist[i] = Math.hypot(x - anchorX[r], y - anchorY[r]);
      if (solid[i] && dist[i] > far[r]) far[r] = dist[i];
    }
    box.fill(-1);
    for (let i = 0; i < n; i++) {
      const r = plateOf[i];
      const { at, spread, lead } = ULTRA_PLATES[r];
      beats[i] = Math.min(0.79, at - lead + spread * Math.min(1, dist[i] / (far[r] || 1)));
      if (!solid[i]) continue;
      const c = i % cols;
      const q = Math.floor(i / cols);
      const b = r * 4;
      if (box[b] < 0 || c < box[b]) box[b] = c;
      if (box[b + 1] < 0 || q < box[b + 1]) box[b + 1] = q;
      if (c > box[b + 2]) box[b + 2] = c;
      if (q > box[b + 3]) box[b + 3] = q;
    }
    // Each plate's box in whole painting pixels (its sheet's place), and
    // the flight sheets fit the largest.
    let sw = 1;
    let sh = 1;
    for (let r = 0; r < P; r++) {
      if (box[r * 4] < 0) continue;
      const x0 = Math.floor(box[r * 4] * cw - pad);
      const y0 = Math.floor(box[r * 4 + 1] * ch);
      plateX[r] = x0;
      plateY[r] = y0;
      plateW[r] = Math.ceil((box[r * 4 + 2] + 1) * cw - pad) - x0;
      plateH[r] = Math.ceil((box[r * 4 + 3] + 1) * ch) - y0;
      sw = Math.max(sw, plateW[r]);
      sh = Math.max(sh, plateH[r]);
    }
    for (const slot of slots)
      if (slot.sheet.width < sw || slot.sheet.height < sh) {
        slot.sheet.width = sw;
        slot.sheet.height = sh;
      }
    // Each plate's stream lands on its own painted cells.
    const bins = Array.from({ length: P }, () => []);
    for (let i = 0; i < n; i++) if (solid[i] === 2) bins[plateOf[i]].push(i);
    for (let r = 0; r < P; r++) {
      const cells = bins[r].length ? bins[r] : [Math.floor(n / 2)];
      for (let j = 0; j < STREAM; j++)
        streamCell[r * STREAM + j] = cells[Math.floor(rand(r * 31 + j * 5 + 7000) * cells.length)];
    }
    const all = bins.flat();
    for (let j = 0; j < SHED; j++)
      shedCell[j] = all.length ? all[Math.floor(rand(j + 9100) * all.length)] : 0;
    // The build-up's swarm starts just off the suit's own edge.
    for (let j = 0; j < GATHER; j++) {
      const i = all.length ? all[Math.floor(rand(j * 7 + 11) * all.length)] : 0;
      const x = ((i % cols) + 0.5) * cw - pad;
      const y = (Math.floor(i / cols) + 0.5) * ch;
      const len = Math.hypot(x - core[0], y - core[1]) || 1;
      const out = (18 + 52 * rand(j * 13 + 300)) * unit;
      gx0[j] = x + ((x - core[0]) / len) * out;
      gy0[j] = y + ((y - core[1]) / len) * out;
    }
  }

  // A sprite's x, y, size and alpha travel in this typed array, not as
  // arguments: doubles passed to a call that is not inlined are boxed, and
  // a frame draws a few hundred sprites.
  const spr = new Float64Array(4);
  const sprite = (ctx, k) => {
    const level = Math.min(LEVELS, (spr[3] * LEVELS + 0.5) | 0) - 1;
    if (level < 0) return;
    const size = spr[2];
    const side = (size * 2 + 0.5) | 0;
    if (side < 1) return;
    ctx.drawImage(atlas, k * SPRITE, level * SPRITE, SPRITE, SPRITE, (spr[0] - size + 0.5) | 0, (spr[1] - size + 0.5) | 0, side, side);
  };
  const cellX = (i) => ((i % cols) + 0.5) * cw - pad;
  const cellY = (i) => (Math.floor(i / cols) + 0.5) * ch;

  function draw(ctx, p, layers, under, driver, target) {
    const mask = layers.mask;
    const brush = layers.brush;
    const pixels = layers.pixels;
    const wearer = layers.wearer;
    const coating = layers.coating;
    const quiet = p >= ULTRA_QUIET;
    // The plates' state at p. A moving plate keeps its flight slot until it
    // rests; a slot taken afresh is cleared once.
    for (let r = 0; r < P; r++) {
      const spec = ULTRA_PLATES[r];
      const t = (p - spec.at) / ULTRA_DOCK;
      tOf[r] = t;
      const s = ultraOffset(spec, p);
      dx[r] = spec.from[0] * amp[r] * s;
      dy[r] = spec.from[1] * amp[r] * s;
      const moving = p >= openAt[r] && t < 1 && box[r * 4] >= 0;
      if (!moving && slotOf[r] >= 0) {
        slots[slotOf[r]].plate = -1;
        slotOf[r] = -1;
      }
    }
    for (let r = 0; r < P; r++) {
      const t = tOf[r];
      if (slotOf[r] >= 0 || !(p >= openAt[r] && t < 1 && box[r * 4] >= 0)) continue;
      for (let k = 0; k < SLOTS; k++) {
        if (slots[k].plate >= 0) continue;
        slots[k].plate = r;
        slotOf[r] = k;
        slots[k].pixels?.data.fill(0);
        break;
      }
    }
    // The masks: the wearer clears under each settled cell (and under a
    // moving plate as it closes on its seat), the coat holds the settled
    // cells, each flight mask its moving plate's cells.
    let knits = 0;
    const data = pixels.data;
    const coat = coatPixels?.data;
    for (let i = 0; i < n; i++) {
      const r = plateOf[i];
      const f = smooth((p - beatsRef[i]) / fillOf[r]);
      const k = slotOf[r];
      const t = tOf[r];
      const settled = t >= 1 || (k < 0 && p >= openAt[r]);
      const o = i * 4 + 3;
      data[o] = 255 * (settled ? f : t > 0 ? f * smooth((t - 0.35) / 0.5) : 0);
      if (coat) coat[o] = settled ? 255 * f : 0;
      if (k >= 0) {
        const flight = slots[k].pixels?.data;
        if (flight) flight[o] = 255 * f;
      }
      // The knitting front flares only where a cell forms on the suit
      // (in place), never as a loose cloud round a plate still in flight.
      if (!quiet && k < 0 && f > 0.12 && f < 0.88 && solid[i] === 2 && knit[i] < 0.45 && knits < KNIT_MAX)
        knitList[knits++] = i;
    }
    for (let k = 0; k < SLOTS; k++)
      if (slots[k].plate >= 0 && slots[k].pixels) slots[k].brush.putImageData(slots[k].pixels, 0, 0);
    if (coatPixels) coatBrush.putImageData(coatPixels, 0, 0);
    brush.putImageData(pixels, 0, 0);

    wearer.clearRect(0, 0, wide, h);
    wearer.drawImage(under, pad, 0, w, h);
    if (driver) wearer.drawImage(driver, pad, 0, w, h);
    wearer.globalCompositeOperation = "destination-out";
    wearer.drawImage(mask, 0, 0, wide, h);
    wearer.globalCompositeOperation = "source-over";
    coating.clearRect(0, 0, wide, h);
    coating.drawImage(target, pad, 0, w, h);
    coating.globalCompositeOperation = "destination-in";
    coating.drawImage(coatMask, 0, 0, wide, h);
    coating.globalCompositeOperation = "source-over";
    ctx.drawImage(layers.body, -pad, 0);
    ctx.drawImage(layers.plateCanvas, -pad, 0);

    ctx.save();
    // The moving plates: each cut from the painting by its own flight mask,
    // drawn at its spring offset, with the light of its arrival on it.
    const tw = target.naturalWidth || target.width || w;
    const th = target.naturalHeight || target.height || h;
    for (let k = 0; k < SLOTS; k++) {
      const slot = slots[k];
      const r = slot.plate;
      if (r < 0) continue;
      const x = plateX[r];
      const y = plateY[r];
      const bw = plateW[r];
      const bh = plateH[r];
      const ink = slot.ink;
      if (!ink) continue;
      // Whole-pixel geometry throughout (no boxed doubles): the painting at
      // its own scale, the whole flight mask laid over it.
      ink.clearRect(0, 0, slot.sheet.width, slot.sheet.height);
      if (tw === w && th === h) ink.drawImage(target, x, y, bw, bh, 0, 0, bw, bh);
      else ink.drawImage(target, (x * tw) / w, (y * th) / h, (bw * tw) / w, (bh * th) / h, 0, 0, bw, bh);
      ink.globalCompositeOperation = "destination-in";
      ink.drawImage(slot.mask, 0, 0, cols, rows, -x - pad, -y, wide, h);
      ink.globalCompositeOperation = "source-over";
      const t = tOf[r];
      ctx.globalAlpha = 1;
      ctx.drawImage(slot.sheet, 0, 0, bw, bh, x + dx[r], y + dy[r], bw, bh);
      // Charged while it knits and arrives, a pulse at the contact, cooled by the rest.
      const glow = 0.42 * (1 - smooth(t / 0.55)) + 0.3 * Math.max(0, 1 - Math.abs(t - 0.24) / 0.12);
      if (glow > 0.01) {
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = glow;
        ctx.drawImage(slot.sheet, 0, 0, bw, bh, x + dx[r], y + dy[r], bw, bh);
        ctx.globalCompositeOperation = "source-over";
      }
    }

    // The climax's light, up the finished suit and only on it.
    const sweep = (p - 0.762) / 0.085;
    if (sweep > 0 && sweep < 1) {
      ctx.globalCompositeOperation = "source-atop";
      ctx.globalAlpha = 0.3 * Math.sin(Math.PI * sweep);
      const yb = h * (1.05 - 1.2 * smooth(sweep));
      ctx.drawImage(band, -pad, yb - 55, w + pad * 2, 110);
    }

    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 1;
    const cx = core[0];
    const cy = core[1];
    // Build-up: the swarm spirals into the reactor.
    if (p < 0.2) {
      for (let j = 0; j < GATHER; j++) {
        const u = (p - (gAt[j] - 0.22)) / 0.22;
        if (u <= 0 || u >= 1) continue;
        const e = u * u;
        const turn = gSpin[j] * e;
        const c = Math.cos(turn);
        const sn = Math.sin(turn);
        const rx = (gx0[j] - cx) * (1 - e);
        const ry = (gy0[j] - cy) * (1 - e);
        const x = cx + rx * c - ry * sn;
        const y = cy + rx * sn + ry * c;
        const a = Math.min(1, u / 0.12) * (1 - smooth((u - 0.8) / 0.2));
        spr[0] = x;
        spr[1] = y;
        spr[2] = gSize[j] * (1 - 0.45 * e);
        spr[3] = a;
        sprite(ctx, gHue[j]);
        // Its wake, a step back along the spiral.
        const back = Math.max(0, u - 0.09);
        const eb = back * back;
        const tb = gSpin[j] * eb;
        const cb = Math.cos(tb);
        const sb = Math.sin(tb);
        const bx = (gx0[j] - cx) * (1 - eb);
        const by = (gy0[j] - cy) * (1 - eb);
        spr[0] = cx + bx * cb - by * sb;
        spr[1] = cy + bx * sb + by * cb;
        spr[2] = gSize[j] * 0.55 * (1 - 0.45 * eb);
        spr[3] = a * 0.45;
        sprite(ctx, gHue[j]);
      }
    }
    // The reactor charges, ignites once, and is covered by its plate.
    const charge = smooth(p / 0.16) * (1 - smooth((p - 0.2) / 0.06));
    if (charge > 0) {
      spr[0] = cx;
      spr[1] = cy;
      spr[2] = (14 + 34 * charge) * unit;
      spr[3] = 0.35 + 0.45 * charge;
      sprite(ctx, 6);
    }
    const ignite = (p - 0.152) / 0.08;
    if (ignite > 0 && ignite < 1) {
      const swell = Math.sin(Math.PI * Math.min(1, ignite * 2.2)) * (1 - smooth((ignite - 0.4) / 0.6));
      spr[0] = cx;
      spr[1] = cy;
      spr[2] = (40 + 70 * smooth(ignite)) * unit;
      spr[3] = 0.6 * swell;
      sprite(ctx, 6);
    }
    // The ring the ignition throws out.
    const ring = (p - 0.155) / 0.105;
    if (ring > 0 && ring < 1) {
      const radius = (18 + 300 * (1 - (1 - ring) * (1 - ring))) * unit;
      for (let j = 0; j < RING; j++) {
        const a = (j / RING) * Math.PI * 2 + rand(j + 5000) * 0.12;
        spr[0] = cx + Math.cos(a) * radius * 0.86;
        spr[1] = cy + Math.sin(a) * radius * 0.8;
        spr[2] = 7 * unit * (1 - 0.45 * ring);
        spr[3] = 0.9 * (1 - ring);
        sprite(ctx, FREE[j % 3]);
      }
    }
    if (!quiet) {
      for (let r = 0; r < P; r++) {
        const spec = ULTRA_PLATES[r];
        // The stream: one tight packet of cells from the reactor to the
        // plate, on one shared arc, arriving as it begins to form (at its
        // current offset).
        const side = anchorX[r] < cx ? -1 : 1;
        for (let j = 0; j < STREAM; j++) {
          const launch = spec.at - spec.lead - 0.034 + 0.012 * rand(r * 17 + j);
          const u = (p - launch) / 0.034;
          if (u <= 0 || u >= 1) continue;
          const i = streamCell[r * STREAM + j];
          const ex = cellX(i) + dx[r];
          const ey = cellY(i) + dy[r];
          const sx = cx + (rand(r * 3 + j * 11) - 0.5) * 10 * unit;
          const sy = cy + (rand(r * 5 + j * 13) - 0.5) * 10 * unit;
          const curl = side * 0.22 + (rand(r * 7 + j * 3 + 1) - 0.5) * 0.06;
          const mx = (sx + ex) / 2 - (ey - sy) * curl;
          const my = (sy + ey) / 2 + (ex - sx) * curl;
          const e = u * (2 - u);
          const x = (1 - e) * (1 - e) * sx + 2 * (1 - e) * e * mx + e * e * ex;
          const y = (1 - e) * (1 - e) * sy + 2 * (1 - e) * e * my + e * e * ey;
          spr[0] = x;
          spr[1] = y;
          spr[2] = (3.6 + 2 * rand(r + j * 19)) * unit;
          spr[3] = 0.9 * Math.sqrt(Math.sin(Math.PI * u));
          sprite(ctx, FLIGHT[colour[i]]);
        }
        // The contact: sparks thrown from the anchor as it seats.
        const t = tOf[r];
        if (t > 0.2 && t < 0.44 && spec.amp > 20) {
          const v = (t - 0.2) / 0.24;
          const ax = anchorX[r] + dx[r];
          const ay = anchorY[r] + dy[r];
          for (let j = 0; j < SPARKS; j++) {
            const a = (j / SPARKS) * Math.PI * 2 + r;
            const d = (8 + 46 * v) * unit;
            spr[0] = ax + Math.cos(a) * d;
            spr[1] = ay + Math.sin(a) * d;
            spr[2] = 3.4 * unit * (1 - 0.5 * v);
            spr[3] = 0.9 * (1 - v);
            sprite(ctx, j % 2 ? 0 : 3);
          }
        }
      }
      // The knitting front: each forming cell flares as it locks.
      const size = Math.max(cw, ch) * 0.78;
      for (let k = 0; k < knits; k++) {
        const i = knitList[k];
        const r = plateOf[i];
        const moving = slotOf[r] >= 0;
        const f = smooth((p - beatsRef[i]) / fillOf[r]);
        spr[0] = cellX(i) + knitX[i] + (moving ? dx[r] : 0);
        spr[1] = cellY(i) + knitY[i] + (moving ? dy[r] : 0);
        spr[2] = size * (0.7 + 0.6 * knit[i]);
        spr[3] = 0.9 * Math.sin(Math.PI * f);
        sprite(ctx, colour[i]);
      }
      // Climax: the gems light in turn; the spare cells shed outward.
      // (The last ends at 0.848, before the quiet.)
      for (let g = 0; g < GEMS.length; g++) {
        const u = (p - (0.758 + 0.005 * g)) / 0.04;
        if (u <= 0 || u >= 1) continue;
        spr[0] = gemX[g];
        spr[1] = gemY[g];
        spr[2] = gemSize[g] * (0.8 + 0.5 * Math.sin(Math.PI * u));
        spr[3] = Math.sin(Math.PI * u);
        sprite(ctx, 7);
      }
      const shed = (p - 0.79) / 0.065;
      if (shed > 0 && shed < 1) {
        for (let j = 0; j < SHED; j++) {
          const i = shedCell[j];
          const x = cellX(i);
          const y = cellY(i);
          const ox = x - cx;
          const oy = y - cy;
          const len = Math.hypot(ox, oy) || 1;
          const d = 40 * unit * smooth(shed) * (0.6 + 0.8 * rand(j + 9500));
          spr[0] = x + (ox / len) * d;
          spr[1] = y + (oy / len) * d - 30 * unit * shed;
          spr[2] = 3.4 * unit;
          spr[3] = 0.8 * Math.sin(Math.PI * shed);
          sprite(ctx, FLIGHT[colour[i]]);
        }
      }
    }
    ctx.restore();
  }

  return {
    register(alpha, beats) {
      beatsRef = beats;
      assign(alpha, beats);
    },
    draw,
    dispose() {
      for (const c of canvases) c.width = c.height = 0;
    },
  };
}
