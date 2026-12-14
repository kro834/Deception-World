import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("../src/components/gallery/gallery-selection-motion.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;

function events() {
  const callbacks = new Map();
  return {
    addEventListener(name, callback) {
      if (!callbacks.has(name)) callbacks.set(name, new Set());
      callbacks.get(name).add(callback);
    },
    removeEventListener(name, callback) { callbacks.get(name)?.delete(callback); },
    emit(name, event) { for (const callback of callbacks.get(name) ?? []) callback(event); },
  };
}

function setup({ count = 4, hidden = false, reduced = false, economy = false, waapi = true } = {}) {
  let reads = 0;
  const effects = [];
  const animations = [];
  const attributes = new Map();
  const layoutQueue = new Map();
  let layoutId = 0;
  const slots = [];
  let hook = 0;
  const exports = {};
  const environment = {};
  const preference = { ...events(), matches: reduced };
  const document = {
    ...events(), hidden, body: { dataset: {} },
    documentElement: { dataset: { worldEffects: economy ? "economy" : "high" } },
  };
  const window = {
    ...events(), innerWidth: 1000, innerHeight: 700, scrollX: 0, scrollY: 0,
    matchMedia: () => preference,
    setTimeout(callback) { layoutQueue.set(++layoutId, callback); return layoutId; },
    clearTimeout(id) { layoutQueue.delete(id); },
  };
  class Node {
    animate(keyframes, timing) {
      const animation = { target: this, keyframes: structuredClone(keyframes), timing: structuredClone(timing), cancelled: false,
        cancel() { this.cancelled = true; } };
      animations.push(animation);
      return animation;
    }
  }
  const cards = Array.from({ length: count }, (_, index) => Object.assign(new Node(), {
    name: String(index), dataset: { galleryArtwork: String(index) }, left: 100 + index * 10, top: 200,
    getBoundingClientRect() { reads++; return { left: this.left, top: this.top, bottom: this.top + 130 }; },
  }));
  const stage = Object.assign(new Node(), { name: "stage", contains: (node) => node === stage });
  const active = { offsetWidth: 72, offsetHeight: 40, offsetLeft: 16, offsetTop: 2 };
  const marker = { style: {} };
  const refs = {
    grid: { current: { querySelectorAll: () => cards, contains: (node) => cards.includes(node) } },
    filters: { current: { querySelector: (selector) => selector.startsWith("button") ? active : marker, querySelectorAll: () => [active] } },
    stage: { current: stage }, direction: { current: 1 },
  };
  let collection = "standard:all";
  let category = "all";
  let selection = null;

  function effect(callback, deps) {
    const index = hook++;
    const slot = slots[index];
    if (slot && deps?.every((dep, i) => Object.is(dep, slot.deps[i]))) return;
    effects.push(() => {
      slot?.cleanup?.();
      slots[index] = { deps, cleanup: callback() };
    });
  }
  const react = {
    useRef(current) { const index = hook++; return slots[index] ?? (slots[index] = { current }); },
    useEffect: effect,
    useLayoutEffect: effect,
  };
  Object.assign(environment, {
    exports, require: () => react, document, window, Node,
    Element: waapi ? Node : class NoAnimationElement {},
    MutationObserver: class {
      constructor(callback) { this.callback = callback; }
      observe(target, options) { attributes.set(target, { callback: this.callback, filter: options.attributeFilter }); }
      disconnect() { attributes.clear(); }
    },
    ResizeObserver: class { constructor(callback) { environment.filterResize = callback; } observe() {} disconnect() {} },
  });
  runInNewContext(code, environment);
  function mutate(target, name) {
    const observation = attributes.get(target);
    if (observation?.filter.includes(name)) observation.callback();
  }

  return {
    cards, active, marker, stage, animations, reads: () => reads,
    render(next = {}) {
      ({ collection = collection, category = category, selection = selection } = next);
      if (next.direction !== undefined) refs.direction.current = next.direction;
      hook = 0;
      exports.useGallerySelectionMotion(refs.grid, refs.filters, refs.stage, collection, category, selection, refs.direction);
      for (const effect of effects.splice(0)) effect();
    },
    focus(node) { document.emit("focusin", { target: node }); },
    lockViewer(locked) {
      if (locked) document.body.dataset.galleryViewerLock = "true";
      else delete document.body.dataset.galleryViewerLock;
      mutate(document.body, "data-gallery-viewer-lock");
    },
    resize({ width = window.innerWidth, height = window.innerHeight }) {
      window.innerWidth = width;
      window.innerHeight = height;
      window.emit("resize");
      environment.filterResize?.();
    },
    flushLayout() { for (const [id, callback] of layoutQueue) { layoutQueue.delete(id); callback(1); } },
    pendingLayouts: () => layoutQueue.size,
    allowMotion() {
      document.hidden = false;
      preference.matches = false;
      document.documentElement.dataset.worldEffects = "high";
      document.emit("visibilitychange");
      preference.emit("change");
      mutate(document.documentElement, "data-world-effects");
    },
    hide() { document.hidden = true; document.emit("visibilitychange"); },
  };
}

test("opening, paging forward and back, and closing the viewer never remeasure its grid", () => {
  const scene = setup({ count: 32 });
  scene.render();
  assert.equal(scene.reads(), 32, "one baseline snapshot");
  scene.render({ selection: "0" });
  scene.lockViewer(true);
  scene.render({ selection: "1", direction: 1 });
  scene.focus(scene.stage);
  scene.render({ selection: "0", direction: -1 });
  scene.render({ selection: null });
  scene.lockViewer(false);

  assert.equal(scene.reads(), 32, "no card reads across four viewer updates");
  assert.deepEqual(scene.animations.map(({ keyframes, timing, cancelled }) => [keyframes[0].transform, timing.duration, cancelled]), [
    ["translate3d(62px, 0, 0) scale(.96)", 460, true],
    ["translate3d(-62px, 0, 0) scale(.96)", 460, true],
  ]);
});

test("reduced, economy, hidden and unavailable motion skip grid position reads", () => {
  for (const mode of [{ reduced: true }, { economy: true }, { hidden: true }, { waapi: false }]) {
    const scene = setup(mode);
    scene.render();
    scene.render({ collection: "compact:0,1", category: "filtered" });
    scene.render({ selection: "0" });
    scene.render({ selection: "1" });
    scene.render({ selection: null });
    assert.equal(scene.reads(), 0, JSON.stringify(mode));
    assert.equal(scene.animations.length, 0);
    assert.equal(scene.marker.style.transform, "translate(16px, 2px)");
    if (mode.waapi !== false) {
      scene.allowMotion();
      assert.equal(scene.reads(), 4, "seed the visible grid once when motion resumes");
    }
  }
});

test("collection changes retain the FLIP direction, cap, timing, and focus cancellation", () => {
  const scene = setup({ count: 22 });
  scene.render();
  scene.cards[0].left += 210;
  scene.cards[0].top -= 140;
  scene.cards[1].dataset.galleryArtwork = "new";
  scene.cards[2].top = 1000;
  scene.render({ collection: "compact:new-order" });
  assert.equal(scene.reads(), 44);
  assert.equal(scene.animations.length, 18);
  assert.equal(scene.animations[0].keyframes[0].transform, "translate3d(-160px, 100px, 0) scale(0.97)");
  assert.equal(scene.animations[1].keyframes[0].transform, "translate3d(30px, 48px, 0) scale(0.92)");
  assert.deepEqual(scene.animations[1].timing, { duration: 520, delay: 28, easing: "cubic-bezier(.16,1,.3,1)", fill: "backwards" });
  assert.equal(scene.animations.at(-1).timing.delay, 196);
  scene.focus(scene.cards[0]);
  assert.ok(scene.animations.every(({ cancelled }) => cancelled));
});

test("horizontal resize updates the baseline once and retains the responsive marker", () => {
  const scene = setup();
  scene.render();
  scene.cards[0].left = 250;
  scene.active.offsetTop = 48;
  for (const width of [950, 900, 850]) scene.resize({ width });
  assert.equal(scene.pendingLayouts(), 1);
  assert.equal(scene.reads(), 4);
  scene.flushLayout();
  assert.equal(scene.reads(), 8);
  assert.equal(scene.marker.style.transform, "translate(16px, 48px)");
  scene.cards[0].left = 120;
  scene.render({ collection: "spacious:all" });
  assert.equal(scene.animations[0].keyframes[0].transform, "translate3d(130px, 0px, 0) scale(0.97)");
  scene.render({ selection: "0" });
  scene.cards[0].left = 210;
  scene.resize({ width: 700 });
  scene.flushLayout();
  assert.equal(scene.reads(), 12, "rotation while viewing does not snapshot a locked background");
  scene.render({ selection: null });
  assert.equal(scene.reads(), 16, "a real rotation is measured once the view closes");
});

test("repeated height-only resizes neither measure cards nor schedule a later snapshot", () => {
  const scene = setup();
  scene.render();
  for (const selection of [null, "0", "1", null]) {
    scene.render({ selection });
    for (const height of [695, 680, 650, 580, 500, 550, 650, 700]) {
      scene.resize({ height });
      assert.equal(scene.pendingLayouts(), 0);
      scene.flushLayout();
    }
  }
  assert.equal(scene.reads(), 4);
});

test("changing the collection while viewing waits for the unlocked grid", () => {
  const scene = setup();
  scene.render();
  scene.render({ selection: "0" });
  scene.cards.pop();
  scene.render({ collection: "standard:favorites", selection: "0" });
  scene.render({ selection: "1" });
  assert.equal(scene.reads(), 4);
  assert.ok(scene.animations.every(({ target }) => target === scene.stage));
  scene.render({ selection: null });
  assert.equal(scene.reads(), 7, "closing snapshots the three retained cards once");
});

test("a cleared viewer selection waits until the body lock is actually removed", () => {
  const scene = setup();
  scene.render();
  scene.render({ selection: "0" });
  scene.lockViewer(true);
  scene.cards.pop();
  scene.render({ collection: "standard:favorites", selection: "0" });
  scene.render({ selection: null });
  scene.resize({ width: 750 });
  scene.flushLayout();
  assert.equal(scene.reads(), 4, "the delayed page release still keeps the background fixed");
  scene.lockViewer(false);
  scene.flushLayout();
  assert.equal(scene.reads(), 7, "release reads the retained cards once regardless of pending resize");
});

test("hiding the document cancels an unfinished reorder and skips later reads", () => {
  const scene = setup();
  scene.render();
  scene.render({ collection: "compact:all" });
  scene.hide();
  scene.render({ collection: "spacious:all" });
  assert.equal(scene.reads(), 8);
  assert.ok(scene.animations.every(({ cancelled }) => cancelled));
});
