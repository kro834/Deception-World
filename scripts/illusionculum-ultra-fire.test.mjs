// ILLUSIONCULUM SAGA: every change into ウルトラ is carried by red fire
// (owner, 2026-11-20: 「イリュージョンクルムのウルトラへの切り替えも炎によって行います。…赤い炎」).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const fire = read("src/lib/illusionculum-fire.ts");

test("the fire's timeline is exact at both ends: the old form, then the owner's Ultra art", async () => {
  const { illusionculumFireFades } = await import("../src/lib/illusionculum-fire.ts");
  assert.deepEqual(illusionculumFireFades(0), { from: 1, to: 0 });
  assert.deepEqual(illusionculumFireFades(1), { from: 0, to: 1 });
  // Nothing of the fire is drawn outside (0, 1).
  assert.match(fire, /if \(!body \|\| !\(u > 0 && u < 1\)/);
});

test("the burn allocates nothing in a frame and reads no pixels back", () => {
  for (const name of ["function rasterFire", "function drawEmbers", "export function drawIllusionculumFire"]) {
    const start = fire.indexOf(name);
    const body = fire.slice(start, fire.indexOf("\n}\n", start));
    assert.ok(body.length > 200, name);
    assert.doesNotMatch(body, /\bnew\b|Array\.from|getImageData|filter|shadowBlur|Math\.random|performance\.now|Date\.now/, name);
  }
  // The raster's buffers are made once per context.
  assert.match(fire, /const buffers = new WeakMap<CanvasRenderingContext2D, Raster>\(\);/);
  // Coarse grid on touch, as FAR FROM's.
  assert.match(fire, /IC_FIRE_GRID = \{ desktop: \[208, 266\], touch: \[160, 204\] \}/);
});

test("the fire is red: crimson to scarlet with orange-white cores", () => {
  const rows = [...fire.matchAll(/^ {2}\[(\d+), (\d+), (\d+)\],$/gm)].map((m) => m.slice(1).map(Number));
  assert.equal(rows.length, 6);
  for (const [r, g, b] of rows.slice(0, 4)) assert.ok(r > 2 * g && r > 2 * b, `${r},${g},${b}`);
});

test("the scroll chain's step into ウルトラ burns; the other changes keep their look", () => {
  const change = read("src/lib/illusionculum-form-change.ts");
  const ultra = change.slice(change.indexOf("if (ultraIn) {"), change.indexOf("if (orbsIn) {"));
  assert.match(ultra, /drawIllusionculumFire\(context, u, W, H, coarse, body\)/);
  // At rest (the engine's calm frame) the same moment burns: no calm gate.
  assert.match(ultra, /if \(u <= 0 \|\| u >= 1\)/);
  assert.doesNotMatch(ultra, /calm \|\||\|\| calm|if \(calm|!calm/);
  assert.match(change, /const ultraIn = options\.ultraForms\.includes\(toKey\) && !options\.ultraForms\.includes\(fromKey\);/);
  // The field is warmed in idle time ahead of the chain.
  const engine = read("src/lib/illusionculum-assembly-engine.ts");
  assert.match(engine, /prepare: \(\) => warmIllusionculumFire\(\[\["standard", ILLUSIONCULUM_SUIT_FIGURE\]\]\)/);
});

test("the forms panel burns only a seen switch into ウルトラ, where motion is allowed", () => {
  const page = read("src/components/illusionculum-saga/illusionculum-saga.tsx");
  assert.match(page, /panelAnchor\.current !== null && motionAllowed\(\) && isUltra\(next\) && !isUltra\(previous\)/);
  assert.match(page, /<IllusionculumFormIgnition/);
  const component = read("src/components/illusionculum-saga/illusionculum-form-ignition.tsx");
  // A lazy chunk.
  assert.match(component, /import\("@\/lib\/illusionculum-form-ignition"\)/);
  const css = read("src/styles-illusionculum-saga.css");
  assert.match(css, /@media \(prefers-reduced-motion: reduce\), \(forced-colors: active\) \{\s*\.rxs-page\.rxs-page\.ics-page \.ics-form-panel > figure > \.ics-ignition \{\s*display: none;/);
});

test("the runway at rest on its finished figure: a choice into ウルトラ burns too", () => {
  const suitup = read("src/components/illusionculum-saga/illusionculum-suitup.tsx");
  assert.match(suitup, /isUltra\(form\) &&\s*!isUltra\(previous\) &&\s*runwayProgress\(runway!\) >= CHAIN_END/);
  assert.match(suitup, /runway!\.dataset\.rznState === "live"/);
  const ignition = read("src/lib/illusionculum-form-ignition.ts");
  // The burn hands the frame back to the engine on the same picture.
  assert.match(ignition, /delete runway\.dataset\.icsBurning;/);
  assert.match(read("src/styles-illusionculum-suitup.css"), /\.rzn-suitup\[data-ics-burning\]\s*> \.rzn-frame\s*> \.rzn-canvas \{\s*visibility: hidden;/);
});

// A fake panel picture: an EventTarget with the <img> fields the hand-off reads.
function fakeDestination({ complete = false, naturalWidth = 0, decode = () => Promise.resolve() } = {}) {
  const image = new EventTarget();
  image.complete = complete;
  image.naturalWidth = naturalWidth;
  image.currentSrc = "/illusionculum-saga-20261023/ultra-1280.webp";
  image.decode = decode;
  return image;
}
// No 2D context: the burn ends at once and waits only for the new picture.
const noContextCanvas = () => ({ getContext: () => null, parentElement: { style: {} } });
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

test("the panel's overlay never outstays a new picture that failed to load", async () => {
  const { mountIllusionculumFormIgnition } = await import("../src/lib/illusionculum-form-ignition.ts");
  // The picture errors after the burn: the overlay hands off.
  const destination = fakeDestination();
  let done = 0;
  const dispose = mountIllusionculumFormIgnition(noContextCanvas(), {}, destination, "standard", "ultra", () => done++);
  assert.equal(done, 0);
  destination.dispatchEvent(new Event("error"));
  assert.equal(done, 1);
  dispose();
  // Already broken when the burn mounts.
  let broken = 0;
  mountIllusionculumFormIgnition(
    noContextCanvas(),
    {},
    fakeDestination({ complete: true, naturalWidth: 0 }),
    "standard",
    "ultra",
    () => broken++,
  )();
  assert.equal(broken, 1);
});

test("a loaded panel picture whose decode() rejects still takes the frame", async () => {
  const { mountIllusionculumFormIgnition } = await import("../src/lib/illusionculum-form-ignition.ts");
  let done = 0;
  const destination = fakeDestination({
    complete: true,
    naturalWidth: 1280,
    decode: () => Promise.reject(new Error("EncodingError")),
  });
  mountIllusionculumFormIgnition(noContextCanvas(), {}, destination, "standard", "ultra", () => done++);
  await flush();
  assert.equal(done, 1);
  // A disposed overlay never calls back.
  let late = 0;
  const pending = fakeDestination();
  mountIllusionculumFormIgnition(noContextCanvas(), {}, pending, "standard", "ultra", () => late++)();
  pending.dispatchEvent(new Event("error"));
  assert.equal(late, 0);
});

test("the runway burn keeps the engine's pixel budget and leaves the chain to the scroll", () => {
  const ignition = read("src/lib/illusionculum-form-ignition.ts");
  const runway = ignition.slice(ignition.indexOf("export function mountIllusionculumRunwayIgnition"));
  assert.match(ignition, /const RUNWAY_PIXEL_BUDGET = 2_600_000;/);
  assert.match(runway, /Math\.sqrt\(RUNWAY_PIXEL_BUDGET \/ \(w \* h\)\)/);
  // The figure box is read on a size change, not every frame.
  const tick = runway.slice(runway.indexOf("const tick"), runway.indexOf("const start"));
  assert.match(tick, /if \(w !== width \|\| h !== height\) \{[\s\S]*getComputedStyle\(canvas\)[\s\S]*\n {4}\}/);
  // Scrolled back into the chain mid-burn, the engine's frame returns.
  const suitup = read("src/components/illusionculum-saga/illusionculum-suitup.tsx");
  assert.match(suitup, /if \(runwayProgress\(runway\) < CHAIN_END\) onDone\(\);/);
  assert.match(suitup, /window\.removeEventListener\("scroll", onScroll\);/);
});

test("a stalled panel decode or missing load event cannot leave the old image over Ultra", async (t) => {
  const { mountIllusionculumFormIgnition } = await import("../src/lib/illusionculum-form-ignition.ts");
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const complete of [true, false]) {
    let done = 0, resume;
    const destination = fakeDestination({
      complete, naturalWidth: complete ? 1280 : 0,
      decode: () => new Promise((resolve) => { resume = resolve; }),
    });
    const dispose = mountIllusionculumFormIgnition(noContextCanvas(), {}, destination, "standard", "ultra", () => done++);
    t.mock.timers.tick(3199);
    assert.equal(done, 0);
    t.mock.timers.tick(1);
    assert.equal(done, 1);
    destination.dispatchEvent(new Event("error"));
    resume?.();
    await Promise.resolve();
    assert.equal(done, 1);
    dispose();
  }
});

test("a replacement panel owns its handoff even if a prior decode, timeout or error arrives late", async (t) => {
  const { mountIllusionculumFormIgnition } = await import("../src/lib/illusionculum-form-ignition.ts");
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let old = 0, current = 0, resume;
  const destination = fakeDestination({
    complete: true, naturalWidth: 1280, decode: () => new Promise((resolve) => { resume = resolve; }),
  });
  const dispose = mountIllusionculumFormIgnition(noContextCanvas(), {}, destination, "standard", "ultra", () => old++);
  t.mock.timers.tick(2000);
  dispose();
  const next = fakeDestination();
  const stop = mountIllusionculumFormIgnition(noContextCanvas(), {}, next, "more", "ultraMore", () => current++);
  resume();
  destination.dispatchEvent(new Event("error"));
  await Promise.resolve();
  t.mock.timers.tick(1200);
  assert.deepEqual([old, current], [0, 0]);
  next.complete = true;
  next.naturalWidth = 1280;
  next.dispatchEvent(new Event("load"));
  await Promise.resolve();
  assert.deepEqual([old, current], [0, 1]);
  t.mock.timers.tick(10000);
  assert.deepEqual([old, current], [0, 1]);
  stop();
});

function mockCutouts(t) {
  const images = [];
  let decodes = 0;
  const oldWindow = globalThis.window, oldImage = globalThis.Image;
  t.after(() => {
    if (oldWindow === undefined) delete globalThis.window;
    else globalThis.window = oldWindow;
    if (oldImage === undefined) delete globalThis.Image;
    else globalThis.Image = oldImage;
  });
  globalThis.window = { matchMedia: () => ({ matches: false }), setTimeout, clearTimeout, cancelAnimationFrame() {} };
  globalThis.Image = class {
    complete = false;
    constructor() { images.push(this); }
    removeAttribute() {}
    decode() { decodes++; return new Promise(() => {}); }
  };
  const canvas = { getContext: () => ({}), parentElement: { style: {} } };
  return { canvas, images, decodeCount: () => decodes };
}

test("leaving the panel or runway during a transfer never pins pending cutouts via decode", async (t) => {
  const { mountIllusionculumFormIgnition, mountIllusionculumRunwayIgnition } =
    await import("../src/lib/illusionculum-form-ignition.ts");
  const { canvas, images, decodeCount } = mockCutouts(t);
  let done = 0;
  const stopPanel = mountIllusionculumFormIgnition(canvas, {}, fakeDestination(), "standard", "ultra", () => done++);
  const stopRunway = mountIllusionculumRunwayIgnition({ dataset: {} }, canvas, "/old", "/new", "standard", {}, () => done++);
  stopPanel();
  stopRunway();
  assert.equal(images.length, 4);
  assert.equal(decodeCount(), 0);
  for (const image of images) {
    assert.equal(image.src, "");
    assert.equal(image.onload, null);
    assert.equal(image.onerror, null);
  }
  assert.equal(done, 0);
});

test("a missing or synchronously throwing decoder never traps the loaded panel picture", async () => {
  const { mountIllusionculumFormIgnition } = await import("../src/lib/illusionculum-form-ignition.ts");
  for (const decode of [undefined, () => { throw new Error("decoder unavailable"); }]) {
    let done = 0;
    const destination = fakeDestination({ complete: true, naturalWidth: 1280 });
    destination.decode = decode;
    const stop = mountIllusionculumFormIgnition(noContextCanvas(), {}, destination, "standard", "ultra", () => done++);
    await flush();
    assert.equal(done, 1);
    stop();
  }
});

test("a missing cutout decoder plays the full burn, a synchronous decoder error hands off once", async (t) => {
  const { mountIllusionculumFormIgnition } = await import("../src/lib/illusionculum-form-ignition.ts");
  const { canvas, images } = mockCutouts(t);
  const oldDocument = globalThis.document;
  t.after(() => {
    if (oldDocument === undefined) delete globalThis.document;
    else globalThis.document = oldDocument;
  });
  globalThis.document = { createElement: noContextCanvas };
  let frame;
  window.requestAnimationFrame = (callback) => { frame = callback; return 1; };
  canvas.clientWidth = 300;
  canvas.clientHeight = 450;
  canvas.getContext = () => ({ setTransform() {}, clearRect() {}, translate() {}, drawImage() {} });
  for (const decode of [undefined, () => { throw new Error("decoder unavailable"); }]) {
    let done = 0;
    const destination = fakeDestination({ complete: true, naturalWidth: 1280 });
    const stop = mountIllusionculumFormIgnition(canvas, { style: {} }, destination, "standard", "ultra", () => done++);
    t.after(stop);
    for (const image of images.slice(-2)) {
      Object.assign(image, { complete: true, naturalWidth: 960, decode });
      image.onload();
    }
    await flush();
    if (!decode) {
      frame(100);
      frame(2099);
      assert.equal(done, 0);
      frame(2100);
    }
    assert.equal(done, 1);
    stop();
  }
});

test("the runway waits for its sheets separately from the full 2000ms burn", async (t) => {
  const { mountIllusionculumRunwayIgnition } = await import("../src/lib/illusionculum-form-ignition.ts");
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { canvas, images } = mockCutouts(t);
  const oldDocument = globalThis.document;
  t.after(() => {
    if (oldDocument === undefined) delete globalThis.document;
    else globalThis.document = oldDocument;
  });
  globalThis.document = { createElement: noContextCanvas };
  let frame, now = 0;
  t.mock.method(performance, "now", () => now);
  window.requestAnimationFrame = (fn) => { frame = fn; return 1; };
  window.cancelAnimationFrame = () => { frame = null; };
  window.getComputedStyle = () => ({ getPropertyValue: () => "" });
  canvas.clientWidth = 320;
  canvas.clientHeight = 480;
  canvas.getContext = () => ({ setTransform() {}, clearRect() {}, translate() {}, drawImage() {} });
  const advance = (ms) => {
    now += ms;
    t.mock.timers.tick(ms);
    frame?.(now);
  };
  for (const delay of [50, 2500, 3199]) {
    const runway = { dataset: {} };
    const ends = [];
    const stop = mountIllusionculumRunwayIgnition(runway, canvas, "/a", "/b", "standard",
      { width: 640, height: 960 }, () => ends.push(now));
    advance(delay);
    for (const image of images.slice(-2)) {
      Object.assign(image, { complete: true, naturalWidth: 640, decode: async () => {} });
      image.onload();
    }
    await new Promise((resolve) => setImmediate(resolve));
    const started = now;
    assert.equal(runway.dataset.icsBurning, "true");
    advance(1999);
    assert.deepEqual(ends, [], `arrival at ${delay}ms cannot shorten the burn`);
    assert.equal(runway.dataset.icsBurning, "true");
    advance(1);
    assert.deepEqual(ends, [started + 2000]);
    assert.equal(runway.dataset.icsBurning, undefined);
    assert.equal(frame, null);
    stop();
  }
});

test("no runway context needs no transfer, timer or engine takeover", async (t) => {
  const { mountIllusionculumRunwayIgnition } = await import("../src/lib/illusionculum-form-ignition.ts");
  const { images } = mockCutouts(t);
  window.setTimeout = () => assert.fail("no timeout without a drawing context");
  let done = 0;
  const runway = { dataset: {} };
  const stop = mountIllusionculumRunwayIgnition(runway, noContextCanvas(), "/a", "/b", "standard", {}, () => done++);
  stop();
  assert.equal(images.length, 0);
  assert.equal(done, 1);
  assert.equal(runway.dataset.icsBurning, undefined);
});

test("timeout, a failed sheet and disposal release outstanding runway transfers before React cleanup", async (t) => {
  const { mountIllusionculumRunwayIgnition } = await import("../src/lib/illusionculum-form-ignition.ts");
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { canvas, images } = mockCutouts(t);
  for (const reason of ["timeout", "error", "dispose", "late-pair"]) {
    const runway = { dataset: {} };
    let done = 0, resume;
    const stop = mountIllusionculumRunwayIgnition(runway, canvas, "/a", "/b", "standard", {}, () => done++);
    const [old, pending] = images.slice(-2);
    if (reason === "error") old.onerror();
    else {
      Object.assign(old, { complete: true, naturalWidth: 640, decode: () => new Promise((resolve) => { resume = resolve; }) });
      old.onload();
      if (reason === "late-pair") {
        Object.assign(pending, { complete: true, naturalWidth: 640, decode: async () => {} });
        pending.onload();
      }
      if (reason === "dispose") stop();
      else t.mock.timers.tick(3200);
    }
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(pending.src, reason === "late-pair" ? "/b" : "", reason);
    assert.equal(pending.onload, null);
    assert.equal(pending.onerror, null);
    assert.equal(done, reason === "dispose" ? 0 : 1);
    runway.dataset.icsBurning = "true";
    resume?.();
    t.mock.timers.tick(5000);
    await new Promise((resolve) => setImmediate(resolve));
    stop();
    assert.equal(runway.dataset.icsBurning, "true", "a late decode cannot take the next burn down");
    assert.equal(done, reason === "dispose" ? 0 : 1);
  }
});
