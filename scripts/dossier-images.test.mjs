import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import test from "node:test";
import sharp from "sharp";
import {
  dossierImageSources,
  dossierImage,
  RIDER_PORTRAIT_IMAGES,
  RIDER_PORTRAIT_SIZES,
  riderPortraitImage,
} from "../src/lib/dossier-images.ts";
import discussionAssets from "../src/lib/discussion/image-assets.generated.ts";

test("dossier and episode delivery assets retain originals and reduce transfer size", () => {
  for (const source of dossierImageSources) {
    const original = new URL(`../public${source}`, import.meta.url);
    const output = new URL(`../public${dossierImage(source).srcSet}`, import.meta.url);
    assert.equal(readFileSync(output).subarray(8, 12).toString(), "WEBP");
    assert.ok(statSync(output).size < statSync(original).size * 0.8, source);
  }
});

test("manager navigation warmup selects the same WebP as the detail page", () => {
  // Since the delivery-verify pass the hero offers a 720 px candidate beside
  // its WebP; the warm-up asks with the hero's own srcset and sizes
  // (manager-stub.tsx spreads dossierImage(profile.image)), so both pick the
  // same file on every device.
  assert.deepEqual(
    dossierImage("/manager-zeus-detail.jpeg?v=20260823-2"),
    dossierImage("/manager-zeus-detail.jpeg"),
  );
  assert.equal(
    dossierImage("/manager-zeus-detail.jpeg?v=20260823-2").srcSet,
    "/manager-zeus-detail-720.webp 720w, /manager-zeus-detail.webp 1080w",
  );
  assert.equal(
    dossierImage("/manager-reemu.jpeg").srcSet,
    "/manager-reemu-720.webp 720w, /manager-reemu.webp 941w",
  );
  assert.ok(dossierImage("/manager-reemu.jpeg").sizes);
  assert.deepEqual(dossierImage("/unknown.jpeg"), {});
});

test("夜明護尊's hero asks for the delivery WebP its warm-ups already fetch", () => {
  // dossier-nav, the World's cards and the cast wall warm /character-yoake-mamori.jpeg
  // through dossierImage(); the hero must not then fetch the 170 KB JPEG as well.
  const page = readFileSync(
    new URL("../src/components/world/yoake-mamori-page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(
    page,
    /src="\/character-yoake-mamori\.jpeg"\s*\{\.\.\.dossierImage\("\/character-yoake-mamori\.jpeg"\)\}/,
  );
  assert.match(dossierImage("/character-yoake-mamori.jpeg").srcSet, /-delivery\.webp 736w$/);
});

test("the 六詠 riders' and Realm's Earth/Moon form pickups are delivered as WebP", () => {
  for (const source of [
    "/manager-shuza-rider.jpeg",
    "/manager-lejas-rider.jpeg",
    "/manager-opus-rider.jpeg",
    "/manager-reemu-rider.jpeg",
    "/rider-realm-earth.jpeg",
    "/rider-realm-moon.jpeg",
  ]) {
    // Owner 2026-10-19: Explom's replacement is preserved as PNG; both source formats use WebP delivery.
    assert.equal(dossierImage(source).srcSet, source.replace(/\.(?:jpeg|png)$/, "-delivery.webp"));
    const output = new URL(`../public${dossierImage(source).srcSet}`, import.meta.url);
    const original = new URL(`../public${source}`, import.meta.url);
    // q80 (scripts/build-dossier-images.mjs): about a third of the supplied JPEG.
    assert.ok(statSync(output).size < statSync(original).size * 0.45, source);
  }
});

test("small rider portraits retain full record art, crop aspect and artwork discussion IDs", async () => {
  const publicFile = (path) => new URL(`../public${path}`, import.meta.url);
  assert.equal(Object.keys(RIDER_PORTRAIT_IMAGES).length, 8);
  assert.deepEqual(riderPortraitImage("/character-james-20260829.webp"), {});
  for (const [source, { variants }] of Object.entries(RIDER_PORTRAIT_IMAGES)) {
    const output = riderPortraitImage(`${source}?v=test`);
    const full = variants.at(-1);
    const original = await sharp(publicFile(source).pathname).metadata();
    assert.equal(dossierImage(source).srcSet, full.path, "the full record remains unchanged");
    assert.equal(output.sizes, RIDER_PORTRAIT_SIZES);
    assert.equal(output.srcSet, variants.map(({ path, width }) => `${path} ${width}w`).join(", "));
    assert.ok(discussionAssets[source]);
    for (const rendition of variants) {
      const { width, height, format } = await sharp(publicFile(rendition.path).pathname).metadata();
      assert.equal(format, "webp", rendition.path);
      assert.equal(width, rendition.width, rendition.path);
      assert.ok(Math.abs(height - (original.height * width) / original.width) <= 1, rendition.path);
      assert.equal(discussionAssets[rendition.path], discussionAssets[source], rendition.path);
      if (rendition !== full) {
        assert.ok(statSync(publicFile(rendition.path)).size < statSync(publicFile(full.path)).size);
      }
    }
  }
});

test("the little hero and orbit share responsive warmups while the identity and records stay full", () => {
  const hero = readFileSync(
    new URL("../src/components/world/rider-page.tsx", import.meta.url),
    "utf8",
  );
  const orbit = readFileSync(
    new URL("../src/components/world/dossier-orbit.tsx", import.meta.url),
    "utf8",
  );
  const loader = readFileSync(new URL("../src/lib/asset-loader.ts", import.meta.url), "utf8");
  assert.equal(hero.match(/riderPortraitImage\(rider\.civilianImg\)/g).length, 1);
  assert.match(hero, /id="identity-records"[\s\S]*?dossierImage\(rider\.civilianImg\)\.srcSet/);
  assert.match(orbit, /\.\.\.riderPortraitImage\(src\)/);
  assert.match(loader, /\.\.\.riderPortraitImage\(url\)/);
});
