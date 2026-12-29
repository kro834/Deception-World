// /library opens on a wall of pictures (2026-12-24): a phone fetches a dozen
// of them before it scrolls. These are their phone files, two source pixels
// for each CSS pixel of a tile, drawn from the largest published file of the
// same picture and never enlarged. The originals stay as they are.
//   node scripts/build-library-tiles.mjs [--check]
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const file = (path) => fileURLToPath(new URL(`../public${path}`, import.meta.url));

// name, source, width, quality. A picture that lies wide in an upright tile
// fills its height, so it needs about twice the tile's width.
const TILES = [
  ["rexonance-max", "/rider-rexonance-max-20261221.webp", 360, 40],
  ["rexonance-ultra", "/rider-rexonance-ultra-20261221.webp", 360, 40],
  ["realm-royal", "/realm-royal-selected-20261007.webp", 360, 40],
  ["extreme-ultra", "/saga-extreme-ultra.jpeg", 360, 40],
  ["driver", "/ex-saga-driver-20261204/state-03-rexonance.webp", 768, 42],
  ["driver", "/ex-saga-driver-20261204/state-03-rexonance.webp", 1200, 78],
  ["map", "/poster-card-16-delivery.webp", 768, 46],
  ["map", "/poster-card-16-delivery.webp", 1200, 78],
  ["world", "/poster-card-03-delivery.webp", 360, 60],
  ["world", "/poster-card-03-delivery.webp", 720, 80],
  ["dream", "/dream-chapter-poster-01-delivery.webp", 360, 40],
  ["gallery", "/gallery/g01-1024.webp", 360, 40],
  ["far-from", "/far-from-saga-20261022/middle-1280.webp", 360, 40],
  ["illusionculum", "/illusionculum-saga-20261023/hero-tile-640.webp", 360, 40],
  ["final", "/rider-far-from-saga-max.webp", 360, 40],
  ["meta-middle", "/meta-unitas-saga-20261023/middle-1280.webp", 360, 40],
  ["meta-ultra", "/meta-unitas-saga-20261023/ultra-1280.webp", 360, 40],
  ["s-quasar-max", "/teloboros-saga/max-portrait.webp", 360, 40],
  ["s-quasar-ultra", "/teloboros-saga/ultra-portrait.webp", 360, 40],
  // The Dream Chapter's people: a row's file and a frame's (record-art.tsx
  // PEOPLE), at the quality of the index's other steps.
  ...[
    ["ciel", 720],
    ["keiya"],
    ["kaisaku"],
    ["nihil", 960],
    ["lord-knight", 720],
    ["lord-chaos", 720],
    ["dread", 720],
    ["lupin", 960],
  ].flatMap(([name, card]) =>
    [480, card]
      .filter(Boolean)
      .map((width) => [name, `/dream-chapter-${name}.jpeg`, width, 86]),
  ),
  // Pictures that had only their full file: 720px serves every other screen.
  ...[
    ["episode-01", "/episodes/01/still-01.webp"],
    ["episode-03", "/episodes/03/still-02.webp"],
    ["episode-04", "/episodes/04/still-01.webp"],
    ...[1, 2, 3, 4].map((part) => [`cinema-${part}`, `/saga-cinema-assets/chapter-${part}.jpg`]),
  ].flatMap(([name, source]) => [
    [name, source, 360, 40],
    [name, source, 720, 80],
  ]),
];

for (const [name, source, width, quality] of TILES) {
  const output = file(`/record-art/tile-${name}-${width}.webp`);
  const original = await sharp(file(source)).metadata();
  if (width > original.width)
    throw new Error(`never upscale ${name}: ${width} > ${original.width}`);
  if (!process.argv.includes("--check"))
    await sharp(file(source)).resize({ width }).webp({ quality, effort: 6 }).toFile(output);
  if (!existsSync(output)) throw new Error(`missing ${output}`);
  const info = await sharp(output).metadata();
  if (info.width !== width) throw new Error(`incorrect width: ${name}/${info.width}`);
}
console.log(`[library-tiles] ${TILES.length} files drawn from the published pictures`);
