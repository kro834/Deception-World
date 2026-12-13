import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

// Run both document click handlers with their real shared frame scheduler.
// Leave the native jump to the simulated browser and record where the
// subsequent alignment and keyboard focus would start.
const read = (file) => readFileSync(new URL(`../src/components/${file}`, import.meta.url), "utf8");
const gate = read("route-scroll-guards.ts");
const orbit = read("world/dossier-orbit.tsx");
const effect = (source, start, end) =>
  source.slice(source.indexOf("  useEffect(() => {", source.indexOf(start)), source.indexOf(end));
const code = ts.transpileModule(
  [
    read("../lib/dossier-anchor-frame.ts"),
    orbit.slice(orbit.indexOf("function dossierElement("), orbit.indexOf("export function DossierOrbit(")),
    gate.slice(gate.indexOf("const DETAIL_ROUTE"), gate.indexOf("// The dossier button")),
    effect(gate, "// A jump from a dossier", "// History notifies subscribers"),
    effect(orbit, "// Anchors keep working:", "  const onKeyDown ="),
  ].join("\n"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;

test("Back restores the full-size dossier before scrolling and leaves later part changes animated", () => {
  const restore = ts.transpileModule(
    orbit.slice(orbit.indexOf("function dossierElement("), orbit.indexOf("export function DossierOrbit(")) +
    orbit.slice(orbit.indexOf("// A part change puts"), orbit.indexOf("  const didMount =")),
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } },
  ).outputText;
  for (const [key, saved, restoreVisit] of [
    ["same", { scrollY: 2497, scrollX: 0 }, true],
    ["other", { scrollY: 2497, scrollX: 0 }, false],
    ["same", undefined, false],
  ]) {
    const marks = new Set();
    const scrolls = [];
    const resumed = new Set();
    const chapters = [-900, -20, 350, 990].map((offset) => ({
      getBoundingClientRect() {
        assert.equal(scrolls.length, 1, "measure after restoring the actual scroll position");
        assert.equal(resumed.size, 0, "read all chapter boxes before changing their styles");
        return { top: offset, bottom: offset + 370 };
      },
      setAttribute: (name) => { if (name === "data-dossier-restored") resumed.add(offset); },
      removeAttribute: (name) => { if (name === "data-dossier-restored") resumed.delete(offset); },
    }));
    const panel = {
      querySelectorAll: (selector) => selector === ".manager-copy-section.dg-reveal" ? chapters : [],
      setAttribute: (name) => marks.add(name),
      removeAttribute: (name) => marks.delete(name),
    };
    const nav = { closest: () => ({ querySelector: (id) => id === "#dossier-index" ? panel : null }) };
    const cleanup = runInNewContext(restore, {
      useLayoutEffect: (install) => install(),
      part: "dossier-index", navRef: { current: nav }, CSS: { escape: (s) => s },
      pendingTarget: {}, pendingRestore: { current: key }, pendingKeyboardTab: {},
      quietPart: {}, didMount: { current: false }, live: { current: { savedWindow: saved } },
      window: {
        innerHeight: 844,
        history: { state: { __TSR_key: "same" } },
        scrollTo: ({ top }) => scrolls.push([top, marks.has("data-dossier-restored")]),
      },
    });
    assert.deepEqual(scrolls, restoreVisit ? [[2497, true]] : []);
    assert.equal(marks.has("data-dossier-restored"), restoreVisit);
    assert.deepEqual([...resumed], restoreVisit ? [-20, 350] : []);
    cleanup?.();
    assert.equal(marks.size, 0);
    assert.equal(resumed.size, 0);
  }
  const css = read("../styles-ring-dossier.css");
  assert.match(css, /\.dg-reveal\[data-dossier-restored\] \{\s*animation: none;\s*visibility: visible;\s*opacity: 1;\s*translate: none;/);
  assert.match(css, /#dossier-index\[data-dossier-restored\]\) > \.dossier-reader \{\s*animation-duration: 0s;/);
  for (const name of ["ring-d1-part-rise", "ring-d1-part"]) {
    assert.match(css, new RegExp("#dossier-index[^{}]*:not\\(\\[data-dossier-restored\\]\\)[^{}]*\\{[^{}]*: " + name + "[ ;]"));
  }
});

test("the arrival observer follows the live main, including an initially folded panel", () => {
  const target = (hidden) => ({
    closest: (selector) => selector === "main"
      ? { parentElement: { closest: (query) => query === "[hidden]" && hidden } }
      : selector === "[hidden]",
  });
  const streamed = target(true);
  const mounted = target(false);
  let matches = [streamed, mounted];
  const source = gate.slice(gate.indexOf("function routeHashTarget("), gate.indexOf("async function settleRouteHash("));
  const resolve = runInNewContext(ts.transpileModule(source + "\nrouteHashTarget;", {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText, {
    CSS: { escape: (id) => id },
    document: {
      getElementById: () => matches[0] ?? null,
      querySelectorAll: (key) => {
        assert.equal(key, "#form-record-sealed");
        return matches;
      },
    },
  });
  assert.equal(resolve("form-record-sealed"), mounted);
  matches = [streamed];
  assert.equal(resolve("form-record-sealed"), streamed);
  matches = [mounted];
  assert.equal(resolve("form-record-sealed"), mounted);
  matches = [];
  assert.equal(resolve("form-record-sealed"), null);
});

function reader() {
  const actions = [];
  const cleanups = [];
  const frames = new Map();
  let id = 0;
  const location = new URL("https://example.test/characters/dante#dossier-index");
  const window = Object.assign(new EventTarget(), {
    location,
    history: { state: { __TSR_key: "first" } },
    scrollTo() {},
    setTimeout: (cb) => cb(),
    requestAnimationFrame: (cb) => {
      frames.set(++id, cb);
      return id;
    },
    cancelAnimationFrame: (key) => frames.delete(key),
  });
  const dataset = {};
  const document = Object.assign(new EventTarget(), {
    documentElement: { dataset, removeAttribute: () => delete dataset.routeScrollSettling },
    // The streamed copy can still precede the mounted dossier in the DOM.
    getElementById: (id) => ({ id: "hidden-" + id }),
  });
  class Element {
    constructor(hash, className) {
      this.href = new URL(hash, location).href;
      this.getAttribute = () => hash;
      this.classList = { contains: (name) => name === className };
    }
    closest() {
      return this;
    }
    hasAttribute() {
      return false;
    }
  }
  class KeyboardEvent extends Event {}
  class PointerEvent extends Event {}
  runInNewContext(code, {
    exports: {},
    pathname: location.pathname,
    CSS: { escape: (id) => id },
    navRef: {
      current: {
        closest: (tag) => tag === "main" ? { querySelector: (hash) => ({ id: hash.slice(1) }) } : null,
      },
    },
    window,
    document,
    URL,
    Element,
    KeyboardEvent,
    PointerEvent,
    AbortController,
    useEffect: (install) => cleanups.push(install()),
    live: { current: { part: "dossier-index", parts: [{ id: "dossier-index" }] } },
    partOf: () => "dossier-index",
    SPLIT_STAGE: "",
    media: () => false,
    focusAnchor: ({ id }) => actions.push("focus:" + id),
    settleRouteHash: async (id) => actions.push("align:" + id),
  });
  const pop = (state) => window.dispatchEvent(Object.assign(new Event("popstate"), { state }));
  return {
    actions,
    dataset,
    click(hash, detail = 0, className = "", pointerType) {
      const event = Object.assign(new Event("click"), { button: 0, detail });
      const link = new Element(hash, className);
      if (pointerType !== undefined) {
        document.activeElement = link;
        link.matches = (selector) => selector === ":focus-visible";
        Object.defineProperty(event, "pointerType", { value: pointerType });
      }
      Object.defineProperty(event, "target", { value: link });
      document.dispatchEvent(event);
      if (location.hash === hash) return;
      location.hash = hash;
      pop(null);
      window.dispatchEvent(new Event("hashchange"));
    },
    interrupt(action) {
      if (action === "unmount") cleanups.forEach((cleanup) => cleanup());
      else if (action === "Back") pop({ __TSR_key: "earlier" });
      else if (action === "pagehide") window.dispatchEvent(new Event("pagehide"));
      else if (action === "Tab" || action === "Shift")
        document.dispatchEvent(Object.assign(new KeyboardEvent("keydown"), { key: action }));
      else if (action === "hover" || action === "drag")
        document.dispatchEvent(
          Object.assign(new PointerEvent("pointermove"), {
            pointerType: "mouse",
            buttons: action === "hover" ? 0 : 1,
          }),
        );
      else document.dispatchEvent(new Event(action));
    },
    async paint() {
      for (const cb of frames.values()) cb(600);
      frames.clear();
      await Promise.resolve();
      assert.equal(dataset.routeScrollSettling, undefined, "release the jump's motion hold");
      assert.equal(getEventListeners(window, "pagehide").length, 0);
      assert.equal(getEventListeners(document, "wheel").length, 0);
    },
    listeners: () => getEventListeners(document, "wheel").length,
  };
}

for (const action of [
  "wheel",
  "touchmove",
  "pointerdown",
  "drag",
  "Tab",
  "Back",
  "pagehide",
  "unmount",
]) {
  test(`${action} before the dossier click frame prevents stale scroll and focus`, async () => {
    const ui = reader();
    ui.click("#character-section-04");
    assert.equal(ui.dataset.routeScrollSettling, "true");
    ui.interrupt(action);
    const hold = ui.dataset.routeScrollSettling;
    await ui.paint();
    assert.deepEqual(ui.actions, []);
    assert.equal(hold, undefined, "do not wait for a hidden frame");
  });
}

test("an unkeyed native pop and a repeated hash keep their keyboard destination", async () => {
  const ui = reader();
  for (let index = 0; index < 2; index++) {
    ui.click("#character-section-04");
    ui.interrupt("hover");
    ui.interrupt("Shift");
    await ui.paint();
    assert.deepEqual(ui.actions.splice(0), [
      "align:character-section-04",
      "focus:character-section-04",
    ]);
  }
});

test("the native skip link keeps ownership of the dossier heading", async () => {
  const ui = reader();
  ui.click("#main", 0, "dw-skip-link");
  await ui.paint();
  assert.deepEqual(ui.actions, []);
});

test("before paint only the final selection aligns, even when it repeats", async () => {
  const ui = reader();
  ui.click("#character-section-04");
  ui.click("#character-section-18");
  ui.click("#character-section-18", 1);
  await ui.paint();
  assert.deepEqual(ui.actions, ["align:character-section-18"]);
});

test("the orbit and reader share one temporary listener, released even before paint", () => {
  const ui = reader();
  ui.click("#character-section-04");
  assert.equal(ui.listeners(), 1);
  ui.interrupt("wheel");
  assert.equal(ui.listeners(), 0);
});


test("Firefox Enter with detail one focuses the chapter, while a pointer activation only aligns it", async () => {
  for (const input of ["", "mouse", "touch"]) {
    const ui = reader();
    ui.click("#character-section-04", 1, "", input);
    await ui.paint();
    assert.deepEqual(ui.actions, input
      ? ["align:character-section-04"]
      : ["align:character-section-04", "focus:character-section-04"]);
  }
});
