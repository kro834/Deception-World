import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { EPISODE_ROUTE_META } from "../src/lib/episode-route-meta.ts";
import { assetsWarmed, preloadAssets } from "../src/lib/asset-loader.ts";
import { episodeHeroImage, episodeThumbnail } from "../src/lib/thumbnail-images.ts";

test("the episode hero keeps the published art's width candidates and slot sizes", () => {
  const data = readFileSync(
    new URL("../src/components/world/episode-pages-data.ts", import.meta.url),
    "utf8",
  );
  const keys = [...data.matchAll(/\n {4}key: \{\n {6}src: "([^"]+)",[^}]*?width: (\d+),\n {6}height: (\d+),/g)];
  assert.deepEqual(keys.map(([, source]) => source), EPISODE_ROUTE_META.map(({ src }) => src));

  for (const [, source, width, height] of keys) {
    const aspect = Number(width) / Number(height);
    const { srcSet, sizes } = episodeHeroImage(source);
    assert.equal(srcSet, episodeThumbnail(source, "hero").srcSet, source);
    // Upright: a phone's width, then the window's height under the bar. Wide: the phone's 4:3 slot,
    // then the whole window up to 1.2 source pixels per CSS pixel.
    assert.equal(
      sizes,
      aspect < 1
        ? `(max-width: 899px) 100vw, calc((100vh - 76px) * ${+aspect.toFixed(4)})`
        : `(max-width: 899px) ${Math.ceil(100 * Math.max(1, (aspect * 3) / 4))}vw, min(100vw, ${Math.round(width / 1.2)}px)`,
      source,
    );
  }
  assert.equal(episodeHeroImage("/episode-05-farce.jpeg"), undefined);
  assert.equal(episodeHeroImage("/other-image.webp"), undefined);
});

test("episode link warm-ups give the browser the same candidates as the hero", async (t) => {
  const originalImage = Object.getOwnPropertyDescriptor(globalThis, "Image");
  t.after(() => {
    if (originalImage) Object.defineProperty(globalThis, "Image", originalImage);
    else delete globalThis.Image;
  });

  const decoded = new Map();
  class Image {
    naturalWidth = 600;
    decode() {
      decoded.set(this.src, { srcSet: this.srcset, sizes: this.sizes });
      this.currentSrc = this.srcset.split(" ")[0];
      return Promise.resolve();
    }
    removeAttribute(name) {
      delete this[name];
    }
  }
  Object.defineProperty(globalThis, "Image", { configurable: true, value: Image });
  const sources = EPISODE_ROUTE_META.map(({ src }) => src);

  await preloadAssets(sources, () => undefined, "low");

  assert.equal(assetsWarmed(sources), true);
  for (const source of sources) assert.deepEqual(decoded.get(source), episodeHeroImage(source), source);
});
