import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { failedChunkUrl } from "../src/lib/chunk-retry.js";
import { canOpenRoute, holdDepartingPage, nameOfflineChunkFailures, retryRoutes } from "../src/lib/offline-chunk-failure.ts";
import { createNavigationStart } from "../src/lib/shared-navigation-start.ts";

/* With no connection the router's answer to a missing page chunk, a reload,
   replaces the page being read with the browser's own error page. */

const dependency = (path) =>
  readFileSync(new URL(`../node_modules/@tanstack/${path}`, import.meta.url), "utf8");
const CHUNK = "https://example.test/assets/library-route-page-abcd1234.js";
const missing = () => new TypeError(`Failed to fetch dynamically imported module: ${CHUNK}`);

function view(onLine) {
  const target = Object.assign(new EventTarget(), { navigator: { onLine } });
  nameOfflineChunkFailures(target);
  return {
    target,
    fail(payload) {
      target.dispatchEvent(Object.assign(new Event("vite:preloadError", { cancelable: true }), { payload }));
      return payload;
    },
  };
}

test("the router still tells a missing chunk by how its error's message starts", () => {
  // The two facts the recovery relies on; a router upgrade has to be checked against them.
  const utils = dependency("router-core/dist/esm/utils.js");
  assert.match(utils, /message\.startsWith\("Failed to fetch dynamically imported module"\)/);
  const lazy = dependency("react-router/dist/esm/lazyRouteComponent.js");
  assert.match(lazy, /if \(isModuleNotFoundError\(error\)/);
  assert.match(lazy, /lazyComp\.preload = void 0/, "an arrived chunk drops its preload");
});

test("an offline failure is no longer taken for a replaced release, and still names its chunk", () => {
  const { fail, target } = view(false);
  const error = fail(missing());
  assert.ok(!error.message.startsWith("Failed to fetch dynamically imported module"));
  assert.equal(failedChunkUrl(error), CHUNK, "a retry still finds the chunk");
  target.navigator.onLine = true;
  assert.equal(fail(missing()).message, missing().message, "online the router's one reload stays");
  assert.doesNotThrow(() => fail(undefined));
});

test("with no connection a destination opens only if its code has arrived", (t) => {
  const connection = { onLine: false };
  const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", { value: connection, configurable: true });
  t.after(() => Object.defineProperty(globalThis, "navigator", original));
  const route = (component) => ({ options: { component } });
  const arrived = Object.assign(() => null, { preload: undefined });
  const waiting = Object.assign(() => null, { preload: async () => undefined });
  const router = { routesById: { __root__: route(() => null), "/world": route(arrived), "/library": route(waiting), "/managers": route(undefined) } };
  const matches = (...ids) => ids.map((routeId) => ({ routeId }));
  assert.equal(canOpenRoute(router, matches("__root__", "/world")), true);
  assert.equal(canOpenRoute(router, matches("__root__", "/managers")), true);
  assert.equal(canOpenRoute(router, matches("__root__", "/library")), false);
  assert.equal(canOpenRoute(router, undefined), true, "a redirect or a failed loader stays the router's");
  connection.onLine = true;
  assert.equal(canOpenRoute(router, matches("__root__", "/library")), true);
});

test("a press before the navigation controller arrives does not leave the page while offline", async (t) => {
  const connection = { onLine: false };
  const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", { value: connection, configurable: true });
  const opened = [];
  globalThis.window = {
    location: { href: "https://example.test/world", assign: (href) => opened.push(href) },
    setTimeout,
    clearTimeout,
  };
  t.after(() => {
    delete globalThis.window;
    Object.defineProperty(globalThis, "navigator", original);
  });
  const pending = [];
  const start = createNavigationStart(() => undefined, (active) => pending.push(active));
  const go = start.api.go({ to: "/library" });
  start.connect(null);
  await go;
  assert.deepEqual(opened, []);
  assert.deepEqual(pending, [true, false], "the waiting message does not stay");
  await start.api.go({ to: "/world", hash: "records" });
  assert.deepEqual(opened.splice(0), ["/world#records"], "a jump inside the page needs no connection");
  connection.onLine = true;
  await start.api.go({ to: "/library" });
  assert.deepEqual(opened, ["/library"]);
});

/* Back while a page is still loading its code (2026-12-23): WebKit rejects the
   dropped import, and the router's one reload then replaced the Back. */
function departing(props = {}) {
  const page = Object.assign(new EventTarget(), {
    navigator: { onLine: true }, timers: [],
    setTimeout(run, ms) { this.waits = ms; return this.timers.push(run); },
    clearTimeout() { this.timers.length = 0; },
    ...props,
  });
  let retries = 0;
  const stop = holdDepartingPage(page, async () => { retries++; });
  return {
    page, stop, retries: () => retries,
    fire: (type, props = {}) => page.dispatchEvent(Object.assign(new Event(type), props)),
    fail(payload = new TypeError("Importing a module script failed.")) {
      page.dispatchEvent(Object.assign(new Event("vite:preloadError"), { payload }));
      return payload;
    },
  };
}
const reloads = (error) => error.message.startsWith("Importing a module script failed");

test("a chunk dropped by Back holds the page instead of reloading it", async () => {
  const d = departing();
  d.fire("beforeunload");
  const error = d.fail();
  assert.ok(!reloads(error));
  assert.equal(typeof error.then, "function", "React waits on it");
  let rendered = 0;
  error.then(() => rendered++);
  assert.equal(d.retries(), 0);
  d.fire("pageshow", { persisted: true });
  await new Promise(setImmediate);
  assert.deepEqual([d.retries(), rendered], [1, 1], "a page that returns loads its code again");
  assert.equal(error.then, undefined, "a failure met again is shown, not waited on for ever");
  assert.ok(reloads(d.fail()), "and it is an ordinary page again");
});

test("a reader who stays after a stopped departure gets the page on the next press", async () => {
  const d = departing();
  d.fire("beforeunload");
  let rendered = 0;
  d.fail().then(() => rendered++);
  d.fire("pointerdown");
  await new Promise(setImmediate);
  assert.deepEqual([d.retries(), rendered], [1, 1]);
  assert.equal(typeof d.fail().then, "function", "the slow Back can still be on its way");
  const quiet = departing();
  quiet.fire("beforeunload");
  quiet.stop();
  assert.ok(reloads(quiet.fail()));
});

test("a missing release still gets the router's one reload, a moment later", async () => {
  const d = departing();
  let rendered = 0;
  d.fail().then(() => rendered++);
  assert.equal(d.page.waits, 300);
  d.page.timers[0]();
  await new Promise(setImmediate);
  assert.deepEqual([d.retries(), rendered], [1, 1]);
  assert.ok(reloads(d.fail()), "only the first failure waits, so nothing can go round");
  assert.equal(departing({ navigator: { onLine: false } }).fail().then, undefined, "offline keeps its recovery page");
});

test("a failure just ahead of beforeunload is a departure too", () => {
  const d = departing();
  d.fail().then(() => assert.fail("the page is on its way out"));
  d.fire("beforeunload");
  assert.equal(d.page.timers.length, 1);
  assert.equal(d.page.waits, 10_000);
});

test("a departure from before the app started still holds the page", () => {
  assert.equal(typeof departing({ departing: true }).fail().then, "function");
});

test("a page still here long after a departure gets its code, and the router its one reload", async () => {
  const d = departing();
  d.fire("beforeunload");
  let rendered = 0;
  d.fail().then(() => rendered++);
  assert.deepEqual([d.page.timers.length, d.page.waits], [1, 10_000]);
  d.page.timers[0]();
  await new Promise(setImmediate);
  assert.deepEqual([d.retries(), rendered], [1, 1]);
  assert.ok(reloads(d.fail()));
});

test("only the matched routes whose code is missing are loaded again", async () => {
  let loads = 0;
  const route = (preload) => ({ options: { component: { preload } } });
  await retryRoutes(
    { __root__: { options: {} }, "/a": route(async () => { loads++; }), "/b": route(undefined), "/c": route(async () => { loads += 10; }) },
    ["__root__", "/a", "/b"].map((routeId) => ({ routeId })),
  );
  assert.equal(loads, 1);
});
