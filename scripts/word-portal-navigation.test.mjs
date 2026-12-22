import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { createMemoryHistory } from "@tanstack/history";
import ts from "typescript";
import * as terms from "../src/lib/word-portal-terms.ts";

const read = (path) => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");
const compile = (text) => ts.transpileModule(text, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const host = read("components/portal/word-portal-host.tsx");
const slice = (start, end) => {
  const from = host.indexOf(start);
  const to = host.indexOf(end, from);
  assert.ok(from >= 0 && to > from);
  return host.slice(from, to);
};
// Run the host's actual controller callbacks with a delayed head and local history.
const setupHost = compile([
  slice("const termOf =", "/** A record's text"),
  slice("/** A head ready within", "\n/**"),
  slice("const SHARED_DOSSIERS =", "/**"),
  slice("  useEffect(() => {\n    const layer = layerRef.current;\n    if (!layer) return;\n    const follow", "  }, [layerHost, router]);") + "  }, []);",
].join("\n"));
const setupReturn = compile(read("lib/word-portal-return.ts"));

function fixture() {
  const original = "/world#wa-episode-01";
  const history = createMemoryHistory({ initialEntries: ["/library", original] });
  const waiting = Promise.withResolvers();
  const timers = new Map(), frames = new Map(), moves = [], actions = [];
  const pending = { current: null };
  const window = Object.assign(new EventTarget(), {
    history: { get state() { return history.location.state; } },
    get location() { return history.location; },
    setTimeout(fn, ms) { timers.set(fn, ms); return fn; },
    clearTimeout(fn) { timers.delete(fn); },
    requestAnimationFrame(fn) { frames.set(fn, fn); return fn; },
    cancelAnimationFrame(fn) { frames.delete(fn); },
    scrollY: 200,
    scrollBy({ top }) { this.scrollY += top; moves.push(top); },
  });
  class Element {
    isConnected = true;
    offsetTop = 370;
    dataset = { wpTerm: "chigiri" };
    closest() { return null; }
    contains(node) { return node === this; }
    focus() { document.activeElement = this; }
  }
  const el = new Element();
  // Node's EventTarget treats boolean capture differently on removal.
  class Document extends EventTarget {
    removeEventListener(type, fn, opts) {
      super.removeEventListener(type, fn, opts === true ? { capture: true } : opts);
    }
  }
  const document = Object.assign(new Document(), {
    documentElement: { hasAttribute: () => false },
    querySelectorAll: () => [el],
  });
  const api = {};
  const common = { window, document, Element, HTMLElement: Element, AbortController, DOMException, performance };
  runInNewContext(setupReturn, { ...common, exports: api });
  let controller, dispose;
  runInNewContext(setupHost, {
    ...common, ...api, ...terms, router: { history, subscribe: () => () => {} },
    layerRef: { current: { querySelector: () => null } }, controllerRef: {},
    createWordPortalController(options) {
      controller = options;
      return { attach() {}, destroy() {} };
    },
    wordPortalTerms: () => [], onWordPortalTerms: () => () => {}, setWordPortalHostReady() {},
    useEffect(fn) { dispose = fn(); },
    pending, arrivalFocus: {}, goRef: { current: async (options) => actions.push(options) },
    wordPortalAssets: () => [], wordPortalHeadNow: () => undefined, loadWordPortalHead: () => waiting.promise,
  });
  return {
    el, api, actions, history, moves, pending, window, document, timers, frames, waiting, dispose,
    go: (keyboard = false) => controller.onGo(el, keyboard),
    tick() { for (const fn of [...frames.keys()]) { frames.delete(fn); fn(); } },
    send(target, type, props = {}) { target.dispatchEvent(Object.assign(new Event(type), props)); },
    released() {
      assert.equal(history.subscribers.size, 0);
      assert.equal(timers.size + frames.size, 0);
      for (const target of [window, document])
        for (const type of ["keydown", "pointerdown", "click", "focusin", "pagehide", "wheel", "touchmove"])
          assert.equal(getEventListeners(target, type).length, 0, type);
    },
  };
}

for (const reason of ["Back", "same URL", "round trip", "removed", "replaced", "pagehide", "new press", "Tab", "Escape", "dispose"]) {
  test("a pending partner lookup yields to " + reason, async () => {
    const f = fixture();
    const going = f.go(true).catch((e) => assert.equal(e.name, "AbortError"));
    assert.deepEqual([...f.timers.values()], [2000]);
    if (reason === "Back") f.history.back();
    if (reason === "same URL") f.history.push(f.history.location.href);
    if (reason === "round trip") { f.history.back(); f.history.forward(); }
    if (reason === "removed") f.el.isConnected = false;
    if (reason === "replaced") f.el.dataset.wpTerm = "hanabi";
    if (reason === "Tab" || reason === "Escape") f.send(f.window, "keydown", { key: reason });
    if (reason === "pagehide") f.send(f.window, "pagehide");
    if (reason === "new press") f.send(f.window, "pointerdown", { button: 0 });
    if (reason === "dispose") f.dispose();
    if (reason === "Back") {
      // No head can be delivered after a permanently stalled module.
      await new Promise((resolve) => setImmediate(resolve));
      assert.equal(f.timers.size, 0);
    }
    f.waiting.resolve({ hash: "identity-records" });
    await going;
    assert.equal(f.actions.length, 0);
    assert.equal(f.pending.current, null);
    f.released();
  });
}

test("the shared dossier keeps its own part, timeout fallback and modified clicks", async () => {
  for (const timeout of [false, true]) {
    const f = fixture();
    const going = f.go(true);
    f.send(f.window, "pointerdown", { button: 0, metaKey: true });
    f.send(f.window, "click", { button: 0, ctrlKey: true, detail: 0 });
    f.send(f.window, "click", { button: 0, detail: 1 }); // trailing click after a hold
    f.send(f.window, "keydown", { key: "Escape", isComposing: true });
    if (timeout) {
      const [deadline] = f.timers.keys();
      f.timers.delete(deadline);
      deadline();
    } else f.waiting.resolve({ hash: "identity-records" });
    await going;
    assert.equal(f.actions.length, 1);
    assert.equal(f.actions[0].to, "/riders/leddic");
    assert.equal(f.actions[0].hash, timeout ? undefined : "identity-records");
    assert.equal(f.actions[0].focusDestination, true);
    assert.equal(f.pending.current.termKey, "chigiri");
    assert.equal(f.pending.current.sourcePath, "/world");
    f.released();
  }
  const owner = fixture();
  owner.el.dataset.wpTerm = "hanabi";
  const toOwner = owner.go();
  owner.waiting.resolve({});
  await toOwner;
  assert.equal(owner.actions[0].to, "/riders/leddic");
  assert.equal(owner.actions[0].hash, undefined, "the primary record has no partner fragment");
  assert.equal(owner.pending.current.termKey, "hanabi");
  owner.released();

  const f = fixture();
  f.el.dataset.wpTerm = "reemu";
  const going = f.go();
  assert.equal(f.actions.length, 1, "a single-name link does not wait");
  await going;
  f.released();
});

for (const reason of ["Tab", "Shift+Tab", "wheel", "pagehide", "same URL", "different hash", "focus", "normal"]) {
  test("sentence return respects " + reason, () => {
    const f = fixture();
    const record = f.api.wordPortalReturnFrom(f.el, true, "/riders/leddic");
    let finished = 0;
    f.api.alignWordPortalReturn(record, () => { finished++; });
    f.tick();
    if (reason.includes("Tab")) f.send(f.document, "keydown", { key: "Tab", shiftKey: reason === "Shift+Tab" });
    if (reason === "wheel") f.send(f.document, "wheel");
    if (reason === "pagehide") f.send(f.window, "pagehide");
    if (reason === "same URL") f.history.push(f.history.location.href);
    if (reason === "different hash") f.history.push("/world#riders");
    if (reason === "focus") {
      const event = new Event("focusin");
      const next = new f.el.constructor();
      next.tabIndex = 0;
      Object.defineProperty(event, "target", { value: next });
      f.document.dispatchEvent(event);
    }
    f.window.scrollY = 830;
    for (let i = 0; i < 12; i++) f.tick();
    const normal = reason === "normal";
    assert.deepEqual(f.moves, normal ? [-630] : []);
    assert.equal(f.document.activeElement === f.el, normal);
    assert.equal(finished, 1);
    f.released();
  });
}
