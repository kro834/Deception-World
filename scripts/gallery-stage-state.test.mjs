import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  confirmGalleryStagePreview,
  copyGalleryStagePreview,
  galleryCandidateSizes,
  readGalleryStagePreview,
  rememberGalleryStagePreview,
  resolveGalleryStageArtwork,
} from "../src/components/gallery/gallery-stage-state.ts";

test("thumbnail slots account for cover crops and only load candidates after the first print", () => {
  for (const [width, height, scale, floor] of [
    [1536, 1024, "1.1250", 66], [1024, 1536, "1.0000", 30],
    [2, 1, "1.5000", 88], [3, 1, "2.2500", 132],
  ]) {
    assert.equal(galleryCandidateSizes(width, height),
      `(max-width: 700px) max(${floor}px, (100vw - 64px) / 5 * ${scale}), max(${floor}px, (min(704px, 100vw - 56px) - 40px) / 5 * ${scale})`);
  }
  const sheet = readFileSync(new URL("../src/styles-gallery-stage.css", import.meta.url), "utf8");
  assert.match(sheet, /\.gallery-stage-candidates > button \{\s*width: 100%;\s*min-height: 44px;\s*aspect-ratio: 4 \/ 3;/);
  assert.match(sheet, /\.gallery-stage-candidates \{\s*display: grid;\s*grid-template-columns: repeat\(5, minmax\(0, 1fr\)\);\s*gap: 10px;/);
  assert.match(sheet, /@media \(max-width: 700px\)[\s\S]*\.gallery-stage-candidates \{ gap: 6px;/);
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


test("only confirmation of a failed save or reset retires that entry's temporary print", () => {
  for (const target of ["g01", null]) {
    const print = target ?? "g03";
    rememberGalleryStagePreview("original", print, target);
    copyGalleryStagePreview("original", "other-entry");
    assert.equal(confirmGalleryStagePreview("original", "g08"), false);
    assert.equal(readGalleryStagePreview("original"), print);
    assert.equal(confirmGalleryStagePreview("original", target), true);
    assert.equal(readGalleryStagePreview("original"), null);
    assert.equal(readGalleryStagePreview("other-entry"), print);
    rememberGalleryStagePreview("other-entry", print);
    assert.equal(confirmGalleryStagePreview("other-entry", target), false);
    assert.equal(readGalleryStagePreview("other-entry"), print);
    rememberGalleryStagePreview("other-entry", null);
  }
});
