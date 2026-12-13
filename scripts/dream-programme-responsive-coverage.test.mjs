import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import sharp from "sharp";
import { dossierImage } from "../src/lib/dossier-images.ts";
import { imageRecoverySource } from "../src/lib/image-recovery.ts";
import { DREAM_CHARACTERS, DREAM_POSTERS } from "../src/components/dream-chapter/dream-chapter-data.ts";
import {
  DREAM_CONSOLE_SIZES,
  DREAM_COVER_IMAGE,
  DREAM_PROGRAMME_PRINTS,
  dreamConsoleSizes,
  dreamPosterTab,
  dreamScreeningTab,
  posterImage,
  preparePosterImage,
} from "../src/lib/thumbnail-images.ts";

const file = (path) => fileURLToPath(new URL(`../public${path}`, import.meta.url));

test("every poster on the programme has a compact candidate and its untouched full zoom fallback", () => {
  assert.deepEqual(Object.keys(DREAM_PROGRAMME_PRINTS).sort(), DREAM_POSTERS.map(({ src }) => src).sort());
  for (const { src, width, height } of DREAM_POSTERS) {
    const set = DREAM_PROGRAMME_PRINTS[src];
    const full = set.variants.at(-1);
    assert.equal(full.width, width);
    assert.ok(set.variants[0].width < width, src);
    const consoleImage = posterImage(src, DREAM_CONSOLE_SIZES);
    assert.equal(consoleImage.sizes, dreamConsoleSizes(src, width / height), src);
    assert.ok(consoleImage.sizes.startsWith("(max-width: 560px) calc(100vw - 48px), "), src);
    const warm = {};
    preparePosterImage(warm, src, DREAM_CONSOLE_SIZES);
    assert.equal(warm.srcset, consoleImage.srcSet);
    assert.equal(warm.sizes, consoleImage.sizes);
    assert.equal(warm.src, full.path);
    assert.deepEqual(posterImage(src), { src: full.path, srcSet: full.path });
  }
});

test("console limits follow the contained drawing instead of the letterbox", () => {
  const portrait = DREAM_CONSOLE_SIZES["/dream-chapter-poster-01.jpeg"];
  const wide = DREAM_CONSOLE_SIZES["/dream-chapter-poster-10.jpeg"];
  assert.match(portrait, /max-width: 640px\) min\(84vw, 315px\)/);
  assert.match(portrait, /min\(62svh, 620px\) - 121px\) \* 0.807/);
  assert.match(wide, /min\(62svh, 620px\) - 121px\) \* 1.778/);
  assert.match(wide, /max-height: 560px\) and \(orientation: landscape\) min\(84vw, 694px\)/);
});

test("a short landscape cannot force a wide picture down to its small JPEG", () => {
  for (const [number, cap] of [["08", 293], ["09", 312], ["11", 520], ["12", 390], ["15", 694]]) {
    const sizes = DREAM_CONSOLE_SIZES[`/dream-chapter-poster-${number}.jpeg`];
    assert.equal(sizes, `(max-width: 560px) calc(100vw - 48px), max(72vh, ${cap}px)`);
  }
});

test("programme thumbnails cover the rail, two-column grid and hover at their widest", () => {
  // Inner dimensions from the programme. Press-to-hover overshoots the
  // final 1.06 scale by up to (1.06 - 0.95) × 0.083 during the spring.
  const hover = 1.06 + 0.11 * 0.083;
  const touch = 1 + 0.05 * 0.083;
  const surfaces = [
    [74, 98, hover], [90, 119.06, hover], [90, 119.06, touch],
    [85, 90, hover], [102, 134.85, hover], [102, 134.85, touch],
  ];
  const compactAt2x = surfaces.map(() => 0);
  const noHoverSavings = [];
  for (const [index, { width, height }] of DREAM_POSTERS.entries()) {
    const { sizes } = dreamPosterTab(index, width / height);
    const rules = sizes.split(", ");
    assert.match(rules[0], /max-width: 640px/);
    assert.match(rules[1], /max-width: 980px.*hover: hover.*pointer: fine.*prefers-reduced-motion/);
    assert.match(rules[2], /max-width: 980px/);
    assert.match(rules[3], /min-width: 981px.*min-height: 600px.*orientation: landscape/);
    assert.match(rules[4], /hover: hover.*pointer: fine.*prefers-reduced-motion: no-preference/);
    assert.match(rules[5], /^\d+px$/);
    const slots = rules.map((rule) => Number(rule.match(/(\d+)px$/)[1]));
    if (slots[4] > 192 && slots[5] <= 192) noHoverSavings.push(index + 1);
    for (const [i, [w, h, scale]] of surfaces.entries()) {
      const slot = slots[i];
      assert.ok(slot >= Math.max(w, h * width / height) * scale, `${index}: ${rules[i]}`);
      if (slot * 2 <= 192) compactAt2x[i]++;
    }
  }
  assert.deepEqual(compactAt2x, [6, 0, 5, 6, 0, 0]);
  assert.deepEqual(noHoverSavings, [3, 4, 5, 11]);
});

test("screening thumbnails share the programme assets and account for cover crops", () => {
  for (const [index, { width, height }] of DREAM_POSTERS.entries()) {
    const thumbnail = dreamScreeningTab(index, width / height);
    const stem = `/dream-chapter-poster-thumb-${String(index + 1).padStart(2, "0")}`;
    assert.equal(thumbnail.src, `${stem}.jpeg`);
    const larger = index === 4
      ? "/work-posters/dream-1-384.webp 384w"
      : `${stem}.jpeg ${index === 8 ? 256 : 320}w`;
    const extra = {
      10: ", /gallery/g65-480.webp 480w, /dream-chapter-poster-10-768.webp 768w",
      14: ", /gallery/g49-480.webp 480w, /dream-chapter-poster-14-768.webp 768w",
      15: ", /dream-chapter-poster-thumb-15-768.webp 768w",
    }[index + 1] ?? "";
    assert.equal(thumbnail.srcSet, `${stem}-192.webp 192w, ${larger}${extra}`);
    assert.equal(thumbnail.srcSet, dreamPosterTab(index, width / height).srcSet);
  }

  const portrait = dreamScreeningTab(8, 0.8);
  assert.equal(
    portrait.sizes,
    "(max-height: 520px) and (orientation: landscape) 50px, (max-width: 540px) 50px, 50px",
  );

  const widescreen = dreamScreeningTab(9, 1280 / 720);
  assert.equal(
    widescreen.sizes,
    "(max-height: 520px) and (orientation: landscape) 75px, (max-width: 540px) 100px, 104px",
  );
});

test("the Act I and IV Gallery copies use the very same masters and save bytes at each step", () => {
  const { items } = JSON.parse(readFileSync(file("/gallery/asset-manifest.json"), "utf8"));
  for (const [number, id] of [["10", "g65"], ["14", "g49"]]) {
    const set = DREAM_PROGRAMME_PRINTS[`/dream-chapter-poster-${number}.jpeg`];
    const record = items.find((item) => item.id === id);
    const sha = (path) => createHash("sha256").update(readFileSync(file(path))).digest("hex");
    assert.equal(sha(set.source), record.sourceSha256);
    assert.deepEqual(set.variants.map((step) => step.width), [320, 480, 768, 900, 1280]);
    for (const index of [1, 3]) {
      const { path } = set.variants[index];
      assert.equal(sha(path), record.variants.find((entry) => entry.path === path).sha256);
      assert.ok(statSync(file(path)).size < statSync(file(set.variants[index + 1].path)).size);
    }
  }
});

// Compare the entire print after decoding to avoid format-specific shrink-on-load.
async function reduce(path, width, height) {
  const { data, info } = await sharp(file(path)).removeAlpha().toColourspace("srgb")
    .raw().toBuffer({ resolveWithObject: true });
  return sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } })
    .resize(width, height, { fit: "fill", kernel: "lanczos3" }).raw().toBuffer();
}

function meanError(source, pixels) {
  assert.equal(pixels.length, source.length);
  let delta = 0;
  for (let i = 0; i < source.length; i++) delta += Math.abs(source[i] - pixels[i]);
  return delta / pixels.length;
}

test("wide poster tabs cover a phone at DPR 3 without pulling in the projection file", async () => {
  for (const number of [10, 14, 15]) {
    const { src, width, height } = DREAM_POSTERS[number - 1];
    const tab = dreamPosterTab(number - 1, width / height);
    const print = tab.srcSet.split(", ").at(-1).split(" ");
    assert.ok(parseInt(print[1], 10) >= Math.ceil((76 / 0.76 - 2) * width / height * 1.07) * 3);
    assert.doesNotMatch(tab.srcSet, /-delivery\.webp/);
    assert.ok(meanError(await reduce(src, 48, 48), await reduce(print[0], 48, 48)) < 2);
    assert.ok(statSync(file(print[0])).size < statSync(file(posterImage(src).src)).size);
  }
});

test("poster 05 shares its verified cover print without fetching the larger steps in a tab", async () => {
  const { src, width, height } = DREAM_POSTERS[4];
  const tab = dreamPosterTab(4, width / height);
  const strip = dreamScreeningTab(4, width / height);
  const { variants } = DREAM_PROGRAMME_PRINTS[src];
  const print = variants[0];
  assert.equal(
    createHash("sha256").update(readFileSync(file(print.path))).digest("hex"),
    "4a6b60707b08133370261da1cd9cdcc3959aaab7a0af70cbdb001e3d44101663",
  );
  assert.ok(statSync(file(print.path)).size < statSync(file(strip.src)).size);
  assert.ok(meanError(await reduce(src, 48, 48), await reduce(print.path, 48, 48)) < 2);
  // At 390px and DPR 3 the 140px tab asks for 420px, the 75px strip for 225px.
  // Both stop at 384w. The cover and console keep their own larger steps.
  assert.match(tab.sizes, /^\(max-width: 640px\) 140px,/);
  assert.match(strip.sizes, /\(max-width: 540px\) 75px,/);
  assert.equal(tab.srcSet, strip.srcSet);
  assert.ok(tab.srcSet.endsWith(`${print.path} 384w`));
  assert.deepEqual(variants.map(({ width }) => width), [384, 768, 1088, 1448]);
  assert.equal(DREAM_COVER_IMAGE.srcSet, posterImage(src, DREAM_CONSOLE_SIZES).srcSet);
  assert.equal(posterImage(src).src, variants.at(-1).path);
  const origin = "https://deception.example";
  assert.equal(imageRecoverySource(origin + print.path, origin), `${print.path}?retry=1`);
  assert.equal(strip.src, "/dream-chapter-poster-thumb-05.jpeg");
});

test("the CASE 0 dossier print matches the supplied Ciel art at the reference's widest slot", async () => {
  const { portrait } = DREAM_CHARACTERS.find(({ id }) => id === "ciel");
  const { srcSet } = dossierImage(portrait);
  for (const path of [portrait, srcSet]) {
    const { width, height } = await sharp(file(path)).metadata();
    assert.deepEqual([width, height], [1022, 1539], path);
  }
  // 360px frame minus the 6px padding and 1px border on either side.
  const source = await reduce(portrait, 346);
  assert.ok(meanError(source, await reduce(srcSet, 346)) < 2, srcSet);
});

// A matching aspect ratio is not enough: protect against a different crop, a
// look-alike illustration or an accidental image swap in the shared Gallery.
test("reused Gallery prints keep the composition and colour of the supplied Dream masters", async () => {
  for (const set of Object.values(DREAM_PROGRAMME_PRINTS)) {
    const copies = set.variants.filter(({ path }) => path.startsWith("/gallery/"));
    if (!copies.length) continue;
    const source = await reduce(set.source, 48, 48);
    for (const { path } of copies) {
      assert.ok(meanError(source, await reduce(path, 48, 48)) < 2, path);
    }
  }
});
