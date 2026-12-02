import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  TELOBOROS_ENTRY_ART,
  TELOBOROS_ENTRY_BIT,
  waitForTeloborosEntryArt,
} from "../src/lib/teloboros-entry.ts";

class DeferredImage extends EventTarget {
  complete = false;
  naturalWidth = 0;
  src = "";
  decoding = "";
}

test("a slow Max image keeps the entry in preparation until it loads", async () => {
  const image = new DeferredImage();
  const controller = new AbortController();
  let settled = false;
  const ready = waitForTeloborosEntryArt(image, "/teloboros-saga/armor-small.webp", controller.signal)
    .then((value) => {
      settled = true;
      return value;
    });
  await Promise.resolve();
  assert.equal(settled, false);
  assert.equal(image.src, "/teloboros-saga/armor-small.webp");
  image.complete = true;
  image.naturalWidth = 440;
  image.dispatchEvent(new Event("load"));
  assert.equal(await ready, true);
});

test("a cancelled or failed image never starts the armor sequence", async () => {
  const cancelled = new AbortController();
  const abortedImage = new DeferredImage();
  const pending = waitForTeloborosEntryArt(abortedImage, "/teloboros-saga/armor-small.webp", cancelled.signal);
  cancelled.abort();
  assert.equal(await pending, false);

  const failedImage = new DeferredImage();
  const failed = waitForTeloborosEntryArt(failedImage, "/teloboros-saga/armor-small.webp", new AbortController().signal);
  failedImage.dispatchEvent(new Event("error"));
  assert.equal(await failed, false);
});

test("a cached image and its load event share one decode; cancellation releases the pending wait", async () => {
  const image = new DeferredImage();
  const controller = new AbortController();
  let decodes = 0;
  let release;
  image.complete = true;
  image.naturalWidth = 112;
  image.decode = () => {
    decodes += 1;
    return new Promise((resolve) => { release = resolve; });
  };
  const pending = waitForTeloborosEntryArt(image, TELOBOROS_ENTRY_BIT, controller.signal);
  image.dispatchEvent(new Event("load"));
  await Promise.resolve();
  assert.equal(decodes, 1);
  controller.abort();
  assert.equal(await pending, false);
  release();
});

test("an image that loaded still reports a decode failure", async () => {
  const image = new DeferredImage();
  image.complete = true;
  image.naturalWidth = 480;
  image.decode = () => { throw new Error("decode failed"); };
  assert.equal(
    await waitForTeloborosEntryArt(image, TELOBOROS_ENTRY_ART, new AbortController().signal),
    false,
  );
});

test("the route is assigned to the single shared gate", () => {
  const gate = readFileSync(new URL("../src/components/load-gate.tsx", import.meta.url), "utf8");
  assert.match(gate, /"\/teloboros-saga": "teloboros"/);
  assert.match(gate, /teloborosPlayback = createEntryPlayback\(\)/);
  assert.match(gate, /await clock\.wait\(teloborosPlayback\.promise\)/);
});

test("the entry renderer and stylesheet are loaded on demand", () => {
  const gate = readFileSync(new URL("../src/components/load-gate.tsx", import.meta.url), "utf8");
  const style = readFileSync(new URL("../src/components/teloboros-saga/teloboros-entry-style.ts", import.meta.url), "utf8");
  assert.match(gate, /\(\) => import\("@\/components\/teloboros-saga\/teloboros-entry-sequence"\)/);
  assert.doesNotMatch(gate, /from "@\/components\/teloboros-saga\/teloboros-entry-sequence"/);
  assert.match(gate, /\(\s*"@\/components\/teloboros-saga\/teloboros-entry-style"\)/);
  assert.match(style, /from "@\/styles-teloboros-entry\.css\?url"/);
});
