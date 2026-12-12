import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import * as React from "react";
import * as jsx from "react/jsx-runtime";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import ts from "typescript";

const source = readFileSync(
  new URL("../src/components/button-style-toggle.tsx", import.meta.url),
  "utf8",
);
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS,
    jsx: ts.JsxEmit.ReactJSX,
  },
}).outputText;

// React DOM owns the real ref cleanup, removal and layout-effect ordering.
// The fixture models silent focus loss when a focused subtree disappears.
function fixture(t, style = "liquid") {
  const body = { contains: (node) => panel.contains(node) };
  const doc = Object.assign(new EventTarget(), { nodeType: 9, body, activeElement: body });
  const previous = globalThis.window;
  globalThis.window = doc.defaultView = { document: doc, HTMLIFrameElement: class {} };
  t.after(async () => {
    root.unmount();
    // Allow React's queued event-priority callbacks to read the same window.
    await new Promise(setImmediate);
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  });
  class Element extends EventTarget {
    nodeType = 1;
    ownerDocument = doc;
    children = [];
    attributes = {};
    constructor(tag) {
      super();
      this.nodeName = this.tagName = tag.toUpperCase();
    }
    setAttribute(key, value) {
      this.attributes[key] = value;
    }
    removeAttribute(key) {
      delete this.attributes[key];
    }
    appendChild(child) {
      child.parentNode = this;
      this.children.push(child);
    }
    contains(node) {
      return node === this || this.children.some((c) => c.contains(node));
    }
    get isConnected() {
      return body.contains(this);
    }
    removeChild(child) {
      if (child.contains(doc.activeElement)) doc.activeElement = panel.redirect ?? body;
      this.children.splice(this.children.indexOf(child), 1);
      child.parentNode = null;
    }
    closest(selector) {
      return selector === "#site-side-panel" ? panel : null;
    }
    querySelector(selector) {
      return selector === ".side-panel-head" ? panel.head : null;
    }
    focus(options) {
      doc.activeElement = this;
      this.preventScroll = options?.preventScroll;
    }
    getBoundingClientRect() {
      if (this === panel) return { top: 0, bottom: 390 };
      const top = panel.switchTop - panel.scrollTop;
      return { top, bottom: top + 56 };
    }
  }
  doc.createElement = (tag) => new Element(tag);
  const panel = Object.assign(new Element("aside"), {
    dataset: { open: "true", orbitRegion: "system" },
    scrollTop: 0,
    switchTop: 124,
    padding: { scrollPaddingTop: "72px", scrollPaddingBottom: "16px" },
  });
  const root = createRoot(panel);
  const subscribers = new Set();
  let variant = "clear";
  const notify = () => subscribers.forEach((callback) => callback());
  const store = {
    getButtonStyleStatusSnapshot: () => style,
    getGlassVariantSnapshot: () => variant,
    subscribeButtonStyle(callback) {
      subscribers.add(callback);
      return () => subscribers.delete(callback);
    },
    setButtonStyle(next) {
      style = next;
      notify();
    },
    setGlassVariant(next) {
      variant = next;
      notify();
    },
  };
  const exports = {};
  runInNewContext(compiled, {
    exports,
    require: (id) =>
      ({ react: React, "react/jsx-runtime": jsx, "@/lib/button-style.js": store })[id],
    getComputedStyle: (node, part) => (node === panel ? panel.padding : { height: node[part] }),
  });
  flushSync(() => root.render(React.createElement(exports.ButtonStyleToggle)));
  const toggle = panel.children[0];
  const variants = panel.children[1]?.children[1]?.children;
  function activate(target) {
    const click = new Event("click", { bubbles: true });
    Object.defineProperty(click, "target", { value: target });
    flushSync(() => panel.dispatchEvent(click));
  }
  return {
    doc,
    panel,
    toggle,
    variants,
    activate,
    on: () => flushSync(() => store.setButtonStyle("liquid")),
    off: () => flushSync(() => store.setButtonStyle("default")),
  };
}

for (const index of [0, 1]) {
  test(`remote OFF restores the switch when variant ${index} disappears`, (t) => {
    const { doc, panel, toggle, variants, activate, off } = fixture(t);
    const selected = variants[index];
    selected.focus();
    activate(selected);
    assert.ok(doc.activeElement === selected);
    panel.scrollTop = index ? 120 : 0;
    off();
    assert.equal(selected.isConnected, false);
    assert.ok(doc.activeElement === toggle);
    assert.equal(toggle.preventScroll, true);
    assert.equal(panel.scrollTop, index ? 52 : 0);
  });
}

test("keeping ordinary buttons after a sheet error restores the switch", (t) => {
  const { doc, panel, toggle, activate } = fixture(t, "error");
  const dismiss = panel.children[1];
  assert.equal(dismiss.textContent, "通常表示のままにする");
  dismiss.focus();
  activate(dismiss);
  assert.equal(dismiss.isConnected, false);
  assert.ok(doc.activeElement === toggle);
});

test("restoration scrolls the switch above a compact menu's dial", (t) => {
  const { panel, variants, toggle, off } = fixture(t);
  panel.head = { "::before": "62px", "::after": "200px" };
  panel.padding = { scrollPaddingTop: "auto", scrollPaddingBottom: "auto" };
  panel.switchTop = 200;
  variants[0].focus();
  off();
  assert.equal(toggle.getBoundingClientRect().bottom, 190);
});

test("an unfocused fallback action does not redirect focus from the document", (t) => {
  const { doc, panel, activate } = fixture(t, "error");
  activate(panel.children[1]);
  assert.ok(doc.activeElement === doc.body);
});

test("a different focused control is left alone", (t) => {
  const { doc, panel, off } = fixture(t);
  doc.activeElement = panel;
  off();
  assert.ok(doc.activeElement === panel);
});

test("a focus handoff during removal wins", (t) => {
  const { doc, panel, variants, off } = fixture(t);
  variants[0].focus();
  panel.redirect = panel;
  off();
  assert.ok(doc.activeElement === panel);
});

test("closing the panel during an update leaves restoration to the menu", (t) => {
  const { doc, panel, variants, off } = fixture(t);
  variants[1].focus();
  panel.dataset.open = "false";
  off();
  assert.ok(doc.activeElement === doc.body);
});

test("the settings panel cannot take focus from another menu region", (t) => {
  const { doc, panel, variants, off } = fixture(t);
  variants[0].focus();
  panel.dataset.orbitRegion = "find";
  off();
  assert.ok(doc.activeElement === doc.body);
});


test("remote ON reveals the displaced setting without refocusing it", (t) => {
  const { doc, panel, on } = fixture(t, "pending");
  const quality = doc.createElement("button");
  quality.closest = (selector) => (selector === "#command-atlas-system" || selector === "#site-side-panel") ? panel : null;
  quality.getBoundingClientRect = () => ({ top: 381, bottom: 425 });
  quality.focus();
  on();
  assert.equal(panel.scrollTop, 51);
  assert.ok(doc.activeElement === quality);
  assert.equal(quality.preventScroll, undefined);
});
