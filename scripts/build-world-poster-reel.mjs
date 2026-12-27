import { readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";

// One small contact sheet rather than 32 full-size image requests. The source
// order is the position in the World deck (the names have intentional gaps).
const home = readFileSync(
  new URL("../src/components/world/world-home.tsx", import.meta.url),
  "utf8",
);
const deck = home.slice(home.indexOf("const POSTERS = ["), home.indexOf("const RIDERS = ["));
const prints = Array.from(deck.matchAll(/src: "([^"]+)",\s+width: (\d+),\s+height: (\d+)/g));
const width = 96;
const height = 128;
if (prints.length !== 32)
  throw new Error("Update the contact sheet grid with the poster inventory");

const tiles = [];
for (const [index, [, src, w, h]] of prints.entries()) {
  const image = sharp(readFileSync(new URL(`../public${src}`, import.meta.url)));
  const input = await image
    .resize(width, height, { fit: "cover", position: Number(h) > Number(w) ? "north" : "centre" })
    .png()
    .toBuffer();
  tiles.push({ input, left: (index % 8) * width, top: Math.floor(index / 8) * height });
}
const sheet = await sharp({
  create: { width: width * 8, height: height * 4, channels: 3, background: "#080c13" },
})
  .composite(tiles)
  .webp({ quality: 76, effort: 6 })
  .toBuffer();
const path = new URL("../src/components/world/poster-reel.webp", import.meta.url);
if (process.argv.includes("--check")) {
  if (!readFileSync(path).equals(sheet)) throw new Error("World poster contact sheet is stale");
} else {
  writeFileSync(path, sheet);
}
console.log(`World: ${prints.length} thumbnails, ${sheet.length} bytes`);
