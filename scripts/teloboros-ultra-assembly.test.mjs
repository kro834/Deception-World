import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createUltraAssembly } from "../src/lib/teloboros-ultra-assembly.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

function canvasDocument() {
  const calls = [];
  const canvases = [];
  let nextId = 0;
  const makeCanvas = () => {
    const canvas = { id: `offscreen-${nextId++}`, width: 0, height: 0 };
    canvases.push(canvas);
    const context = new Proxy({}, {
      get(_target, method) {
        if (method === "createRadialGradient") return () => ({ addColorStop() {} });
        if (method === "createImageData") return (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
        if (method === "getImageData") return (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255) });
        return (...args) => calls.push({ target: canvas.id, method, args: args.map((arg) => arg?.kind ?? arg?.id ?? arg) });
      },
      set(_target, property, value) { canvas[property] = value; return true; },
    });
    canvas.getContext = () => context;
    return canvas;
  };
  return { doc: { createElement: (name) => { assert.equal(name, "canvas"); return makeCanvas(); } }, calls, canvases };
}

function mainContext() {
  const calls = [];
  const ctx = new Proxy({}, {
    get(_target, method) {
      return (...args) => calls.push({ method, args: args.map((arg) => arg?.kind ?? arg?.id ?? arg) });
    },
    set(_target, property, value) { calls.push({ method: `set:${String(property)}`, args: [value] }); return true; },
  });
  return { ctx, calls };
}

test("dedicated ultra renderer keeps the base and driver before the landing, then ends on exact ultra art", () => {
  const offscreen = canvasDocument();
  const { ctx, calls } = mainContext();
  const under = { kind: "undersuit" }, driver = { kind: "driver" }, ultra = { kind: "ultra-original" };
  const assembly = createUltraAssembly(offscreen.doc, { width: 120, height: 240 }, [60, 110], true);

  assembly.draw(ctx, 0.05, under, driver, ultra);
  const initialImages = calls.filter((call) => call.method === "drawImage").map((call) => call.args[0]);
  assert.deepEqual(initialImages.slice(0, 2), ["undersuit", "driver"]);
  assert.equal(initialImages.includes("ultra-original"), false);

  calls.length = 0;
  assembly.draw(ctx, 0.56, under, driver, ultra);
  assert.ok(calls.some((call) => call.method === "set:globalCompositeOperation" && call.args[0] === "destination-out"));
  assert.ok(offscreen.calls.some((call) => call.method === "drawImage" && call.args[0] === "ultra-original"), "the target art is sampled into the landing mask");

  calls.length = 0;
  assembly.draw(ctx, 0.9, under, driver, ultra);
  assert.deepEqual(calls.filter((call) => call.method === "drawImage").map((call) => call.args[0]), ["ultra-original"], "the finished frame is one exact original-art draw");
  assembly.dispose();
  assert.ok(offscreen.canvases.slice(0, 2).every((canvas) => canvas.width === 0 && canvas.height === 0), "disposal releases both offscreen backing stores");
});

test("the ultra renderer is a reversible playhead and releases its backing canvases", () => {
  const offscreen = canvasDocument();
  const { ctx, calls } = mainContext();
  const assembly = createUltraAssembly(offscreen.doc, { width: 120, height: 240 }, [60, 110], true);
  const under = { kind: "undersuit" }, driver = { kind: "driver" }, ultra = { kind: "ultra-original" };
  assembly.draw(ctx, 0.72, under, driver, ultra);
  const forward = calls.splice(0);
  assembly.draw(ctx, 0.28, under, driver, ultra);
  const reverse = calls.splice(0);
  assembly.draw(ctx, 0.72, under, driver, ultra);
  assert.deepEqual(calls, forward, "returning to a playhead reproduces the same drawing commands");
  assert.ok(reverse.some((call) => call.method === "drawImage" && call.args[0] === "undersuit"));
  assert.ok(reverse.some((call) => call.method === "drawImage" && call.args[0] === "driver"));
  assert.ok(reverse.some((call) => call.method === "set:globalCompositeOperation" && call.args[0] === "destination-out"));

  assembly.dispose();
  assert.ok(offscreen.canvases.slice(0, 2).every((canvas) => canvas.width === 0 && canvas.height === 0), "disposal releases both offscreen backing stores");
});

test("the engine selects the dedicated ultra renderer before its generic form-chain path", () => {
  const engine = read("src/lib/teloboros-rx-engine.ts");
  const shared = read("src/lib/rexonance-resonance.js");
  assert.match(engine, /const selectedForm = \{\s*key: "ultra"/);
  assert.match(engine, /direct\.draw\(\.\.\.args\)/);
  assert.match(shared, /if \(selected && selected\.key === runway\.dataset\.form\)[\s\S]*?selected\.draw\(context, progress, undersuit, buckle, target\);[\s\S]*?return;/);
});
