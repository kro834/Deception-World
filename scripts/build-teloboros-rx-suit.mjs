#!/usr/bin/env node
// REXONANCE SAGA S-QUASAR (owner, 2026-12-03: 「レクソナンスサーガの装着をエスクエーサーにも
// 適用して」): S-Quasar's suit in the Rexonance scroll engine's terms
// (src/lib/rexonance-resonance.js mountRexonanceAssembly), as
// scripts/build-meta-unitas-rx-suit.mjs makes Meta Unitas'. Reproducible:
//
//   node scripts/build-teloboros-rx-suit.mjs [--debug=<dir>]
//
// Reads the owner's art, public/teloboros-saga/armor.webp (マックス) and
// ultra-armor.webp (ウルトラ, the same 1024 x 1536 frame), and writes
// public/teloboros-rx-suit-20261203/*.webp and src/lib/teloboros-rx-suit.ts.
//
// The armour grows as the engine's nanite skin (src/lib/nanite-skin.ts, the
// `generation` hook), which runs one liquid front from the reactor over the
// body: the plates only time it (chest, waist, arms, legs; the parts off the
// body; the helmet last) and carry the driver's cut-out. So they are cut by
// body regions (hand-placed polygons over the 1024 x 1536 frame), not by the
// art's own edges, and no gold atlas or nanite kit is made (the skin has its
// own gold lip). Every figure pixel belongs to exactly one plate.
//
// The same wearer as Rexonance (月城悠真): the undersuit is Rexonance's,
// composited so its soles and reactor socket meet S-Quasar's soles and chest
// core. The driver (the belt and its galaxy display) is cut by its own outline
// and is on the body from the first frame (driver-standin.webp).
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const sharp = require(process.env.SHARP_MODULE || "sharp");
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const importTs = (path) => import(pathToFileURL(join(ROOT, path)).href);
const { REXONANCE_SUIT_MARKS, REXONANCE_SUIT_UNDERSUIT } = await importTs("src/lib/rexonance-suit.ts");
const { separateDriverPixels } = await import(pathToFileURL(join(ROOT, "src/lib/rexonance-unlit.js")).href);

const VERSION = "20261203";
const SOURCE = join(ROOT, "public/teloboros-saga");
const OUT_DIR = join(ROOT, `public/teloboros-rx-suit-${VERSION}/`);
const PUBLIC_PATH = `/teloboros-rx-suit-${VERSION}`;
const MODULE = join(ROOT, "src/lib/teloboros-rx-suit.ts");
const debugArg = process.argv.find((arg) => arg.startsWith("--debug="));
const DEBUG = debugArg ? debugArg.slice("--debug=".length) : null;

// --- Geometry (art px of the 1024 x 1536 frame) ------------------------------
const W = 1024;
const H = 1536;
const N = W * H;
const circle = (cx, cy, r, n = 28) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r)];
  });
const mirror = (poly) => poly.map(([x, y]) => [W - x, y]);

// The face's lights: the visor's eyes under the crest.
const FACE_GLOW = [
  [458, 194],
  [484, 202],
  [514, 218],
  [542, 202],
  [570, 194],
  [559, 219],
  [535, 241],
  [514, 263],
  [492, 241],
  [470, 219],
];
// The quasar vortex on the chest (the reactor: the skin's source and the
// light's origin), the visor, the driver, and the joints the scan lights.
const MARKS = {
  core: [519, 377],
  visor: [514, 218],
  belt: [513, 585],
  joints: [
    [519, 377],
    [358, 314],
    [671, 314],
    [245, 640],
    [780, 640],
    [408, 1130],
    [616, 1130],
  ],
};
const REACTOR_GLOW = circle(519, 377, 62, 20);

// The regions, claimed in this order (a pixel belongs to the first that holds
// it); what none holds is a ribbon (left or right of the axis).
const LEFT_SHOULDER = [
  [96, 294],
  [143, 207],
  [208, 172],
  [349, 171],
  [427, 253],
  [426, 317],
  [399, 352],
  [328, 378],
  [240, 403],
  [159, 447],
  [106, 408],
];
const LEFT_ARM = [
  [245, 422],
  [276, 389],
  [369, 360],
  [382, 416],
  [357, 480],
  [337, 544],
  [299, 638],
  [301, 710],
  [268, 763],
  [201, 760],
  [198, 701],
  [204, 626],
  [202, 547],
];
const LEFT_LEG = [
  [312, 765],
  [512, 765],
  [512, 995],
  [480, 1288],
  [435, 1479],
  [244, 1482],
  [246, 1422],
  [310, 1346],
  [338, 1255],
  [313, 1160],
  [310, 1070],
  [331, 975],
  [300, 948],
];
const REGIONS = [
  {
    id: "belt",
    group: "waist",
    poly: [
      [375, 566],
      [384, 548],
      [394, 543],
      [396, 536],
      [430, 530],
      [450, 540],
      [492, 534],
      [513, 519],
      [535, 534],
      [576, 540],
      [596, 530],
      [626, 536],
      [629, 543],
      [639, 547],
      [649, 565],
      [650, 611],
      [636, 628],
      [622, 638],
      [595, 638],
      [568, 630],
      [546, 643],
      [530, 642],
      [513, 650],
      [494, 642],
      [478, 643],
      [457, 630],
      [429, 638],
      [403, 638],
      [389, 627],
      [375, 611],
    ],
  },
  {
    id: "helmet",
    group: "helm",
    poly: [
      [395, 0],
      [437, 0],
      [470, 103],
      [514, 37],
      [553, 101],
      [588, 0],
      [627, 0],
      [626, 156],
      [598, 209],
      [561, 249],
      [514, 275],
      [467, 249],
      [431, 209],
      [402, 156],
    ],
  },
  {
    id: "bits",
    group: "bits",
    poly: [
      [90, 10],
      [395, 10],
      [395, 174],
      [326, 181],
      [207, 170],
      [90, 208],
    ],
  },
  {
    id: "tail",
    group: "tail",
    poly: [
      [612, 10],
      [872, 10],
      [940, 108],
      [932, 242],
      [881, 264],
      [842, 335],
      [822, 290],
      [815, 249],
      [845, 207],
      [878, 179],
      [845, 105],
      [721, 121],
      [680, 196],
      [618, 244],
      [609, 164],
    ],
  },
  { id: "shoulder-l", group: "shoulders", poly: LEFT_SHOULDER },
  { id: "shoulder-r", group: "shoulders", poly: mirror(LEFT_SHOULDER) },
  { id: "arm-l", group: "arms", poly: LEFT_ARM, bands: [640] },
  { id: "arm-r", group: "arms", poly: mirror(LEFT_ARM), bands: [640] },
  {
    id: "chest",
    group: "chest",
    poly: [
      [409, 224],
      [615, 224],
      [675, 339],
      [643, 447],
      [608, 528],
      [564, 562],
      [460, 562],
      [416, 530],
      [381, 447],
      [349, 339],
    ],
  },
  {
    id: "waist",
    group: "waist",
    poly: [
      [373, 595],
      [651, 595],
      [696, 696],
      [718, 771],
      [696, 856],
      [665, 807],
      [551, 765],
      [513, 774],
      [473, 765],
      [359, 807],
      [328, 856],
      [306, 771],
      [328, 696],
    ],
  },
  { id: "leg-l", group: "legs", poly: LEFT_LEG, bands: [986, 1270] },
  { id: "leg-r", group: "legs", poly: mirror(LEFT_LEG), bands: [986, 1270] },
];
const DRIVER = ["belt"];
const ORNAMENT_GROUPS = ["tail", "ribbon", "bits"];
// A plate grows from this side of its box (the engine's seat).
const DIRS = { helm: "up", chest: "up", shoulders: "up", arms: "down", waist: "down", legs: "up", bits: "up", tail: "down", ribbon: "down" };

// --- The source --------------------------------------------------------------
async function readArt(name) {
  const { data, info } = await sharp(join(SOURCE, name)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== W || info.height !== H) throw new Error(`${name}: expected ${W} x ${H}`);
  return data;
}
const art = await readArt("armor.webp");
const alpha = new Float32Array(N);
for (let i = 0; i < N; i += 1) alpha[i] = art[i * 4 + 3] / 255;

const svgPath = (points) => `M${points.map(([x, y]) => `${x} ${y}`).join("L")}Z`;
async function rasterise(poly) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#000"/><path d="${svgPath(poly)}" fill="#fff"/></svg>`;
  const { data, info } = await sharp(Buffer.from(svg)).greyscale().raw().toBuffer({ resolveWithObject: true });
  const out = new Uint8Array(N);
  const step = info.channels;
  for (let i = 0; i < N; i += 1) out[i] = data[i * step] > 127 ? 1 : 0;
  return out;
}

// --- Partition (hard, exact: each painted pixel has one plate) ---------------
const owner = new Int16Array(N).fill(-1);
const plates = [];
for (const region of REGIONS) {
  const mask = await rasterise(region.poly);
  const cuts = region.bands ?? [];
  const ids = cuts.length
    ? Array.from({ length: cuts.length + 1 }, (_, k) => `${region.id}-${k + 1}`)
    : [region.id];
  const first = plates.length;
  for (const id of ids) plates.push({ id, group: region.group, region: region.id });
  for (let y = 0; y < H; y += 1) {
    let band = 0;
    while (band < cuts.length && y >= cuts[band]) band += 1;
    for (let x = 0; x < W; x += 1) {
      const i = y * W + x;
      if (owner[i] >= 0 || !mask[i] || alpha[i] < 0.004) continue;
      owner[i] = first + band;
    }
  }
}
const RIBBON_L = plates.push({ id: "ribbon-l", group: "ribbon", region: "ribbon-l" }) - 1;
const RIBBON_R = plates.push({ id: "ribbon-r", group: "ribbon", region: "ribbon-r" }) - 1;
for (let i = 0; i < N; i += 1)
  if (owner[i] < 0 && alpha[i] >= 0.004) owner[i] = i % W < W / 2 ? RIBBON_L : RIBBON_R;

// --- Delivery (the whole frame at 693 x 1040, as Meta Unitas') ----------------
const FIG_W = 693;
const FIG_H = 1040;
const SCALE = FIG_H / H;
const fx = (x) => Math.round(x * SCALE * 10) / 10;
const fy = (y) => Math.round(y * SCALE * 10) / 10;
const toDelivery = (raw) =>
  sharp(raw, { raw: { width: W, height: H, channels: 4 } })
    .resize(FIG_W, FIG_H, { kernel: "lanczos3", fit: "fill" })
    .raw()
    .toBuffer();

mkdirSync(OUT_DIR, { recursive: true });
for (const file of readdirSync(OUT_DIR)) rmSync(join(OUT_DIR, file));
const files = [];
async function writeWebp(name, raw, width, height, options = {}) {
  const result = await sharp(raw, { raw: { width, height, channels: 4 } })
    .webp({ quality: 82, alphaQuality: 90, effort: 6, smartSubsample: true, ...options })
    .toFile(join(OUT_DIR, name));
  files.push({ name, bytes: result.size });
  return `${PUBLIC_PATH}/${name}`;
}

// The finished figures (the scene's art; マックス and the chain's ウルトラ),
// whole, at the delivery size. The page's own still is the owner's file.
const FIGURE = await writeWebp("figure.webp", await toDelivery(art), FIG_W, FIG_H, { quality: 86 });
const ultraArt = await readArt("ultra-armor.webp");
const ULTRA = await writeWebp("ultra.webp", await toDelivery(ultraArt), FIG_W, FIG_H, { quality: 86 });

// The undersuit: Rexonance's (the same wearer), its soles on S-Quasar's soles
// and its reactor socket on the quasar core.
const UNDERSUIT_SOURCE = join(ROOT, "public", REXONANCE_SUIT_UNDERSUIT.slice(1));
const under = await sharp(UNDERSUIT_SOURCE).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
let underSole = 0;
for (let y = under.info.height - 1; y >= 0 && !underSole; y -= 1)
  for (let x = 0; x < under.info.width; x += 1)
    if (under.data[(y * under.info.width + x) * 4 + 3] > 40) {
      underSole = y;
      break;
    }
let figureSole = 0;
for (let y = H - 1; y >= 0 && !figureSole; y -= 1)
  for (let x = 236; x < 788; x += 1)
    if (alpha[y * W + x] > 0.16) {
      figureSole = y;
      break;
    }
const [ucx, ucy] = REXONANCE_SUIT_MARKS.core;
const uScale = ((figureSole - MARKS.core[1]) * SCALE) / (underSole - ucy);
const UNDERSUIT_PLACE = {
  left: Math.round(MARKS.core[0] * SCALE - ucx * uScale),
  top: Math.round(figureSole * SCALE - underSole * uScale),
  width: Math.round(under.info.width * uScale),
  height: Math.round(under.info.height * uScale),
};
const undersuitRaw = Buffer.alloc(FIG_W * FIG_H * 4);
{
  const { width, height, left, top } = UNDERSUIT_PLACE;
  const scaled = await sharp(UNDERSUIT_SOURCE).ensureAlpha().resize(width, height, { kernel: "lanczos3", fit: "fill" }).raw().toBuffer();
  for (let y = 0; y < height; y += 1) {
    const ty = top + y;
    if (ty < 0 || ty >= FIG_H) continue;
    for (let x = 0; x < width; x += 1) {
      const tx = left + x;
      if (tx < 0 || tx >= FIG_W) continue;
      scaled.copy(undersuitRaw, (ty * FIG_W + tx) * 4, (y * width + x) * 4, (y * width + x + 1) * 4);
    }
  }
}
const UNDERSUIT = await writeWebp("undersuit.webp", undersuitRaw, FIG_W, FIG_H, { quality: 84, alphaQuality: 100 });

// --- The plates: one atlas of their art, their micro-tiles -------------------
const MARGIN = 2;
const TILE = 9;
let tileCount = 0;
const pieces = [];
const cells = [];
for (const [index, plate] of plates.entries()) {
  let x0 = W;
  let y0 = H;
  let x1 = -1;
  let y1 = -1;
  const raw = Buffer.alloc(N * 4);
  for (let i = 0; i < N; i += 1) {
    if (owner[i] !== index) continue;
    const x = i % W;
    const y = (i / W) | 0;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    art.copy(raw, i * 4, i * 4, i * 4 + 4);
  }
  if (x1 < 0) {
    console.log(`${plate.id}: claims nothing; dropped`);
    continue;
  }
  const left = Math.max(0, Math.floor((x0 - MARGIN) * SCALE));
  const top = Math.max(0, Math.floor((y0 - MARGIN) * SCALE));
  const right = Math.min(FIG_W, Math.ceil((x1 + MARGIN + 1) * SCALE));
  const bottom = Math.min(FIG_H, Math.ceil((y1 + MARGIN + 1) * SCALE));
  const box = { left, top, width: right - left, height: bottom - top };
  const delivered = await toDelivery(raw);
  const { width: w, height: h } = box;
  const cellArt = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y += 1)
    delivered.copy(cellArt, y * w * 4, ((top + y) * FIG_W + left) * 4, ((top + y) * FIG_W + left + w) * 4);
  if (DRIVER.includes(plate.id)) for (let i = 3; i < cellArt.length; i += 4) if (cellArt[i] < 16) cellArt[i] = 0;
  const seat = {
    up: [left + w / 2, top + h],
    down: [left + w / 2, top],
    left: [left + w, top + h / 2],
    right: [left, top + h / 2],
  }[DIRS[plate.group]];
  const cols = Math.ceil(w / TILE);
  const rows = Math.ceil(h / TILE);
  const bits = new Uint8Array(Math.ceil((cols * rows) / 8));
  for (let row = 0; row < rows; row += 1)
    for (let col = 0; col < cols; col += 1) {
      let any = false;
      for (let y = row * TILE; y < Math.min(h, (row + 1) * TILE) && !any; y += 1)
        for (let x = col * TILE; x < Math.min(w, (col + 1) * TILE); x += 1)
          if (cellArt[(y * w + x) * 4 + 3] > 12) {
            any = true;
            break;
          }
      if (any) {
        const bit = row * cols + col;
        bits[bit >> 3] |= 1 << (bit & 7);
        tileCount += 1;
      }
    }
  cells.push({ w, h, art: cellArt });
  pieces.push({
    id: plate.id,
    group: plate.group,
    dir: DIRS[plate.group],
    x: left,
    y: top,
    w,
    h,
    seat: seat.map((v) => Math.round(v * 10) / 10),
    tiles: Buffer.from(bits).toString("base64"),
  });
}
// Shelf-pack the cells, tallest first.
const ATLAS_W = 1024;
const GUTTER = 2;
const order = cells.map((_, i) => i).sort((a, b) => cells[b].h - cells[a].h || a - b);
let shelfX = 0;
let shelfY = 0;
let shelfH = 0;
for (const i of order) {
  const { w, h } = cells[i];
  if (shelfX + w + GUTTER > ATLAS_W) {
    shelfX = 0;
    shelfY += shelfH + GUTTER;
    shelfH = 0;
  }
  pieces[i].ax = shelfX;
  pieces[i].ay = shelfY;
  shelfX += w + GUTTER;
  shelfH = Math.max(shelfH, h);
}
const ATLAS_H = shelfY + shelfH;
const atlasRaw = Buffer.alloc(ATLAS_W * ATLAS_H * 4);
for (const [i, { w, h, art: cellArt }] of cells.entries()) {
  const { ax, ay } = pieces[i];
  for (let y = 0; y < h; y += 1) cellArt.copy(atlasRaw, ((ay + y) * ATLAS_W + ax) * 4, y * w * 4, (y + 1) * w * 4);
}
const ATLAS = await writeWebp("plates.webp", atlasRaw, ATLAS_W, ATLAS_H, { quality: 84 });

// The driver stand-in: the belt whole, its lights separated like the live
// driver's (the loading stand-in under the canvas; worn from the first frame).
{
  const driverRaw = Buffer.alloc(FIG_W * FIG_H * 4);
  for (const piece of pieces.filter((p) => DRIVER.includes(p.id))) {
    const cell = cells[pieces.indexOf(piece)];
    for (let y = 0; y < piece.h; y += 1)
      cell.art.copy(driverRaw, ((piece.y + y) * FIG_W + piece.x) * 4, y * piece.w * 4, (y + 1) * piece.w * 4);
  }
  separateDriverPixels(driverRaw);
  await writeWebp("driver-standin.webp", driverRaw, FIG_W, FIG_H, { lossless: true });
}
const DRIVER_STANDIN = `${PUBLIC_PATH}/driver-standin.webp`;

// --- The module --------------------------------------------------------------
const point = ([x, y]) => `[${fx(x)}, ${fy(y)}]`;
const total = files.reduce((sum, file) => sum + file.bytes, 0);
const ts = `// Generated by scripts/build-teloboros-rx-suit.mjs from
// public/teloboros-saga/armor.webp and ultra-armor.webp — do not edit by hand.
// Figure coordinates are delivery pixels of the ${FIG_W} x ${FIG_H} figure (the
// owner's whole 1024 x 1536 frame).
// ${files.length} files, ${total} bytes (${files.map((file) => `${file.name} ${file.bytes}`).join(", ")}).

export const TELOBOROS_RX_SIZE = { width: ${FIG_W}, height: ${FIG_H} } as const;

/** The finished マックス (the scene's art). */
export const TELOBOROS_RX_FIGURE = "${FIGURE}?v=20261205";
/** Rexonance's bare bodysuit (the same wearer), in this frame. */
export const TELOBOROS_RX_UNDERSUIT = "${UNDERSUIT}?v=20261205";
/** The driver whole, its lights separated: worn from the first frame. */
export const TELOBOROS_RX_DRIVER_STANDIN = "${DRIVER_STANDIN}?v=20261205";
/** The chain's form after マックス, in the same frame, pixel for pixel over it. */
export const TELOBOROS_RX_FORMS = {
  ultra: "${ULTRA}",
} as const;

/** The face's lights' outline, for the final call's pixel squares. */
export const TELOBOROS_RX_FACE_GLOW: readonly (readonly [number, number])[] = [
  ${FACE_GLOW.map(point).join(", ")},
];
/** The quasar core's outline: it completes like the eyes, pixel squares
 * filling it, then scattering. */
export const TELOBOROS_RX_REACTOR_GLOW: readonly (readonly [number, number])[] = [
  ${REACTOR_GLOW.map(point).join(", ")},
];

export type TeloborosRxGroup =
  | "legs"
  | "waist"
  | "arms"
  | "chest"
  | "shoulders"
  | "tail"
  | "ribbon"
  | "bits"
  | "helm";
/** One plate of the armour: its box in the figure, its cell in the atlas,
 * the side it grows from, and its micro-tiles. */
export type TeloborosRxPiece = {
  readonly id: string;
  readonly group: TeloborosRxGroup;
  readonly dir: "up" | "down" | "left" | "right";
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly ax: number;
  readonly ay: number;
  readonly seat: readonly [number, number];
  /** Its micro-tiles that carry art (TELOBOROS_RX_TILE px squares,
   * row-major over its box, LSB-first bitmask, base64). */
  readonly tiles: string;
};
/** The nanite micro-tile, in delivery px (${tileCount} tiles in all). */
export const TELOBOROS_RX_TILE = ${TILE};
/** The plates' atlas (art only). */
export const TELOBOROS_RX_ATLAS = ${JSON.stringify({ src: `${ATLAS}?v=20261205`, width: ATLAS_W, height: ATLAS_H })} as const;
/** The plates; they tile the figure exactly. */
export const TELOBOROS_RX_PIECES: readonly TeloborosRxPiece[] = [
${pieces.map((piece) => `  ${JSON.stringify(piece)},`).join("\n")}
];

/** The driver's plates: on the body from the start, never assembled. */
export const TELOBOROS_RX_DRIVER: readonly string[] = ${JSON.stringify(DRIVER)};
/** The groups formed over the armour (the tail, the ribbons, the bits). */
export const TELOBOROS_RX_ORNAMENTS: readonly string[] = ${JSON.stringify(ORNAMENT_GROUPS)};

export const TELOBOROS_RX_MARKS = {
  core: ${point(MARKS.core)},
  visor: ${point(MARKS.visor)},
  belt: ${point(MARKS.belt)},
  soles: ${fy(figureSole)},
  joints: [${MARKS.joints.map(point).join(", ")}],
} as const;

/** Where Rexonance's undersuit stands in this frame (figure px). */
export const TELOBOROS_RX_UNDERSUIT_PLACE = ${JSON.stringify(UNDERSUIT_PLACE)} as const;

/** Every file the suit-up paints, in the order it fetches them. */
export const TELOBOROS_RX_ASSETS = [
  TELOBOROS_RX_FIGURE,
  TELOBOROS_RX_UNDERSUIT,
  TELOBOROS_RX_ATLAS.src,
  TELOBOROS_RX_DRIVER_STANDIN,
] as const;
`;
const prettier = await import("prettier");
writeFileSync(MODULE, await prettier.format(ts, { ...(await prettier.resolveConfig(MODULE)), filepath: MODULE }));
for (const file of files) console.log(`${file.name}\t${file.bytes}`);
console.log(`total ${total} bytes; ${pieces.length} plates, ${tileCount} tiles; undersuit`, UNDERSUIT_PLACE);

if (DEBUG) {
  mkdirSync(DEBUG, { recursive: true });
  const hues = pieces.map((_, k) => [(k * 97) % 255, (k * 53 + 80) % 255, (k * 151 + 40) % 255]);
  const view = Buffer.alloc(N * 3);
  for (let i = 0; i < N; i += 1) {
    const k = owner[i];
    if (k < 0) continue;
    const [r, g, b] = hues[k] ?? [255, 255, 255];
    view[i * 3] = (art[i * 4] + r) >> 1;
    view[i * 3 + 1] = (art[i * 4 + 1] + g) >> 1;
    view[i * 3 + 2] = (art[i * 4 + 2] + b) >> 1;
  }
  await sharp(view, { raw: { width: W, height: H, channels: 3 } }).resize({ height: 900 }).jpeg().toFile(join(DEBUG, "partition.jpg"));
  const reg = Buffer.alloc(FIG_W * FIG_H * 4);
  const fig = await toDelivery(art);
  for (let i = 0; i < FIG_W * FIG_H; i += 1) {
    const a = undersuitRaw[i * 4 + 3];
    reg[i * 4] = fig[i * 4] * 0.5 + undersuitRaw[i * 4] * 0.5 * (a / 255);
    reg[i * 4 + 1] = fig[i * 4 + 1] * 0.5 + undersuitRaw[i * 4 + 1] * 0.5 * (a / 255);
    reg[i * 4 + 2] = fig[i * 4 + 2] * 0.5 + undersuitRaw[i * 4 + 2] * 0.5 * (a / 255);
    reg[i * 4 + 3] = 255;
  }
  await sharp(reg, { raw: { width: FIG_W, height: FIG_H, channels: 4 } }).png().toFile(join(DEBUG, "registration.png"));
}
