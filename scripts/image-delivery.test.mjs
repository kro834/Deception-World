import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import test from "node:test";
import { posterImage, riderArtCandidates, WORLD_BACKDROP_SIZES } from "../src/lib/thumbnail-images.ts";

const readSource = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

const optimizedAssets = [
  // The owner's 2026-10-16 title logo (supplied with alpha) replaces the ice/prism pair.
  ["logo-title-saga-20261016-delivery-640.webp", 90_000],
  ["logo-title-saga-20261016-delivery-960.webp", 160_000],
  ["logo-title-saga-20261016-delivery-1280.webp", 240_000],
  ["logo-title-saga-20261016-delivery-1536.webp", 320_000],
  ["deception-world-poster.webp", 650_000],
  ["deception-world-poster-delivery.webp", 480_000],
  ["character-james-20260829.webp", 100_000],
  ["rider-saga-rexonance-thumbnail-20260827.webp", 160_000],
  ["rider-realm.webp", 160_000],
  ["rider-loa.webp", 160_000],
  ["rider-vandal-thumbnail-20260827.webp", 160_000],
  ["rider-leddic-home.webp", 160_000],
  ["rider-algenome.webp", 160_000],
  ["rider-over-zeztz-thumbnail-20260829.webp", 160_000],
  ["rider-cipher-thumbnail-20260825.webp", 160_000],
  ["character-terra.webp", 180_000],
  ["character-luna.webp", 300_000],
  ["manager-rex-loi.webp", 240_000],
  ["manager-shuza.webp", 270_000],
  ["manager-reemu.webp", 420_000],
  ["manager-zeus-detail.webp", 190_000],
  ["manager-opus.webp", 130_000],
  // The pages that open on one picture, on a phone (build-still-phone-pictures.mjs).
  ["manager-opus-phone.webp", 50_000],
  ["deception-world-poster-delivery-phone.webp", 120_000],
  ["ex-saga-driver-20261204/state-03-rexonance-1280.webp", 100_000],
  ["manager-lejas.webp", 110_000],
  ["manager-lejas-portrait.webp", 110_000],
  // RISING THE WORLD's burning image: the supplied original (wide screens) and
  // the 683 x 1024 cut that compact screens load (rising-art.ts).
  ["rising-burn-rider-20260924.webp", 340_000],
  ["rising-burn-rider-20260924-683.webp", 160_000],
  // The calm (CSS) tier's sprites (scripts/render-rising-calm-sprites.mjs),
  // about 180 KB together: three flame frames, two burn edges and their
  // scorch strips (the front re-forms halfway up), char, smoke.
  ["rising-calm-flame-20260924-1.webp", 22_000],
  ["rising-calm-flame-20260924-2.webp", 22_000],
  ["rising-calm-flame-20260924-3.webp", 22_000],
  ["rising-calm-edge-20260924.webp", 60_000],
  ["rising-calm-edge-20260924-b.webp", 60_000],
  ["rising-calm-scorch-20260924.webp", 14_000],
  ["rising-calm-scorch-20260924-b.webp", 14_000],
  ["rising-calm-char-20260924.webp", 8_000],
  ["rising-calm-smoke-20260924.webp", 14_000],
];

test("critical and rider images ship as bounded, valid WebP assets", () => {
  for (const [name, budget] of optimizedAssets) {
    const asset = new URL(`../public/${name}`, import.meta.url);
    const bytes = readFileSync(asset);
    assert.equal(bytes.subarray(0, 4).toString("ascii"), "RIFF", `${name} must be RIFF`);
    assert.equal(bytes.subarray(8, 12).toString("ascii"), "WEBP", `${name} must be WebP`);
    assert.ok(statSync(asset).size < budget, `${name} should stay below ${budget} bytes`);
  }
});

test("critical images expose explicit priority and responsive delivery hints", () => {
  const indexRoute = readSource("../src/routes/index.tsx");
  const titleSequence = readSource("../src/components/cinematic/title-sequence.tsx");
  const openingHandoff = readSource("../src/components/cinematic/opening-handoff.tsx");
  const worldHome = readSource("../src/components/world/world-home.tsx");
  const entryArtwork = readSource("../src/lib/entry-artwork.ts");
  const riderPage = readSource("../src/components/world/rider-page.tsx");

  const openingLogo = readSource("../src/lib/opening-logo.ts");
  // The first (ice) logo is preloaded with the srcset and sizes its <img> layers use.
  assert.match(indexRoute, /type: "image\/webp",\s*href: OPENING_LOGO_FIRST\.src,\s*imageSrcSet: OPENING_LOGO_FIRST\.srcSet,\s*imageSizes: OPENING_LOGO_SIZES/);
  assert.match(indexRoute, /fetchPriority: "high"/);
  assert.match(openingLogo, /const WIDTHS = \[640, 960, 1280, 1536\] as const;/);
  assert.match(openingLogo, /OPENING_LOGO_FIRST = delivery\("logo-title-saga-20261016"\)/);
  assert.match(openingLogo, /OPENING_LOGO_FINAL = delivery\("logo-title-saga-20261016"\)/);
  assert.match(openingLogo, /OPENING_LOGO_SIZES = "min\(1120px, 92vw, 117vh\)"/);
  assert.match(titleSequence, /srcSet=\{logo\.srcSet\}[\s\S]*?sizes=\{OPENING_LOGO_SIZES\}[\s\S]*?width=\{OPENING_LOGO_WIDTH\}[\s\S]*?height=\{OPENING_LOGO_HEIGHT\}/);
  assert.match(openingHandoff, /DEFAULT_LOGO_SRC = "\/logo-title-saga-20261016-delivery-1536\.webp"/);
  assert.match(entryArtwork, /WORLD_ENTER_ASSETS = \[[\s\S]*?"\/deception-world-poster-delivery\.webp"/);
  assert.match(worldHome, /src=\{r\.img\}\s*\{\.\.\.riderArtCandidates\(r\.img\)\}/);
  assert.deepEqual(riderArtCandidates("/rider-over-zeztz-thumbnail-20260829.jpg"), {
    srcSet: "/rider-over-zeztz-thumbnail-20260829-400.webp 400w, /rider-over-zeztz-thumbnail-20260829.webp 720w",
    sizes: "(max-width: 560px) max(380px, 94vw), 100vw",
  });
  assert.match(worldHome, /className="finale-backdrop" aria-hidden="true">\s*<img\s+\{\.\.\.posterImage\(WORLD_ENTER_ASSETS\[0\], WORLD_FINALE_SIZES\)\}\s+alt=""\s+width=\{1024\}\s+height=\{1536\}\s+loading="lazy"/);
  assert.match(riderPage, /rider\.id === "over-zeztz"\s*\?\s*"\/character-james-20260829\.webp"/);
});

test("the supplied logos are preserved and their alpha-keyed files serve every opening layer", () => {
  const september = readFileSync(new URL("../public/logo-title-20260915.png", import.meta.url));
  assert.equal(
    createHash("sha256").update(september).digest("hex"),
    "62717decd5513c51604d747a0f7544aa5170b903d0bdb1f15654e73190715e39",
    "Keep the exact supplied September artwork",
  );
  // The 2026-09-24 pair, exactly as supplied (glow on black, 1536x1024): the
  // delivery files are keyed from them by scripts/build-opening-logos.mjs.
  for (const [name, hash] of [
    ["logo-title-ice-20260924.webp", "8ab44b33f62ad3790a962d6fadac66c2b0de2d88e566a53cd6b527f6ffaef3a0"],
    ["logo-title-prism-20260924.webp", "0a290bbaf2a56180d67c94ab54e04fb9ef4acf43e69fe3929b6b982e9ef75b9b"],
  ]) {
    const original = readFileSync(new URL(`../public/${name}`, import.meta.url));
    assert.equal(createHash("sha256").update(original).digest("hex"), hash, `Keep ${name} as supplied`);
  }
  // Delivery files carry alpha (VP8X with the alpha flag): no black matte.
  for (const width of [640, 960, 1280, 1536]) {
    for (const stem of ["logo-title-saga-20261016"]) {
      const bytes = readFileSync(new URL(`../public/${stem}-delivery-${width}.webp`, import.meta.url));
      assert.equal(bytes.subarray(12, 16).toString("ascii"), "VP8X", `${stem} ${width}`);
      assert.ok((bytes[20] & 0x10) !== 0, `${stem}-delivery-${width} must have alpha`);
      assert.equal(bytes.readUIntLE(24, 3) + 1, width);
    }
  }
  const titleSequence = readSource("../src/components/cinematic/title-sequence.tsx");
  const css = readSource("../src/styles.css");
  assert.equal(titleSequence.match(/<LogoLayer\s+logo=\{OPENING_LOGO_FIRST\}/g)?.length, 5);
  assert.equal(titleSequence.match(/<LogoLayer\s+logo=\{OPENING_LOGO_FINAL\}/g)?.length, 3);
  assert.equal(css.match(/mask-image: var\(--cine-logo-mask, linear-gradient\(transparent, transparent\)\)/g)?.length, 2);
  for (const path of ["../src/routes/index.tsx", "../src/components/cinematic/title-sequence.tsx", "../src/components/cinematic/opening-handoff.tsx", "../src/styles.css", "../src/lib/opening-logo.ts"]) {
    assert.doesNotMatch(readSource(path), /["'(]\/logo-title(?:-20260915)?\.(?:webp|jpg|png)["')]/, `${path} must not load a boxed logo`);
  }
});

test("World preload matches its frame and the transition warmup matches the full-screen print", () => {
  const route = readSource("../src/routes/world.tsx");
  const home = readSource("../src/components/world/world-home.tsx");
  assert.match(route, /posterImage\(WORLD_ENTER_ASSETS\[0\]\)/);
  const loader = readSource("../src/lib/asset-loader.ts");
  const headAssets = readSource("../src/lib/entry-artwork.ts");
  assert.match(route, /import \{ WORLD_ENTER_ASSETS \} from "@\/lib\/entry-artwork";/);
  assert.match(loader, /import \{ [^}]*WORLD_ENTER_ASSETS [^}]*\} from "\.\/entry-artwork\.ts";/);
  assert.match(headAssets, /WORLD_ENTER_ASSETS = \["\/deception-world-poster-delivery\.webp"\]/);
  const cover = readSource("../src/components/cinematic/opening-handoff.tsx");
  const title = readSource("../src/components/cinematic/title-sequence.tsx");
  assert.match(loader, /url === WORLD_ENTER_ASSETS\[0\]\) return posterImage\(url, WORLD_BACKDROP_SIZES\)/);
  assert.match(cover, /const WORLD_ART = "\/deception-world-poster-delivery\.webp"/);
  assert.match(cover, /\{\.\.\.posterImage\(WORLD_ART, WORLD_BACKDROP_SIZES\)\}/);
  assert.match(title, /warmedSource\(WORLD_ENTER_ASSETS\[0\]\)/);
  const master = "/deception-world-poster-delivery.webp";
  const frame = posterImage(master);
  const backdrop = posterImage(master, WORLD_BACKDROP_SIZES);
  assert.equal(backdrop.src, frame.src);
  assert.equal(backdrop.srcSet, frame.srcSet);
  assert.equal(backdrop.sizes, WORLD_BACKDROP_SIZES);
  // The print is the first screen itself: a window wide when upright, a window high when level.
  assert.match(frame.sizes, /\(orientation: portrait\) 100vw, calc\(min\(67svh, 67vh\) - 42px\)$/);
  assert.notEqual(frame.sizes, backdrop.sizes, "a full-screen dive cannot inherit the small phone frame height");
  assert.match(route, /href: poster\.src/);
  assert.match(route, /imageSrcSet: poster\.srcSet/);
  assert.match(route, /imageSizes: poster\.sizes/);
  const frames = readSource("../src/components/artwork-stage/use-decoded-artwork-frames.ts");
  assert.match(home, /posterFrames,?[\s\S]*?= useDecodedArtworkFrames\(\);/);
  assert.match(frames, /useDecodedArtworkFrames\(followExitAnimation = false, initialIndex = 0\)/);
  assert.match(frames, /current: \{ index: initialIndex, key: 0 \}/);
  assert.match(home, /const POSTERS = \[\s*\{\s*src: "\/deception-world-poster-delivery\.webp"/);
  assert.match(
    home,
    /\[posterFrames.previous, posterFrames.current, posterFrames.pending\]\.map[\s\S]*?const art = POSTERS\[frame.index\][\s\S]*?\{\.\.\.worldPosterImage\(art.src, frame.retryAt\)\}/,
  );
  assert.match(
    home,
    /function worldPosterImage\([^)]*\)\s*\{\s*const delivery = posterImage\(source\);\s*if \(!retryAt\) return delivery;/,
    "normal frames use the same delivery attributes as the preload",
  );
  assert.doesNotMatch(home, /["']\/deception-world-poster\.webp["']/);
  // The below-the-fold rider starts lazily; an explicit rail change stays eager.
  const riderPanel = home.slice(home.indexOf('<div className="rider-visual fit-cover">'));
  assert.match(riderPanel, /loading=\{i === riderTab && previousRiderTab !== null \? "eager" : "lazy"\}/);
  assert.match(riderPanel, /fetchPriority=\{i === riderTab \? "auto" : "low"\}/);
  const original = statSync(new URL("../public/deception-world-poster.webp", import.meta.url)).size;
  const delivery = statSync(new URL("../public/deception-world-poster-delivery.webp", import.meta.url)).size;
  assert.ok(delivery < original * 0.85);
});

test("the user supplied Over Zeztz JPEG remains available as the canonical fallback", () => {
  const source = new URL(
    "../public/rider-over-zeztz-thumbnail-20260829.jpg",
    import.meta.url,
  );
  assert.ok(statSync(source).size > 100_000);
  assert.equal(readFileSync(source).subarray(0, 3).toString("hex"), "ffd8ff");
});
