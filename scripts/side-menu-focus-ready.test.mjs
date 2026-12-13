import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const source = readFileSync(
  new URL("../src/components/world/world-chrome.tsx", import.meta.url),
  "utf8",
);
const tree = ts.createSourceFile(
  "world-chrome.tsx",
  source,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);

let focusPanelInitializer;
let announcementLayout;
function findFocusEffects(node) {
  if (
    ts.isVariableDeclaration(node) &&
    ts.isIdentifier(node.name) &&
    node.name.text === "focusPanel" &&
    node.initializer &&
    ts.isArrowFunction(node.initializer)
  ) {
    focusPanelInitializer = node.initializer;
  }
  if (
    ts.isCallExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === "useLayoutEffect" &&
    node.arguments[0]?.getText(tree).includes("announcementTransitionFrameRef")
  ) {
    announcementLayout = node.arguments[0];
  }
  ts.forEachChild(node, findFocusEffects);
}
findFocusEffects(tree);
assert.ok(focusPanelInitializer, "focusPanel arrow initializer is present");
assert.ok(announcementLayout, "the announcement focus effect is present");

const compiledFocusPanel = ts.transpileModule(
  `globalThis.focusPanel = ${focusPanelInitializer.getText(tree)};`,
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } },
).outputText;

function fixture({
  panelVisibility = "visible",
  closeVisibility = "visible",
  restoreFocus = true,
} = {}) {
  const frames = new Map();
  const focusCalls = [];
  const queriedSelectors = [];
  const styleReads = [];
  let nextFrameId = 1;
  const closeButton = {
    visibility: closeVisibility,
    focus: (options) => focusCalls.push({ target: "close", options }),
  };
  const row = {};
  const panel = {
    visibility: panelVisibility,
    contains: (node) => node === panel || node === closeButton || node === row,
    focus: (options) => focusCalls.push({ target: "panel", options }),
    querySelector: (selector) => {
      queriedSelectors.push(selector);
      return selector === ".side-panel-close" ? closeButton : null;
    },
  };
  const context = {
    document: { activeElement: null },
    announcementRef: { current: { open: false } },
    window: {
      getComputedStyle: (element) => {
        styleReads.push(element);
        return { visibility: element.visibility };
      },
      requestAnimationFrame: (callback) => {
        const id = nextFrameId++;
        frames.set(id, callback);
        return id;
      },
      cancelAnimationFrame: (id) => frames.delete(id),
    },
    panel,
    sideMenuRestoreFocusRef: { current: restoreFocus },
    focusFrame: 0,
  };
  vm.runInNewContext(compiledFocusPanel, context);
  return {
    ...context,
    row,
    closeButton,
    frames,
    focusCalls,
    queriedSelectors,
    styleReads,
    runNextFrame() {
      const entry = frames.entries().next().value;
      if (!entry) return false;
      const [id, callback] = entry;
      frames.delete(id);
      callback(16);
      return true;
    },
    invoke: () => vm.runInNewContext("focusPanel()", context),
  };
}

test("visible panel waits a frame while its close control is hidden", () => {
  const state = fixture({ panelVisibility: "visible", closeVisibility: "hidden" });
  state.invoke();
  assert.equal(state.focusCalls.length, 0);
  assert.equal(state.frames.size, 1);
  assert.deepEqual(state.queriedSelectors, [".side-panel-close"]);
});

test("the next frame focuses the revealed close control with preventScroll", () => {
  const state = fixture({ panelVisibility: "visible", closeVisibility: "hidden" });
  state.invoke();
  state.closeButton.visibility = "visible";
  assert.equal(state.runNextFrame(), true);
  assert.equal(state.focusCalls.length, 1);
  assert.equal(state.focusCalls[0].target, "close");
  assert.equal(state.focusCalls[0].options.preventScroll, true);
  assert.equal(state.frames.size, 0);
});

test("a hidden panel continues waiting before selecting a focus target", () => {
  const state = fixture({ panelVisibility: "hidden", closeVisibility: "visible" });
  state.invoke();
  assert.equal(state.focusCalls.length, 0);
  assert.equal(state.frames.size, 1);
  assert.deepEqual(state.queriedSelectors, []);
});

test("pointer mode focuses the visible panel itself", () => {
  const state = fixture({
    panelVisibility: "visible",
    closeVisibility: "hidden",
    restoreFocus: false,
  });
  state.invoke();
  assert.equal(state.focusCalls.length, 1);
  assert.equal(state.focusCalls[0].target, "panel");
  assert.equal(state.focusCalls[0].options.preventScroll, true);
  assert.deepEqual(state.queriedSelectors, []);
});

test("the first opening frame respects a row already focused after a pointer open", () => {
  const state = fixture({ restoreFocus: false });
  state.document.activeElement = state.row;
  state.invoke();
  assert.deepEqual(state.focusCalls, []);
  assert.equal(state.frames.size, 0);
});

test("a keyboard user can move to a row while the close button is becoming visible", () => {
  const state = fixture({ closeVisibility: "hidden" });
  state.invoke();
  state.document.activeElement = state.row;
  state.closeButton.visibility = "visible";
  assert.equal(state.runNextFrame(), true);
  assert.deepEqual(state.focusCalls, []);
  assert.equal(state.frames.size, 0);
});

test("an announcement opened during the visibility wait takes priority over menu focus", () => {
  const state = fixture({ panelVisibility: "hidden" });
  state.invoke();
  state.announcementRef.current.open = true;
  state.panel.visibility = "visible";
  assert.equal(state.runNextFrame(), true);
  assert.deepEqual(state.focusCalls, []);
  assert.equal(state.frames.size, 0);
});

test("the menu effect cancels its pending animation frame during cleanup", () => {
  assert.match(source, /window\.cancelAnimationFrame\(focusFrame\);/);
});

const runAnnouncementLayout = ts.transpileModule(`(${announcementLayout.getText(tree)})();`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
}).outputText;

for (const [view, keyboard, expected] of [
  ["index", false, "dialog"],
  ["detail", true, "back"],
  ["return", true, "item"],
  ["detail", false, "dialog"],
  ["return", false, "dialog"],
]) {
  test(`announcement ${view} (${keyboard ? "keyboard" : "pointer"}) respects Tab before paint`, () => {
    for (const tabbed of [false, true]) {
      const state = fixture();
      const control = (name) => ({
        name,
        focus() {
          state.document.activeElement = this;
        },
      });
      const close = control("close");
      const back = control("back");
      const item = control("item");
      item.dataset = { announcementId: "last" };
      item.getBoundingClientRect = () => ({ top: 300, bottom: 360 });
      const stage = { scrollTop: 200, getBoundingClientRect: () => ({ top: 0, bottom: 320 }) };
      const dialog = Object.assign(control("dialog"), {
        open: true,
        contains: (node) => [dialog, close, back, item].includes(node),
        querySelectorAll: () => [item],
      });
      vm.runInNewContext(runAnnouncementLayout, {
        window: state.window,
        document: state.document,
        announcementOpen: true,
        selectedAnnouncement: view === "detail" ? { id: "last" } : null,
        announcementRef: { current: dialog },
        announcementBackRef: { current: back },
        announcementStageRef: { current: stage },
        announcementTransitionFrameRef: { current: 0 },
        announcementTransitionKeyboardRef: { current: keyboard },
        announcementReturnIdRef: { current: view === "index" ? null : "last" },
      });
      if (view === "index") dialog.focus();
      if (tabbed) close.focus();
      assert.equal(state.runNextFrame(), true);
      assert.equal(state.document.activeElement.name, tabbed ? "close" : expected);
      assert.equal(stage.scrollTop, !tabbed && expected === "item" ? 40 : 0);
    }
  });
}
