import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { createTeloborosCircuit } from "../src/components/teloboros-saga/teloboros-circuit.ts";
import { sampleTeloborosRail } from "../src/components/teloboros-saga/teloboros-rail.ts";
import { createTeloborosNanites, naniteCell, onTeloborosNanitesReady,
  TELOBOROS_CELL_ATLAS } from "../src/components/teloboros-saga/teloboros-nanites.ts";
import { TELOBOROS_DELIVERIES } from "./teloboros-deliveries.mjs";

test("all 84 delivered views have separate silhouettes, a thin edge, and jaws that actually close", async () => {
  assert.ok(TELOBOROS_DELIVERIES.includes(TELOBOROS_CELL_ATLAS));
  const { data, info } = await sharp(fileURLToPath(new URL("../public" + TELOBOROS_CELL_ATLAS, import.meta.url)))
    .raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([info.width, info.height, info.channels], [7 * 64, 12 * 64, 4]);
  const colors = [];
  for (const tone of ["ice", "ruby", "gold", "violet"]) {
    const widths = [];
    for (let jaw = 0; jaw < 3; jaw++) {
      const row = [];
      for (let angle = 0; angle < 7; angle++) {
        const cell = naniteCell(angle / 3 - 1, jaw / 2, tone);
        const ox = (cell % 7) * 64, oy = Math.floor(cell / 7) * 64;
        let left = 64, right = -1, area = 0;
        const rgb = [0, 0, 0];
        for (let y = 0; y < 64; y++) {
          for (let x = 0; x < 64; x++) {
            const p = ((oy + y) * info.width + ox + x) * 4;
            if (data[p + 3] < 128) continue;
            assert.ok(x > 0 && x < 63 && y > 0 && y < 63, "a view clipped into the adjacent pose");
            left = Math.min(left, x); right = Math.max(right, x); area++;
            for (let channel = 0; channel < 3; channel++) rgb[channel] += data[p + channel];
          }
        }
        assert.ok(area > 300);
        row.push(right - left + 1);
        if (jaw === 2 && angle === 6) colors.push(rgb.map(total => total / area));
      }
      assert.ok(row[3] < row[6] * 0.7, "side view shows the actual thickness");
      widths.push(row[6]);
    }
    assert.ok(widths[2] < widths[0] * 0.84, "the closed scale nests inside its open footprint");
  }
  const [ice, ruby, gold, violet] = colors;
  assert.ok(ice[2] > ice[0] && ruby[0] > ruby[1] && gold[1] > gold[2] && violet[2] > violet[1]);
});

function brush(record) {
  const result = { globalAlpha: 1 };
  for (const op of ["save", "restore", "translate", "rotate", "scale", "beginPath", "moveTo", "lineTo",
    "closePath", "fill", "stroke", "drawImage", "fillRect"]) {
    result[op] = (...args) => { record?.push([op, ...args]); };
  }
  return result;
}

test("failed optional art still draws material, a new preparation retries, disposed views receive no update", async (t) => {
  const requests = [];
  class ImageDouble {
    width = 448;
    naturalWidth = 448;
    naturalHeight = 768;
    constructor() { requests.push(this); }
    decode() { return Promise.resolve(); }
  }
  const originals = ["Image", "document"].map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
  t.after(() => {
    for (const [name, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  });
  globalThis.Image = ImageDouble;
  const surfaceDraws = [];
  globalThis.document = { createElement: () => ({ getContext: () => brush(surfaceDraws) }) };
  const cells = createTeloborosNanites();
  let painted = 0, disposed = 0;
  const detach = onTeloborosNanitesReady(() => { disposed++; });
  onTeloborosNanitesReady(() => { painted++; });
  detach();
  const paint = () => {
    const operations = [];
    cells.draw(brush(operations), 40, 30, 20, 0.3, 1, 1, "violet", 1);
    return operations.find(([op]) => op === "drawImage").slice(1, 4);
  };
  requests[0].onerror();
  assert.ok(paint()[0].getContext);
  assert.equal(painted, 0);
  createTeloborosNanites();
  createTeloborosNanites();
  assert.equal(requests.length, 2);
  assert.equal(requests[1].src, TELOBOROS_CELL_ATLAS);
  requests[1].onload();
  await Promise.resolve();
  const [surface, x, y] = paint();
  assert.equal(typeof surface.getContext, "function");
  assert.deepEqual([surface.width, surface.height, x, y], [448, 768, 6 * 64, 11 * 64]);
  assert.deepEqual(surfaceDraws.filter(([op]) => op === "drawImage"), [["drawImage", requests[1], 0, 0]]);
  assert.equal(paint()[0], surface, "every frame samples the same decoded material");
  assert.equal(painted, 1);
  assert.equal(disposed, 0);
});

test("energy follows the same closed rail when revisiting a pose and leaves the original finish clear", () => {
  const line = sampleTeloborosRail([[0.4, 0.3], [0.7, 0.1], [0.8, 0.5], [0.4, 0.3]], 80, 1.5);
  assert.deepEqual(line[0], line.at(-1));
  const spans = line.slice(1).map(([x,y], i) => Math.hypot(x - line[i][0], (y - line[i][1]) * 1.5));
  assert.ok(Math.min(...spans) > Math.max(...spans) * 0.8);
  const paintAt = form => {
    const paint = createTeloborosCircuit(form);
    return (progress, visible = 1) => { const trace = []; paint(brush(trace), 360, 540, progress, visible); return trace; };
  };
  const max = paintAt("max"), ultra = paintAt("ultra");
  for (const paint of [max, ultra]) {
    assert.deepEqual(paint(0), []);
    assert.deepEqual(paint(1), []);
    assert.deepEqual(paint(0.55, 0), []);
    const middle = paint(0.66);
    assert.ok(middle.length > 80);
    assert.notDeepEqual(paint(0.72), middle);
    assert.deepEqual(paint(0.66), middle);
  }
  assert.notDeepEqual(max(0.66), ultra(0.66));
});

test("the suit-ups set as liquid: no page renderer draws nanite cells, delivery trains or flying blades", () => {
  // Owner, 2026-12-02: 「ナノマシン装着はレクソナンスの様な液体型」. The cell
  // module above stays a tested asset, but neither suit-up draws it.
  for (const file of ["teloboros-assembly-engine.ts", "teloboros-entry-formation.ts", "teloboros-liquid.ts"]) {
    const source = readFileSync(new URL("../src/components/teloboros-saga/" + file, import.meta.url), "utf8");
    assert.doesNotMatch(source, /teloboros-nanites|teloboros-nanite-transport|drawSeamNanites|drawSeatingBlades|astra18-cells/, file);
    assert.match(source, /rexonance-liquid-front|teloboros-liquid/, file + " uses the Rexonance liquid front");
  }
});
