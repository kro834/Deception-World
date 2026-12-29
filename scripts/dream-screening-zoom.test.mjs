import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { createScreeningSelection } from "../src/components/dream-chapter/dream-screening-selection.js";

const code = ts.transpileModule(
  readFileSync(
    new URL("../src/components/dream-chapter/dream-screening-room.tsx", import.meta.url),
    "utf8",
  ),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  },
).outputText;

// Run the room's actual controls and selection logic with a held image decode.
// Layout, history and viewport effects are covered in the browser checks.
function mountRoom() {
  const slots = [];
  let cursor;
  let finish;
  let disposals = 0;
  const controls = new Map();
  const jsx = (type, props) => {
    controls.set(props["data-poster-index"] ?? props.className ?? type, props);
    return props;
  };
  const modules = {
    react: {
      useCallback: (fn) => fn,
      useEffect() {},
      useLayoutEffect() {},
      useRef: (current) => (slots[cursor++] ??= { current }),
      useState(initial) {
        const slot = (slots[cursor++] ??= { value: initial });
        return [
          slot.value,
          (next) => {
            slot.value = typeof next === "function" ? next(slot.value) : next;
          },
        ];
      },
    },
    "react/jsx-runtime": { jsx, jsxs: jsx },
    "@tanstack/react-router": { useRouter: () => ({}) },
    "./dream-chapter-data": { DREAM_POSTERS: ["01", "02", "03"].map((src) => ({ src })) },
    "./dream-screening-selection.js": { createScreeningSelection },
    "@/lib/ready-poster-loader": {
      createReadyPosterLoader: () => ({
        load: () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
        dispose: () => {
          disposals += 1;
        },
      }),
    },
    "@/lib/image-recovery": { useImageRecovery() {} },
    "@/lib/thumbnail-images": { dreamScreeningTab() {}, posterImage() {} },
  };
  const context = {
    exports: {},
    require: (id) => modules[id],
    document: {},
    HTMLElement: class {},
    HTMLButtonElement: class {},
  };
  runInNewContext(code, context);
  const render = () => {
    cursor = 0;
    controls.clear();
    context.exports.DreamScreeningRoom({ initialIndex: 0 });
  };
  render();
  return {
    click(key) {
      controls.get(key).onClick();
      render();
    },
    key(key) {
      controls.get("dream-screening-dialog").onKeyDown({ key, preventDefault() {} });
      render();
    },
    async settle(ready) {
      finish(ready);
      await new Promise((resolve) => setImmediate(resolve));
      render();
    },
    zoomed: () => controls.get("dream-screening-zoom")["aria-pressed"],
    status: () => controls.get("dream-screening-status").children,
    current: () => [0, 1, 2].find((i) => controls.get(i)["aria-current"] === "true"),
    disposals: () => disposals,
  };
}

for (const ready of [true, false]) {
  test(`zooming the displayed poster supersedes a late ${ready ? "decode" : "error"}`, async () => {
    const room = mountRoom();
    room.click(0);
    await room.settle(true);
    room.click(2);
    assert.match(room.status(), /其ノ3を読み込み中/);
    if (ready) room.key("z");
    else room.click("dream-screening-zoom");
    assert.equal(room.zoomed(), true);
    assert.equal(room.status(), "", "zoom immediately dismisses the pending selection");
    assert.equal(room.disposals(), 1, "zoom releases the pending image loader");
    await room.settle(ready);
    assert.equal(room.zoomed(), true);
    assert.equal(room.current(), 0);
    assert.equal(room.status(), "");
    room.key("z");
    room.key("ArrowRight");
    await room.settle(true);
    assert.equal(room.current(), 1, "stepping resumes from the inspected poster");
  });
}

test("selecting a new poster after zoom still returns to full view", async () => {
  const room = mountRoom();
  room.click(0);
  await room.settle(true);
  room.key("z");
  room.click(2);
  await room.settle(true);
  assert.equal(room.zoomed(), false);
  assert.equal(room.current(), 2);
  assert.equal(room.status(), "");
});
