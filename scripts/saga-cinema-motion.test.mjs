import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const read = (name) =>
  readFileSync(new URL(`../src/components/saga-cinema/${name}.ts`, import.meta.url), "utf8");
const transpile = (source) => ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const motion = transpile(read("use-cinema-motion"));
const films = {};
runInNewContext(transpile(read("saga-cinema-data")), { exports: films });

function projection() {
  let now = 0;
  let nextFrame = 0;
  let randomReads = 0;
  let resizeWrites = 0;
  let scene = { stops: [], arcs: [] };
  let tier = "full";
  const frames = new Map();
  const resizeListeners = new Set();
  const canvasContext = {
    clearRect() { scene = { stops: [], arcs: [] }; },
    createLinearGradient() {
      return { addColorStop(offset, color) { scene.stops.push([offset, color]); } };
    },
    createRadialGradient() { return this.createLinearGradient(); },
    arc(...args) { scene.arcs.push(args); },
    setTransform() {},
    save() {},
    restore() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    fill() {},
    fillRect() {},
  };
  let pixelWidth = 300;
  let pixelHeight = 150;
  const canvas = {
    get width() { return pixelWidth; },
    set width(value) { pixelWidth = value; resizeWrites++; },
    get height() { return pixelHeight; },
    set height(value) { pixelHeight = value; resizeWrites++; },
    getContext: () => canvasContext,
  };
  const viewport = {
    innerWidth: 390,
    innerHeight: 844,
    devicePixelRatio: 3,
    addEventListener: (name, listener) => {
      if (name === "resize") resizeListeners.add(listener);
    },
    removeEventListener: (name, listener) => {
      if (name === "resize") resizeListeners.delete(listener);
    },
  };
  const refs = [];
  let refIndex;
  let previousEffects = [];
  let nextEffects;
  const react = {
    useRef(initial) {
      return refs[refIndex++] ?? (refs[refIndex - 1] = { current: initial });
    },
    useEffect(setup, deps) { nextEffects.push({ setup, deps }); },
  };
  const exports = {};
  runInNewContext(motion, {
    exports,
    require: (name) => name === "react" ? react : films,
    Math: Object.assign(Object.create(Math), { random: () => (++randomReads % 79) / 79 }),
    window: viewport,
    document: { documentElement: { getAttribute: () => tier } },
    performance: { now: () => now },
    requestAnimationFrame(callback) {
      const id = ++nextFrame;
      frames.set(id, callback);
      return id;
    },
    cancelAnimationFrame: (id) => frames.delete(id),
  });

  const pageRef = { current: null };
  const canvasRef = { current: canvas };
  function commit() {
    for (const [index, effect] of nextEffects.entries()) {
      const previous = previousEffects[index];
      if (previous && effect.deps?.every((dep, i) => Object.is(dep, previous.deps?.[i]))) {
        effect.cleanup = previous.cleanup;
      } else {
        effect.changed = true;
        previous?.cleanup?.();
      }
    }
    for (const effect of nextEffects) {
      if (effect.changed) effect.cleanup = effect.setup();
    }
    previousEffects = nextEffects;
  }
  function unmount() {
    for (const effect of previousEffects) effect.cleanup?.();
    previousEffects = [];
  }

  return {
    render({ paused = false, calm = false, ready = true, chapter = 3, quality = "full" } = {}) {
      tier = quality;
      nextEffects = [];
      refIndex = 0;
      exports.useCinemaMotion(pageRef, canvasRef, chapter, calm, ready, paused);
      commit();
    },
    restartEffects() {
      const effects = previousEffects;
      unmount();
      nextEffects = effects;
      commit();
    },
    advance(ms) {
      assert.equal(ms % 50, 0);
      for (let offset = 0; offset < ms; offset += 50) {
        now += 50;
        const pending = [...frames.values()];
        frames.clear();
        for (const callback of pending) callback(now);
      }
    },
    resize(width, height) {
      viewport.innerWidth = width;
      viewport.innerHeight = height;
      for (const listener of resizeListeners) listener();
    },
    scene: () => JSON.parse(JSON.stringify(scene)),
    counts: () => ({
      pending: frames.size,
      listeners: resizeListeners.size,
      randomReads,
      resizeWrites,
    }),
    unmount,
  };
}

test("cinema resumes the original particles and remaining settling time after being covered", () => {
  const stage = projection();
  stage.render();
  assert.equal(stage.scene().arcs.length, 52);
  stage.advance(400);
  const beforePause = stage.scene();
  assert.deepEqual(stage.counts(), { pending: 1, listeners: 1, randomReads: 78, resizeWrites: 2 });

  stage.render({ paused: true });
  stage.advance(5000);
  assert.equal(stage.scene().arcs.length, 0);
  assert.deepEqual(stage.counts(), { pending: 0, listeners: 1, randomReads: 78, resizeWrites: 2 });

  stage.render();
  assert.deepEqual(stage.scene(), beforePause);
  stage.advance(950);
  assert.equal(stage.counts().pending, 1);
  stage.advance(50);
  assert.equal(stage.counts().pending, 0);
  const settled = stage.scene();
  assert.notDeepEqual(settled, beforePause);

  stage.render({ paused: true });
  stage.render();
  assert.deepEqual(stage.scene(), settled);
  assert.deepEqual(stage.counts(), { pending: 0, listeners: 1, randomReads: 78, resizeWrites: 2 });
  stage.resize(390, 700);
  assert.deepEqual(stage.scene().stops, settled.stops);
  assert.equal(stage.scene().arcs.length, 52);
  assert.deepEqual(stage.counts(), { pending: 0, listeners: 1, randomReads: 78, resizeWrites: 3 });
});

test("hidden entry and suspended resizing defer painting, and an actual chapter change animates", () => {
  const stage = projection();
  stage.render({ ready: false, paused: true });
  stage.render({ paused: true });
  stage.resize(844, 390);
  stage.resize(800, 390);
  stage.advance(4000);
  assert.deepEqual(stage.counts(), { pending: 0, listeners: 1, randomReads: 0, resizeWrites: 0 });
  assert.equal(stage.scene().arcs.length, 0);

  stage.render();
  assert.equal(stage.scene().arcs.length, 52);
  assert.deepEqual(stage.counts(), { pending: 1, listeners: 1, randomReads: 78, resizeWrites: 2 });
  stage.advance(1400);
  const firstPalette = stage.scene().stops;
  stage.render({ chapter: 1 });
  assert.notDeepEqual(stage.scene().stops, firstPalette);
  assert.equal(stage.counts().pending, 1);
  assert.equal(stage.counts().resizeWrites, 2);

  stage.restartEffects();
  assert.equal(stage.counts().pending, 1);
  assert.equal(stage.counts().listeners, 1);
  stage.unmount();
  stage.advance(5000);
  assert.equal(stage.counts().pending, 0);
  assert.equal(stage.counts().listeners, 0);
  assert.equal(stage.scene().arcs.length, 0);
  stage.render();
  assert.equal(stage.scene().arcs.length, 52);
  assert.equal(stage.counts().pending, 1);
});

test("cinema calm mode stays static and changes particle density with economy", () => {
  const stage = projection();
  stage.render({ calm: true, quality: "economy" });
  assert.equal(stage.scene().arcs.length, 28);
  assert.deepEqual(stage.counts(), { pending: 0, listeners: 1, randomReads: 42, resizeWrites: 2 });
  const economyParticles = stage.scene().arcs;

  stage.render({ calm: true });
  assert.equal(stage.scene().arcs.length, 52);
  assert.deepEqual(stage.scene().arcs.slice(0, 28), economyParticles);
  assert.deepEqual(stage.counts(), { pending: 0, listeners: 1, randomReads: 78, resizeWrites: 2 });

  stage.render({ calm: true, paused: true, quality: "economy" });
  stage.advance(5000);
  stage.render({ calm: true, quality: "economy" });
  assert.deepEqual(stage.scene().arcs, economyParticles);
  assert.deepEqual(stage.counts(), { pending: 0, listeners: 1, randomReads: 78, resizeWrites: 2 });
});
