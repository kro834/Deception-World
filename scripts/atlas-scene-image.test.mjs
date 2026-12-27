import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import sharp from "sharp";
import provenance from "../src/lib/discussion/image-assets.generated.ts";
import { ATLAS_IMAGE_SETS, atlasSceneImage } from "../src/lib/atlas-scene-image.ts";

// The ページ内 cover/badge sources with a ladder (COMMAND_ATLAS_SCENES, menu
// pages and each file's launcherTile). Not here: art with no larger copy at
// its own crop and grade (the Extreme archive plate), which keeps its single
// file.
const scenes = [
  "/rider-saga-portrait-20261223-240.webp",
  "/deception-world-poster-delivery.webp",
  "/rider-saga-rexonance-thumbnail-20260827.jpeg",
  "/record-art/saga-rexonance-20261221-960.webp",
  "/dream-chapter-poster-05-delivery.webp",
  "/final-stage-logo-delivery-640.webp",
  "/gallery/g03-480.webp",
  "/rider-saga-rexonance-thumbnail-20260827-240.webp",
  "/rider-realm-240.webp",
  "/rider-loa-240.webp",
  "/rider-vandal-thumbnail-20260827-240.webp",
  "/rider-leddic-home-240.webp",
  "/rider-algenome-240.webp",
  "/rider-over-zeztz-thumbnail-20260829-240.webp",
  "/rider-cipher-thumbnail-20260825-240.webp",
  "/manager-zeus-detail-240.webp",
  "/manager-rex-loi-240.webp",
  "/manager-shuza-240.webp",
  "/manager-lejas-240.webp",
  "/manager-opus-240.webp",
  "/manager-reemu-240.webp",
  "/character-terra-240.webp",
  "/character-luna-240.webp",
  "/character-yoake-mamori-delivery-240.webp",
  "/character-dante-thumb.webp",
  "/far-from-saga-20261022/middle-tile-400.webp",
  "/meta-unitas-saga-20261023/middle-tile-400.webp",
  "/illusionculum-saga-20261023/hero-tile-400.webp",
  "/teloboros-saga/menu.webp?v=20261205",
  "/rider-realm-royal-240.webp",
];
// The 資料 cards' portraits.
const records = ["/rider-saga-rexonance-thumbnail-20260827-240.webp", "/rider-realm-royal-240.webp"];

const file = (url) => url.split("?")[0];
const bytes = (url) => readFileSync(new URL(`../public${file(url)}`, import.meta.url));
const COVER = "(min-width: 300px) and (min-height: 640px)";

// One artwork at one crop: the same discussion target, and the same aspect
// ratio within the source's own rounding (its last pixel, scaled up).
async function assertLadder(src, srcSet) {
  const original = await sharp(bytes(src)).metadata();
  assert.ok(provenance[file(src)], src);
  const candidates = srcSet.split(", ").map((candidate) => candidate.split(" "));
  let previous = 0;
  for (const [path, width] of candidates) {
    const actual = await sharp(bytes(path)).metadata();
    assert.equal(provenance[file(path)], provenance[file(src)], path);
    assert.equal(width, `${actual.width}w`, path);
    assert.ok(actual.width > previous, path);
    const drift = Math.abs(actual.height - (actual.width * original.height) / original.width);
    assert.ok(drift <= Math.max(1, 0.5 + (0.5 * actual.width) / original.width), `${path} crop`);
    previous = actual.width;
  }
  // The slot's own file stays a candidate (and the fallback), and the
  // smallest candidate is never heavier than it.
  assert.ok(candidates.some(([path, width]) => path === src && width === `${original.width}w`), src);
  assert.ok(bytes(candidates[0][0]).length <= bytes(src).length, src);
  return { original, top: Number(candidates.at(-1)[1].slice(0, -1)) };
}

test("atlas candidates preserve the original picture, crop and fallback", async () => {
  for (const src of scenes) {
    const image = atlasSceneImage(src);
    assert.equal(image.src, src);
    const { original, top } = await assertLadder(src, image.srcSet);
    const slot = Math.ceil(64 * Math.max(1, original.width / original.height));
    assert.equal(
      image.sizes,
      `${COVER} max(min(196px, calc(48vw - 15px)), calc(${slot / 64} * clamp(96px, 13dvh, 128px))), ${slot}px`,
    );
    // 2026-12-17 (B5, owner: 「全てやって」): the phone cover was drawn from
    // 0.4-0.8 source px per device px. Each ladder now reaches a copy that
    // covers it at 3x on the widest phone (440 × 956, 124px tall).
    const cover = Math.max(0.48 * 440 - 15, (slot / 64) * Math.min(128, Math.max(96, 0.13 * 956)));
    assert.ok(top >= Math.floor(3 * cover), `${src}: ${top}w < ${3 * cover}`);
  }
  assert.deepEqual(atlasSceneImage("/untouched.webp"), { src: "/untouched.webp" });
});

test("the 資料 cards take their portrait at the card's real width", async () => {
  for (const src of records) {
    const image = atlasSceneImage(src, "record");
    assert.equal(image.src, src);
    const { top } = await assertLadder(src, image.srcSet);
    // Size lazy cards to their slot; reserve the two-column desktop and phone widths for older browsers.
    assert.equal(
      image.sizes,
      "auto, (min-width: 1260px) and (min-height: 700px) min(255px, calc(17.5vw - 15px)), " +
        "(pointer: coarse) and (orientation: portrait) and (max-width: 359px) and (min-height: 640px) calc(100vw - 50px), " +
        "(orientation: portrait) and (min-width: 360px) and (max-width: 600px) and (min-height: 640px) calc(50vw - 28px), " +
        "(max-width: 479px) 58px, (max-height: 560px) 58px, 72px",
    );
    // 440px portrait at 3x and the widest desktop artwork at 2x.
    assert.ok(top >= (440 / 2 - 28) * 3, src);
    assert.ok(top >= 255 * 2, src);
  }
  // A card without a ladder keeps its single file.
  assert.deepEqual(atlasSceneImage("/ex-saga-driver-20261204/menu-thumb.webp", "record"), {
    src: "/ex-saga-driver-20261204/menu-thumb.webp",
  });
});

test("the menu's own copies are drawn from their artwork and never enlarged", async () => {
  for (const { source, variants } of ATLAS_IMAGE_SETS) {
    const original = await sharp(bytes(source)).metadata();
    for (const { path, width, build } of variants) {
      assert.equal(build, true, path);
      const actual = await sharp(bytes(path)).metadata();
      assert.equal(actual.width, width, path);
      assert.ok(width < original.width, path);
      assert.equal(provenance[path], provenance[source], path);
    }
  }
});

test("Sweet War's side-menu scene uses the supplied artwork at both published WebP sizes", async () => {
  const image = atlasSceneImage("/sweet-war-logo-640.webp");
  assert.equal(image.src, "/sweet-war-logo-640.webp");
  assert.equal(image.srcSet, "/sweet-war-logo-640.webp 640w, /sweet-war-logo-960.webp 960w");
  for (const [candidate, width, height] of [
    [image.src, 640, 427],
    ["/sweet-war-logo-960.webp", 960, 640],
  ]) {
    const actual = await sharp(bytes(candidate)).metadata();
    assert.equal(actual.format, "webp");
    assert.deepEqual([actual.width, actual.height], [width, height]);
  }
});
