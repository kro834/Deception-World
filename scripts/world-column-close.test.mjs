import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const filename = new URL("../src/components/world/world-home.tsx", import.meta.url);
const source = ts.createSourceFile(
  filename.pathname,
  readFileSync(filename, "utf8"),
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);

function findCloseHandler(node) {
  if (ts.isJsxOpeningElement(node) && node.tagName.getText(source) === "dialog") {
    const attributes = node.attributes.properties.filter(ts.isJsxAttribute);
    const id = attributes.find((attribute) => attribute.name.getText(source) === "id");
    if (id?.initializer?.text === "world-column-pickup") {
      const close = attributes.find((attribute) => attribute.name.getText(source) === "onClose");
      return close?.initializer?.expression;
    }
  }
  return ts.forEachChild(node, findCloseHandler);
}

test("a delayed native close cannot cancel Escape on the reopened World column", () => {
  const handler = findCloseHandler(source);
  assert.ok(handler, "the World column's actual close handler is present");
  const dialog = { open: true, dataset: { closing: "true" } };
  const pickupCloseTimer = { current: 17 };
  const calls = [];
  const onClose = runInNewContext(`(${handler.getText(source)})`, {
    pickupDialogRef: { current: dialog },
    pickupCloseTimer,
    window: { clearTimeout: (timer) => calls.push(["cancel timer", timer]) },
    resetPickupScroll: (target) => calls.push(["reset scroll", target]),
    setPickupOpen: (open) => calls.push(["set expanded", open]),
  });

  onClose(); // The old event arrives while the new dialog is closing.
  assert.equal(dialog.dataset.closing, "true");
  assert.equal(pickupCloseTimer.current, 17);
  assert.deepEqual(calls, []);

  dialog.open = false;
  onClose(); // The new Escape has actually closed the dialog.
  assert.equal(dialog.dataset.closing, undefined);
  assert.equal(pickupCloseTimer.current, null);
  assert.deepEqual(calls, [
    ["cancel timer", 17],
    ["reset scroll", dialog],
    ["set expanded", false],
  ]);
});
