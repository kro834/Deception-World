import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

// レルム and サイファー as エスクエーサー: the owner's two pictures of 2026-12-04.
// レルム's 1024x1536 JPEG is kept as supplied. サイファー's came as a 4096x6144
// PNG of 25.7 MB; like the Ragnarok originals, it is not stored in the
// repository, and its master here is the whole frame at 2048x3072 (lanczos3,
// lossless). This writes their delivery renditions beside the page's other art:
// the whole 2:3 frame at 1024 wide and at 640, at the hero portraits' qualities
// (scripts/build-teloboros-artwork.mjs).
//   node scripts/build-teloboros-trio.mjs
const source = fileURLToPath(new URL("../design/teloboros-saga/", import.meta.url));
const output = fileURLToPath(new URL("../public/teloboros-saga/", import.meta.url));
await mkdir(output, { recursive: true });

const TRIO = [
  { key: "realm", file: "realm-s-quasar-20261204.jpg" },
  { key: "cipher", file: "cipher-s-quasar-20261204-2048.png" },
];

for (const { key, file } of TRIO) {
  const art = source + file;
  const full = await sharp(art)
    .resize(1024, 1536, { kernel: "lanczos3", withoutEnlargement: true })
    .webp({ quality: 91, effort: 6 })
    .toFile(`${output}${key}-s-quasar.webp`);
  const small = await sharp(art)
    .resize(640, 960, { kernel: "lanczos3" })
    .webp({ quality: 87, effort: 6 })
    .toFile(`${output}${key}-s-quasar-640.webp`);
  console.log(`${key}: ${full.width}x${full.height} ${full.size} B, ${small.width}x${small.height} ${small.size} B`);
}
