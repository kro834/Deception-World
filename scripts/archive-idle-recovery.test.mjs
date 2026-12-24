import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../public/archive-scroll-stability.js", import.meta.url), "utf8");

// The recovery observer watches the attributes its own clean-up writes. A
// clean-up of an archive that is already at rest must therefore write nothing,
// or it answers itself once a frame for as long as the page is open.
function openArchive(kind) {
  const writes = [];
  const frames = [];
  let observed;
  class HTMLElement {
    constructor(name, attributes = {}, classes = []) {
      this.name = name;
      this.attributes = new Map(Object.entries(attributes));
      const set = new Set(classes);
      const note = (what) => {
        writes.push(`${name} ${what}`);
        observed?.();
      };
      this.note = note;
      this.classList = {
        contains: (value) => set.has(value),
        add: (...values) => (values.forEach((value) => set.add(value)), note("class")),
        // As in the DOM: removing a class that is not there still writes.
        remove: (...values) => (values.forEach((value) => set.delete(value)), note("class")),
      };
      this.style = { removeProperty() {} };
    }
    getAttribute(name) {
      return this.attributes.get(name) ?? null;
    }
    setAttribute(name, value) {
      this.attributes.set(name, value);
      this.note(name);
    }
    removeAttribute(name) {
      if (this.attributes.delete(name)) this.note(name);
    }
    get hidden() {
      return this.attributes.has("hidden");
    }
    set hidden(value) {
      if (value) this.setAttribute("hidden", "");
      else this.removeAttribute("hidden");
    }
  }
  const prefix = kind === "realm" ? "realm--" : "";
  const root = new HTMLElement("root", {}, ["is-selector-sheet-open"]);
  root.id = `${prefix}saga-forms-performance-v5`;
  const selector = new HTMLElement("selector", { role: "dialog" });
  const scrim = new HTMLElement("scrim");
  const current = new HTMLElement("current", { "aria-expanded": "true" });
  root.querySelector = (query) =>
    query.includes("form-selector") ? selector : query.includes("scrim") ? scrim : current;
  root.querySelectorAll = () => [];
  const documentElement = new HTMLElement("html");
  documentElement.dataset = { archiveKind: kind, embeddedArchive: "true" };
  const document = {
    documentElement,
    body: new HTMLElement("body"),
    querySelector: () => null,
    querySelectorAll: (query) => (query.includes("saga-forms-performance") ? [root] : []),
    addEventListener() {},
  };
  const window = {
    addEventListener() {},
    cancelAnimationFrame() {
      frames.length = 0;
    },
    requestAnimationFrame: (callback) => frames.push(callback),
    setTimeout() {},
    clearTimeout() {},
  };
  window.parent = window;
  class MutationObserver {
    constructor(callback) {
      observed = callback;
    }
    observe() {}
    disconnect() {}
  }
  vm.runInNewContext(source, { window, document, HTMLElement, MutationObserver });
  return { root, scrim, current, writes, frames };
}

for (const kind of ["saga", "realm"]) {
  test(`${kind}: the stale-lock recovery repairs once and then rests`, () => {
    const { root, scrim, current, writes, frames } = openArchive(kind);
    assert.equal(root.classList.contains("is-selector-sheet-open"), false);
    assert.equal(scrim.hidden, true);
    assert.equal(current.getAttribute("aria-expanded"), "false");

    // A stale lock appears later: it is still taken back.
    root.classList.add("is-selector-sheet-closing");
    scrim.hidden = false;
    writes.length = 0;
    let rounds = 0;
    while (frames.length && rounds < 20) {
      rounds += 1;
      frames.shift()();
    }
    assert.equal(root.classList.contains("is-selector-sheet-closing"), false);
    assert.equal(scrim.hidden, true);
    assert.ok(rounds <= 2, `the recovery kept answering itself (${rounds} frames)`);
  });
}
