import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import {
  createZeusButtonSettings,
  ZEUS_BUTTON_ENABLED_KEY,
} from "../src/lib/zeus-button-context.ts";

// A context value that changes above the routes makes React replace every
// Suspense boundary below that is still server HTML, silently. A saved OFF
// shortened /world from 50,432px to 11,316px on load that way (2026-12-17).

function browser(saved, { blocked = false } = {}) {
  const store = new Map(saved === undefined ? [] : [[ZEUS_BUTTON_ENABLED_KEY, saved]]);
  const page = new EventTarget();
  const guard = () => {
    if (blocked) throw new Error("storage is blocked");
  };
  page.localStorage = {
    getItem: (key) => (guard(), store.get(key) ?? null),
    setItem: (key, value) => (guard(), store.set(key, value)),
  };
  page.anotherTab = (key, newValue) =>
    page.dispatchEvent(Object.assign(new Event("storage"), { key, newValue }));
  page.saved = () => store.get(ZEUS_BUTTON_ENABLED_KEY);
  return page;
}

test("the switch tells its readers and never becomes another object", () => {
  const before = globalThis.window;
  try {
    const page = (globalThis.window = browser("false"));
    const shared = createZeusButtonSettings();
    const heard = [];
    const leave = shared.subscribe(() => heard.push(shared.enabled));
    assert.equal(shared.enabled, true, "the first render matches the server's");

    const stop = shared.watch();
    assert.equal(shared.enabled, false, "then the saved choice applies");
    shared.setEnabled(false);
    assert.deepEqual(heard, [false], "no news, no render");
    shared.setEnabled(true);
    assert.equal(page.saved(), "true");

    page.anotherTab("another-key", "false");
    assert.equal(shared.enabled, true);
    page.anotherTab(ZEUS_BUTTON_ENABLED_KEY, "false");
    assert.equal(shared.enabled, false);
    page.anotherTab(null, null);
    assert.equal(shared.enabled, true, "cleared storage is the default again");
    assert.deepEqual(heard, [false, true, false, true]);

    stop();
    leave();
    page.anotherTab(ZEUS_BUTTON_ENABLED_KEY, "false");
    assert.equal(shared.enabled, true, "nothing is heard after the page is done");

    globalThis.window = browser(undefined, { blocked: true });
    const private_ = createZeusButtonSettings();
    private_.watch();
    assert.equal(private_.enabled, true);
    private_.setEnabled(false);
    assert.equal(private_.enabled, false, "the choice still holds for the visit");
  } finally {
    globalThis.window = before;
  }
});

test("no context above the routes is given a value that can change", () => {
  for (const [file, stable] of [
    // One object per visit, created by a useState initialiser.
    ["../src/routes/__root.tsx", { shared: "createZeusButtonSettings" }],
    [
      "../src/components/shared-navigation-shell.tsx",
      { entry: "createEntry", "start.api": "() => createNavigationStart(load, setPending)" },
    ],
  ]) {
    const source = readFileSync(new URL(file, import.meta.url), "utf8");
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const values = [];
    const initialisers = new Map();
    const visit = (node) => {
      if (
        (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
        /Context(?:\.Provider)?$/.test(node.tagName.getText(tree))
      )
        for (const attribute of node.attributes.properties)
          if (ts.isJsxAttribute(attribute) && attribute.name.getText(tree) === "value")
            values.push(attribute.initializer.expression.getText(tree));
      if (
        ts.isVariableDeclaration(node) &&
        ts.isArrayBindingPattern(node.name) &&
        node.name.elements.length === 1 &&
        node.initializer &&
        ts.isCallExpression(node.initializer) &&
        node.initializer.expression.getText(tree) === "useState"
      )
        initialisers.set(
          node.name.elements[0].getText(tree),
          node.initializer.arguments[0].getText(tree),
        );
      ts.forEachChild(node, visit);
    };
    visit(tree);
    assert.deepEqual(values.toSorted(), Object.keys(stable).toSorted(), file);
    for (const value of values)
      assert.equal(initialisers.get(value.split(".")[0]), stable[value], `${file}: ${value}`);
  }
});
