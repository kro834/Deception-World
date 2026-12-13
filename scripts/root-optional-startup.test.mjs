import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

// Exercise the hosts' own mount and cleanup, before their lazy children's
// error boundaries exist. Do not load the comments or touch real storage.
const root = readFileSync(new URL("../src/routes/__root.tsx", import.meta.url), "utf8");
const code = ts.transpileModule(
  root.replaceAll("import.meta.env", "({})") +
    "\nexport { DiscussionAfterContent, LegacyDataRetirement };",
  { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } },
).outputText;

function mount(host, environment, pathname = "/world") {
  const exports = {};
  const updates = [];
  const effects = [];
  runInNewContext(code, {
    exports,
    ...environment,
    require(name) {
      if (name === "@tanstack/react-router") return { createRootRoute: (config) => config };
      if (name === "react")
        return {
          lazy: (load) => load,
          useState: (initial) => [initial, (value) => updates.push(value)],
          useEffect: (effect) => effects.push(effect),
        };
      return {};
    },
  });
  assert.equal(exports[host]({ pathname }), null);
  assert.equal(effects.length, 1);
  return { dispose: effects[0](), updates };
}

test("missing MutationObserver leaves the discussion dormant without failing startup", () => {
  for (const pathname of ["/", "/world", "/login"]) {
    const result = mount("DiscussionAfterContent", { document: {} }, pathname);
    assert.equal(result.dispose, undefined);
    assert.deepEqual(result.updates, []);
  }
});

test("discussion still waits for the cover and honours a direct discussion link", () => {
  for (const [hash, expected] of [
    ["", 280],
    ["#discussion-example", 0],
  ]) {
    let covered = true;
    let schedule;
    let deliver;
    let watching = false;
    const document = new EventTarget();
    document.documentElement = { hasAttribute: (name) => name === "data-loading" && covered };
    const { updates, dispose } = mount("DiscussionAfterContent", {
      document,
      MutationObserver: class {
        constructor(callback) {
          schedule = callback;
        }
        observe() {
          watching = true;
        }
        disconnect() {
          watching = false;
        }
      },
      window: {
        location: { hash },
        setTimeout(callback, delay) {
          assert.equal(delay, expected);
          deliver = callback;
          return 4;
        },
        clearTimeout() {},
      },
    });
    assert.equal(deliver, undefined);
    covered = false;
    schedule();
    assert.equal(watching, true);
    deliver();
    assert.equal(watching, false);
    assert.deepEqual(updates, [true]);
    dispose();
  }
});

test("retirement cleanup ignores a late idle callback even without a cancellation API", () => {
  for (const supportsCancel of [false, true]) {
    let trigger;
    let cancelled;
    const window = {
      requestIdleCallback(callback, options) {
        assert.equal(options.timeout, 3000);
        trigger = callback;
        return 5;
      },
    };
    if (supportsCancel) window.cancelIdleCallback = (id) => (cancelled = id);
    const { updates, dispose } = mount("LegacyDataRetirement", { window });
    dispose();
    assert.equal(cancelled, supportsCancel ? 5 : undefined);
    trigger();
    assert.deepEqual(updates, []);
  }
});
