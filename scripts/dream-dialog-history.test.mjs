import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

/*
 * Owner decision, 2026-12-12: asked 「人物資料や読書室を開いたまま「戻る」を
 * すると、ページごと前のページに戻ってしまいます。資料だけ閉じるように変えますか?」,
 * the owner answered 「1はやって」. A full-screen Dream dialog now takes one
 * history entry of its own, so Back closes only the dialog and a second Back
 * leaves the page. Browser coverage: scripts/verify-dream-dialog-history.mjs.
 */

const compiled = ts.transpileModule(
  readFileSync(
    new URL("../src/components/dream-chapter/dream-dialog-history.ts", import.meta.url),
    "utf8",
  ),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;

/** A fresh module (its entry bookkeeping is module state) over a fake session history. */
function setup() {
  const attributes = new Set();
  const timers = [];
  const entries = [{ href: "/dream-chapter#cast", state: { __TSR_key: "page", __TSR_index: 0 } }];
  let index = 0;
  const subscribers = new Set();
  const rendered = new Set();
  const calls = [];
  const notify = (type) => subscribers.forEach((callback) => callback({ action: { type } }));
  const history = {
    get location() {
      return entries[index];
    },
    push(href, state) {
      calls.push("push");
      entries.splice(index + 1, Infinity, {
        href,
        state: { ...state, __TSR_key: `k${entries.length}`, __TSR_index: index + 1 },
      });
      index += 1;
      notify("PUSH");
    },
    flush() {
      calls.push("flush");
    },
    back() {
      calls.push("back");
      if (index === 0) return;
      index -= 1;
      notify("BACK");
    },
    forward() {
      calls.push("forward");
      if (index === entries.length - 1) return;
      index += 1;
      notify("FORWARD");
    },
    subscribe(callback) {
      subscribers.add(callback);
      return () => subscribers.delete(callback);
    },
  };
  const router = {
    history,
    subscribe(event, callback) {
      assert.equal(event, "onRendered");
      rendered.add(callback);
      return () => rendered.delete(callback);
    },
  };
  const exports = {};
  runInNewContext(compiled, {
    exports,
    window: {},
    Date,
    document: {
      documentElement: {
        setAttribute: (name) => attributes.add(name),
        removeAttribute: (name) => attributes.delete(name),
      },
    },
    setTimeout: (callback) => timers.push(callback) && timers.length,
    clearTimeout: (id) => {
      if (id) timers[id - 1] = null;
    },
  });
  return {
    ...exports,
    router,
    history,
    entries,
    calls,
    attributes,
    get index() {
      return index;
    },
    /** A traversal the reader makes (Back/Forward button, iOS edge swipe). */
    browserBack: () => history.back(),
    browserForward: () => history.forward(),
    runTimers: () => timers.splice(0).forEach((callback) => callback?.()),
    /** The router's onRendered for the entry now current (or a stale one). */
    render: (location = history.location) =>
      [...rendered].forEach((callback) => callback({ toLocation: location })),
  };
}

const ENTRY = "dreamDialogEntry";

test("opening pushes one entry of the same address, before any later step back", () => {
  const ui = setup();
  ui.claimDreamDialogEntry(ui.router);
  assert.deepEqual(ui.calls, ["push", "flush"]);
  assert.equal(ui.entries.length, 2);
  assert.equal(ui.entries[1].href, "/dream-chapter#cast");
  assert.equal(typeof ui.entries[1].state[ENTRY], "string");
  // The router must not throw the frozen page to the hash or the top.
  assert.equal(ui.entries[1].state.__hashScrollIntoViewOptions, false);
  assert.ok(ui.attributes.has("data-dream-dialog-history"));
  ui.render(ui.entries[0]);
  assert.ok(ui.attributes.size, "a render of the page entry (a load already under way) keeps it");
  ui.render();
  assert.equal(ui.attributes.size, 0, "the hold ends once that entry has rendered");
});

test("Back closes only the dialog: release forgets the entry without a second step", () => {
  const ui = setup();
  const release = ui.claimDreamDialogEntry(ui.router);
  ui.browserBack(); // The dialog's own history subscriber closes it, then releases.
  release();
  ui.runTimers();
  assert.equal(ui.index, 0);
  assert.deepEqual(ui.calls, ["push", "flush", "back"], "only the reader's own Back");
});

test("× or Escape steps back over the entry, so the next Back leaves the page", () => {
  const ui = setup();
  const release = ui.claimDreamDialogEntry(ui.router);
  release();
  assert.equal(ui.index, 1, "deferred: a replacing dialog may still claim it");
  ui.runTimers();
  assert.equal(ui.index, 0, "no stray entry remains");
  assert.ok(ui.attributes.has("data-dream-dialog-history"), "the dialog's unlock owns the offset");
  ui.render(ui.entries[1]);
  assert.ok(ui.attributes.size, "a render that lands before the popstate does not end the hold");
  ui.render();
  assert.equal(ui.attributes.size, 0, "the step back's own render ends it");
  release();
  ui.runTimers();
  assert.equal(ui.calls.filter((call) => call === "back").length, 1, "release is idempotent");
});

test("one file replacing another inside the dialog keeps the single entry", () => {
  const ui = setup();
  const first = ui.claimDreamDialogEntry(ui.router);
  first();
  const second = ui.claimDreamDialogEntry(ui.router);
  ui.runTimers();
  assert.equal(ui.entries.length, 2);
  assert.equal(ui.index, 1);
  second();
  ui.runTimers();
  assert.equal(ui.index, 0);
  assert.equal(ui.calls.filter((call) => call === "push").length, 1);
});

test("a link followed from inside the dialog leaves the entry for the watcher to pass over", () => {
  const ui = setup();
  const stop = ui.watchDreamDialogEntries(ui.router);
  const release = ui.claimDreamDialogEntry(ui.router);
  release("navigation");
  ui.runTimers();
  assert.equal(ui.index, 1, "no step back under the link's destination");
  ui.history.push("/dream-chapter#dream-chronicle-event-2", { __TSR_key: "event" });
  ui.calls.length = 0;
  ui.browserBack(); // Onto the dialog's old entry: continue to the page beneath.
  assert.equal(ui.index, 0);
  assert.deepEqual(ui.calls, ["back", "back"]);
  ui.calls.length = 0;
  ui.browserForward(); // From the page beneath: go on to the link's destination.
  assert.equal(ui.index, 2);
  assert.deepEqual(ui.calls, ["forward", "forward"]);
  stop();
});

test("Forward onto an entry Back closed returns to the page, and Back then leaves", () => {
  const ui = setup();
  const stop = ui.watchDreamDialogEntries(ui.router);
  const release = ui.claimDreamDialogEntry(ui.router);
  ui.browserBack();
  release();
  ui.runTimers();
  ui.calls.length = 0;
  ui.browserForward();
  assert.equal(ui.index, 0, "the closed dialog is not a step of its own");
  assert.deepEqual(ui.calls, ["forward", "back"]);
  stop();
});

test("a reload on a dialog's entry steps back to the page once, or a new dialog adopts it", () => {
  const reloaded = setup();
  reloaded.entries.push({
    href: "/dream-chapter#cast",
    state: { __TSR_key: "k1", __TSR_index: 1, [ENTRY]: "before-reload" },
  });
  reloaded.history.forward();
  reloaded.calls.length = 0;
  const stop = reloaded.watchDreamDialogEntries(reloaded.router);
  assert.equal(reloaded.index, 0);
  assert.deepEqual(reloaded.calls, ["back"]);
  stop();

  const adopted = setup();
  adopted.entries.push({
    href: "/dream-chapter#cast",
    state: { __TSR_key: "k1", __TSR_index: 1, [ENTRY]: "before-reload" },
  });
  adopted.history.forward();
  adopted.calls.length = 0;
  const release = adopted.claimDreamDialogEntry(adopted.router);
  assert.deepEqual(adopted.calls, [], "a deep-linked file reopening reuses the entry");
  release();
  adopted.runTimers();
  assert.equal(adopted.index, 0);
});

test("routers without a session history (tests, server) are left alone", () => {
  const ui = setup();
  const release = ui.claimDreamDialogEntry({ history: { subscribe: () => () => {} } });
  release();
  ui.runTimers();
  assert.deepEqual(ui.calls, []);
  assert.equal(typeof ui.watchDreamDialogEntries({ history: {} }), "function");
});
