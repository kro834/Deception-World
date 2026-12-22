/* The old armour breaking (rexonance-max-blast.js): charred by the fire it
   cracks from the reactor outward, light showing through the fractures, and
   the blast throws it off along those very lines — each shard its own piece
   of the armour's art, from its own place. Planned and painted once, when
   the suits are registered; a frame only places the shards. */

const TAU = Math.PI * 2;
const hash = (i, salt) => {
  const n = Math.sin(i * 157.31 + salt * 271.9) * 43758.5453;
  return n - Math.floor(n);
};

/** Where the armour breaks: rings about the reactor, a piece's size apart,
 * the pieces small at the chest and larger towards the hands and feet.
 * Answers sites (x, y pairs, figure px). */
export function shardSites(size, core, coarse = false) {
  const sites = [];
  const unit = size.height / 1040;
  const piece = (r) => (coarse ? 1.3 : 1) * Math.min(104 * unit, 34 * unit + 0.17 * r);
  let ring = 0;
  for (let r = 26 * unit; r < size.height; r += piece(r), ring += 1) {
    const count = Math.max(5, Math.round((TAU * r) / piece(r)));
    const turn = hash(ring, 3) * TAU;
    for (let k = 0; k < count; k += 1) {
      const a = turn + ((k + 0.7 * (hash(ring * 31 + k, 5) - 0.5)) / count) * TAU;
      const d = r + piece(r) * 0.6 * (hash(ring * 31 + k, 7) - 0.5);
      const x = core[0] + Math.cos(a) * d;
      const y = core[1] + Math.sin(a) * d;
      if (x > -40 && x < size.width + 40 && y > -40 && y < size.height + 40) sites.push(x, y);
    }
  }
  return sites;
}

/** The part of the `box` nearer to site `i` than to any other: its corners
 * as x, y pairs. */
export function shardOutline(sites, i, box) {
  let shape = [box[0], box[1], box[2], box[1], box[2], box[3], box[0], box[3]];
  const sx = sites[i * 2];
  const sy = sites[i * 2 + 1];
  const extent = () => {
    let most = 0;
    for (let k = 0; k < shape.length; k += 2)
      most = Math.max(most, Math.hypot(shape[k] - sx, shape[k + 1] - sy));
    return most;
  };
  let radius = extent();
  for (let j = 0; j < sites.length / 2 && shape.length; j += 1) {
    if (j === i) continue;
    const nx = sites[j * 2] - sx;
    const ny = sites[j * 2 + 1] - sy;
    // (Halfway to a site this far off lies beyond every corner.)
    if (nx * nx + ny * ny > 4 * radius * radius) continue;
    const reach = nx * (sx + sites[j * 2]) * 0.5 + ny * (sy + sites[j * 2 + 1]) * 0.5;
    const next = [];
    for (let k = 0; k < shape.length; k += 2) {
      const ax = shape[k];
      const ay = shape[k + 1];
      const bx = shape[(k + 2) % shape.length];
      const by = shape[(k + 3) % shape.length];
      const a = nx * ax + ny * ay - reach;
      const b = nx * bx + ny * by - reach;
      if (a <= 0) next.push(ax, ay);
      if (a < 0 !== b < 0 && a !== b) {
        const t = a / (a - b);
        next.push(ax + (bx - ax) * t, ay + (by - ay) * t);
      }
    }
    shape = next;
    radius = extent();
  }
  return shape;
}

/** A fracture is never straight, and it turns sharply: the point's own
 * displacement, the same for the two shards that share it. */
const zigzag = (v) => 4 * Math.abs(v - Math.floor(v + 0.5)) - 1;
const jagX = (x, y) => 6 * zigzag(x * 0.017 + y * 0.031) + 3 * zigzag(x * 0.057 - y * 0.049);
const jagY = (x, y) => 6 * zigzag(y * 0.019 - x * 0.029) + 3 * zigzag(y * 0.053 + x * 0.061);
/** Traces an outline on `paint`, its edges broken up, moved by dx, dy and
 * scaled by `grain`. */
export function traceShard(paint, shape, dx = 0, dy = 0, grain = 1) {
  paint.beginPath();
  for (let k = 0; k < shape.length; k += 2) {
    const ax = shape[k];
    const ay = shape[k + 1];
    const bx = shape[(k + 2) % shape.length];
    const by = shape[(k + 3) % shape.length];
    const cuts = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 13));
    for (let c = 0; c < cuts; c += 1) {
      const x = ax + ((bx - ax) * c) / cuts;
      const y = ay + ((by - ay) * c) / cuts;
      const px = (x + jagX(x, y) + dx) * grain;
      const py = (y + jagY(x, y) + dy) * grain;
      if (k || c) paint.lineTo(px, py);
      else paint.moveTo(px, py);
    }
  }
  paint.closePath();
}

/** Plans the shards of the armour in `solid(i)` cells (cols × rows over the
 * figure): `pieces`, each its outline, its box in the figure (x, y, w, h),
 * its place in the sheet (sx, sy, at `grain`) and its flight, and the
 * sheet's size. */
export function planShards(size, core, cols, rows, solid, coarse = false) {
  const sites = shardSites(size, core, coarse);
  const count = sites.length / 2;
  const grain = coarse ? 0.55 : 0.75;
  const cw = size.width / cols;
  const ch = size.height / rows;
  // Each armour cell belongs to its nearest site.
  const held = new Uint16Array(count);
  const boxes = new Float32Array(count * 4);
  for (let i = 0; i < count; i += 1) boxes.set([Infinity, Infinity, -Infinity, -Infinity], i * 4);
  // (Every other cell each way is enough to say whose it is.)
  for (let i = 0; i < cols * rows; i += i % cols === cols - 1 ? cols + 1 : 2) {
    if (!solid(i)) continue;
    const x = ((i % cols) + 0.5) * cw;
    const y = (Math.floor(i / cols) + 0.5) * ch;
    let best = 0;
    let least = Infinity;
    for (let s = 0; s < count; s += 1) {
      const d = (sites[s * 2] - x) ** 2 + (sites[s * 2 + 1] - y) ** 2;
      if (d < least) {
        least = d;
        best = s;
      }
    }
    held[best] += 1;
    const o = best * 4;
    boxes[o] = Math.min(boxes[o], x);
    boxes[o + 1] = Math.min(boxes[o + 1], y);
    boxes[o + 2] = Math.max(boxes[o + 2], x);
    boxes[o + 3] = Math.max(boxes[o + 3], y);
  }
  const pieces = [];
  const width = coarse ? 640 : 1024;
  const whole = [-60, -60, size.width + 60, size.height + 60];
  let sx = 0;
  let sy = 0;
  let row = 0;
  for (let i = 0; i < count; i += 1) {
    if (!held[i]) continue;
    const o = i * 4;
    // (The broken edge reaches a little past the cells.)
    const x = Math.max(0, Math.floor(boxes[o] - 2 * cw - 9));
    const y = Math.max(0, Math.floor(boxes[o + 1] - 2 * ch - 9));
    const w = Math.min(size.width, Math.ceil(boxes[o + 2] + 2 * cw + 9)) - x;
    const h = Math.min(size.height, Math.ceil(boxes[o + 3] + 2 * ch + 9)) - y;
    const tw = Math.ceil(w * grain) + 2;
    const th = Math.ceil(h * grain) + 2;
    if (sx + tw > width) {
      sx = 0;
      sy += row;
      row = 0;
    }
    const cx = x + w / 2;
    const cy = y + h / 2;
    const reach = Math.hypot(cx - core[0], cy - core[1]);
    // Out from the reactor; towards the floor, aside along it.
    const dx = 1.5 * (cx - core[0]) + (hash(i, 11) - 0.5) * size.height * 0.165;
    const dy = (cy > core[1] ? 0.5 : 1) * (cy - core[1]) + (hash(i, 12) - 0.6) * size.height * 0.11;
    const d = Math.hypot(dx, dy) || 1;
    // Nearest the blast, thrown the furthest; some come at the reader.
    const near = 1 - Math.min(1, reach / (size.height * 0.75));
    pieces.push({
      shape: shardOutline(sites, i, whole),
      x,
      y,
      w,
      h,
      cx,
      cy,
      sx,
      sy,
      tw: w * grain,
      th: h * grain,
      dx: dx / d,
      dy: dy / d,
      throw: size.height * (0.26 + 0.36 * hash(i, 13) + 0.2 * near),
      spin: (hash(i, 14) - 0.5) * 3.4,
      flip: 1.4 + 3.6 * hash(i, 15),
      grow: 0.75 * hash(i, 16) ** 2,
      reach: reach / size.height,
    });
    sx += tw;
    row = Math.max(row, th);
  }
  return { pieces, width, height: Math.max(1, sy + row), grain };
}
