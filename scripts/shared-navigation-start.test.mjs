import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  createNavigationStart,
  NAVIGATION_START_MS,
} from "../src/lib/shared-navigation-start.ts";

const read = (path) => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");

test("the default dashboard, shell, links, and scroll guards do not import the controller eagerly", () => {
  for (const file of [
    "routes/__root.tsx",
    "components/command-deck/command-deck.tsx",
    "components/portal/word-portal-gate.tsx",
    "components/shared-navigation-context.ts",
    "components/shared-navigation-shell.tsx",
    "components/load-gate.tsx",
    "components/route-scroll-guards.ts",
    "lib/shared-navigation-start.ts",
  ]) {
    assert.doesNotMatch(read(file), /(?:from\s*|import\s*)["'][^"']*\/load-gate-controller["']/, file);
  }
  const shell = read("components/shared-navigation-shell.tsx");
  assert.match(shell, /importWithRetry\(\(\) => import\("\.\/load-gate-controller"\)/);
  assert.match(shell, /<EntryContext.Provider value=\{entry\}>\{children\}/);
  assert.match(shell, /router.history.subscribe\(start.cancel\)/);
  for (const event of ["pagehide", "deception-world:cancel-route-transition"]) {
    assert.ok(shell.includes('addEventListener("' + event + '", start.cancel)'));
    assert.ok(shell.includes('removeEventListener("' + event + '", start.cancel)'));
  }
});

function setup(t) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "window");
  const timers = new Map(), frames = [], calls = [], native = [], pending = [];
  let serial = 0, loads = 0;
  const location = Object.assign(new URL("https://example.org/"), {
    assign: (href) => native.push(href),
  });
  Object.defineProperty(globalThis, "window", {
    value: {
      location,
      setTimeout(fn, ms) {
        timers.set(++serial, { fn, ms });
        return serial;
      },
      clearTimeout(id) { timers.delete(id); },
      requestAnimationFrame(fn) { frames.push(fn); },
    },
    configurable: true,
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "window", original);
    else delete globalThis.window;
  });
  const start = createNavigationStart(() => loads++, (value) => pending.push(value));
  const api = {
    go: async (options) => { calls.push(["go", options]); },
    beginOpeningHandoff(source) { calls.push(["begin", source]); return true; },
    notifyOpeningDestination(target) { calls.push(["arrived", target]); },
  };
  return {
    ...start, calls, native, pending, timers, frames, location, loads: () => loads,
    ready: () => start.connect(api),
    expire() {
      const [timer] = timers.values();
      assert.equal(timer.ms, NAVIGATION_START_MS);
      timer.fn();
    },
  };
}

const story = { to: "/world", hash: "story", focusDestination: true };
const query = { to: "/library", search: { q: "saga & world" }, hash: "library-main" };
const covered = { to: "/world", transitionCovered: true, focusDestination: true };

test("a cold keyboard activation waits once and then takes the original SPA path", async (t) => {
  const f = setup(t);
  const first = f.api.go(story);
  await f.api.go(story);
  assert.equal(f.loads(), 1);
  assert.deepEqual(f.pending, [true]);
  assert.deepEqual(f.calls, []);
  f.ready();
  await first;
  assert.deepEqual(f.calls, [["go", story]]);
  assert.equal(f.timers.size, 0);
  assert.deepEqual(f.pending, [true, false]);
  await f.api.go(query);
  assert.deepEqual(f.calls[1], ["go", query]);
  assert.deepEqual(f.native, []);
});

for (const mode of ["missing", "stalled", "already missing"]) {
  test("native fallback preserves query and fragment once when " + mode, async (t) => {
    const f = setup(t);
    if (mode === "already missing") f.connect(null);
    assert.deepEqual(f.native, []);
    const request = f.api.go(query);
    if (mode === "stalled") f.expire();
    if (mode === "missing") f.connect(null);
    await request;
    f.ready();
    assert.deepEqual(f.native, ["/library?q=saga+%26+world#library-main"]);
    assert.deepEqual(f.calls, []);
    assert.equal(f.timers.size, 0);
  });
}

for (const mode of ["missing", "stalled"]) {
  test(`a ${mode} controller preserves the active guide on native chapter jumps`, async (t) => {
    const f = setup(t);
    f.location.href = "https://example.org/riders/saga?guide=forms#dossier-profile";
    const request = f.api.go({ to: "/riders/saga", hash: "form-records" });
    if (mode === "stalled") f.expire();
    else f.connect(null);
    await request;
    assert.equal(f.native.length, 1);
    assert.equal(new URL(f.native[0], f.location).href,
      "https://example.org/riders/saga?guide=forms#form-records");
    assert.deepEqual(f.calls, []);
  });
}

test("native chapter fallback keeps explicit queries and never carries them to another page", async (t) => {
  const f = setup(t);
  f.location.href = "https://example.org/riders/saga?guide=forms#dossier-profile";
  f.connect(null);
  await f.api.go({ to: "/riders/saga", hash: "form-records", search: { from: "cast-roster" } });
  await f.api.go({ to: "/riders/saga", hash: "form-records", search: {} });
  await f.api.go(story);
  assert.deepEqual(f.native, [
    "/riders/saga?from=cast-roster#form-records",
    "/riders/saga#form-records",
    "/world#story",
  ]);
});

for (const mode of ["cancel", "changed location", "superseded", "unmount"]) {
  test("a pending controller cannot replay a stale activation after " + mode, async (t) => {
    const f = setup(t);
    const first = f.api.go(story);
    if (mode === "changed location") f.location.href += "?view=works";
    if (mode === "cancel") f.cancel();
    const second = mode === "superseded" ? f.api.go(query) : null;
    const detach = f.ready();
    if (mode === "unmount") detach();
    await Promise.all([first, second]);
    assert.deepEqual(f.calls, second ? [["go", query]] : []);
    assert.deepEqual(f.native, []);
    assert.equal(f.timers.size, 0);
  });
}

for (const mode of ["cancel", "replace", "cancel fallback"]) {
  test("activation stays canceled between connection and promise continuation: " + mode, async (t) => {
    const f = setup(t);
    const first = f.api.go(story);
    if (mode === "cancel fallback") f.connect(null);
    else f.ready();
    if (mode === "replace") await f.api.go(query);
    else f.cancel();
    await first;
    assert.deepEqual(f.calls, mode === "replace" ? [["go", query]] : []);
    assert.deepEqual(f.native, []);
    assert.equal(f.timers.size, 0);
  });
}

test("a cold opening waits for the actual cover's two paints without remounting the deck", async (t) => {
  const f = setup(t);
  const source = { logoSrc: "/title" };
  assert.ok(f.api.beginOpeningHandoff(source));
  assert.equal(f.api.beginOpeningHandoff(source), false);
  const request = f.api.go(covered);
  f.ready();
  await Promise.resolve();
  assert.deepEqual(f.calls, [["begin", source]]);
  f.frames.shift()();
  assert.equal(f.calls.length, 1);
  f.frames.shift()();
  await request;
  f.api.notifyOpeningDestination({ path: "/world" });
  assert.deepEqual(f.calls, [["begin", source], ["go", covered], ["arrived", { path: "/world" }]]);
  assert.deepEqual(f.native, []);
});

test("a replacement opening keeps its handoff when the old controller's paint finishes", async (t) => {
  const f = setup(t);
  const first = { logoSrc: "/first" };
  const latest = { logoSrc: "/latest" };
  assert.ok(f.api.beginOpeningHandoff(first));
  const stale = f.api.go(covered);
  f.ready();
  await Promise.resolve();
  f.cancel();
  assert.ok(f.api.beginOpeningHandoff(latest));
  f.frames.shift()();
  f.frames.shift()();
  await stale;
  assert.deepEqual(f.calls, [["begin", first], ["begin", latest]]);
  await f.api.go(covered);
  assert.deepEqual(f.calls.at(-1), ["go", covered]);
  assert.equal(f.calls.length, 3);
});

test("canceling a cold opening before the click's two paints discards the pending source", async (t) => {
  const f = setup(t);
  assert.ok(f.api.beginOpeningHandoff({}));
  f.cancel();
  await f.api.go(covered);
  f.ready();
  assert.deepEqual(f.calls, []);
  assert.deepEqual(f.native, []);
});

test("deck intent waits for the mounted controller without starting navigation", async (t) => {
  const state = setup(t);
  const a = state.api.prepare();
  const b = state.api.prepare();
  assert.equal(state.timers.size, 2);
  state.ready();
  assert.deepEqual(await Promise.all([a, b]), [true, true]);
  assert.equal(state.api.prepare(), true);
  assert.equal(state.timers.size, 0);
  assert.deepEqual(state.calls, []);
  assert.deepEqual(state.pending, []);
});

test("deck intent releases the caller on failure or after 1500ms", async (t) => {
  const state = setup(t);
  const a = state.api.prepare();
  const [timer] = state.timers.values();
  assert.equal(timer.ms, 1500);
  timer.fn();
  assert.equal(await a, false);
  const b = state.api.prepare();
  state.connect(null);
  assert.equal(await b, false);
  assert.equal(await state.api.prepare(), false);
  assert.equal(state.timers.size, 0);
  assert.deepEqual(state.native, []);
});

for (const to of [
  "/rexonance-saga", "/rexonance-saga-s-quasar", "/far-from-saga",
  "/meta-unitas-saga", "/illusionculum-saga",
]) {
  test("a cold entry does not reappear after a hidden tab returns: " + to, async (t) => {
    const f = setup(t);
    const tab = Object.assign(new EventTarget(), { hidden: false });
    window.document = tab;
    const request = f.api.go({ to, hash: "top" });
    assert.deepEqual(f.pending, [true]);
    tab.hidden = true;
    tab.dispatchEvent(new Event("visibilitychange"));
    tab.hidden = false;
    tab.dispatchEvent(new Event("visibilitychange"));
    f.ready();
    await request;
    assert.deepEqual(f.calls, []);
    assert.deepEqual(f.native, []);
    assert.deepEqual(f.pending, [true, false]);
    assert.equal(f.timers.size, 0);
    await f.api.go(story);
    assert.deepEqual(f.calls, [["go", story]]);
  });
}

test("a newer ordinary link keeps its native fallback when the earlier call is hidden", async (t) => {
  const f = setup(t);
  const tab = Object.assign(new EventTarget(), { hidden: false });
  window.document = tab;
  const call = f.api.go({ to: "/rexonance-saga" });
  const article = f.api.go(story);
  tab.hidden = true;
  tab.dispatchEvent(new Event("visibilitychange"));
  f.expire();
  await Promise.all([call, article]);
  assert.deepEqual(f.native, ["/world#story"]);
  assert.equal(f.timers.size, 0);
});

test("preparing a World activation retires the old link's deadline, unlike hover", async (t) => {
  const f = setup(t);
  const old = f.api.go(query);
  const hover = f.api.prepare();
  assert.deepEqual(f.pending, [true]);
  assert.equal(f.timers.size, 2);
  const activate = f.api.prepare("enter-world");
  assert.deepEqual(f.pending, [true, false]);
  assert.equal(f.timers.size, 2, "only the two readiness requests remain");
  f.connect(null);
  assert.deepEqual(await Promise.all([hover, activate]), [false, false]);
  await old;
  assert.deepEqual(f.native, []);
  assert.deepEqual(f.calls, []);
  assert.equal(f.timers.size, 0);
});

for (const [label, from, to, light, still] of [
  ["the same page", "/rexonance-saga", "/rexonance-saga", false, false],
  ["an archive cover", "/form-archive", "/far-from-saga", false, false],
  ["a lightweight Illusionculum visit", "/world", "/illusionculum-saga", true, false],
  ["a still Meta Unitas visit", "/world", "/meta-unitas-saga", false, true],
]) {
  test("waiting for the controller preserves " + label + " across hiding", async (t) => {
    const f = setup(t);
    f.location.pathname = from;
    window.document = Object.assign(new EventTarget(), {
      hidden: false, documentElement: { dataset: { worldEffects: light ? "economy" : undefined } },
    });
    window.matchMedia = () => ({ matches: still });
    const request = f.api.go({ to, hash: "top" });
    window.document.hidden = true;
    window.document.dispatchEvent(new Event("visibilitychange"));
    window.document.hidden = false;
    f.ready();
    await request;
    assert.deepEqual(f.calls, [["go", { to, hash: "top" }]]);
  });
}
