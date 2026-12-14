import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import test from "node:test";
import {
  acquireQuickSearchViewport,
  resetSearchScroll,
  revealQuickSearchItem,
} from "../src/components/search/quick-search-viewport.ts";

function keyboard(initial = {}) {
  const viewport = Object.assign(new EventTarget(), { height: 390, offsetTop: 0, scale: 1 }, initial);
  const frames = new Map();
  let id = 0;
  const view = Object.assign(new EventTarget(), {
    innerHeight: 390,
    visualViewport: viewport,
    requestAnimationFrame(callback) {
      frames.set(id, callback);
      return id++;
    },
    cancelAnimationFrame: (id) => frames.delete(id),
  });
  const values = new Map();
  let writes = 0;
  const dialog = {
    querySelector: () => null,
    toggleAttribute(name, enabled) {
      assert.equal(name, "data-short-viewport");
      this.short = enabled;
    },
    removeAttribute(name) { this.toggleAttribute(name, false); },
    dataset: {},
    style: {
      setProperty(name, value) {
        writes++;
        values.set(name, value);
      },
      removeProperty: (name) => values.delete(name),
    },
  };
  const flush = () => {
    assert.equal(frames.size, 1);
    const [[id, callback]] = frames;
    frames.delete(id);
    callback();
  };
  const change = (next) => {
    Object.assign(viewport, next);
    viewport.dispatchEvent(new Event("resize"));
    viewport.dispatchEvent(new Event("scroll"));
    view.dispatchEvent(new Event("resize"));
    flush();
  };
  return { view, viewport, dialog, frames, values, writes: () => writes, change, flush };
}

test("quick search follows keyboard resize and pan once per frame, including frame zero", () => {
  const { view, viewport, dialog, frames, values, writes, change } = keyboard();
  const close = acquireQuickSearchViewport(dialog, view);
  assert.equal(values.size, 0);
  change({ height: 200.9, offsetTop: 23.9 });
  assert.equal(dialog.dataset.keyboardViewport, "true");
  assert.equal(values.get("--qs-visible-height"), "200px");
  assert.equal(values.get("--qs-visible-top"), "24px");
  change({});
  assert.equal(writes(), 2, "unchanged geometry does not rewrite inline styles");
  change({ offsetTop: -9 });
  assert.equal(values.get("--qs-visible-top"), "0px");
  change({ offsetTop: 427 });
  assert.equal(values.get("--qs-visible-top"), "190px");
  viewport.dispatchEvent(new Event("scroll"));
  assert.equal(frames.size, 1);
  close();
  assert.equal(values.size, 0);
  assert.equal(dialog.dataset.keyboardViewport, undefined);
  assert.equal(frames.size, 0);
  for (const [target, event] of [[view, "resize"], [viewport, "scroll"], [viewport, "resize"]]) {
    assert.equal(getEventListeners(target, event).length, 0);
  }
});

test("a focused footer stays visible while the keyboard resizes a scaled panel", () => {
  const { dialog, view, change, flush, frames } = keyboard();
  view.HTMLElement = class {};
  const panel = Object.assign(new EventTarget(), {
    offsetHeight: 200, clientHeight: 198, clientTop: 1, scrollTop: 0,
    getBoundingClientRect: () => ({ top: 32, height: 180 }),
    contains: (item) => item === footer,
  });
  const footer = Object.assign(new view.HTMLElement(), {
    matches: () => true,
    getBoundingClientRect: () => ({
      top: 32 + (310 - panel.scrollTop) * 0.9,
      bottom: 32 + (354 - panel.scrollTop) * 0.9,
    }),
  });
  let notify;
  const resize = () => { notify(); flush(); };
  view.ResizeObserver = class {
    constructor(callback) { notify = callback; }
    observe(el) { assert.equal(el, panel); }
    disconnect() { notify = null; }
  };
  dialog.querySelector = () => panel;
  dialog.ownerDocument = { activeElement: footer };
  const release = acquireQuickSearchViewport(dialog, view);
  notify();
  notify();
  assert.equal(dialog.short, undefined, "do not resize the panel inside its own observer");
  flush();
  assert.equal(dialog.short, true);
  assert.equal(panel.scrollTop, 155);
  panel.scrollTop = 0;
  const [onFocus] = getEventListeners(panel, "focusin");
  onFocus({ target: footer });
  flush();
  assert.equal(panel.scrollTop, 155, "focus alone brings the footer into view");
  panel.scrollTop = 0;
  dialog.ownerDocument.activeElement = null;
  resize();
  assert.equal(panel.scrollTop, 0, "a resize without button or link focus preserves manual scroll");
  panel.clientHeight = 372;
  resize();
  assert.equal(dialog.short, false, "the ordinary 844×390 phone keeps its list scroller");
  panel.clientHeight = 316;
  resize();
  assert.equal(dialog.short, true, "a contained tablet window or resized layout needs the full panel");
  view.innerHeight = 740;
  change({ height: 360 });
  panel.clientHeight = 342;
  resize();
  assert.equal(dialog.short, false, "compact keyboard controls leave room for one full result");
  // At width 320, 368 - 2×12 and 360 - 2×8 leave the same panel height.
  // No ResizeObserver notification occurs in either direction.
  view.innerHeight = 368;
  change({});
  assert.equal(dialog.short, true, "the full controls need a panel scroller");
  view.innerHeight = 740;
  change({});
  assert.equal(dialog.short, false, "the keyboard restores the list scroller");
  change({ height: 150 });
  panel.clientHeight = 132;
  resize();
  assert.equal(dialog.short, true);
  notify();
  release();
  assert.equal(dialog.short, false);
  assert.equal(notify, null);
  assert.equal(frames.size, 0);
  assert.equal(getEventListeners(panel, "focusin").length, 0);
});

test("a fractional edge stays in view even when the scroller rounds to whole pixels", () => {
  let offset = 0;
  const panel = {
    offsetHeight: 134, clientHeight: 132, clientTop: 1,
    get scrollTop() { return offset; },
    set scrollTop(value) { offset = Math.round(value); },
    getBoundingClientRect: () => ({ top: 8, height: 134 }),
  };
  const at = (y) => ({
    getBoundingClientRect: () => ({ top: 9 + y - offset, bottom: 9 + y + 48 - offset }),
  });
  revealQuickSearchItem(panel, at(513.25));
  assert.equal(offset, 430, "the last row was cut off by 0.25px");
  revealQuickSearchItem(panel, at(513.25));
  assert.equal(offset, 430, "a second measurement leaves the row in place");
  revealQuickSearchItem(panel, at(109.75));
  assert.equal(offset, 109, "the first row also fits when moving in the other direction");
});

test("a compact search can keep the query and selection visible without covering a tall row", () => {
  let pinned = false;
  const field = {
    offsetHeight: 50,
    toggleAttribute(name, value) {
      assert.equal(name, "data-keep-query");
      pinned = value;
    },
    removeAttribute(name) { this.toggleAttribute(name, false); },
  };
  const input = {
    parentElement: field,
    getBoundingClientRect: () => {
      const y = pinned ? 37 : 91 - panel.scrollTop;
      return { top: y, bottom: y + 44 };
    },
  };
  const panel = {
    clientHeight: 182, clientTop: 1, scrollTop: 0, offsetHeight: 184,
    getBoundingClientRect: () => ({ top: 32, height: 184 }),
    parentElement: { hasAttribute: (attr) => attr === "data-short-viewport" },
    querySelector: (selector) => selector === "input" ? input : null,
  };
  const list = { parentElement: panel, scrollTop: 0 };
  function select(top, height) {
    const y = 33 + top - panel.scrollTop;
    revealQuickSearchItem(panel, {
      getBoundingClientRect: () => ({ top: y, bottom: y + height }),
    }, list, field);
  }
  select(512.5, 48.75);
  assert.equal(pinned, true);
  assert.equal(panel.scrollTop, 380, "the selected last link remains visible");
  select(150.25, 100);
  assert.equal(panel.scrollTop, 92, "a previous row clears the pinned query");
  panel.clientHeight = 132;
  select(150.25, 100);
  assert.equal(pinned, false, "a tall result gets the full scrollport");
  select(512.5, 48.75);
  assert.equal(pinned, true);
  resetSearchScroll(list);
  assert.equal(pinned, false);
  assert.equal(panel.scrollTop, 0, "returning to the caret uses the field's unstuck position");
});

test("wrapping to the first row ignores the list's temporary rise inside the scaling panel", () => {
  const panel = {
    offsetHeight: 184, clientHeight: 182, clientTop: 1, scrollTop: 389,
    getBoundingClientRect: () => ({ top: 32, height: 92 }),
  };
  const list = {
    offsetParent: panel,
    offsetTop: 113,
    getBoundingClientRect: () => ({ top: 32 + (1 + 113 + 10 - panel.scrollTop) / 2 }),
  };
  const top = list.getBoundingClientRect().top + 38 / 2;
  revealQuickSearchItem(panel, { getBoundingClientRect: () => ({ top, bottom: top + 48 }) }, list);
  assert.equal(panel.scrollTop, 151);
});

test("small chrome shifts, pinch zoom, transient zero height and rotation use native layout", () => {
  const { dialog, view, change, values } = keyboard({ height: 302 });
  const close = acquireQuickSearchViewport(dialog, view);
  assert.equal(dialog.dataset.keyboardViewport, "true");
  for (const next of [{ height: 302.1 }, { height: 0 }, { scale: 1.2 }]) {
    change(next);
    assert.equal(values.size, 0);
    assert.equal(dialog.dataset.keyboardViewport, undefined);
    change({ height: 150, scale: 1 });
    assert.equal(dialog.dataset.keyboardViewport, "true");
  }
  view.innerHeight = 844;
  change({ height: 844 });
  assert.equal(values.size, 0);
  close();
  view.visualViewport = null;
  acquireQuickSearchViewport(dialog, view)();
  assert.equal(values.size, 0);
});
