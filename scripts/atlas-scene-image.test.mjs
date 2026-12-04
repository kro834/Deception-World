import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import sharp from "sharp";
import provenance from "../src/lib/discussion/image-assets.generated.ts";
import { atlasSceneImage } from "../src/lib/atlas-scene-image.ts";

const assets = [
  "/deception-world-poster-delivery.webp",
  "/rider-saga-rexonance-thumbnail-20260827.jpeg",
  "/record-art/saga-rexonance-960.webp",
  "/dream-chapter-poster-05-delivery.webp",
  "/final-stage-logo-delivery-640.webp",
  "/gallery/g03-480.webp",
];
const bytes = (path) => readFileSync(new URL(`../public${path}`, import.meta.url));

test("atlas candidates preserve the original picture, crop, high-DPI ceiling and fallback", async () => {
  for (const src of assets) {
    const image = atlasSceneImage(src);
    const original = await sharp(bytes(src)).metadata();
    assert.equal(image.src, src);
    assert.ok(provenance[src]);
    const target = Math.ceil(64 * Math.max(1, original.width / original.height));
    assert.equal(
      image.sizes,
      `(pointer: coarse) and (orientation: portrait) and (max-width: 600px) and (min-height: 640px) max(calc(48vw - 15px), calc(${target / 64} * clamp(96px, 13dvh, 128px))), ${target}px`,
    );
    let previous = 0;
    for (const candidate of image.srcSet.split(", ")) {
      const [path, width] = candidate.split(" ");
      const actual = await sharp(bytes(path)).metadata();
      assert.equal(provenance[path], provenance[src], path);
      assert.equal(width, `${actual.width}w`, path);
      assert.ok(actual.width > previous, path);
      assert.ok(Math.abs(actual.height - (actual.width * original.height) / original.width) <= 1, path);
      previous = actual.width;
    }
    assert.ok(image.srcSet.endsWith(`${src} ${original.width}w`));
    assert.ok(bytes(image.srcSet.split(" ")[0]).length < bytes(src).length);
  }
  assert.deepEqual(atlasSceneImage("/untouched.webp"), { src: "/untouched.webp" });
});
