#!/usr/bin/env node
/** Register the owner's transparent cosmic undersuit beneath the Rexonance plates. */
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import sharp from "sharp";

export const UNDERSUIT_FILE = "undersuit-cosmic-20261205.webp";
const source = new URL("../design/rexonance-suit/owner-undersuit-cosmic.png", import.meta.url);
const directory = new URL("../public/rexonance-suit-20261023/", import.meta.url);
const width = 571;
const height = 1040;

// Source row, fitted row, and horizontal scale for that anatomical landmark.
// The high helm, shoulder crowns and long boot tips belong to the armour.
const landmarks = [
  [0, 85, 0.56], [169, 182, 0.57], [235, 214, 0.58],
  [369, 274, 0.59], [506, 365, 0.59], [640, 449, 0.60],
  [726, 524, 0.65], [811, 585, 0.65], [960, 682, 0.68],
  [1100, 776, 0.67], [1300, 905, 0.72], [1494, 1028, 0.72],
];

export async function renderUndersuit() {
  const { data, info } = await sharp(await readFile(source)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.equal(info.width, 628);
  assert.equal(info.height, 1494);
  // Only partially transparent edge pixels carry the cutout's white matte.
  // Remove its low-coverage rim and unmix white from the transition.
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3] / 255;
    if (a === 1) continue;
    const coverage = Math.min(1, Math.max(0, (a - 0.56) / 0.44));
    for (let c = 0; c < 3; c++)
      data[i + c] = Math.max(0, (data[i + c] - 255 * (1 - a)) / (a || 1));
    data[i + 3] = Math.round(255 * coverage);
  }
  // Sample twice the delivered density and downsample in premultiplied space.
  const density = 2;
  const highWidth = width * density;
  const highHeight = height * density;
  const fitted = Buffer.alloc(highWidth * highHeight * 4);
  for (let row = 1; row < landmarks.length; row++) {
    const [s0, y0, scale0] = landmarks[row - 1];
    const [s1, y1, scale1] = landmarks[row];
    for (let y = y0 * density; y < y1 * density; y++) {
      const t = ((y + 0.5) / density - y0) / (y1 - y0);
      const sy = Math.floor(s0 + (s1 - s0) * t);
      const scale = scale0 + (scale1 - scale0) * t;
      // Seat the asymmetric gauntlets and left boot over their underlying limbs.
      // Each smooth correction ends within the transparent gap to the torso.
      const rowY = (y + 0.5) / density;
      const bump = (centre, radius, amount) => {
        const t = Math.min(1, Math.abs(rowY - centre) / radius);
        return amount * (1 - t * t * (3 - 2 * t));
      };
      const leftWrist = bump(458, 44, 13);
      const rightKnuckles = bump(574, 21, 5);
      const leftCalf = bump(873, 52, 8);
      for (let x = 0; x < highWidth; x++) {
        const rowX = (x + 0.5) / density;
        const correction = rowX < 168 ? leftWrist : rowX > 423 ? rightKnuckles : 0;
        const offset = correction + (rowX < 283.5 ? leftCalf : 0);
        const sx = Math.floor((rowX - offset - 283.5) / scale + 314);
        if (sx < 0 || sx >= info.width) continue;
        const src = (sy * info.width + sx) * 4;
        const dst = (y * highWidth + x) * 4;
        fitted.writeUInt32LE(data.readUInt32LE(src), dst);
      }
    }
  }
  const rgba = await sharp(fitted, { raw: { width: highWidth, height: highHeight, channels: 4 } })
    .resize(width, height).raw().toBuffer();
  const armour = await sharp(await readFile(new URL("figure.webp", directory))).ensureAlpha().raw().toBuffer();
  assert.equal(armour.length, rgba.length);
  for (let i = 3; i < rgba.length; i += 4) rgba[i] = Math.min(rgba[i], armour[i]);
  return sharp(rgba, { raw: { width, height, channels: 4 } })
    .webp({ quality: 85, alphaQuality: 100, smartSubsample: true, effort: 6 }).toBuffer();
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const result = await renderUndersuit();
  const file = new URL(UNDERSUIT_FILE, directory);
  if (process.argv.includes("--check")) assert.deepEqual(await readFile(file), result);
  else await writeFile(file, result);
  console.log(`${UNDERSUIT_FILE}: ${result.length} bytes`);
}
