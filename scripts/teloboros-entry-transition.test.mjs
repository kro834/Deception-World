import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import sharp from "sharp";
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
  assert.match(gate, /"\/rexonance-saga-s-quasar": "teloboros"/);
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

test("formation uses the same image-aligned draw commands after a rewind and ends on the exact Max art", async (t) => {
  const max = await sharp(
    readFileSync(new URL("../public" + TELOBOROS_ENTRY_ART, import.meta.url)),
  ).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const [width, height] = [max.info.width, max.info.height];
  assert.deepEqual([width, height], [480, 720]);
  const armor = { label: "max" };
  const bit = { label: "bit" };
  const trace = [];
  let readbacks = 0;
  let surfaces = 0;

  class TestPath {
    points = [];
    moveTo(x, y) { this.lineTo(x, y); }
    lineTo(x, y) { this.points.push([x, y]); }
    closePath() {}
  }
  function context(canvas, output) {
    const alpha = [];
    return new Proxy({
      canvas,
      globalAlpha: 1,
      save() { alpha.push(this.globalAlpha); },
      restore() { this.globalAlpha = alpha.pop(); },
      getImageData() {
        readbacks += 1;
        return { data: max.data };
      },
      isPointInPath(path, x, y) {
        let inside = false;
        for (let a = 0, b = path.points.length - 1; a < path.points.length; b = a++) {
          const [ax, ay] = path.points[a];
          const [bx, by] = path.points[b];
          if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) {
            inside = !inside;
          }
        }
        return inside;
      },
      createRadialGradient() { return { addColorStop() {} }; },
      createLinearGradient() { return { addColorStop() {} }; },
      drawImage(source, ...args) {
        output?.push(["image", source.label, this.globalAlpha, ...args]);
      },
    }, {
      get(target, key, receiver) {
        return key in target
          ? Reflect.get(target, key, receiver)
          : (...args) => output?.push([key, ...args]);
      },
    });
  }
  const document = {
    createElement() {
      const canvas = { label: "surface-" + ++surfaces };
      canvas.getContext = () => context(canvas);
      return canvas;
    },
  };
  for (const [key, value] of Object.entries({ document, Path2D: TestPath })) {
    const prior = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (prior) Object.defineProperty(globalThis, key, prior);
      else delete globalThis[key];
    });
  }
  const { createTeloborosEntryPainter } = await import(
    "../src/components/teloboros-saga/teloboros-entry-formation.ts"
  );
  const paint = createTeloborosEntryPainter(context({ width, height }, trace), armor, bit);
  const preparedSurfaces = surfaces;
  const frame = (ms) => {
    trace.length = 0;
    paint(ms);
    return trace.slice();
  };
  const torso = frame(2400);
  const limbs = frame(2850);
  const tail = frame(3630);
  for (const commands of [torso, limbs, tail]) {
    const images = commands.filter(([kind]) => kind === "image");
    assert.ok(images.some(([, label]) => label === "max"), "the art sets behind the liquid");
    assert.ok(new Set(images.map(([, label]) => label).filter((label) => /^surface-/.test(label))).size >= 2,
      "the undersuit and a liquid metal sheet");
    assert.ok(commands.filter(([kind, rule]) => kind === "clip" && rule === "evenodd").length >= 2,
      "metal and lip rings between two moments of a liquid front");
    assert.ok(commands.filter(([kind]) => kind === "lineTo").length >= 48, "each front is a ragged lip");
  }
  assert.notDeepEqual(torso, limbs);
  assert.deepEqual(frame(2400), torso, "rewinding reconstructs the same liquid fronts");
  frame(1500);
  assert.deepEqual(frame(2400), torso, "advancing again reconstructs the same liquid fronts");
  assert.doesNotMatch(
    readFileSync(new URL("../src/components/teloboros-saga/teloboros-entry-formation.ts", import.meta.url), "utf8"),
    /teloboros-nanites|nanites\.draw/,
    "the entry draws no nanite cells",
  );
  assert.deepEqual(frame(4520), [["image", "max", 1, 0, 0, 480, 720]]);
  assert.deepEqual(frame(4900), frame(4520), "the finished art holds until the reveal");
  assert.equal(readbacks, 1, "the frame renderer never samples image pixels");
  assert.equal(surfaces, preparedSurfaces, "all intermediate surfaces are created before playback");
});
