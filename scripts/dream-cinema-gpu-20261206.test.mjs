import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { startDreamGui } from "../src/lib/dream-gpu/dream-gui-physics.js";
import { startLamplightOverlay } from "../src/lib/dream-gpu/dream-gpu-engine.js";

const read = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");

function mockEnv(t) {
  const setGlobal = (key, value) => {
    const orig = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => (orig ? Object.defineProperty(globalThis, key, orig) : delete globalThis[key]));
  };
  class FakeNode {}
  class StrictObserver {
    observe(target) {
      if (!(target instanceof globalThis.Node)) throw new TypeError("not a Node");
    }
    unobserve() {}
    disconnect() {}
  }
  setGlobal("Node", FakeNode);
  setGlobal("MutationObserver", StrictObserver);
  setGlobal("ResizeObserver", StrictObserver);
  setGlobal("IntersectionObserver", StrictObserver);
  setGlobal("matchMedia", () => ({ matches: false }));
  setGlobal("addEventListener", () => {});
  setGlobal("removeEventListener", () => {});
  setGlobal("innerWidth", 1280);
  setGlobal("innerHeight", 800);
  setGlobal("scrollX", 0);
  setGlobal("scrollY", 0);
  setGlobal("devicePixelRatio", 1);
  return setGlobal;
}

test("DreamCinemaEffects exposes 6 moods and syncs dreamPhase / dreamBurst", () => {
  const tsx = read("src/components/dream-chapter/dream-cinema-effects.tsx");
  for (const id of ["dawn", "dream", "night", "crimson", "eclipse", "revolt"]) {
    assert.match(tsx, new RegExp(`id:\\s*"${id}"`), id);
  }
  assert.match(tsx, /dataset\.dreamPhase\s*=/);
  assert.match(tsx, /dataset\.dreamBurst\s*=/);
});

test("styles-dream-cinema-effects.css has 0 !important, 0 infinite, >= 12px type, and 6 moods", () => {
  const css = stripComments(read("src/styles-dream-cinema-effects.css"));
  assert.doesNotMatch(css, /!important/);
  assert.doesNotMatch(css, /\binfinite\b|animation-iteration-count/);
  for (const [, value] of css.matchAll(/font-size:\s*([^;]+);/g)) {
    const px = value.match(/^clamp\((\d+)px/)?.[1] ?? value.match(/^(\d+)px$/)?.[1];
    if (px != null) assert.ok(Number(px) >= 12, value);
  }
  for (const mood of ["crimson", "eclipse", "revolt"]) {
    assert.match(css, new RegExp(`\\.dream-cinema-mood-orb--${mood}\\b`));
    assert.match(css, new RegExp(`\\[data-mood="${mood}"\\]`));
  }
  assert.match(css, /@keyframes\s+dream-cinema-wing-left\b/);
  assert.match(css, /@keyframes\s+dream-cinema-wing-right\b/);
  assert.match(css, /data-world-effects="economy"/);
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
});

test("dream-gpu-engine.js has 6-phase WGSL functions, O(1) ink early-exit, and canObserveNode guard", async (t) => {
  const engine = read("src/lib/dream-gpu/dream-gpu-engine.js");
  assert.match(engine, /if\s*\(u\.ink\[1\]\.y\s*<=\s*0\.\)\s*\{\s*return\s+vec3f\(0\.\);\s*\}/);
  for (const fn of [
    "phaseKeyTint",
    "phaseFillTint",
    "phaseWeight",
    "sdButterfly",
    "butterflyField",
    "crimsonFracture",
  ]) {
    assert.match(engine, new RegExp(`fn\\s+${fn}\\s*\\(`), fn);
  }
  assert.match(engine, /const\s+canObserveNode\s*=[\s\S]*?instanceof\s+Node/);

  const setGlobal = mockEnv(t);
  let rafCb = null;
  let lastUniforms = null;
  setGlobal("requestAnimationFrame", (fn) => ((rafCb = fn), 1));
  setGlobal("cancelAnimationFrame", () => {});
  setGlobal("GPUBufferUsage", { UNIFORM: 1, COPY_DST: 2 });
  setGlobal(
    "document",
    Object.assign(new EventTarget(), {
      body: {},
      hidden: false,
      documentElement: { dataset: { dreamPhase: "revolt", dreamBurst: "1" } },
      querySelector: () => null,
      querySelectorAll: () => [],
    }),
  );
  const pass = { setPipeline() {}, setBindGroup() {}, draw() {}, end() {} };
  const device = {
    queue: { writeBuffer: (_b, _o, data) => (lastUniforms = new Float32Array(data)), submit() {} },
    createShaderModule: () => ({}),
    createRenderPipeline: () => ({ getBindGroupLayout: () => ({}) }),
    createBuffer: () => ({ destroy() {} }),
    createBindGroup: () => ({}),
    createCommandEncoder: () => ({ beginRenderPass: () => pass, finish: () => ({}) }),
    destroy() {},
  };
  setGlobal("navigator", {
    gpu: {
      requestAdapter: async () => ({ requestDevice: async () => device }),
      getPreferredCanvasFormat: () => "rgba8unorm",
    },
  });
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({
      configure() {},
      unconfigure() {},
      getCurrentTexture: () => ({ createView: () => ({}) }),
    }),
  };
  const stop = await startLamplightOverlay(canvas);
  rafCb?.(100);
  assert.equal(lastUniforms?.[27], 5);
  stop();
});

test("dream-gui-physics.js caches base rects without per-frame synchronous getBoundingClientRect", (t) => {
  const physics = read("src/lib/dream-gpu/dream-gui-physics.js");
  assert.match(physics, /refreshBaseRects/);
  assert.match(physics, /rectsDirty/);
  assert.match(physics, /instanceof\s+Node/);

  const setGlobal = mockEnv(t);
  let rafCb = null;
  let rectReads = 0;
  setGlobal("requestAnimationFrame", (fn) => ((rafCb = fn), 1));
  setGlobal("cancelAnimationFrame", () => (rafCb = null));
  const chip = {
    isConnected: true,
    parentElement: { closest: () => null },
    matches: (sel) => sel === ".dream-programme-dossier-chip",
    getBoundingClientRect: () => ((rectReads += 1), { left: 120, top: 240, width: 140, height: 48 }),
    style: { removeProperty() {} },
    setAttribute() {},
    removeAttribute() {},
  };
  const desk = {
    isConnected: true,
    contains: (el) => el === chip,
    querySelector: () => null,
    querySelectorAll: () => [chip],
  };
  const listeners = new Map();
  setGlobal("document", {
    body: {},
    documentElement: { dataset: {}, addEventListener() {}, removeEventListener() {} },
    querySelector: (sel) => (sel === ".dream-programme-desk" ? desk : null),
    addEventListener: (type, fn) => listeners.set(type, fn),
    removeEventListener: (type) => listeners.delete(type),
  });
  const stop = startDreamGui({ tier: "B" });
  assert.equal(rectReads, 0);
  for (let frame = 1; frame <= 12; frame += 1) {
    listeners.get("pointermove")?.({
      target: chip,
      clientX: 150 + frame,
      clientY: 255,
      pointerType: "mouse",
      buttons: 0,
    });
    rafCb?.(frame * 16);
  }
  assert.equal(rectReads, 1);
  stop();
});
