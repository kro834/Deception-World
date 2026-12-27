import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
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

test("Realm's Moon form keeps the colour outside sRGB that its original holds", async () => {
  // Read the file's own numbers: sharp converts a tagged picture to sRGB first
  // unless the profile is kept. Its foliage is the wide part, a yellow-green
  // that sRGB could only reach with less than no blue.
  const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const outside = async (path) => {
    const image = sharp(fileURLToPath(new URL(`../public${path}`, import.meta.url)));
    assert.match((await image.metadata()).icc.toString("latin1").replaceAll("\0", ""), /Display P3/);
    const data = await image.keepIccProfile().removeAlpha().raw().toBuffer();
    let count = 0;
    for (let i = 0; i < data.length; i += 3)
      if (
        1.0979 * linear(data[i + 2] / 255) -
          0.0786 * linear(data[i + 1] / 255) -
          0.0197 * linear(data[i] / 255) <
        -0.0015
      )
        count++;
    return count / (data.length / 3);
  };
  const original = await outside("/rider-realm-moon.jpeg");
  const delivered = await outside("/rider-realm-moon-delivery.webp");
  assert.ok(original > 0.1, `the original holds ${original}`);
  assert.ok(delivered > original * 0.8, `${delivered} of ${original}`);
});

test("small rider portraits retain full record art, crop aspect and artwork discussion IDs", async () => {
  const publicFile = (path) => fileURLToPath(new URL(`../public${path}`, import.meta.url));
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
    const original = await sharp(publicFile(source)).metadata();
    const record = source === james ? jamesWebp : dossierImage(source).srcSet;
    assert.equal(record, full.path, "the full record remains unchanged");
    const civilian = source === james || source.startsWith("/civilian-");
    assert.equal(output.sizes, civilian ? RIDER_CIVILIAN_SIZES : RIDER_PORTRAIT_SIZES);
    if (civilian) assert.ok(original.width / original.height < 1.38 / 1.68, source);
    assert.equal(output.srcSet, variants.map(({ path, width }) => `${path} ${width}w`).join(", "));
    assert.ok(discussionAssets[source]);
    for (const rendition of variants) {
      const { width, height, format } = await sharp(publicFile(rendition.path)).metadata();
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

test("D1 sizes follow the person in the ring and the form at the end of the file", () => {
  const phone = (cap) => `(max-width: 560px) min(${cap}px, calc(100vw - 140px))`;
  const wide = "(min-width: 1100px) and (min-height: 540px)";
  const from = (width) => `(min-width: ${width}px) and (min-height: 540px)`;
  const tablet = "(min-width: 900px) and (min-height: 600px) and (orientation: landscape)";
  assert.equal(
    RIDER_PORTRAIT_SIZES,
    // On a phone the door is as wide as the screen: 320px sends a 2x phone the 640
    // and a 3x phone the full file, the same one to the ring and to the door.
    `(max-width: 560px) 320px, ${wide} max(412px, calc(68vh - 52px)), ${tablet} 412px, 384px`,
  );
  assert.equal(
    RIDER_CIVILIAN_SIZES,
    `${phone(240)}, ${from(1600)} min(544px, calc(40vw - 156px)), ${from(1280)} 320px, ${from(1101)} calc(40vw - 156px), ${wide} 213px, ${tablet} 213px, 360px`,
  );

  // The person's box in the ring (styles-people-plate.css): the stage less its
  // buttons, less what the height leaves, capped where the sheet caps it.
  const box = (width, height, aspect, cipher = false) => {
    if (width <= 560) {
      return Math.min(240, width - 144, (Math.max(height * 0.62, 400) - 176) * aspect);
    }
    if (width < 900) return 360;
    const node = width < 1280 ? 60 : Math.min(84, Math.max(60, height * 0.084));
    const stage = Math.min(700, Math.max(340, width * 0.4));
    const [cipherCap, cap] =
      width <= 1100 ? [213, 240] : width < 1280 || width >= 1600 ? [640, 640] : [320, 360];
    return Math.min(
      cipher ? cipherCap : cap,
      stage - 2.616 * node,
      (height - 76 - 2.2 * node - 24) * aspect,
    );
  };
  const slot = (width) => {
    if (width <= 560) return Math.min(240, width - 140);
    if (width < 900) return 360;
    if (width <= 1100) return 213;
    if (width < 1280) return width * 0.4 - 156;
    return width < 1600 ? 320 : Math.min(544, width * 0.4 - 156);
  };
  const views = [
    [320, 568],
    [390, 844],
    [560, 900],
    [820, 1180],
    [1024, 768],
    [1100, 744],
    [1101, 744],
    [1180, 820],
    [1279, 800],
    [1280, 800],
    [1440, 900],
    [1599, 900],
    [1600, 900],
    [1600, 1200],
    [1920, 1080],
    [2560, 1440],
  ];
  for (const [source, { variants }] of Object.entries(RIDER_PORTRAIT_IMAGES)) {
    if (!source.startsWith("/civilian-") && !source.startsWith("/character-james")) continue;
    const cipher = source === "/civilian-cipher.jpeg";
    const full = variants.at(-1);
    for (const [width, height] of views) {
      // 0.7723 is the widest of the seven (アルゲノム).
      const frame = box(width, height, 0.7723, cipher);
      // There the slot is サイファー's cap; the picks below cover the others'.
      const capped = (width >= 900 && width <= 1100) || (width >= 1280 && width < 1600);
      if (!capped) assert.ok(slot(width) >= frame, `${width}x${height}: ${slot(width)} < ${frame}`);
      for (const density of [1, 2, 3]) {
        const picked = variants.find((image) => image.width >= slot(width) * density) ?? full;
        assert.ok(
          picked === full || picked.width >= frame * density,
          `${source} at ${width}x${height}@${density}: ${picked.width} < ${frame * density}`,
        );
      }
    }
  }

  // A 2x screen still takes a smaller file than the full one.
  const selected = (source, demand) =>
    RIDER_PORTRAIT_IMAGES[source].variants.find(({ width }) => width >= demand)?.width;
  for (const name of ["yuma-20260826", "bell-20260826", "lore", "leddic", "argenome"]) {
    assert.equal(selected(`/civilian-${name}.jpeg`, slot(1440) * 2), 720);
    assert.equal(selected(`/civilian-${name}.jpeg`, slot(1440)), 360);
    assert.equal(selected(`/civilian-${name}.jpeg`, slot(1024) * 3), 720);
  }
  assert.equal(selected("/civilian-cipher.jpeg", slot(1440) * 2), 640);
  for (const width of [1024, 1100]) {
    assert.equal(slot(width), box(width, 768, 0.75, true), "the tablet's slot is its frame");
    assert.equal(selected("/civilian-cipher.jpeg", slot(width) * 3), 640);
  }

  const sheet = readFileSync(new URL("../src/styles-people-plate.css", import.meta.url), "utf8");
  for (const cap of [240, 213, 360, 320]) assert.match(sheet, new RegExp(`--d1-cap: ${cap}px;`));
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
  // The door at the end of the file is the ring's picture: a string of its own
  // sent it twice, and a form without a rider set lost its delivery file.
  const door = readFileSync(
    new URL("../src/components/world/file-end.tsx", import.meta.url),
    "utf8",
  );
  assert.match(door, /\{\.\.\.dossierImage\(src\)\}\s+\{\.\.\.riderPortraitImage\(src\)\}\s+\{\.\.\.given\}/);
  assert.doesNotMatch(door, /\b(?:srcSet|sizes)=/);
});
