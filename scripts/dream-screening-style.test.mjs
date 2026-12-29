import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

const code = ts.transpileModule(
  readFileSync(
    new URL("../src/components/dream-chapter/dream-screening-style.ts", import.meta.url),
    "utf8",
  ),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } },
).outputText;

test("the screening trigger waits for hydration and CSS without hiding the programme", () => {
  const launcher = readFileSync(
    new URL("../src/components/dream-chapter/dream-screening-launcher.tsx", import.meta.url),
    "utf8",
  );
  const room = readFileSync(
    new URL("../src/components/dream-chapter/dream-screening-room.tsx", import.meta.url),
    "utf8",
  );
  assert.match(launcher, /disabled=\{!hydrated \|\| loading\}/);
  assert.match(launcher, /await Promise\.all\([\s\S]*prepareScreeningStyle\(\)/);
  assert.doesNotMatch(room, /<link|precedence=/);
  assert.ok(
    room.indexOf("acquireViewportScrollLock({ freezeBody: true })") <
      room.indexOf("dialog.showModal()"),
  );
});

function setup() {
  const links = [];
  const timers = new Map();
  let next = 0;
  const context = {
    exports: {},
    require: () => ({ default: "/assets/screening.css" }),
    document: {
      createElement: () => ({
        dataset: {},
        remove() {
          this.removed = true;
        },
      }),
      head: { append: (link) => links.push(link) },
    },
    window: {
      setTimeout: (fn) => {
        timers.set(++next, fn);
        return next;
      },
      clearTimeout: (id) => timers.delete(id),
    },
  };
  runInNewContext(code, context);
  return { prepare: context.exports.prepareScreeningStyle, links, timers };
}

test("screening styles are requested explicitly once and settle before opening", async () => {
  const h = setup();
  assert.equal(h.links.length, 0);
  const pending = h.prepare();
  assert.equal(h.prepare(), pending);
  assert.equal(h.links.length, 1);
  assert.equal(h.links[0].rel, "stylesheet");
  assert.equal(h.links[0].href, "/assets/screening.css");
  h.links[0].onload();
  await pending;
  assert.equal(h.prepare(), pending);
  assert.equal(h.timers.size, 0);
  assert.equal(h.links[0].onload, null);
  assert.equal(h.links[0].onerror, null);
});

for (const failure of ["error", "timeout"]) {
  test(`screening style ${failure} releases its listener/timer and permits retry`, async () => {
    const h = setup();
    const pending = h.prepare();
    const rejected = assert.rejects(pending, /unavailable/);
    if (failure === "error") h.links[0].onerror();
    else [...h.timers.values()][0]();
    await rejected;
    assert.equal(h.links[0].removed, true);
    assert.equal(h.links[0].onload, null);
    assert.equal(h.links[0].onerror, null);
    assert.equal(h.timers.size, 0);
    const retry = h.prepare();
    assert.equal(h.links.length, 2);
    h.links[1].onload();
    await retry;
  });
}

const launcherCode = ts.transpileModule(
  readFileSync(
    new URL("../src/components/dream-chapter/dream-screening-launcher.tsx", import.meta.url),
    "utf8",
  ),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  },
).outputText;

// Exercise the actual launcher with the stylesheet above and controlled renders
// of the still-interactive programme. The room itself is a lazy boundary.
function mountLauncher(initiallyVisible = true, stageBox) {
  const style = setup();
  const keys = new EventTarget();
  const active = [];
  const slots = [];
  let cursor;
  let history;
  let returning = null;
  let changed;
  const router = {
    history: {
      location: { href: "/dream-chapter#posters" },
      subscribe(callback) {
        history = callback;
        return () => { history = null; };
      },
    },
  };
  const hooks = {
    useCallback: (fn) => fn,
    useRef: (current) => (slots[cursor++] ??= { current }),
    useState(initial) {
      const slot = (slots[cursor++] ??= { value: initial });
      return [slot.value, (update) => {
        const next = typeof update === "function" ? update(slot.value) : update;
        if (slot.value !== next) changed = true;
        slot.value = next;
      }];
    },
    useEffect(effect, deps) {
      const slot = (slots[cursor++] ??= {});
      if (slot.deps && deps.every((dep, i) => slot.deps[i] === dep)) return;
      slot.deps = deps;
      slot.cleanup?.();
      slot.cleanup = effect();
    },
  };
  const jsx = (type, props) => ({ type, props });
  const modules = {
    react: { ...hooks, useLayoutEffect: hooks.useEffect },
    "react/jsx-runtime": { jsx, jsxs: jsx },
    "react-dom": { createPortal: (node) => node },
    "@tanstack/react-router": { useRouter: () => router },
    "./dream-screening-style": { prepareScreeningStyle: style.prepare },
    "./dream-dialog-history": { readDreamDialogReturn: () => returning },
    "@/lib/chunk-retry.js": { keepRetriedImport: () => async () => ({ DreamScreeningRoom: () => null }) },
  };
  const context = { exports: {}, document: { body: {} }, AbortController, window: keys, require: (id) => modules[id] };
  runInNewContext(launcherCode, context);
  const onActiveChange = (value) => active.push(value);
  function render(index = 0, selecting = false, interrupted = false, stageVisible = initiallyVisible) {
    let tree;
    let passes = 0;
    do {
      assert.ok(++passes <= 8, "launcher must reach a stable state");
      cursor = 0;
      changed = false;
      tree = context.exports.DreamScreeningLauncher({
        index, selecting, interrupted, stageVisible, onActiveChange, onSelection() {},
      });
    } while (changed);
    const [button, error, room] = tree.props.children;
    return { button: button.props, error, room: room?.props };
  }
  const trigger = render().button;
  if (stageBox) {
    const stage = { getBoundingClientRect: () => stageBox };
    trigger.ref.current = { closest: (selector) => selector === ".dream-poster-stage" ? stage : null };
    keys.innerHeight = 844;
  }
  trigger.onClick();
  assert.equal(render().button.disabled, true);
  return {
    render,
    active,
    settle: async (outcome = "onload") => {
      style.links.at(-1)[outcome]();
      await new Promise((resolve) => setImmediate(resolve));
    },
    // The room and stylesheet are now cached. Hold the old room's Back
    // separately from its onRendered, just like the dialog history helper.
    reopen(index = 0, alreadyArrived = false) {
      render(index).room.onClose(index);
      const { promise, resolve } = Promise.withResolvers();
      const page = { href: router.history.location.href, state: { __TSR_key: "page" } };
      if (alreadyArrived) router.history.location = page;
      returning = { ready: promise, matches: (location) => location === page };
      render(index).button.onClick();
      render(index);
      return {
        arrive(type = "BACK", location = page) {
          router.history.location = location;
          history({ action: { type }, location });
        },
        async finish(accepted = true) {
          returning = null;
          resolve(accepted);
          await new Promise((done) => setImmediate(done));
        },
      };
    },
    keydown: (event) => keys.dispatchEvent(event),
    scroll: () => keys.dispatchEvent(new Event("scroll")),
    cancel(type) {
      if (type === "Escape") keys.dispatchEvent(Object.assign(new Event("keydown"), { key: type }));
      else history({ action: { type } });
    },
    unmount: () => slots.forEach((slot) => slot.cleanup?.()),
  };
}

test("a new programme choice wins whether the stylesheet or the picture arrives first", async () => {
  for (const cssFirst of [true, false]) {
    const h = mountLauncher();
    assert.equal(h.render(0, true).room, undefined);
    if (!cssFirst) assert.equal(h.render(4).room, undefined);
    await h.settle();
    if (cssFirst) assert.equal(h.render(0, true).room, undefined);
    assert.equal(h.render(4).room.initialIndex, 4);
    assert.equal(h.render(13).room.initialIndex, 4, "freeze the choice once the room opens");
    assert.deepEqual(h.active, [true]);
    h.unmount();
  }
});

test("Escape and browser history cancel both stylesheet and picture waits", async () => {
  for (const action of ["Escape", "BACK", "FORWARD", "GO"]) {
    for (const cssFirst of [true, false]) {
      const h = mountLauncher();
      if (cssFirst) await h.settle();
      assert.equal(h.render(0, true).room, undefined);
      h.cancel(action);
      if (!cssFirst) await h.settle();
      assert.equal(h.render(4).room, undefined);
      assert.equal(h.render(4).button.disabled, false);
      assert.deepEqual(h.active, [true, false]);
      h.unmount();
    }
  }
});

test("an abandoned opening ignores a late error and a current failure permits retry", async () => {
  const stale = mountLauncher();
  stale.unmount();
  await stale.settle("onerror");
  assert.deepEqual(stale.active, [true]);
  const h = mountLauncher();
  await h.settle("onerror");
  const failed = h.render(4);
  assert.ok(failed.error);
  assert.equal(failed.button.disabled, false);
  failed.button.onClick();
  await h.settle();
  assert.equal(h.render(4).room.initialIndex, 4);
  assert.deepEqual(h.active, [true, false, true]);
  h.unmount();
});

test("a failed programme choice cancels only the opening, before or after CSS", async () => {
  for (const cssFirst of [true, false]) {
    const h = mountLauncher();
    if (cssFirst) await h.settle();
    assert.equal(h.render(0, true).room, undefined);
    const failed = h.render(0, false, true);
    assert.equal(failed.room, undefined);
    assert.equal(failed.error, null, "only the existing programme error should be shown");
    assert.equal(failed.button.disabled, false);
    if (!cssFirst) await h.settle();
    assert.equal(h.render(4).room, undefined, "late success must not reopen a cancelled session");
    assert.deepEqual(h.active, [true, false]);
    h.unmount();
  }
});

test("the opening listener leaves handled Escape and IME composition alone", async () => {
  const h = mountLauncher();
  const handled = Object.assign(new Event("keydown", { cancelable: true }), { key: "Escape" });
  handled.preventDefault();
  h.keydown(handled);
  h.keydown(Object.assign(new Event("keydown"), { key: "Escape", isComposing: true }));
  await h.settle();
  assert.equal(h.render(4).room.initialIndex, 4);
  assert.deepEqual(h.active, [true]);
  h.unmount();
});

test("scrolling past the poster before the first intersection report cancels the held room", async () => {
  for (const initiallyVisible of [false, true]) {
    const box = { top: -400, bottom: 120, height: 520 };
    const h = mountLauncher(initiallyVisible, box);
    h.scroll();
    assert.equal(h.render().button.disabled, true, "keep a partially visible poster");
    // The preload margin still includes this position, but the whole poster has left.
    Object.assign(box, { top: -536, bottom: -16 });
    h.scroll();
    assert.equal(h.render().button.disabled, false);
    await h.settle();
    assert.equal(h.render().room, undefined, "a late stylesheet cannot cover a new chapter");
    assert.deepEqual(h.active, [true, false]);
    h.unmount();
  }
});

test("leaving the programme or opening another panel cancels a pending room only", async () => {
  for (const otherPanel of [false, true]) {
    const h = mountLauncher();
    assert.equal(h.render(0, true).room, undefined);
    assert.equal(h.render(0, true, otherPanel, otherPanel).button.disabled, false);
    await h.settle();
    assert.equal(h.render(4).room, undefined);
    assert.deepEqual(h.active, [true, false]);
    h.unmount();
  }
  const h = mountLauncher(false);
  await h.settle();
  assert.equal(h.render(4).room.initialIndex, 4, "the initial observer result can be late");
  h.render(4, false, false, true);
  assert.equal(h.render(4, false, false, false).room.initialIndex, 4, "preserve the open viewer");
  assert.deepEqual(h.active, [true]);
  h.unmount();
});

test("a cached reopening waits for the previous Back and its rendered page", async () => {
  const h = mountLauncher();
  await h.settle();
  const back = h.reopen(4);
  await new Promise((done) => setImmediate(done));
  assert.equal(h.render(4).button.disabled, true, "the old dialog entry is still current");
  assert.equal(h.render(4).room, undefined);
  back.arrive();
  assert.equal(h.render(4).button.disabled, true, "Back alone has not rendered the page");
  await back.finish();
  assert.equal(h.render(4).room.initialIndex, 4);
  assert.deepEqual(h.active, [true, false, true]);
  h.unmount();
});

test("a closing GO does not cancel the picture chosen before reopening", async () => {
  const h = mountLauncher();
  await h.settle();
  const back = h.reopen();
  h.render(0, true);
  back.arrive("GO");
  await back.finish();
  assert.equal(h.render(0, true).button.disabled, true);
  assert.equal(h.render(7).room.initialIndex, 7);
  h.unmount();
});

test("only the closing traversal is exempt from cancelling a reopening", async () => {
  for (const action of ["Escape", "other-entry", "FORWARD", "second-Back", "already-arrived"]) {
    const h = mountLauncher();
    await h.settle();
    const back = h.reopen(0, action === "already-arrived");
    if (action === "already-arrived") back.arrive();
    if (action === "Escape") h.cancel("Escape");
    if (action === "other-entry")
      back.arrive("BACK", { href: "/dream-chapter#posters", state: { __TSR_key: "other" } });
    if (action === "FORWARD") back.arrive("FORWARD");
    if (action === "second-Back") {
      back.arrive();
      // The same request can subscribe again while its image loads.
      assert.equal(h.render(0, true).button.disabled, true, "first Back was expected");
      back.arrive();
    }
    await back.finish();
    const state = h.render(2);
    assert.equal(state.room, undefined, action);
    assert.equal(state.button.disabled, false, action);
    assert.equal(state.error, null, action);
    assert.deepEqual(h.active, [true, false, true, false], action);
    h.unmount();
  }
});

test("an expired return reports a retry instead of reclaiming the obsolete entry", async () => {
  const h = mountLauncher();
  await h.settle();
  const back = h.reopen();
  await back.finish(false);
  const failed = h.render();
  assert.equal(failed.room, undefined);
  assert.ok(failed.error);
  assert.equal(failed.button.disabled, false);
  failed.button.onClick();
  await new Promise((done) => setImmediate(done));
  assert.equal(h.render(3).room.initialIndex, 3);
  h.unmount();
});
