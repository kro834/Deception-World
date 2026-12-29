import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import { preserveInitialHashScroll } from "../src/lib/route-initial-hash-scroll.js";

const source = readFileSync("src/components/route-scroll-guards.ts", "utf8");
const compile = (text) => ts.transpileModule(text, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const code = compile(source);
// The other owner of a returned page's offset runs for real beside this one.
const returnCode = compile(readFileSync("src/lib/route-return-position.ts", "utf8"));

const map = "/world-map?view=timeline#era-main-ep-07";
const world = "/world#records";
const inputs = ["pointerdown", "touchstart", "touchmove", "wheel", "keydown", "click"];

// Run the actual AppGuards effects. A cached document resumes without the
// mount-time layout effects or a router render. Emulate Safari losing only Y.
function mount(path = map, width = 390, beforeMount) {
  const frames = new Map();
  const scrolls = [];
  const stored = new Map();
  let next = 0;
  const location = new URL(path, "https://example.test");
  const state = { __TSR_key: "original", __TSR_index: 2 };
  const entry = { pathname: location.pathname, href: path, hash: location.hash.slice(1), state };
  const window = Object.assign(new EventTarget(), {
    history: { state: { ...state } }, location, scrollY: 26030, scrollX: 0,
    setTimeout, clearTimeout,
    sessionStorage: {
      getItem: (key) => stored.get(key) ?? null,
      setItem: (key, value) => stored.set(key, value),
    },
    innerWidth: width, innerHeight: 699, visualViewport: { scale: 1 },
    getComputedStyle: (element) => element.style,
    requestAnimationFrame(cb) { frames.set(++next, cb); return next; },
    cancelAnimationFrame(id) { frames.delete(id); },
    scrollTo(options) { scrolls.push(options); window.scrollY = options.top; },
  });
  const flags = new Set();
  const root = {
    style: {}, dataset: {}, scrollHeight: 30897,
    hasAttribute: (name) => flags.has(name),
    matches: (selector) => [...flags].some((name) => selector.includes("[" + name + "]")),
  };
  const timeline = { style: { overflowY: "visible" }, scrollTop: 0 };
  const document = Object.assign(new EventTarget(), {
    documentElement: root, body: { style: {} }, timeline,
    querySelectorAll: (selector) =>
      selector === "main"
        ? [{ offsetHeight: root.scrollHeight, offsetTop: 0, offsetParent: null, getClientRects: () => [{}] }]
        : [],
    querySelector(selector) {
      if (selector.includes(".wm-timeline")) return this.timeline;
      if (selector.includes("dialog[open]")) return this.dialog;
      return null;
    },
  });
  const history = new Set();
  const rendered = new Set();
  const loading = new Set();
  function subscribe(set, callback) {
    set.add(callback);
    return () => set.delete(callback);
  }
  const router = {
    state: { resolvedLocation: entry },
    history: { location: entry, subscribe: (fn) => subscribe(history, fn) },
    subscribe(type, fn) {
      assert.ok(type === "onRendered" || type === "onBeforeLoad", type);
      return subscribe(type === "onRendered" ? rendered : loading, fn);
    },
  };
  const cleanups = [];
  const mocks = {
    "@/lib/route-initial-hash-scroll.js": { preserveInitialHashScroll: () => preserveInitialHashScroll(window) },
    react: {
      useState: (value) => [typeof value === "function" ? value() : value, () => {}],
      useRef: (current) => ({ current }),
      useEffect: (run) => cleanups.push(run()),
      useLayoutEffect() {},
    },
    "@tanstack/react-router": {
      useRouter: () => router,
      useRouterState: ({ select }) => select({ location: entry }),
      useElementScrollRestoration: () => undefined,
    },
    "./world/rider-return-state": { readRiderReturn: () => window.rider },
  };
  const returns = {};
  new Function("window", "document", "ResizeObserver", "exports", returnCode)(
    window, document, class { observe() {} disconnect() {} }, returns,
  );
  mocks["@/lib/route-return-position"] = returns;
  const api = {};
  new Function("window", "document", "require", "exports", code)(
    window, document, (name) => mocks[name] ?? {}, api,
  );
  beforeMount?.(window);
  api.AppGuards();
  assert.equal(rendered.size, 1, "the watcher of returned pages stands");
  assert.equal(loading.size, 1);
  const fire = (name, persisted = true) =>
    window.dispatchEvent(Object.assign(new Event(name), { persisted }));
  const flush = () => {
    for (const [id, cb] of [...frames]) {
      frames.delete(id);
      cb();
    }
    assert.equal(frames.size, 0, "no second attempt");
    assert.equal(rendered.size, 1, "only the watcher of returned pages remains");
    assert.equal(history.size, 1, "only the regular router watcher remains");
    for (const type of [...inputs, "pageshow"]) assert.equal(getEventListeners(window, type).length, 0, type);
  };
  const stop = () => {
    for (const cleanup of cleanups.splice(0)) cleanup?.();
    assert.equal(frames.size + history.size + rendered.size + loading.size, 0);
    assert.equal(getEventListeners(window, "pagehide").length, 0);
  };
  return { window, document, timeline, router, entry, flags, fire, flush, scrolls, stop, rendered, loading, history, stored };
}

test("returning from a Dream dossier to the current fragment keeps the chosen heading", () => {
  const { window, document, entry, flags, loading, rendered, scrolls, stop } =
    mount("/dream-chapter#relations");
  const dialog = {
    ...entry,
    state: { __TSR_key: "dossier", __TSR_index: 3, dreamDialogEntry: "person" },
  };
  const travel = (fromLocation, toLocation) => {
    window.history.state = toLocation.state;
    for (const listener of loading) listener({ fromLocation, toLocation });
    for (const listener of rendered) listener({ fromLocation, toLocation });
  };
  document.documentElement.scrollHeight = 65_000;
  window.scrollY = 32_576;
  flags.add("data-dream-dialog-history");
  travel(entry, dialog);
  // Reuse the current #relations URL. The dossier has already placed the
  // heading below the header when the delayed history render comes in.
  window.scrollY = 120;
  travel(dialog, entry);
  assert.equal(window.scrollY, 120);
  assert.equal(scrolls.length, 0);

  flags.delete("data-dream-dialog-history");
  const other = { ...entry, state: { __TSR_key: "other", __TSR_index: 3 } };
  window.scrollY = 4720;
  travel(entry, other);
  window.scrollY = 0;
  travel(other, entry);
  assert.equal(window.scrollY, 4720, "ordinary Back still restores the reader");
  stop();
});

test("Safari's cached World and timeline visits recover a lost outer position once", () => {
  for (const [path, width, y] of [[map, 390, 26030], [map, 820, 23874], [world, 820, 6919]]) {
    const { window, entry, fire, flush, scrolls, stop } = mount(path, width);
    for (const departure of [y, y - 201]) {
      window.scrollY = departure;
      fire("pagehide");
      window.scrollY = 0;
      fire("pageshow");
      flush();
      assert.equal(window.scrollY, departure);
      window.scrollY = 0;
      fire("pageshow");
      flush();
      assert.equal(window.scrollY, 0);
    }
    assert.deepEqual(scrolls.map(({ top, behavior }) => [top, behavior]), [
      [y, "instant"], [y - 201, "instant"],
    ]);
    assert.deepEqual(window.history.state, entry.state);
    stop();
  }
});

test("a cached visit never overrides a native position, a render, navigation or input", () => {
  for (const [name, change] of Object.entries({
    native: ({ window }) => { window.scrollY = 26030; },
    reading: ({ window }) => { window.scrollY = 401; },
    key: ({ window }) => { window.history.state.__TSR_key = "new"; },
    index: ({ window }) => { window.history.state.__TSR_index++; },
    hash: ({ window }) => { window.location.hash = "#era-main-ep-06"; },
    selection: ({ window }) => { window.location.search += "&node=other"; },
    render: ({ rendered, entry }) => {
      for (const callback of rendered) callback({ fromLocation: entry, toLocation: entry });
    },
    replace: ({ history, entry }) => {
      const location = { ...entry, state: { ...entry.state, __TSR_key: "new" } };
      for (const callback of history) callback({ action: { type: "REPLACE" }, location });
    },
    unresolved: ({ router }) => { router.state.resolvedLocation = undefined; },
    hidden: ({ document }) => { document.hidden = true; },
    rotation: ({ window }) => { window.innerWidth = 844; },
    zoom: ({ window }) => { window.visualViewport.scale = 1.5; },
    collapsed: ({ document }) => { document.documentElement.scrollHeight = 900; },
    desktop: ({ timeline }) => { timeline.style.overflowY = "auto"; },
    leave: ({ fire }) => fire("pagehide", false),
    ...Object.fromEntries(inputs.map((name) => [name, ({ fire }) => fire(name)])),
  })) {
    const ui = mount();
    ui.fire("pagehide");
    ui.window.scrollY = 0;
    ui.fire("pageshow");
    change(ui);
    ui.flush();
    assert.deepEqual(ui.scrolls, [], name);
    ui.stop();
  }
});

test("every other page read in Safari keeps its place across another site", () => {
  for (const path of ["/", "/library#library-browser", "/dream-chapter", "/gallery", "/far-from-saga", "/world/ep/07"]) {
    const { window, fire, flush, scrolls, stop } = mount(path);
    window.scrollY = 6000;
    fire("pagehide");
    window.scrollY = 0;
    fire("pageshow");
    flush();
    assert.equal(window.scrollY, 6000, path);
    assert.equal(scrolls.length, 1, path);
    stop();
  }
});

test("document rebuilds and detached guards never schedule a correction", () => {
  for (const mode of ["fresh", "discard", "no-key", "top", "unmount"]) {
    const ui = mount(map);
    if (mode === "no-key") delete ui.window.history.state.__TSR_key;
    if (mode === "top") ui.window.scrollY = 0;
    ui.fire("pagehide", mode !== "discard");
    ui.window.scrollY = 0;
    ui.fire("pageshow", mode !== "fresh");
    if (mode !== "unmount") ui.flush();
    ui.stop();
    assert.deepEqual(ui.scrolls, [], mode);
  }
});

test("the current rider opener takes priority, regardless of pagehide listener order", () => {
  // WorldHome can re-register its departure listener on each cached return.
  // A rider who has since left the viewport retains only the selection.
  let detach;
  function retire(window) {
    const onDeparture = () => {
      if (window.scrollY === 6919) window.rider = { id: "first" };
    };
    window.addEventListener("pagehide", onDeparture);
    detach = () => window.removeEventListener("pagehide", onDeparture);
  }
  for (const first of [true, false]) {
    const ui = mount("/world#riders", 820, first ? retire : undefined);
    if (!first) retire(ui.window);
    ui.window.rider = { id: "first", viewportFraction: 0 };
    ui.window.scrollY = 1000;
    ui.fire("pagehide");
    ui.window.scrollY = 0;
    ui.fire("pageshow");
    ui.flush();
    assert.deepEqual(ui.scrolls, [], "a visible rider owns the first visit");

    ui.window.scrollY = 6919;
    ui.fire("pagehide");
    ui.window.scrollY = 0;
    ui.fire("pageshow");
    ui.flush();
    assert.equal(ui.window.scrollY, 6919, "a retired opener cannot block the next visit");
    assert.equal(ui.scrolls.length, 1);

    ui.fire("pagehide");
    ui.window.scrollY = 0;
    ui.fire("pageshow");
    ui.window.rider = { id: "second", viewportFraction: 0.3 };
    ui.flush();
    assert.equal(ui.scrolls.length, 1, "a newer opener wins even after pageshow");
    detach();
    ui.stop();
  }
});

test("nested scrolling, overlays and zoom have priority at departure and return", () => {
  for (const [name, block] of Object.entries({
    dialog: ({ document }) => { document.dialog = {}; },
    menu: ({ flags }) => flags.add("data-side-menu-open"),
    loading: ({ flags }) => flags.add("data-loading"),
    rail: ({ flags }) => flags.add("data-rail-lock"),
    locked: ({ document }) => { document.documentElement.style.overflow = "hidden"; },
    fixed: ({ document }) => { document.body.style.position = "fixed"; },
    zoom: ({ window }) => { window.visualViewport.scale = 1.5; },
    inner: ({ timeline }) => { timeline.style.overflowY = "auto"; timeline.scrollTop = 25610; },
    list: ({ document }) => { document.timeline = null; },
  })) {
    for (const phase of ["leave", "return"]) {
      const mapMode = name === "list" || name === "inner";
      const ui = mount(mapMode ? map : "/world#riders", mapMode ? 1440 : 820);
      if (phase === "leave") block(ui);
      ui.fire("pagehide");
      if (phase === "return") block(ui);
      else {
        ui.document.dialog = null;
        ui.flags.clear();
        ui.document.documentElement.style.overflow = "";
        ui.document.body.style.position = "";
        ui.window.visualViewport.scale = 1;
        ui.timeline.style.overflowY = "visible";
        ui.document.timeline = ui.timeline;
      }
      ui.window.scrollY = 0;
      ui.fire("pageshow");
      ui.flush();
      assert.deepEqual(ui.scrolls, [], name + " " + phase);
      if (name === "inner") assert.equal(ui.timeline.scrollTop, 25610);
      ui.stop();
    }
  }
});
