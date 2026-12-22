import assert from "node:assert/strict";
import test from "node:test";
import { createRexonanceDirectAssembly } from "../src/lib/rexonance-direct-assembly.js";
import { PRISM_CLASP } from "../src/lib/rexonance-prism-driver.js";
import { REXONANCE_SUIT_MARKS, REXONANCE_SUIT_SIZE } from "../src/lib/rexonance-suit.ts";
import { REXONANCE_FORM_PAD } from "../src/lib/rexonance-forms.ts";

// Record positions relative to the wearer, including the translations into
// the wider flame canvas. No browser or raster backend is required.
function canvas() {
  const draws = [];
  const stack = [];
  let x = 0, y = 0, clipped = false;
  const points = [];
  const pixels = (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) });
  const gradient = () => ({ addColorStop() {} });
  const context = new Proxy({
    createImageData: pixels,
    getImageData: (a, b, width, height) => pixels(width, height),
    createRadialGradient: gradient,
    createLinearGradient: gradient,
    save() { stack.push([x, y, clipped]); },
    restore() { [x, y, clipped] = stack.pop(); },
    translate(dx, dy) { x += dx; y += dy; },
    beginPath() { points.length = 0; },
    moveTo(a, b) { points.push([a, b]); },
    lineTo(a, b) { points.push([a, b]); },
    clip() { clipped = true; },
    drawImage(image, left, top, width, height) {
      if (image.form) draws.push({ image, rect: [x + left, y + top, width, height], clip: clipped && points.slice() });
    },
  }, { get: (target, key) => target[key] ?? (() => {}) });
  return { draws, getContext: (kind) => kind === "2d" ? context : null };
}

for (const form of ["max", "ultra"]) {
  test(`${form} entry holds the same HIGH driver, armour, burn and final pose`, () => {
    const layers = [];
    const doc = { createElement() { const layer = canvas(); layers.push(layer); return layer; } };
    const scene = createRexonanceDirectAssembly(doc, REXONANCE_SUIT_SIZE, REXONANCE_SUIT_MARKS.core, REXONANCE_FORM_PAD, true);
    const display = canvas();
    const target = { form }, high = { form: "standard" };
    const pose = [-75.5, 0, 722, 1040];
    function frame(p) {
      display.draws.length = 0;
      for (const layer of layers) layer.draws.length = 0;
      scene.draw(display.getContext("2d"), p, form, {}, null, target, high, 200);
      return display.draws;
    }
    const first = frame(0);
    assert.equal(first.length, 1);
    assert.equal(first[0].image, high);
    assert.deepEqual(first[0].rect, pose);
    assert.deepEqual(first[0].clip, PRISM_CLASP.map(([x, y]) => [pose[0] + x * pose[2] / 1024, y * pose[3] / 1475]));
    frame(0.42);
    const plate = layers.flatMap((layer) => layer.draws).find((draw) => draw.image === high);
    assert.deepEqual(plate.rect, [REXONANCE_FORM_PAD + pose[0], 0, pose[2], pose[3]]);
    for (const p of [0.8, 0.845, 0.85, 0.859, 0.86, 1, 0.8]) {
      const visible = frame(p);
      const finish = visible.find((draw) => draw.image === target);
      assert.deepEqual(finish?.rect, pose, `finish at ${p}`);
      assert.equal(finish.clip, false);
      if (p >= 0.86) assert.equal(visible.length, 1);
    }
    scene.dispose();
  });
}
