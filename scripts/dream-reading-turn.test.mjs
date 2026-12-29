import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { Script, createContext } from "node:vm";
import React from "react";
import ts from "typescript";
import {
  DREAM_CASES,
  DREAM_CHARACTERS,
} from "../src/components/dream-chapter/dream-chapter-data.ts";
import { dossierImage } from "../src/lib/dossier-images.ts";
import { selectDreamQuoteRange } from "../src/components/dream-chapter/dream-quote-range.ts";
import * as reader from "../src/lib/dream-reader-state.js";

const require = createRequire(import.meta.url);
const read = (relPath) => readFileSync(new URL(`../${relPath}`, import.meta.url), "utf8");

function createRoomHarness(initialCase = "1", document) {
  const states = [];
  const refs = [];
  const effects = [];
  const frames = new Map();
  const releases = [];
  let onHistory;
  const history = {
    subscribe(callback) {
      onHistory = callback;
      return () => {
        onHistory = undefined;
      };
    },
  };
  let nextFrame = 0;
  let cursor = 0;
  let refCursor = 0;
  let activeReact = React;

  const reactProxy = new Proxy(React, {
    get(_, prop) {
      return activeReact[prop];
    },
  });
  const jsxRuntime = require("react/jsx-runtime");

  const code = ts.transpileModule(read("src/components/dream-chapter/dream-reading-room.tsx"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;

  const exports = {};
  const cleanups = [];
  const window = new EventTarget();
  const key = reader.DREAM_READER_STORAGE_KEY;
  const initial = {
    version: 1,
    size: "standard",
    spacing: "standard",
    bookmark: { caseNo: initialCase, paragraph: 1 },
  };
  const store = new Map([[key, JSON.stringify(initial)]]);
  window.localStorage = {
    getItem: (name) => store.get(name) ?? null,
    setItem: (name, value) => store.set(name, value),
  };
  const context = createContext({
    exports,
    window,
    document,
    requestAnimationFrame(callback) {
      frames.set(++nextFrame, callback);
      return nextFrame;
    },
    cancelAnimationFrame: (id) => frames.delete(id),
    getComputedStyle: () => ({ visibility: "visible" }),
    Event,
    localStorage: window.localStorage,
    require(specifier) {
      if (specifier === "react") return reactProxy;
      if (specifier === "react/jsx-runtime") return jsxRuntime;
      if (specifier === "@tanstack/react-router") return { useRouter: () => ({ history }) };
      if (specifier === "@/lib/viewport-scroll-lock.js")
        return { acquireViewportScrollLock: () => () => {} };
      if (specifier === "@/lib/dream-reader-state.js")
        return {
          ...reader,
          watchDreamReaderStorage: (refresh) => reader.watchDreamReaderStorage(refresh, window),
        };
      if (specifier === "../world/use-reading-fit") return { useReadingFit: () => {} };
      if (specifier === "@/lib/dossier-images") return { dossierImage };
      if (specifier === "./dream-quote-range") return { selectDreamQuoteRange };
      if (specifier === "./dream-dialog-history")
        return { claimDreamDialogEntry: () => (reason) => releases.push(reason) };
      if (specifier === "./dream-chapter-data") return { DREAM_CASES, DREAM_CHARACTERS };
      return require(specifier);
    },
  });
  new Script(code, { filename: "dream-reading-room.tsx" }).runInContext(context);

  activeReact = {
    ...React,
    useId: () => ":r0:",
    useRef: (init) => (refs[refCursor++] ??= { current: init }),
    useEffect: (effect) => effects.push(effect),
    useLayoutEffect(effect) {
      const release = effect();
      if (release) cleanups.push(release);
    },
    useCallback: (fn) => fn,
    useState(init) {
      const idx = cursor++;
      if (!(idx in states)) {
        states[idx] = typeof init === "function" ? init() : init;
      }
      const setState = (next) => {
        states[idx] = typeof next === "function" ? next(states[idx]) : next;
      };
      return [states[idx], setState];
    },
  };

  function expand(node) {
    if (
      node == null ||
      typeof node === "boolean" ||
      typeof node === "string" ||
      typeof node === "number"
    ) {
      return node;
    }
    if (Array.isArray(node)) return node.map(expand);
    if (typeof node.type === "function") return expand(node.type(node.props ?? {}));
    const children = node.props?.children;
    const expandedChildren =
      children === undefined
        ? undefined
        : Array.isArray(children)
          ? children.map(expand)
          : expand(children);
    return { ...node, props: { ...node.props, children: expandedChildren } };
  }

  function findAll(node, predicate, out = []) {
    if (!node || typeof node !== "object") return out;
    if (Array.isArray(node)) {
      node.forEach((child) => findAll(child, predicate, out));
      return out;
    }
    if (predicate(node)) out.push(node);
    if (node.props?.children !== undefined) findAll(node.props.children, predicate, out);
    return out;
  }

  return {
    key,
    window,
    store,
    initial,
    releases,
    back: () => onHistory({ action: { type: "BACK" } }),
    flushEffects() {
      for (const effect of effects.splice(0)) {
        const release = effect();
        if (release) cleanups.push(release);
      }
    },
    flushFrame() {
      const pending = [...frames.values()];
      frames.clear();
      for (const callback of pending) callback();
    },
    dispose() {
      for (const cleanup of cleanups.splice(0)) cleanup();
    },
    render(props = { trigger: null, onClose() {} }) {
      this.dispose();
      cursor = 0;
      refCursor = 0;
      effects.length = 0;
      const tree = expand(activeReact.createElement(exports.DreamReadingRoom, props));
      return {
        tree,
        findAll: (predicate) => findAll(tree, predicate),
        click: (label) =>
          findAll(
            tree,
            (n) => n.type === "button" && n.props.children === label,
          )[0].props.onClick(),
      };
    },
  };
}

test("open reading room keeps a draft, tracks untouched settings and never follows a remote chapter", () => {
  const h = createRoomHarness("1");
  const { key, store, window, initial } = h;
  h.render().click("行間を広く");
  assert.deepEqual(JSON.parse(store.get(key)), initial, "typography only saves on explicit save");
  const remote = { ...initial, size: "large", bookmark: { caseNo: "5", paragraph: 3 } };
  store.set(key, JSON.stringify(remote));
  window.dispatchEvent(Object.assign(new Event("storage"), { key }));
  window.dispatchEvent(Object.assign(new Event("storage"), { key, storageArea: null }));
  assert.equal(h.render().tree.props["data-size"], "standard");
  window.dispatchEvent(
    Object.assign(new Event("storage"), { key, storageArea: window.localStorage }),
  );
  const updated = h.render();
  assert.equal(updated.tree.props["data-size"], "large");
  assert.equal(updated.tree.props["data-spacing"], "comfortable");
  assert.equal(updated.findAll((node) => node.props?.["data-bookmarked"])[0], undefined);
  assert.equal(
    updated.findAll((node) => node.props?.["data-room-paragraph"])[0].props["data-case-no"],
    "1",
  );
  assert.deepEqual(JSON.parse(store.get(key)), remote);

  // Another write before its event can be delivered must still be preserved.
  store.set(key, JSON.stringify({ ...remote, size: "standard" }));
  let notifications = 0;
  window.addEventListener("dream-reader-state-change", () => notifications++);
  updated.click("しおりを保存");
  assert.equal(notifications, 1);
  assert.deepEqual(JSON.parse(store.get(key)), { ...initial, spacing: "comfortable" });
  assert.equal(h.render().tree.props["data-size"], "standard");
  const status = () =>
    h.render().findAll((node) => node.props?.role === "status")[0].props.children;
  assert.match(status(), /保存しました/);
  store.set(key, JSON.stringify({ ...initial, size: "large" }));
  window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
  assert.match(status(), /保存しました/, "typography alone does not invalidate the bookmark");
  store.delete(key);
  window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
  assert.equal(status(), "");
  assert.equal(h.render().tree.props["data-spacing"], "standard");
  assert.equal(store.has(key), false);
  h.dispose();
});

test("room save waits for a successful read and retains unsaved choices through recovery", () => {
  const h = createRoomHarness();
  const { key, window, store, initial } = h;
  h.render().click("文字を大きく");
  const { getItem, setItem } = window.localStorage;
  window.localStorage.getItem = () => {
    throw Error("denied");
  };
  h.render().click("しおりを保存");
  assert.deepEqual(JSON.parse(store.get(key)), initial);
  assert.match(
    h.render().findAll((node) => node.props?.role === "status")[0].props.children,
    /保存できません/,
  );
  window.localStorage.getItem = getItem;
  window.localStorage.setItem = () => {
    throw Error("quota");
  };
  h.render().click("しおりを保存");
  assert.equal(h.render().tree.props["data-size"], "large");
  window.localStorage.setItem = setItem;
  store.set(key, JSON.stringify({ ...initial, spacing: "comfortable", bookmark: null }));
  window.dispatchEvent(
    Object.assign(new Event("storage"), { key, storageArea: window.localStorage }),
  );
  assert.match(
    h.render().findAll((node) => node.props?.role === "status")[0].props.children,
    /保存できません/,
  );
  h.render().click("しおりを保存");
  assert.deepEqual(JSON.parse(store.get(key)), {
    ...initial,
    size: "large",
    spacing: "comfortable",
  });
  h.dispose();
});

test("CASE 0 opens the same full-size Ciel print as the dossier only on request", () => {
  const harness = createRoomHarness("0");
  const initial = harness.render();
  const ciel = DREAM_CHARACTERS.find(({ id }) => id === "ciel");
  const portrait = (node) => node.type === "img" && node.props.src === ciel.portrait;
  assert.equal(initial.findAll(portrait).length, 0);
  initial.findAll((node) => node.props?.["aria-controls"] === "dream-scene-ciel")[0].props.onClick();
  const [{ props }] = harness.render().findAll(portrait);
  assert.equal(props.alt, ciel.portraitAlt);
  assert.equal(props.srcSet, "/dream-chapter-ciel-delivery.webp");
  assert.deepEqual([props.width, props.height], [1022, 1539]);
});

test("only an explicit room close retains opener focus across the dialog history step", () => {
  for (const action of ["close", "Escape", "Back", "hashchange"]) {
    const document = { activeElement: null, documentElement: { dataset: {} } };
    const h = createRoomHarness("0", document);
    h.window.location = { pathname: "/dream-chapter" };
    const trigger = {
      isConnected: true,
      getBoundingClientRect: () => ({ top: 100, height: 48 }),
      focus({ preventScroll }) {
        assert.equal(preventScroll, true);
        document.activeElement = this;
      },
    };
    const modal = Object.assign(new EventTarget(), {
      showModal() {
        this.open = true;
      },
      close() {
        this.open = false;
      },
    });
    let closes = 0;
    const props = {
      trigger,
      onClose() {
        closes++;
      },
    };
    h.render(props).tree.props.ref.current = modal;
    const view = h.render(props);
    assert.equal(modal.open, true);
    if (action === "close") view.click("閉じる ×");
    else if (action === "Escape") {
      const event = new Event("cancel", { cancelable: true });
      view.tree.props.onCancel(event);
      assert.equal(event.defaultPrevented, true);
    } else if (action === "Back") h.back();
    else h.window.dispatchEvent(new Event("hashchange"));
    h.dispose();
    const explicit = action === "close" || action === "Escape";
    assert.equal(closes, 1, action);
    assert.equal(modal.open, false, action);
    const reason = explicit ? "retain-focus" : action === "Back" ? undefined : "navigation";
    assert.deepEqual(h.releases, [reason], action);
    assert.equal(document.activeElement, explicit ? trigger : null, action);
  }
});

function attachReadingTargets(view, document) {
  const scroller = {
    scrollTop: 0,
    clientHeight: 420,
    getBoundingClientRect: () => ({ top: 0 }),
  };
  const target = (top) => ({
    getBoundingClientRect: () => ({ top: top - scroller.scrollTop, height: 44 }),
    focus() {
      document.activeElement = this;
    },
  });
  const word = target(110);
  const second = target(760);
  scroller.querySelector = (selector) => (selector === '[data-room-paragraph="2"]' ? second : null);
  const button = view.findAll((node) => node.props?.className === "dream-scene-word")[0];
  if (button) button.props.ref.current = word;
  view.findAll((node) => node.props?.className === "dream-reading-scroll")[0].props.ref.current =
    scroller;
  return { scroller, word, second, button, source: target(470) };
}

function jumpToSecond(view) {
  view.findAll((node) => node.props?.["aria-label"] === "2段落目へ移動")[0].props.onClick();
}

test("closing the Ciel print returns to its word without stealing a newer paragraph jump", () => {
  for (const jump of [false, true]) {
    const document = { activeElement: null };
    const h = createRoomHarness("0", document);
    const { scroller, word, second, button } = attachReadingTargets(h.render(), document);
    button.props.onClick();
    const opened = h.render();
    scroller.scrollTop = 340;
    opened.click("原画を閉じて本文に戻る");
    const closed = h.render();
    if (jump) jumpToSecond(closed);
    h.flushFrame();
    assert.equal(scroller.scrollTop, jump ? 736 : 0);
    assert.equal(document.activeElement, jump ? second : word);
    h.dispose();
  }
});

function pendingCielQuote(initialCase = "0") {
  const document = { activeElement: null };
  const h = createRoomHarness(initialCase, document);
  const props = {
    trigger: null,
    onClose() {},
    personTarget: { id: "ciel", paragraphId: "dream-person-ciel-section-2-paragraph-1" },
  };
  const first = h.render(props);
  h.flushEffects();
  const { scroller, second, source } = attachReadingTargets(first, document);
  if (initialCase !== "0") scroller.scrollTop = 350;
  const opened = h.render(props);
  opened.tree.props.ref.current = {
    querySelector: (selector) => (selector === "#dream-room-ciel-overview-1" ? source : null),
  };
  return { h, document, opened, scroller, second, source };
}

test("the initial scroll reset from another bookmarked chapter still reaches the Ciel quote", () => {
  const { h, document, scroller, source } = pendingCielQuote("5");
  assert.equal(scroller.scrollTop, 0);
  h.flushFrame();
  h.flushFrame();
  assert.equal(scroller.scrollTop, 446);
  assert.equal(document.activeElement, source);
  h.dispose();
});

test("a newer paragraph jump wins over the pending Ciel quote landing", () => {
  for (const jump of [false, true]) {
    const { h, document, opened, scroller, second, source } = pendingCielQuote();
    h.flushFrame();
    if (jump) jumpToSecond(opened);
    h.flushFrame();
    assert.equal(scroller.scrollTop, jump ? 736 : 446);
    assert.equal(document.activeElement, jump ? second : source);
    h.dispose();
  }
});

for (const action of ["Tab", "wheel", "pending wheel", "pointer", "focus", "scroll"]) {
  test(`the pending Ciel quote respects a newer ${action} action`, () => {
    const { h, document, opened, scroller, second } = pendingCielQuote();
    const room = opened.tree.props;
    h.flushFrame();
    if (action === "Tab") {
      const stop = { ...second, closest: () => null, getClientRects: () => [{}] };
      const event = {
        key: "Tab",
        currentTarget: { querySelectorAll: () => [stop] },
        preventDefault() {},
      };
      room.onKeyDownCapture(event);
      room.onKeyDown(event);
      assert.equal(document.activeElement, stop);
    } else if (action === "wheel" || action === "pending wheel") {
      room.onWheelCapture({ deltaY: 112 });
      if (action === "wheel") scroller.scrollTop = 112;
    } else if (action === "pointer") room.onPointerDownCapture({ pointerType: "touch" });
    else if (action === "focus") second.focus();
    else scroller.scrollTop = 112;
    const focus = document.activeElement;
    const top = scroller.scrollTop;
    h.flushFrame();
    assert.equal(document.activeElement, focus);
    assert.equal(scroller.scrollTop, top);
    h.dispose();
  });
}

test("Tab leaves closed reading settings even when their hidden controls still have layout boxes", () => {
  const document = { activeElement: null };
  const harness = createRoomHarness("0", document);
  const keydown = harness.render().tree.props.onKeyDown;
  let open = false;
  const control = (inSettings = false) => ({
    getClientRects: () => [{}],
    closest: (selector) =>
      selector === "details:not([open]) > :not(summary)" && inSettings && !open ? {} : null,
    focus() {
      if (!inSettings || open) document.activeElement = this;
    },
  });
  const [summary, typeSize, spacing, prose] = [control(), control(true), control(true), control()];
  const tab = (shiftKey = false) => {
    keydown({
      key: "Tab",
      shiftKey,
      currentTarget: { querySelectorAll: () => [summary, typeSize, spacing, prose] },
      preventDefault() {},
    });
  };
  summary.focus();
  tab();
  assert.equal(document.activeElement, prose);
  tab(true);
  assert.equal(document.activeElement, summary);
  open = true;
  tab();
  assert.equal(document.activeElement, typeSize);
  tab();
  assert.equal(document.activeElement, spacing);
  tab();
  assert.equal(document.activeElement, prose);
  harness.dispose();
});

test("DreamReadingRoom sets data-turn-direction='next' | 'prev' across chapter buttons, select and footer pager", () => {
  const harness = createRoomHarness("1");

  // Initial open has no turn direction.
  let view = harness.render();
  let paper = view.findAll((n) => n.props?.className === "dream-reading-paper")[0];
  assert.equal(paper.props["data-turn-direction"], undefined);
  assert.equal(view.tree.props["data-turn-direction"], undefined);

  // Next button (1 -> 2): data-turn-direction="next"
  const nextBtn = view
    .findAll((n) => n.type === "button" && n.props?.children === "次の章 →")
    .at(0);
  assert.ok(nextBtn);
  nextBtn.props.onClick();
  view = harness.render();
  paper = view.findAll((n) => n.props?.className === "dream-reading-paper")[0];
  assert.equal(paper.props["data-turn-direction"], "next");
  assert.equal(view.tree.props["data-turn-direction"], "next");

  // Prev button (2 -> 1): data-turn-direction="prev"
  const prevBtn = view
    .findAll((n) => n.type === "button" && n.props?.children === "← 前の章")
    .at(0);
  assert.ok(prevBtn);
  prevBtn.props.onClick();
  view = harness.render();
  paper = view.findAll((n) => n.props?.className === "dream-reading-paper")[0];
  assert.equal(paper.props["data-turn-direction"], "prev");
  assert.equal(view.tree.props["data-turn-direction"], "prev");

  // Select dropdown jump forward (1 -> 5): data-turn-direction="next"
  const chapterSelect = view
    .findAll(
      (n) =>
        n.type === "label" &&
        n.props?.className === "dream-reading-chapter-select",
    )[0]
    .props.children.find((child) => child?.type === "select");
  chapterSelect.props.onChange({ target: { value: "5" } });
  view = harness.render();
  paper = view.findAll((n) => n.props?.className === "dream-reading-paper")[0];
  assert.equal(paper.props["data-turn-direction"], "next");

  // Sidebar chapter button backward (5 -> 3): data-turn-direction="prev"
  const sidebarButtons = view.findAll(
    (n) =>
      n.type === "nav" && n.props?.className === "dream-reading-chapters",
  )[0].props.children;
  sidebarButtons[3].props.onClick();
  view = harness.render();
  paper = view.findAll((n) => n.props?.className === "dream-reading-paper")[0];
  assert.equal(paper.props["data-turn-direction"], "prev");

  // Clicking the already active chapter (3 -> 3) preserves current turn state without throwing.
  sidebarButtons[3].props.onClick();
  view = harness.render();
  paper = view.findAll((n) => n.props?.className === "dream-reading-paper")[0];
  assert.equal(paper.props["data-turn-direction"], "prev");
});

test("styles-dream-reader.css directional washi slide obeys <=320ms, motion gates, zero !important/infinite/fixed/sticky and balanced syntax", () => {
  const rawCss = read("src/styles-dream-reader.css");
  assert.doesNotMatch(rawCss, /!important/);
  assert.doesNotMatch(rawCss, /\binfinite\b/);
  assert.doesNotMatch(rawCss, /position:\s*(?:fixed|sticky)/);

  const css = rawCss.replace(/\/\*[\s\S]*?\*\//g, "");
  let depth = 0;
  for (const ch of css) {
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      assert.ok(depth >= 0, "unbalanced closing brace in styles-dream-reader.css");
    }
  }
  assert.equal(depth, 0, "all CSS blocks are balanced");

  assert.match(css, /\.dream-reading-paper\[data-turn-direction="next"\]/);
  assert.match(css, /\.dream-reading-paper\[data-turn-direction="prev"\]/);
  assert.match(css, /@media \(prefers-reduced-motion: no-preference\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /data-world-effects="economy"/);
  assert.match(css, /data-world-effects="saver"/);
  assert.match(css, /data-world-effects="static"/);
  assert.match(css, /data-motion-enabled="false"/);
  assert.match(css, /@media \(forced-colors: active\)/);

  const durations = [...css.matchAll(/animation:\s*[\w-]+\s+(\d+)ms/g)].map((m) => Number(m[1]));
  assert.ok(durations.length >= 3, "defines next, prev and luster finite animations");
  for (const dur of durations) {
    assert.ok(dur <= 320, `animation duration ${dur}ms must stay <= 320ms`);
  }

  // Verify horizontal shift stays strictly within .dream-reading-scroll padding (12px mobile / 20px+ desktop)
  // and vertical Y shift is 0 so Playwright scrollWidth and glyph-anchor tests remain invariant.
  assert.match(css, /translate3d\(var\(--room-turn-offset,\s*10px\),\s*0,\s*0\)/);
  assert.match(css, /translate3d\(calc\(var\(--room-turn-offset,\s*10px\)\s*\*\s*-1\),\s*0,\s*0\)/);
});
