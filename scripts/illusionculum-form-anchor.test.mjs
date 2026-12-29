import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const page = readFileSync(
  new URL("../src/components/illusionculum-saga/illusionculum-saga.tsx", import.meta.url),
  "utf8",
);
const handlers = ts.transpileModule(
  page.slice(page.indexOf("const selectForm ="), page.indexOf("useSceneLeft(pageRef)")),
  { compilerOptions: { target: ts.ScriptTarget.ES2022 } },
).outputText;

// A tap can dispatch railselect and React's click before the next layout.
// The expanded Ultra description then disappears, shortening the panel.
function openForms() {
  let layout;
  let top = 420;
  const updates = [];
  const form = "ultra";
  const controls = runInNewContext(`${handlers}\n({ chooseHere, selectForm })`, {
    form,
    latestForm: { current: form },
    tabsAnchor: { current: null },
    panelAnchor: { current: null },
    formPanelRef: { current: { getBoundingClientRect: () => ({ top: -660, bottom: top - 28 }) } },
    formTabsRef: { current: { getBoundingClientRect: () => ({ top }) } },
    useCallback: (callback) => callback,
    useLayoutEffect: (callback) => (layout = callback),
    motionAllowed: () => false,
    setIllusionculumForm() {},
    setIgnition() {},
    setFormState: (value) => updates.push(value),
    window: { innerHeight: 844, scrollBy: (delta) => (top -= delta.top) },
  });
  return {
    ...controls,
    updates,
    commit() {
      top -= 226;
      layout();
      return top;
    },
  };
}

test("a click following railselect keeps the Illusionculum form selector under the finger", () => {
  for (const count of [1, 2]) {
    const panel = openForms();
    for (let i = 0; i < count; i++) panel.chooseHere("standard");
    assert.deepEqual(panel.updates, ["standard"]);
    assert.equal(panel.commit(), 420);
  }
});

test("a later choice from the comparison keeps the panel in place instead", () => {
  const panel = openForms();
  panel.chooseHere("standard");
  panel.selectForm("more");
  assert.deepEqual(panel.updates, ["standard", "more"]);
  assert.equal(panel.commit(), 194);
});
