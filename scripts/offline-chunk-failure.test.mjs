import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { failedChunkUrl } from "../src/lib/chunk-retry.js";
import { canOpenRoute, nameOfflineChunkFailures } from "../src/lib/offline-chunk-failure.ts";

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
