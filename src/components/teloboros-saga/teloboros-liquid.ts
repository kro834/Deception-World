/** Liquid nanomachine suit-up (owner, 2026-12-02: 「ナノマシン装着はレクソナンス
 * の様な液体型」). A nanite is far below a pixel; what a viewer sees is the
 * collective, a sheet of liquid metal that runs over each plate and sets into
 * the supplied art. This reuses Rexonance's LIQUID FRONT
 * (src/lib/rexonance-liquid-front.js): every plate has one straight front with
 * a fixed fractal lip, fitted once to its pixels' times, so a frame is a closed
 * form of progress — the same progress always paints the same pixels.
 *
 * Plates partition the 320×480 sample grid of the front view: each traced
 * blade (its front runs root to tip), and the untraced suit in connected
 * iso-time bands of the spiral (cut by a coarse grid when large). A plate's art, its liquid
 * metal and its gold lip are baked once into atlases as soft-masked sprites
 * whose masks sum to one, and they are composited with `lighter`, so plates
 * sum back to the art with no seam. Settled plates are a prefix by finish
 * time, cached in one buffer that is only ever rebuilt from that prefix. */
import { fitLiquidFront, liquidFrontPath, liquidProgress } from "../../lib/rexonance-liquid-front.js";

/** The metal sheet runs this far (progress) ahead of the paint. */
export const LIQUID_LEAD = 0.055;
/** The gold lip and the wet band behind it, measured back from the metal's
 * front: at most these, and never more than a share of the plate's own run,
 * so a quick plate gets a thin lip, not a gold plate. */
export const LIQUID_LIP = 0.0045;
export const LIQUID_WET = 0.017;
const LIP_SHARE = 0.07;
const WET_SHARE = 0.26;
// Plates are coarse enough that a phone clips a few dozen fronts a frame
// (iPhone 18 Pro Simulator Safari: no frame over 50 ms in a per-frame sweep).
const BAND = 0.09;
const CAP = 3600;
const CELL = 48;
const MIN_PIECE = 260;
/** The most of the spiral (progress) a plate may span. */
export const LIQUID_SPAN = 0.13;
const SPAN = LIQUID_SPAN;
const SPECK = 24;
const DILATE = 2;
const BLADE_LENGTHS = 1;

type Seams = { ids: Int16Array; along: Uint8Array } | null;

export type LiquidPlates = {
  width: number;
  height: number;
  count: number;
  /** Plate of each grid pixel (dilated two pixels past the art), or −1. */
  owner: Int32Array;
  /** Bounding box per plate in grid px, [x0, x1) × [y0, y1), with a two-pixel margin. */
  x0: Int16Array;
  y0: Int16Array;
  x1: Int16Array;
  y1: Int16Array;
  /** Each plate's front (rexonance-liquid-front.js), in grid px and progress. */
  fronts: Float32Array[];
  /** Plates by the time their paint is whole, and those times. */
  order: Int32Array;
  ends: Float32Array;
  /** The fitted pixels of each plate (CSR) — the tests' "landed" checks. */
  first: Int32Array;
  pixels: Int32Array;
  /** The times the fronts were fitted to: the spiral's, but a speck's is
   * clamped into the time of the plate it joined. */
  times: Float32Array;
};

/**
 * Partitions the art's pixels (alpha > 0) into plates and fits each a front
 * to `times` (progress at which that pixel's paint lands).
 */
export function planLiquidPlates(
  rgba: ArrayLike<number>,
  width: number,
  height: number,
  times: Float32Array,
  seams: Seams = null,
): LiquidPlates {
  const n = width * height;
  const key = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i += 1) {
    if (!rgba[i * 4 + 3]) continue;
    const id = seams ? seams.ids[i] : -1;
    key[i] = id >= 0
      ? 1_000_000 + id * BLADE_LENGTHS + Math.min(BLADE_LENGTHS - 1, Math.floor((seams!.along[i] * BLADE_LENGTHS) / 256))
      : Math.max(0, Math.floor(times[i] / BAND));
  }
  // Connected pieces of one key (4-connected); a large piece of the suit is
  // cut by a coarse grid so that a single straight front can fit it.
  const label = new Int32Array(n).fill(-1);
  const queue = new Int32Array(n);
  const sizes: number[] = [];
  let count = 0;
  for (let seed = 0; seed < n; seed += 1) {
    if (key[seed] < 0 || label[seed] >= 0) continue;
    const k = key[seed];
    let head = 0;
    let tail = 0;
    queue[tail++] = seed;
    label[seed] = count;
    while (head < tail) {
      const i = queue[head++];
      const x = i % width;
      const y = (i - x) / width;
      if (x > 0 && label[i - 1] < 0 && key[i - 1] === k) { label[i - 1] = count; queue[tail++] = i - 1; }
      if (x < width - 1 && label[i + 1] < 0 && key[i + 1] === k) { label[i + 1] = count; queue[tail++] = i + 1; }
      if (y > 0 && label[i - width] < 0 && key[i - width] === k) { label[i - width] = count; queue[tail++] = i - width; }
      if (y < height - 1 && label[i + width] < 0 && key[i + width] === k) { label[i + width] = count; queue[tail++] = i + width; }
    }
    if (tail > CAP && k < 1_000_000) {
      // Re-label the piece by grid cell.
      const cells = new Map<number, number>();
      for (let q = 0; q < tail; q += 1) {
        const i = queue[q];
        const x = i % width;
        const cell = Math.floor((i - x) / width / CELL) * 1000 + Math.floor(x / CELL);
        let id = cells.get(cell);
        if (id === undefined) {
          id = count + cells.size;
          cells.set(cell, id);
          sizes.push(0);
        }
        label[i] = id;
        sizes[id] += 1;
      }
      count += cells.size;
    } else {
      sizes.push(tail);
      count += 1;
    }
  }
  // Crumbs join the neighbour they share most edge with, but only where the
  // joined plate still spans at most SPAN of the spiral: a front sweeps its
  // plate in one go, so a plate's span is how early its last pixel can set.
  const early = new Float32Array(count).fill(Infinity);
  const late = new Float32Array(count).fill(-Infinity);
  for (let i = 0; i < n; i += 1) {
    const l = label[i];
    if (l < 0) continue;
    if (times[i] < early[l]) early[l] = times[i];
    if (times[i] > late[l]) late[l] = times[i];
  }
  const parent = Int32Array.from({ length: count }, (_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  const shared = new Map<number, number>();
  const members: number[][] = Array.from({ length: count }, () => []);
  for (let i = 0; i < n; i += 1) if (label[i] >= 0 && sizes[label[i]] < MIN_PIECE) members[label[i]].push(i);
  for (let l = 0; l < count; l += 1) {
    if (sizes[l] >= MIN_PIECE || !members[l].length) continue;
    shared.clear();
    const own = find(l);
    for (const i of members[l]) {
      const x = i % width;
      for (const j of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
        if (j < 0 || j >= n || label[j] < 0) continue;
        const other = find(label[j]);
        if (other !== own) shared.set(other, (shared.get(other) ?? 0) + 1);
      }
    }
    let best = -1;
    let most = 0;
    for (const [other, edges] of shared) {
      const span = Math.max(late[other], late[own]) - Math.min(early[other], early[own]);
      if (edges > most && span <= SPAN) { most = edges; best = other; }
    }
    if (best >= 0) {
      parent[own] = best;
      sizes[best] += sizes[own];
      early[best] = Math.min(early[best], early[own]);
      late[best] = Math.max(late[best], late[own]);
    }
  }
  // A speck of a few pixels whose time no neighbour shares (a seam's stray
  // pixel, the spiral's ripple) joins the neighbour it shares most edge
  // with anyway, and sets in that plate's time: its time is clamped into
  // the plate's.
  const settledRoot = new Int32Array(n).fill(-1);
  const speckPixels = new Map<number, number[]>();
  for (let i = 0; i < n; i += 1) {
    if (label[i] < 0) continue;
    const root = find(label[i]);
    settledRoot[i] = root;
    if (sizes[root] >= SPECK) continue;
    const list = speckPixels.get(root);
    if (list) list.push(i);
    else speckPixels.set(root, [i]);
  }
  for (const [root, list] of speckPixels) {
    shared.clear();
    const own = find(root);
    for (const i of list) {
      const x = i % width;
      for (const j of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
        if (j < 0 || j >= n || label[j] < 0) continue;
        const other = find(label[j]);
        if (other !== own) shared.set(other, (shared.get(other) ?? 0) + 1);
      }
    }
    let best = -1;
    let most = 0;
    for (const [other, edges] of shared) if (edges > most) { most = edges; best = other; }
    if (best >= 0) {
      parent[own] = best;
      sizes[best] += sizes[own];
    }
  }
  // The times the fronts are fitted to: the spiral's, but for the specks.
  const fit = times.slice();
  for (let i = 0; i < n; i += 1) {
    if (label[i] < 0) continue;
    const root = find(label[i]);
    if (root !== settledRoot[i]) fit[i] = Math.max(early[root], Math.min(late[root], times[i]));
  }
  const compact = new Int32Array(count).fill(-1);
  let plates = 0;
  for (let i = 0; i < n; i += 1) {
    if (label[i] < 0) continue;
    const root = find(label[i]);
    if (compact[root] < 0) compact[root] = plates++;
    label[i] = compact[root];
  }
  // CSR of the fitted (opaque) pixels.
  const first = new Int32Array(plates + 1);
  for (let i = 0; i < n; i += 1) if (label[i] >= 0) first[label[i] + 1] += 1;
  for (let p = 0; p < plates; p += 1) first[p + 1] += first[p];
  const pixels = new Int32Array(first[plates]);
  const fill = first.slice(0, plates);
  for (let i = 0; i < n; i += 1) if (label[i] >= 0) pixels[fill[label[i]]++] = i;
  // The soft masks need a plate past the art's edge: dilate twice.
  const owner = label.slice();
  for (let pass = 0; pass < DILATE; pass += 1) {
    const prior = owner.slice();
    for (let i = 0; i < n; i += 1) {
      if (prior[i] >= 0) continue;
      const x = i % width;
      const y = (i - x) / width;
      const next = x > 0 && prior[i - 1] >= 0 ? prior[i - 1]
        : x < width - 1 && prior[i + 1] >= 0 ? prior[i + 1]
          : y > 0 && prior[i - width] >= 0 ? prior[i - width]
            : y < height - 1 && prior[i + width] >= 0 ? prior[i + width] : -1;
      owner[i] = next;
    }
  }
  const x0 = new Int16Array(plates).fill(width);
  const y0 = new Int16Array(plates).fill(height);
  const x1 = new Int16Array(plates);
  const y1 = new Int16Array(plates);
  for (let i = 0; i < n; i += 1) {
    const p = owner[i];
    if (p < 0) continue;
    const x = i % width;
    const y = (i - x) / width;
    if (x < x0[p]) x0[p] = x;
    if (y < y0[p]) y0[p] = y;
    if (x + 1 > x1[p]) x1[p] = x + 1;
    if (y + 1 > y1[p]) y1[p] = y + 1;
  }
  for (let p = 0; p < plates; p += 1) {
    // Two pixels of margin: the softened mask spills 1.5 past the plate.
    x0[p] = Math.max(0, x0[p] - 2);
    y0[p] = Math.max(0, y0[p] - 2);
    x1[p] = Math.min(width, x1[p] + 2);
    y1[p] = Math.min(height, y1[p] + 2);
  }
  const fronts: Float32Array[] = [];
  for (let p = 0; p < plates; p += 1) {
    const from = first[p];
    fronts.push(fitLiquidFront(first[p + 1] - from, (k: number, out: Float64Array) => {
      const i = pixels[from + k];
      const x = i % width;
      out[0] = x + 0.5;
      out[1] = (i - x) / width + 0.5;
      out[2] = 0.5;
      out[3] = fit[i];
    }, p + 1)!);
  }
  const order = Int32Array.from({ length: plates }, (_, i) => i).sort((a, b) => fronts[a][5] - fronts[b][5] || a - b);
  const ends = Float32Array.from(order, (p) => fronts[p][5]);
  return { width, height, count: plates, owner, x0, y0, x1, y1, fronts, order, ends, first, pixels, times: fit };
}

type Surface = { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D };
type MakeSurface = (w: number, h: number) => Surface;
type Slot = Int32Array;

/** Shelf-packs w × h boxes into a strip `width` wide; [x, y] per box and the height. */
function pack(widths: ArrayLike<number>, heights: ArrayLike<number>, width: number) {
  const n = widths.length;
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => heights[b] - heights[a] || a - b);
  const at = new Int32Array(n * 2);
  let x = 1;
  let y = 1;
  let row = 0;
  for (const i of order) {
    if (x + widths[i] + 1 > width) {
      x = 1;
      y += row + 2;
      row = 0;
    }
    at[i * 2] = x;
    at[i * 2 + 1] = y;
    x += widths[i] + 2;
    row = Math.max(row, heights[i]);
  }
  return { at, height: y + row + 1 };
}

function rectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
}

const hash = (i: number, salt: number) => {
  const s = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

/** A four-pointed star glint, baked once. */
function makeGlint(makeSurface: MakeSurface) {
  const { canvas, ctx } = makeSurface(32, 32);
  const core = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  core.addColorStop(0, "rgba(255,255,255,1)");
  core.addColorStop(0.12, "rgba(214,246,255,0.9)");
  core.addColorStop(0.4, "rgba(110,196,255,0.22)");
  core.addColorStop(1, "rgba(80,150,255,0)");
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, 32, 32);
  ctx.fillStyle = "rgba(236,250,255,0.55)";
  ctx.fillRect(1, 15.4, 30, 1.2);
  ctx.fillRect(15.4, 1, 1.2, 30);
  ctx.fillStyle = "rgba(236,250,255,0.5)";
  ctx.fillRect(9, 15, 14, 2);
  ctx.fillRect(15, 9, 2, 14);
  return canvas;
}

/**
 * Bakes the liquid sheets of one front view: water-blue and deep-blue chrome
 * keeping a trace of the art's crimson and violet crystals, with fixed
 * star-like glints, and a gold lip. Returns a renderer whose frames are a
 * function of progress only.
 */
export function createLiquidSuit(
  image: CanvasImageSource & { naturalWidth: number; naturalHeight: number },
  plan: LiquidPlates,
  makeSurface: MakeSurface,
) {
  const { width, height, count, owner, x0, y0, x1, y1, fronts, order, ends } = plan;
  // Integer sprite scale: sprites land 1:1 in the settled and compose buffers.
  const S = Math.max(1, Math.min(3, Math.floor(image.naturalWidth / width)));
  const M = S / 2;
  const W = width * S;
  const H = height * S;
  const bw = new Int32Array(count);
  const bh = new Int32Array(count);
  const mw = new Int32Array(count);
  const mh = new Int32Array(count);
  for (let p = 0; p < count; p += 1) {
    bw[p] = (x1[p] - x0[p]) * S;
    bh[p] = (y1[p] - y0[p]) * S;
    mw[p] = Math.ceil((x1[p] - x0[p]) * M);
    mh[p] = Math.ceil((y1[p] - y0[p]) * M);
  }
  const ATLAS = 2048;
  const artPack = pack(bw, bh, ATLAS);
  // Metal and lip share one half-resolution atlas, two slots per plate.
  const twin = new Int32Array(count * 2);
  const twinH = new Int32Array(count * 2);
  for (let p = 0; p < count; p += 1) {
    twin[p * 2] = twin[p * 2 + 1] = mw[p];
    twinH[p * 2] = twinH[p * 2 + 1] = mh[p];
  }
  const sheetPack = pack(twin, twinH, ATLAS);
  const art = makeSurface(ATLAS, Math.max(1, artPack.height));
  const sheets = makeSurface(ATLAS, Math.max(1, sheetPack.height));
  const artSlot: Slot = artPack.at;
  const sheetSlot: Slot = sheetPack.at;

  // The full-size liquid metal and gold lip, made with blend modes only.
  // ("art": the art itself, multiplied in for a chrome's contrast.)
  const tint = (surface: Surface, steps: readonly (readonly [GlobalCompositeOperation, string, number])[]) => {
    const g = surface.ctx;
    g.globalCompositeOperation = "source-over";
    g.globalAlpha = 1;
    g.drawImage(image, 0, 0, W, H);
    for (const [mode, color, alpha] of steps) {
      g.globalCompositeOperation = mode;
      g.globalAlpha = alpha;
      if (color === "art") g.drawImage(image, 0, 0, W, H);
      else {
        g.fillStyle = color;
        g.fillRect(0, 0, W, H);
      }
    }
    g.globalCompositeOperation = "destination-in";
    g.globalAlpha = 1;
    g.drawImage(image, 0, 0, W, H);
    g.globalCompositeOperation = "source-over";
  };
  const full = makeSurface(W, H);
  const glint = makeGlint(makeSurface);
  // Every plate's mask (its box plus a zero border) in one grid-resolution
  // sheet, written once: the bilinear upscale of complementary masks sums to
  // one, so neighbouring sprites add back to the art.
  const mwBox = Int32Array.from({ length: count }, (_, p) => x1[p] - x0[p] + 2);
  const mhBox = Int32Array.from({ length: count }, (_, p) => y1[p] - y0[p] + 2);
  const maskPack = pack(mwBox, mhBox, 1024);
  const mask = makeSurface(1024, Math.max(1, maskPack.height));
  {
    const data = mask.ctx.createImageData(1024, Math.max(1, maskPack.height));
    for (let p = 0; p < count; p += 1) {
      const mx = maskPack.at[p * 2];
      const my = maskPack.at[p * 2 + 1];
      for (let y = 1; y < mhBox[p] - 1; y += 1) {
        const row = (y0[p] + y - 1) * width + x0[p] - 1;
        const out = (my + y) * 1024 + mx;
        for (let x = 1; x < mwBox[p] - 1; x += 1) if (owner[row + x] === p) data.data[(out + x) * 4 + 3] = 255;
      }
    }
    mask.ctx.putImageData(data, 0, 0);
  }
  // Softened once more (two bilinear passes, the same for every plate, so
  // the masks still sum to one): a plate's edge is a smooth curve, not a
  // stair of grid pixels, even under the inspection camera.
  const soft = makeSurface(2048, Math.max(1, maskPack.height * 2));
  soft.ctx.imageSmoothingEnabled = true;
  soft.ctx.drawImage(mask.canvas, 0, 0, 2048, Math.max(1, maskPack.height * 2));
  const bakeInto = (
    source: CanvasImageSource, sx: number, sy: number, slot: Slot, s: number,
    target: Surface, p: number, sw: number, sh: number,
  ) => {
    const g = target.ctx;
    const w = x1[p] - x0[p];
    const h = y1[p] - y0[p];
    const tx = slot[s * 2];
    const ty = slot[s * 2 + 1];
    g.save();
    g.beginPath();
    rectPath(g, tx, ty, sw, sh);
    g.clip();
    g.globalCompositeOperation = "source-over";
    g.drawImage(source, x0[p] * sx, y0[p] * sy, w * sx, h * sy, tx, ty, sw, sh);
    g.globalCompositeOperation = "destination-in";
    g.drawImage(soft.canvas, (maskPack.at[p * 2] + 1) * 2, (maskPack.at[p * 2 + 1] + 1) * 2, w * 2, h * 2, tx, ty, sw, sh);
    g.restore();
  };
  art.ctx.imageSmoothingEnabled = sheets.ctx.imageSmoothingEnabled = true;
  // The art, from the original at the plate's own box.
  const ax = image.naturalWidth / width;
  const ay = image.naturalHeight / height;
  for (let p = 0; p < count; p += 1) bakeInto(image, ax, ay, artSlot, p, art, p, bw[p], bh[p]);
  // Liquid metal: deep-blue chrome, the crystals' crimson and violet kept as a
  // trace under the blue, and fine star glints fixed in the sheet.
  tint(full, [
    ["multiply", "art", 1],
    ["multiply", "art", 1],
    ["multiply", "art", 1],
    ["color", "#2a78e6", 0.62],
    ["screen", "#0a1f4a", 1],
    ["soft-light", "#bfeaff", 0.5],
  ]);
  {
    const g = full.ctx;
    g.globalCompositeOperation = "lighter";
    for (let i = 0; i < width * height; i += 1) {
      if (owner[i] < 0 || hash(i, 3) > 0.006) continue;
      const x = i % width;
      const y = (i - x) / width;
      const opaque = x > 1 && y > 1 && x < width - 2 && y < height - 2 &&
        owner[i - 2] >= 0 && owner[i + 2] >= 0 && owner[i - 2 * width] >= 0 && owner[i + 2 * width] >= 0;
      if (!opaque) continue;
      const size = S * (4 + 9 * hash(i, 7) ** 3);
      g.globalAlpha = 0.7 + 0.3 * hash(i, 11);
      g.drawImage(glint, (x + 0.5) * S - size / 2, (y + 0.5) * S - size / 2, size, size);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
  }
  for (let p = 0; p < count; p += 1) bakeInto(full.canvas, S, S, sheetSlot, p * 2, sheets, p, mw[p], mh[p]);
  // The lip: gold, brightest at its edge.
  tint(full, [
    ["color", "#ffc65a", 1],
    ["screen", "#fff2cf", 0.42],
  ]);
  for (let p = 0; p < count; p += 1) bakeInto(full.canvas, S, S, sheetSlot, p * 2 + 1, sheets, p, mw[p], mh[p]);
  full.canvas.width = full.canvas.height = 1;
  mask.canvas.width = mask.canvas.height = soft.canvas.width = soft.canvas.height = 1;

  const settled = makeSurface(W, H);
  const compose = makeSurface(W, H);
  // A checkpoint of the prefix at a multiple of ANCHOR plates, so scrolling
  // back copies it and adds a few plates instead of rebuilding them all.
  const anchor = makeSurface(W, H);
  const ANCHOR = 12;
  let anchorCount = 0;
  let settledCount = 0;
  const copy = (to: Surface, from: Surface) => {
    to.ctx.setTransform(1, 0, 0, 1, 0, 0);
    to.ctx.globalAlpha = 1;
    to.ctx.globalCompositeOperation = "copy";
    to.ctx.drawImage(from.canvas, 0, 0);
    to.ctx.globalCompositeOperation = "source-over";
  };
  const addSettled = (from: number, to: number) => {
    const g = settled.ctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = "lighter";
    g.globalAlpha = 1;
    for (let k = from; k < to; k += 1) {
      const p = order[k];
      g.drawImage(art.canvas, artSlot[p * 2], artSlot[p * 2 + 1], bw[p], bh[p], x0[p] * S, y0[p] * S, bw[p], bh[p]);
      // (Only the last boundary this call passes: a rebuild copies once.)
      if ((k + 1) % ANCHOR === 0 && k + 1 > anchorCount && to - (k + 1) < ANCHOR) {
        g.globalCompositeOperation = "source-over";
        copy(anchor, settled);
        anchorCount = k + 1;
        g.globalCompositeOperation = "lighter";
      }
    }
    g.globalCompositeOperation = "source-over";
  };
  const settleTo = (k: number) => {
    if (k === settledCount) return;
    if (k < settledCount) {
      // Never erased: rebuilt from the same prefix, in the same order, from
      // the checkpoint when it lies within the prefix.
      if (anchorCount > k) {
        anchorCount = 0;
        settled.ctx.setTransform(1, 0, 0, 1, 0, 0);
        settled.ctx.clearRect(0, 0, W, H);
        settledCount = 0;
        // (The checkpoint is rebuilt on the way back up.)
        addSettled(0, k - (k % ANCHOR));
        settledCount = k - (k % ANCHOR);
      } else if (anchorCount > 0) {
        copy(settled, anchor);
        settledCount = anchorCount;
      } else {
        settled.ctx.setTransform(1, 0, 0, 1, 0, 0);
        settled.ctx.clearRect(0, 0, W, H);
        settledCount = 0;
      }
    }
    addSettled(settledCount, k);
    settledCount = k;
  };
  // Plates settled by p: their ends are ≤ p.
  const settledBy = (p: number) => {
    let low = 0;
    let high = count;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (ends[mid] <= p) low = mid + 1;
      else high = mid;
    }
    return low;
  };
  const sprite = (g: CanvasRenderingContext2D, source: HTMLCanvasElement, slot: Slot, s: number, p: number, sw: number, sh: number) => {
    g.drawImage(source, slot[s * 2], slot[s * 2 + 1], sw, sh, x0[p], y0[p], x1[p] - x0[p], y1[p] - y0[p]);
  };
  // The region set at `outer` and not yet at `inner` (inner ≤ outer), as the
  // current clip. False when it is empty; no clip when it is the whole plate.
  const ring = (g: CanvasRenderingContext2D, p: number, outer: number, inner: number) => {
    const front = fronts[p];
    const a = liquidProgress(front, outer);
    const b = liquidProgress(front, inner);
    if (a <= 0 || b >= 1) return false;
    if (a >= 1 && b <= 0) return true;
    g.beginPath();
    if (a >= 1) rectPath(g, x0[p], y0[p], x1[p] - x0[p], y1[p] - y0[p]);
    else liquidFrontPath(g, front, outer, true);
    if (b > 0) liquidFrontPath(g, front, inner, true);
    g.clip("evenodd");
    return true;
  };

  /** Paints progress p into ctx's (0, 0, w, h). Never allocates. */
  const draw = (ctx: CanvasRenderingContext2D, p: number, reduced: boolean, w: number, h: number) => {
    const k = settledBy(p);
    settleTo(k);
    const g = compose.ctx;
    let moving = false;
    for (let j = k; j < count; j += 1) {
      const plate = order[j];
      if (p + LIQUID_LEAD > fronts[plate][4]) { moving = true; break; }
    }
    if (!moving) {
      ctx.drawImage(settled.canvas, 0, 0, W, H, 0, 0, w, h);
      return;
    }
    copy(compose, settled);
    g.setTransform(S, 0, 0, S, 0, 0);
    g.globalCompositeOperation = "lighter";
    const metalAt = p + LIQUID_LEAD;
    for (let j = k; j < count; j += 1) {
      const plate = order[j];
      const front = fronts[plate];
      if (metalAt <= front[4]) continue;
      const paint = liquidProgress(front, p);
      const sw = mw[plate];
      const sh = mh[plate];
      // The art, set behind the liquid.
      if (paint > 0) {
        g.save();
        g.beginPath();
        liquidFrontPath(g, front, p, true);
        g.clip();
        sprite(g, art.canvas, artSlot, plate, plate, bw[plate], bh[plate]);
        g.restore();
      }
      // The liquid metal between its own front and the paint's.
      g.save();
      if (ring(g, plate, metalAt, p)) sprite(g, sheets.canvas, sheetSlot, plate * 2, plate, sw, sh);
      g.restore();
      if (reduced) continue;
      // The newest metal is wet (the sheet once more, added), and its very
      // edge is gold.
      const run = front[5] - front[4];
      const lip = Math.min(LIQUID_LIP, LIP_SHARE * run);
      const wet = Math.min(LIQUID_WET, WET_SHARE * run);
      g.save();
      if (ring(g, plate, metalAt - lip, metalAt - wet)) {
        g.globalAlpha = 0.5;
        sprite(g, sheets.canvas, sheetSlot, plate * 2, plate, sw, sh);
      }
      g.restore();
      g.save();
      if (ring(g, plate, metalAt, metalAt - lip)) {
        g.globalCompositeOperation = "source-over";
        g.globalAlpha = 0.92;
        sprite(g, sheets.canvas, sheetSlot, plate * 2 + 1, plate, sw, sh);
      }
      g.restore();
    }
    g.globalCompositeOperation = "source-over";
    g.globalAlpha = 1;
    ctx.drawImage(compose.canvas, 0, 0, W, H, 0, 0, w, h);
  };
  const release = () => {
    for (const surface of [art, sheets, settled, compose, anchor]) surface.canvas.width = surface.canvas.height = 0;
    settledCount = anchorCount = 0;
  };
  return { draw, release, size: [W, H] as const, atlasHeights: [artPack.height, sheetPack.height] as const };
}
export type LiquidSuit = ReturnType<typeof createLiquidSuit>;
