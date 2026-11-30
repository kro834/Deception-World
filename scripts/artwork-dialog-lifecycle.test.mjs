import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

const compiled = ts.transpileModule(
  readFileSync(new URL("../src/components/world/other-artwork-card.tsx", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } },
).outputText;

function mountDialog(pick = (loaded) => loaded.OTHER_ARTWORK[0]) {
  const module = {};
  runInNewContext(compiled, {
    exports: module,
    document: { body: {} },
    require: (name) => {
      if (name === "react") {
        return {
          useRef: (current) => ({ current }),
          useState: () => [true, () => {}],
          useEffect() {},
        };
      }
      if (name === "react-dom") return { createPortal: (element) => element };
      if (name === "@tanstack/react-router") {
        return { useRouter: () => ({ history: { subscribe: () => () => {} } }) };
      }
      if (name === "react/jsx-runtime") {
        return {
          jsx: (type, props) => ({ type, props }),
          jsxs: (type, props) => ({ type, props }),
        };
      }
      if (name === "./ui-vector-icon") return { UiVectorIcon: () => null };
      throw new Error(`Unexpected dependency ${name}`);
    },
  });
  const element = module.OtherArtworkCard({ artwork: pick(module) });
  const dialog = element.props.children[1];
  let closed = 0;
  const node = { close: () => closed++ };
  dialog.props.ref.current = node;
  const event = (x, y, target = node, extra = {}) => ({
    target,
    currentTarget: node,
    isPrimary: true,
    button: 0,
    pointerId: 7,
    clientX: x,
    clientY: y,
    ...extra,
  });
  return {
    dialog,
    press: (x, y, target, extra) => dialog.props.onPointerDownCapture(event(x, y, target, extra)),
    move: (x, y) => dialog.props.onPointerMoveCapture(event(x, y)),
    click: (x, y, target) => dialog.props.onClick(event(x, y, target)),
    cancel: () => dialog.props.onPointerCancelCapture(),
    closed: () => closed,
  };
}

test("a deliberate backdrop tap closes once and consumes its press", () => {
  const ui = mountDialog();
  ui.press(4, 100);
  ui.click(5, 101);
  ui.click(5, 101);
  assert.equal(ui.closed(), 1);
});

test("dragging from artwork into the gutter cannot close the viewer", () => {
  const ui = mountDialog();
  ui.press(640, 250, {});
  ui.move(4, 250);
  ui.click(4, 250);
  assert.equal(ui.closed(), 0);
});

test("a backdrop drag remains a drag even when released at its starting point", () => {
  const ui = mountDialog();
  ui.press(4, 100);
  ui.move(4, 200);
  ui.move(4, 100);
  ui.click(4, 100);
  assert.equal(ui.closed(), 0);
});

test("a cancelled or non-primary press never dismisses the dialog", () => {
  const ui = mountDialog();
  ui.press(4, 100);
  ui.cancel();
  ui.click(4, 100);
  ui.press(4, 100, undefined, { isPrimary: false });
  ui.click(4, 100);
  assert.equal(ui.closed(), 0);
  ui.press(4, 100);
  ui.click(4, 100);
  assert.equal(ui.closed(), 1, "a later deliberate tap still closes");
});

test("the fifth Dog's card opens his original form and closes like the others", () => {
  // Owner (2026-11-30): his page was removed; the Dogs tab's FIFTH DOG / 05 card is DOG_ARTWORK.
  const ui = mountDialog((loaded) => loaded.DOG_ARTWORK);
  const viewer = ui.dialog.props.children;
  const [header, image] = viewer.props.children;
  assert.equal(header.props.children[0].props.children, "第五の犬・シエル ／ 本来形態");
  assert.equal(image.props.src, "/character-ciel-dog-20261130.webp");
  assert.match(image.props.srcSet, /\/character-ciel-dog-20261130-original\.webp 2048w$/);
  assert.equal(image.props.alt, "第五の犬・シエルの本来形態");
  ui.press(4, 100);
  ui.click(5, 101);
  assert.equal(ui.closed(), 1);
});
