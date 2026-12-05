import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import {
  FAR_FROM_ENTRY_PIECES,
  FAR_FROM_ENTRY_SIZE,
  FAR_FROM_ENTRY_UNDER,
} from "../src/lib/far-from-entry-suit.ts";

const source = readFileSync(
  new URL("../src/components/far-from-saga/far-from-entry-wearer.ts", import.meta.url),
  "utf8",
);
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const front = { lag: 0.0235, click: 0.034, pop: 0.006 };
const exports = {};
runInNewContext(js, {
  exports,
  require: () => ({
    NANITE_SKIN: { grid: 2, front },
    NANITE_SKIN_GROUP_BEAT: { arms: 1, legs: 0 },
  }),
});
const fit = FAR_FROM_ENTRY_PIECES.map(({ group }) => (group === "arms" ? 1500 : 1200));

function setup() {
  const canvases = [];
  const slot = {
    ownerDocument: {
      createElement() {
        const ops = [];
        const ctx = {
          globalAlpha: 1,
          globalCompositeOperation: "source-over",
          clearRect() {},
          drawImage(...args) {
            ops.push({ args, alpha: this.globalAlpha, mode: this.globalCompositeOperation });
          },
        };
        const canvas = {
          style: {},
          getContext: () => ctx,
          setAttribute() {},
          remove() {
            slot.child = null;
          },
          ops,
        };
        canvases.push(canvas);
        return canvas;
      },
    },
    child: null,
    style: { backgroundImage: "url(under.webp)" },
    append(canvas) {
      this.child = canvas;
    },
  };
  const under = { name: "cosmic" };
  const atlas = { name: "entry atlas" };
  const wearer = exports.mountFarFromEntryWearer(
    slot,
    FAR_FROM_ENTRY_SIZE,
    FAR_FROM_ENTRY_UNDER,
    under,
    atlas,
    FAR_FROM_ENTRY_PIECES,
    fit,
  );
  return { canvases, wearer, slot, under, atlas };
}

test("the Middle mask uses the entry registration and actual limb plate coordinates", () => {
  const {
    canvases: [canvas, matte],
    wearer,
    slot,
    under,
    atlas,
  } = setup();
  const { x, y, w, h } = FAR_FROM_ENTRY_UNDER;
  assert.deepEqual(matte.ops[0].args, [under, x, y, w, h]);
  const plates = FAR_FROM_ENTRY_PIECES.filter(({ group }) => group === "arms" || group === "legs");
  assert.equal(matte.ops.length, plates.length + 1);
  plates.forEach((piece, i) => {
    assert.equal(matte.ops[i + 1].mode, "destination-out");
    assert.deepEqual(matte.ops[i + 1].args, [
      atlas,
      piece.ax,
      piece.ay,
      piece.w,
      piece.h,
      piece.x,
      piece.y,
      piece.w,
      piece.h,
    ]);
  });

  wearer.draw(1000, null);
  assert.equal(slot.child, null);
  wearer.draw(1212, null);
  assert.equal(slot.child, canvas);
  assert.equal(slot.style.backgroundImage, "none");
  const maskOps = canvas.ops.filter(({ mode }) => mode === "destination-out");
  assert.equal(maskOps.length, 4, "only the boots and shins have seated");
  assert.ok(maskOps.every(({ args, alpha }) => args[2] > 650 && alpha === 1));
  wearer.draw(1512, null);
  assert.equal(canvas.ops.filter(({ mode }) => mode === "destination-out").length, 12);
  wearer.draw(1000, null);
  assert.equal(slot.child, null, "a reverse frame restores the original scan background");
  assert.equal(slot.style.backgroundImage, "url(under.webp)");
  wearer.release();
  assert.deepEqual([canvas.width, canvas.height, matte.width, matte.height], [0, 0, 0, 0]);
});

test("the live skin follows the limb field instead of the wireframe's seating clock", () => {
  const {
    canvases: [canvas],
    wearer,
    slot,
  } = setup();
  const width = Math.ceil(FAR_FROM_ENTRY_SIZE.width / 2);
  const height = Math.ceil(FAR_FROM_ENTRY_SIZE.height / 2);
  const time = new Float32Array(width * height).fill(NaN);
  const region = new Uint8Array(width * height);
  for (const { id, group, x, y, w, h } of FAR_FROM_ENTRY_PIECES) {
    if (!/^(?:arm-(?:fist|bracer)|boot|shin)-[lr]$/.test(id)) continue;
    const cell = Math.floor((y + h / 2) / 2) * width + Math.floor((x + w / 2) / 2);
    time[cell] = group === "arms" ? 0.41 : 0.54;
    region[cell] = group === "arms" ? 1 : 0;
  }
  wearer.setField({ width, height, time, region });
  wearer.draw(1600, 0.35);
  assert.equal(
    slot.child,
    null,
    "the selected field has reached neither limb even after wireframe seating",
  );
  wearer.draw(1600, 0.5);
  assert.ok(canvas.ops.some(({ mode, args }) => mode === "destination-out" && args[2] < 600));
  assert.ok(canvas.ops.every(({ mode, args }) => mode !== "destination-out" || args[2] < 600));
  wearer.release();
  assert.equal(slot.child, null);
});
