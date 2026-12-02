import { fitLiquidFront, liquidFrontPath, liquidProgress } from "../../lib/rexonance-liquid-front.js";
import { createTeloborosCircuit } from "./teloboros-circuit.ts";
import { sampleTeloborosRail } from "./teloboros-rail.ts";

type Point = readonly [number, number];
type Tone = "ice" | "ruby" | "gold" | "violet";
type Sector = {
  start: number;
  duration: number;
  turn: number;
  reach: number;
  rim: readonly Point[];
  routes: readonly (readonly Point[])[];
};

export const ENTRY_ART_WIDTH = 480;
export const ENTRY_ART_HEIGHT = 720;
const WAIST: Point = [240, 295];
const CHEST: Point = [ENTRY_ART_WIDTH * 0.52, ENTRY_ART_HEIGHT * 0.27];

// 装甲と帯の縁、およびナノマシンが沿う経路。座標は480×720のマックス原画に登録。
const SECTORS: readonly Sector[] = [
  {
    start: 940, duration: 660, turn: 1, reach: 63,
    routes: [[WAIST, [219, 293], [174, 295]], [WAIST, [264, 293], [306, 295]]],
    rim: [[162, 276], [215, 273], [234, 278], [257, 275], [305, 276], [318, 310], [276, 317], [253, 323], [220, 327], [202, 315], [162, 316]],
  },
  {
    start: 1360, duration: 1050, turn: -1, reach: 111,
    routes: [[WAIST, [237, 251], CHEST, [206, 167], [173, 157]],
      [WAIST, [257, 247], CHEST, [288, 182], [311, 155]]],
    rim: [[182, 124], [200, 122], [216, 135], [240, 142], [262, 134], [279, 120], [306, 125], [327, 160], [315, 183], [304, 228], [287, 261], [276, 278], [250, 282], [224, 281], [196, 277], [178, 239], [167, 198], [156, 161]],
  },
  {
    start: 1710, duration: 1210, turn: -1, reach: 104,
    routes: [[CHEST, [181, 160], [145, 159], [129, 204], [126, 251], [117, 289], [122, 335], [129, 392]]],
    rim: [[94, 85], [158, 93], [191, 123], [186, 146], [183, 174], [164, 197], [155, 226], [145, 255], [158, 279], [146, 323], [144, 347], [153, 373], [147, 391], [127, 408], [107, 398], [98, 379], [99, 348], [99, 323], [89, 298], [90, 266], [100, 237], [111, 209], [119, 181], [95, 190], [61, 211], [53, 185], [68, 161], [91, 146], [110, 133]],
  },
  {
    start: 1810, duration: 1210, turn: 1, reach: 104,
    routes: [[CHEST, [304, 153], [340, 155], [347, 205], [353, 248], [362, 283], [355, 334], [351, 388]]],
    rim: [[375, 87], [361, 130], [389, 148], [407, 175], [408, 197], [385, 193], [365, 181], [369, 218], [379, 247], [388, 273], [386, 306], [376, 335], [375, 355], [383, 369], [379, 390], [354, 405], [336, 399], [327, 383], [329, 357], [335, 333], [322, 298], [323, 271], [331, 248], [321, 227], [315, 204], [302, 183], [291, 155], [294, 125], [327, 99]],
  },
  {
    start: 2010, duration: 1200, turn: -1, reach: 111,
    routes: [[WAIST, [208, 344], [202, 395], [181, 475], [173, 532], [165, 601], [155, 650], [146, 704]]],
    rim: [[220, 306], [242, 316], [242, 458], [218, 434], [213, 478], [215, 516], [205, 559], [201, 603], [186, 644], [196, 694], [171, 719], [105, 719], [107, 678], [130, 632], [137, 592], [135, 557], [134, 518], [140, 477], [143, 438], [148, 391], [154, 352], [169, 316], [204, 309]],
  },
  {
    start: 2120, duration: 1200, turn: 1, reach: 111,
    routes: [[WAIST, [274, 344], [281, 394], [300, 474], [312, 536], [313, 598], [324, 650], [338, 703]]],
    rim: [[240, 316], [266, 305], [298, 312], [316, 329], [330, 375], [338, 422], [337, 457], [342, 497], [336, 542], [342, 586], [346, 633], [365, 683], [374, 713], [371, 719], [293, 719], [281, 694], [289, 647], [279, 609], [273, 565], [267, 518], [263, 484], [259, 435], [239, 463]],
  },
  {
    start: 2710, duration: 1060, turn: -1, reach: 92,
    routes: [[CHEST, [236, 139], [234, 98], [216, 57], [191, 8]],
      [CHEST, [246, 138], [249, 95], [267, 57], [288, 7]]],
    rim: [[182, 0], [295, 0], [298, 91], [284, 115], [275, 128], [259, 139], [240, 146], [218, 139], [197, 128], [189, 104], [179, 64]],
  },
  {
    start: 3020, duration: 1030, turn: -1, reach: 98,
    routes: [[CHEST, [147, 122], [87, 129], [53, 166], [47, 190], [88, 206], [53, 260],
      [51, 301], [82, 338], [44, 388], [43, 431], [79, 464], [75, 528], [101, 589]]],
    rim: [[111, 96], [128, 130], [95, 145], [69, 166], [64, 189], [97, 192], [112, 201], [99, 230], [87, 267], [87, 302], [98, 329], [96, 368], [100, 400], [152, 401], [130, 474], [127, 609], [47, 621], [13, 497], [13, 242], [27, 123]],
  },
  {
    start: 3120, duration: 1070, turn: 1, reach: 98,
    routes: [[CHEST, [311, 144], [309, 94], [325, 44], [360, 25], [399, 36], [421, 74], [407, 114], [401, 159]],
      [CHEST, [335, 160], [392, 205], [434, 259], [434, 300], [397, 342], [434, 382],
      [438, 436], [399, 471], [409, 521], [382, 586]]],
    rim: [[298, 10], [431, 0], [464, 77], [453, 167], [411, 190], [396, 167], [365, 131], [381, 87], [329, 88], [299, 120], [286, 100], [296, 60], [309, 39], [298, 10], [450, 189], [470, 324], [462, 453], [435, 573], [374, 621], [349, 570], [350, 464], [335, 408], [376, 401], [385, 361], [379, 338], [391, 305], [391, 274], [380, 233], [365, 203], [369, 186], [397, 198]],
  },
];

const ART_SEATED_MS = 4310;
const AIRBORNE_BITS = [
  { seat: [97, 56], size: 102, start: 1060, turn: 0 },
  { seat: [155, 70], size: 50, start: 1180, turn: Math.PI },
] as const;
const GUIDE_STEPS = 36;
// Liquid formation (owner, 2026-12-02: 「ナノマシン装着はレクソナンスの様な液体
// 型」): each sector's clasps are taken in lengths along their strand, and
// each length sets under one Rexonance liquid front fitted to its clasps'
// lock times. A deep-blue metal sheet runs ahead of the art with a gold lip.
const LENGTHS = 4;
const BLOB = 14;
const METAL_LEAD_MS = 230;
// The lip and wet band: at most these, and a share of the length's own run.
const LIP_MS = 26;
const WET_MS = 95;
const LIP_SHARE = 0.07;
const WET_SHARE = 0.26;

const range = (start: number, end: number, time: number) =>
  Math.max(0, Math.min(1, (time - start) / (end - start)));
const mix = (a: number, b: number, time: number) => a + (b - a) * time;
const ease = (p: number) => p * p * (3 - 2 * p);

type Cell = {
  x: number;
  y: number;
  route: readonly Point[];
  lane: number;
  station: number;
  locksAt: number;
  tone: Tone;
};
type Length = {
  front: Float32Array;
  /** The length's own clasps as round blobs, and with those before it. */
  blobs: Path2D;
  upTo: Path2D;
};
type Bank = {
  rim: Path2D;
  lengths: readonly Length[];
  start: number;
  end: number;
  x: number;
  y: number;
  w: number;
  h: number;
};

function createSheet(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Entry formation canvas unavailable");
  return { canvas, context };
}

function perimeter(rim: readonly Point[]) {
  const path = new Path2D();
  path.moveTo(...rim[0]);
  for (let index = 1; index < rim.length; index += 1) path.lineTo(...rim[index]);
  path.closePath();
  return path;
}

function toneAt(data: Uint8ClampedArray, index: number): Tone {
  const red = data[index];
  const green = data[index + 1];
  const blue = data[index + 2];
  if (red > green * 1.32 && red > blue * 1.13) return "ruby";
  if (red > 110 && red > blue * 1.35 && green > blue * 1.22) return "gold";
  if (blue > green * 1.24 && red > green * 1.05) return "violet";
  return "ice";
}

function draftCells(
  ctx: CanvasRenderingContext2D,
  art: Uint8ClampedArray,
  path: Path2D,
  routes: readonly (readonly Point[])[],
  x: number,
  y: number,
  w: number,
  h: number,
): Cell[] {
  const cells: Cell[] = [];
  for (let row = 0; row * 13 < h; row += 1) {
    const cy = y + 4 + row * 13;
    if (cy >= y + h) break;
    for (let cx = x + 4 + (row % 2) * 8; cx < x + w; cx += 16) {
      const color = (cy * ENTRY_ART_WIDTH + cx) * 4;
      if (art[color + 3] < 145 || !ctx.isPointInPath(path, cx, cy, "evenodd")) continue;
      let route = routes[0];
      let lane = 0;
      let station = 0;
      let nearest = Infinity;
      for (const [index, candidate] of routes.entries()) {
        for (let step = 0; step <= GUIDE_STEPS; step += 1) {
          const dx = cx - candidate[step][0];
          const dy = cy - candidate[step][1];
          const distance = dx * dx + dy * dy;
          if (distance >= nearest) continue;
          nearest = distance;
          route = candidate;
          lane = index;
          station = step;
        }
      }
      // Adjacent rows clasp in alternating bands. Each bank is front-lit once
      // as its own units arrive, with later passes toward the tips.
      const stagger = (cx % 3 - 1) * 0.025;
      const locksAt = 0.28 + (station / GUIDE_STEPS) * 0.59 + stagger;
      cells.push({ x: cx, y: cy, route, lane, station, locksAt, tone: toneAt(art, color) });
    }
  }
  return cells.sort((a, b) => a.locksAt - b.locksAt);
}

function blob(path: Path2D, x: number, y: number) {
  for (let k = 0; k <= 8; k += 1) {
    const angle = (k / 8) * Math.PI * 2 + Math.PI / 8;
    const px = x + Math.cos(angle) * BLOB;
    const py = y + Math.sin(angle) * BLOB;
    if (k) path.lineTo(px, py);
    else path.moveTo(px, py);
  }
  path.closePath();
}

function prepareBank(
  sector: Sector,
  source: Uint8ClampedArray,
  measuring: CanvasRenderingContext2D,
): Bank {
  const x = Math.min(...sector.rim.map(([x]) => x));
  const y = Math.min(...sector.rim.map(([, y]) => y));
  const w = Math.max(...sector.rim.map(([x]) => x)) - x + 1;
  const h = Math.max(...sector.rim.map(([, y]) => y)) - y + 1;
  const rim = perimeter(sector.rim);
  const routes = sector.routes.map((points) => sampleTeloborosRail(points, GUIDE_STEPS));
  const cells = draftCells(measuring, source, rim, routes, x, y, w, h);
  const at = (cell: Cell) => sector.start + cell.locksAt * sector.duration;
  // Lengths along each strand: a straight front fits a short length of limb.
  const groups: Cell[][] = [];
  for (let lane = 0; lane < routes.length; lane += 1) {
    for (let piece = 0; piece < LENGTHS; piece += 1) {
      const group = cells.filter((cell) => cell.lane === lane &&
        Math.min(LENGTHS - 1, Math.floor((cell.station / (GUIDE_STEPS + 1)) * LENGTHS)) === piece);
      if (group.length) groups.push(group);
    }
  }
  groups.sort((a, b) => Math.max(...a.map(at)) - Math.max(...b.map(at)));
  const lengths = groups.map((group, index) => {
    const blobs = new Path2D();
    for (const cell of group) blob(blobs, cell.x, cell.y);
    const cumulative = new Path2D();
    for (const earlier of groups.slice(0, index + 1)) for (const cell of earlier) blob(cumulative, cell.x, cell.y);
    const front = fitLiquidFront(group.length, (k: number, out: Float64Array) => {
      out[0] = group[k].x;
      out[1] = group[k].y;
      out[2] = 8;
      out[3] = at(group[k]);
    }, sector.start + index)!;
    return { front, blobs, upTo: cumulative };
  });
  const end = lengths.length ? Math.max(...lengths.map((length) => length.front[5])) : sector.start;
  return { rim, lengths, start: sector.start, end, x, y, w, h };
}

/** The region set at `outer` and not yet at `inner`, as the current path. */
function ring(context: CanvasRenderingContext2D, front: Float32Array, outer: number, inner: number, bank: Bank) {
  const a = liquidProgress(front, outer);
  const b = liquidProgress(front, inner);
  if (a <= 0 || b >= 1) return false;
  context.beginPath();
  if (a >= 1) {
    context.moveTo(bank.x - 1, bank.y - 1);
    context.lineTo(bank.x + bank.w + 1, bank.y - 1);
    context.lineTo(bank.x + bank.w + 1, bank.y + bank.h + 1);
    context.lineTo(bank.x - 1, bank.y + bank.h + 1);
    context.closePath();
  } else liquidFrontPath(context, front, outer, true);
  if (b > 0) liquidFrontPath(context, front, inner, true);
  return true;
}

function paintLiquid(
  context: CanvasRenderingContext2D,
  banks: readonly Bank[],
  armor: CanvasImageSource,
  metal: CanvasImageSource,
  lip: CanvasImageSource,
  elapsed: number,
) {
  for (const bank of banks) {
    if (elapsed + METAL_LEAD_MS < bank.start || !bank.lengths.length) continue;
    const { x, y, w, h } = bank;
    context.save();
    context.clip(bank.rim, "evenodd");
    if (elapsed >= bank.end) {
      // Whole: the sector's art within its rim, as the last atlas tile was.
      context.drawImage(armor, x, y, w, h, x, y, w, h);
      context.restore();
      continue;
    }
    // The lengths already set, under one clip.
    let set = -1;
    while (set + 1 < bank.lengths.length && liquidProgress(bank.lengths[set + 1].front, elapsed) >= 1) set += 1;
    if (set >= 0) {
      context.save();
      context.clip(bank.lengths[set].upTo);
      context.drawImage(armor, x, y, w, h, x, y, w, h);
      context.restore();
    }
    const metalAt = elapsed + METAL_LEAD_MS;
    for (let index = set + 1; index < bank.lengths.length; index += 1) {
      const { front, blobs } = bank.lengths[index];
      if (metalAt <= front[4]) continue;
      context.save();
      context.clip(blobs);
      if (liquidProgress(front, elapsed) > 0) {
        context.save();
        context.beginPath();
        liquidFrontPath(context, front, elapsed, true);
        context.clip();
        context.drawImage(armor, x, y, w, h, x, y, w, h);
        context.restore();
      }
      context.save();
      if (ring(context, front, metalAt, elapsed, bank)) {
        context.clip("evenodd");
        context.drawImage(metal, x, y, w, h, x, y, w, h);
      }
      context.restore();
      const run = front[5] - front[4];
      const edge = Math.min(LIP_MS, LIP_SHARE * run);
      const wet = Math.min(WET_MS, WET_SHARE * run);
      context.save();
      if (ring(context, front, metalAt - edge, metalAt - wet, bank)) {
        context.clip("evenodd");
        context.globalCompositeOperation = "lighter";
        context.globalAlpha *= 0.45;
        context.drawImage(metal, x, y, w, h, x, y, w, h);
      }
      context.restore();
      context.save();
      if (ring(context, front, metalAt, metalAt - edge, bank)) {
        context.clip("evenodd");
        context.globalAlpha *= 0.92;
        context.drawImage(lip, x, y, w, h, x, y, w, h);
      }
      context.restore();
      context.restore();
    }
    context.restore();
  }
}

/** The liquid metal and its gold lip, baked once from the art with blend modes. */
function prepareSheets(armor: CanvasImageSource) {
  const bake = (steps: readonly (readonly [GlobalCompositeOperation, string, number])[]) => {
    const { canvas, context } = createSheet(ENTRY_ART_WIDTH, ENTRY_ART_HEIGHT);
    context.drawImage(armor, 0, 0, ENTRY_ART_WIDTH, ENTRY_ART_HEIGHT);
    for (const [mode, color, alpha] of steps) {
      context.globalCompositeOperation = mode;
      context.globalAlpha = alpha;
      if (color === "art") context.drawImage(armor, 0, 0, ENTRY_ART_WIDTH, ENTRY_ART_HEIGHT);
      else {
        context.fillStyle = color;
        context.fillRect(0, 0, ENTRY_ART_WIDTH, ENTRY_ART_HEIGHT);
      }
    }
    context.globalAlpha = 1;
    context.globalCompositeOperation = "destination-in";
    context.drawImage(armor, 0, 0, ENTRY_ART_WIDTH, ENTRY_ART_HEIGHT);
    context.globalCompositeOperation = "source-over";
    return { canvas, context };
  };
  const metal = bake([
    ["multiply", "art", 1],
    ["multiply", "art", 1],
    ["multiply", "art", 1],
    ["color", "#2a78e6", 0.62],
    ["screen", "#0a1f4a", 1],
    ["soft-light", "#bfeaff", 0.5],
  ]);
  // Fine star glints, fixed in the sheet.
  const star = metal.context.createRadialGradient(0, 0, 0, 0, 0, 1);
  star.addColorStop(0, "rgba(255,255,255,1)");
  star.addColorStop(0.15, "rgba(214,246,255,0.85)");
  star.addColorStop(1, "rgba(90,170,255,0)");
  metal.context.globalCompositeOperation = "lighter";
  for (let index = 0; index < 150; index += 1) {
    const u = Math.sin(index * 12.9898) * 43758.5453;
    const v = Math.sin(index * 78.233 + 1.7) * 24634.6345;
    const px = 40 + (u - Math.floor(u)) * (ENTRY_ART_WIDTH - 80);
    const py = 10 + (v - Math.floor(v)) * (ENTRY_ART_HEIGHT - 20);
    const size = 1.6 + 3.4 * ((index * 0.618) % 1) ** 3;
    metal.context.setTransform(size, 0, 0, size, px, py);
    metal.context.fillStyle = star;
    metal.context.fillRect(-1, -1, 2, 2);
    metal.context.setTransform(size * 4, 0, 0, size * 0.22, px, py);
    metal.context.fillRect(-1, -1, 2, 2);
    metal.context.setTransform(size * 0.22, 0, 0, size * 4, px, py);
    metal.context.fillRect(-1, -1, 2, 2);
  }
  metal.context.setTransform(1, 0, 0, 1, 0, 0);
  metal.context.globalCompositeOperation = "destination-in";
  metal.context.drawImage(armor, 0, 0, ENTRY_ART_WIDTH, ENTRY_ART_HEIGHT);
  metal.context.globalCompositeOperation = "source-over";
  const lip = bake([
    ["color", "#ffc65a", 1],
    ["screen", "#fff2cf", 0.42],
  ]);
  return { metal: metal.canvas, lip: lip.canvas };
}

function prepareCoreLight() {
  const { canvas, context } = createSheet(96, 96);
  const light = context.createRadialGradient(48, 48, 0, 48, 48, 48);
  light.addColorStop(0, "#f0faff");
  light.addColorStop(0.23, "#a4ebff");
  light.addColorStop(0.58, "#297be978");
  light.addColorStop(1, "#155bca00");
  context.fillStyle = light;
  context.fillRect(0, 0, 96, 96);
  return canvas;
}

function tintUndersuit(ink: CanvasRenderingContext2D, image: ImageData) {
  const pixels = image.data;
  for (let y = 0; y < ENTRY_ART_HEIGHT; y += 1) {
    const lower = range(270, ENTRY_ART_HEIGHT, y) * 0.18;
    for (let x = 0; x < ENTRY_ART_WIDTH; x += 1) {
      const index = (y * ENTRY_ART_WIDTH + x) * 4;
      if (!pixels[index + 3]) continue;
      // Both flying bits are their own layers during the formation.
      if ((y < 87 && x < 182) || (y < 107 && x < 95)) {
        pixels[index + 3] = 0;
        continue;
      }
      const luma = (pixels[index] * 0.22 + pixels[index + 1] * 0.64 +
        pixels[index + 2] * 0.14) / 255;
      const facing = luma * (0.45 + 0.55 * luma);
      pixels[index] = 9 + 31 * facing;
      pixels[index + 1] = 17 + 39 * facing;
      pixels[index + 2] = 30 + 56 * facing;
      pixels[index + 3] *= 1 - lower - Math.min(1, Math.abs(x - 240) / 205) * 0.23;
    }
  }
  ink.putImageData(image, 0, 0);
}

function paintBits(
  context: CanvasRenderingContext2D, bit: CanvasImageSource, elapsed: number, visibility: number,
) {
  for (const item of AIRBORNE_BITS) {
    const flight = range(item.start, item.start + 1760, elapsed);
    if (flight <= 0) continue;
    const rise = flight * 0.95;
    const angle = flight * 13.2 + item.turn - rise * 8.7;
    const radius = (94 + 117 * Math.sin(rise * Math.PI)) * Math.sin(flight * Math.PI * 0.55);
    const depth = Math.sin(angle);
    const orbitX = WAIST[0] + Math.cos(angle) * radius;
    const orbitY = WAIST[1] + 20 - rise * 255 + depth * radius * 0.22;
    const dock = ease(range(0.67, 1, flight));
    const size = item.size * mix(0.18, 1, ease(flight)) * (1 + depth * (1 - dock) * 0.25);
    context.save();
    context.globalAlpha = visibility * ease(range(0, 0.18, flight)) * mix(0.75, 1, dock);
    context.translate(mix(orbitX, item.seat[0], dock), mix(orbitY, item.seat[1], dock));
    context.rotate((flight * 4.2 + item.turn) * (1 - dock));
    context.drawImage(bit, -size / 2, -size / 2, size, size);
    context.restore();
  }
}

export function createTeloborosEntryPainter(
  context: CanvasRenderingContext2D,
  armor: CanvasImageSource,
  bit: CanvasImageSource,
) {
  const { canvas: silhouette, context: ink } = createSheet(ENTRY_ART_WIDTH, ENTRY_ART_HEIGHT);
  ink.drawImage(armor, 0, 0, ENTRY_ART_WIDTH, ENTRY_ART_HEIGHT);
  const foundation = ink.getImageData(0, 0, ENTRY_ART_WIDTH, ENTRY_ART_HEIGHT);
  const banks = SECTORS.map((sector) => prepareBank(sector, foundation.data, ink));
  tintUndersuit(ink, foundation);
  const light = prepareCoreLight();
  const { metal, lip } = prepareSheets(armor);
  const drawCircuit = createTeloborosCircuit("max");

  return (elapsed: number) => {
    // The fully seated hold uses the original alpha and colors.
    if (elapsed >= ART_SEATED_MS) {
      context.drawImage(armor, 0, 0, ENTRY_ART_WIDTH, ENTRY_ART_HEIGHT);
      return;
    }

    const joined = ease(range(4050, ART_SEATED_MS, elapsed));
    const visibility = 1 - joined;
    context.globalAlpha = ease(range(1040, 1740, elapsed)) * visibility * 0.62;
    context.drawImage(silhouette, 0, 0);
    context.globalAlpha = 1;
    paintLiquid(context, banks, armor, metal, lip, elapsed);

    // The bridge has already approved at this point. Only the downstream
    // power circuit is drawn over the chest, bands, tail and bits.
    const charge = ease(range(2260, 2850, elapsed)) * (1 - ease(range(3990, 4290, elapsed)));
    if (charge > 0) {
      drawCircuit(context, ENTRY_ART_WIDTH, ENTRY_ART_HEIGHT, range(2260, 4290, elapsed), charge);
    }
    paintBits(context, bit, elapsed, visibility);

    const driver = ease(range(750, 1010, elapsed)) * (1 - range(1410, 2200, elapsed));
    if (driver > 0) {
      context.globalAlpha = driver * 0.87;
      context.drawImage(light, WAIST[0] - 29, WAIST[1] - 29, 58, 58);
    }
    const reactor = ease(range(2260, 2620, elapsed)) *
      (1 - ease(range(3150, ART_SEATED_MS, elapsed)));
    if (reactor > 0) {
      context.globalAlpha = reactor * 0.70;
      context.drawImage(light, CHEST[0] - 36, CHEST[1] - 36, 72, 72);
    }
    if (joined > 0) {
      context.globalAlpha = joined;
      context.drawImage(armor, 0, 0, ENTRY_ART_WIDTH, ENTRY_ART_HEIGHT);
    }
    context.globalAlpha = 1;
  };
}
