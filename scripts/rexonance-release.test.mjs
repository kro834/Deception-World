import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { mountRexonanceAssembly } from "../src/lib/rexonance-resonance.js";
import {
  hasScrollTimelines,
  releasePendingImage,
  releasePendingImages,
  releaseScrollTimelines,
} from "../src/lib/release-pending-images.js";

/* Audit #31: leaving /rexonance-saga releases the whole page. Five SPA round
   trips to /world kept a detached main.rxs-page (about 1,130 nodes, with its
   canvases) on two retention paths, proven with heap snapshots by
   scripts/verify-rexonance-release.mjs:
   - LoadGate's module-level `lastPress` held the last pressed element
     strongly; a page left without a guarded transition (Back, router
     navigation, a plain link) never took it, so the press kept the page;
   - an image still downloading at unmount (a page <img>, or an Image()
     loader whose handlers close over the page) is a pending activity, and
     on a stalled connection it kept every visit's page.
   These pin the cleanup contract that verify script measures in Chrome. */

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

function loadGatePress() {
  const source = read("src/components/route-scroll-guards.ts");
  const start = source.indexOf("let lastPress");
  const end = source.indexOf("const wait =", start);
  assert.ok(start !== -1 && end > start, "LoadGate's press bookkeeping is where it was");
  const code = `${stripTypeScriptTypes(source.slice(start, end))}
globalThis.press = { notePress, takePress, current: () => lastPress };`;
  let now = 1000;
  class Element {
    constructor(isConnected = true) {
      this.isConnected = isConnected;
    }
  }
  class KeyboardEvent {}
  const context = {
    Element,
    KeyboardEvent,
    document: { activeElement: null },
    performance: { now: () => now },
  };
  runInNewContext(code, context);
  return { ...context.press, Element, advance: (ms) => (now += ms) };
}

test("the route-change press is held weakly, so Back or router navigation cannot keep a page", () => {
  const source = read("src/components/route-scroll-guards.ts") + read("src/components/load-gate-controller.tsx");
  assert.match(source, /let lastPress: \{ target: WeakRef<Element>; at: number \} \| null = null;/);
  assert.match(source, /lastPress = \{ target: new WeakRef\(target\), at: performance\.now\(\) \}/);
  assert.doesNotMatch(source, /lastPress\?\.target\.closest\(/, "every read goes through deref()");

  const press = loadGatePress();
  const card = new press.Element(true);
  press.notePress({ target: card });
  const held = press.current().target;
  assert.notEqual(held, card, "the press never stores the element itself");
  assert.equal(Object.prototype.toString.call(held), "[object WeakRef]");
  assert.equal(held.deref(), card);
  assert.equal(press.takePress(), card, "a connected press inside the window is still read");
  assert.equal(press.current(), null, "and read once");

  press.notePress({ target: new press.Element(false) });
  assert.equal(press.takePress(), null, "a press on a removed page is never used");
  press.notePress({ target: card });
  press.advance(1401);
  assert.equal(press.takePress(), null, "a stale press is never used");
});

function fakeImage({ complete = false } = {}) {
  const attributes = new Map([
    ["src", "/rider-rexonance-max-20261221.webp"],
    ["srcset", "/rider-rexonance-max-20261221-delivery-640.webp 640w"],
  ]);
  return {
    complete,
    attributes,
    onload() {},
    onerror() {},
    removeAttribute: (name) => attributes.delete(name),
    get src() {
      return attributes.get("src") ?? "";
    },
    set src(value) {
      attributes.set("src", value);
    },
  };
}

test("an unfinished image is stopped with an empty src; a finished one is left alone", () => {
  const pending = fakeImage();
  releasePendingImage(pending);
  assert.equal(pending.onload, null, "no handler runs for a page that has gone");
  assert.equal(pending.onerror, null);
  assert.equal(pending.attributes.has("srcset"), false);
  // Removing src leaves Chromium's detached element waiting; an empty src ends it.
  assert.equal(pending.attributes.get("src"), "");

  const finished = fakeImage({ complete: true });
  releasePendingImage(finished);
  assert.equal(finished.attributes.get("src"), "/rider-rexonance-max-20261221.webp");
  assert.equal(typeof finished.onload, "function");

  // Not a real image element (the engine tests' stand-ins): untouched.
  const standIn = { onload() {}, src: "/f.webp" };
  releasePendingImage(standIn);
  assert.equal(standIn.src, "/f.webp");
  assert.equal(typeof standIn.onload, "function");
  assert.doesNotThrow(() => releasePendingImage(null));
});

test("a page's unfinished images are released only once its tree has been removed", () => {
  const images = [fakeImage(), fakeImage({ complete: true })];
  const root = {
    isConnected: true,
    // (The only lookup it may use: WebKit's document would keep a querySelectorAll result for good.)
    getElementsByTagName: (name) => (name === "img" ? images : []),
  };
  releasePendingImages(root);
  assert.equal(
    images[0].attributes.get("src"),
    "/rider-rexonance-max-20261221.webp",
    "a live page (an effect rehearsal) keeps its pictures",
  );
  root.isConnected = false;
  releasePendingImages(root);
  assert.equal(images[0].attributes.get("src"), "");
  assert.equal(images[1].attributes.get("src"), "/rider-rexonance-max-20261221.webp");
  assert.doesNotThrow(() => releasePendingImages(null));
});

test("a speculative Rexonance hero cannot register responsive image listeners", () => {
  const page = read("src/components/rexonance-saga/rexonance-saga.tsx");
  const start = page.indexOf("function attachRexonanceHero(");
  const end = page.indexOf("const heroPresentation", start);
  assert.ok(start > 0 && end > start);
  const setup = runInNewContext(
    stripTypeScriptTypes(page.slice(start, end)) + "\nattachRexonanceHero",
    { heroSource: "/master.webp", heroCandidates: { sizes: "44vw", srcSet: "/fit.webp 640w" } },
  );
  const calls = [];
  const spec = {
    isConnected: false,
    set sizes(value) { calls.push(["sizes", value]); },
    set srcset(value) { calls.push(["srcset", value]); },
    set src(value) { calls.push(["src", value]); },
  };
  setup(null);
  setup(spec);
  assert.deepEqual(calls, [], "an abandoned tree never gets a viewport listener or fallback request");
  spec.isConnected = true;
  setup(spec);
  assert.deepEqual(calls, [["sizes", "44vw"], ["srcset", "/fit.webp 640w"], ["src", "/master.webp"]]);
  assert.match(page, /clientEntry \? \(\s*<img fetchPriority="high" \{\.\.\.heroPresentation\} ref=\{attachRexonanceHero\} \/>/);
  assert.match(page, /src=\{REXONANCE_SITE_ARTWORK\.standard\} \{\.\.\.heroCandidates\}/);
});

test("the removed hero drops its viewport listener without falling back to the master image", () => {
  const page = read("src/components/rexonance-saga/rexonance-saga.tsx");
  const start = page.indexOf("useEffect(() => {", page.indexOf("// Leaving releases the page"));
  const end = page.indexOf("}, []);", start);
  assert.ok(start > 0 && end > start);
  let hero = fakeImage({ complete: true });
  hero.currentSrc = "https://example.test/selected-960.webp";
  hero.naturalWidth = 960;
  hero.attributes.set("sizes", "44vw");
  const pending = fakeImage();
  const drop = hero.removeAttribute;
  hero.removeAttribute = (attr) => {
    assert.equal(hero.src, hero.currentSrc, "pin the selected URL before dropping responsive selection");
    drop(attr);
  };
  const root = {
    isConnected: true,
    getElementsByTagName: (tag) => (assert.equal(tag, "img"), [hero, pending]),
    querySelector: (selector) =>
      selector === ".rxs-hero-visual > img[srcset]" && hero.attributes.has("srcset") ? hero : null,
  };
  let cleanup;
  const pageRef = { current: root };
  runInNewContext(stripTypeScriptTypes(page.slice(start, end + 7)), {
    useEffect(effect) { cleanup = effect(); }, pageRef, releasePendingImages,
  });
  cleanup();
  assert.equal(hero.attributes.has("sizes"), true, "a connected page can still select a new size");
  assert.equal(hero.attributes.has("srcset"), true);
  assert.notEqual(pending.src, "");
  pageRef.current = null;
  root.isConnected = false;
  cleanup();
  assert.equal(hero.src, hero.currentSrc);
  assert.equal(hero.attributes.has("srcset"), false);
  assert.equal(hero.attributes.has("sizes"), false);
  assert.equal(pending.src, "", "the same teardown still cancels stalled requests");
  assert.doesNotThrow(cleanup);
  hero = fakeImage({ complete: true });
  hero.naturalWidth = 0;
  hero.currentSrc = "https://example.test/broken.webp";
  cleanup();
  assert.equal(hero.attributes.has("src"), false, "never retry the failed image on departure");
  assert.equal(hero.attributes.has("srcset"), false);
  hero = fakeImage();
  cleanup();
  assert.equal(hero.src, "", "an unfinished hero stays cancelled");
  assert.equal(hero.attributes.has("srcset"), false);
});

// 2026-12-17: WebKit keeps an element removed while its animation runs on a scroll or view timeline, with all
// it holds (macOS `heap`: some 460 animations with their elements a visit of /world). PW_ENGINE=webkit
// verify-leave-releases-pictures checks the real page.
test("WebKit: a leaving page goes back to the document's timeline before it is removed", () => {
  const log = [];
  const clock = {};
  const element = (name, { main = false, holdsMain = false, inside = [] } = {}) => ({
    isConnected: true,
    matches: (selector) => selector === "main" && main,
    querySelector: (selector) => (selector === "main" && holdsMain ? {} : null),
    getElementsByTagName: () => inside,
    setAttribute: (attribute) => log.push(`${name} +${attribute}`),
    removeAttribute: (attribute) => log.push(`${name} -${attribute}`),
  });
  const moving = (...timelines) => ({ getAnimations: () => timelines.map((timeline) => ({ timeline })) });
  const gate = element("gate", { inside: [moving({})] });
  const page = element("page", { holdsMain: true });
  const environment = (vendor, { supports = true, pages = [gate, page] } = {}) => ({
    navigator: { vendor },
    CSS: { supports: (query) => supports && query === "animation-timeline: view()" },
    CSSStyleSheet: class {
      replaceSync(text) {
        this.text = text;
      }
    },
    getComputedStyle: (node) => ({
      get display() {
        log.push(`style of ${node === page ? "page" : "another"}`);
        return "block";
      },
    }),
    document: { timeline: clock, body: { children: pages }, adoptedStyleSheets: ["kept"] },
  });
  // Only a page with such an animation is released: that costs a style pass over it.
  const driven = element("page", { main: true, inside: [moving(), moving(clock, null), moving(clock, {})] });
  const still = element("page", { main: true, inside: [moving(), moving(clock), moving(null)] });
  const asks = (vendor, pages, supports) => hasScrollTimelines(environment(vendor, { pages, supports }));
  assert.equal(asks("Apple Computer, Inc.", [gate, driven]), true);
  assert.equal(asks("Apple Computer, Inc.", [gate, still]), false);
  assert.equal(asks("Apple Computer, Inc.", [gate, driven], false), false, "before Safari 26");
  for (const other of ["Google Inc.", "", undefined]) assert.equal(asks(other, [driven]), false, "the others free them");
  const safari = environment("Apple Computer, Inc.");
  const stayed = releaseScrollTimelines(safari);
  assert.deepEqual(log.splice(0), ["page +data-leaving", "style of page"], "marked, and styled so");
  assert.equal(safari.document.adoptedStyleSheets.length, 2);
  const { text } = safari.document.adoptedStyleSheets[1];
  for (const selector of ["[data-leaving]", "[data-leaving] *", "[data-leaving] *::before", "[data-leaving] *::after"])
    assert.ok(text.slice(0, text.indexOf("{")).split(",").includes(selector), selector);
  assert.match(text, /\{animation-timeline:auto!important\}$/);
  // Removed, as a page is: nothing to undo.
  page.isConnected = false;
  stayed();
  assert.deepEqual(log, []);
  // Kept by React for the next address: it gets its timelines back.
  page.isConnected = true;
  releaseScrollTimelines(safari)();
  assert.deepEqual(log, ["page +data-leaving", "style of page", "page -data-leaving"]);
  assert.equal(safari.document.adoptedStyleSheets.length, 2, "one sheet for the visit");
  // Asked as a navigation starts; released ahead of the outlet, in a layout effect's cleanup, which React runs
  // before it removes the page.
  const root = read("src/routes/__root.tsx");
  assert.match(root, /<LoadGateProvider>\s*<ReleaseLeavingPage \/>\s*<ZeusButtonProvider>[^]*<Outlet \/>[^]*<\/ZeusButtonProvider>/);
  assert.match(
    root,
    /router\.subscribe\("onBeforeNavigate", \(\) => \{\s*driven\.current = hasScrollTimelines\(\);\s*\}\)/,
  );
  assert.match(
    root,
    /useLayoutEffect\(\(\) => \{\s*stayed\.current\?\.\(\);\s*return \(\) => \{\s*stayed\.current = driven\.current \? releaseScrollTimelines\(\) : null;\s*\};\s*\}, \[page\]\);/,
  );
});

test("the page releases its unfinished images after removal; the form change its loaders and sheets", () => {
  const page = read("src/components/rexonance-saga/rexonance-saga.tsx");
  assert.match(
    page,
    /import \{ releasePendingImage, releasePendingImages \} from "@\/lib\/release-pending-images";/,
  );
  // A passive cleanup runs after React removed the page (and is skipped by
  // the helper during an effect rehearsal, when the page is still connected).
  assert.match(
    page,
    /useEffect\(\(\) => \{\s*const page = pageRef\.current;\s*return \(\) => \{\s*releasePendingImages\(page\);\s*if \(!page \|\| page\.isConnected\) return;/,
  );
  const morph = page.slice(
    page.indexOf("function FormMorph("),
    page.indexOf("const releaseControlFocus"),
  );
  assert.match(morph, /const loaders = new Set<HTMLImageElement>\(\);/);
  assert.match(morph, /loaders\.add\(image\);/);
  assert.match(morph, /sheets\.push\(made\);/);
  assert.match(
    morph,
    /cancelled = true;\s*if \(frame\) cancelAnimationFrame\(frame\);\s*for \(const image of loaders\) releasePendingImage\(image\);\s*loaders\.clear\(\);\s*for \(const done of sheets\) done\.width = done\.height = 0;/,
  );
  assert.doesNotMatch(
    morph,
    /document\.createElement\("canvas"\)[\s\S]*document\.createElement\("canvas"\)/,
    "one sheet factory, so every sheet is owned",
  );
});

function assemblyEnvironment() {
  const target = () => ({ addEventListener() {}, removeEventListener() {} });
  const html = { dataset: {}, hasAttribute: () => false };
  const context2d = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  const makeCanvas = () => ({
    width: 0,
    height: 0,
    clientWidth: 800,
    clientHeight: 600,
    getContext: () => context2d,
  });
  const document = { documentElement: html, hidden: false, createElement: makeCanvas, ...target() };
  const canvas = makeCanvas();
  const frame = { offsetHeight: 600 };
  const runway = {
    ownerDocument: document,
    dataset: {},
    offsetHeight: 1800,
    hasAttribute: () => false,
    setAttribute() {},
    removeAttribute() {},
    getBoundingClientRect: () => ({ top: 0, height: 1800 }),
    querySelector: (selector) =>
      ({ "canvas.rzn-canvas": canvas, ".rzn-frame": frame })[selector] ?? null,
    querySelectorAll: () => [],
  };
  const images = [];
  // A real element's shape: pending until told otherwise.
  class Image {
    constructor() {
      this.complete = false;
      this.attributes = new Map();
      images.push(this);
    }
    get src() {
      return this.attributes.get("src") ?? "";
    }
    set src(value) {
      this.attributes.set("src", value);
    }
    removeAttribute(name) {
      this.attributes.delete(name);
    }
  }
  const observers = [];
  class IntersectionObserver {
    constructor(callback) {
      this.callback = callback;
      observers.push(this);
    }
    observe() {}
    disconnect() {}
  }
  class MutationObserver {
    observe() {}
    disconnect() {}
  }
  class ResizeObserver {
    observe() {}
    disconnect() {}
  }
  const env = {
    ...target(),
    navigator: {},
    innerHeight: 900,
    matchMedia: () => ({ matches: false, ...target() }),
    getComputedStyle: () => ({ top: "0", getPropertyValue: () => "" }),
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
    requestIdleCallback: (callback) =>
      setTimeout(() => callback({ didTimeout: false, timeRemaining: () => 20 }), 0),
    cancelIdleCallback: clearTimeout,
    setTimeout,
    clearTimeout,
    performance,
    IntersectionObserver,
    MutationObserver,
    ResizeObserver,
    Image,
  };
  return { env, runway, images, observers };
}

test("the suit-up's dispose stops the pictures still downloading and frees its form sheets", async () => {
  const t = assemblyEnvironment();
  const dispose = mountRexonanceAssembly(
    t.runway,
    {
      figure: "/rexonance-suit-20261010/figure.webp",
      undersuit: "/rexonance-suit-20261010/undersuit.webp",
      size: { width: 60, height: 120 },
      pieces: [{ id: "leg", group: "legs", x: 0, y: 0, w: 60, h: 120, seat: [30, 90] }],
      core: [30, 60],
      visor: [30, 10],
      glow: [],
    },
    t.env,
  );
  for (const observer of t.observers) observer.callback([{ isIntersecting: true }]);
  for (let i = 0; i < 50 && t.images.length < 2; i += 1)
    await new Promise((resolve) => setTimeout(resolve, 2));
  assert.equal(t.images.length, 2, "the near scene starts loading the figure and the undersuit");
  // The figure arrives; the undersuit is still on the network when the reader leaves.
  const [figure, undersuit] = t.images;
  figure.complete = true;
  figure.onload();
  dispose();
  assert.equal(
    figure.src,
    "/rexonance-suit-20261010/figure.webp",
    "a finished picture is untouched",
  );
  assert.equal(undersuit.src, "", "the request still in flight is ended");
  assert.equal(undersuit.onload, null, "and its handlers no longer hold the scene");
  assert.equal(undersuit.onerror, null);

  const engine = read("src/lib/rexonance-resonance.js");
  const cleanup = engine.slice(
    engine.lastIndexOf("  return () => {\n    disposed = true;\n    goStill();"),
  );
  assert.match(
    cleanup,
    /for \(const image of loaders\) releasePendingImage\(image\);\s*loaders\.clear\(\);/,
  );
  // Direct selections retain original images; custom chains own canvas sheets.
  assert.match(cleanup, /directArt\.clear\(\)/);
  assert.match(cleanup, /for \(const sheet of Object\.values\(formsState\?\.sheets \?\? \{\}\)\) sheet\.width = sheet\.height = 0/);
  assert.match(engine, /directAssembly\?\.dispose\(\);\s*directAssembly = null/);
  assert.match(engine, /wearerFit\?\.dispose\(\);\s*wearerFit = null/);
  // Both of its picture loads go through the one owned loader.
  assert.equal(engine.match(/new environment\.Image\(\)/g)?.length, 1);
});
