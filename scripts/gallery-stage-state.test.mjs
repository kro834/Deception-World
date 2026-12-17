import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  galleryCandidateSizes,
  readGalleryStagePreview,
  rememberGalleryStagePreview,
  resolveGalleryStageArtwork,
} from "../src/components/gallery/gallery-stage-state.ts";
import { galleryStageSizes } from "../src/components/gallery/gallery-image-delivery.ts";

/** Read a `sizes` list at a viewport, as the browser does. */
function readSizes(sizes, width, height) {
  const entries = [];
  let depth = 0;
  let from = 0;
  for (let at = 0; at <= sizes.length; at++) {
    if (sizes[at] === "(") depth++;
    else if (sizes[at] === ")") depth--;
    else if ((sizes[at] === "," && !depth) || at === sizes.length) {
      entries.push(sizes.slice(from, at).trim());
      from = at + 1;
    }
  }
  for (const entry of entries) {
    const [, limit, length] = entry.match(/^(?:\(max-width: (\d+)px\) )?([^]+)$/);
    if (limit && width > Number(limit)) continue;
    const unit = { px: 1, vw: width / 100, svh: height / 100 };
    return Function(
      `"use strict"; return ${length
        .replace(/([\d.]+)(px|vw|svh)/g, (_, value, name) => String(value * unit[name]))
        .replace(/\bcalc\(/g, "(")
        .replace(/\b(min|max)\(/g, "Math.$1(")}`,
    )();
  }
}

// The stage and its filmstrip as styles-gallery-wall.css lays them out. The
// shell is the page's own measure at each width.
const shell = (w) => (w <= 400 ? w - 32 : w <= 700 ? w - 40 : w <= 1020 ? Math.min(w - 56, 900) : Math.min(w - 80, 1320));
const desktopWindow = (h) => Math.max(360, Math.min(0.62 * h, h - 304, 680));
const VIEWPORTS = [
  [320, 568], [375, 667], [390, 844], [430, 932], [540, 900], [541, 900], [700, 900], [820, 1180],
  [844, 390], [1020, 800], [1024, 768], [1099, 900], [1100, 800], [1280, 720], [1440, 900], [1920, 1200],
];
const SHAPES = [[1024, 1536], [1080, 1920], [1200, 1200], [1536, 1024], [1920, 1080], [2000, 1000]];

test("the stage asks for exactly the width its print is shown at", () => {
  for (const [w, h] of VIEWPORTS)
    for (const [width, height] of SHAPES) {
      const ratio = width / height;
      const painted =
        w <= 540
          ? Math.min(w, 0.76 * h * ratio)
          : w <= 1099
            ? Math.min(shell(w), 0.68 * h * ratio)
            : Math.min(shell(w) - 144, desktopWindow(h) * ratio);
      const asked = readSizes(galleryStageSizes(width, height), w, h);
      assert.ok(Math.abs(asked - painted) < 0.5, `${w}x${h} ${width}x${height}: ${asked} for ${painted}`);
    }
});

test("rail sizing covers every cropped tile and only offers grid candidates after the first print", () => {
  for (const [w, h] of VIEWPORTS)
    for (const [width, height] of SHAPES) {
      const ratio = width / height;
      const gap = Math.min(10, Math.max(6, w / 100));
      const tile = w <= 1099 ? (shell(w) - 4 * gap) / 5 : 132;
      const tall = w <= 540 ? tile : w <= 1099 ? tile * 0.75 : (desktopWindow(h) - 32) / 5 - 20;
      const needed = Math.max(tile, tall * ratio);
      const asked = readSizes(galleryCandidateSizes(width, height), w, h);
      assert.ok(asked >= needed - 0.5, `${w}x${h} ${width}x${height}: ${asked} covers ${needed}`);
      assert.ok(asked <= Math.max(tile * 1.12, 110 * ratio + 1, needed * 1.12), `${w}x${h}: ${asked} for ${needed}`);
    }
  const page = readFileSync(
    new URL("../src/components/gallery/gallery-page.tsx", import.meta.url),
    "utf8",
  );
  const rail = page.slice(
    page.indexOf('className="gallery-stage-candidates"'),
    page.indexOf("renderArtwork="),
  );
  assert.match(rail, /srcSet=\{firstPrintSettled \? item\.srcSet : undefined\}/);
  assert.match(rail, /src=\{firstPrintSettled \? item\.preview : undefined\}/);
  assert.match(rail, /currentTarget\.removeAttribute\("srcset"\)/);
  assert.doesNotMatch(rail, /fullSrcSet|item\.full/);
});

test("the stage tracks a signed post original independently of its responsive candidates", () => {
  const page = readFileSync(
    new URL("../src/components/gallery/gallery-page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(
    page,
    /src: featured\.category === "community" \? featured\.full : featured\.medium,\s+srcSet: featured\.fullSrcSet \?\? featured\.srcSet,/,
  );
  assert.match(
    page,
    /print\.category === "community" \? \(\s*<GalleryCommunityImage\s+work=\{print\}\s+responsive/,
  );
});

test("stage preview respects saved choice after hydration and never becomes a personal preference", () => {
  const works = [{ id: "default" }, { id: "saved" }, { id: "preview" }];
  assert.equal(resolveGalleryStageArtwork(works, null, null, works[0]), works[0]);
  assert.equal(resolveGalleryStageArtwork(works, null, "saved", works[0]), works[1]);
  rememberGalleryStagePreview("entry-a", "preview");
  assert.equal(
    resolveGalleryStageArtwork(works, readGalleryStagePreview("entry-a"), "saved", works[0]),
    works[2],
  );
  assert.equal(readGalleryStagePreview("entry-b"), null);
  rememberGalleryStagePreview("entry-a", null);
  assert.equal(
    resolveGalleryStageArtwork(works, readGalleryStagePreview("entry-a"), "saved", works[0]),
    works[1],
  );
});
test("pending or removed previews preserve saved fallback and resolve when community artwork arrives", () => {
  const fallback = { id: "default" },
    saved = { id: "saved" },
    community = { id: "post-pending" };
  rememberGalleryStagePreview("entry-return", community.id);
  assert.equal(
    resolveGalleryStageArtwork(
      [fallback, saved],
      readGalleryStagePreview("entry-return"),
      saved.id,
      fallback,
    ),
    saved,
  );
  assert.equal(
    resolveGalleryStageArtwork(
      [fallback, saved, community],
      readGalleryStagePreview("entry-return"),
      saved.id,
      fallback,
    ),
    community,
  );
  assert.equal(
    resolveGalleryStageArtwork([fallback], "removed", "also-removed", fallback),
    fallback,
  );
});
