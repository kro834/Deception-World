import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { imagesOf, searchFrames, sourceOf } from "./build-search-art-grounds.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const { SEARCH_ART_GROUNDS } = await import(
  "../src/components/search/search-art-grounds.generated.ts"
);

test("every picture /search can show stands on a small copy of itself", async () => {
  const images = imagesOf(await searchFrames(SEARCH_ART_GROUNDS));
  assert.ok(images.length > 200);
  const used = new Set();
  for (const image of images) {
    const source = sourceOf(image);
    used.add(source);
    const ground = /background:url\([^)]*base64,[A-Za-z0-9+/=]+[^)]*\) (\S+ \S+) \/ cover no-repeat/.exec(image);
    assert.ok(ground, `no ground: run node scripts/build-search-art-grounds.mjs (${source})`);
    // The copy lies exactly where the picture will: nothing moves on arrival.
    assert.equal(ground[1], /object-position:([^;"]+)/.exec(image)?.[1] ?? "50% 18%", source);
  }
  assert.deepEqual(Object.keys(SEARCH_ART_GROUNDS).sort(), [...used].sort());
  assert.match(read("src/styles-search.css"), /\.search-page \.dxl-art img \{[^}]*object-position: 50% 18%;/);
});

test("the copies stay small and only /search carries them", () => {
  assert.ok(read("src/components/search/search-art-grounds.generated.ts").length < 30_000);
  assert.doesNotMatch(read("src/components/library/record-art.tsx"), /import[^;]*search-art-grounds/);
});
