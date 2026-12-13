import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  galleryCandidateSizes,
  readGalleryStagePreview,
  rememberGalleryStagePreview,
  resolveGalleryStageArtwork,
} from "../src/components/gallery/gallery-stage-state.ts";

test("rail sizing covers square and 4:3 crops and only offers grid candidates after the first print", () => {
  const wide = galleryCandidateSizes(1536, 1024);
  const tall = galleryCandidateSizes(1024, 1536);
  assert.ok(wide.includes("(max-width: 400px) calc((20vw - 17.6px) * 1.5000)"));
  assert.ok(wide.includes("(max-width: 900px) calc((18.76vw - 13.6px) * 1.1250)"));
  assert.ok(tall.includes("(max-width: 900px) calc((18.76vw - 13.6px) * 1.0000)"));
  // The short two-column layout is only 92–102px wide. At 2.5x a
  // portrait fits the 288w print but a 2:1 cover crop needs the next step.
  const shortRow = /\(max-width: 1020px\) max\(108px, \(6.4vw - 2px\) \* ([\d.]+)\)/;
  const demand = (sizes, w) =>
    2.5 * Math.max(108, (0.064 * w - 2) * Number(sizes.match(shortRow)[1]));
  assert.ok(demand(tall, 1020) <= 288);
  assert.ok(demand(galleryCandidateSizes(2, 1), 901) > 288);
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
