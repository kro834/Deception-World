import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const page = readFileSync(
  new URL("../src/components/meta-unitas-saga/meta-unitas-saga.tsx", import.meta.url),
  "utf8",
);
const handlers = ts.transpileModule(
  page.slice(page.indexOf("const selectStage ="), page.indexOf("useSceneLeft(pageRef)")),
  { compilerOptions: { target: ts.ScriptTarget.ES2022 } },
).outputText;

test("a Meta Unitas tap can reach both railselect and click before the next layout", () => {
  for (const input of ["tab", "tab and click", "comparison"]) {
    const updates = [];
    let layout;
    let top = 396;
    const { chooseHere, chooseQuietly } = runInNewContext(
      `${handlers}\n({ chooseHere, chooseQuietly })`,
      {
        stage: "ultra",
        latestStageRef: { current: "ultra" },
        tabsAnchor: { current: null },
        panelAnchor: { current: null },
        stagePanelRef: { current: { getBoundingClientRect: () => ({ top: -765, bottom: top - 28 }) } },
        stageTabsRef: { current: { getBoundingClientRect: () => ({ top }) } },
        useCallback: (callback) => callback,
        useLayoutEffect: (callback) => { layout = callback; },
        motionAllowed: () => false,
        setMetaUnitasStage() {},
        setStageState: (value) => updates.push(value),
        setBurning() {},
        setIgnited() {},
        setEntrance() {},
        window: { innerHeight: 844, scrollBy: (delta) => { top -= delta.top; } },
      },
    );
    if (input === "comparison") chooseQuietly("middle");
    else chooseHere("middle");
    if (input === "tab and click") chooseHere("middle");
    top -= 320;
    layout();
    assert.deepEqual(updates, ["middle"]);
    assert.equal(top, input === "comparison" ? 76 : 396, input);
  }
});
