import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { defaultParseSearch } from "@tanstack/react-router";
import { validateSearchState } from "../src/components/search/search-state.ts";
import ts from "typescript";
import * as quickSearchViewport from "../src/components/search/quick-search-viewport.ts";
import * as searchHelpers from "../src/components/search/search-ui-helpers.ts";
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

class PageElement {
  constructor(selectors, parent = null) {
    this.selectors = selectors;
    this.parent = parent;
  }
  matches(selector) {
    return selector.split(",").some((part) => this.selectors.includes(part.trim()));
  }
  closest(selector) {
    if (this.matches(selector)) return this;
    return this.parent?.closest(selector) ?? null;
  }
}

// Run the real host's listeners while its lazy child has not painted.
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
    Element: PageElement,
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
      if (name === "./search-ui-helpers") return searchHelpers;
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
    activate(target, overrides = {}) {
      const event = {
        type: "click",
        target,
        isTrusted: true,
        button: 0,
        detail: 1,
        preventDefault: () => assert.fail("the original action must run"),
        stopPropagation: () => assert.fail("the original action must reach its target"),
        ...overrides,
      };
      listeners.get(event.type)?.(event);
      render();
    },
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
    painted(beforeSeed) {
      dialogOpen = true;
      // showModal() moves focus before the opening effect consumes the seed.
      listeners.get("focusin")?.({ target: input });
      beforeSeed?.();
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

test("WebKit Option+Tab leaves a delayed search even after a queued Enter", () => {
  for (const shiftKey of [false, true]) {
    const host = hostFixture();
    const link = new PageElement(["a[href]"]);
    host.key("k", { ctrlKey: true, target: link });
    for (const key of "zeus") host.key(key, { target: link });
    assert.equal(host.key("Enter", { target: link }), true);
    assert.equal(host.key("Tab", { target: link, altKey: true, shiftKey }), false);
    const next = new PageElement(["a[href]"]);
    host.focus(next);
    assert.equal(host.props().open, false);
    assert.equal(host.key("Enter", { target: next }), false);
    assert.deepEqual({ ...host.props().takeSeed() }, { text: "", submitted: false });
  }
});

test("clicking a bookmark releases Space and Enter to that same button", () => {
  const host = hostFixture();
  host.route("/library");
  const target = new PageElement(["button"]);
  host.key("k", { ctrlKey: true, target });
  for (const key of "zeus") host.key(key, { target });
  host.focus(target);
  assert.equal(host.props().open, true, "focus alone can be the menu returning to its opener");
  host.activate(target);
  assert.equal(host.key(" ", { target }), false);
  assert.equal(host.key("Enter", { target }), false);
  assert.equal(host.props().open, false);
  assert.deepEqual({ ...host.props().takeSeed() }, { text: "", submitted: false });
});

test("a tap or assistive activation cancels even a queued submit without a focus event", () => {
  for (const selector of ["button", "a[href]", "summary", '[role="button"]', "input"]) {
    const host = hostFixture();
    host.key("/");
    for (const key of "zeus") host.key(key);
    host.key("Enter");
    const action = new PageElement([selector]);
    const target = selector === "input" ? action : new PageElement(["span"], action);
    host.activate(target, selector === "button" ? { pointerType: "touch" } : { detail: 0 });
    assert.equal(host.props().open, false, selector);
    host.key("k", { metaKey: true });
    assert.deepEqual({ ...host.props().takeSeed() }, { text: "", submitted: false }, selector);
  }
});

test("scrolling, disabled controls and other non-activations preserve a pending search", () => {
  const host = hostFixture();
  const button = new PageElement(["button"]);
  host.key("/");
  host.key("z");
  host.key("Enter");
  host.activate(button, { type: "pointerdown", pointerType: "touch" });
  host.activate(button, { type: "pointercancel", pointerType: "touch" });
  host.activate(new PageElement(["div"]));
  for (const state of [":disabled", '[aria-disabled="true"]', "[inert]"]) {
    host.activate(new PageElement(["span"], new PageElement(["button", state])));
  }
  for (const overrides of [
    { isTrusted: false },
    { defaultPrevented: true },
    { button: 1 },
    { button: 2 },
    { ctrlKey: true },
    { altKey: true },
    { shiftKey: true },
    { metaKey: true },
  ])
    host.activate(new PageElement(["a[href]"]), overrides);
  assert.equal(host.props().open, true);
  assert.deepEqual({ ...host.props().takeSeed() }, { text: "z", submitted: true });
});

test("a page form keeps its own submission even before the first buffered character", () => {
  const host = hostFixture();
  const form = new PageElement(["form"]);
  const button = new PageElement(["button"], form);
  host.key("k", { ctrlKey: true });
  host.activate(button, { isTrusted: false });
  assert.equal(host.props().open, true);
  host.activate(button, { detail: 0 });
  host.activate(form, { type: "submit", submitter: button });
  assert.equal(host.props().open, false);
  assert.equal(host.requests(), 0);
});

test("the menu's search action and the open dialog's GET controls keep their own input", () => {
  const host = hostFixture();
  const opener = new PageElement(["button", ".side-panel-quick-search"]);
  host.openFromMenu();
  host.key("z");
  host.activate(new PageElement(["svg"], opener));
  host.openFromMenu();
  const submit = new PageElement(["button"], new PageElement(["form"]));
  assert.equal(host.painted(() => host.activate(submit, { detail: 0 })), "z");
  host.activate(submit);
  assert.equal(host.props().open, true);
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

// Reject the actual lazy loader so the tests exercise the native GET form,
// not the full dialog or the pre-open keyboard buffer.
async function unavailableForm() {
  let load, mount;
  let now = 1000;
  let closes = 0;
  const view = new EventTarget();
  const jsx = (type, props) => ({ type, props });
  runInNewContext(compiled, {
    exports: {},
    window: view,
    performance: { now: () => now },
    require(name) {
      if (name === "react")
        return {
          lazy: (loader) => (load = loader),
          useRef: (current) => ({ current }),
          useEffect: (effect) => (mount = effect),
        };
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (name === "./quick-search-events")
        return { loadQuickSearchForOpen: () => Promise.reject(new Error("offline")) };
      if (name === "./quick-search-shortcut") return { quickSearchBlocked, QUICK_SEARCH_QUERY_LIMIT };
      if (name === "./search-ui-helpers") return searchHelpers;
      if (name === "./quick-search-viewport")
        return {
          ...quickSearchViewport,
          acquireQuickSearchViewport: (dialog) => quickSearchViewport.acquireQuickSearchViewport(dialog, view),
        };
      return {};
    },
  });
  const { default: Fallback } = await load();
  const dialog = Fallback({
    open: true,
    pathname: "/library",
    takeSeed: () => ({ text: "ゼウス", submitted: false }),
    onClose: () => closes++,
  }).props;
  const form = dialog.children.find((child) => child.type === "form").props;
  const row = form.children.find((child) => child.props.className === "quick-search-field");
  const input = row.props.children.props;
  const doc = { documentElement: { hasAttribute: () => false }, querySelector: () => null };
  const field = { form: new EventTarget(), focus: () => (doc.activeElement = field) };
  input.ref.current = field;
  dialog.ref.current = {
    ownerDocument: doc,
    showModal() { this.open = true; },
    close() { this.open = false; },
  };
  const dispose = mount();
  const key = (key, overrides = {}) => {
    let prevented = false;
    input.onKeyDown?.({
      key,
      repeat: Boolean(overrides.repeat),
      nativeEvent: { key, ...overrides },
      currentTarget: field,
      preventDefault: () => (prevented = true),
    });
    return prevented;
  };
  return {
    dialog, form, input, field, key, dispose,
    closes: () => closes,
    advance: (ms) => (now += ms),
  };
}

test("native fallback preserves literal queries without changing the field or intercepting GET", async () => {
  const { field, form, dispose } = await unavailableForm();
  assert.equal(form.onSubmit, undefined);
  const collect = (query) => {
    field.value = query;
    const formData = new FormData();
    formData.set("q", query);
    field.form.dispatchEvent(Object.assign(new Event("formdata"), { formData }));
    assert.equal(field.value, query);
    return new URLSearchParams(formData);
  };
  for (const query of ["3.0", '"ゼウス"', "[7]", "星+月"]) {
    const params = collect(query);
    assert.deepEqual([...params.keys()], ["q"]);
    assert.equal(validateSearchState(defaultParseSearch("?" + params)).q, query);
  }
  dispose();
  assert.equal(collect("[7]").get("q"), "[7]", "the listener is removed on close");
});

test("fallback Escape clears once and then closes without waiting for native cancel", async () => {
  const { field, key, closes, dispose } = await unavailableForm();
  assert.equal(field.value, "ゼウス");
  assert.equal(key("Escape"), true);
  assert.equal(field.value, "");
  assert.equal(key("Escape", { repeat: true }), true);
  assert.equal(closes(), 0);
  assert.equal(key("Escape"), true);
  assert.equal(closes(), 1);
  dispose();
});

test("fallback IME confirmation and held keys leave the next genuine GET available", async () => {
  const { form, input, field, key, advance, closes, dispose } = await unavailableForm();
  assert.equal(form.method, "get");
  assert.equal(form.action, "/search");
  assert.equal(input.name, "q");
  assert.equal(form.onSubmit, undefined);
  for (const k of ["Enter", "Escape"]) {
    assert.equal(key(k, { keyCode: 229 }), true);
    assert.equal(key(k, { isComposing: true }), true);
    assert.equal(key(k, { repeat: true }), true);
  }
  input.onCompositionStart();
  assert.equal(key("Escape"), true);
  assert.equal(key("Enter"), true);
  input.onCompositionEnd();
  advance(49);
  assert.equal(key("Escape"), true);
  assert.equal(key("Enter"), true);
  assert.equal(field.value, "ゼウス");
  assert.equal(closes(), 0);
  advance(1);
  for (const k of ["Enter", "Tab", "Backspace", "a"]) assert.equal(key(k), false);
  dispose();
});

test("fallback native cancel is protected only while the input owns IME confirmation", async () => {
  const { dialog, input, field, advance, dispose } = await unavailableForm();
  const modal = dialog.ref.current;
  const cancel = () => {
    let prevented = false;
    dialog.onCancel?.({ currentTarget: modal, preventDefault: () => (prevented = true) });
    return prevented;
  };
  input.onCompositionStart?.();
  assert.equal(cancel(), true);
  input.onCompositionEnd();
  assert.equal(cancel(), true);
  modal.ownerDocument.activeElement = { tagName: "BUTTON" };
  assert.equal(cancel(), false);
  field.focus();
  advance(50);
  assert.equal(cancel(), false);
  dispose();
});
