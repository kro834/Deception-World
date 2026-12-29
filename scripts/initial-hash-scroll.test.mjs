import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import { parseDreamReaderHash } from "../src/lib/dream-reader-hash.js";

const read = (name) => readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8");
const router = read("router.tsx");
const gate = read("components/route-scroll-guards.ts");
const compile = (source) =>
  ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
const slice = (source, start, end) => {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from);
  assert.ok(from >= 0 && to > from, start);
  return source.slice(from, to);
};
// Run both real first-render decisions, including every delayed alignment.
const watch = compile(read("lib/route-initial-hash-scroll.js"));
const first = compile(`
${slice(router, "let firstRender", "export function getRouter")}
${slice(gate, "const DETAIL_ROUTE =", "export {")}
${slice(gate, "function reloadPosition(", "function restoreReloadPosition(")}
${slice(gate, "export function AppGuards()", "// A jump from a dossier")}
}
exports.mount = AppGuards;
exports.restore = () => !readerScrolledBeforeFirstRender();
`);

function landing(type = "navigate", hash = "#library-main", hiddenCopy = false, key, pathname = "/library") {
  const listeners = new Map();
  const window = {
    location: new URL(`https://example.org${pathname}?view=works${hash}`),
    history: key ? { state: { __TSR_key: key } } : undefined,
    performance: { getEntriesByType: () => [{ type }] },
    scrollY: 0,
    setTimeout: (fn) => fn(),
    addEventListener(name, fn, options) {
      assert.ok(!listeners.has(name), name);
      if (["keydown", "wheel", "touchmove", "pointerdown", "pointerup", "pointercancel"].includes(name))
        assert.deepEqual([options?.capture, options?.passive], [true, true]);
      listeners.set(name, fn);
    },
    removeEventListener(name, fn, capture) {
      if (["keydown", "wheel", "touchmove", "pointerdown", "pointerup", "pointercancel"].includes(name)) assert.equal(capture, true);
      if (listeners.get(name) === fn) listeners.delete(name);
    },
  };
  const emit = (name, props = {}) =>
    listeners.get(name)?.({ type: name, isTrusted: true, timeStamp: 1000, ...props });
  const scroll = (to, timeStamp = 1050) => {
    window.scrollY = to;
    emit("scroll", { timeStamp });
  };
  const exports = {};
  const context = { window, exports };
  runInNewContext(watch, context);
  runInNewContext(exports.initialHashScrollScript(), { window });
  const root = { dataset: {}, removeAttribute: () => delete root.dataset.routeScrollSettling };
  let alignments = 0;
  const anchor = {
    closest: (selector) => selector === "main" ? { parentElement: { closest: () => null } } : null,
    scrollIntoView: () => alignments++,
  };
  const previous = {
    closest: () => ({ parentElement: { closest: (selector) => selector === "[hidden]" ? {} : null } }),
    scrollIntoView: () => assert.fail("aligned the hidden route instead of the active document"),
  };
  runInNewContext(first, {
    CSS: { escape: (id) => id },
    ...context,
    preserveInitialHashScroll: exports.preserveInitialHashScroll,
    document: {
      documentElement: root,
      addEventListener() {},
      removeEventListener() {},
      getElementById: () => hiddenCopy ? previous : anchor,
      querySelectorAll: (selector) => {
        assert.equal(selector, hash);
        return [previous, anchor];
      },
    },
    useLayoutEffect: (fn) => fn(),
    useEffect() {},
    useRouterState: ({ select }) => select({ location: window.location }),
    useElementScrollRestoration: () => undefined,
    reloadedPlace: () => undefined,
    useState: (init) => [typeof init === "function" ? init() : init],
    useRef: (current) => ({ current }),
    useRouter: () => ({}),
    nextFrame: () => Promise.resolve(),
    wait: () => Promise.resolve(),
  });
  return {
    window,
    emit,
    scroll,
    listeners,
    preserve: exports.preserveInitialHashScroll,
    async check({ restore = true, align = true, gateFirst = false } = {}) {
      if (gateFirst) exports.mount();
      assert.equal(exports.restore(), restore, "first router restoration");
      if (!gateFirst) exports.mount();
      await new Promise((resolve) => setImmediate(resolve));
      assert.equal(alignments, align ? 7 : 0, "initial and delayed anchor alignments");
      assert.equal(root.dataset.routeScrollSettling, undefined);
      assert.equal(exports.restore(), true, "subsequent navigation");
      assert.equal(listeners.size, 0, "all pre-hydration listeners retired");
      assert.equal(window.__dwTakeInitialHashScroll, undefined);
    },
  };
}

test("a duplicate hash in a retained hidden route aligns only the visible document", async () => {
  await landing("navigate", "#library-main", true).check();
});

test("a fresh hash visit keeps a manual read made before either first-render callback", async () => {
  for (const [name, options] of [
    ["wheel", { deltaY: 960 }],
    ["touchmove", { touches: [{}] }],
    ["keydown", { key: "PageDown" }],
  ]) {
    for (const gateFirst of [true, false]) {
      const ui = landing();
      ui.scroll(90, 100); // the browser's own fragment jump
      ui.emit(name, options);
      ui.scroll(1050);
      assert.deepEqual([...ui.listeners.keys()], ["hashchange", "popstate", "pagehide"]);
      await ui.check({ restore: false, align: false, gateFirst });
    }
  }
});

const sagaGalleryPress = (overControl = true, properties = {}) => ({
  pointerType: "touch", isPrimary: true, button: 0, pointerId: 7,
  target: { closest: (selector) => overControl && selector === "#open-gallery, #visual-feature" },
  ...properties,
});

test("the Saga gallery's first real touch keeps its target through hydration", async () => {
  for (const gateFirst of [true, false]) {
    const ui = landing("navigate", "#visuals", false, undefined, "/saga-cinema");
    ui.scroll(6633, 100);
    ui.emit("pointerdown", sagaGalleryPress());
    // The other contact cannot release this still-held press.
    ui.emit("pointerup", { pointerId: 9 });
    await ui.check({ restore: false, align: false, gateFirst });
  }
});

test("only a still-held trusted primary Saga visual-control touch defers the initial landing", async () => {
  for (const end of ["pointerup", "pointercancel"]) {
    const ui = landing("navigate", "#visuals", false, undefined, "/saga-cinema");
    ui.scroll(6633, 100);
    ui.emit("pointerdown", sagaGalleryPress());
    ui.emit(end, { pointerId: 7 });
    await ui.check();
  }
  for (const properties of [
    { isTrusted: false }, { isPrimary: false }, { pointerType: "mouse" }, { button: 2 },
    { defaultPrevented: true }, { target: { closest: () => false } },
  ]) {
    const ui = landing("navigate", "#visuals", false, undefined, "/saga-cinema");
    ui.emit("pointerdown", sagaGalleryPress(true, properties));
    await ui.check();
  }
  await landing("navigate", "#visuals", false, undefined, "/saga-cinema").check();
  for (const [type, hash, pathname] of [
    ["navigate", "#visuals", "/world"], ["navigate", "#films", "/saga-cinema"],
    ["reload", "#visuals", "/saga-cinema"], ["back_forward", "#visuals", "/saga-cinema"],
  ]) {
    const ui = landing(type, hash, false, type === "navigate" ? undefined : "saved", pathname);
    ui.emit("pointerdown", sagaGalleryPress());
    await ui.check();
  }
});

test("an identical URL in a new history entry does not inherit the initial reading position", async () => {
  const ui = landing("navigate", "#ep-scene-09");
  ui.window.history = { state: { __TSR_key: "original" } };
  ui.scroll(90, 100);
  ui.emit("wheel", { deltaY: 960 });
  ui.scroll(1050);
  await ui.check({ restore: false, align: false });
  assert.equal(ui.preserve(), true);
  ui.window.history.state = { __TSR_key: "next" };
  assert.equal(ui.preserve(), false);
});

// 2026-12-22: Shift+Tab twice, 3 ms apart. The scroll of the first press carried
// its frame's time, 438, and the second press was already at 440: the reader on the
// previous quote was taken back to the ED (10 of 12 visits).
test("a second quick key does not hide the scroll that the first one made", async () => {
  const ui = landing();
  ui.scroll(47_783, 337); // the browser's own fragment jump
  ui.emit("keydown", { key: "Tab", timeStamp: 427 });
  ui.emit("keydown", { key: "Tab", timeStamp: 440 });
  ui.scroll(47_410, 438);
  await ui.check({ restore: false, align: false });
});

test("a jump from before the keys, or long after an unanswered one, is not the reader's", async () => {
  const before = landing();
  before.emit("keydown", { key: "Tab", timeStamp: 427 });
  before.emit("keydown", { key: "Tab", timeStamp: 440 });
  before.scroll(47_783, 420);
  await before.check();
  const stale = landing();
  stale.emit("keydown", { key: "Tab", timeStamp: 427 });
  stale.emit("keydown", { key: "Tab", timeStamp: 2000 });
  stale.scroll(47_783, 1990);
  await stale.check();
});

test("Tab and Shift+Tab keep the newly focused control in view on a delayed ED landing", async () => {
  for (const shiftKey of [false, true]) {
    for (const gateFirst of [true, false]) {
      const ui = landing("navigate", "#ed");
      ui.scroll(9010, 100);
      ui.emit("keydown", { key: "Tab", shiftKey, target: { closest: () => !shiftKey } });
      ui.scroll(shiftKey ? 7600 : 9900);
      await ui.check({ restore: false, align: false, gateFirst });
    }
  }
});

test("a fragment jump, unrelated input or a scroll that never moved still lands normally", async () => {
  for (const [name, options, destination, timestamp] of [
    ["wheel", { deltaY: 0 }, 900],
    ["wheel", { deltaY: 20, ctrlKey: true }, 900],
    ["wheel", { deltaY: 20, isTrusted: false }, 900],
    ["wheel", { deltaY: 20 }, 90],
    ["wheel", { deltaY: 20 }, 900, 4000],
    ["touchmove", { touches: [{}, {}] }, 900],
    ["keydown", { key: "a" }, 900],
    ["keydown", { key: "Tab" }, 90],
    ["keydown", { key: "Tab", defaultPrevented: true }, 900],
    ["keydown", { key: "Tab", ctrlKey: true }, 900],
    ["keydown", { key: "PageDown", target: { closest: () => true } }, 900],
  ]) {
    const ui = landing();
    ui.scroll(90, 100);
    ui.emit(name, options);
    ui.scroll(destination, timestamp);
    await ui.check();
  }
  const automatic = landing();
  automatic.scroll(960);
  await automatic.check();
});

test("on a rebuilt history entry only a new scroll by this reader supersedes the saved place", async () => {
  for (const type of ["reload", "back_forward"]) {
    for (const hash of ["", "#library-main"]) {
      for (const gateFirst of [false, true]) {
        const ui = landing(type, hash, false, "read");
        ui.scroll(3200, 450); // automatic browser restoration
        ui.emit("wheel", { deltaY: -660 });
        ui.scroll(2540);
        await ui.check({ restore: false, align: false, gateFirst });
        const untouched = landing(type, hash, false, "saved");
        untouched.scroll(3200, 450);
        await untouched.check({ restore: true, align: !!hash, gateFirst });
      }
      const replaced = landing(type, hash, false, "first");
      replaced.emit("touchmove", { touches: [{}] });
      replaced.scroll(430);
      replaced.window.history.state.__TSR_key = "second";
      await replaced.check({ restore: true, align: !!hash });
    }
  }
});

test("unkeyed reloads, Back/Forward and a changed entry never inherit the reading exception", async () => {
  for (const type of ["reload", "back_forward", "prerender"]) {
    const ui = landing(type);
    assert.equal(ui.listeners.size, 0);
    ui.scroll(960);
    await ui.check();
  }
  for (const changed of ["pagehide", "hashchange", "popstate", "changed URL"]) {
    const ui = landing();
    ui.emit("wheel", { deltaY: 960 });
    ui.scroll(960);
    if (changed === "changed URL") ui.window.location.search = "?other=1";
    else ui.emit(changed);
    await ui.check();
  }
});

test("a fresh URL without a fragment retains its existing router-only protection", async () => {
  const ui = landing("navigate", "");
  assert.equal(ui.listeners.size, 0);
  ui.scroll(960);
  await ui.check({ restore: false, align: false });
});

// Slow paints can leave the real header or animation one frame behind the
// last timer. Drive that frame separately from the arrival's normal clock.
const alignRoute = compile(`
${slice(gate, "const DETAIL_ROUTE =", "export {")}
exports.align = settleRouteHash;
exports.cancel = cancelHashAlignment;
`);

for (const path of [
  "/world?guide=keepers#manager-archive",
  "/characters/dante#character-section-04",
  "/dream-chapter#cases",
  "/dream-chapter#dream-chapter-index",
  "/dream-chapter#dream-case-2",
  "/dream-chapter#dream-case-2-paragraph-3",
  "/library#inquiry",
]) {
  test(`the final alignment reads the mounted layout at ${path} and yields to input`, async () => {
    for (const action of ["ready", "wheel", "replace", "timeout"]) {
      const window = { location: new URL(path, "https://example.test") };
      const listeners = new Map();
      const frames = new Map();
      const timers = new Map();
      let id = 0;
      let ready = false;
      const landings = [];
      const shell = { style: { getPropertyValue: () => ready ? "108px" : "" } };
      const panel = {
        getClientRects: () => [{}],
        getAnimations: () => ready ? [] : [{ animationName: "ring-d1-part", playState: "running" }],
      };
      // The disclosure has opened and the route mounted, but the paragraph
      // may still be measured at the spring's initial scale.
      const overview = path.endsWith("#cases") || path.endsWith("#dream-chapter-index");
      const section = { style: { contentVisibility: "" } };
      const paragraph = path.includes("-paragraph-");
      const body = {
        getAnimations: () => ready ? [] : [
          { animationName: "ring-expand-child", playState: "running" },
        ],
      };
      const target = {
        get open() { return paragraph || ready; },
        closest(selector) {
          if (selector === "#cases" && overview) return section;
          if (selector === ".site-shell") return shell;
          if (selector.includes("#dossier-index")) return panel;
          if (selector === "details") return target;
          if (selector === ".dream-story-case-body" && paragraph) return body;
          return null;
        },
        scrollIntoView: () => landings.push(ready),
      };
      const root = { dataset: paragraph ? { worldPageVisible: "true" } : {} };
      const document = {
        documentElement: root,
        fonts: { status: "loaded" },
        getElementById: () => target,
        querySelector: (selector) => ready && selector === "#my-library .library-hub-grid" ? {} : null,
        addEventListener: (key, fn) => listeners.set(key, fn),
        removeEventListener: (key) => listeners.delete(key),
      };
      Object.assign(window, {
        setTimeout: (fn) => { timers.set(++id, fn); return id; },
        clearTimeout: (key) => timers.delete(key),
        requestAnimationFrame: (fn) => { frames.set(++id, fn); return id; },
        cancelAnimationFrame: (key) => frames.delete(key),
      });
      const exports = {};
      runInNewContext(alignRoute, {
        window, document, exports, parseDreamReaderHash,
        isScrollIntent: () => true,
        nextFrame: () => Promise.resolve(),
        wait: () => Promise.resolve(),
      });
      const landing = exports.align(window.location.hash.slice(1));
      await new Promise((resolve) => setImmediate(resolve));
      assert.equal(frames.size, 1, "the last alignment is held while the layout is pending");
      const pending = landings.length;
      if (overview && action === "ready") {
        // The last timer can fire before the route mounts. It then holds
        // the preceding sections open; a late font can move them again.
        root.dataset.worldPageVisible = "true";
        for (const [visibility, fonts] of [["visible", "loaded"], ["", "loading"]]) {
          section.style.contentVisibility = visibility;
          document.fonts.status = fonts;
          for (const [key, frame] of [...frames]) {
            frames.delete(key);
            frame();
          }
          await new Promise((resolve) => setImmediate(resolve));
          assert.equal(landings.length, pending);
          assert.equal(frames.size, 1);
        }
        document.fonts.status = "loaded";
      }
      if (action === "wheel") listeners.get("wheel")({ type: "wheel" });
      if (action === "replace") exports.cancel();
      if (action === "timeout") {
        assert.equal(timers.size, 1);
        for (const resolve of timers.values()) resolve();
      } else {
        ready = true;
        root.dataset.worldPageVisible = "true";
        for (const [key, frame] of [...frames]) {
          frames.delete(key);
          frame();
        }
      }
      await landing;
      assert.deepEqual(landings.slice(pending), action === "ready" ? [true] : []);
      assert.equal(listeners.size + frames.size + timers.size, 0);
    }
  });
}
