// Right-sized WebP variants for small image slots: the World episode cards,
// the six-manager cards and the Zeus button. The existing variants use
// Chrome's canvas encoder. The episode detail covers and next-episode
// portrait tabs use Sharp to retain fine edges and their colour profiles.
// Regenerate with `node scripts/build-thumbnail-variants.mjs [source]`.
// A source path selects one set, a variant path selects one file, and
// /episodes/previews/ selects only the small teaser portraits.
// Only canvas jobs need the Chrome channel for Playwright. A variant with
// `from` uses that larger file of the same picture as its source.
// The variants and their slots are listed in src/lib/thumbnail-images.ts
// (the side menu's own copies in src/lib/atlas-scene-image.ts).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { ATLAS_IMAGE_SETS } from "../src/lib/atlas-scene-image.ts";
import { EPISODE_TEASER_PRINTS } from "../src/lib/episode-teaser-images.ts";
import {
  CIEL_BUTTON_IMAGE,
  EPISODE_THUMBNAILS,
  LAUNCHER_TILE_IMAGES,
  MANAGER_THUMBNAILS,
  ZEUS_BUTTON_IMAGES,
} from "../src/lib/thumbnail-images.ts";

const publicPath = (path) => new URL(`../public${path}`, import.meta.url);
const jobs = [];
const sets = [
  ...Object.values(EPISODE_THUMBNAILS).map((set) => [set, 0.84]),
  ...Object.values(MANAGER_THUMBNAILS).map((set) => [set, 0.84]),
  [CIEL_BUTTON_IMAGE, 0.9],
  ...Object.values(LAUNCHER_TILE_IMAGES).map((set) => [set, 0.84]),
  ...Object.values(ZEUS_BUTTON_IMAGES).map((set) => [set, 0.86]),
  ...ATLAS_IMAGE_SETS.map((set) => [set, 0.84]),
];
const only = process.argv[2];
for (const [set, quality] of sets) {
  for (const variant of set.variants) {
    if (only && set.source !== only && variant.path !== only) continue;
    if (variant.build)
      jobs.push({
        source: variant.from ?? set.source,
        output: variant.path,
        width: variant.width,
        quality: variant.heroOnly ? variant.quality : quality,
        useSharp: variant.heroOnly === true,
      });
  }
}
for (const [source, output] of EPISODE_TEASER_PRINTS) {
  if (only && only !== "/episodes/previews/" && only !== source && only !== output) continue;
  jobs.push({ source, output, width: 288, quality: 0.84, useSharp: true });
}

if (!jobs.length) {
  console.log("No matching thumbnail variants.");
  process.exit(0);
}

const sharpJobs = jobs.filter((job) => job.useSharp);
if (sharpJobs.length) {
  const { default: sharp } = await import("sharp");
  for (const job of sharpJobs) {
    const image = sharp(readFileSync(publicPath(job.source)));
    const source = await image.metadata();
    const { data, info } = await image
      .resize({ width: job.width, kernel: "lanczos3", fastShrinkOnLoad: false })
      .keepIccProfile()
      .webp({ quality: Math.round(job.quality * 100), effort: 6, smartSubsample: true })
      .toBuffer({ resolveWithObject: true });
    const height = Math.round((source.height * job.width) / source.width);
    if (info.width !== job.width || info.height !== height)
      throw new Error(`Incorrect episode image dimensions for ${job.output}`);
    mkdirSync(new URL("./", publicPath(job.output)), { recursive: true });
    writeFileSync(publicPath(job.output), data);
    console.log(`${job.source} -> ${job.output} ${info.width}x${info.height} ${data.length} B`);
  }
}

const canvasJobs = jobs.filter((job) => !job.useSharp);
if (!canvasJobs.length) process.exit(0);

const { chromium } = await import("playwright");
const browser = await chromium.launch({ channel: process.env.PW_BROWSER_CHANNEL || "chrome" });
const page = await browser.newPage();
for (const job of canvasJobs) {
  const input = readFileSync(publicPath(job.source));
  const encoded = await page.evaluate(
    async ({ bytes, width, quality }) => {
      const blob = new Blob([Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))]);
      const probe = await createImageBitmap(blob);
      const height = Math.round((probe.height * width) / probe.width);
      probe.close();
      const bitmap = await createImageBitmap(blob, {
        resizeWidth: width,
        resizeHeight: height,
        resizeQuality: "high",
      });
      const canvas = new OffscreenCanvas(width, height);
      canvas.getContext("2d").drawImage(bitmap, 0, 0);
      const out = await canvas.convertToBlob({ type: "image/webp", quality });
      const buffer = new Uint8Array(await out.arrayBuffer());
      let binary = "";
      for (let i = 0; i < buffer.length; i += 0x8000)
        binary += String.fromCharCode(...buffer.subarray(i, i + 0x8000));
      return { data: btoa(binary), width, height };
    },
    { bytes: input.toString("base64"), width: job.width, quality: job.quality },
  );
  const output = Buffer.from(encoded.data, "base64");
  writeFileSync(publicPath(job.output), output);
  console.log(
    `${job.source} -> ${job.output} ${encoded.width}x${encoded.height} ${output.length} B`,
  );
}
await browser.close();
