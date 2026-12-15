import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const baseCss = readFileSync(new URL("../src/styles-gallery.css", import.meta.url), "utf8");
const fallbackCss = readFileSync(
  new URL("../src/styles-gallery-image-fallback.css", import.meta.url),
  "utf8",
);

test("standard and full images share a bounded grid track without disabling zoom", () => {
  assert.match(
    fallbackCss,
    /\.gallery-image-canvas\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\);[^}]*grid-template-rows:\s*minmax\(0,\s*1fr\);/,
  );
  assert.match(fallbackCss, /\.gallery-image-canvas img\s*\{[^}]*min-width:\s*0;/);
  assert.match(baseCss, /\.gallery-viewer-stage img\s*\{[^}]*object-fit:\s*contain;/);
  assert.match(
    baseCss,
    /\.gallery-viewer-image\[data-zoomed="true"\] \.gallery-image-canvas\s*\{[^}]*width:\s*200%;[^}]*height:\s*200%;/,
  );
});

test("a broken responsive thumbnail cannot widen its gallery frame to 300px", () => {
  assert.match(
    baseCss,
    /\.gallery-work-frame\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\);/,
  );
});

test("gallery recovery changes only the failed width, retaining other candidates for rotation", async () => {
  const { retryGalleryCandidate } =
    await import("../src/components/gallery/gallery-image-recovery.ts");
  const srcset =
    "/gallery/g08-288.webp 288w, /gallery/g08-480.webp 480w, /gallery/g08-900.webp 900w";
  const failed = {
    complete: true,
    naturalWidth: 0,
    currentSrc: "https://example.invalid/gallery/g08-288.webp",
    srcset,
    src: "/gallery/g08-480.webp",
  };
  const image = { ...failed };
  retryGalleryCandidate(image);
  assert.equal(image.srcset, srcset.replace("288.webp", "288.webp?retry=1"));
  assert.equal(image.src, failed.src);
  for (const state of [
    { complete: false },
    { naturalWidth: 155 },
    { currentSrc: "" },
    { currentSrc: failed.currentSrc + "?retry=1" },
    { currentSrc: failed.currentSrc + "?token=fixture" },
    { currentSrc: failed.currentSrc.replace("g08", "g09") },
  ]) {
    const current = { ...failed, ...state };
    retryGalleryCandidate(current);
    assert.deepEqual(current, { ...failed, ...state });
  }
});
