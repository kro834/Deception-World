import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { REXONANCE_SITE_ARTWORK } from "../src/lib/rexonance-site-artwork.ts";

// Run with the supplied originals in standard / max / ultra order. Every output
// is encoded directly from its PNG, without cropping or a second lossy encode.
const sources = process.argv.slice(2);
if (sources.length !== 3) throw new Error("Expected standard, max and ultra original image paths");
const require = createRequire(import.meta.url);
const sharp = require(process.env.SHARP_MODULE || "sharp");
const publicRoot = new URL("../public/", import.meta.url);
for (const [index, stage] of ["standard", "max", "ultra"].entries()) {
  const source = REXONANCE_SITE_ARTWORK[stage];
  const input = sources[index];
  const metadata = await sharp(input).metadata();
  if (metadata.width < 1086 || metadata.width * 4 !== metadata.height * 3)
    throw new Error(`${stage}: expected 3:4 artwork at least 1086px wide`);
  const full = await sharp(input)
    .resize({ width: 1086, withoutEnlargement: true })
    .webp({ quality: 92, effort: 6 })
    .toFile(fileURLToPath(new URL(source.slice(1), publicRoot)));
  console.log(`${stage} original: ${metadata.width}x${metadata.height}; WebP: ${full.size} bytes`);
  for (const width of [640, 960, 1086]) {
    const path = source.slice(1).replace(/\.webp$/, `-delivery-${width}.webp`);
    const result = await sharp(input)
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 84, effort: 6 })
      .toFile(fileURLToPath(new URL(path, publicRoot)));
    console.log(`${stage} ${width}w: ${result.size} bytes`);
  }
}
