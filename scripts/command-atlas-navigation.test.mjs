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
let jump;
// 2026-12-17 (B1): the jump measures from the header band (menuKickerLine),
// so the real helpers and their constants run here too.
const helpers = new Map();
const HELPERS = [
  "ORBIT_SIDE_LAYOUT",
  "orbitMedia",
  "SIDE_MENU_GROUP_CLEARANCE_PX",
  "SIDE_MENU_BAND_CLEARANCE_PX",
  "menuHeadEdge",
  "menuKickerLine",
  "restingBox",
  "revealMenuBox",
];
function visit(node) {
  if (ts.isVariableDeclaration(node) && node.name.getText(tree) === "jumpAtlasGroup")
    jump = node.initializer;
  if (
    (ts.isVariableStatement(node) &&
      HELPERS.includes(node.declarationList.declarations[0]?.name.getText(tree))) ||
    (ts.isFunctionDeclaration(node) && HELPERS.includes(node.name?.getText(tree)))
  ) {
    const name = ts.isFunctionDeclaration(node)
      ? node.name.getText(tree)
      : node.declarationList.declarations[0].name.getText(tree);
    helpers.set(name, node.getText(tree).replace(/^const /, "var "));
  }
  ts.forEachChild(node, visit);
}
visit(tree);
assert.ok(jump, "the atlas jump is present");
assert.deepEqual([...helpers.keys()].sort(), [...HELPERS].sort(), "the band helpers are present");
const compiled = ts.transpileModule(
  `${HELPERS.map((name) => helpers.get(name)).join("\n")}\nglobalThis.jumpAtlasGroup = ${jump.getText(tree)};`,
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } },
).outputText;

// A phone's bottom layout: the header band (the panel's scroll padding)
// ends at 168, and a group rests one row gap below it, at 176. The side
// layout has no band: a group rests 36px under the panel's top (140).
function fixture({
  missing = false,
  empty = false,
  height = 740,
  controlOffset = 70,
  hiddenFirst = false,
  side = false,
  band = 168,
  dial = 0,
  currentOffset = null,
} = {}) {
  const focusCalls = [];
  const panel = {
    scrollTop: 100,
    getBoundingClientRect: () => ({ top: side ? 140 : 0, bottom: height }),
    querySelector(selector) {
      // The orbit's head is a 0px anchor at the panel's top.
      if (selector === ".side-panel-head")
        return { getBoundingClientRect: () => ({ bottom: side ? 140 : 0 }) };
      return missing ? null : target;
    },
  };
  const control = {
    getBoundingClientRect: () => ({
      top: 456 + controlOffset - panel.scrollTop,
      bottom: 500 + controlOffset - panel.scrollTop,
    }),
    getClientRects: () => [{}],
    focus: (options) => focusCalls.push(options),
  };
  const current = currentOffset === null ? null : {
    getBoundingClientRect: () => ({
      top: 456 + currentOffset - panel.scrollTop,
      bottom: 500 + currentOffset - panel.scrollTop,
    }),
    getClientRects: () => [{}],
    focus: (options) => focusCalls.push({ ...options, current: true }),
  };
  const target = {
    getBoundingClientRect: () => ({ top: 500 - panel.scrollTop }),
    querySelector: (selector) => selector.includes('aria-current="location"') ? current : null,
    querySelectorAll: () => {
      if (empty) return [];
      if (hiddenFirst) return [{ getClientRects: () => [] }, control];
      return [control];
    },
  };
  const context = {
    panelRef: { current: panel },
    window: {
      matchMedia: () => ({ matches: side }),
      getComputedStyle: () => ({
        scrollPaddingTop: side ? "88px" : band + "px", scrollPaddingBottom: dial + "px",
      }),
    },
  };
  vm.runInNewContext(compiled, context);
  return {
    panel,
    control,
    target,
    focusCalls,
    current,
    jump: (keyboard, reenter = false) => context.jumpAtlasGroup("sections", keyboard, reenter),
  };
}

test("pointer atlas jump scrolls only its dialog and keeps focus untouched", () => {
  const state = fixture();
  state.jump(false);
  assert.equal(state.target.getBoundingClientRect().top, 176);
  assert.equal(state.focusCalls.length, 0);
});

test("a jump in the side layout rests under the panel's top, not its scroll padding", () => {
  const state = fixture({ side: true });
  state.jump(false);
  assert.equal(state.target.getBoundingClientRect().top, 176);
  assert.equal(state.focusCalls.length, 0);
});

test("keyboard atlas jump focuses the destination without scrolling its document", () => {
  const state = fixture();
  state.jump(true);
  assert.equal(state.focusCalls.length, 1);
  assert.equal(state.focusCalls[0].preventScroll, true);
  assert.ok(state.control.getBoundingClientRect().bottom < 740);
});

test("a short landscape viewport reveals the link below the scene before moving focus", () => {
  const state = fixture({ height: 300, controlOffset: 276 });
  state.jump(true);
  assert.equal(state.control.getBoundingClientRect().bottom, 284);
  assert.equal(state.focusCalls.length, 1);
});

test("keyboard focus uses the row's settled position during its entrance", () => {
  const declarations = new Map();
  function find(node) {
    if (ts.isFunctionDeclaration(node) && ["restingBox", "revealMenuBox", "revealFocusedMenuRow"].includes(node.name?.text))
      declarations.set(node.name.text, node.getText(tree));
    ts.forEachChild(node, find);
  }
  find(tree);
  assert.equal(declarations.size, 3);
  const compiledReveal = ts.transpileModule(
    `${helpers.get("SIDE_MENU_BAND_CLEARANCE_PX")}\n${declarations.get("restingBox")}\n${declarations.get("revealMenuBox")}\n${declarations.get("revealFocusedMenuRow")}\nglobalThis.reveal = revealFocusedMenuRow;`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } },
  ).outputText;
  class Row {
    offsetTop = 177;
    offsetHeight = 46;
    matches() { return true; }
    closest() { return {}; }
    getClientRects() { return [{}]; }
    getBoundingClientRect() { return { top: 211, bottom: 257 }; }
  }
  const row = new Row();
  let viewportHeight = 320;
  const panel = {
    scrollTop: 0,
    clientTop: 0,
    ownerDocument: { activeElement: row },
    contains: (item) => item === row,
    getBoundingClientRect: () => ({ top: 0, bottom: viewportHeight }),
  };
  row.offsetParent = panel;
  const context = {
    HTMLElement: Row,
    window: { getComputedStyle: () => ({ scrollPaddingTop: "58px", scrollPaddingBottom: "199px" }) },
  };
  vm.runInNewContext(compiledReveal, context);
  context.reveal(panel);
  assert.equal(panel.scrollTop, 102, "the 34px entrance translation must not be added to the scroll");
  // A programmatically wrapped Shift+Tab remains keyboard navigation in WebKit.
  panel.scrollTop = 0;
  row.matches = () => false;
  context.reveal(panel);
  assert.equal(panel.scrollTop, 0, "pointer focus alone must not pull the list back");
  panel.dataset = { tabNavigation: "true" };
  context.reveal(panel);
  assert.equal(panel.scrollTop, 102, "rotation keeps the keyboard-selected row above the dial");
  row.matches = () => true;
  delete panel.dataset.tabNavigation;

  // A WebKit re-open left the first row under the 58px header after focusin.
  panel.scrollTop = 132;
  context.reveal(panel, true);
  assert.equal(panel.scrollTop, 111, "the late correction leaves at least 8px on both edges");

  viewportHeight = 500;
  panel.scrollTop = 120;
  context.reveal(panel, true);
  assert.equal(panel.scrollTop, 111, "a 1px overlap uses only the 8px header clearance");

  viewportHeight = 320;
  panel.scrollTop = 0;
  context.reveal(panel, true);
  assert.equal(panel.scrollTop, 0, "the header recheck never pulls a lower row back into view");
});

test("a missing context group does not scroll or move focus", () => {
  const state = fixture({ missing: true });
  state.jump(true);
  assert.equal(state.panel.scrollTop, 100);
  assert.equal(state.focusCalls.length, 0);
});

test("a temporarily empty group can be reached without inventing a focus target", () => {
  const state = fixture({ empty: true });
  state.jump(true);
  assert.equal(state.target.getBoundingClientRect().top, 176);
  assert.equal(state.focusCalls.length, 0);
});

test("every atlas layout reserves named areas for the common groups on every page", () => {
  const css = readFileSync(new URL("../src/styles-command-chrome.css", import.meta.url), "utf8");
  const commonAreas = ["find", "sec", "spe", "sto", "rid", "rik", "rel", "unm", "inf", "sys"];
  const layouts = [...css.matchAll(/grid-template-areas:\s*([^;]+);/g)];
  assert.ok(layouts.length >= 3, "phone, tablet and desktop layouts are covered");
  for (const [, layout] of layouts) {
    const areas = new Set(layout.replaceAll('"', "").split(/\s+/));
    for (const area of commonAreas) {
      assert.ok(
        areas.has(area),
        `${area} needs an explicit track in ${layout}; otherwise CSS Grid creates implicit tracks`,
      );
    }
  }
  assert.doesNotMatch(css, /:not\(\[data-file-menu="true"\]\)[^{]*\{[^}]*grid-template-areas:/);
});

test("the atlas keeps its full-width shell without enabling a panel-wide pointer effect", () => {
  const shell = readFileSync(new URL("../src/styles-stage-shell.css", import.meta.url), "utf8");
  const layout = shell.match(
    /#site-side-panel\.side-panel\[data-command-atlas\]\s*\{([^}]+)\}/,
  )?.[1];
  assert.ok(layout, "geometry must be attached to the menu marker, not an optional effect");
  for (const declaration of [
    /left: 0;/,
    /right: 0;/,
    /width: auto;/,
    /max-width: none;/,
    /display: grid;/,
  ]) {
    assert.match(layout, declaration);
  }
  let panel;
  function findPanel(node) {
    if (
      ts.isJsxOpeningElement(node) &&
      node.tagName.getText(tree) === "aside" &&
      node.attributes.properties.some(
        (attribute) =>
          attribute.name?.getText(tree) === "id" &&
          attribute.initializer?.getText(tree) === '"site-side-panel"',
      )
    )
      panel = node;
    ts.forEachChild(node, findPanel);
  }
  findPanel(tree);
  assert.ok(panel);
  const attributes = panel.attributes.properties.map((attribute) => attribute.name?.getText(tree));
  assert.ok(attributes.includes("data-command-atlas"));
  assert.ok(
    !attributes.includes("data-liquid-pointer"),
    "the full panel does not own a pointer effect",
  );
});

test("compact atlas jumps skip the hidden desktop search control", () => {
  const state = fixture({ hiddenFirst: true });
  state.jump(true);
  assert.equal(state.focusCalls.length, 1);
});

test("a keyboard return to the current chapter preserves its settled position above the dial", () => {
  const options = { height: 320, band: 58, dial: 199, currentOffset: 226 };
  const state = fixture(options);
  state.panel.scrollTop = 606;
  const before = state.current.getBoundingClientRect();
  state.jump(true, true);
  assert.deepEqual(state.focusCalls, [{ current: true, preventScroll: true }]);
  assert.deepEqual(state.current.getBoundingClientRect(), before);
  assert.ok(before.top >= 58 && before.bottom <= 121);
});

test("a newly chosen group still starts at the first link, clear of the lower dial", () => {
  const state = fixture({ height: 320, band: 58, dial: 199, controlOffset: 156, currentOffset: 256 });
  state.jump(true);
  assert.equal(state.focusCalls.length, 1);
  assert.equal(state.focusCalls[0].current, undefined);
  assert.equal(state.focusCalls[0].preventScroll, true);
  const row = state.control.getBoundingClientRect();
  assert.ok(row.top >= 58 && row.bottom <= 121);
  state.jump(true, true);
  assert.equal(state.focusCalls[1].current, true);
  const active = state.current.getBoundingClientRect();
  assert.ok(active.top >= 58 && active.bottom <= 121);
});
