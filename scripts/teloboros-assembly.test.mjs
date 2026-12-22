import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import sharp from "sharp";
import { ASSEMBLY_BEATS } from "../src/lib/rexonance-resonance.js";
import { NANITE_SKIN_GROUP_BEAT } from "../src/lib/nanite-skin.ts";
import { createTeloborosArmorMorph } from "../src/lib/teloboros-armor-morph.ts";
import { TeloborosFormPlayhead } from "../src/lib/teloboros-form-playhead.ts";
import {
  ASSEMBLY_COMPLETE,
  ASSEMBLY_FORMS,
  ASSEMBLY_PHASES,
  assemblyEngineProgress,
  assemblyPhase,
  assemblyScrollProgress,
  mountTeloborosAssembly,
  reduceAssembly,
} from "../src/components/teloboros-saga/teloboros-assembly-engine.ts";
import {
  TELOBOROS_FORM_CHAIN,
  TELOBOROS_PALETTE,
  TELOBOROS_SKIN_STYLE,
  teloborosAssemblyConfig,
  teloborosSkinGeneration,
} from "../src/lib/teloboros-rx-engine.ts";
import {
  TELOBOROS_RX_ASSETS,
  TELOBOROS_RX_DRIVER,
  TELOBOROS_RX_FORMS,
  TELOBOROS_RX_ORNAMENTS,
  TELOBOROS_RX_PIECES,
  TELOBOROS_RX_SIZE,
  TELOBOROS_RX_TILE,
} from "../src/lib/teloboros-rx-suit.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const publicFile = (path) => new URL(`../public${new URL(path, "https://deception.invalid").pathname}`, import.meta.url);

test("the final Ultra armor upgrade gets more time without moving any of the Max or initial formation beats", () => {
  let previous = -1;
  for (let i = 0; i <= 1000; i++) {
    const point = i / 1000;
    assert.equal(assemblyEngineProgress(point, "max"), point);
    const ultra = assemblyEngineProgress(point, "ultra");
    assert.ok(ultra >= previous);
    if (point <= 0.82 || point >= 0.975) assert.equal(ultra, point);
    previous = ultra;
  }
  assert.equal(assemblyEngineProgress(0.874, "ultra"), ASSEMBLY_BEATS.form[0]);
  assert.equal(assemblyEngineProgress(0.975, "ultra"), ASSEMBLY_BEATS.form[1]);
  assert.ok((0.975 - 0.874) * 11500 > 1100);
});

test("changing direction keeps the visible armor position and brakes before reversing", () => {
  const head = new TeloborosFormPlayhead();
  for (let i = 0; i < 18; i++) head.follow(1, 16);
  const halfway = head.progress;
  assert.ok(halfway > 0.35 && halfway < 0.75);
  assert.equal(head.follow(0, 0), halfway, "a new choice does not snap the armor");
  assert.ok(head.follow(0, 8) > halfway, "the previous movement brakes instead of instantly reversing");
  for (let i = 0; i < 12; i++) head.follow(0, 16);
  assert.ok(head.progress < halfway);
  for (let i = 0; i < 100; i++) head.follow(0, 16);
  assert.equal(head.progress, 0);
  assert.ok(head.settled);
  head.snap(0);
  assert.ok(head.follow(1, 9000) < 0.1, "a background or delayed frame cannot skip the shape change");
});

// Record the Canvas calls that distinguish fixed artwork, local opacity masks
// and detached cell geometry. The real browser suite also scrubs the composed pixels.
function recordFormSwitch() {
  const canvases = [];
  let probe;
  let reads = 0;
  let frame;

  function context(canvas) {
    let source;
    let path;
    return {
      clearRect() {}, save() {}, restore() {},
      drawImage(image, ...box) {
        source = image;
        if (image.form && canvas !== probe) frame.draws.push([image.form, ...box]);
      },
      getImageData() {
        reads++;
        return { data: source.pixels };
      },
      createImageData(width, height) {
        return { data: new Uint8ClampedArray(width * height * 4) };
      },
      putImageData(image) { frame.masks.push(image.data.slice()); },
      beginPath() { path = []; },
      moveTo(x, y) { path.push([x, y]); },
      lineTo(x, y) { path.push([x, y]); },
      closePath() {},
      fill() {
        frame.fragments.push({ path, color: this.fillStyle, alpha: this.globalAlpha });
      },
    };
  }

  const renderer = createTeloborosArmorMorph({
    createElement() {
      const canvas = { width: 0, height: 0 };
      const brush = context(canvas);
      canvas.getContext = (_kind, options) => {
        if (options?.willReadFrequently) probe = canvas;
        return brush;
      };
      canvases.push(canvas);
      return canvas;
    },
  });
  const output = context(null);
  return {
    renderer, canvases, probe,
    get reads() { return reads; },
    draw(max, ultra, progress) {
      frame = { draws: [], masks: [], fragments: [] };
      renderer.draw(output, max, ultra, 390, 585, progress);
      return frame;
    },
  };
}

test("the two original silhouettes switch under a repeatable field of flying armor cells", async () => {
  const view = recordFormSwitch();
  const { width, height } = view.probe;
  const artwork = async (form) => ({
    form,
    pixels: await sharp(readFileSync(publicFile(ASSEMBLY_FORMS[form].src)))
      .resize(width, height, { fit: "fill" }).ensureAlpha().raw().toBuffer(),
  });
  const [max, ultra] = await Promise.all([artwork("max"), artwork("ultra")]);
  const nativeDraw = (form) => [form, 0, 0, 390, 585];

  assert.deepEqual(view.draw(max, ultra, 0), { draws: [nativeDraw("max")], masks: [], fragments: [] });
  assert.deepEqual(view.draw(max, ultra, 1), { draws: [nativeDraw("ultra")], masks: [], fragments: [] });
  assert.equal(view.reads, 0, "a still frame does not sample either image");

  const atBelt = view.draw(max, ultra, 0.39);
  assert.deepEqual(atBelt.draws, [nativeDraw("max"), nativeDraw("ultra")]);
  const [leaving, arriving] = atBelt.masks;
  const alpha = (mask, x, y) => mask[4 * (Math.floor(y * height) * width + Math.floor(x * width)) + 3];
  assert.equal(alpha(arriving, 0.5, 0.25), 255, "the reactor has already seated");
  assert.equal(alpha(leaving, 0.5, 0.127), 255, "the visor still belongs to the first form");
  for (const [x, y] of [[0.37, 0.38], [0.63, 0.38], [0.5, 0.396], [0.5, 0.346], [0.5, 0.42]]) {
    assert.equal(alpha(arriving, x, y), alpha(arriving, 0.5, 0.38), "both wings and the central driver change in one beat");
    const total = alpha(leaving, x, y) + alpha(arriving, x, y);
    assert.ok(Math.abs(total - 255) <= 1, "the driver is solid throughout its handoff");
  }
  assert.ok(atBelt.fragments.some(({ path, alpha }) => path.length === 6 && alpha > 0.15));
  const later = view.draw(max, ultra, 0.61);
  assert.notDeepEqual(later.fragments, atBelt.fragments);
  assert.notDeepEqual(later.masks[1], arriving);
  assert.deepEqual(view.draw(max, ultra, 0.39), atBelt, "a reversal retraces every cell and both masks");
  assert.equal(view.reads, 2, "reversing reuses the sampled originals");

  const empty = { form: "empty", pixels: new Uint8ClampedArray(width * height * 4) };
  assert.deepEqual(view.draw(empty, empty, 0.39).fragments, [], "empty space emits no cells");
  view.renderer.dispose();
  assert.ok(view.canvases.every((canvas) => canvas.width === 0 && canvas.height === 0));
});

test("an unavailable pixel read leaves the local art switch and its final frame usable", () => {
  const view = recordFormSwitch();
  const max = {
    form: "max",
    get pixels() { throw new DOMException("readback denied", "SecurityError"); },
  };
  const ultra = { form: "ultra" };
  const middle = view.draw(max, ultra, 0.5);
  assert.equal(middle.masks.length, 2);
  assert.deepEqual(middle.fragments, []);
  assert.deepEqual(view.draw(max, ultra, 1).draws, [["ultra", 0, 0, 390, 585]]);
  view.renderer.dispose();
  assert.ok(view.canvases.every((canvas) => canvas.width === 0 && canvas.height === 0));
});

// Owner (2026-12-03): 「レクソナンスサーガの装着をエスクエーサーにも適用して」.
test("the suit-up is Rexonance's engine with S-Quasar's suit, on an exact playhead", () => {
  const engine = read("src/lib/teloboros-rx-engine.ts");
  assert.match(engine, /mountRexonanceAssembly\(/);
  assert.match(engine, /directProgress: true/);
  assert.match(engine, /createNaniteSkinGeneration\(/);
  const config = teloborosAssemblyConfig();
  assert.equal(config.generation, teloborosSkinGeneration);
  assert.deepEqual(config.size, TELOBOROS_RX_SIZE);
  assert.equal(config.maskTile, TELOBOROS_RX_TILE);
  assert.equal(config.pieces.length, TELOBOROS_RX_PIECES.length);
  // The driver is worn from the first frame, and only the driver.
  assert.deepEqual(config.pieces.filter((piece) => piece.preset).map((piece) => piece.id), [...TELOBOROS_RX_DRIVER]);
  assert.deepEqual([...config.forms.chain], [...TELOBOROS_FORM_CHAIN]);
  assert.equal(config.forms.ultra, TELOBOROS_RX_FORMS.ultra);
  assert.deepEqual([...config.ornaments], [...TELOBOROS_RX_ORNAMENTS]);
  // Every plate's group has a beat in the skin's plan (no stray group).
  for (const piece of TELOBOROS_RX_PIECES) assert.ok(piece.group in NANITE_SKIN_GROUP_BEAT, piece.id);
  // The page's section and the entry never import the 12-02 engine.
  for (const gone of ["teloboros-liquid", "teloboros-nanites", "teloboros-nanite-transport", "teloboros-armor-seams", "teloboros-winding", "teloboros-circuit", "teloboros-entry-formation"]) {
    assert.ok(!existsSync(new URL(`../src/components/teloboros-saga/${gone}.ts`, import.meta.url)), gone);
    for (const source of ["src/components/teloboros-saga/teloboros-assembly-engine.ts", "src/components/teloboros-saga/teloboros-entry-sequence.tsx", "src/components/teloboros-saga/teloboros-assembly.tsx"])
      assert.ok(!read(source).includes(gone), `${source} imports ${gone}`);
  }
  assert.ok(!existsSync(publicFile("/teloboros-saga/astra18-cells.webp")));
});

test("the suit's pictures are the owner's art, in one frame, and the plates tile it", async () => {
  for (const src of [...TELOBOROS_RX_ASSETS, TELOBOROS_RX_FORMS.ultra]) {
    assert.ok(existsSync(publicFile(src)), src);
  }
  for (const src of [TELOBOROS_RX_ASSETS[0], TELOBOROS_RX_ASSETS[1], TELOBOROS_RX_FORMS.ultra, TELOBOROS_RX_ASSETS[3]]) {
    const meta = await sharp(readFileSync(publicFile(src))).metadata();
    assert.deepEqual([meta.width, meta.height], [TELOBOROS_RX_SIZE.width, TELOBOROS_RX_SIZE.height], src);
  }
  // The delivered figure is the owner's armor.webp, resampled, not repainted.
  const [owner, figure] = await Promise.all([
    sharp(readFileSync(publicFile(ASSEMBLY_FORMS.max.src))).resize(64, 96, { fit: "fill" }).ensureAlpha().raw().toBuffer(),
    sharp(readFileSync(publicFile(TELOBOROS_RX_ASSETS[0]))).resize(64, 96, { fit: "fill" }).ensureAlpha().raw().toBuffer(),
  ]);
  let diff = 0;
  for (let i = 0; i < owner.length; i += 1) diff += Math.abs(owner[i] - figure[i]);
  assert.ok(diff / owner.length < 4, `mean difference ${diff / owner.length}`);
  for (const piece of TELOBOROS_RX_PIECES) {
    assert.ok(piece.x >= 0 && piece.y >= 0 && piece.x + piece.w <= TELOBOROS_RX_SIZE.width && piece.y + piece.h <= TELOBOROS_RX_SIZE.height, piece.id);
    const bits = Buffer.from(piece.tiles, "base64");
    assert.ok(bits.some(Boolean), `${piece.id} carries art`);
  }
  // The head is its own plate and lands last (the helmet beat).
  assert.ok(TELOBOROS_RX_PIECES.some((piece) => piece.group === "helm"));
});

test("S-Quasar's palette: water-blue, violet, gold — nothing saturated red lights or flashes", () => {
  const red = ([r, g, b]) => r > 200 && g < 110 && b < 110;
  for (const tone of TELOBOROS_PALETTE.tones) assert.ok(!red(tone), String(tone));
  for (const css of [...TELOBOROS_PALETTE.rings, ...TELOBOROS_PALETTE.reactorMotes, ...TELOBOROS_PALETTE.lightArms, TELOBOROS_SKIN_STYLE.line]) {
    const [r, g, b] = css.match(/\d+/g).map(Number);
    assert.ok(!red([r, g, b]), css);
  }
  assert.ok(!red(TELOBOROS_SKIN_STYLE.glint));
});

test("the phases follow the engine's beats and end on its completion", () => {
  assert.equal(ASSEMBLY_COMPLETE, ASSEMBLY_BEATS.complete);
  assert.equal(assemblyPhase(ASSEMBLY_BEATS.deus[0] - 0.001), 0);
  assert.equal(assemblyPhase(ASSEMBLY_BEATS.deus[0]), 1);
  assert.equal(assemblyPhase(ASSEMBLY_BEATS.complete - 0.001), 3);
  assert.equal(assemblyPhase(ASSEMBLY_BEATS.complete), 4);
  for (let p = 0; p <= 1; p += 0.01) assert.ok(assemblyPhase(p) >= assemblyPhase(Math.max(0, p - 0.01)));
});

test("the section keeps the art-exact end, the close-up and the still tiers", () => {
  const component = read("src/components/teloboros-saga/teloboros-assembly.tsx");
  const controller = read("src/components/teloboros-saga/teloboros-assembly-engine.ts");
  const sheet = read("src/styles-teloboros-assembly.css");
  // The owner's own picture stands in the same rect as the engine's figure
  // and is what shows at rest at 100 %.
  assert.match(component, /className="tb-assembly__still" src=\{ASSEMBLY_FORMS/);
  assert.match(component, /className="rzn-under"/);
  assert.match(component, /className="rzn-driver-standin"/);
  assert.match(component, /className="rzn-canvas"/);
  assert.match(controller, /if \(p >= 0\.86 && stillDecoded\(\) && p >= 0\.999\) root\.dataset\.end = "true"/);
  assert.match(sheet, /:not\(\[data-end\]\) \.tb-assembly__still \{ opacity: 0; \}/);
  assert.match(sheet, /\.tb-assembly__engine \{[^}]*width: min\(100cqw, 100cqh \* 2 \/ 3\); height: min\(100cqh, 100cqw \* 1\.5\)/);
  assert.equal(ASSEMBLY_FORMS.max.src, "/teloboros-saga/armor.webp?v=20261205");
  assert.equal(ASSEMBLY_FORMS.ultra.src, "/teloboros-saga/ultra-armor.webp");
  // The close-up moves the stage, by progress, and returns to identity.
  assert.match(controller, /stage\.style\.transform = `translate\(\$\{x\}px, \$\{y\}px\) scale\(\$\{CLOSE_UP\}\)`/);
  assert.match(controller, /stage\.style\.transform = "";/);
  // The still tiers never fetch the engine: reduced motion, forced colours, economy.
  assert.match(controller, /return ultraStarsAllowed\(environment\);/);
  const preferences = read("src/components/teloboros-saga/teloboros-ultra.ts");
  assert.match(preferences, /prefers-reduced-motion: reduce[\s\S]*forced-colors: active[\s\S]*worldEffects === "economy"[\s\S]*data-site-motion-disabled/);
  assert.match(controller, /if \(!state\.reduced\) mountRenderer\(\);/);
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
  const owner = readFileSync(new URL("../design/teloboros-saga/owner-text-20261203.txt", import.meta.url), "utf8");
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


// The controller, over a fake document (ported from the 12-02 tests to the
// engine renderer): the engine itself is never fetched here (idle never
// comes), its readiness is played through the host's data attributes.
class Node {
  constructor() {
    this.listeners = new Map();
    this.attributes = new Map();
    this.dataset = {};
    this.style = { setProperty() {}, transform: "" };
    this.value = "1000";
    this.textContent = "";
    this.disabled = true;
    this.hidden = false;
    this.src = "";
    this.events = [];
    this.box = { top: 0, bottom: 2400, height: 2400, width: 1200 };
  }
  addEventListener(type, handler) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(handler);
  }
  removeEventListener(type, handler) { this.listeners.get(type)?.delete(handler); }
  dispatchEvent(event) { this.events.push(event.type); this.fire(event.type); return true; }
  fire(type) { for (const fn of [...(this.listeners.get(type) ?? [])]) fn({ target: this }); }
  setAttribute(name, value) { this.attributes.set(name, value); }
  hasAttribute(name) { return this.attributes.has(name); }
  getAttribute(name) { return name === "src" ? this.src : this.attributes.get(name) ?? null; }
  removeAttribute(name) { this.attributes.delete(name); }
  getBoundingClientRect() { return this.box; }
}

function environment({ reduced = false, covered = false, decodeStill, checkpoint, mount = mountTeloborosAssembly } = {}) {
  const original = new Map();
  const install = (name, value) => {
    original.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  };
  const root = new Node();
  const still = new Node();
  still.src = ASSEMBLY_FORMS.max.src;
  still.complete = true;
  still.naturalWidth = 1024;
  still.decode = decodeStill;
  const host = new Node();
  const stage = new Node();
  stage.box = { top: 0, left: 0, bottom: 750, height: 750, width: 500 };
  const range = new Node();
  const play = new Node();
  const zoom = new Node();
  const link = new Node();
  const output = new Node();
  const description = new Node();
  const figure = new Node();
  figure.box = { ...stage.box };
  const phases = ASSEMBLY_PHASES.map((_, i) => { const n = new Node(); n.dataset.assemblyPhase = String(i); return n; });
  const forms = ["max", "ultra"].map((form) => { const n = new Node(); n.dataset.assemblyForm = form; return n; });
  const nodes = new Map([[".tb-assembly__still", still], [".tb-assembly__engine", host], [".tb-assembly__stage", stage], [".tb-assembly__figure", figure], ['input[type="range"]', range], ["[data-assembly-play]", play], ["[data-assembly-link]", link], ["output", output], ["[data-assembly-description]", description], ["[data-assembly-zoom]", zoom]]);
  nodes.set("[data-assembly-status]", new Node());
  root.querySelector = (selector) => nodes.get(selector) ?? null;
  root.querySelectorAll = (selector) => selector === "[data-assembly-phase]" ? phases : forms;
  root.closest = () => null;
  const html = new Node();
  if (covered) html.dataset.routeCover = "covering";
  const doc = new Node();
  doc.hidden = false;
  doc.documentElement = html;
  root.ownerDocument = doc;
  stage.ownerDocument = doc;
  doc.createElement = () => ({ decode: () => Promise.reject(new Error("Image unavailable")) });
  const frames = new Map();
  const idle = new Map();
  let sequence = 0;
  const media = new Node();
  media.matches = reduced;
  const win = new Node();
  Object.assign(win, {
    innerHeight: 800,
    devicePixelRatio: 1,
    document: doc,
    matchMedia: (query) => (query.includes("reduced-motion") ? media : Object.assign(new Node(), { matches: false })),
    requestAnimationFrame: (callback) => { const id = ++sequence; frames.set(id, callback); return id; },
    cancelAnimationFrame: (id) => frames.delete(id),
    requestIdleCallback: (callback) => { const id = ++sequence; idle.set(id, callback); return id; },
    cancelIdleCallback: (id) => idle.delete(id),
    setTimeout: () => ++sequence,
    clearTimeout: () => {},
  });
  const observers = [];
  class Observer {
    constructor(callback) { this.callback = callback; observers.push(this); }
    observe(target, options) { this.target = target; this.options = options; }
    disconnect() { this.disconnected = true; }
    emit(isIntersecting) { this.callback([{ isIntersecting }]); }
  }
  install("window", win);
  install("document", doc);
  install("IntersectionObserver", Observer);
  class Resize extends Observer {
    targets = new Set();
    observe(target) { this.targets.add(target); }
  }
  install("ResizeObserver", Resize);
  install("MutationObserver", Observer);
  const changes = [];
  const controller = mount(root, { form: "max", checkpoint, onFormChange: (form) => changes.push(form) });
  const mutate = (target) => observers.filter((o) => o.target === target).forEach((o) => o.callback([]));
  return {
    root, host, stage, figure, still, range, play, zoom, link, output, description, phases, forms, frames, idle, media, win, doc, html, observers, controller, changes, mutate,
    frame(now = 16) { const queued = [...frames.values()]; frames.clear(); queued.forEach((fn) => fn(now)); },
    resized(target) {
      for (const observer of observers) {
        if (observer instanceof Resize && observer.targets.has(target)) observer.callback([]);
      }
    },
    ready() { host.dataset.rznState = "live"; host.dataset.rznLoad = "ready"; host.dataset.rznDrawnAt = "0"; mutate(host); },
    restore() {
      controller.dispose();
      for (const [name, descriptor] of original) {
        if (descriptor) Object.defineProperty(globalThis, name, descriptor);
        else delete globalThis[name];
      }
    },
  };
}

test("the engine is fetched only once the page is idle, and never under the route cover", () => {
  const env = environment({ covered: true });
  try {
    assert.equal(env.idle.size, 0, "no preparation while the cover is up");
    delete env.html.dataset.routeCover;
    env.mutate(env.html);
    assert.equal(env.idle.size, 1, "the idle request follows the cover's exit");
    assert.equal(env.root.dataset.render, undefined, "the stand-ins show until the engine has drawn");
    env.ready();
    assert.equal(env.root.dataset.render, "canvas");
  } finally { env.restore(); }
});

for (const recovery of ["online", "reconnecting", "press", "hidden", "dispose"]) {
  test(`a rejected assembly import: ${recovery} keeps only the final suit and held pose`, async (t) => {
    // The real idle callback and retry loader run. Only the two dynamic
    // modules are substituted. The original URL stays failed for this visit.
    const { mountTeloborosAssembly: mount } = await import(
      `../src/components/teloboros-saga/teloboros-assembly-engine.ts?recovery=${recovery}`
    );
    const requests = [];
    let offline = true;
    const stub = (source) => ({ url: "data:text/javascript," + encodeURIComponent(source), shortCircuit: true });
    const hooks = registerHooks({
      resolve(specifier, context, next) {
        if (specifier.endsWith("/teloboros-suit-surge.ts"))
          return stub("export function mountTeloborosSurge() { return null; }");
        if (!specifier.includes("/teloboros-rx-engine.ts")) return next(specifier, context);
        requests.push(specifier);
        if (offline || !specifier.includes("?retry=")) return stub('throw new TypeError("Load failed")');
        return stub(`
          ${recovery === "hidden" ? 'await new Promise(resolve => window.addEventListener("qa-release", resolve));' : ""}
          export function mountTeloborosRxEngine(host, progress) {
          host.mounts = (host.mounts ?? 0) + 1;
          host.pose = [host.dataset.form, progress()];
          Object.assign(host.dataset, { rznLoad: "ready", rznState: "live", rznDrawnAt: String(progress()) });
          return () => {};
        }`);
      },
    });
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const env = environment({ mount });
    const flush = () => new Promise((resolve) => setImmediate(resolve));
    const idle = async () => {
      for (const [id, fn] of env.idle) { env.idle.delete(id); fn(); }
      await flush();
    };
    try {
      const status = env.root.querySelector("[data-assembly-status]");
      env.forms[1].fire("click");
      await idle();
      if (recovery === "press") {
        // The still can already be up when a slow import finally rejects.
        env.host.dataset.rznLoad = "error";
        env.mutate(env.host);
        assert.equal(status.textContent, "", "a pending request cannot be retried yet");
      }
      t.mock.timers.tick(1000);
      if (recovery === "reconnecting") env.win.fire("online");
      await flush();
      env.mutate(env.host);
      env.frame();
      assert.equal(env.host.dataset.rznLoad, "error");
      assert.equal(env.play.disabled, true);
      if (recovery === "reconnecting") assert.equal(status.textContent, "", "already retrying automatically");
      else assert.match(status.textContent, /形態.*再試行/, "a failed engine can be retried with either form");
      assert.equal(requests.length, 2, "one bounded retry, then wait for the reader or network");
      for (let i = 0; i < 5; i++) env.win.fire("resize");
      assert.equal(env.idle.size, recovery === "reconnecting" ? 1 : 0,
        "only a reconnect can restart the failure, never layout changes");
      offline = false;
      if (recovery === "online") {
        env.win.fire("pagehide");
        env.win.fire("online");
        assert.equal(env.idle.size, 0);
        env.win.fire("pageshow");
        assert.equal(env.idle.size, 1, "the hidden reconnect takes effect on return");
      } else if (recovery !== "reconnecting") {
        env.forms[1].fire("click");
        assert.equal(env.idle.size, 1, "the same form can be retried without switching");
      }
      assert.equal(status.textContent, "", "clear the prompt as soon as a retry is accepted");
      await idle();
      for (const index of [0, 1, 0, 1, 1, 0, 0]) env.forms[index].fire("click");
      env.range.value = "613";
      env.range.fire("input");
      env.frame();
      assert.equal(env.idle.size, 0, "all taps share the in-flight request");
      if (recovery === "dispose") env.controller.dispose();
      t.mock.timers.tick(1000);
      await flush();
      if (recovery === "dispose") {
        assert.equal(requests.length, 3, "no new URL requested after disposal");
        assert.equal(env.host.mounts, undefined);
        assert.equal(env.frames.size, 0);
        return;
      }
      assert.equal(requests.length, 4);
      assert.match(requests.at(-1), /teloboros-rx-engine\.ts\?retry=/);
      if (recovery === "hidden") {
        env.win.fire("pagehide");
        env.win.fire("qa-release");
        await flush();
        assert.equal(env.host.mounts, undefined, "a late arrival cannot mount in a hidden page");
        env.win.fire("pageshow");
        await idle();
        assert.equal(requests.length, 4, "return uses the recovered chunk without a new download");
      }
      assert.equal(env.host.mounts, 1);
      assert.deepEqual(env.host.pose, ["standard", 0.613]);
      assert.equal(status.textContent, "");
      assert.equal(env.play.disabled, false);
      assert.deepEqual(env.controller.checkpoint(), { form: "max", progress: 0.613 });
      env.win.fire("online");
      env.forms[0].fire("click");
      assert.equal(env.idle.size, 0);
    } finally {
      env.restore();
      hooks.deregister();
    }
  });
}

test("playback updates only the visible readout changes and keeps the progress style on the slider", () => {
  const env = environment();
  try {
    env.ready();
    env.frame();
    env.range.value = "402";
    env.range.fire("input");
    env.play.fire("click");
    env.frame(100);
    const writes = [];
    for (const node of [env.play, env.description, env.output, ...env.phases]) {
      let value = node.textContent;
      Object.defineProperty(node, "textContent", {
        get: () => value,
        set: (next) => { writes.push(next); value = next; },
      });
      const set = node.setAttribute.bind(node);
      node.setAttribute = (k, v) => { writes.push(k); set(k, v); };
    }
    env.root.style.setProperty = (key) => writes.push(key);
    let track;
    env.range.style.setProperty = (key, value) => { if (key === "--assembly-progress") track = value; };
    env.frame(116);
    assert.deepEqual(writes, [], "no label, phase or inherited stage style changed");
    assert.equal(env.range.value, "403");
    assert.equal(Number(track), 0.402 + 16 / 11500);
    env.frame(148);
    assert.equal(env.output.textContent, "041");
    assert.equal(env.range.getAttribute("aria-valuetext"), "41%、四肢締結");
    assert.deepEqual(writes, ["041"]);
    // Two positions can share a rounded percent but belong to different phases.
    env.range.value = "399";
    env.range.fire("input");
    assert.equal(env.range.getAttribute("aria-valuetext"), "40%、装甲形成");
    env.range.value = "400";
    env.range.fire("input");
    assert.equal(env.range.getAttribute("aria-valuetext"), "40%、四肢締結");
    assert.equal(env.phases[1].getAttribute("aria-pressed"), "false");
    assert.equal(env.phases[2].getAttribute("aria-pressed"), "true");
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
    env.range.value = "700";
    env.range.fire("input");
    env.frame(now += 16);
    assert.equal(env.range.value, "700");
  } finally { env.restore(); }
});

test("each drawn moment asks the engine for one frame at that playhead; the close-up moves only the stage", () => {
  const env = environment();
  try {
    env.ready();
    env.root.box.top = -512;
    env.frame();
    const asked = env.host.events.filter((type) => type === "rexonance:assembly-frame").length;
    assert.ok(asked >= 1);
    for (const view of ["detail", "full"]) {
      env.zoom.fire("click");
      env.frame();
      assert.equal(env.root.dataset.view, view);
      assert.equal(Boolean(env.stage.style.transform), view === "detail");
      assert.equal(env.root.dataset.mode, "scroll");
    }
    assert.equal(env.stage.style.transform, "", "the full view returns to identity");
    // The same pose under the camera is not redrawn; a resize redraws it.
    const settled = env.host.events.length;
    env.frame();
    assert.equal(env.host.events.length, settled);
    env.win.fire("resize");
    env.frame();
    assert.ok(env.host.events.length > settled);
  } finally { env.restore(); }
});

test("a pending idle launch waits for both pageshow and the route cover to clear", () => {
  const env = environment();
  try {
    const pending = [...env.idle.values()][0];
    env.idle.clear();
    env.win.fire("pagehide");
    pending();
    assert.equal(env.idle.size, 0);
    env.html.dataset.routeCover = "covering";
    env.win.fire("pageshow");
    assert.equal(env.idle.size, 0);
    delete env.html.dataset.routeCover;
    env.mutate(env.html);
    assert.equal(env.idle.size, 1, "engine preparation resumes exactly once");
  } finally { env.restore(); }
});

test("restoring motion resets the close-up action to the actual full-body view", () => {
  const env = environment();
  try {
    env.zoom.fire("click");
    env.frame();
    assert.equal(env.zoom.textContent, "全身に戻す");
    env.media.matches = true;
    env.media.fire("change");
    env.media.matches = false;
    env.media.fire("change");
    env.frame();
    assert.equal(env.zoom.textContent, "接合を拡大");
    assert.equal(env.stage.style.transform, "");
    env.zoom.fire("click");
    env.frame();
    assert.equal(env.root.dataset.view, "detail");
  } finally { env.restore(); }
});

test("interleaved taps before a paint keep the last seek and release the only pending frame", () => {
  const env = environment();
  try {
    env.frame();
    for (let tap = 0; tap < 15; tap++) {
      env.play.fire("click");
      env.link.fire("click");
      env.phases[tap % ASSEMBLY_PHASES.length].fire("click");
      assert.equal(env.frames.size, 1);
    }
    env.range.value = "613";
    env.range.fire("input");
    env.win.fire("pagehide");
    assert.equal(env.frames.size, 0);
    env.win.fire("pageshow");
    env.frame(12000);
    assert.equal(env.range.value, "613");
    assert.equal(env.root.dataset.mode, "manual");
    assert.equal(env.frames.size, 0);
  } finally { env.restore(); }
});

test("a cancelled route cover resumes playback, but a document return holds the last pose", () => {
  const env = environment();
  try {
    env.ready();
    env.frame();
    env.range.value = "350";
    env.range.fire("input");
    env.play.fire("click");
    env.frame(100);
    env.frame(116);
    const before = env.range.value;
    env.html.dataset.routeCover = "covering";
    env.mutate(env.html);
    assert.equal(env.frames.size, 0);
    delete env.html.dataset.routeCover;
    env.mutate(env.html);
    env.frame(5000);
    assert.equal(env.range.value, before);
    env.frame(5016);
    assert.ok(Number(env.range.value) > Number(before));
    const lastShown = env.range.value;
    env.win.fire("pagehide");
    env.win.fire("resize");
    assert.equal(env.frames.size, 0);
    env.win.fire("pageshow");
    env.frame(9000);
    assert.equal(env.range.value, lastShown);
    assert.equal(env.root.dataset.mode, "manual");
    assert.equal(env.frames.size, 0);
  } finally { env.restore(); }
});

test("an assembly history checkpoint restores a paused position and only applies to its form", () => {
  const env = environment({ checkpoint: { form: "max", progress: 0.613 } });
  try {
    env.frame();
    assert.equal(env.range.value, "613");
    assert.equal(env.root.dataset.mode, "manual");
    assert.deepEqual(env.controller.checkpoint(), { form: "max", progress: 0.613 });
    env.link.fire("click");
    assert.equal(env.controller.checkpoint(), undefined);
  } finally { env.restore(); }
  const different = environment({ checkpoint: { form: "ultra", progress: 0.25 } });
  try {
    different.frame();
    assert.equal(different.root.dataset.mode, "scroll");
    assert.equal(different.controller.checkpoint(), undefined);
  } finally { different.restore(); }
});

test("idle, invisible and background states schedule no animation; resume preserves playback", () => {
  const env = environment();
  try {
    env.ready();
    env.frame();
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
    env.observers.find((o) => o.target === env.root && o.emit).emit(false);
    assert.equal(env.frames.size, 0);
    env.observers.find((o) => o.target === env.root && o.emit).emit(true);
    env.frame(120000);
    assert.equal(env.root.dataset.mode, "play");
    env.controller.dispose();
    assert.equal(env.frames.size, 0);
    assert.ok(env.observers.every((observer) => observer.disconnected));
  } finally { env.restore(); }
});

test("a form chosen outside assembly updates the engine and still without restarting the playhead", () => {
  const env = environment();
  try {
    env.ready();
    env.frame();
    env.range.value = "620";
    env.range.fire("input");
    env.frame(32);
    env.controller.setForm("ultra");
    assert.deepEqual(env.changes, []);
    assert.equal(env.root.dataset.form, "ultra");
    assert.equal(env.host.dataset.form, "ultra");
    assert.equal(env.still.src, ASSEMBLY_FORMS.ultra.src);
    assert.equal(env.forms[1].attributes.get("aria-pressed"), "true");
    assert.equal(env.range.value, "620");
    env.controller.setForm("max");
    assert.equal(env.host.dataset.form, "standard", "マックス is the engine's base figure");
    assert.equal(env.still.src, ASSEMBLY_FORMS.max.src);
    assert.equal(env.range.value, "620");
  } finally { env.restore(); }
});

test("the assembly Ultra button starts from the undersuit even at the finished pose", () => {
  const env = environment();
  try {
    env.ready();
    env.observers.find((o) => o.target === env.root && o.emit).emit(true);
    env.range.value = "1000";
    env.range.fire("input");
    env.frame();
    assert.equal(env.root.dataset.end, "true");
    env.forms[1].fire("click");
    for (let tap = 0; tap < 12; tap++) env.forms[1].fire("click");
    assert.deepEqual(env.changes, ["ultra"]);
    assert.equal(env.root.dataset.form, "ultra");
    assert.equal(env.host.dataset.form, "ultra");
    assert.equal(env.still.src, ASSEMBLY_FORMS.ultra.src);
    assert.equal(env.forms[1].attributes.get("aria-pressed"), "true");
    assert.equal(env.range.value, "0");
    assert.equal(env.root.dataset.mode, "play");
    env.frame(32);
    assert.equal(env.root.dataset.end, undefined);
    env.frame(64);
    assert.ok(Number(env.range.value) > 0);
    env.range.value = "500";
    env.range.fire("input");
    env.frame(32);
    assert.equal(env.root.dataset.end, undefined);
  } finally { env.restore(); }
});

test("queued Ultra playback waits for the first visible canvas and ignores subsequent draw notifications", () => {
  const env = environment();
  try {
    env.frame();
    env.forms[1].fire("click");
    env.frame(100);
    assert.equal(env.root.dataset.mode, "play");
    assert.equal(env.frames.size, 0, "no clock runs on the stand-in");
    env.host.dataset.rznArming = "under";
    env.ready();
    assert.equal(env.root.dataset.render, undefined);
    assert.equal(env.frames.size, 0);
    delete env.host.dataset.rznArming;
    env.mutate(env.host);
    env.frame(18000);
    assert.equal(env.range.value, "0", "loading time is excluded");
    env.frame(18032);
    assert.ok(Number(env.range.value) > 0);
    env.play.fire("click");
    env.frame(18048);
    env.host.dataset.rznDrawnAt = "0.01";
    env.mutate(env.host);
    assert.equal(env.frames.size, 0, "a paused engine's paint acknowledgment is not another UI frame");
  } finally { env.restore(); }
});

test("an asset failure cancels queued playback and keeps the phase controls available until recovery", () => {
  const env = environment();
  try {
    env.forms[1].fire("click");
    env.host.dataset.rznLoad = "error";
    env.mutate(env.host);
    env.frame();
    assert.equal(env.root.dataset.mode, "manual");
    assert.equal(env.play.disabled, true);
    assert.equal(env.frames.size, 0);
    env.phases[2].fire("click");
    env.frame();
    const pose = env.range.value;
    env.ready();
    env.frame(16000);
    assert.equal(env.play.disabled, false);
    assert.equal(env.range.value, pose);
    assert.equal(env.frames.size, 0);
  } finally { env.restore(); }
});

test("a failed Ultra sheet ends the wait for a canvas without disabling Max or losing the pose", () => {
  const env = environment();
  try {
    env.ready();
    env.frame();
    const watched = env.observers.find((observer) => observer.target === env.host).options.attributeFilter;
    assert.ok(watched.includes("data-rzn-form-load") && watched.includes("data-form"));
    env.zoom.fire("click");
    env.frame();
    env.forms[1].fire("click");
    delete env.host.dataset.rznDrawnAt;
    env.host.dataset.rznFormLoad = "loading";
    env.mutate(env.host);
    env.frame(100);
    assert.equal(env.root.dataset.mode, "play");
    assert.equal(env.frames.size, 0);
    env.host.dataset.rznFormLoad = "error";
    env.mutate(env.host);
    env.frame(8300);
    assert.equal(env.host.dataset.rznLoad, "ready", "only the selected form failed");
    assert.equal(env.root.dataset.mode, "manual");
    assert.equal(env.play.disabled, true);
    assert.equal(env.play.getAttribute("aria-pressed"), "false");
    assert.equal(env.frames.size, 0);
    assert.equal(env.stage.style.transform, "", "the still must fit even if the camera was zoomed");
    assert.equal(env.still.src, ASSEMBLY_FORMS.ultra.src);
    assert.equal(env.root.dataset.end, "fallback");
    env.phases[2].fire("click");
    env.frame();
    assert.equal(env.range.value, "500");
    env.forms[0].fire("click");
    env.ready();
    env.frame();
    assert.equal(env.host.dataset.form, "standard");
    assert.equal(env.play.disabled, false, "a stale Ultra error cannot disable Max");
    assert.equal(env.root.dataset.render, "canvas");
    assert.equal(env.root.dataset.end, undefined);
    assert.equal(env.root.dataset.mode, "manual");
    assert.equal(env.range.value, "500");
    assert.equal(env.zoom.textContent, "接合を拡大");
  } finally { env.restore(); }
});

test("Max can play from zero after Ultra fails without painting a frame", () => {
  const env = environment();
  try {
    env.ready();
    env.frame();
    env.forms[1].fire("click");
    delete env.host.dataset.rznDrawnAt;
    env.host.dataset.rznFormLoad = "error";
    env.mutate(env.host);
    env.frame(100);
    assert.equal(env.root.dataset.mode, "manual");
    assert.equal(env.range.value, "0");
    assert.equal(env.frames.size, 0);
    assert.equal(env.play.disabled, true);
    assert.equal(env.root.dataset.end, "fallback");
    assert.equal(env.still.src, ASSEMBLY_FORMS.ultra.src);

    // Observe the selection before the engine clears its previous form error.
    env.forms[0].fire("click");
    env.mutate(env.host);
    env.frame(132);
    assert.equal(env.host.dataset.form, "standard");
    assert.equal(env.root.querySelector("[data-assembly-status]").textContent, "");
    assert.equal(env.still.src, ASSEMBLY_FORMS.max.src);
    assert.equal(env.root.dataset.end, undefined);
    assert.equal(env.play.disabled, false);
    env.play.fire("click");
    env.frame(164);
    assert.equal(env.range.value, "0", "the engine has not painted Max yet");
    delete env.host.dataset.rznFormLoad;
    env.ready();
    env.frame(12000);
    assert.equal(env.range.value, "0", "exclude the wait for the first Max frame");
    env.frame(12032);
    assert.equal(env.root.dataset.mode, "play");
    assert.equal(env.root.dataset.render, "canvas");
    assert.ok(Number(env.range.value) > 0);
    assert.equal(env.frames.size, 1);
  } finally { env.restore(); }
});

test("an Ultra retry keeps the original visible until the same manual pose is drawn again", () => {
  const env = environment();
  try {
    const status = env.root.querySelector("[data-assembly-status]");
    env.ready();
    env.frame();
    env.forms[1].fire("click");
    delete env.host.dataset.rznDrawnAt;
    env.host.dataset.rznFormLoad = "error";
    env.mutate(env.host);
    env.frame();
    env.phases[2].fire("click");
    env.frame();
    assert.equal(env.root.dataset.end, "fallback");
    assert.match(status.textContent, /ウルトラ.*再試行/);
    env.forms[1].fire("click");
    assert.equal(env.host.events.at(-1), "rexonance:assembly-form-retry");
    assert.deepEqual(env.changes, ["ultra"], "a retry is not a selection change");
    env.host.dataset.rznFormLoad = "loading";
    env.mutate(env.host);
    env.frame();
    assert.equal(status.textContent, "");
    assert.equal(env.root.dataset.end, "fallback");
    env.host.dataset.rznFormLoad = "ready";
    env.mutate(env.host);
    env.frame();
    assert.equal(env.root.dataset.end, "fallback");
    env.ready();
    env.frame();
    assert.equal(env.root.dataset.end, "fallback", "frame zero is stale after seeking to the third phase");
    env.host.dataset.rznDrawnAt = "0.5";
    env.mutate(env.host);
    env.frame();
    assert.equal(env.root.dataset.end, undefined);
    assert.equal(env.root.dataset.render, "canvas");
    assert.equal(env.range.value, "500");
    assert.equal(env.root.dataset.mode, "manual");
    assert.equal(env.play.disabled, false);
  } finally { env.restore(); }
});

test("seeking during recovery keeps the Ultra picture until the requested pose reaches the canvas", () => {
  const env = environment();
  try {
    const change = (load, at) => {
      env.host.dataset.rznFormLoad = load;
      if (at === undefined) delete env.host.dataset.rznDrawnAt;
      else env.host.dataset.rznDrawnAt = String(at);
      env.mutate(env.host);
    };
    const seek = (value) => {
      env.range.value = String(value);
      env.range.fire("input");
    };
    env.ready();
    env.frame();
    env.forms[1].fire("click");
    change("error");
    env.frame();
    seek(500);
    env.frame();
    change("loading");
    env.frame();
    change("ready", 0.5);
    seek(860); // Newer than the engine's reply, still in the same frame.
    env.frame();
    assert.equal(env.root.dataset.end, "fallback");
    change("ready", 0.86);
    env.frame();
    assert.equal(env.root.dataset.end, "fallback", "the upgrade has its own timing");
    change("ready", assemblyEngineProgress(0.86, "ultra"));
    env.frame();
    assert.equal(env.root.dataset.end, undefined);
    assert.equal(env.root.dataset.render, "canvas");
    assert.equal(env.range.value, "860");
    assert.equal(env.frames.size, 0);
  } finally { env.restore(); }
});

test("only an explicit Ultra retry asks again for a failed full-size picture", async () => {
  let attempts = 0;
  const env = environment({ decodeStill: () => ++attempts === 1 ? Promise.reject(new Error()) : Promise.resolve() });
  try {
    env.ready();
    env.frame();
    env.forms[1].fire("click");
    delete env.host.dataset.rznDrawnAt;
    env.host.dataset.rznFormLoad = "error";
    env.mutate(env.host);
    env.frame();
    await Promise.resolve();
    env.phases[2].fire("click");
    env.frame();
    assert.equal(attempts, 1);
    assert.equal(env.root.dataset.end, undefined);
    env.forms[1].fire("click");
    env.host.dataset.rznFormLoad = "loading";
    env.mutate(env.host);
    env.frame();
    await Promise.resolve();
    env.frame();
    assert.equal(attempts, 2);
    assert.equal(env.root.dataset.end, "fallback");
    assert.equal(env.frames.size, 0);
  } finally { env.restore(); }
});

test("the Ultra original can finish decoding during a retry", async () => {
  let decoded;
  const env = environment({ decodeStill: () => new Promise(resolve => { decoded = resolve; }) });
  try {
    env.ready();
    env.frame();
    env.forms[1].fire("click");
    delete env.host.dataset.rznDrawnAt;
    env.host.dataset.rznFormLoad = "error";
    env.mutate(env.host);
    env.frame();
    assert.equal(env.root.dataset.end, undefined, "never cover the stage with an undecoded still");
    env.host.dataset.rznFormLoad = "loading";
    env.mutate(env.host);
    env.frame();
    decoded();
    await Promise.resolve();
    env.frame();
    assert.equal(env.root.dataset.end, "fallback");
    env.host.dataset.rznFormLoad = "ready";
    env.ready();
    env.frame();
    assert.equal(env.root.dataset.end, undefined);
  } finally { env.restore(); }
});

test("Ultra loading cannot borrow Max's paint acknowledgment or advance during a retry", () => {
  const env = environment();
  try {
    env.ready();
    env.frame();
    env.forms[1].fire("click");
    env.host.dataset.rznFormLoad = "loading";
    env.mutate(env.host);
    env.frame(100);
    env.frame(164);
    assert.equal(env.range.value, "0");
    assert.equal(env.root.dataset.render, undefined);
    assert.equal(env.frames.size, 0);
    delete env.host.dataset.rznDrawnAt;
    env.host.dataset.rznFormLoad = "ready";
    env.mutate(env.host);
    env.frame(12000);
    assert.equal(env.range.value, "0", "a loaded image is not yet a painted pose");
    env.ready();
    env.frame(13000);
    assert.equal(env.range.value, "0");
    env.frame(13032);
    assert.ok(Number(env.range.value) > 0);
    assert.equal(env.root.dataset.mode, "play");
  } finally { env.restore(); }
});

test("an engine that fails leaves the complete artwork and usable phase controls", () => {
  const env = environment();
  try {
    env.host.dataset.rznLoad = "error";
    env.mutate(env.host);
    env.frame();
    assert.equal(env.root.dataset.render, undefined);
    assert.equal(env.still.src, ASSEMBLY_FORMS.max.src);
    for (const [i, button] of env.phases.entries()) {
      assert.equal(button.disabled, false);
      button.fire("click");
      env.frame(32 + i * 16);
      assert.equal(env.description.textContent, ASSEMBLY_PHASES[i].detail);
    }
  } finally { env.restore(); }
});

test("changing away and back before the next decode ignores the old request for the same URL", async () => {
  const requests = [];
  const env = environment({ decodeStill: () => new Promise(resolve => requests.push(resolve)) });
  try {
    env.ready();
    env.range.value = "1000";
    env.range.fire("input");
    env.frame();
    assert.equal(requests.length, 1);
    env.range.value = "200";
    env.range.fire("input");
    env.controller.setForm("ultra");
    env.controller.setForm("max");
    env.range.value = "1000";
    env.range.fire("input");
    env.frame();
    assert.equal(requests.length, 2);
    requests[0]();
    await Promise.resolve();
    env.frame();
    assert.equal(env.root.dataset.end, undefined);
    requests[1]();
    await Promise.resolve();
    env.frame();
    assert.equal(env.root.dataset.end, "true");
  } finally { env.restore(); }
});

test("an exact still that fails to decode cannot hide the finished engine canvas", async () => {
  const env = environment({ decodeStill: () => Promise.reject(new Error("Unavailable original")) });
  try {
    env.ready();
    env.range.value = "1000";
    env.range.fire("input");
    env.frame();
    await new Promise(resolve => setImmediate(resolve));
    env.frame();
    assert.equal(env.root.dataset.end, undefined);
    assert.equal(env.root.dataset.render, "canvas");
    assert.equal(env.range.value, "1000");
  } finally { env.restore(); }
});

test("reduced motion mounts complete, never fetches the engine, supports still phase inspection and never autoplays", () => {
  const env = environment({ reduced: true });
  try {
    env.frame();
    assert.equal(env.idle.size, 0, "the still tiers never prepare the engine");
    assert.equal(env.range.value, "1000");
    assert.equal(env.play.disabled, true);
    assert.equal(env.root.dataset.reduced, "true");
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

test("the manual inspection camera restores the same device-pixel origin after a detour", () => {
  for (const form of ["max", "ultra"]) {
    const env = environment();
    const { controller, figure, range, stage, win, zoom } = env;
    const seek = (value) => {
      range.value = value;
      range.fire("input");
      env.frame();
      return stage.style.transform;
    };
    try {
      env.ready();
      controller.setForm(form);
      win.devicePixelRatio = 2;
      figure.box = { ...figure.box, width: 350, height: 525 };
      win.fire("resize");
      seek("490");
      zoom.fire("click");
      env.frame();
      const middle = stage.style.transform;
      assert.notEqual(seek("810"), middle);
      assert.equal(seek("490"), middle);
      // Only the available grid row changes. No window or nav resize.
      figure.box = { ...figure.box, height: 514.25 };
      env.resized(figure);
      env.frame();
      assert.notEqual(stage.style.transform, middle);
      figure.box = { ...figure.box, height: 525 };
      env.resized(figure);
      env.frame();
      assert.equal(stage.style.transform, middle);
      assert.equal(middle, "translate3d(-122.5px, -623.5px, 0) scale(2.4)");
    } finally { env.restore(); }
  }
});

test("held detail uses the returned caption layout before ResizeObserver delivery", () => {
  const env = environment();
  const { figure, range, stage, win, zoom } = env;
  const seek = (percent) => {
    range.value = percent;
    range.fire("input");
    env.frame();
    return stage.style.transform;
  };
  try {
    env.ready();
    win.devicePixelRatio = 2;
    figure.box = { ...figure.box, width: 350, height: 525 };
    win.fire("resize");
    seek("490");
    zoom.fire("click");
    env.frame();
    const original = stage.style.transform;
    figure.box = { ...figure.box, height: 514.25 };
    env.resized(figure);
    assert.notEqual(seek("810"), original);
    // The original caption has already changed layout, though WebKit may
    // deliver ResizeObserver after this first paint at the held playhead.
    figure.box = { ...figure.box, height: 525 };
    assert.equal(seek("490"), original);
  } finally { env.restore(); }
});

test("zoomed resize uses the fractional figure, not the transformed stage", () => {
  const env = environment();
  const { figure, stage, root, range, zoom, win } = env;
  const resize = (width, height) => {
    figure.box = { ...figure.box, width, height };
    win.fire("resize");
    env.frame();
  };
  try {
    figure.box = { ...figure.box, width: 370, height: 525.53125 };
    stage.getBoundingClientRect = () => {
      const scale = stage.style.transform ? 2.4 : 1;
      return { ...figure.box, width: figure.box.width * scale, height: figure.box.height * scale };
    };
    env.ready();
    range.value = "490";
    range.fire("input");
    env.frame();
    zoom.fire("click");
    env.frame();
    const original = stage.style.transform;
    assert.match(original, /scale\(2\.4\)/);
    resize(413.703125, 368);
    assert.notEqual(stage.style.transform, original, "the landscape camera is recalculated");
    resize(370, 525.53125);
    assert.equal(stage.style.transform, original, "re-entering portrait restores the exact camera");
    assert.equal(root.dataset.view, "detail");
    assert.equal(range.value, "490");
    zoom.fire("click");
    env.frame();
    assert.equal(stage.style.transform, "");
  } finally { env.restore(); }
});

for (const form of ["max", "ultra"]) {
  test(`${form} resumes the final excerpt inside the full replay threshold`, () => {
    const env = environment();
    try {
      if (form === "ultra") env.forms[1].fire("click");
      env.ready();
      env.phases.at(-1).fire("click");
      env.play.fire("click");
      // 1,600 ms into the 1,610 ms excerpt. The full sequence would already replay.
      for (let now = 16; now <= 1616; now += 16) env.frame(now);
      env.play.fire("click");
      const paused = env.controller.checkpoint();
      assert.equal(paused.form, form);
      assert.ok(paused.progress >= 0.999 && paused.progress < 1);
      assert.equal(env.play.textContent, "再開");
      env.play.fire("click");
      assert.deepEqual(env.controller.checkpoint(), paused);
      env.frame(1632);
      env.frame(1648);
      assert.equal(env.range.value, "1000");
      assert.equal(env.play.textContent, "工程を再生");
      assert.equal(env.frames.size, 0);
      env.play.fire("click");
      assert.equal(env.controller.checkpoint().progress, ASSEMBLY_PHASES.at(-1).from);
      env.range.value = "999";
      env.range.fire("input");
      assert.equal(env.play.textContent, "もう一度再生");
      env.play.fire("click");
      assert.equal(env.range.value, "0");
    } finally { env.restore(); }
  });
}

test("each named excerpt can be paused and replayed while free seeking releases its endpoint", () => {
  const env = environment();
  try {
    env.ready();
    let now = 100;
    const advance = () => env.frame(now += 32);
    for (const [i, phase] of ASSEMBLY_PHASES.entries()) {
      env.phases[i].fire("click");
      assert.equal(Number(env.range.value), phase.at * 1000);
      for (let attempt = 0; attempt < 2; attempt++) {
        env.play.fire("click");
        assert.equal(Number(env.range.value), phase.from * 1000);
        advance();
        advance();
        env.play.fire("click");
        const paused = env.range.value;
        advance();
        assert.equal(env.range.value, paused);
        env.play.fire("click");
        for (let n = 0; n < 160 && env.root.dataset.mode === "play"; n++) advance();
        assert.equal(Number(env.range.value), phase.to * 1000);
        assert.equal(env.play.textContent, "工程を再生");
        assert.equal(env.frames.size, 0);
      }
    }
    env.phases[1].fire("click");
    env.range.value = "620";
    env.range.fire("input");
    env.play.fire("click");
    advance();
    advance();
    assert.ok(Number(env.range.value) > 620);
  } finally { env.restore(); }
});
