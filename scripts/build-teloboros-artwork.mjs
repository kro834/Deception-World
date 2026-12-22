import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const source = fileURLToPath(new URL("../design/teloboros-saga/", import.meta.url));
const output = fileURLToPath(new URL("../public/teloboros-saga/", import.meta.url));
await mkdir(output, { recursive: true });

// The supplied full-length portraits are RGB on black. Large connected
// backdrop fields are cleared automatically. The Max plate's smaller enclosed
// gaps are marked explicitly to preserve dark paint inside the armor.
const BACKDROP = 19;
const RIM = 56;
const POCKETS = {
  max: {
    seeds: [
      { at: [811, 252], cleared: 309 },
      { at: [837, 315], cleared: 319 },
      { at: [765, 393], cleared: 147 },
      { at: [752, 435], cleared: 990 },
      { at: [270, 436], cleared: 1023 },
      { at: [158, 552], cleared: 2202 },
      { at: [866, 553], cleared: 2297 },
      { at: [89, 618], cleared: 622 },
      { at: [934, 623], cleared: 590 },
      { at: [812, 605], cleared: 372 },
      { at: [217, 610], cleared: 336 },
      { at: [214, 957], cleared: 191 },
    ],
  },
};
async function silhouette(file, pockets) {
  const { data, info } = await sharp(file)
    .resize(1024, 1536, { kernel: "lanczos3" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const pixels = width * height;
  const state = new Uint8Array(pixels);
  const queue = new Int32Array(pixels);
  for (let i = 0; i < pixels; i++) {
    const at = i * 3;
    if (Math.max(data[at], data[at + 1], data[at + 2]) <= BACKDROP) state[i] = 1;
  }
  const alpha = Buffer.alloc(pixels, 255);
  const minimum = Math.round(pixels * 0.0015);
  for (let i = 0; i < pixels; i++) {
    if (state[i] !== 1) continue;
    let end = 1;
    queue[0] = i;
    state[i] = 2;
    for (let head = 0; head < end; head++) {
      const p = queue[head];
      const x = p % width;
      visit(x > 0 ? p - 1 : -1);
      visit(x + 1 < width ? p + 1 : -1);
      visit(p - width);
      visit(p + width);
    }
    if (end >= minimum) {
      for (let j = 0; j < end; j++) alpha[queue[j]] = 0;
    }
    function visit(p) {
      if (p < 0 || p >= pixels || state[p] !== 1) return;
      state[p] = 2;
      queue[end++] = p;
    }
  }
  if (pockets) {
    const tone = (p) => Math.max(data[p * 3], data[p * 3 + 1], data[p * 3 + 2]);
    const taken = new Uint8Array(pixels);
    const field = [];
    // Grow `field` from index `head` over what is at most `limit` bright.
    const flood = (head, limit) => {
      for (; head < field.length; head++) {
        const p = field[head];
        const x = p % width;
        for (const q of [x > 0 ? p - 1 : -1, x + 1 < width ? p + 1 : -1, p - width, p + width]) {
          if (q < 0 || q >= pixels || taken[q] || alpha[q] !== 255) continue;
          if (tone(q) > limit) continue;
          taken[q] = 1;
          field.push(q);
        }
      }
    };
    // The pockets themselves (the backdrop's black), then their common rim.
    for (const { at, cleared } of pockets.seeds) {
      const name = `backdrop pocket at ${at.join(",")}`;
      const seed = at[1] * width + at[0];
      if (taken[seed] || alpha[seed] !== 255 || tone(seed) > BACKDROP)
        throw new Error(`${name}: the seed is not on a kept black pocket; the drawing changed`);
      const from = field.length;
      taken[seed] = 1;
      field.push(seed);
      flood(from, BACKDROP);
      if (field.length - from !== cleared)
        throw new Error(`${name}: ${field.length - from} px, expected ${cleared}; the drawing changed`);
    }
    flood(0, RIM);
    for (const p of field)
      alpha[p] = Math.round(255 * Math.min(1, Math.max(0, (tone(p) - BACKDROP) / (RIM - BACKDROP))));
  }
  return sharp(data, { raw: { width, height, channels: 3 } })
    .joinChannel(alpha, { raw: { width, height, channels: 1 } })
    .png()
    .toBuffer();
}

// テロボロスビット: the large detached bit at the top-left of マックス's full
// figure, alone. A box around it would take in shards of its neighbours (the
// small bit to its right, the ribbon below) and clip its right blade, so the
// bit is the 8-connected piece of the cut art that holds its core, and every
// other piece is dropped.
//
// The cut keeps the glow of the black backdrop round every blade, up to ten
// px of dark blended paint, opaque: a dark rim over any ground but black. Each
// pixel's share is its tone over the brightest paint within six px of it. The
// matte is what is reached from outside the cut, at most ten steps in, over
// pixels at most half as bright as the paint near them, and then the one
// antialiased step up to the paint. Each of its pixels is taken back off the
// black: its colour is divided by its share and its share is its coverage,
// fading faster below 0.35, so it is never brighter over black than drawn and
// the faintest glow clears. Paint inside the matte is left as drawn. The
// counts pin the drawing, as the pockets' do.
//
// The square has a little clear room round the bit and is sized for the call
// card's 112 CSS px at 3x.
const BIT = {
  core: [186, 98],
  pixels: 11185,
  near: 6,
  dim: 0.5,
  deep: 10,
  matte: 3032,
  faint: 0.35,
  room: 6,
  size: 336,
};
async function bitOf(art) {
  const { data, info } = await sharp(art).raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const pixels = width * height;
  const tone = (p) => Math.max(data[p * 4], data[p * 4 + 1], data[p * 4 + 2]);
  const sides = (p) => {
    const x = p % width;
    return [x > 0 ? p - 1 : -1, x + 1 < width ? p + 1 : -1, p - width, p + width];
  };
  const mine = new Uint8Array(pixels);
  const piece = [BIT.core[1] * width + BIT.core[0]];
  if (data[piece[0] * 4 + 3] !== 255) throw new Error("bit: the core is not kept; the drawing changed");
  mine[piece[0]] = 1;
  let left = width, top = height, right = 0, bottom = 0;
  for (let head = 0; head < piece.length; head++) {
    const p = piece[head];
    const x = p % width;
    const y = (p - x) / width;
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (x + dx < 0 || x + dx >= width || y + dy < 0 || y + dy >= height) continue;
        const q = p + dy * width + dx;
        if (mine[q] || data[q * 4 + 3] === 0) continue;
        mine[q] = 1;
        piece.push(q);
      }
  }
  if (piece.length !== BIT.pixels)
    throw new Error(`bit: ${piece.length} px, expected ${BIT.pixels}; the drawing changed`);
  const inside = (q) => q >= 0 && q < pixels && mine[q] === 1;
  const shareOf = (p) => {
    const x = p % width;
    const y = (p - x) / width;
    let paint = 0;
    for (let ny = Math.max(0, y - BIT.near); ny <= Math.min(height - 1, y + BIT.near); ny++)
      for (let nx = Math.max(0, x - BIT.near); nx <= Math.min(width - 1, x + BIT.near); nx++)
        if (mine[ny * width + nx]) paint = Math.max(paint, tone(ny * width + nx));
    return tone(p) / paint;
  };
  const steps = new Uint8Array(pixels);
  const field = piece.filter((p) => sides(p).some((q) => !inside(q)));
  for (const p of field) steps[p] = 1;
  for (let head = 0; head < field.length; head++) {
    const p = field[head];
    if (steps[p] >= BIT.deep || shareOf(p) > BIT.dim) continue;
    for (const q of sides(p))
      if (inside(q) && !steps[q] && shareOf(q) <= BIT.dim) {
        steps[q] = steps[p] + 1;
        field.push(q);
      }
  }
  for (let head = 0, end = field.length; head < end; head++)
    for (const q of sides(field[head]))
      if (inside(q) && !steps[q]) {
        steps[q] = 1;
        field.push(q);
      }
  if (field.length !== BIT.matte)
    throw new Error(`bit: a matte of ${field.length} px, expected ${BIT.matte}; the drawing changed`);
  const out = Buffer.alloc(pixels * 4);
  for (const p of piece) data.copy(out, p * 4, p * 4, p * 4 + 4);
  for (const p of field) {
    const share = shareOf(p);
    for (let c = 0; c < 3; c++) out[p * 4 + c] = Math.min(255, Math.round(data[p * 4 + c] / share));
    out[p * 4 + 3] = Math.round(255 * share * Math.min(1, share / BIT.faint));
  }
  const side = Math.max(right - left, bottom - top) + 1 + 2 * BIT.room;
  const box = {
    left: Math.round((left + right + 1 - side) / 2),
    top: Math.round((top + bottom + 1 - side) / 2),
    width: side,
    height: side,
  };
  return sharp(out, { raw: { width, height, channels: 4 } })
    .extract(box)
    .resize(BIT.size, BIT.size, { kernel: "lanczos3" })
    .webp({ quality: 90, alphaQuality: 100, smartSubsample: true })
    .toBuffer();
}

for (const form of ["max", "ultra"]) {
  const portrait = source + form + "-portrait.png";
  const art = await silhouette(source + form + "-suit.png", POCKETS[form]);
  const figure = (size, quality) =>
    (size ? sharp(art).resize(size) : sharp(art)).webp({ quality, alphaQuality: 100 }).toBuffer();
  if (form === "max") await writeFile(output + "bit.webp", await bitOf(art));
  const armor = form === "max" ? "armor" : "ultra-armor";
  await Promise.all([
    sharp(portrait)
      .webp({ quality: 91 })
      .toFile(output + form + "-portrait.webp"),
    sharp(portrait)
      .resize(640)
      .webp({ quality: 87 })
      .toFile(output + form + "-portrait-640.webp"),
    figure(null, 92).then((webp) => writeFile(output + armor + ".webp", webp)),
    figure(480, 87).then((webp) => writeFile(output + armor + "-small.webp", webp)),
  ]);
}
// The side menu's crop: 480 for its tile; 720 because the menu's phone
// cover draws it up to about 620 device pixels wide (2026-12-17).
for (const [width, name] of [
  [480, "menu.webp"],
  [720, "menu-720.webp"],
])
  await sharp(source + "max-portrait.png")
    .extract({ left: 62, top: 32, width: 990, height: 610 })
    .resize(width)
    .webp({ quality: 85 })
    .toFile(output + name);
