#!/usr/bin/env node
// S-QUASAR SKIN, its bake script — S-Quasar's own copy (owner, 2026-12-04).
// COPIED FROM scripts/build-rexonance-skin.mjs AT COMMIT 5012090e (212 lines).
// A copy, not a share. S-Quasar's: its figure, plates and marks
// (src/lib/teloboros-rx-suit.ts), the face marked inside the one helmet plate,
// and no HUD marks (its scene has no part labels).
//
// The growth field the suit-up's liquid-metal front is compared against
// (src/lib/teloboros-suit-skin.ts), baked from the figure's own alpha and the
// suit's plates by src/lib/teloboros-suit-skin-field.ts. Reproducible:
//
//   node scripts/build-teloboros-skin.mjs [--check] [--debug=<dir>]
//
// writes public/teloboros-skin-20261204/field.png: an opaque RGB picture a
// third of the figure's size — R the field (dithered to 8 bits), G the veins,
// B the armour's mask (the body, the head, and their dilated edges).
// --check writes nothing and requires the committed picture's pixels to be
// the bake's, value for value. --debug=<dir> also writes the three channels
// side by side, enlarged.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import {
  TELOBOROS_RX_FACE_GLOW,
  TELOBOROS_RX_FIGURE,
  TELOBOROS_RX_MARKS,
  TELOBOROS_RX_PIECES,
  TELOBOROS_RX_SIZE,
  TELOBOROS_RX_TILE,
} from "../src/lib/teloboros-rx-suit.ts";
import {
  SKIN_FIELD_SIZE,
  SKIN_REGION,
  buildSkinField,
  skinRegions,
} from "../src/lib/teloboros-suit-skin-field.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
export const SKIN_FIELD_FILE = "public/teloboros-skin-20261204/field.png";

/** The bake's input from the committed figure. */
export async function skinFieldInput() {
  const { width: w, height: h } = SKIN_FIELD_SIZE;
  const alpha = await sharp(join(root, "public", TELOBOROS_RX_FIGURE.slice(1).split("?")[0]))
    .ensureAlpha()
    .resize(w, h, { fit: "fill", kernel: "linear" })
    .extractChannel(3)
    .raw()
    .toBuffer();
  const k = w / TELOBOROS_RX_SIZE.width;
  const at = ([x, y]) => [x * k, y * k];
  const { core, visor, belt, joints } = TELOBOROS_RX_MARKS;
  const region = skinRegions(TELOBOROS_RX_PIECES, TELOBOROS_RX_TILE, TELOBOROS_RX_SIZE.width, w, h);
  // The face: the helmet's cells about the eyes' outline (the visor closes
  // last, from the cheeks to the seam).
  const xs = TELOBOROS_RX_FACE_GLOW.map(([x]) => x);
  const ys = TELOBOROS_RX_FACE_GLOW.map(([, y]) => y);
  const pad = 14;
  const face = [Math.min(...xs) - pad, Math.min(...ys) - pad * 1.6, Math.max(...xs) + pad, Math.max(...ys) + pad].map((v) => v * k);
  for (let y = Math.max(0, Math.floor(face[1])); y < Math.min(h, Math.ceil(face[3])); y += 1)
    for (let x = Math.max(0, Math.floor(face[0])); x < Math.min(w, Math.ceil(face[2])); x += 1)
      if (region[y * w + x] === SKIN_REGION.head) region[y * w + x] = SKIN_REGION.face;
  return {
    w,
    h,
    alpha: new Uint8Array(alpha),
    region,
    core: at(core),
    visor: at(visor),
    // The satellites: the driver, the shoulders' discs, the knees.
    satellites: [
      [...at(belt), 0.05],
      [...at(joints[1]), 0.14],
      [...at(joints[2]), 0.14],
      [...at(joints[5]), 0.4],
      [...at(joints[6]), 0.4],
    ],
  };
}

export async function bakeSkinField() {
  return buildSkinField(await skinFieldInput());
}

export const SKIN_MARKS_FILE = "src/lib/teloboros-suit-skin-marks.ts";
/** Each plate's reach on the growth field: where the front first touches it
 * and where it has run over nearly all of it (the 4th and 96th percentile of
 * its cells' values; the helmet's on the head's field). The page's surge
 * times its scans, its swarm and its locks by these while the skin grows the
 * armour. */
export function skinMarks(bake) {
  const { w, h } = bake;
  const k = w / TELOBOROS_RX_SIZE.width;
  const tile = TELOBOROS_RX_TILE;
  const owner = new Array(w * h).fill("");
  // Front plates first: the first plate over a cell names it (skinRegions).
  for (const piece of TELOBOROS_RX_PIECES) {
    const bits = Uint8Array.from(atob(piece.tiles), (c) => c.charCodeAt(0));
    const cols = Math.ceil(piece.w / tile);
    const rows = Math.ceil(piece.h / tile);
    for (let row = 0; row < rows; row += 1)
      for (let col = 0; col < cols; col += 1) {
        const bit = row * cols + col;
        if (!(bits[bit >> 3] & (1 << (bit & 7)))) continue;
        const x0 = Math.max(0, Math.floor((piece.x + col * tile) * k));
        const y0 = Math.max(0, Math.floor((piece.y + row * tile) * k));
        const x1 = Math.min(w, Math.ceil(Math.min(piece.x + piece.w, piece.x + (col + 1) * tile) * k));
        const y1 = Math.min(h, Math.ceil(Math.min(piece.y + piece.h, piece.y + (row + 1) * tile) * k));
        for (let y = y0; y < y1; y += 1)
          for (let x = x0; x < x1; x += 1) if (!owner[y * w + x]) owner[y * w + x] = piece.id;
      }
  }
  const marks = {};
  for (const piece of TELOBOROS_RX_PIECES) {
    const head = piece.group === "helm";
    const values = [];
    for (let i = 0; i < w * h; i += 1)
      if (bake.field[i] >= 0 && owner[i] === piece.id && Boolean(bake.head[i]) === head) values.push(bake.field[i]);
    if (!values.length) throw new Error(`no cells for ${piece.id}`);
    values.sort((a, b) => a - b);
    const at = (share) => Math.round(values[Math.min(values.length - 1, Math.floor(values.length * share))] * 1000) / 1000;
    marks[piece.id] = [at(0.04), at(0.96), head ? 1 : 0];
  }
  return marks;
}
/** The marks' module, as committed. */
export function skinMarksSource(marks) {
  return `/* S-QUASAR SKIN, its marks. Generated by scripts/build-teloboros-skin.mjs
   from the baked field: do not edit (--check compares it with the bake).
   Numbers only, so the page's surge reads them without the skin's chunk. */

/** Each plate's reach on the growth field: [first touched, all but covered,
 * 1 if it is on the head's field]. */
export const TELOBOROS_SKIN_REACH: Readonly<Record<string, readonly [number, number, number]>> = {
${Object.entries(marks)
  .map(([id, [lo, hi, head]]) => `  "${id}": [${lo}, ${hi}, ${head}],`)
  .join("\n")}
};
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes("--check");
  const debug = process.argv.find((arg) => arg.startsWith("--debug="))?.slice(8);
  const bake = await bakeSkinField();
  const target = join(root, SKIN_FIELD_FILE);
  if (check) {
    const { data, info } = await sharp(readFileSync(target)).raw().toBuffer({ resolveWithObject: true });
    if (info.width !== bake.w || info.height !== bake.h || info.channels !== 3)
      throw new Error(`${SKIN_FIELD_FILE}: ${info.width}x${info.height}x${info.channels}`);
    for (let i = 0; i < data.length; i += 1)
      if (data[i] !== bake.texture[i]) throw new Error(`${SKIN_FIELD_FILE}: differs at byte ${i}`);
    console.log(`${SKIN_FIELD_FILE}: the committed picture is the bake`);
    if (readFileSync(join(root, SKIN_MARKS_FILE), "utf8") !== skinMarksSource(skinMarks(bake)))
      throw new Error(`${SKIN_MARKS_FILE}: differs from the bake's marks`);
    console.log(`${SKIN_MARKS_FILE}: the committed marks are the bake's`);
  } else {
    writeFileSync(join(root, SKIN_MARKS_FILE), skinMarksSource(skinMarks(bake)));
    mkdirSync(dirname(target), { recursive: true });
    const png = await sharp(Buffer.from(bake.texture.buffer), {
      raw: { width: bake.w, height: bake.h, channels: 3 },
    })
      .png({ compressionLevel: 9, effort: 10, palette: false })
      .toBuffer();
    writeFileSync(target, png);
    console.log(`${SKIN_FIELD_FILE}: ${bake.w}x${bake.h}, ${png.length} bytes`);
  }
  if (debug) {
    mkdirSync(debug, { recursive: true });
    const wide = Buffer.alloc(bake.w * 3 * bake.h * 3);
    for (let y = 0; y < bake.h; y += 1)
      for (let x = 0; x < bake.w; x += 1)
        for (let c = 0; c < 3; c += 1) {
          const v = bake.texture[(y * bake.w + x) * 3 + c];
          const band = c === 0 && Math.floor(v / 12) % 2 ? 0.7 : 1;
          wide.fill(Math.round(v * band), (y * bake.w * 3 + c * bake.w + x) * 3, (y * bake.w * 3 + c * bake.w + x) * 3 + 3);
        }
    await sharp(wide, { raw: { width: bake.w * 3, height: bake.h, channels: 3 } })
      .resize(bake.w * 9, bake.h * 3, { kernel: "nearest" })
      .png()
      .toFile(join(debug, "skin-field.png"));
  }
}
