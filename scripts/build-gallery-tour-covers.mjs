// Rebuild the intermediate tour prints from published works without touching
// the main gallery manifest, originals, thumbnails, or viewer image sets.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import {
  GALLERY_TOURS,
  getTourArtwork,
  tourCoverPrints,
} from "../src/components/gallery-tours/tour-data.ts";

const file = (path) => new URL("../public" + path, import.meta.url);
if (!process.argv.includes("--check")) await mkdir(file("/gallery/tours/"), { recursive: true });
for (const { coverId } of GALLERY_TOURS) {
  for (const print of tourCoverPrints(coverId)) {
    const work = getTourArtwork(coverId);
    const bytes = await sharp(await readFile(file(work.full)))
      .rotate()
      .resize({ width: print.width, withoutEnlargement: true })
      .webp({ quality: 84, effort: 6 })
      .toBuffer();
    const target = file(print.path);
    if (process.argv.includes("--check")) {
      if (!bytes.equals(await readFile(target))) throw new Error(`Stale tour cover: ${print.path}`);
    } else {
      await writeFile(target, bytes);
    }
    console.log(print.path, bytes.length);
  }
}
