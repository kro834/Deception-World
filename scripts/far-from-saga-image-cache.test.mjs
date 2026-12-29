import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { FAR_FROM_SAGA_ENTER_ASSETS } from "../src/lib/asset-loader.ts";
import { discussionImageTarget } from "../src/lib/discussion/registry.ts";
import {
  FAR_FROM_SAGA_ARTWORK,
  FAR_FROM_SAGA_ARTWORK_REVISION,
  FAR_FROM_SAGA_ARTWORK_WIDTHS,
  FAR_FROM_SAGA_KEY_VISUAL,
  FAR_FROM_SAGA_ULTRA_BASE,
  farFromImage,
} from "../src/lib/far-from-saga-artwork.ts";

const folder = `/far-from-saga-${FAR_FROM_SAGA_ARTWORK_REVISION}`;

for (const stage of ["middle", "high", "xhigh", "max"]) {
  test(`the corrected Far From ${stage} art uses one cache revision for every width`, async () => {
    const hash = createHash("sha256");
    for (const width of FAR_FROM_SAGA_ARTWORK_WIDTHS) {
      const file = new URL(`../public${folder}/${stage}-${width}.webp`, import.meta.url);
      hash.update(readFileSync(file));
    }
    const revision = hash.digest("hex").slice(0, 16);
    const { src, width: intrinsic } = FAR_FROM_SAGA_ARTWORK[stage];
    const candidates = FAR_FROM_SAGA_ARTWORK_WIDTHS.map(
      (width) => `${folder}/${stage}-${width}.webp?v=${revision} ${Math.min(width, intrinsic)}w`,
    );
    assert.deepEqual(farFromImage(stage).srcSet.split(", "), candidates);
    assert.deepEqual(farFromImage(stage, true).srcSet.split(", "), candidates);
    assert.equal(src, candidates.at(-1).split(" ")[0]);

    const discussion = await discussionImageTarget(`${folder}/${stage}-1280.webp`);
    assert.ok(discussion);
    assert.equal(await discussionImageTarget(src), discussion);
  });
}

test("the hero and navigation warmup use the same Middle source", () => {
  assert.equal(FAR_FROM_SAGA_KEY_VISUAL.src, FAR_FROM_SAGA_ARTWORK.middle.src);
  assert.deepEqual(FAR_FROM_SAGA_ENTER_ASSETS, [FAR_FROM_SAGA_KEY_VISUAL.src]);
});

test("Far From keeps the existing cache keys of both Ultra illustrations", () => {
  for (const [stage, stem, artwork] of [
    ["ultra", "ultra", FAR_FROM_SAGA_ARTWORK.ultra],
    ["ultraBase", "ultra-base", FAR_FROM_SAGA_ULTRA_BASE],
  ]) {
    assert.equal(artwork.src, `${folder}/${stem}-1280.webp`);
    const candidates = FAR_FROM_SAGA_ARTWORK_WIDTHS.map(
      (width) => `${folder}/${stem}-${width}.webp ${Math.min(width, artwork.width)}w`,
    );
    assert.deepEqual(farFromImage(stage).srcSet.split(", "), candidates, stage);
  }
});
