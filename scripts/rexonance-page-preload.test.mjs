import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import { REXONANCE_SITE_ARTWORK } from "../src/lib/rexonance-site-artwork.ts";

const source = readFileSync(new URL("../src/lib/rexonance-suit-warmup.ts", import.meta.url), "utf8");
const compile = (source) => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const compiled = compile(source);
function pageFixture() {
  const timers = new Map();
  const idle = new Map();
  const hints = [];
  const images = [];
  const navigator = { connection: {}, onLine: true };
  const document = {
    readyState: "complete",
    hidden: false,
    // A still suit skips the assembly; the actual destination retains
    // its initial artwork and route, even with animation disabled.
    documentElement: { dataset: { worldEffects: "economy" } },
    head: {
      querySelector: (selector) => hints.find((item) => selector.includes(item.href)),
      append: (hint) => hints.push(hint),
    },
    createElement: () => ({ setAttribute(name, value) { this[name] = value; } }),
  };
  const window = {
    location: { pathname: "/world" },
    setTimeout(fn) { timers.set(fn, fn); return fn; },
    clearTimeout(id) { timers.delete(id); },
    requestIdleCallback(fn) { idle.set(fn, fn); return fn; },
    cancelIdleCallback(id) { idle.delete(id); },
    removeEventListener() {},
  };
  const exports = {};
  runInNewContext(compiled, {
    exports, document, window, navigator, CSS: { escape: (value) => value },
    Image: class {
      constructor() { images.push(this); }
      async decode() {}
      removeAttribute(name) { delete this[name]; }
    },
    require(name) {
      if (name.includes("rexonance-transition-loader")) return {};
      if (name.includes("rexonance-site-artwork")) return { REXONANCE_SITE_ARTWORK };
      if (name.includes("rexonance-images")) return { rexonanceImage: () => ({}) };
      if (name.includes("asset-loader")) return {
        preloadAssets: async (urls, progress, priority) => {
          for (const src of urls) images.push({ src, fetchPriority: priority });
          progress(100);
        },
      };
      throw Error("unexpected import " + name);
    },
  });
  const flush = async () => {
    for (let i = 0; i < 16; i += 1) await Promise.resolve();
  };
  const step = async (queue) => {
    for (const fn of [...queue.values()]) { queue.delete(fn); fn(); }
    await flush();
  };
  const run = async () => { await step(timers); await step(idle); };
  return {
    win: window, doc: document, nav: navigator, hints, images, flush, run,
    schedule: exports.scheduleRexonancePagePreload,
    pause: exports.pauseRexonanceSuitWarmup,
    timers, idle,
  };
}
const success = [
  { status: "success", links: [
    { rel: "stylesheet", href: "/top.css" },
    { rel: "stylesheet", href: "/top.css" },
    { rel: "stylesheet", href: "/page.css" },
    { rel: "preload", as: "font", href: "/head.woff2" },
  ] },
];

test("speculative landing-page preparation warms styles and artwork but leaves fonts to entry", async () => {
  const f = pageFixture();
  let calls = 0;
  const load = async () => { calls++; return success; };
  f.schedule(load);
  f.schedule(load);
  await f.run();
  f.schedule(load);
  await f.run();
  assert.equal(calls, 1);
  assert.deepEqual(f.images.map((i) => [i.src, i.fetchPriority]), [[REXONANCE_SITE_ARTWORK.standard, "low"]]);
  assert.deepEqual(f.hints.map((h) => [h.rel, h.as, h.href, h.fetchpriority]), [
    ["preload", "style", "/top.css", "low"],
    ["preload", "style", "/page.css", "low"],
  ]);
});

for (const reason of ["offline", "hidden", "saveData", "unrelated navigation", "route exit", "cancel"]) {
  test("late Rexonance hints do not race " + reason, async () => {
    const f = pageFixture();
    let complete;
    const stop = f.schedule(() => new Promise((resolve) => { complete = resolve; }));
    await f.run();
    assert.ok(complete);
    let resume;
    if (reason === "offline") f.nav.onLine = false;
    if (reason === "hidden") f.doc.hidden = true;
    if (reason === "saveData") f.nav.connection.saveData = true;
    if (reason === "unrelated navigation") resume = f.pause();
    if (reason === "route exit") f.win.location.pathname = "/library";
    if (reason === "cancel") stop();
    complete(success);
    await f.flush();
    assert.equal(f.hints.length, 0);
    resume?.();
    f.nav.onLine = true;
    f.nav.connection.saveData = f.doc.hidden = false;
    f.schedule(async () => success);
    await f.run();
    assert.equal(f.hints.length, 2, "the next intent can finish preparation");
  });
}

test("a rejected or error-valued route does not consume the session's only warmup", async () => {
  for (const load of [
    () => { throw Error("offline"); },
    async () => { throw Error("unavailable"); },
    async () => undefined,
    async () => [...success, { status: "error" }],
  ]) {
    const f = pageFixture();
    f.schedule(load);
    await f.run();
    assert.equal(f.hints.length, 0);
    f.schedule(async () => success);
    await f.run();
    assert.equal(f.hints.length, 2);
  }
});

test("a fresh opening after cancellation cannot be unlocked by the prior request", async () => {
  const f = pageFixture();
  let release;
  const stop = f.schedule(() => new Promise((resolve) => { release = resolve; }));
  await f.run();
  stop();
  let resume;
  f.schedule(() => new Promise((resolve) => { resume = resolve; }));
  await f.run();
  assert.ok(resume, "a cancelled owner must not block later requests");
  release(undefined);
  await f.flush();
  let extra = 0;
  f.schedule(async () => { extra++; return success; });
  await f.run();
  assert.equal(extra, 0);
  resume(success);
  await f.flush();
  assert.equal(f.hints.length, 2);
});

test("departing before the 2.5s reservation expires warms no page", async () => {
  for (const reason of ["navigation", "background", "offline"]) {
    const f = pageFixture();
    let calls = 0;
    f.schedule(async () => { calls++; return success; });
    if (reason === "navigation") f.win.location.pathname = "/dream-chapter";
    if (reason === "background") f.pause();
    if (reason === "offline") f.nav.onLine = false;
    await f.run();
    assert.equal(calls, 0, reason);
    assert.equal(f.images.length, 0, reason);
    assert.equal(f.hints.length, 0, reason);
  }
});
