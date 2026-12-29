import * as menuPageContext from "../src/lib/menu-page-context.ts";
import * as orbitTurn from "../src/lib/orbit-turn.js";
import { LATEST_PUBLISHED_EPISODE } from "../src/lib/episode-route-meta.ts";
import { watchSideMenuEdgeSwipe } from "../src/lib/side-menu-edge-swipe.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

const compiled = ts.transpileModule(
  readFileSync(new URL("../src/components/world/world-chrome.tsx", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } },
).outputText;

function mount({ open = true, announcementOpen = false } = {}) {
  const effects = [],
    subscribers = new Set(),
    changes = [],
    stateChanges = [];
  let stateIndex = 0;
  const win = new EventTarget();
  win.navigator = { userAgent: "Desktop" };
  win.sessionStorage = { getItem: () => null };
  win.requestAnimationFrame = () => 1;
  win.cancelAnimationFrame = () => {};
  const router = {
    history: {
      subscribe(callback) {
        subscribers.add(callback);
        return () => subscribers.delete(callback);
      },
    },
  };
  const exports = {};
  runInNewContext(compiled, {
    exports,
    window: win,
    require(name) {
      if (name === "react")
        return {
          useRef: (current) => ({ current }),
          useEffect: (callback) => effects.push(callback),
          useLayoutEffect: (callback) => effects.push(callback),
          useState: (initial) => {
            const index = stateIndex++;
            return [
              index === 0 ? announcementOpen : initial,
              (value) => stateChanges.push({ index, value }),
            ];
          },
        };
      if (name === "react-dom") return { flushSync: (update) => update() };
      if (name === "react/jsx-runtime")
        return {
          jsx: (type, props) => ({ type, props }),
          jsxs: (type, props) => ({ type, props }),
        };
      if (name === "@tanstack/react-router")
        return {
          useRouter: () => router,
          useRouterState: () => "/world",
        };
      if (name === "./dossier-nav")
        return { RIDER_NAV: [], RIKUEI_NAV: [], RELATED_NAV: [] };
      // Owner (2026-10-27): exercise the real extracted menu helper in this fixture.
      if (name === "@/lib/menu-page-context") return menuPageContext;
      if (name === "@/lib/orbit-turn.js") return orbitTurn;
      if (name === "@/lib/episode-route-meta") return { LATEST_PUBLISHED_EPISODE };
      if (name === "@/lib/side-menu-edge-swipe")
        return { watchSideMenuEdgeSwipe: (open) => watchSideMenuEdgeSwipe(open, win, {}) };
      if (name === "@/lib/thumbnail-images") return { launcherTile: () => ({}) };
      return {};
    },
  });
  const layer = exports.SideMenuLayer({ open, onOpenChange: (value) => changes.push(value) });
  const cleanups = effects.map((callback) => callback()).filter(Boolean);
  return {
    layer,
    history: (type) => subscribers.forEach((callback) => callback({ action: { type } })),
    changes,
    stateChanges,
    subscribers,
    unmount: () => cleanups.forEach((callback) => callback()),
  };
}

for (const action of ["BACK", "FORWARD", "GO"]) {
  test(`${action} closes an open menu even when hash history keeps the page mounted`, () => {
    const ui = mount();
    ui.history(action);
    assert.deepEqual(ui.changes, [false]);
    assert.ok(ui.stateChanges.some(({ index, value }) => index === 0 && value === false));
    assert.ok(ui.stateChanges.some(({ index, value }) => index === 1 && value === null));
    ui.unmount();
    assert.equal(ui.subscribers.size, 0);
  });
}

test("history also dismisses a nested announcement instead of retaining a modal on the restored page", () => {
  const ui = mount({ open: false, announcementOpen: true });
  ui.history("BACK");
  assert.ok(ui.stateChanges.some(({ index, value }) => index === 0 && value === false));
  ui.unmount();
});

test("holding Escape after dismissing an announcement leaves the menu open until a fresh press", () => {
  const ui = mount({ announcementOpen: true });
  const panel = ui.layer.props.children.find((child) => child.type === "aside");
  const dialog = ui.layer.props.children.find((child) => child.type === "dialog");
  const cancel = new Event("cancel", { cancelable: true });
  dialog.props.onCancel(cancel);
  assert.equal(cancel.defaultPrevented, true);
  assert.ok(ui.stateChanges.some(({ index, value }) => index === 0 && value === false));
  assert.deepEqual(ui.changes, []);

  // Focus returns to the announcement trigger, so the next keydown reaches the panel.
  const escape = (repeat) => {
    const key = new Event("keydown", { bubbles: true, cancelable: true });
    panel.props.onKeyDown(Object.assign(key, { key: "Escape", repeat }));
    assert.equal(key.defaultPrevented, true);
    assert.equal(key.cancelBubble, true);
  };
  escape(true);
  assert.deepEqual(ui.changes, [], "a repeat must not dismiss the parent");
  escape(false);
  assert.deepEqual(ui.changes, [false]);
  ui.unmount();
});

test("ordinary pushed/replaced entries do not close the menu before its own link handler", () => {
  const ui = mount();
  ui.history("PUSH");
  ui.history("REPLACE");
  assert.deepEqual(ui.changes, []);
  ui.unmount();
});

test("closed transient UI leaves no history subscriber behind", () => {
  const ui = mount({ open: false });
  assert.equal(ui.subscribers.size, 0);
  ui.unmount();
});

for (const end of ["pointerup", "pointercancel", "click"]) {
  test(`a held dial press cannot undo a keyboard turn on ${end}`, () => {
    const ui = mount();
    const panel = ui.layer.props.children.find((child) => child.type === "aside");
    const head = panel.props.children.find((child) => child.props.className === "side-panel-head");
    const dial = head.props.children.find((child) => child.props.role === "tablist").props;
    const start = dial.style["--orbit-turn"];
    let focused;
    let captured = false;
    panel.props.ref.current = { dataset: { open: "true" }, setAttribute() {}, removeAttribute() {} };
    const target = (dial.ref.current = {
      getBoundingClientRect: () => ({ top: 0, left: 0, width: 200, height: 200 }),
      setPointerCapture: () => (captured = true),
      hasPointerCapture: () => captured,
      releasePointerCapture: () => (captured = false),
      ownerDocument: {},
      contains: () => false,
      querySelector: (selector) => ({ focus: () => (focused = selector) }),
      style: { setProperty() {}, getPropertyValue: () => String(start) },
    });
    const pointer = {
      isPrimary: true, button: 0, pointerId: 1, currentTarget: target, stopPropagation() {},
    };
    dial.onPointerDown({ ...pointer, clientX: 200, clientY: 100 });
    if (end !== "click") {
      dial.onPointerMove({ ...pointer, clientX: 100, clientY: 200 });
      assert.equal(captured, true);
    }
    ui.stateChanges.length = 0;
    dial.onKeyDown({ key: "ArrowRight", nativeEvent: {}, preventDefault() {} });
    assert.equal(focused, `#${dial.children[start + 1].props.id}`);
    if (end === "pointercancel") dial.onPointerCancel({ ...pointer, type: end });
    else dial.onPointerUp({ ...pointer, type: "pointerup" });
    if (end === "click") {
      const click = () => {
        const event = new Event("click", { cancelable: true });
        dial.onClickCapture(Object.assign(event, { detail: 1 }));
        return event.defaultPrevented;
      };
      assert.equal(click(), true, "the original press still produces a pointer click");
      dial.onPointerDown({ ...pointer, clientX: 200, clientY: 100 });
      dial.onPointerUp({ ...pointer, type: "pointerup" });
      assert.equal(click(), false, "a new click is unaffected");
    }
    assert.equal(captured, false);
    const selection = ui.stateChanges.reduce(
      (value, update) => typeof update.value === "function" ? update.value(value) : update.value,
      { turn: start },
    );
    assert.equal(selection.turn, start + 1);
    assert.equal(selection.travel, 1);
    ui.unmount();
  });
}
