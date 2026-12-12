import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as quickSearchViewport from "../src/components/search/quick-search-viewport.ts";
import {
  isQuickSearchShortcut,
  isTypingTarget,
  QUICK_SEARCH_QUERY_LIMIT,
  quickSearchBlocked,
} from "../src/components/search/quick-search-shortcut.ts";

const compiled = ts.transpileModule(
  readFileSync(new URL("../src/components/search/quick-search-host.tsx", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } },
).outputText;

const input = { closest: (selector) => (selector.includes("input") ? {} : null) };

// Run the real host's keyboard and focus listeners while its lazy child has not painted.
function hostFixture() {
  const states = [],
    refs = [],
    callbacks = [],
    dependencies = [],
    effects = [];
  const listeners = new Map();
  let catalogueRequests = 0;
  let stateIndex = 0,
    refIndex = 0,
    callbackIndex = 0,
    effectIndex = 0;
  let pathname = "/world",
    dialogOpen = false,
    blocker,
    tree;
  const exports = {};
  runInNewContext(compiled, {
    exports,
    window: {
      addEventListener: (name, callback) => listeners.set(name, callback),
      removeEventListener: (name) => listeners.delete(name),
    },
    document: {
      documentElement: { hasAttribute: (name) => name === "data-loading" && blocker === "loading" },
      querySelector: (selector) => {
        if (selector === "dialog.quick-search[open]") return dialogOpen ? {} : null;
        if (selector.startsWith("dialog[open]") && (dialogOpen || blocker === "modal")) return {};
        if (selector.startsWith("#site-side-panel") && blocker === "menu") return {};
        return null;
      },
    },
    require(name) {
      if (name === "./quick-search-viewport") return quickSearchViewport;
      if (name === "./use-quick-search-catalogue")
        return { warmQuickSearchCatalogue: () => catalogueRequests++ };
      if (name === "react")
        return {
          lazy: () => "QuickSearchDialog",
          Suspense: "Suspense",
          useState(initial) {
            const index = stateIndex++;
            if (!(index in states)) states[index] = initial;
            return [
              states[index],
              (value) => {
                states[index] = value;
              },
            ];
          },
          useRef: (current) => (refs[refIndex++] ??= { current }),
          useCallback: (callback) => (callbacks[callbackIndex++] ??= callback),
          useEffect(callback, deps) {
            const index = effectIndex++;
            if (!dependencies[index] || deps.some((value, i) => value !== dependencies[index][i])) {
              dependencies[index] = deps;
              effects.push(callback);
            }
          },
        };
      if (name === "react/jsx-runtime") return { jsx: (type, props) => ({ type, props }) };
      if (name === "@tanstack/react-router") return { useRouterState: () => pathname };
      if (name.endsWith(".css?url")) return {};
      if (name === "./quick-search-events") return { QUICK_SEARCH_OPEN_EVENT: "dw:quick-search" };
      if (name === "./quick-search-shortcut")
        return {
          isQuickSearchShortcut,
          QUICK_SEARCH_QUERY_LIMIT,
          isTypingTarget,
          quickSearchBlocked,
        };
      throw new Error(`Unexpected dependency: ${name}`);
    },
  });
  const render = () => {
    stateIndex = refIndex = callbackIndex = effectIndex = 0;
    tree = exports.QuickSearchHost();
    while (effects.length) effects.shift()();
    return tree?.props.children.props;
  };
  render();
  return {
    props: render,
    requests: () => catalogueRequests,
    key(key, overrides = {}) {
      let prevented = false;
      listeners.get("keydown")({
        key,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        defaultPrevented: false,
        preventDefault() {
          prevented = true;
        },
        ...overrides,
      });
      render();
      return prevented;
    },
    leave(event) {
      listeners.get(event)?.();
      render();
    },
    route(next) {
      pathname = next;
      render();
    },
    openFromMenu() {
      listeners.get("dw:quick-search")();
      render();
    },
    focus(target) {
      listeners.get("focusin")?.({ target });
      render();
    },
    block(kind) {
      blocker = kind;
    },
    painted() {
      dialogOpen = true;
      // showModal() moves focus before the opening effect consumes the seed.
      listeners.get("focusin")?.({ target: input });
      return render().takeSeed().text;
    },
    close() {
      render().onClose();
      dialogOpen = false;
      render();
    },
  };
}

test("pending search text honors Backspace including an empty buffer", () => {
  const host = hostFixture();
  host.key("/");
  for (const key of ["a", "b", "c", "Backspace"]) assert.equal(host.key(key), true);
  assert.equal(host.painted(), "ab");
  host.close();
  host.key("/");
  for (const key of ["a", "b"]) host.key(key);
  for (let i = 0; i < 3; i++) host.key("Backspace");
  assert.equal(host.painted(), "");
  assert.equal(host.props().open, true);
});

test("pending Enter cannot follow a focused link and submits only the final eligible text", () => {
  const host = hostFixture();
  host.key("/");
  assert.equal(host.key("Enter"), true);
  host.key("z");
  assert.equal(host.key("Enter", { isComposing: true }), false);
  assert.equal(host.key("Enter", { keyCode: 229 }), false);
  let seed = host.props().takeSeed();
  assert.equal(seed.text, "z");
  assert.equal(seed.submitted, false);

  host.close();
  host.key("/");
  host.key("z");
  assert.equal(host.key("Enter"), true);
  host.key("e");
  seed = host.props().takeSeed();
  assert.equal(seed.submitted, false, "a later edit cancels the older submission");

  host.close();
  host.key("/");
  for (const key of ["z", "e", "u", "s", "Enter"]) assert.equal(host.key(key), true);
  seed = host.props().takeSeed();
  assert.equal(seed.text, "zeus");
  assert.equal(seed.submitted, true);
  assert.equal(host.props().takeSeed().submitted, false, "consume the submit once");
});

test("Escape cancels a pending open and leaves later page keys alone", () => {
  const host = hostFixture();
  host.key("/");
  host.key("a");
  assert.equal(host.key("Escape"), true);
  assert.equal(host.props().open, false);
  assert.equal(host.props().takeSeed().text, "");
  assert.equal(host.key("b"), false);
  host.key("/");
  host.key("c");
  assert.equal(host.painted(), "c");
  assert.equal(host.props().open, true);
});

test("Tab releases pending search and leaves Enter to the newly focused page control", () => {
  for (const shiftKey of [false, true]) {
    const host = hostFixture();
    host.key("k", { ctrlKey: true });
    if (shiftKey) for (const key of "zeus") host.key(key);
    assert.equal(host.key("Tab", { shiftKey }), false);
    assert.equal(host.key("Enter"), false);
    assert.equal(host.props().open, false);
    assert.equal(host.props().takeSeed().text, "");
  }
});

test("composition, modified keys and already-handled keys do not edit the pending text", () => {
  const host = hostFixture();
  host.key("/");
  host.key("a");
  for (const overrides of [
    { isComposing: true },
    { keyCode: 229 },
    { ctrlKey: true },
    { defaultPrevented: true },
  ]) {
    assert.equal(host.key("Backspace", overrides), false);
    assert.equal(host.key("Escape", overrides), false);
  }
  assert.equal(host.painted(), "a");
  assert.equal(host.props().open, true);
});

test("IME keys marked only by keyCode 229 neither open nor retrigger quick search", () => {
  const host = hostFixture();
  const ime = { isComposing: false, keyCode: 229 };
  assert.equal(host.key("/", ime), false);
  assert.equal(host.props(), undefined);
  host.key("/");
  host.key("z");
  assert.equal(host.key("k", { ...ime, metaKey: true }), false);
  assert.equal(host.painted(), "z");
});

test("closing before the dialog paints or changing routes ends pending key capture", () => {
  const closed = hostFixture();
  closed.key("/");
  closed.close();
  assert.equal(closed.key("a"), false);
  assert.equal(closed.props().takeSeed().text, "");
  const routed = hostFixture();
  routed.key("/");
  routed.key("a");
  routed.route("/library");
  assert.equal(routed.key("b"), false);
  assert.equal(routed.props().open, false);
  assert.equal(routed.props().takeSeed().text, "");
});

test("focusing the library input abandons a pending search and submit before another key", () => {
  const host = hostFixture();
  host.route("/library");
  assert.equal(host.key("k", { ctrlKey: true }), true);
  host.key("z");
  host.key("Enter");
  host.focus(input);
  assert.equal(host.props().open, false);
  for (const key of ["e", "/", "Enter"]) assert.equal(host.key(key, { target: input }), false);
  assert.deepEqual({ ...host.props().takeSeed() }, { text: "", submitted: false });
});

test("a new editor keeps its first key even if no focus event was observed", () => {
  const target = { isContentEditable: true, closest: () => null };
  for (const key of ["z", "Backspace", "Enter", "Escape"]) {
    const host = hostFixture();
    host.key("/");
    assert.equal(host.key(key, { target }), false, key);
    assert.equal(host.props().open, false);
    assert.equal(host.requests(), 0);
  }
});

test("a new modal, side menu or load cover keeps its keys and ends the pending search", () => {
  for (const blocker of ["modal", "menu", "loading"]) {
    const host = hostFixture();
    host.key("/");
    host.key("z");
    host.block(blocker);
    assert.equal(host.key("Escape"), false, blocker);
    assert.equal(host.props().open, false);
    assert.equal(host.props().takeSeed().text, "");
  }
});

test("a menu opener regaining focus and the dialog's own autofocus preserve the seed", () => {
  const host = hostFixture();
  host.openFromMenu();
  for (const key of "zeus") host.key(key);
  host.focus({ closest: () => null });
  assert.equal(host.painted(), "zeus");
  assert.equal(host.props().open, true);
});

test("a second open request preserves the buffer and the input length limit", () => {
  const host = hostFixture();
  host.key("/");
  host.key("夢");
  assert.equal(host.key("k", { metaKey: true }), true);
  host.key("🌓");
  host.key("Backspace");
  for (let i = 0; i < QUICK_SEARCH_QUERY_LIMIT; i++) host.key("a");
  assert.equal(host.painted(), `夢${"a".repeat(QUICK_SEARCH_QUERY_LIMIT - 1)}`);
  assert.equal(host.props().takeSeed().text, "");
});

test("only a buffered search character starts the archive before the dialog opens", () => {
  const host = hostFixture();
  host.key("/");
  for (const key of [" ", "Shift", "Backspace", "ArrowDown"]) host.key(key);
  host.key("x", { isComposing: true });
  host.key("x", { ctrlKey: true });
  assert.equal(host.requests(), 0);

  for (const key of "zeus") host.key(key);
  host.key("Enter");
  assert.equal(host.requests(), 1);
  assert.equal(host.painted(), "zeus");
});


test("history and pagehide discard an in-flight open, including its queued submission", () => {
  for (const event of ["popstate", "pagehide"]) {
    const host = hostFixture();
    host.key("/");
    host.key("z");
    host.key("Enter");
    host.leave(event);
    assert.equal(host.props().open, false, event);
    assert.deepEqual({ ...host.props().takeSeed() }, { text: "", submitted: false });
    assert.equal(host.key("x"), false);
    host.key("/");
    assert.equal(host.painted(), "");
  }
});

test("holding Enter while the palette loads never submits an unconfirmed query", () => {
  const host = hostFixture();
  host.key("/");
  host.key("z");
  assert.equal(host.key("Enter", { repeat: true }), true, "the previous link stays inert");
  assert.deepEqual({ ...host.props().takeSeed() }, { text: "z", submitted: false });
});
