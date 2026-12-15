import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import sharp from "sharp";
import {
  dossierImageSources,
  dossierImage,
  RIDER_CIVILIAN_SIZES,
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
  assert.equal(Object.keys(RIDER_PORTRAIT_IMAGES).length, 11);
  const james = "/character-james-20260829.jpg";
  const jamesWebp = "/character-james-20260829.webp";
  assert.deepEqual(riderPortraitImage(`${jamesWebp}?v=test`), riderPortraitImage(james));
  assert.equal(
    riderPortraitImage(james).srcSet,
    "/character-james-20260829-360.webp 360w, /character-james-20260829.webp 720w",
  );
  for (const name of ["lore", "argenome"]) {
    const source = `/civilian-${name}.jpeg`;
    const stem = `/civilian-${name}-delivery`;
    assert.equal(
      riderPortraitImage(source).srcSet,
      `${stem}-360.webp 360w, ${stem}-720.webp 720w, ${stem}.webp ${name === "lore" ? 1200 : 1102}w`,
    );
  }
  assert.deepEqual(riderPortraitImage("/civilian-vandal.jpeg"), {});
  for (const [source, { variants }] of Object.entries(RIDER_PORTRAIT_IMAGES)) {
    const output = riderPortraitImage(`${source}?v=test`);
    const full = variants.at(-1);
    const original = await sharp(fileURLToPath(publicFile(source))).metadata();
    const record = source === james ? jamesWebp : dossierImage(source).srcSet;
    assert.equal(record, full.path, "the full record remains unchanged");
    const civilian = source === james || source.startsWith("/civilian-");
    assert.equal(output.sizes, civilian ? RIDER_CIVILIAN_SIZES : RIDER_PORTRAIT_SIZES);
    if (civilian) assert.ok(original.width / original.height < 1.38 / 1.68, source);
    assert.equal(output.srcSet, variants.map(({ path, width }) => `${path} ${width}w`).join(", "));
    assert.ok(discussionAssets[source]);
    for (const rendition of variants) {
      const { width, height, format } = await sharp(fileURLToPath(publicFile(rendition.path))).metadata();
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

test("D1 sizes follow the split portrait and preserve the form preview's crop", () => {
  const phone = "(max-width: 560px) clamp(172px, calc(71vw - 59px), 236px)";
  const wide = "(min-width: 1100px) and (min-height: 540px)";
  const tablet = "(min-width: 900px) and (min-height: 600px) and (orientation: landscape)";
  assert.equal(RIDER_PORTRAIT_SIZES, `${phone}, ${wide} 412px, ${tablet} 412px, 210px`);
  assert.equal(
    RIDER_CIVILIAN_SIZES,
    `${phone}, ${wide} min(412px, 51vh, calc(27vw - 84px)), ${tablet} min(213px, 51vh, calc(28.6vw - 85px)), 210px`,
  );
  const { variants } = RIDER_PORTRAIT_IMAGES["/civilian-leddic.jpeg"];
  const selected = (demand) => variants.find(({ width }) => width >= demand)?.width;
  const tabletWidth = (width) => Math.min(213, width * 0.286 - 85);
  const wideWidth = (width) => Math.min(412, width * 0.27 - 84);
  assert.equal(selected(tabletWidth(977) * 2), 720);
  assert.equal(selected(wideWidth(1740)), 720);
  assert.equal(selected(wideWidth(1440)), 360);

  const cipher = RIDER_PORTRAIT_IMAGES["/civilian-cipher.jpeg"].variants;
  for (const width of [1099, 1100]) {
    const compact = width < 1100;
    const frame = ((width * (compact ? 0.38 : 0.36)) / 2 - 62) * 1.38;
    const estimate = compact ? tabletWidth(width) : wideWidth(width);
    assert.ok(estimate >= frame, "cover the entire portrait before subtracting its borders");
    assert.equal(cipher.find((image) => image.width >= estimate * 3)?.width, 640);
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
  assert.match(
    hero,
    /id="identity-records"[\s\S]*?rider\.id === "over-zeztz"\s*\? "\/character-james-20260829\.webp"/,
  );
  assert.match(hero, /id="identity-records"[\s\S]*?dossierImage\(rider\.civilianImg\)\.srcSet/);
  assert.match(orbit, /\.\.\.riderPortraitImage\(src\)/);
  assert.match(loader, /\.\.\.riderPortraitImage\(url\)/);
});
