import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import sharp from "sharp";
import { dossierImage, dossierImageSources } from "../src/lib/dossier-images.ts";
import { recordImage } from "../src/lib/record-images.ts";
import { FORM_RECORD_IMAGES } from "../src/lib/record-form-images.ts";
import {
  EPISODE_THUMBNAILS,
  LAUNCHER_TILE_IMAGES,
  briefStageArt,
  launcherTile,
  posterImage,
} from "../src/lib/thumbnail-images.ts";

const asset = (path) => fileURLToPath(new URL(`../public${path}`, import.meta.url));
const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("launcher delivery files match the declared 240/400 pixel candidates", async () => {
  // 17 since 2026-11-30: シエル's tile left with his page.
  assert.equal(Object.keys(LAUNCHER_TILE_IMAGES).length, 17);
  for (const [route, set] of Object.entries(LAUNCHER_TILE_IMAGES)) {
    assert.equal(launcherTile(route), set.variants[0].path);
    const original = await sharp(asset(set.source)).metadata();
    for (const candidate of set.variants) {
      const image = await sharp(asset(candidate.path)).metadata();
      assert.equal(image.width, candidate.width, candidate.path);
      assert.ok(image.width <= original.width, route);
      assert.equal(image.format, "webp");
    }
    assert.deepEqual(
      set.variants.map((image) => image.width),
      route.startsWith("/riders/") ? [240, 400] : [240],
    );
  }
  assert.equal(launcherTile(null), undefined);
  assert.equal(launcherTile("/characters/not-supplied"), undefined);
  assert.equal(launcherTile("/characters/ciel"), undefined);
});

test("JPEG delivery preserves source resolution and canonical fallback files", async () => {
  for (const path of dossierImageSources) {
    const delivery = dossierImage(path).srcSet;
    assert.match(delivery, /-delivery\.webp$/);
    const original = await sharp(asset(path)).metadata();
    const image = await sharp(asset(delivery)).metadata();
    assert.equal(image.width, original.width, path);
    assert.equal(image.height, original.height, path);
    assert.equal(image.format, "webp");
    assert.ok(statSync(asset(path)).size > 0, "retain supplied original");
  }
  assert.match(dossierImage("/civilian-naikami-chigiri.jpeg").srcSet, /360w, .*720w, .*1050w$/);
  assert.ok(dossierImage("/civilian-naikami-chigiri.jpeg").sizes);
  // The full James record stays separate from the compact rider portrait.
  assert.deepEqual(dossierImage("/character-james-20260829.webp"), {});
});

test("World delivers proportional image candidates for direct visits and the opening", async () => {
  const master = "/deception-world-poster-delivery.webp";
  const fresh = posterImage(master);
  assert.equal(fresh.src, "/deception-world-poster-delivery-640.webp");
  assert.match(fresh.srcSet, /640w, .*720w, .*1024w$/);
  const original = await sharp(asset(master)).metadata();
  for (const width of [640, 720]) {
    const path = `/deception-world-poster-delivery-${width}.webp`;
    const image = await sharp(asset(path)).metadata();
    assert.equal(image.width, width);
    assert.ok(Math.abs(image.height / image.width - original.height / original.width) < 0.002);
    assert.ok(statSync(asset(path)).size < statSync(asset(master)).size * 0.55);
  }
  assert.deepEqual(posterImage("/poster-card-03.jpeg"), {
    src: "/poster-card-03-delivery.webp",
    srcSet: "/poster-card-03-delivery.webp",
  });
});

test("reading cards use real form pixels, never upscaled archive chips", async () => {
  assert.equal(Object.keys(FORM_RECORD_IMAGES).length, 26);
  for (const [key, set] of Object.entries(FORM_RECORD_IMAGES)) {
    const original = await sharp(asset(set.source)).metadata();
    const reading = recordImage(`/archive-media/thumbs/${key}.webp`);
    assert.equal(reading.src, set.variants[0].path, key);
    assert.ok(reading.sizes);
    for (const candidate of set.variants) {
      const info = await sharp(asset(candidate.path)).metadata();
      assert.equal(info.width, candidate.width, key);
      assert.ok(candidate.width <= original.width, `do not invent detail: ${key}`);
      assert.ok(!candidate.path.includes("/thumbs/"), key);
    }
    if (original.width <= 480) assert.equal(reading.src, set.source);
  }
});

test("initial pickup art is lazy; explicit pickup opening retains its priority", () => {
  const component = source("src/components/world/manager-stub.tsx");
  const figure = component.slice(
    component.indexOf('className="form-pickup-visual"'),
    component.indexOf('className="form-pickup-copy"'),
  );
  assert.match(figure, /loading="lazy"/);
  assert.match(figure, /fetchPriority="auto"/);
  assert.match(component, /fetchPriority="high"/);
});

test("World reading-stage motion is finite and paused by all rendering guards", () => {
  const css = source("src/styles-world-reading.css");
  for (const guard of [
    'data-world-effects="economy"',
    "data-loading",
    "data-route-cover",
    "data-dialog-open",
  ])
    assert.ok(css.replace(/\s+/g, "").includes(`:not([${guard}])`));
  // Owner 2026-12-17 (O5): the menu's guard sits on the animated still itself.
  assert.match(css, /> \.is-current:not\(\[inert\], \[inert\] \*\) \{\s*animation: sw-brief-art-in/);
  assert.match(css, /prefers-reduced-motion: no-preference/);
  assert.match(css, /animation: sw-brief-art-in 360ms ease-out both/);
  assert.doesNotMatch(css, /infinite|backdrop-filter/);
});

test("the World brief's art stage offers every step of its stills", async () => {
  // The stage is min(65vh, 680px) tall and crops with cover: EP2's landscape
  // still is 780-907 px wide there, more than its 900 px step holds at DPR 2.
  const component = source("src/components/world/world-brief-art.tsx");
  const stills = [...component.matchAll(/briefStageArt\("([^"]+)", (\d+) \/ (\d+)\)/g)];
  assert.deepEqual(
    stills.map(([, path]) => path),
    [
      "/episode-01-hide-and-seek.jpeg",
      "/episode-02-legends.jpeg",
      "/episode-03-deception-world.jpeg",
    ],
  );
  assert.equal(component.match(/\{\.\.\.ART\[art\.(?:current|previous)\]\}/g)?.length, 2);
  for (const [, path, width, height] of stills) {
    const art = briefStageArt(path, width / height);
    const set = EPISODE_THUMBNAILS[path];
    assert.equal(art.src, set.variants[1].path, "src stays the 900 px step");
    assert.equal(art.srcSet.split(", ").length, set.variants.length);
    assert.match(art.sizes, /calc\(min\(65vh, 680px\) \* [\d.]+\)/);
    const full = await sharp(asset(set.variants.at(-1).path)).metadata();
    assert.equal(full.width, set.variants.at(-1).width);
    assert.ok(Math.abs(full.width / full.height - width / height) < 0.002, path);
  }
});

test("the World portrait is height-limited in the phone frame, while the dive and finale keep their own slot", async () => {
  const master = "/deception-world-poster-delivery.webp";
  const { preparePosterImage, WORLD_BACKDROP_SIZES } = await import("../src/lib/thumbnail-images.ts");
  const stage = posterImage(master);
  const warm = {};
  preparePosterImage(warm, master);
  assert.equal(warm.sizes, stage.sizes);
  assert.equal(warm.srcset, stage.srcSet);
  assert.match(stage.sizes, /\(max-width: 719px\) and \(orientation: portrait\) clamp\(144px, calc\(min\(26svh, 26vh\) - 34px\), 233px\)/);
  assert.match(stage.sizes, /\(max-height: 540px\) and \(orientation: landscape\) clamp\(114px, calc\(min\(36svh, 36vh\) - 6px\), 186px\)/);
  const css = source("src/styles-world-artwork-stage.css");
  assert.match(css, /--stage-art-height: clamp\(224px, calc\(39svh - 42px\), 358px\)/);
  assert.match(css, /--stage-art-height: clamp\(180px, 54svh, 288px\)/);
  assert.match(WORLD_BACKDROP_SIZES, /min\(78vw, 440px\)/);
  assert.ok(stage.sizes.endsWith(WORLD_BACKDROP_SIZES));
  const large = posterImage(master, WORLD_BACKDROP_SIZES);
  assert.equal(large.sizes, WORLD_BACKDROP_SIZES);
  assert.equal(large.srcSet, stage.srcSet);
  assert.match(source("src/components/cinematic/opening-handoff.tsx"), /posterImage\(WORLD_ART, WORLD_BACKDROP_SIZES\)/);
  assert.match(source("src/lib/asset-loader.ts"), /url === WORLD_ENTER_ASSETS\[0\]\) return posterImage\(url, WORLD_BACKDROP_SIZES\)/);
  assert.match(source("src/components/world/world-home.tsx"), /posterImage\(WORLD_ENTER_ASSETS\[0\], WORLD_BACKDROP_SIZES\)/);
});
