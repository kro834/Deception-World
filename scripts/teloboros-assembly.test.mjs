import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { drawSeamNanites, registerArmorSeams, seamTime } from "../src/components/teloboros-saga/teloboros-armor-seams.ts";
import { buildNaniteDeliveries, drawNaniteDeliveries } from "../src/components/teloboros-saga/teloboros-nanite-transport.ts";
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

test("the actual front views receive opaque, reversible clasped cells on registered metal", async () => {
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
    const ctx = { globalAlpha: 1, save() {}, restore() {} };
    const render = (p, surfaceToDraw = surface) => {
      const cells = [];
      for (const front of [false, true]) {
        drawSeamNanites(ctx, surfaceToDraw, { draw(context, x, y, diameter, angle, roll, closure, tone, energy) {
          cells.push({ x, y, diameter, angle, roll, closure, tone, energy, front, opacity: context.globalAlpha });
        } }, 360, 540, p, front);
      }
      return cells;
    };
    const frame = render(0.49);
    assert.ok(frame.some(cell => cell.front && cell.closure > 0.3 && cell.diameter > 6 && cell.opacity > 0.5));
    assert.ok(frame.some(cell => !cell.front && cell.roll < 0 && cell.closure < 0.3));
    assert.ok(frame.every(cell => cell.roll >= -1 && cell.roll <= 1 && cell.closure >= 0 && cell.closure <= 1));
    assert.notDeepEqual(render(0.32), frame);
    assert.deepEqual(render(0.49), frame);
    assert.deepEqual(render(0), []);
    assert.deepEqual(render(1), []);
    const blade = surface.blades.find(candidate => candidate.seats.length === 5);
    const seat = blade.seats[2];
    const fitted = render(seat.at, { ...surface, blades: [{ ...blade, seats: [seat] }] });
    assert.equal(fitted.length, 1);
    assert.equal(fitted[0].closure, 1);
    assert.ok(Math.abs(fitted[0].x - seat.x * 360) < 1e-6);
    assert.ok(Math.abs(fitted[0].y - seat.y * 540) < 1e-6);
    assert.ok(fitted[0].energy > 0.5 && fitted[0].roll > 0.85);
  }
});

test("double-helical deliveries retain a visible leader, articulated links and depth at phone size", async () => {
  for (const [form, config] of Object.entries(ASSEMBLY_FORMS)) {
    const { pixels, width, height, surface } = await registeredFrontView(form, config);
    const deliveries = buildNaniteDeliveries(surface, config.waist, config.chest);
    const transportContext = {
      globalAlpha: 1, save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
    };
    const caravanAt = p => {
      const cells = [];
      for (const front of [false, true]) {
        drawNaniteDeliveries(transportContext, deliveries, {
          draw(context, x, y, size, angle, roll, closure, tone) {
            if (context.globalAlpha <= .45) return;
            const ix = Math.floor(x / 300 * width), iy = Math.floor(y / 450 * height);
            const alpha = ix >= 0 && iy >= 0 && ix < width && iy < height ? pixels[(iy * width + ix) * 4 + 3] : 0;
            cells.push({ x, y, size, angle, roll, closure, tone, front, outside: alpha < 64 });
          },
        }, 300, 450, p, front);
      }
      return cells;
    };
    const early = caravanAt(.175);
    const shoulder = caravanAt(.32);
    const forearm = caravanAt(.49);
    for (const stage of [early, shoulder, forearm]) {
      assert.ok(stage.some(cell => cell.size > 22), "a three-dimensional leading clamp reads at phone size");
      assert.ok(stage.some(cell => cell.size < 8), "smaller following links show the decreasing pitch");
      assert.ok(stage.some(cell => cell.front) && stage.some(cell => !cell.front));
      assert.ok(stage.some(cell => cell.outside && cell.size > 8), "the train travels beyond the supplied silhouette");
    }
    assert.deepEqual(caravanAt(.32), shoulder);
    assert.deepEqual(caravanAt(0), []);
    assert.deepEqual(caravanAt(1), []);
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

test("a decoded nanite atlas repaints a paused slider once without changing its value", () => {
  const env = environment();
  try {
    env.range.value = "490";
    env.range.fire("input");
    env.frame();
    const sheet = env.images.find(image => image.src.endsWith("/astra18-cells.webp"));
    assert.ok(sheet);
    assert.equal(env.frames.size, 0);
    sheet.width = sheet.naturalWidth = 7 * 64;
    sheet.height = sheet.naturalHeight = 12 * 64;
    const previousDraws = env.canvas.context.calls;
    sheet.onload();
    assert.equal(env.frames.size, 1);
    env.frame();
    assert.ok(env.canvas.context.calls > previousDraws, "the decoded finish replaces its fallback");
    assert.equal(env.range.value, "490");
    assert.equal(env.frames.size, 0);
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
