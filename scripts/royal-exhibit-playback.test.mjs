import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import * as data from "../src/components/final-stage/final-stage-data.ts";
import * as geometry from "../src/components/final-stage/royal-exhibit-data.ts";

const directory = "../src/components/final-stage/";
const sources = Object.fromEntries(["royal-exhibit", "royal-exhibit-effects"].map((name) => [
  name, readFileSync(new URL(`${directory}${name}.tsx`, import.meta.url), "utf8"),
]));
const jsx = (type, props, key) => ({ type, props, key });
const descendants = (value) =>
  Array.isArray(value) ? value.flatMap(descendants) : value?.props ?
    [value, ...descendants(value.props.children)] : [];
const find = (root, selector) => descendants(root).find(selector);
const byClass = (className) => ({ props }) => props.className?.split(" ").includes(className);

function exhibitFixture() {
  const slots = [];
  let cursor = 0;
  let form = "royal";
  const modules = {
    react: {
      useState(initial) {
        const slot = cursor++;
        if (!(slot in slots)) slots[slot] = initial;
        return [slots[slot], (next) => {
          slots[slot] = typeof next === "function" ? next(slots[slot]) : next;
        }];
      },
      useRef: (initial) => ({ current: initial }),
      useLayoutEffect() {},
    },
    "react/jsx-runtime": { jsx, jsxs: jsx },
    "./royal-exhibit.css?url": "/fixture.css",
    "./final-stage-data": data,
    "./royal-exhibit-data": geometry,
    // The lens image recovery is an effect, like useLayoutEffect above.
    "@/lib/image-recovery": { useImageRecovery() {} },
  };
  const load = (name) => {
    const output = ts.transpileModule(sources[name], {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText;
    const exports = {};
    vm.runInNewContext(output, { exports, require: (module) => modules[module] });
    return exports;
  };
  const effects = load("royal-exhibit-effects");
  modules["./royal-exhibit-effects"] = effects;
  const Exhibit = load("royal-exhibit").default;
  const render = () => {
    cursor = 0;
    return Exhibit({ form, onFormChange: (next) => { form = next; }, imageSet: () => ({}) });
  };
  const play = (root) => find(root, byClass("rr-exhibit-coronate-trigger"));
  const select = (label, value) => find(render(), ({ props }) => props.label === label).props.onChange(value);
  return {
    play: () => play(render()).props.onClick(),
    compare: () => find(render(), ({ props }) => props["aria-controls"] === "rr-exhibit-reference").props.onClick(),
    choosePart: (label) => find(render(), ({ props }) => props.children === label &&
      Object.hasOwn(props, "aria-pressed")).props.onClick(),
    chooseExhibitForm: (next) => select("展示フォーム", next),
    chooseReferenceForm: (next) => select("比較フォーム", next),
    chooseOuterForm(next) { form = next; render(); },
    state() {
      const root = render();
      const burst = find(root, ({ type }) => type === effects.RoyalExhibitEffects);
      const halo = find(root, ({ type }) => typeof type === "function" && type.name === "CoronationHalo");
      const notes = find(root, byClass("rr-exhibit-notes"));
      return {
        pressed: play(root).props["aria-pressed"],
        form: root.props["data-form"],
        part: root.props["data-selected-part"],
        note: find(notes, ({ type }) => type === "h4").props.children,
        reference: find(root, ({ props }) => props.label === "比較フォーム")?.props.value,
        halo: halo?.key,
        demonstration: Boolean(burst.props.reactor),
      };
    },
  };
}

test("the playback button replays its own form and does not advertise a toggle", () => {
  const exhibit = exhibitFixture();
  assert.equal(exhibit.state().halo, undefined);
  exhibit.play();
  assert.equal(exhibit.state().halo, "coronation-royal-1");
  assert.equal(exhibit.state().note, "ROULETTE → ROYALLL");
  exhibit.play();
  assert.equal(exhibit.state().halo, "coronation-royal-2");
  assert.equal(exhibit.state().pressed, undefined);
});

test("changing the exhibited form ends playback but retains the selected armor part and comparison", () => {
  const exhibit = exhibitFixture();
  exhibit.choosePart("肩部");
  exhibit.compare();
  exhibit.play();
  exhibit.chooseReferenceForm("abyss");
  assert.equal(exhibit.state().demonstration, true, "reference-only change leaves the current form alone");
  exhibit.chooseExhibitForm("wrath");
  assert.deepEqual(exhibit.state(), {
    pressed: undefined, form: "wrath", part: "star", note: "レガリアスター", reference: "abyss",
    halo: undefined, demonstration: false,
  });
});

test("switching away and back from outside the exhibit never resurrects the old playback", () => {
  const exhibit = exhibitFixture();
  exhibit.play();
  exhibit.chooseOuterForm("wrath");
  assert.equal(exhibit.state().halo, undefined);
  exhibit.chooseOuterForm("royal");
  assert.equal(exhibit.state().halo, undefined);
  assert.equal(exhibit.state().note, "コロネーションリアクター");
  exhibit.play();
  assert.equal(exhibit.state().halo, "coronation-royal-2");
});
