import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const source = fileURLToPath(new URL("../design/teloboros-saga/", import.meta.url));
const output = fileURLToPath(new URL("../public/teloboros-saga/", import.meta.url));
await mkdir(output, { recursive: true });

// The owner supplied RGB full-length portraits on black. Only remove connected
// fields of near-black backdrop; preserve small dark details inside the armour.
//
// マックス: the ribbon's loop at the left shoulder encloses two pockets of the
// backdrop, parted by a feather's tip. Each is smaller than the minimum field,
// so the rule above would keep them as a dark detail: an opaque black patch
// inside the loop over any ground but black. They are cut by hand-placed seeds
// instead: each pocket is flooded from its seed over the same near-black and
// cleared, and its rim, the antialiased step up to the ribbon, fades by its
// brightness. The counts pin the drawing: a changed source must be looked at
// again rather than cut blind.
const BACKDROP = 19;
const RIM = 56;
const POCKETS = {
  max: {
    seeds: [
      { name: "shoulder-loop upper", at: [160, 357], cleared: 1594 },
      { name: "shoulder-loop lower", at: [200, 400], cleared: 2028 },
    ],
    softened: 594,
  },
};
async function silhouette(file, pockets) {
  const { data, info } = await sharp(file)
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
  const matte = pockets ? Buffer.from(alpha) : null;
  if (pockets) {
    const tone = (p) => Math.max(data[p * 3], data[p * 3 + 1], data[p * 3 + 2]);
    const taken = new Uint8Array(pixels);
    const field = [];
    // Grow `field` from index `head` over what is at most `limit` bright.
    const flood = (head, limit, name) => {
      for (; head < field.length; head++) {
        const p = field[head];
        const x = p % width;
        for (const q of [x > 0 ? p - 1 : -1, x + 1 < width ? p + 1 : -1, p - width, p + width]) {
          if (q < 0 || q >= pixels || taken[q]) continue;
          if (alpha[q] !== 255) throw new Error(`${name}: open to the cut-out; the drawing changed`);
          if (tone(q) > limit) continue;
          taken[q] = 1;
          field.push(q);
        }
      }
    };
    // The pockets themselves (the backdrop's black), then their common rim.
    for (const { name, at, cleared } of pockets.seeds) {
      const seed = at[1] * width + at[0];
      if (taken[seed] || alpha[seed] !== 255 || tone(seed) > BACKDROP)
        throw new Error(`${name}: the seed is not on a kept black pocket; the drawing changed`);
      const from = field.length;
      taken[seed] = 1;
      field.push(seed);
      flood(from, BACKDROP, name);
      if (field.length - from !== cleared)
        throw new Error(`${name}: ${field.length - from} px, expected ${cleared}; the drawing changed`);
    }
    const black = field.length;
    flood(0, RIM, "the pockets' rim");
    if (field.length - black !== pockets.softened)
      throw new Error(`the pockets' rim: ${field.length - black} px, expected ${pockets.softened}; the drawing changed`);
    for (const p of field)
      alpha[p] = Math.round(255 * Math.min(1, Math.max(0, (tone(p) - BACKDROP) / (RIM - BACKDROP))));
  }
  const picture = (plane) =>
    sharp(data, { raw: { width, height, channels: 3 } })
      .joinChannel(plane, { raw: { width, height, channels: 1 } })
      .png()
      .toBuffer();
  return { art: await picture(alpha), uncut: pockets ? await picture(matte) : null };
}

// The pockets change the alpha plane only. A lossy WebP's colour is coded
// with the alpha in view (the encoder tidies colour under clear pixels, and
// its choices carry over the rest of the frame), so encoding the cut art anew
// would shift colour all over the figure by a few levels. The file is
// therefore put together from two encodings: the colour chunk (VP8) of the
// art as the matte alone leaves it, bit for bit what it was, and the lossless
// alpha chunk (ALPH) of the cut art.
function chunks(webp) {
  const out = [];
  for (let at = 12; at + 8 <= webp.length; ) {
    const size = webp.readUInt32LE(at + 4);
    const end = at + 8 + size + (size & 1);
    out.push({ id: webp.toString("latin1", at, at + 4), data: webp.subarray(at, end) });
    at = end;
  }
  return out;
}
function withAlphaOf(colour, cut) {
  const alpha = chunks(cut).find((chunk) => chunk.id === "ALPH");
  const parts = chunks(colour);
  if (!alpha || parts.filter((chunk) => chunk.id === "ALPH" || chunk.id === "VP8 ").length !== 2)
    throw new Error("expected one ALPH and one VP8 chunk in each encoding");
  const body = Buffer.concat(parts.map((chunk) => (chunk.id === "ALPH" ? alpha.data : chunk.data)));
  const head = Buffer.alloc(12);
  head.write("RIFF", 0, "latin1");
  head.writeUInt32LE(body.length + 4, 4);
  head.write("WEBP", 8, "latin1");
  return Buffer.concat([head, body]);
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
  core: [192, 102],
  pixels: 11646,
  near: 6,
  dim: 0.5,
  deep: 10,
  matte: 3182,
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
  const { art, uncut } = await silhouette(source + form + "-suit.png", POCKETS[form]);
  const figure = async (size, quality) => {
    const encode = (png) => (size ? sharp(png).resize(size) : sharp(png)).webp({ quality, alphaQuality: 100 }).toBuffer();
    return uncut ? withAlphaOf(await encode(uncut), await encode(art)) : encode(art);
  };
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
await sharp(source + "max-portrait.png")
  .extract({ left: 62, top: 32, width: 990, height: 610 })
  .resize(480)
  .webp({ quality: 85 })
  .toFile(output + "menu.webp");
