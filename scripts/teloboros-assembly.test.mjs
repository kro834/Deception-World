import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { registerArmorSeams, seamTime } from "../src/components/teloboros-saga/teloboros-armor-seams.ts";
import { createLiquidSuit, LIQUID_LEAD, LIQUID_LIP, LIQUID_SPAN, LIQUID_WET, planLiquidPlates } from "../src/components/teloboros-saga/teloboros-liquid.ts";
import { liquidProgress } from "../src/lib/rexonance-liquid-front.js";
import { buildWinding, drawWinding } from "../src/components/teloboros-saga/teloboros-winding.ts";
import {
  ASSEMBLY_FORMS,
  ASSEMBLY_PHASES,
  assemblyPhase,
  assemblyScrollProgress,
  formationCoverage,
  formationTime,
  mountTeloborosAssembly,
  reduceAssembly,
} from "../src/components/teloboros-saga/teloboros-assembly-engine.ts";

test("the winding docks at the illustrated anchors and passes behind and in front of each limb", () => {
  for (const [form, { waist, chest }] of Object.entries(ASSEMBLY_FORMS)) {
    const winding = buildWinding(waist, chest, form === "ultra");
    for (let i = 0; i < winding.coils.length; i += 2) {
      const a = winding.coils[i].vertices;
      const b = winding.coils[i + 1].vertices;
      assert.deepEqual([a[0].x, a[0].y], [b[0].x, b[0].y]);
      assert.deepEqual([a.at(-1).x, a.at(-1).y], [b.at(-1).x, b.at(-1).y]);
      assert.ok(a.some(point => point.z < -0.85) && a.some(point => point.z > 0.85));
      assert.ok(a.some((point, j) => Math.hypot(point.x - b[j].x, (point.y - b[j].y) * 1.5) > 0.06));
    }
    const first = winding.coils[0].vertices;
    assert.deepEqual([first[0].x, first[0].y], waist);
    assert.ok(Math.hypot(first.at(-1).x - chest[0], first.at(-1).y - chest[1]) < 1e-9);
    const render = (p, front) => {
      const path = [];
      const ctx = Object.fromEntries(["save", "restore", "beginPath", "closePath", "fill", "stroke", "fillRect"].map(name => [name, () => {}]));
      ctx.moveTo = ctx.lineTo = (x, y) => path.push([x, y]);
      drawWinding(ctx, winding, p, 320, 480, front);
      return path;
    };
    const earlier = render(0.40, true);
    assert.ok(earlier.length > 20 && render(0.40, false).length > 20);
    assert.notDeepEqual(render(0.69, true), earlier);
    assert.deepEqual(render(0.40, true), earlier);
    assert.deepEqual(render(0, false), []);
    assert.deepEqual(render(1, true), []);
  }
});

test("artwork coverage is bounded, monotone and completely reversible for both forms", () => {
  for (const form of Object.keys(ASSEMBLY_FORMS)) {
    for (let y = 0; y <= 1; y += 0.025) {
      for (let x = 0; x <= 1; x += 0.025) {
        const at = formationTime(x, y, form);
        assert.ok(at >= 0.055 && at <= 0.932);
        assert.equal(formationCoverage(at, 0), 0);
        assert.equal(formationCoverage(at, 1), 1);
        let previous = 0;
        const forward = [];
        for (let step = 0; step <= 40; step++) {
          const coverage = formationCoverage(at, step / 40);
          assert.ok(coverage >= previous);
          forward.push(coverage);
          previous = coverage;
        }
        for (let step = 40; step >= 0; step--) assert.equal(formationCoverage(at, step / 40), forward[step]);
      }
    }
    const { waist, chest } = ASSEMBLY_FORMS[form];
    assert.ok(formationTime(...waist, form) < formationTime(...chest, form));
    assert.ok(formationTime(...chest, form) < formationTime(0.5, 0.14, form));
  }
});

async function registeredFrontView(form, config) {
  const width = 320, height = 480;
  const image = fileURLToPath(new URL("../public" + config.src, import.meta.url));
  const pixels = await sharp(image).resize(width, height).ensureAlpha().raw().toBuffer();
  const surface = registerArmorSeams(pixels, width, height, form, config.waist, config.chest);
  return { pixels, width, height, surface };
}

// The engine's own order: each opaque grid pixel's paint lands at this time.
function spiralTimes(pixels, width, height, surface, form) {
  const times = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) {
    if (pixels[i * 4 + 3]) times[i] = seamTime(surface, i, formationTime((i % width) / width, Math.floor(i / width) / height, form));
  }
  return times;
}

// Where a front stands at t (grid px along its normal), from its own progress.
const frontAt = (front, t) => front[2] + liquidProgress(front, t) * (front[3] - front[2]);

test("the actual front views register each blade on the artwork, in the spiral's order", async () => {
  for (const [form, config] of Object.entries(ASSEMBLY_FORMS)) {
    const { pixels, width, height, surface } = await registeredFrontView(form, config);
    const seats = surface.blades.flatMap(blade => blade.seats);
    assert.ok(seats.length > 150);
    for (const seat of seats) {
      const index = Math.floor(seat.y * height) * width + Math.floor(seat.x * width);
      assert.ok(pixels[index * 4 + 3] >= 110, "a fitting must be on the supplied artwork");
    }
    for (let i = 0; i < surface.ids.length; i++) {
      if (surface.ids[i] < 0) continue;
      assert.ok(pixels[i * 4 + 3] >= 30);
      const time = seamTime(surface, i, 0.6);
      assert.ok(time > 0 && time < 0.965);
      assert.equal(formationCoverage(time, 0), 0);
      assert.equal(formationCoverage(time, 1), 1);
    }
    for (let i = 0; i < surface.blades.length; i += 2) {
      const left = surface.blades[i], right = surface.blades[i + 1];
      if (form === "max") assert.ok(left.at < right.at, "Max seats its layers in a wave");
      else assert.equal(left.at, right.at, "Ultra locks both sides on the same phase");
    }
  }
});

test("every plate of both front views sets under one Rexonance liquid front that never lags its landed pixels", async () => {
  for (const [form, config] of Object.entries(ASSEMBLY_FORMS)) {
    const { pixels, width, height, surface } = await registeredFrontView(form, config);
    const spiral = spiralTimes(pixels, width, height, surface, form);
    const plan = planLiquidPlates(pixels, width, height, spiral, surface);
    assert.ok(plan.count > 60 && plan.count < 400, "plates, not a tile per pixel or one sheet: " + plan.count);
    // The fronts follow the spiral's own times, but for a few stray specks
    // (under 0.5 % of the art) that set with the plate they joined.
    const times = plan.times;
    let specks = 0, opaque = 0;
    for (let i = 0; i < width * height; i++) {
      if (!pixels[i * 4 + 3]) continue;
      opaque++;
      if (times[i] !== spiral[i]) specks++;
    }
    assert.ok(specks < opaque * 0.005, "specks " + specks + " of " + opaque);
    // The plates partition the art: every opaque pixel is fitted exactly once.
    const seen = new Uint8Array(width * height);
    for (const i of plan.pixels) { assert.equal(seen[i], 0); seen[i] = 1; }
    for (let i = 0; i < width * height; i++) assert.equal(seen[i], pixels[i * 4 + 3] ? 1 : 0);
    for (let k = 1; k < plan.count; k++) assert.ok(plan.ends[k - 1] <= plan.ends[k], "settled plates are a prefix by finish time");
    const probes = [0, 0.05, 0.12, 0.2, 0.31, 0.43, 0.5, 0.62, 0.73, 0.79, 0.88, 0.95, 1];
    for (let p = 0; p < plan.count; p++) {
      const front = plan.fronts[p];
      const from = plan.first[p], to = plan.first[p + 1];
      let first = Infinity, last = -Infinity;
      for (let k = from; k < to; k++) { first = Math.min(first, times[plan.pixels[k]]); last = Math.max(last, times[plan.pixels[k]]); }
      // It begins (a short lead) before its first pixel and is whole at its
      // last, and a plate spans little of the spiral, so none of its pixels
      // sets much ahead of its own time.
      assert.ok(last - first <= LIQUID_SPAN + 1e-6, "a plate keeps to the spiral: span " + (last - first));
      assert.ok(front[4] < first && front[4] >= first - 0.12 * LIQUID_SPAN - 1e-6);
      assert.equal(liquidProgress(front, front[4]), 0);
      assert.ok(liquidProgress(front, first) > 0);
      assert.equal(front[5], last);
      assert.equal(liquidProgress(front, last), 1);
      // Monotone, and a closed form of the clock: revisiting t gives the same place.
      let previous = -Infinity;
      const forward = probes.map(t => liquidProgress(front, t));
      for (const value of forward) { assert.ok(value >= previous); previous = value; }
      assert.deepEqual([...probes].reverse().map(t => liquidProgress(front, t)), [...forward].reverse());
      // Never behind a landed pixel, even at the lip's deepest bite.
      const [nx, ny] = front, rag = front[8];
      for (const t of probes) {
        const reach = frontAt(front, t) - rag - 0.75;
        for (let k = from; k < to; k++) {
          const i = plan.pixels[k];
          if (times[i] > t) continue;
          const x = i % width + 0.5, y = Math.floor(i / width) + 0.5;
          assert.ok(nx * x + ny * y <= reach + 1e-3, "a landed pixel lies behind the front's lip");
        }
      }
    }
    // The spiral: the driver's waist sets first, then the chest's vortex, then the head.
    const plateAt = ([x, y]) => plan.owner[Math.floor(y * height) * width + Math.floor(x * width)];
    const waist = plan.fronts[plateAt(config.waist)][4];
    const chest = plan.fronts[plateAt(config.chest)][4];
    const head = plan.fronts[plateAt([0.5, 0.14])][4];
    assert.ok(waist < chest && chest < head, form + " keeps the spiral order");
    assert.ok(LIQUID_LEAD > 0.02 && LIQUID_WET > LIQUID_LIP, "the metal runs ahead of the art");
  }
});

// A recording 2D context: every operation in order, per surface.
function recordingSurfaces() {
  const log = [];
  const surfaces = [];
  let allocations = 0;
  const make = (w, h) => {
    const canvas = { width: w, height: h, label: "surface-" + surfaces.length };
    const ops = [];
    // Everything drawn since the surface was last wholly cleared: its pixels.
    const state = [];
    const ctx = new Proxy({ canvas, globalAlpha: 1, globalCompositeOperation: "source-over" }, {
      get(target, key) {
        if (key in target) return target[key];
        if (key === "createImageData") return (cw, ch) => { allocations++; return { data: new Uint8ClampedArray(cw * ch * 4) }; };
        if (key === "createRadialGradient") return () => ({ addColorStop() {} });
        return (...args) => {
          const op = [key, ...args.map(a => a?.label ?? a), target.globalCompositeOperation, target.globalAlpha];
          ops.push(op);
          if (key === "clearRect" && args[2] >= canvas.width && args[3] >= canvas.height) state.length = 0;
          else if (key === "drawImage" && target.globalCompositeOperation === "copy" && args.length === 3) {
            // A whole-surface copy: this surface now holds the source's pixels.
            const source = surfaces.find(s => s.canvas === args[0]);
            state.length = 0;
            state.push(...source.state);
          } else state.push(op);
          log.push([canvas.label, key]);
        };
      },
      set(target, key, value) { target[key] = value; return true; },
    });
    surfaces.push({ canvas, ctx, ops, state });
    allocations++;
    return { canvas, ctx };
  };
  return { make, surfaces, log, allocations: () => allocations };
}

test("a liquid frame draws only sheets through fronts, rebuilds its settled prefix exactly, and allocates nothing", async () => {
  for (const [form, config] of Object.entries(ASSEMBLY_FORMS)) {
    const { pixels, width, height, surface } = await registeredFrontView(form, config);
    const plan = planLiquidPlates(pixels, width, height, spiralTimes(pixels, width, height, surface, form), surface);
    const rec = recordingSurfaces();
    const image = { label: "art", naturalWidth: 1024, naturalHeight: 1536 };
    const suit = createLiquidSuit(image, plan, rec.make);
    const prepared = rec.allocations();
    rec.make(500, 750);
    const display = rec.surfaces.at(-1);
    const frame = (p) => {
      for (const s of rec.surfaces) s.ops.length = 0;
      suit.draw(display.ctx, p, false, 500, 750);
      return rec.surfaces.map(s => s.ops.slice());
    };
    // What a frame leaves: the display's commands and every layer's pixels.
    const pixelsOf = () => [display.ops.slice(), ...rec.surfaces.filter(s => s !== display && s.canvas.width === suit.size[0]).map(s => s.state.filter(op => op[0] !== "setTransform"))];
    const middle = frame(0.49);
    const compose = middle.findIndex(ops => ops.some(op => op[0] === "clip"));
    assert.ok(compose >= 0);
    const clips = middle[compose].filter(op => op[0] === "clip");
    assert.ok(clips.length > 12, "many plates are mid-run");
    assert.ok(middle[compose].some(op => op[0] === "clip" && op[1] === "evenodd"), "metal and lip rings between two moments of a front");
    assert.ok(middle[compose].filter(op => op[0] === "drawImage" && op.at(-2) === "lighter").length > 12, "sheets add back to the art");
    assert.ok(middle[compose].some(op => op[0] === "drawImage" && op[1] === "surface-0"), "the art sets behind the liquid");
    assert.ok(middle[compose].filter(op => op[0] === "lineTo").length >= clips.length * 20, "each front is a ragged lip, not a straight wipe");
    // The display receives the composed liquid once.
    assert.deepEqual(display.ops.map(op => op[0]), ["drawImage"]);
    const painted = pixelsOf();
    assert.equal(painted.length, 4, "the display, the settled prefix, its checkpoint and the composed frame");
    // Forward, back, and forward again: the same layers every time.
    frame(0.32);
    frame(0.81);
    frame(0.49);
    assert.deepEqual(pixelsOf(), painted, "rewinding rebuilds the identical frame");
    frame(0.2);
    frame(0.49);
    assert.deepEqual(pixelsOf(), painted, "advancing again rebuilds the identical frame");
    assert.equal(rec.allocations(), prepared + 1, "frames allocate no surface or pixels");
    // At the start only the driver's first metal runs; no art has set.
    const start = frame(0.0001).flat().filter(op => op[0] === "drawImage");
    assert.ok(start.length > 0 && start.length < 20);
    assert.ok(!start.some(op => op[1] === "surface-0"), "the art atlas is untouched before its paint front");
    // Reduced motion draws the same plates without the moving lip highlights.
    for (const s of rec.surfaces) s.ops.length = 0;
    suit.draw(display.ctx, 0.49, true, 500, 750);
    const still = rec.surfaces[compose].ops.filter(op => op[0] === "drawImage").length;
    assert.ok(still < middle[compose].filter(op => op[0] === "drawImage").length);
  }
});

test("scroll, manual seek and playback have a single explicit owner", () => {
  let state = { mode: "scroll", progress: 0, reduced: false };
  state = reduceAssembly(state, { type: "scroll", progress: 0.4 });
  assert.equal(state.progress, 0.4);
  state = reduceAssembly(state, { type: "seek", progress: 0.7 });
  assert.equal(state.mode, "manual");
  assert.equal(reduceAssembly(state, { type: "scroll", progress: 0.2 }), state);
  state = reduceAssembly(state, { type: "play" });
  assert.equal(reduceAssembly(state, { type: "scroll", progress: 0.9 }), state);
  state = reduceAssembly(state, { type: "link", progress: 0.2 });
  assert.equal(state.mode, "scroll");
  assert.equal(state.progress, 0.2);
  state = reduceAssembly(state, { type: "seek", progress: 1 });
  state = reduceAssembly(state, { type: "play" });
  assert.equal(state.progress, 0);
  state = reduceAssembly({ ...state, progress: 0.999 }, { type: "tick", elapsed: 64 });
  assert.equal(state.progress, 1);
  assert.equal(state.mode, "manual");
});

test("invalid geometry and stalled playback cannot produce NaN or skip the sequence", () => {
  assert.equal(assemblyScrollProgress(200, 2400, 800), 0);
  assert.equal(assemblyScrollProgress(-800, 2400, 800), 0.5);
  assert.equal(assemblyScrollProgress(-3000, 2400, 800), 1);
  assert.equal(assemblyScrollProgress(0, 700, 800), 1);
  assert.equal(assemblyScrollProgress(92, 2400, 800, 92), 0);
  assert.equal(assemblyScrollProgress(-1600, 2400, 800, 92), 1);
  const state = { mode: "play", progress: 0.3, reduced: false };
  assert.ok(reduceAssembly(state, { type: "tick", elapsed: 600000 }).progress < 0.31);
  assert.equal(reduceAssembly(state, { type: "tick", elapsed: NaN }).progress, 0.3);
  assert.equal(reduceAssembly(state, { type: "tick", elapsed: -50 }).progress, 0.3);
  for (const [i, phase] of ASSEMBLY_PHASES.entries()) assert.equal(assemblyPhase(phase.at), i);
});

test("each phase's line is a clause of the owner's record, byte-exact, with no helper note", () => {
  const owner = readFileSync(new URL("../design/teloboros-saga/owner-text-20261202.txt", import.meta.url), "utf8");
  for (const phase of ASSEMBLY_PHASES) assert.ok(owner.includes(phase.detail), phase.detail);
  const component = readFileSync(new URL("../src/components/teloboros-saga/teloboros-assembly.tsx", import.meta.url), "utf8");
  const sheet = readFileSync(new URL("../src/styles-teloboros-assembly.css", import.meta.url), "utf8");
  for (const source of [component, sheet]) assert.ok(!source.includes("瞬間形成をゆっくり再現します。"));
});

test("reduced motion starts complete and still permits every manually chosen phase", () => {
  let state = reduceAssembly({ mode: "play", progress: 0.3, reduced: false }, { type: "reduced", value: true });
  assert.equal(state.progress, 1);
  assert.equal(state.mode, "manual");
  assert.equal(reduceAssembly(state, { type: "play" }), state);
  assert.equal(reduceAssembly(state, { type: "link", progress: 0.2 }), state);
  for (const phase of ASSEMBLY_PHASES) {
    state = reduceAssembly(state, { type: "seek", progress: phase.at });
    assert.equal(state.progress, phase.at);
    assert.equal(state.mode, "manual");
  }
});

class Node {
  constructor() {
    this.listeners = new Map();
    this.attributes = new Map();
    this.dataset = {};
    this.style = { setProperty() {} };
    this.value = "1000";
    this.textContent = "";
    this.disabled = true;
    this.hidden = false;
    this.box = { top: 0, bottom: 2400, height: 2400, width: 1200 };
  }
  addEventListener(type, handler) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(handler);
  }
  removeEventListener(type, handler) { this.listeners.get(type)?.delete(handler); }
  fire(type) { for (const fn of [...(this.listeners.get(type) ?? [])]) fn({ target: this }); }
  setAttribute(name, value) { this.attributes.set(name, value); }
  removeAttribute(name) { this.attributes.delete(name); }
  getBoundingClientRect() { return this.box; }
}

function environment({ initialReady = true, canvasFailure = false, reduced = false } = {}) {
  const original = new Map();
  const install = (name, value) => {
    original.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  };
  const images = [];
  class ImageNode extends Node {
    constructor() {
      super();
      this.naturalWidth = 0;
      this.naturalHeight = 0;
      this.complete = false;
      this.src = "";
      images.push(this);
    }
    get currentSrc() { return this.src; }
    load() {
      this.naturalWidth = 1024;
      this.naturalHeight = 1536;
      this.complete = true;
      this.onload?.();
      this.fire("load");
    }
  }
  const context = () => {
    const result = { calls: 0 };
    for (const key of ["setTransform", "clearRect", "save", "restore", "translate", "rotate", "scale", "beginPath", "ellipse", "stroke", "moveTo", "lineTo", "closePath", "clip", "fill", "fillRect", "putImageData"]) result[key] = () => {};
    result.drawImage = (source, ...dimensions) => {
      result.calls++;
      result.lastImage = source;
      result.lastDimensions = dimensions;
    };
    result.createImageData = (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
    result.getImageData = (_x, _y, w, h) => {
      const data = new Uint8ClampedArray(w * h * 4);
      for (let y = 12; y < h - 12; y += 18) data[(y * w + Math.floor(w / 2)) * 4 + 3] = 252;
      return { data };
    };
    result.createRadialGradient = () => ({ addColorStop() {} });
    return result;
  };
  class CanvasNode extends Node {
    constructor() { super(); this.context = context(); this.box = { top: 0, bottom: 750, height: 750, width: 500 }; }
    getContext() { return canvasFailure ? null : this.context; }
  }
  const root = new Node();
  const canvas = new CanvasNode();
  const still = new ImageNode();
  still.src = ASSEMBLY_FORMS.max.src;
  if (initialReady) still.load();
  const range = new Node();
  const play = new Node();
  const zoom = new Node();
  const link = new Node();
  const output = new Node();
  const status = new Node();
  const description = new Node();
  const phases = ASSEMBLY_PHASES.map((_, i) => { const n = new Node(); n.dataset.assemblyPhase = String(i); return n; });
  const forms = ["max", "ultra"].map((form) => { const n = new Node(); n.dataset.assemblyForm = form; return n; });
  const nodes = new Map([["canvas", canvas], [".tb-assembly__still", still], ['input[type="range"]', range], ["[data-assembly-play]", play], ["[data-assembly-link]", link], ["output", output], ["[data-assembly-description]", description], ["[data-assembly-status]", status]]);
  nodes.set("[data-assembly-zoom]", zoom);
  root.querySelector = (selector) => nodes.get(selector);
  root.querySelectorAll = (selector) => selector === "[data-assembly-phase]" ? phases : forms;
  root.closest = () => null;
  const frames = new Map();
  const timers = new Map();
  let sequence = 0;
  const media = new Node();
  media.matches = reduced;
  const win = new Node();
  Object.assign(win, {
    innerHeight: 800,
    devicePixelRatio: 1,
    matchMedia: () => media,
    requestAnimationFrame: (callback) => { const id = ++sequence; frames.set(id, callback); return id; },
    cancelAnimationFrame: (id) => frames.delete(id),
    setTimeout: (callback) => { const id = ++sequence; timers.set(id, callback); return id; },
    clearTimeout: (id) => timers.delete(id),
  });
  const doc = new Node();
  doc.hidden = false;
  doc.createElement = () => new CanvasNode();
  const observers = [];
  class Observer {
    constructor(callback) { this.callback = callback; observers.push(this); }
    observe() {}
    disconnect() { this.disconnected = true; }
    emit(isIntersecting) { this.callback([{ isIntersecting }]); }
  }
  install("window", win);
  install("document", doc);
  install("Image", ImageNode);
  install("IntersectionObserver", Observer);
  install("ResizeObserver", Observer);
  const changes = [];
  const controller = mountTeloborosAssembly(root, { form: "max", onFormChange: (form) => changes.push(form) });
  return {
    root, canvas, still, range, play, zoom, link, output, status, description, phases, forms, frames, timers, media, win, doc, observers, images, controller, changes,
    frame(now = 16) { const queued = [...frames.values()]; frames.clear(); queued.forEach((fn) => fn(now)); },
    restore() {
      controller.dispose();
      for (const [name, descriptor] of original) {
        if (descriptor) Object.defineProperty(globalThis, name, descriptor);
        else delete globalThis[name];
      }
    },
  };
}

test("the liquid needs no optional sheet: the page never requests the nanite cells and a paused slider paints once", () => {
  const env = environment();
  try {
    env.range.value = "490";
    env.range.fire("input");
    const before = env.canvas.context.calls;
    env.frame();
    assert.ok(env.canvas.context.calls > before, "the mid-assembly frame is painted");
    assert.equal(env.range.value, "490");
    assert.equal(env.frames.size, 0, "nothing waits for a late asset");
    assert.ok(!env.images.some(image => /astra18-cells/.test(image.src)), "no nanite cell atlas is requested");
  } finally { env.restore(); }
});

test("a scroll step plays through the Rexonance playhead and settles exactly on the scroll", () => {
  const env = environment();
  try {
    env.root.box.top = -512;
    env.frame(16);
    assert.equal(env.range.value, "320", "the first frame snaps to the scroll");
    assert.equal(env.frames.size, 0);
    env.root.box.top = -560;
    env.win.fire("scroll");
    env.frame(32);
    const eased = Number(env.range.value);
    assert.ok(eased > 320 && eased < 340, "a notch plays as a motion, not a cut: " + eased);
    assert.equal(env.frames.size, 1, "the playhead follows on");
    let now = 32;
    for (let guard = 0; env.frames.size && guard < 120; guard++) env.frame(now += 16);
    assert.equal(env.range.value, "350", "and lands on the scroll itself");
    assert.equal(env.frames.size, 0, "settled: no perpetual frame");
    // A seek is direct, as before.
    env.range.value = "700";
    env.range.fire("input");
    env.frame(now += 16);
    assert.equal(env.range.value, "700");
  } finally { env.restore(); }
});

test("inspecting a joint preserves the painted scroll frame until the viewport or progress changes", () => {
  const env = environment();
  try {
    env.root.box.top = -512;
    env.frame();
    const draws = env.canvas.context.calls;
    assert.equal(env.range.value, "320");
    for (const view of ["detail", "full"]) {
      env.zoom.fire("click");
      env.frame();
      assert.equal(env.root.dataset.view, view);
      assert.equal(Boolean(env.canvas.style.transform), view === "detail");
      assert.equal(env.canvas.context.calls, draws);
      assert.equal(env.root.dataset.mode, "scroll");
    }
    env.canvas.box.width -= 45;
    env.win.fire("resize");
    env.frame();
    assert.ok(env.canvas.context.calls > draws);
  } finally { env.restore(); }
});

test("idle, invisible and background states schedule no animation; resume preserves playback", () => {
  const env = environment();
  try {
    env.frame();
    assert.equal(env.root.dataset.render, "canvas");
    assert.equal(env.frames.size, 0, "a paused illustration has no perpetual RAF");
    env.range.value = "400";
    env.range.fire("input");
    env.frame(30);
    assert.equal(env.range.value, "400");
    env.root.box.top = -1500;
    env.win.fire("scroll");
    env.frame(40);
    assert.equal(env.range.value, "400", "scroll must not overwrite the slider");
    env.play.fire("click");
    env.frame(100);
    env.frame(116);
    const beforeHidden = env.range.value;
    env.doc.hidden = true;
    env.doc.fire("visibilitychange");
    assert.equal(env.frames.size, 0);
    env.frame(100000);
    assert.equal(env.range.value, beforeHidden);
    env.doc.hidden = false;
    env.doc.fire("visibilitychange");
    env.frame(110000);
    assert.equal(env.range.value, beforeHidden, "first resumed frame has zero elapsed time");
    env.frame(110016);
    assert.ok(Number(env.range.value) > Number(beforeHidden));
    env.observers[0].emit(false);
    assert.equal(env.frames.size, 0);
    env.observers[0].emit(true);
    env.frame(120000);
    assert.equal(env.root.dataset.mode, "play");
    env.controller.dispose();
    assert.equal(env.frames.size, 0);
    assert.ok(env.observers.every((observer) => observer.disconnected));
  } finally { env.restore(); }
});

test("form switching retains the current artwork and ignores stale image completions", () => {
  const env = environment();
  try {
    env.frame();
    env.range.value = "620";
    env.range.fire("input");
    env.forms[1].fire("click");
    assert.deepEqual(env.changes, ["ultra"]);
    const lateUltra = env.images.at(-1);
    const lateCommit = lateUltra.onload;
    assert.equal(env.still.src, ASSEMBLY_FORMS.max.src);
    assert.equal(env.root.dataset.form, "max");
    env.controller.setForm("max");
    const currentMax = env.images.at(-1);
    lateUltra.naturalWidth = 1024;
    lateUltra.naturalHeight = 1536;
    lateCommit();
    assert.equal(env.root.dataset.form, "max");
    currentMax.load();
    assert.equal(env.range.value, "620");
    env.controller.setForm("ultra");
    const readyUltra = env.images.at(-1);
    readyUltra.load();
    assert.equal(env.root.dataset.form, "ultra");
    assert.equal(env.still.src, ASSEMBLY_FORMS.ultra.src);
    assert.equal(env.range.value, "620");
    env.controller.setForm("max");
    env.images.at(-1).onerror();
    assert.equal(env.still.src, ASSEMBLY_FORMS.ultra.src, "failure cannot blank the prior form");
    assert.match(env.status.textContent, /再試行/);
  } finally { env.restore(); }
});

test("completion paints only the entire approved front view at its original proportions", () => {
  const env = environment();
  try {
    env.frame();
    const ctx = env.canvas.context;
    for (const form of ["max", "ultra"]) {
      let original = env.still;
      if (form === "ultra") {
        env.controller.setForm(form);
        original = env.images.at(-1);
        original.load();
      }
      const before = ctx.calls;
      env.range.value = "1000";
      env.range.fire("input");
      env.frame();
      assert.equal(ctx.calls - before, 1);
      assert.equal(ctx.lastImage, original);
      assert.deepEqual(ctx.lastDimensions, [0, 0, 500, 750]);
      assert.equal(original.src, ASSEMBLY_FORMS[form].src);
    }
  } finally { env.restore(); }
});

test("a late initial image renders the most recent chosen phase", () => {
  const env = environment({ initialReady: false });
  try {
    env.phases[3].fire("click");
    env.frame();
    assert.equal(env.range.value, "790");
    assert.equal(env.play.disabled, true);
    assert.equal(env.root.dataset.render, undefined);
    env.still.load();
    env.frame(32);
    assert.equal(env.range.value, "790");
    assert.equal(env.root.dataset.render, "canvas");
    assert.equal(env.play.disabled, false);
  } finally { env.restore(); }
});

test("canvas failure leaves complete artwork and independently usable phase controls", () => {
  const env = environment({ canvasFailure: true });
  try {
    env.frame();
    assert.equal(env.root.dataset.render, undefined);
    assert.equal(env.still.src, ASSEMBLY_FORMS.max.src);
    assert.equal(env.play.disabled, true);
    for (const [i, button] of env.phases.entries()) {
      assert.equal(button.disabled, false);
      button.fire("click");
      env.frame(32 + i * 16);
      assert.equal(env.description.textContent, ASSEMBLY_PHASES[i].detail);
    }
    assert.equal(env.range.value, "1000");
    assert.equal(env.frames.size, 0);
    env.controller.setForm("ultra");
    env.images.at(-1).load();
    assert.equal(env.still.src, ASSEMBLY_FORMS.ultra.src);
  } finally { env.restore(); }
});

test("reduced motion mounts complete, supports still phase inspection and never autoplays", () => {
  const env = environment({ reduced: true });
  try {
    env.frame();
    assert.equal(env.range.value, "1000");
    assert.equal(env.play.disabled, true);
    env.phases[2].fire("click");
    env.frame(32);
    assert.equal(env.range.value, "500");
    assert.equal(env.frames.size, 0);
    env.root.box.top = -1400;
    env.win.fire("scroll");
    assert.equal(env.frames.size, 0);
    assert.equal(env.range.value, "500");
  } finally { env.restore(); }
});
