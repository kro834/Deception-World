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
function setup({ delayBack = false } = {}) {
  const attributes = new Set();
  const timers = [];
  const frames = [];
  const body = { name: "body" };
  const entries = [{ href: "/dream-chapter#cast", state: { __TSR_key: "page", __TSR_index: 0 } }];
  let index = 0;
  let now = 0;
  let pendingBack;
  const subscribers = new Set();
  const rendered = new Set();
  const calls = [];
  // Traversals asked for and not landed yet, once `ui.hold()` is called.
  let flight;
  const traverse = (go) => (flight ? flight.push(go) : go());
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
      const complete = () => {
        if (index === 0) return;
        index -= 1;
        notify("BACK");
      };
      if (delayBack) pendingBack = complete;
      else traverse(complete);
    },
    forward() {
      calls.push("forward");
      traverse(() => {
        if (index === entries.length - 1) return;
        index += 1;
        notify("FORWARD");
      });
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
  const document = { body, activeElement: body };
  const listeners = new Map();
  const window = {
    addEventListener(name, listener) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(listener);
    },
    removeEventListener(name, listener) {
      const group = listeners.get(name);
      group?.delete(listener);
      if (!group?.size) listeners.delete(name);
    },
  };
  const input = (type, target = body) => {
    for (const listener of listeners.get(type) ?? []) listener({ type, target });
  };
  runInNewContext(compiled, {
    exports,
    window,
    Date,
    URLSearchParams,
    requestAnimationFrame: (callback) => frames.push(callback),
    cancelAnimationFrame: (id) => { frames[id - 1] = null; },
    document: Object.assign(document, {
      documentElement: {
        setAttribute: (name) => attributes.add(name),
        removeAttribute: (name) => attributes.delete(name),
      },
    }),
    setTimeout: (callback, delay) => timers.push({ callback, at: now + delay }) && timers.length,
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
    window,
    input,
    get inputListeners() { return listeners.size; },
    get index() {
      return index;
    },
    /** From here a traversal lands only when the browser gets to it. */
    hold: () => (flight = []),
    land: () => flight.shift()?.(),
    /** A traversal the reader makes (Back/Forward button, iOS edge swipe). */
    browserBack: () => history.back(),
    browserForward: () => history.forward(),
    runTimers(ms = 0) {
      now += ms;
      timers.forEach((timer, id) => {
        if (!timer || timer.at > now) return;
        timers[id] = null;
        timer.callback();
      });
    },
    finishBack: () => pendingBack(),
    get subscriptions() {
      return subscribers.size + rendered.size;
    },
    runFrames: () => frames.splice(0).forEach((callback) => callback?.()),
    document,
    /** The card or button a dialog was opened from. */
    opener(isConnected = true) {
      const element = {
        isConnected,
        focus(options) {
          assert.equal(options?.preventScroll, true, "the page stays where the reader left it");
          document.activeElement = element;
          input("focusin", element);
        },
      };
      return element;
    },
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

/* 2026-12-17: each dialog leaves focus alone when history closes it, a rule
   from when Back left the page. Back then dropped a keyboard's place at the top
   of a 50,000 px page, where × and Escape return it to the opener. */
test("Back onto the page beneath gives the keyboard its opener back", () => {
  const ui = setup();
  const opener = ui.opener();
  const release = ui.claimDreamDialogEntry(ui.router, opener);
  ui.render();
  ui.browserBack();
  release();
  ui.runTimers();
  assert.equal(ui.document.activeElement, ui.document.body, "after the dossier's own blur");
  // Automatic return to the old trigger followed by the dossier's blur is
  // not a later selection. Body alone gives no evidence of another action.
  opener.focus({ preventScroll: true });
  ui.document.activeElement = ui.document.body;
  ui.input("focusin", ui.document.body);
  ui.runFrames();
  assert.equal(ui.document.activeElement, opener);
  assert.equal(ui.inputListeners, 0);
  assert.equal(ui.subscriptions, 0);
});

for (const moment of ["after Back", "after release", "before paint"]) {
  test(`a new launcher selected ${moment} keeps its place while disabled`, () => {
    const ui = setup();
    const previous = ui.opener();
    const launch = ui.opener();
    const release = ui.claimDreamDialogEntry(ui.router, previous);
    ui.render();
    const active = [];
    const cancelOnOtherButton = ({ target }) => { if (target !== launch) active.push(false); };
    const choose = () => {
      ui.input("pointerdown", launch);
      launch.focus({ preventScroll: true });
      ui.input("click", launch);
      active.push(true);
      // The room disables its button for the pending import. A focusin on
      // another control would now cancel it even though body owns focus.
      ui.document.activeElement = ui.document.body;
      ui.window.addEventListener("focusin", cancelOnOtherButton);
    };
    ui.browserBack();
    if (moment === "after Back") choose();
    release();
    if (moment === "after release") choose();
    ui.runTimers();
    if (moment === "before paint") choose();
    ui.runFrames();
    ui.window.removeEventListener("focusin", cancelOnOtherButton);
    assert.deepEqual(active, [true]);
    assert.equal(ui.document.activeElement, ui.document.body);
    assert.equal(ui.inputListeners, 0);
    assert.equal(ui.subscriptions, 0);
  });
}

test("Back's queued focus yields to single gestures, a different target or a newer history entry", () => {
  for (const action of ["click", "keydown", "pointerdown", "focusin", "pagehide", "other-entry"]) {
    const ui = setup();
    const release = ui.claimDreamDialogEntry(ui.router, ui.opener());
    ui.render();
    ui.browserBack();
    release();
    ui.runTimers();
    if (action === "other-entry") ui.history.push(ui.history.location.href, {});
    else ui.input(action, ui.opener());
    ui.runFrames();
    assert.equal(ui.document.activeElement, ui.document.body, action);
    assert.equal(ui.inputListeners, 0, action);
    assert.equal(ui.subscriptions, 0, action);
  }
});

test("focus is not handed back where the reader has gone on", () => {
  // A pointer opened the dossier; the card has gone; something else has focus.
  for (const change of ["pointer", "gone", "taken"]) {
    const ui = setup();
    const opener = change === "pointer" ? null : ui.opener(change !== "gone");
    const elsewhere = {};
    const release = ui.claimDreamDialogEntry(ui.router, opener);
    ui.browserBack();
    release();
    ui.runTimers();
    if (change === "taken") ui.document.activeElement = elsewhere;
    ui.runFrames();
    assert.equal(ui.document.activeElement, change === "taken" ? elsewhere : ui.document.body);
  }
  // The history menu went past the page beneath, or the dialog's own × closed it.
  for (const leave of ["jump", "close"]) {
    const ui = setup();
    const release = ui.claimDreamDialogEntry(ui.router, ui.opener());
    if (leave === "jump") {
      ui.entries[0] = { href: "/world", state: { __TSR_key: "other", __TSR_index: 0 } };
      ui.browserBack();
    }
    release();
    ui.runTimers();
    ui.runFrames();
    assert.equal(ui.document.activeElement, ui.document.body, leave);
  }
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

function closingReader({ retain = true, restored = true } = {}) {
  const ui = setup({ delayBack: true });
  ui.entries[0].href = "/dream-chapter#dream-research-notes";
  const source = ui.opener();
  const close = ui.claimDreamDialogEntry(ui.router, source);
  ui.render();
  // Reading-room cleanup releases the entry, then immediately focuses the
  // exact quote button. Its deferred history.back() can arrive much later.
  close(retain ? "retain-focus" : undefined);
  if (restored) source.focus({ preventScroll: true });
  return { ui, source };
}

test("WebKit dropping the quote button just before popstate is repaired on the matching return", () => {
  const { ui, source } = closingReader();
  ui.runTimers();
  assert.equal(ui.document.activeElement, source);
  ui.document.activeElement = ui.document.body;
  ui.input("focusout", source);
  ui.finishBack();
  assert.equal(ui.document.activeElement, source, "restore on arrival, before a later render or frame");
  ui.render();
  assert.equal(ui.inputListeners, 0);
  assert.equal(ui.subscriptions, 0);
  assert.deepEqual(ui.calls, ["push", "flush", "back"]);
});

test("a closing reader lets subsequent input, focus and a new destination win", () => {
  for (const timing of ["before-step", "in-flight"]) {
    for (const action of ["pointerdown", "keydown", "wheel", "touchstart", "click", "focusin", "pagehide"]) {
      const { ui } = closingReader();
      if (timing === "in-flight") ui.runTimers();
      const next = ui.opener();
      if (action === "focusin") next.focus({ preventScroll: true });
      else ui.input(action, next);
      // Disabling a new launcher while it loads leaves body focused too.
      ui.document.activeElement = ui.document.body;
      if (timing === "before-step") ui.runTimers();
      ui.finishBack();
      ui.render();
      ui.runFrames();
      assert.equal(ui.document.activeElement, ui.document.body, timing + " " + action);
      assert.equal(ui.inputListeners, 0);
      assert.equal(ui.subscriptions, 0);
    }
  }
  for (const change of ["other-key", "other-url", "gone", "not-restored", "ordinary-close"]) {
    const { ui, source } = closingReader({
      restored: change !== "not-restored",
      retain: change !== "ordinary-close",
    });
    ui.runTimers();
    if (change === "other-key") ui.entries[0].state.__TSR_key = "other";
    if (change === "other-url") ui.entries[0].href = "/dream-chapter#posters";
    if (change === "gone") source.isConnected = false;
    ui.document.activeElement = ui.document.body;
    ui.finishBack();
    ui.render();
    ui.runFrames();
    assert.equal(ui.document.activeElement, ui.document.body, change);
    assert.equal(ui.inputListeners, 0);
    assert.equal(ui.subscriptions, 0);
  }
});

test("an abandoned reader return cannot take focus when the browser eventually arrives", async () => {
  const { ui } = closingReader();
  ui.runTimers();
  const returning = ui.readDreamDialogReturn(ui.router);
  ui.runTimers(5000);
  assert.equal(await returning.ready, false);
  assert.equal(ui.inputListeners, 0);
  assert.equal(ui.subscriptions, 0);
  ui.document.activeElement = ui.document.body;
  ui.finishBack();
  assert.equal(ui.document.activeElement, ui.document.body);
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

test("switching dossiers or reopening after Back retires the old focus handler", () => {
  for (const timing of ["switch", "before-timer", "before-frame"]) {
    const ui = setup();
    const first = ui.claimDreamDialogEntry(ui.router, ui.opener());
    ui.render();
    if (timing !== "switch") ui.browserBack();
    first();
    if (timing === "before-frame") ui.runTimers();
    const opener = ui.opener();
    const second = ui.claimDreamDialogEntry(ui.router, opener);
    ui.render();
    ui.runTimers();
    ui.runFrames();
    assert.equal(ui.document.activeElement, ui.document.body, timing);
    assert.equal(ui.inputListeners, 0);
    ui.browserBack();
    second();
    ui.runTimers();
    ui.runFrames();
    assert.equal(ui.document.activeElement, opener, timing);
    assert.equal(ui.inputListeners, 0);
    assert.equal(ui.subscriptions, 0);
  }
});

test("a same-fragment link registers its return immediately but waits for alignment to step Back", async () => {
  const ui = setup({ delayBack: true });
  ui.entries[0].href = "/dream-chapter#relations";
  const close = ui.claimDreamDialogEntry(ui.router);
  ui.render();
  close("revisit");
  // A launcher can start before the same-fragment scroll's first frame.
  const returning = ui.readDreamDialogReturn(ui.router);
  assert.ok(returning);
  ui.runTimers();
  assert.deepEqual(ui.calls, ["push", "flush"], "a fast popstate would cancel the queued jump");
  ui.runFrames();
  ui.runTimers();
  assert.deepEqual(ui.calls, ["push", "flush", "back"]);
  ui.finishBack();
  assert.ok(returning.matches(ui.history.location));
  ui.render();
  assert.equal(await returning.ready, true);
  assert.equal(ui.subscriptions, 0);
  ui.claimDreamDialogEntry(ui.router);
  assert.equal(ui.index, 1, "a new room now owns its own entry");
});

test("a same-fragment close yields to an earlier Back or a replacement claim", () => {
  for (const action of ["back", "claim"]) {
    const ui = setup();
    const close = ui.claimDreamDialogEntry(ui.router, ui.opener());
    ui.render();
    close("revisit");
    if (action === "back") ui.browserBack();
    else ui.claimDreamDialogEntry(ui.router);
    ui.runFrames();
    ui.runTimers();
    ui.runFrames();
    assert.equal(ui.index, action === "back" ? 0 : 1);
    assert.equal(ui.calls.filter((call) => call === "back").length, action === "back" ? 1 : 0);
    assert.equal(ui.document.activeElement, ui.document.body, "the old card does not take focus");
  }
});

test("immediate re-entry waits only for the closing dialog's own history return", async () => {
  const ui = setup();
  const release = ui.claimDreamDialogEntry(ui.router);
  ui.render();
  release();
  const returning = ui.readDreamDialogReturn(ui.router);
  assert.ok(returning, "the close is visible even before the browser gets Back");
  assert.equal(ui.readDreamDialogReturn({ history: ui.history }), null);
  assert.equal(returning.matches(ui.entries[0]), true);
  assert.equal(returning.matches(ui.entries[1]), false);
  assert.equal(returning.matches({ ...ui.entries[0], href: "/dream-chapter#cases" }), false);
  assert.equal(returning.matches({ ...ui.entries[0], state: { __TSR_index: 0, __TSR_key: "other" } }), false);

  let finished = false;
  returning.ready.then(() => { finished = true; });
  ui.runTimers();
  ui.render(ui.entries[1]);
  await Promise.resolve();
  assert.equal(finished, false, "a render of the closing entry cannot authorize reopening");
  ui.render();
  await returning.ready;
  assert.equal(ui.readDreamDialogReturn(ui.router), null);
  ui.claimDreamDialogEntry(ui.router);
  assert.deepEqual(ui.calls, ["push", "flush", "back", "push", "flush"]);
  assert.equal(ui.index, 1, "reopening takes one new history entry above the original page");
});

for (const delay of [70, 1100]) {
  test(`re-entry follows the exact rendered return even if Back takes ${delay} ms`, async () => {
    const ui = setup({ delayBack: true });
    const release = ui.claimDreamDialogEntry(ui.router);
    ui.render();
    release();
    ui.runTimers();
    const returning = ui.readDreamDialogReturn(ui.router);
    let ready;
    returning.ready.then((value) => { ready = value; });
    ui.runTimers(delay);
    await Promise.resolve();
    assert.equal(ready, undefined);
    assert.equal(ui.attributes.has("data-dream-dialog-history"), delay < 1000);
    ui.finishBack();
    await Promise.resolve();
    assert.equal(ready, undefined, "arrival alone still needs the right render");
    ui.render();
    assert.equal(await returning.ready, true);
    assert.equal(ui.subscriptions, 0);
  });
}

test("a rendered return may re-encode the search only on the exact page entry", async () => {
  const ui = setup({ delayBack: true });
  const page = ui.entries[0];
  page.href = "/dream-chapter?q=share%20modal&from=%2fworld#cast";
  const rendered = "/dream-chapter?q=share+modal&from=%2Fworld#cast";
  const release = ui.claimDreamDialogEntry(ui.router);
  ui.render();
  release();
  ui.runTimers();
  const returning = ui.readDreamDialogReturn(ui.router);
  let ready;
  returning.ready.then((value) => { ready = value; });
  assert.equal(returning.matches({ ...page, href: rendered }), false, "the live history URL stays exact");
  ui.render({ ...page, href: rendered });
  await Promise.resolve();
  assert.equal(ready, undefined, "a render before Back is not enough");
  ui.finishBack();
  for (const href of [
    rendered.replace("/dream-chapter", "/world"),
    rendered.replace("share+modal", "share%2Bmodal"),
    rendered.replace("from=%2Fworld", "from=%2Fother"),
    rendered.replace("#cast", "&q=another#cast"),
    rendered.replace("#cast", "#cases"),
    rendered.replace("#cast", "#cast#another"),
  ]) {
    ui.render({ ...page, href });
    await Promise.resolve();
    assert.equal(ready, undefined, href);
  }
  for (const change of [{ __TSR_key: "other" }, { __TSR_index: 3 }, { [ENTRY]: "stale" }]) {
    ui.render({ href: rendered, state: { ...page.state, ...change } });
    await Promise.resolve();
    assert.equal(ready, undefined, "rendered state must identify the page beneath the dialog");
  }
  ui.render({ ...page, href: rendered });
  await Promise.resolve();
  assert.equal(ready, true, "equivalent query encoding must not wait for the timeout");
  assert.equal(ui.subscriptions, 0);
});

test("expired re-entry releases listeners and refuses to reopen on the obsolete entry", async () => {
  const ui = setup({ delayBack: true });
  const release = ui.claimDreamDialogEntry(ui.router);
  ui.render();
  release();
  ui.runTimers();
  const returning = ui.readDreamDialogReturn(ui.router);
  ui.runTimers(5000);
  assert.equal(await returning.ready, false);
  assert.equal(ui.subscriptions, 0);
  assert.equal(await ui.readDreamDialogReturn(ui.router).ready, false);
  ui.finishBack();
  assert.equal(ui.readDreamDialogReturn(ui.router), null);
  ui.claimDreamDialogEntry(ui.router);
  assert.equal(ui.index, 1, "the normal opener is available after arrival");
});

test("re-entry refuses navigation to another URL or another entry for the same URL", async () => {
  for (const [href, key] of [["/world", "page"], ["/dream-chapter#cast", "other"]]) {
    const ui = setup({ delayBack: true });
    const release = ui.claimDreamDialogEntry(ui.router);
    ui.render();
    release();
    ui.runTimers();
    const returning = ui.readDreamDialogReturn(ui.router);
    ui.entries[0].href = href;
    ui.entries[0].state.__TSR_key = key;
    ui.finishBack();
    ui.render();
    assert.equal(await returning.ready, false);
    assert.equal(ui.readDreamDialogReturn(ui.router), null);
  }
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

/* 2026-12-17: a Back pressed straight after a link inside a dossier. The page it
   left is still shown and steps off the dialog's entry; that step takes its time,
   the page mounts again on the same entry, and stepped once more: out of the site. */
test("one Back is one step, however late it lands", () => {
  const ui = setup();
  let stop = ui.watchDreamDialogEntries(ui.router);
  const release = ui.claimDreamDialogEntry(ui.router);
  release("navigation");
  ui.history.push("/characters/yoake-mamori", {});
  ui.calls.length = 0;
  ui.hold();
  ui.browserBack();
  ui.land();
  assert.equal(ui.index, 1, "on the dialog's own entry");
  assert.deepEqual(ui.calls, ["back", "back"], "the reader's, and the watcher's step off it");
  stop();
  stop = ui.watchDreamDialogEntries(ui.router);
  assert.equal(ui.calls.length, 2, "mounting again asks for nothing more");
  ui.land();
  assert.equal(ui.index, 0, "the page the dossier was opened from");
  // Landed: the next arrival on such an entry is stepped off again.
  ui.browserForward();
  ui.land();
  assert.equal(ui.calls.length, 4);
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
