import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import { SCROLL_KEYS } from "../src/lib/dossier-anchor-frame.ts";
import { isWorldReadingSection } from "../src/lib/world-reading-section.ts";
import { parseDreamReaderHash } from "../src/lib/dream-reader-state.js";

/* 2026-10-21 sweep F34: reloading mid-page on a desktop sent the reader back
   to the hero (6 of 9 trials at 1440 on /rexonance-saga, every trial on
   /world). The router restores the saved position once, when it first
   renders, while the page is still short (the gate holds the body, the lower
   chapters mount on idle), and /world's fresh-entry reset then sent it to the
   top. A reload (or a return from another site) is now a history arrival:
   no reset, and the saved position is applied again once the page can hold
   it (src/components/route-scroll-guards.ts). This runs the shipped functions. */

const gate = readFileSync(new URL("../src/components/route-scroll-guards.ts", import.meta.url), "utf8");
const slice = (from, to) => gate.slice(gate.indexOf(from), gate.indexOf(to));
const code = ts.transpileModule(
  `${slice("const DETAIL_ROUTE =", "// The dossier button")}
${slice("const RELOAD_RESTORE_MS", "export function AppGuards()")}
exports.reloadPosition = reloadPosition;
exports.restoreReloadPosition = restoreReloadPosition;`,
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;

class Element {
  constructor(selector) { this.selector = selector; }
  closest(selector) { return this.selector === selector ? this : null; }
}

function activateSkip(ui) {
  const click = { isTrusted: true, detail: 0, target: new Element("a.dw-skip-link") };
  for (const other of [
    { target: new Element("button") },
    { target: new Element("a.search-result") },
    { isTrusted: false },
    { defaultPrevented: true },
  ]) {
    ui.listeners.get("click")?.({ ...click, ...other });
    assert.ok(ui.frames.size, "other clicks leave the pending arrival alone");
  }
  ui.listeners.get("click")?.(click);
  ui.window.scrollY = 60; // The skip handler brings the heading into view.
}

function load({ type = "reload", hash = "", pathname = "/rexonance-saga" } = {}) {
  const frames = new Map();
  const listeners = new Map();
  const scrolls = [];
  let serial = 0;
  let now = 0;
  const root = {
    dataset: {},
    scrollHeight: 900,
    removeAttribute(name) {
      if (name === "data-route-scroll-settling") delete this.dataset.routeScrollSettling;
    },
  };
  const window = {
    innerHeight: 900,
    scrollY: 0,
    location: new URL(pathname + hash, "https://example.test"),
    history: { state: { __TSR_key: "original" } },
    addEventListener: (type, fn) => listeners.set(type, fn),
    removeEventListener: (type, fn) => {
      if (listeners.get(type) === fn) listeners.delete(type);
    },
    performance: { getEntriesByType: (kind) => (kind === "navigation" ? [{ type }] : []) },
    requestAnimationFrame(fn) {
      frames.set(++serial, fn);
      return serial;
    },
    cancelAnimationFrame: (id) => frames.delete(id),
    scrollTo(options) {
      scrolls.push({ ...options, restoring: root.dataset.routeRestoring });
      window.scrollY = options.top;
    },
  };
  const document = {
    documentElement: root,
    querySelector: (selector) => selector === "#my-library .library-hub-grid" ? {} : null,
    addEventListener: window.addEventListener,
    removeEventListener: window.removeEventListener,
  };
  class KeyboardEvent {
    constructor(key) {
      this.key = key;
    }
  }
  const exports = {};
  const foot = { held: false };
  let anchoring = true;
  runInNewContext(code, {
    exports,
    window,
    document,
    holdsReturnedFoot: () => foot.held,
    pauseScrollAnchoring() {
      anchoring = false;
      return () => (anchoring = true);
    },
    KeyboardEvent,
    Element,
    performance: { now: () => now },
    SCROLL_KEYS,
    isWorldReadingSection,
    parseDreamReaderHash,
  });
  return {
    ...exports,
    anchoring: () => anchoring,
    startRestore(y, dossier = false) {
      const target = exports.reloadPosition({ scrollX: 0, scrollY: y });
      return exports.restoreReloadPosition(target, dossier);
    },
    KeyboardEvent,
    foot,
    document,
    window,
    root,
    frames,
    listeners,
    scrolls,
    tick(ms = 16) {
      now += ms;
      for (const [id, fn] of [...frames]) {
        frames.delete(id);
        fn();
      }
    },
  };
}

test("an unfragmented reload or cross-document return needs a saved reading position", () => {
  const saved = { scrollX: 0, scrollY: 12518 };
  for (const type of ["reload", "back_forward"]) {
    const ui = load({ type });
    assert.deepEqual({ ...ui.reloadPosition(saved) }, {
      x: 0,
      y: 12518,
      href: ui.window.location.href,
      key: "original",
    });
  }
  // A fresh visit starts where the page starts; a section link lands there.
  assert.equal(load({ type: "navigate" }).reloadPosition(saved), null);
  assert.equal(load({ hash: "#p14" }).reloadPosition(saved), null);
  // Nothing saved, or saved at the top: nothing to do.
  assert.equal(load().reloadPosition(undefined), null);
  assert.equal(load().reloadPosition({ scrollX: 0, scrollY: 0 }), null);
});

test("Back to a reading section keeps the entry's offset, including the top", () => {
  for (const [pathname, hash] of [
    ["/world", "#story"],
    ["/world", "#riders-return"],
    ["/world", "#manager-archive-dogs"],
    ["/world", "#world-column-02"],
    ["/world", "#wa-term-管理権限"],
    ["/characters/dante", "#character-section-04"],
    ["/riders/saga", "#form-records"],
    ["/library", "#inquiry"],
    ["/library", "#library-browser"],
    ["/dream-chapter", "#cases"],
    ["/dream-chapter", "#dream-chapter-index"],
    ["/dream-chapter", "#dream-case-2"],
    ["/dream-chapter", "#dream-case-6"],
    ["/dream-chapter", "#dream-case-6-paragraph-1"],
    ["/dream-chapter", "#dream-case-2-paragraph-3"],
  ]) {
    const ui = load({ pathname, hash, type: "back_forward" });
    for (const scrollY of [0, 1495]) {
      const saved = { scrollX: 0, scrollY };
      assert.equal(ui.reloadPosition(saved)?.y, scrollY, hash);
      for (const type of ["reload", "navigate"]) {
        assert.equal(load({ pathname, hash, type }).reloadPosition(saved), null, hash);
      }
    }
    assert.equal(ui.reloadPosition(undefined), null);
    for (const scrollY of [-20, NaN, Infinity]) {
      assert.equal(ui.reloadPosition({ scrollX: 0, scrollY }), null);
    }
  }
});

test("other routes and fragments retain their own arrival rules", () => {
  for (const [pathname, hash] of [
    ["/world", "#ed"],
    ["/world", "#unknown"],
    ["/characters/dante", "#story"],
    ["/riders/realm", "#riders-return"],
    ["/gallery", "#top"],
    ["/rexonance-saga", "#p14"],
    ["/library", "#inquiry-guide-title"],
    ["/world", "#cases"],
    ["/dream-chapter", "#inquiry"],
    ["/dream-chapter", "#dream-case-7"],
    ["/dream-chapter", "#dream-case-2-paragraph-0"],
    ["/dream-chapter", "#dream-chronicle-event-3"],
  ]) {
    const ui = load({ pathname, hash, type: "back_forward" });
    assert.equal(ui.reloadPosition({ scrollX: 0, scrollY: 1450 }), null, pathname + hash);
  }
});

// The foot of a page is held by its own end (src/lib/route-return-position.ts), the instant the page
// is short of it. The saved offset would then fit, and can be 98 px off (Dream Chapter at pagehide).
test("the foot of a reloaded page is not moved by the saved offset", () => {
  const ui = load();
  ui.startRestore(47_904);
  ui.tick();
  ui.foot.held = true;
  ui.root.scrollHeight = 48_902;
  ui.window.scrollY = 48_002;
  ui.tick();
  assert.deepEqual(ui.scrolls, []);
  assert.equal(ui.frames.size + ui.listeners.size, 0);
});

test("the saved place is applied once the page is tall enough to hold it", () => {
  const ui = load();
  const stop = ui.startRestore(12518);
  // Still short (the gate holds the body; the lower chapters are not mounted).
  for (let i = 0; i < 100; i++) ui.tick();
  assert.equal(ui.scrolls.length, 0);
  ui.root.scrollHeight = 16482;
  ui.tick();
  assert.deepEqual(ui.scrolls, [
    { top: 12518, left: 0, behavior: "instant", restoring: undefined },
  ]);
  // Once: no frame or listener is left behind.
  assert.equal(ui.frames.size, 0);
  assert.equal(ui.listeners.size, 0);
  stop();
});

test("a router restore that already landed is left alone", () => {
  const ui = load();
  ui.window.scrollY = 12518;
  ui.root.scrollHeight = 16482;
  ui.startRestore(12518);
  ui.tick();
  assert.equal(ui.scrolls.length, 0);
  assert.equal(ui.frames.size, 0);
});

test("a rebuilt reading fragment waits for the page to lay out its chapters", () => {
  for (const [pathname, hash] of [
    ["/dream-chapter", "#dream-case-2-paragraph-3"],
    ["/world", "#wa-term-管理権限"],
    ["/library", "#inquiry"],
  ]) {
    const ui = load({ type: "back_forward", pathname, hash });
    // A document can be long enough while the chapter at the hash is
    // still folded. Browser scroll anchoring would then move the offset.
    ui.root.scrollHeight = 48077;
    ui.startRestore(18936);
    ui.tick(370);
    assert.equal(ui.scrolls.length, 0, pathname);
    ui.root.scrollHeight = 51961;
    ui.root.dataset.scrollMotionReady = "true";
    ui.tick();
    assert.equal(ui.scrolls.length, 1);
    assert.equal(ui.scrolls[0].top, 18936);
    assert.equal(ui.frames.size, 0);
    assert.equal(ui.listeners.size, 0);
  }
});

test("an input before chapter layout wins over a pending cross-document Back", () => {
  const ui = load({ type: "back_forward", pathname: "/dream-chapter", hash: "#dream-case-2" });
  ui.root.scrollHeight = 48077;
  ui.startRestore(18936);
  ui.tick();
  ui.listeners.get("keydown")?.(new ui.KeyboardEvent("Tab"));
  ui.root.dataset.scrollMotionReady = "true";
  ui.tick();
  assert.equal(ui.scrolls.length, 0);
  assert.equal(ui.frames.size, 0);
  assert.equal(ui.listeners.size, 0);
});

test("a returning Library entry is still settling until its shelf mounts or the reader takes over", () => {
  for (const end of ["ready", "input", "leave", "timeout"]) {
    const ui = load({ type: "back_forward", pathname: "/library", hash: "#inquiry" });
    ui.root.scrollHeight = 10517;
    ui.root.dataset.scrollMotionReady = "true";
    // Neither the shelf nor its placeholder has mounted in this frame.
    ui.document.querySelector = () => null;
    ui.startRestore(8411);
    assert.equal(ui.root.dataset.routeScrollSettling, undefined);
    ui.tick(450);
    assert.equal(ui.root.dataset.routeScrollSettling, "true");
    assert.equal(ui.scrolls.length, 0);
    if (end === "input") ui.listeners.get("wheel")({});
    if (end === "leave") ui.listeners.get("pagehide")();
    if (end === "timeout") ui.tick(4001);
    ui.document.querySelector = (selector) => selector === "#my-library .library-hub-grid" ? {} : null;
    ui.tick();
    assert.deepEqual(ui.scrolls.map(({ top }) => top), end === "ready" ? [8411] : []);
    assert.equal(ui.root.dataset.routeScrollSettling, undefined);
    assert.equal(ui.frames.size + ui.listeners.size, 0);
  }
});

test("Library waits for the shelf above its anchor, unless the reader has moved on", () => {
  for (const interrupted of [false, true]) {
    const ui = load({ type: "back_forward", pathname: "/library", hash: "#inquiry" });
    ui.root.scrollHeight = 19269;
    ui.root.dataset.scrollMotionReady = "true";
    ui.document.querySelector = (selector) => selector === ".library-hub-loading" ? {} : null;
    ui.startRestore(18071);
    ui.tick();
    assert.equal(ui.scrolls.length, 0);
    if (interrupted) ui.listeners.get("keydown")(new ui.KeyboardEvent("Tab"));
    ui.root.scrollHeight += 828;
    ui.document.querySelector = (selector) => selector === "#my-library .library-hub-grid" ? {} : null;
    ui.tick();
    assert.deepEqual(ui.scrolls.map(({ top }) => top), interrupted ? [] : [18071]);
    assert.equal(ui.root.dataset.routeScrollSettling, undefined);
    assert.equal(ui.listeners.size, 0);
    assert.equal(ui.frames.size, 0);
  }
});

test("an assistive skip without a key or pointer ends a pending cross-document restore", () => {
  const ui = load({ type: "back_forward", pathname: "/library", hash: "#library-browser" });
  ui.root.scrollHeight = 8000;
  ui.root.dataset.scrollMotionReady = "true";
  ui.document.querySelector = () => null;
  ui.startRestore(3500);
  ui.tick();
  activateSkip(ui);
  ui.document.querySelector = () => ({});
  ui.tick();
  assert.equal(ui.window.scrollY, 60);
  assert.deepEqual(ui.scrolls, []);
  assert.equal(ui.root.dataset.routeScrollSettling, undefined);
  assert.equal(ui.frames.size + ui.listeners.size, 0);
});

test("the reader's own scroll, touch, press or scroll key ends the wait; typing does not", () => {
  for (const type of ["wheel", "touchmove", "pointerdown"]) {
    const ui = load();
    ui.startRestore(9000);
    ui.tick();
    ui.listeners.get(type)({});
    ui.root.scrollHeight = 16482;
    ui.tick();
    assert.equal(ui.scrolls.length, 0, type);
    assert.equal(ui.frames.size, 0, type);
  }
  const typing = load();
  typing.startRestore(9000);
  typing.listeners.get("keydown")(new typing.KeyboardEvent("a"));
  typing.root.scrollHeight = 16482;
  typing.tick();
  assert.equal(typing.scrolls.length, 1, "a letter is not the reader moving on");
  const paging = load();
  paging.startRestore(9000);
  paging.listeners.get("keydown")(new paging.KeyboardEvent("PageDown"));
  paging.root.scrollHeight = 16482;
  paging.tick();
  assert.equal(paging.scrolls.length, 0);
});

test("it gives up after its window, and when the reader has left the page", () => {
  const late = load();
  late.startRestore(9000);
  late.tick(4100);
  late.root.scrollHeight = 16482;
  late.tick();
  assert.equal(late.scrolls.length, 0);
  assert.equal(late.frames.size, 0);
  const left = load();
  left.startRestore(9000);
  left.tick();
  left.window.location.pathname = "/world";
  left.root.scrollHeight = 16482;
  left.tick();
  assert.equal(left.scrolls.length, 0);
});

for (const [change, leave] of [
  ["a new fragment", (win) => (win.location.hash = "#records")],
  ["a different query", (win) => (win.location.search = "?view=other")],
  ["a different entry at the same URL", (win) => (win.history.state = { __TSR_key: "other" })],
]) {
  test(`a delayed reload yields to ${change}`, () => {
    const ui = load({ pathname: "/world" });
    ui.startRestore(9000);
    ui.tick();
    leave(ui.window);
    ui.root.scrollHeight = 16482;
    ui.tick();
    assert.equal(ui.scrolls.length, 0);
    assert.equal(ui.frames.size, 0);
    assert.equal(ui.listeners.size, 0);
  });
}

test("the saved offset belongs to the entry at render, even if navigation precedes the effect", () => {
  const ui = load({ pathname: "/world" });
  const target = ui.reloadPosition({ scrollX: 0, scrollY: 9000 });
  ui.window.history.state = { __TSR_key: "other" };
  ui.restoreReloadPosition(target, false);
  ui.root.scrollHeight = 16482;
  ui.tick();
  assert.equal(ui.scrolls.length, 0);
  assert.equal(ui.listeners.size, 0);
});

test("a state update on the same entry preserves the delayed reload", () => {
  const ui = load({ pathname: "/world" });
  ui.startRestore(9000);
  ui.tick();
  ui.window.history.state = { ...ui.window.history.state, metadata: true };
  ui.root.scrollHeight = 16482;
  ui.tick();
  assert.equal(ui.scrolls.length, 1);
  assert.equal(ui.scrolls[0].top, 9000);
});

test("a pending reload cannot resume after the document enters the back/forward cache", () => {
  const ui = load({ pathname: "/world" });
  ui.startRestore(9000);
  ui.tick();
  ui.listeners.get("pagehide")?.({ persisted: true });
  ui.root.scrollHeight = 16482;
  ui.tick();
  assert.equal(ui.scrolls.length, 0);
  assert.equal(ui.frames.size, 0);
  assert.equal(ui.listeners.size, 0);
});

test("a dossier lands on its full layout, then lets it go", () => {
  const ui = load({ pathname: "/riders/saga" });
  ui.root.scrollHeight = 20000;
  ui.startRestore(6000, true);
  ui.tick();
  assert.equal(ui.scrolls[0].restoring, "true", "held in full while the offset lands");
  assert.equal(ui.root.dataset.routeRestoring, "true");
  ui.tick();
  assert.equal(ui.root.dataset.routeRestoring, undefined);
});

test("a reload is a history arrival: no fresh-entry reset, and the restore is wired", () => {
  assert.match(
    gate,
    /useElementScrollRestoration\(\{\s*getElement: \(\) => \(typeof window === "undefined" \? undefined : window\),\s*\}\)/,
  );
  // The place read as the page was left; the router's own offset can be an older one.
  assert.match(gate, /const \[reloadTarget\] = useState\(\(\) => reloadPosition\(reloadedPlace\(\) \?\? savedWindow\)\);/);
  assert.match(
    gate,
    /const reloaded = previousPathname\.current === null && reloadArrival\.current;/,
  );
  assert.match(
    gate,
    /if \(reloaded\) historyTraversal\.current = true;\s*const fromHistory = historyTraversal\.current;/,
  );
  assert.match(
    gate,
    /if \(!reloadTarget\) return;\s*return restoreReloadPosition\(reloadTarget, DETAIL_ROUTE\.test\(window\.location\.pathname\)\);/,
  );
});

function mountDossier(previousPath, scrollY) {
  const guards = gate.slice(gate.indexOf("export function AppGuards()"));
  const layout = guards.slice(guards.lastIndexOf("useLayoutEffect("), guards.lastIndexOf("return null;"));
  const { outputText } = ts.transpileModule(
    `${slice("const DETAIL_ROUTE =", "function returningToRiderControl")}\n${layout}`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } },
  );
  const pathname = "/riders/saga";
  const ui = load({ type: "navigate", pathname });
  ui.window.scrollY = scrollY;
  const timers = new Set();
  const target = (name) => ({
    addEventListener: (type, fn) => ui.listeners.set(`${name}.${type}`, fn),
    removeEventListener(type, fn) {
      if (ui.listeners.get(`${name}.${type}`) === fn) ui.listeners.delete(`${name}.${type}`);
    },
  });
  Object.assign(ui.window, target("window"), {
    visualViewport: target("viewport"),
    setTimeout(fn) {
      const timer = { fn };
      timers.add(timer);
      return timer;
    },
    clearTimeout: (timer) => timers.delete(timer),
  });
  ui.root.removeAttribute = (name) => {
    if (name === "data-route-scroll-settling") delete ui.root.dataset.routeScrollSettling;
  };
  const cleanup = runInNewContext(outputText, {
    window: ui.window,
    document: ui.document,
    useLayoutEffect: (run) => run(),
    pathname,
    locationHash: "",
    sameSectionVisit: 0,
    SCROLL_KEYS,
    Element,
    previousPathname: { current: previousPath },
    historyTraversal: { current: false },
    reloadArrival: { current: false },
  });
  return { ui, timers, cleanup };
}

test("an assistive skip cancels deferred top resets on a fresh dossier navigation", () => {
  const { ui, timers, cleanup } = mountDossier("/world", 400);
  assert.equal(ui.scrolls.pop().top, 0);
  assert.ok(timers.size);
  activateSkip(ui);
  ui.tick();
  assert.equal(ui.window.scrollY, 60);
  assert.deepEqual(ui.scrolls, []);
  assert.equal(ui.frames.size + ui.listeners.size + timers.size, 0);
  assert.equal(ui.root.dataset.routeScrollSettling, undefined);
  cleanup();
});

function checkFirstMountScroll(beforeFirstFrame) {
  const { ui, timers, cleanup } = mountDossier(null, beforeFirstFrame ? 0 : 350);
  if (beforeFirstFrame) {
    assert.equal(ui.scrolls.length, 1);
    assert.equal(ui.scrolls.pop().top, 0);
    ui.window.scrollY = 350;
    ui.tick();
  }
  assert.equal(ui.window.scrollY, 350);
  assert.deepEqual(ui.scrolls, []);
  assert.deepEqual([...ui.listeners.keys()], []);
  assert.equal(ui.frames.size, 0);
  assert.equal(timers.size, 0);
  assert.equal(ui.root.dataset.routeScrollSettling, undefined);
  cleanup();
  assert.equal(ui.listeners.size, 0);
}

test("a pre-hydration scroll releases all first-mount reset listeners, frames and timers", () => {
  checkFirstMountScroll(false);
});

test("a scroll before the first frame cancels the last scheduled reset as well", () => {
  checkFirstMountScroll(true);
});

test("the browser's scroll anchoring waits for the whole reload restore", () => {
  const ui = load();
  ui.startRestore(2400);
  assert.equal(ui.anchoring(), false, "off before the page is tall enough");
  ui.root.scrollHeight = 5000;
  while (ui.frames.size) {
    const [[id, frame]] = ui.frames;
    ui.frames.delete(id);
    frame();
  }
  assert.equal(ui.window.scrollY, 2400);
  assert.equal(ui.anchoring(), true);
});
