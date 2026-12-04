import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import test from "node:test";
import sharp from "sharp";
import { DREAM_POSTERS } from "../src/components/dream-chapter/dream-chapter-data.ts";
import {
  DREAM_CONSOLE_SIZES,
  DREAM_PROGRAMME_PRINTS,
  posterImage,
  preparePosterImage,
} from "../src/lib/thumbnail-images.ts";

const file = (path) => fileURLToPath(new URL(`../public${path}`, import.meta.url));

test("every poster on the programme has a compact candidate and its untouched full zoom fallback", () => {
  assert.deepEqual(Object.keys(DREAM_PROGRAMME_PRINTS).sort(), DREAM_POSTERS.map(({ src }) => src).sort());
  for (const { src, width } of DREAM_POSTERS) {
    const set = DREAM_PROGRAMME_PRINTS[src];
    const full = set.variants.at(-1);
    assert.equal(full.width, width);
    assert.ok(set.variants[0].width < width, src);
    const consoleImage = posterImage(src, DREAM_CONSOLE_SIZES);
    const warm = {};
    preparePosterImage(warm, src, DREAM_CONSOLE_SIZES);
    assert.equal(warm.srcset, consoleImage.srcSet);
    assert.equal(warm.sizes, consoleImage.sizes);
    assert.equal(warm.src, full.path);
    assert.deepEqual(posterImage(src), { src: full.path, srcSet: full.path });
  }
});

// A matching aspect ratio is not enough: protect against a different crop, a
// look-alike illustration or an accidental image swap in the shared Gallery.
test("reused Gallery prints keep the composition and colour of the supplied Dream masters", async () => {
  const reduce = async (path) => {
    // Decode first so JPEG and WebP are reduced by the same resampling path.
    const { data, info } = await sharp(file(path)).removeAlpha().toColourspace("srgb")
      .raw().toBuffer({ resolveWithObject: true });
    return sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } })
      .resize(48, 48, { fit: "fill", kernel: "lanczos3" }).raw().toBuffer();
  };
  for (const set of Object.values(DREAM_PROGRAMME_PRINTS)) {
    const copies = set.variants.filter(({ path }) => path.startsWith("/gallery/"));
    if (!copies.length) continue;
    const source = await reduce(set.source);
    for (const { path } of copies) {
      const pixels = await reduce(path);
      assert.equal(pixels.length, source.length);
      let delta = 0;
      for (let i = 0; i < source.length; i++) delta += Math.abs(source[i] - pixels[i]);
      assert.ok(delta / pixels.length < 2, path);
    }
  }
});
