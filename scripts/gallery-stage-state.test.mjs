import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  galleryCandidateSizes,
  readGalleryStagePreview,
  rememberGalleryStagePreview,
  resolveGalleryStageArtwork,
} from "../src/components/gallery/gallery-stage-state.ts";

test("rail sizing covers horizontal and vertical crops and only offers grid candidates after the first print", () => {
  // The thumbnail layout sets the source-width demand for a cropped image.
  const wide = galleryCandidateSizes(1536, 1024);
  const tall = galleryCandidateSizes(1024, 1536);
  assert.match(wide, /\(max-width: 900px\) max\(72px, \(min\(600px, 100vw - clamp\(24px, 6vw, 112px\)\) - 34px\) \/ 5 \* 1\.2000\)/);
  assert.match(tall, /\(max-width: 900px\) max\(32px, .* \/ 5 \* 1\.0000\)/);
  // On the narrow end of the vertical rail a 2.5x portrait can use 288w,
  // while an extreme landscape needs a wider source for the crop.
  const vertical = /, max\(([\d.]+)px, \(clamp\(102px, 10vw, 144px\) - 6px\) \* ([\d.]+)\)$/;
  const demand = (sizes, w) => {
    const [, minimum, scale] = sizes.match(vertical);
    return 2.5 * Math.max(Number(minimum), (Math.max(102, w * 0.1) - 6) * Number(scale));
  };
  assert.ok(demand(tall, 1020) <= 288);
  // At 901px, the new 96 × 48 slot is an exact 2:1 match. It needs
  // 240 physical pixels at this density, with no extra crop.
  assert.equal(demand(galleryCandidateSizes(2, 1), 901), 240);
  assert.ok(demand(galleryCandidateSizes(3, 1), 901) > 288);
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
