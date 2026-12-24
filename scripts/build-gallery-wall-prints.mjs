// Rebuild the wall's 640px prints from published works without touching the
// main gallery manifest, originals, thumbnails, or viewer image sets.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { GALLERY_ARTWORKS } from "../src/components/gallery/gallery-data.ts";
import { galleryWallPrint } from "../src/components/gallery/gallery-wall-print.ts";

const file = (path) => new URL("../public" + path, import.meta.url);
const check = process.argv.includes("--check");
if (!check) await mkdir(file("/gallery/wall/"), { recursive: true });
let total = 0;
for (const work of GALLERY_ARTWORKS) {
  const print = galleryWallPrint(work);
  if (!print) continue;
  const bytes = await sharp(await readFile(file(work.full)))
    .rotate()
    .resize({ width: print.width, withoutEnlargement: true })
    .webp({ quality: 84, effort: 6 })
    .toBuffer();
  if (!check) await writeFile(file(print.path), bytes);
  else if (!bytes.equals(await readFile(file(print.path))))
    throw new Error(`Stale wall print: ${print.path}`);
  total += bytes.length;
}
console.log(`Gallery wall prints: ${total} bytes`);
