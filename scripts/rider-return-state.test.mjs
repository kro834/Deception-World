import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { watchShownEntryPops } from "../src/lib/route-initial-hash-scroll.js";
import {
  captureRiderReturn,
  riderNavigationState,
  readRiderReturn,
  retireUnrelatedRiderReturn,
  restoreRiderControl,
  restoreReadingControl,
} from "../src/components/world/rider-return-state.ts";

test("Back and the dossier list link restore only their own World entry", () => {
  class History {
    replaceState(state) {
      this.state = state;
    }
  }
  const history = new History();
  globalThis.window = { History, history };
  const visit = (path, key, index, state = {}) => {
    window.location = new URL(path, "https://world.example");
    history.state = { ...state, __TSR_key: key, __TSR_index: index };
  };
  try {
    visit("/world#riders", "a", 0);
    const ticket = { id: "realm", poster: 2, locked: true, keyboard: true, viewportFraction: 0.6 };
    captureRiderReturn(ticket);
    const original = history.state;
    assert.equal(riderNavigationState("/riders/realm"), undefined, "other links carry no control");
    visit("/riders/realm", "b", 1, riderNavigationState("/riders/realm", undefined, true, true));
    const dossier = history.state;
    visit("/world#riders", "a", 0, original);
    assert.deepEqual(readRiderReturn(), ticket);
    visit("/riders/realm", "b", 1, dossier);
    visit("/world#riders", "a", 0, original);
    assert.deepEqual(readRiderReturn(), ticket);
    visit("/world#records", "a", 0, original);
    assert.equal(readRiderReturn(), null);
    visit("/world#riders", "c", 2, original);
    assert.equal(readRiderReturn(), null);
    visit("/riders/realm", "b", 1, dossier);
    visit("/world#riders-return", "d", 2, riderNavigationState("/world", "riders-return"));
    assert.deepEqual(readRiderReturn(), ticket);
    visit("/world", "pointer", 0);
    captureRiderReturn({ ...ticket, keyboard: false });
    visit("/riders/realm", "pointer-dossier", 1, riderNavigationState("/riders/realm", undefined, false, true));
    visit(
      "/world#riders-return",
      "keyboard-back",
      2,
      riderNavigationState("/world", "riders-return", true),
    );
    assert.equal(readRiderReturn().keyboard, true);
    visit("/world#riders-return", "e", 3);
    assert.equal(readRiderReturn(), null);
    visit("/riders/saga", "f", 4);
    visit("/world#riders-return", "g", 5, riderNavigationState("/world", "riders-return"));
    assert.deepEqual(readRiderReturn(), { id: "saga" });
  } finally {
    delete globalThis.window;
  }
});

test("BFCache resumes the same rider control without replaying the dossier's selection", () => {
  const source = ts.createSourceFile(
    "world-home.tsx",
    readFileSync(new URL("../src/components/world/world-home.tsx", import.meta.url), "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  const home = source.statements.find((node) => node.name?.text === "WorldHome");
  const effect = home.body.statements.find(
    (node) =>
      node.expression?.expression?.text === "useLayoutEffect" &&
      node.getText().includes("restoreRiderControl"),
  );
  const window = new EventTarget();
  const pageShow = (persisted) =>
    window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted }));
  const riderTabRef = { current: 0 };
  const ticket = { id: "realm", poster: 2, locked: true, keyboard: true, viewportFraction: 0.6 };
  const live = {};
  const alignments = [];
  const cleanup = runInNewContext(ts.transpileModule(effect.getText(), {}).outputText, {
    window,
    useLayoutEffect: (apply) => apply(),
    locationHash: "riders-return",
    readRiderReturn: () => ticket,
    RIDERS: [{ id: "saga" }, { id: "realm" }],
    riderTabRef,
    riderSelection: { current: ticket },
    setInitialRiderTab: () => {},
    setRiderTab: (index) => (live.rider = index),
    POSTERS: ["a", "b", "c"],
    cancelPosterShuffle: () => {},
    shuffleRunId: { current: 0 },
    posterRestoring: { current: false },
    goPoster: async (index) => (live.poster = index),
    setPosterFailure: () => {},
    setLocked: (locked) => (live.locked = locked),
    shellRef: { current: { querySelector: () => ({}) } },
    restoreRiderControl: (value) => {
      alignments.push(value);
      return () => {};
    },
  });
  pageShow(false);
  assert.deepEqual(live, { rider: 1, poster: 2, locked: true });
  assert.deepEqual(alignments, [ticket]);
  Object.assign(live, { poster: 0, locked: false });
  pageShow(true);
  assert.deepEqual(alignments, [ticket, ticket], "the same button is monitored again");
  assert.deepEqual(live, { rider: 1, poster: 0, locked: false });
  riderTabRef.current = 0;
  live.rider = 0;
  pageShow(true);
  assert.deepEqual(live, { rider: 0, poster: 0, locked: false });
  assert.equal(alignments.length, 2, "do not refocus the button for a different rider");
  cleanup();
  assert.equal(getEventListeners(window, "pageshow").length, 0);
});

function mountRider(t) {
  const window = new EventTarget();
  class History {
    replaceState(state) {
      this.state = state;
    }
  }
  const history = new History();
  history.state = { __TSR_key: "world", __TSR_index: 3, other: "keep" };
  const document = { activeElement: null, documentElement: { hasAttribute: () => false } };
  const location = new URL("https://world.example/world#riders");
  let next = 0;
  const frames = new Map();
  const timers = new Map();
  const control = {
    isConnected: true,
    closest: () => null,
    top: 500,
    height: 42,
    getBoundingClientRect() {
      return { top: this.top, bottom: this.top + this.height, height: this.height };
    },
    focus: ({ preventScroll }) => {
      assert.equal(preventScroll, true);
      document.activeElement = control;
    },
  };
  Object.assign(window, {
    History,
    history,
    location,
    visualViewport: Object.assign(new EventTarget(), { offsetTop: 10, height: 300 }),
    setTimeout(callback) {
      timers.set(++next, callback);
      return next;
    },
    clearTimeout: (id) => timers.delete(id),
    scrollBy: ({ top: delta }) => {
      control.top -= delta;
    },
  });
  const previous = new Map();
  const globals = {
    window,
    location,
    document,
    requestAnimationFrame: (callback) => {
      frames.set(++next, callback);
      return next;
    },
    cancelAnimationFrame: (id) => frames.delete(id),
  };
  for (const [name, value] of Object.entries(globals)) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, configurable: true });
  }
  t.after(() => {
    for (const [name, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  });
  const selection = { id: "realm", poster: 2, locked: true };
  const ticket = { ...selection, keyboard: true, viewportFraction: 0.6 };
  captureRiderReturn(ticket);
  const restore = () => restoreRiderControl(readRiderReturn(), control, () => ({ ...selection }));
  const runFrame = () => {
    const [id, run] = [...frames][0];
    frames.delete(id);
    run();
  };
  const hide = (persisted = true) =>
    window.dispatchEvent(Object.assign(new Event("pagehide"), { persisted }));
  return { window, history, document, control, frames, timers, selection, ticket, restore, runFrame, hide };
}

test("an early read cancels the old rider coordinates but keeps the selection and future returns", (t) => {
  const { window, control, ticket, selection, restore, frames, timers, document, runFrame, hide } = mountRider(t);
  // The head script confirmed a gesture and a real scroll on this reload.
  window.__dwTakeInitialHashScroll = () => window.location.href;
  let notify;
  const stop = watchShownEntryPops({
    location: { href: "/world#riders", hash: "#riders", state: window.history.state },
    subscribe(fn) { notify = fn; return () => {}; },
  });
  const done = restore();
  assert.deepEqual(readRiderReturn(), selection);
  assert.equal(frames.size + timers.size, 0);
  assert.equal(document.activeElement, null);
  hide(false);
  assert.deepEqual(readRiderReturn(), selection);
  done();
  // A later deliberate visit to the very same file still returns to its button.
  captureRiderReturn(ticket);
  notify({ action: { type: "PUSH" }, location: { href: "/riders/realm", hash: "", state: { __TSR_key: "file" } } });
  notify({ action: { type: "BACK" }, location: { href: "/world#riders", hash: "#riders", state: window.history.state } });
  const again = restore();
  runFrame();
  assert.equal(control.top, 190);
  assert.equal(document.activeElement, control);
  again();
  stop();
});

test("returning to a rider follows the layout underneath its entrance animation", (t) => {
  const { window, control, frames, restore, runFrame } = mountRider(t);
  const copy = { animationName: "riderCopyIn", transform: "matrix(1, 0, 0, 1, 0, 14)" };
  control.closest = (selector) => selector === ".rider-copy-block" ? copy : null;
  window.getComputedStyle = (node) => node;
  window.DOMMatrixReadOnly = class {
    constructor(transform) {
      this.m42 = Number(transform.slice(7, -1).split(",")[5]);
    }
  };
  // An entrance can last longer than the return timers on a busy renderer.
  control.top = 190 + 14;
  const stop = restore();
  runFrame();
  assert.equal(control.top, 204, "the button will finish exactly at its saved position");
  copy.transform = "matrix(1, 0, 0, 1, 0, 5.25)";
  control.top = 190 + 5.25 + 50;
  window.dispatchEvent(new Event("resize"));
  runFrame();
  assert.equal(control.top, 195.25, "correct only the real layout change");
  copy.animationName = "none";
  window.dispatchEvent(new Event("resize"));
  runFrame();
  assert.equal(control.top, 190, "other styles keep their normal geometry");
  stop();
  assert.equal(frames.size, 0);
});

test("rotated viewport restores until input, then leaving the document respects the new reading position", (t) => {
  const { window, history, document, control, frames, timers, selection, ticket, restore, runFrame, hide } =
    mountRider(t);
  const stop = restore();
  runFrame();
  assert.equal(control.top, 190);
  assert.equal(document.activeElement, control);
  assert.equal(frames.size, 0, "an idle page schedules no alignment frame");
  window.dispatchEvent(new Event("resize"));
  assert.equal(frames.size, 1);
  window.dispatchEvent(new Event("wheel"));
  assert.equal(timers.size, 0);
  assert.equal(frames.size, 0);
  control.top = 2000;
  assert.deepEqual(readRiderReturn(), ticket, "input alone does not discard the return");
  hide(false);
  assert.deepEqual(readRiderReturn(), selection, "Back from another document keeps the latest Y");
  assert.equal(history.state.__TSR_key, "world");
  assert.equal(history.state.other, "keep");
  stop();
});

for (const persisted of [true, false]) {
  test(`visible rider keeps the latest position and focus on ${persisted ? "BFCache" : "cold Back"}`, (t) => {
    const { window, control, document, selection, restore, runFrame, hide } = mountRider(t);
    const stop = restore();
    runFrame();
    window.dispatchEvent(new Event("wheel"));
    control.top -= 120;
    Object.assign(selection, { poster: 0, locked: false });
    hide(persisted);
    stop();
    assert.deepEqual(readRiderReturn(), { ...selection, keyboard: true, viewportFraction: 0.2 });
    document.activeElement = null;
    const resume = restore();
    runFrame();
    assert.equal(control.top, 70);
    assert.equal(document.activeElement, control);

    const other = {};
    document.activeElement = other;
    control.top += 30;
    hide(persisted);
    resume();
    const again = restore();
    runFrame();
    assert.equal(control.top, 100);
    assert.equal(document.activeElement, other, "the previous keyboard opener cannot steal focus");
    document.activeElement = control;
    hide(persisted);
    assert.equal(readRiderReturn().keyboard, true, "returning focus to the button is remembered");
    again();
  });
}

test("a changed rider keeps the visible selection without rearming an old position", (t) => {
  const { control, selection, restore, frames, hide } = mountRider(t);
  control.top = 190;
  const stop = restore();
  Object.assign(selection, { id: "saga", poster: 0, locked: false });
  hide();
  stop();
  assert.deepEqual(readRiderReturn(), selection);
  const again = restore();
  assert.equal(frames.size, 0);
  selection.id = "realm";
  hide(false);
  again();
  assert.deepEqual(readRiderReturn(), selection, "selection-only returns never acquire a position");
});

test("even a partly visible button keeps its exact location in the visual viewport", (t) => {
  const { window, control, ticket, selection, restore, runFrame, hide } = mountRider(t);
  // The visual viewport spans [10, 310].
  for (const [position, visible] of [[-33, false], [-31, true], [309, true], [310, false]]) {
    control.top = position;
    captureRiderReturn(ticket);
    const stop = restore();
    hide();
    stop();
    if (!visible) {
      assert.deepEqual(readRiderReturn(), selection);
      continue;
    }
    assert.equal(readRiderReturn().viewportFraction, (position - 10) / 300);
    // On a cold return the router may not have restored the saved Y yet.
    control.top = 200;
    const resume = restore();
    runFrame();
    assert.ok(Math.abs(control.top - position) < 1);
    window.visualViewport.height = 500;
    window.dispatchEvent(new Event("resize"));
    runFrame();
    assert.ok(control.top >= 10 && control.top + control.height <= 510, "rotate into view");
    resume();
    window.visualViewport.height = 300;
    retireUnrelatedRiderReturn("/managers/rex-loi");
    assert.deepEqual(readRiderReturn(), selection);
  }
});

test("only a measured control on the original mounted entry can update its ticket", (t) => {
  const { window, history, control, ticket, restore, hide } = mountRider(t);
  const href = window.location.href;
  for (const invalidate of [
    () => (window.visualViewport.height = 0),
    () => (window.visualViewport.offsetTop = NaN),
    () => (control.height = 0),
    () => (control.isConnected = false),
    () => (history.state = { ...history.state, __TSR_key: "other" }),
    () => (window.location.hash = "riders-return"),
  ]) {
    const stop = restore();
    invalidate();
    hide();
    window.location.href = href;
    assert.deepEqual(readRiderReturn(), ticket);
    window.visualViewport.height = 300;
    window.visualViewport.offsetTop = 10;
    control.height = 42;
    control.isConnected = true;
    stop();
  }
  restore()();
  hide();
  assert.deepEqual(readRiderReturn(), ticket, "an unmounted reader no longer observes pagehide");
});

test("a direct jump between two /world#riders entries stops the earlier return", (t) => {
  const { window, history, document, control, frames, timers, restore, runFrame } = mountRider(t);
  const stopEarlier = restore();
  history.state = { __TSR_key: "earlier" };
  window.dispatchEvent(new Event("popstate"));
  control.top = 1200;
  window.dispatchEvent(new Event("scroll"));
  runFrame();
  assert.equal(control.top, 1200);
  assert.equal(document.activeElement, null);
  assert.equal(timers.size, 0);
  window.dispatchEvent(new Event("resize"));
  assert.equal(frames.size, 0, "the previous entry cannot resume aligning");
  stopEarlier();
  assert.equal(getEventListeners(window, "pagehide").length, 0);
  assert.equal(getEventListeners(window, "wheel").length, 0);
});

test("a delayed hashchange for the restored cast entry keeps the opener, another hash releases it", (t) => {
  const { window, document, control, ticket, frames, timers, runFrame } = mountRider(t);
  window.location.hash = "cast-roster";
  const stop = restoreReadingControl(ticket, control);
  const changed = (oldURL) =>
    window.dispatchEvent(
      Object.assign(new Event("hashchange"), { oldURL, newURL: window.location.href }),
    );
  changed("https://world.example/managers/shuza?from=cast-roster");
  assert.equal(frames.size, 1, "Back's own hashchange does not cancel the first alignment");
  runFrame();
  assert.equal(control.top, 190);
  assert.equal(document.activeElement, control);
  const previous = window.location.href;
  window.location.hash = "story";
  changed(previous);
  assert.equal(timers.size, 0);
  window.dispatchEvent(new Event("resize"));
  assert.equal(frames.size, 0);
  stop();
});
