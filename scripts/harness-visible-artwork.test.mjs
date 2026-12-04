import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { settleVisibleArtwork } from "./harness/settle-visible-artwork.mjs";

const rect = { left: 0, top: 0, right: 40, bottom: 80, width: 40, height: 80 };
function picture(src = "", width = 0) {
  return {
    currentSrc: src,
    naturalWidth: width,
    complete: true,
    getBoundingClientRect: () => rect,
    async decode() {
      if (!this.naturalWidth) throw new Error("No decoded pixels");
    },
  };
}
function measure(images, timeoutMs = 1000) {
  return runInNewContext(`(${settleVisibleArtwork.toString()})(timeoutMs)`, {
    document: { images, fonts: { ready: Promise.resolve() } },
    innerWidth: 390,
    innerHeight: 844,
    performance,
    setTimeout,
    clearTimeout,
    timeoutMs,
  });
}

test("a source assigned at hydration can settle after the empty SSR image reports complete", async () => {
  const img = picture();
  const result = measure([img]);
  setTimeout(() => Object.assign(img, { currentSrc: "/poster.webp", naturalWidth: 600 }), 15);
  const observed = await result;
  assert.equal(observed.visibleImagesSettled, true);
  assert.equal(observed.visibleImageFailures, 0);
  assert.equal(observed.visibleImagesAwaitingSource, 0);
});

test("measurement follows the live image when the old DOM is replaced during decode", async () => {
  const previous = picture("/first.webp", 120);
  const images = [previous];
  let nextDecoded = false;
  previous.decode = async () => {
    const next = picture("/second.webp", 240);
    next.decode = async () => {
      nextDecoded = true;
    };
    images[0] = next;
  };
  assert.equal((await measure(images)).visibleImagesSettled, true);
  assert.equal(nextDecoded, true);
});

test("a failed image over a fallback still fails the visual gate", async () => {
  const result = await measure([picture("/missing.webp")]);
  assert.equal(result.visibleImagesSettled, false);
  assert.equal(result.visibleImageFailures, 1);
  assert.equal(result.visibleImagesAwaitingSource, 0);
});

test("an image whose URL never arrives expires separately from a failed request", async () => {
  const result = await measure([picture()], 20);
  assert.equal(result.visibleImagesSettled, false);
  assert.equal(result.visibleImageFailures, 0);
  assert.equal(result.visibleImagesAwaitingSource, 1);
});
