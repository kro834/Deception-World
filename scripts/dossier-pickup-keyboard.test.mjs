import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(
  new URL("../src/components/world/dossier-pickup-keyboard.ts", import.meta.url),
  "utf8",
);
class Element {
  constructor(selector) {
    this.selector = selector;
  }
  closest(selectors) {
    return selectors.split(", ").includes(this.selector) ? this : null;
  }
}
const exports = {};
runInNewContext(
  ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText,
  { exports, Element },
);

function exercise(key, { target = new Element(), currentTop = 180, ...overrides } = {}) {
  const panel = {
    scrollTop: currentTop,
    clientHeight: 700,
    scrollHeight: 2150,
    scrollTo({ top, behavior }) {
      assert.equal(behavior, "instant");
      this.scrollTop = top;
    },
  };
  const event = {
    currentTarget: { querySelector: () => panel, contains: () => true },
    target,
    key,
    defaultPrevented: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
    ...overrides,
  };
  return {
    handled: exports.scrollDossierPickup(event, ".form-pickup-panel"),
    prevented: event.defaultPrevented,
    top: panel.scrollTop,
  };
}

test("arrow, page, space, and jump keys operate the dossier's inner scroller", () => {
  for (const [key, flags, top] of [
    ["ArrowDown", {}, 220],
    ["ArrowUp", {}, 140],
    ["PageDown", {}, 832],
    ["PageUp", { currentTop: 832 }, 180],
    [" ", {}, 832],
    [" ", { shiftKey: true, currentTop: 832 }, 180],
    ["Home", {}, 0],
    ["End", {}, 1450],
  ]) {
    assert.deepEqual(exercise(key, flags), { handled: true, prevented: true, top });
  }
});

test("focus navigation, close activation, typing, and browser shortcuts keep defaults", () => {
  for (const [key, flags] of [
    ["Tab", {}],
    ["Escape", {}],
    ["Enter", {}],
    [" ", { target: new Element("button") }],
    ["ArrowDown", { target: new Element("textarea") }],
    ["Home", { ctrlKey: true }],
  ]) {
    assert.deepEqual(exercise(key, flags), { handled: false, prevented: false, top: 180 });
  }
});
