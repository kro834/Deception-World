import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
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

test("reduced motion exposes the zoom geometry immediately for the first arrow key", () => {
  // A short transition-duration still animates the default 'all' for one
  // frame. Both the mat padding and canvas size must switch on the first paint.
  const reduced = baseCss.match(/@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\n\}/)?.[0];
  assert.ok(reduced);
  assert.match(
    reduced,
    /\.gallery-image-viewport,\s*\.gallery-image-canvas\s*\{[^}]*transition-property:\s*none;/,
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

for (const signal of ["online", "pageshow", "focus", "visibilitychange"]) {
  test(`offline gallery images recover on ${signal} without reviving filtered cards`, async (t) => {
    const { recoverGalleryThumbnails, recoverGalleryPrint } =
      await import("../src/components/gallery/gallery-image-recovery.ts");
    const page = new EventTarget();
    const doc = Object.assign(new EventTarget(), { hidden: false });
    const network = { onLine: false };
    for (const [key, value] of Object.entries({ window: page, navigator: network, document: doc })) {
      const old = Object.getOwnPropertyDescriptor(globalThis, key);
      Object.defineProperty(globalThis, key, { configurable: true, value });
      t.after(() => {
        if (old) Object.defineProperty(globalThis, key, old);
        else delete globalThis[key];
      });
    }
    const reconnect = () => (signal === "visibilitychange" ? doc : page).dispatchEvent(new Event(signal));
    const picture = (id) => ({
      complete: true,
      naturalWidth: 0,
      currentSrc: `https://example.org/gallery/${id}-288.webp`,
      srcset: `/gallery/${id}-288.webp 288w, /gallery/${id}-480.webp 480w`,
    });
    for (const watch of [recoverGalleryThumbnails, recoverGalleryPrint]) {
      const removed = picture("g08");
      const current = picture("g09");
      let images = [removed, current];
      const root = Object.assign(new EventTarget(), { querySelectorAll: () => images });
      const stop = watch(root);
      images = [current];
      if (signal !== "online") reconnect();
      assert.doesNotMatch(current.srcset, /retry/);
      network.onLine = true;
      reconnect();
      assert.equal(current.srcset, "/gallery/g09-288.webp?retry=1 288w, /gallery/g09-480.webp 480w");
      assert.doesNotMatch(removed.srcset, /retry/);
      images = [removed];
      reconnect();
      assert.doesNotMatch(removed.srcset, /retry/, "a successful recovery retires every listener");
      stop();

      network.onLine = false;
      watch(root)();
      network.onLine = true;
      reconnect();
      assert.doesNotMatch(removed.srcset, /retry/, "an unmounted gallery never retries");
      for (const name of ["online", "pageshow", "focus"])
        assert.equal(getEventListeners(page, name).length, 0);
      assert.equal(getEventListeners(doc, "visibilitychange").length, 0);
      network.onLine = false;
    }
  });
}
