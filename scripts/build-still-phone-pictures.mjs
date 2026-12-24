// The one picture of a page that opens on it (404, /download, /login,
// /staff-registration, /ex-saga-driver), as a phone draws it: the part it shows,
// at the size it shows. Made from the page's own wide file.
//   node scripts/build-still-phone-pictures.mjs [--check]
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";

const pictures = [
  // The upper three quarters: a phone never shows the rider's legs.
  {
    from: "deception-world-poster-delivery.webp",
    to: "deception-world-poster-delivery-phone.webp",
    part: { left: 0, top: 0, width: 1024, height: 1152 },
    width: 720,
    quality: 76,
  },
  { from: "manager-opus.webp", to: "manager-opus-phone.webp", width: 810, quality: 82 },
  // Whole, as wide as a 3x phone draws it.
  {
    from: "ex-saga-driver-20261204/state-03-rexonance.webp",
    to: "ex-saga-driver-20261204/state-03-rexonance-1280.webp",
    width: 1280,
    quality: 80,
  },
];

for (const { from, to, part, width, quality } of pictures) {
  const source = sharp(await readFile(new URL(`../public/${from}`, import.meta.url)));
  const bytes = await (part ? source.extract(part) : source)
    .resize({ width, withoutEnlargement: true })
    .webp({ quality, effort: 6, smartSubsample: true })
    .toBuffer();
  const file = new URL(`../public/${to}`, import.meta.url);
  if (process.argv.includes("--check")) {
    if (!bytes.equals(await readFile(file))) throw new Error(`${to} is out of date`);
  } else await writeFile(file, bytes);
  console.log(`${to} ${bytes.length} bytes`);
}
