import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import test from "node:test";
import sharp from "sharp";
import { GALLERY_ARTWORKS } from "../src/components/gallery/gallery-data.ts";
import {
  galleryWallPrint,
  galleryWallSources,
} from "../src/components/gallery/gallery-wall-print.ts";
import targets from "../src/lib/discussion/image-assets.generated.ts";

const file = (src) => new URL("../public" + src, import.meta.url);

test("upright works offer a 640px wall print between their own 480px and 900px files", async () => {
  const prints = [];
  for (const work of GALLERY_ARTWORKS) {
    const original = work.srcSet;
    const print = galleryWallPrint(work);
    const offered = galleryWallSources(work);
    assert.equal(work.srcSet, original);
    if (!print) {
      assert.equal(offered, original);
      continue;
    }
    prints.push(print.path);
    const widths = offered.split(", ").map((choice) => Number(choice.split(" ")[1].slice(0, -1)));
    assert.deepEqual(
      widths,
      [...widths].sort((a, b) => a - b),
    );
    for (const choice of original.split(", ")) assert.ok(offered.split(", ").includes(choice));
    const image = await sharp(readFileSync(file(print.path))).metadata();
    assert.equal(image.format, "webp");
    assert.equal(image.width, print.width);
    assert.ok(Math.abs(image.height - (work.height * image.width) / work.width) <= 1);
    assert.ok(statSync(file(print.path)).size < statSync(file(work.medium)).size);
    assert.equal(targets[print.path], targets[work.full]);
    assert.ok(targets[print.path]);
  }
  assert.ok(prints.length > 50);
  assert.deepEqual(
    readdirSync(file("/gallery/wall/"))
      .map((name) => `/gallery/wall/${name}`)
      .sort(),
    prints.sort(),
  );
});
