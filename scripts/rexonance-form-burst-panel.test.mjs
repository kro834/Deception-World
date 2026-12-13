import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import {
  FORM_BURST_FADE_MS,
  formBurstKind,
} from "../src/lib/rexonance-form-burst-loader.ts";
import { releasePendingImage } from "../src/lib/release-pending-images.js";

const source = new URL("../src/components/rexonance-saga/rexonance-form-burst.tsx", import.meta.url);
const compiled = ts.transpileModule(readFileSync(source, "utf8"), {
  compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS,
  },
}).outputText;

const pictures = {
  max: { image: "/max.webp", alt: "MAX art" },
  ultra: { image: "/ultra.webp", alt: "ULTRA art" },
};
const responsive = (src) => ({ srcSet: src.replace(".webp", "-640.webp") + " 640w", sizes: "40vw" });

async function mountPanel(from, to, { unavailable = false, panel = { dataset: {} } } = {}) {
  const attrs = { src: pictures[to].image, ...responsive(pictures[to].image) };
  const srcChanges = [];
  const img = {
    style: { visibility: "" },
    alt: pictures[to].alt,
    getAttribute: (name) => attrs[name === "srcset" ? "srcSet" : name] ?? null,
    removeAttribute: (name) => delete attrs[name === "srcset" ? "srcSet" : name],
    closest: () => panel,
    get src() { return attrs.src; },
    set src(value) { attrs.src = value; srcChanges.push(value); },
    get srcset() { return attrs.srcSet; },
    set srcset(value) { attrs.srcSet = value; },
    get sizes() { return attrs.sizes; },
    set sizes(value) { attrs.sizes = value; },
  };
  const figure = { dataset: {}, querySelector: () => img };
  const timers = new Set();
  let burst;
  let cancels = 0;
  let dispose;
  const stage = {
    playFormBurst(options) {
      burst = options;
      if (unavailable) return null;
      return { cancel() { cancels += 1; } };
    },
  };
  const modules = {
    react: {
      useRef: () => ({ current: { parentElement: figure } }),
      useLayoutEffect: (effect) => { dispose = effect(); },
    },
    "react/jsx-runtime": { jsx: () => null },
    "@/lib/rexonance-form-burst-loader": {
      FORM_BURST_FADE_MS, formBurstKind, formBurst: { stage }, formBurstCalm: () => false,
    },
    "@/lib/release-pending-images": { releasePendingImage },
  };
  class Image {
    naturalWidth = 1086;
    naturalHeight = 1448;
    complete = false;
    constructor() {
      queueMicrotask(() => {
        this.complete = true;
        this.onload?.();
      });
    }
    decode() { return Promise.resolve(); }
    removeAttribute(name) { delete this[name]; }
  }
  const exports = {};
  runInNewContext(compiled, {
    exports, Image,
    require: (name) => modules[name],
    document: { hidden: false },
    window: {
      matchMedia: () => ({ matches: false }),
      setTimeout: (callback) => { timers.add(callback); return callback; },
      clearTimeout: (callback) => timers.delete(callback),
    },
    getComputedStyle: () => ({ objectPosition: "50% 50%", objectFit: "contain", position: "relative" }),
  });
  exports.RexonanceFormBurst({ from, to, delay: 380, pictures, responsive });
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(burst);
  assert.equal(timers.size, 0);
  return {
    figure, img, panel, srcChanges, dispose,
    show: () => burst.onShown(),
    finish() {
      // The stage's finish calls onSwap and onDone even when it has no frame.
      burst.onSwap();
      burst.onDone();
    },
    get cancels() { return cancels; },
  };
}

test("the stage panel shows the selected form if WebGL is lost before its first picture", async () => {
  for (const [from, to] of [["max", "ultra"], ["ultra", "max"]]) {
    const view = await mountPanel(from, to);
    assert.equal(view.img.src, pictures[from].image, "the panel waits on readable art");
    assert.equal(view.panel.dataset.morphStage, from);
    assert.equal(view.figure.dataset.rxfBurst, to);

    view.finish();
    assert.equal(view.img.src, pictures[to].image);
    assert.equal(view.img.srcset, responsive(pictures[to].image).srcSet);
    assert.equal(view.img.sizes, responsive(pictures[to].image).sizes);
    assert.equal(view.img.alt, pictures[to].alt);
    assert.equal(view.img.style.visibility, "");
    assert.equal(view.panel.dataset.morphStage, to);
    assert.equal(view.figure.dataset.rxfBurst, undefined);
    view.dispose();
    assert.equal(view.cancels, 1);
  }
});

test("a drawn burst restores the artwork once, including if the context is lost after drawing", async () => {
  const view = await mountPanel("max", "ultra");
  view.show();
  assert.equal(view.img.style.visibility, "hidden");
  assert.deepEqual(view.srcChanges, ["/max.webp", "/ultra.webp"]);
  view.finish();
  assert.deepEqual(view.srcChanges, ["/max.webp", "/ultra.webp"]);
  assert.equal(view.img.style.visibility, "");
  assert.equal(view.panel.dataset.morphStage, "ultra");
  assert.equal(view.figure.dataset.rxfBurst, undefined);
  view.dispose();
  assert.equal(view.cancels, 1);
});

test("a stage panel with unavailable WebGL shows its target, and a cut preserves the last shown form", async () => {
  const cut = await mountPanel("max", "ultra");
  cut.dispose();
  assert.equal(cut.panel.dataset.morphStage, "max", "the unfinished pick has never been seen");
  assert.equal(cut.figure.dataset.rxfBurst, undefined);
  assert.equal(cut.cancels, 1);

  const view = await mountPanel("max", "ultra", { unavailable: true, panel: cut.panel });
  assert.equal(view.img.src, "/ultra.webp");
  assert.equal(view.img.style.visibility, "");
  assert.equal(view.panel.dataset.morphStage, "ultra");
  view.dispose();
  assert.equal(view.cancels, 0);
});
