import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

// Exercise the loading effect and chapter callback with a cold SPA entry. The server-rendered page
// already has the target, so it never queues this second landing.
const source = readFileSync(
  new URL("../src/components/world/world-annex-sections.tsx", import.meta.url),
  "utf8",
);
const loadEffect = source.lastIndexOf("useEffect(", source.indexOf("if (cached) return"));
const code = ts.transpileModule(
  source.slice(
    source.indexOf("const SCROLL_KEYS"),
    source.indexOf("export const WorldAnnexRecords"),
  ) +
    "function mount() {" +
    source.slice(loadEffect, source.indexOf("const body =")) +
    "}",
  { compilerOptions: { target: ts.ScriptTarget.ES2022 } },
).outputText;
const term = "wa-term-管理権限";
class Field {
  closest() {
    return this;
  }
}

async function land(input, { pending = true, afterReady, focus = "body", focused = [] } = {}) {
  const chunk = Promise.withResolvers();
  const listeners = new Map();
  const landed = [];
  let cleanup;
  let commit;
  let fallback = pending;
  const context = {
    location: { pathname: "/world", hash: "#" + encodeURIComponent(term) },
    document: {
      activeElement: { matches: (selector) => selector.split(", ").includes(focus) },
      querySelector: (selector) => selector === "[data-annex-pending]" && fallback,
      getElementById(id) {
        if (id === term && fallback) return null;
        return {
          dataset: {},
          matches: () => false,
          addEventListener: (type) => assert.equal(type, "blur"),
          focus(options) {
            assert.equal(options?.preventScroll, true);
            assert.equal(this.tabIndex, -1, "a term is focusable only for its arrival");
            assert.equal(this.dataset.routeFocus, "true", "and draws no control's ring");
            assert.equal(landed.at(-1), id, "after its landing");
            focused.push(id);
          },
          scrollIntoView() {
            assert.ok(!fallback, "chapter headings alone do not have their final position");
            landed.push(id);
          },
        };
      },
    },
    window: {
      history: { state: { __TSR_key: "term" } },
      addEventListener: (name, fn) => listeners.set(name, fn),
      removeEventListener(name, fn) {
        if (listeners.get(name) === fn) listeners.delete(name);
      },
    },
    Element: Field,
    router: {
      subscribe(name, handler) {
        listeners.set(name, handler);
        return () => listeners.delete(name);
      },
    },
    pendingAnchor: { current: null },
    reader: { resolve() {} },
    cached: undefined,
    ready: false,
    importWithRetry: () => chunk.promise,
    useEffect: (effect) => (cleanup = effect()),
    useCallback: (callback) => (commit = callback),
    startTransition: (update) => update(),
    setReady: (value) => (context.ready = value),
    revealWorldEpisode() {},
  };
  const mount = runInNewContext(code + "\nmount", context);
  mount();
  const remount = () => {
    cleanup();
    context.pendingAnchor = { current: null };
    mount();
  };
  input?.(listeners, context.location, context.window, remount);
  chunk.resolve({});
  await chunk.promise;
  assert.equal(context.ready, true);
  commit(); // One body is ready while a sibling may still be a fallback.
  afterReady?.(listeners, context.location);
  fallback = false;
  commit();
  commit(); // Another chapter in the same commit must not scroll twice.
  cleanup();
  assert.equal(listeners.size, 0);
  return landed;
}

test("a reader leaving the ED with a document shortcut stays there as chapters arrive", async () => {
  const atEd = (event) => land((events, location) => {
    location.hash = "#ed";
    events.get("hashchange")();
    events.get("keydown")(event);
  });
  for (const key of ["ArrowUp", "ArrowDown"]) {
    assert.deepEqual(await atEd({ key, metaKey: true }), []);
    assert.deepEqual(await atEd({ key, metaKey: true, target: new Field() }), ["ed"]);
    assert.deepEqual(await atEd({ key, ctrlKey: true }), ["ed"]);
  }
  for (const key of ["Home", "End"]) assert.deepEqual(await atEd({ key, ctrlKey: true }), []);
});

test("a late World term still lands without reading input or while editing text", async () => {
  assert.deepEqual(await land(), [term]);
  const edit = (events) => events.get("keydown")({ key: "ArrowUp", target: new Field() });
  assert.deepEqual(await land(edit), [term]);
});

/* 2026-12-17: from another page the gate found only the headings, and gave a
   keyboard the World's own h1, 11,492 px above the person it had landed on. */
test("a keyboard arrival's focus follows the late landing; no other focus is moved", async () => {
  for (const focus of ["h1", "main"]) {
    const focused = [];
    assert.deepEqual(await land(null, { focus, focused }), [term]);
    assert.deepEqual(focused, [term], focus);
  }
  for (const focus of ["body", "button"]) {
    const focused = [];
    await land(null, { focus, focused });
    assert.deepEqual(focused, [], focus);
  }
  const focused = [];
  const tab = (events) => events.get("keydown")({ key: "Tab" });
  assert.deepEqual(await land(tab, { focus: "h1", focused }), []);
  assert.deepEqual(focused, [], "the reader has moved on");
});

test("the annex may commit its term after the module resolves", async () => {
  assert.match(source, /useLayoutEffect\(onCommit, \[onCommit\]\)/);
  assert.match(source, /<ChapterBody [^>]*onCommit=\{onChapterCommit\}/);
  assert.deepEqual(await land(null, { pending: false }), [], "SSR skips the second landing");
  const tab = (events) => events.get("keydown")({ key: "Tab" });
  assert.deepEqual(await land(null, { afterReady: tab }), []);
  const leave = (_, location) => (location.hash = "#story");
  assert.deepEqual(await land(null, { afterReady: leave }), []);
});

test("a new explicit jump after cancellation queues the landing again", async () => {
  const revisit = (events, location) => {
    events.get("keydown")({ key: "Tab" });
    location.hash = "#quotes";
    events.get("hashchange")();
  };
  assert.deepEqual(await land(revisit), ["quotes"]);
});

for (const [name, input] of [
  ["Tab", (events) => events.get("keydown")({ key: "Tab" })],
  [
    "Shift+Tab from a field",
    (events) => events.get("keydown")({ key: "Tab", shiftKey: true, target: new Field() }),
  ],
  ["pointer press", (events) => events.get("pointerdown")({})],
  ["wheel", (events) => events.get("wheel")({})],
  ["touch scroll", (events) => events.get("touchmove")({})],
]) {
  test(`a late World term respects a reader's ${name}`, async () => {
    assert.deepEqual(await land(input), []);
  });
}

test("after ready a new jump can replace a cancelled one until the last chapter commits", async () => {
  const cancel = (events) => events.get("keydown")({ key: "Tab" });
  const jump = (events, location) => {
    location.hash = "#quotes";
    events.get("hashchange")();
  };
  assert.deepEqual(await land(cancel, { afterReady: jump }), ["quotes"]);
});

test("leaving the annex during a pending commit abandons the old jump", async () => {
  const leave = (events, location) => {
    const hash = location.hash;
    location.hash = "#story";
    events.get("popstate")();
    location.hash = hash; // A matching URL alone cannot revive a cancelled request.
  };
  assert.deepEqual(await land(null, { afterReady: leave }), []);
});

test("Back keeps the interrupted entry's place even at zero or after a World remount", async () => {
  for (const y of [0, 918]) {
    const back = (events, location, win, remount) => {
      const hash = location.hash;
      win.scrollY = y;
      events.get("wheel")({});
      win.history.state = { __TSR_key: "story" };
      location.hash = "#story";
      events.get("popstate")();
      win.history.state = { __TSR_key: "term" };
      location.hash = hash;
      if (remount) remount();
      events.get("popstate")();
      events.get("hashchange")();
    };
    assert.deepEqual(await land((events, location, win) => back(events, location, win)), []);
    assert.deepEqual(await land(back), []);
  }
});

test("an untouched return and a fresh entry for the same term still land", async () => {
  const back = (events, location) => {
    const hash = location.hash;
    location.hash = "#story";
    events.get("popstate")();
    location.hash = hash;
    events.get("popstate")();
  };
  assert.deepEqual(await land(back), [term]);
  const fresh = (events, location, win) => {
    events.get("wheel")({});
    win.history.state = { __TSR_key: "fresh" };
    events.get("hashchange")();
  };
  assert.deepEqual(await land(fresh), [term]);
});

test("a repeated search can resume a cancelled target, but a query-only guide exit cannot", async () => {
  const route = (repeat) => (events, location, win) => {
    events.get("wheel")({});
    const toLocation = { ...location, href: "/world" + location.hash, state: win.history.state };
    const fromLocation = repeat
      ? toLocation
      : { ...toLocation, href: "/world?guide=keepers" + location.hash };
    if (!repeat) toLocation.state = { __TSR_key: "exit", __hashScrollIntoViewOptions: false };
    events.get("onBeforeNavigate")({ fromLocation, toLocation });
  };
  assert.deepEqual(await land(route(true)), [term]);
  assert.deepEqual(await land(route(false)), []);
});

test("Back between identical URLs keeps the interruption on the original entry", async () => {
  const back = (events, location, win) => {
    const navigate = events.get("onBeforeNavigate");
    const original = { ...location, href: "/world" + location.hash, state: win.history.state };
    const other = { ...original, state: { __TSR_key: "other" } };
    events.get("wheel")({});
    win.history.state = other.state;
    navigate({ fromLocation: original, toLocation: other });
    win.history.state = original.state;
    navigate({ fromLocation: other, toLocation: original });
    events.get("popstate")();
    events.get("hashchange")();
  };
  assert.deepEqual(await land(back), []);
});

test("an explicit search after ending the guide can land on the same term again", async () => {
  const searchAgain = (events, location, win) => {
    const navigate = events.get("onBeforeNavigate");
    const guide = {
      ...location,
      href: "/world?guide=keepers" + location.hash,
      state: win.history.state,
    };
    win.history.state = { __TSR_key: "exit", __hashScrollIntoViewOptions: false };
    const exit = { ...location, href: "/world" + location.hash, state: win.history.state };
    navigate({ fromLocation: guide, toLocation: exit });
    // The router reloads the same entry, retaining the guide exit's scroll flag.
    navigate({ fromLocation: exit, toLocation: exit });
  };
  assert.deepEqual(await land(searchAgain), [term]);
});
