import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  redirect,
} from "@tanstack/react-router";
import ts from "typescript";
import * as assets from "../src/lib/asset-loader.ts";
import { guardedHref } from "../src/lib/guarded-href.ts";

const source = readFileSync(new URL("../src/components/load-gate.tsx", import.meta.url), "utf8");
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

function mount(url, preload = async () => [{ status: "success" }]) {
  const exports = {};
  const jsx = (_, props) => props;
  const routeRequests = [];
  const preparations = [];
  const navigations = [];
  runInNewContext(code, {
    exports,
    window: globalThis,
    require(name) {
      if (name === "react")
        return {
          useContext: () => ({
            prepare(to) {
              preparations.push(to);
            },
          }),
          useEffect() {},
          useRef: (current) => ({ current }),
          useCallback: (callback) => callback,
        };
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (name === "./shared-navigation-context")
        return { useLoadGate: () => ({ go: (options) => navigations.push(options) }) };
      if (name === "./shared-navigation-shell") return {};
      if (name === "@/lib/guarded-href") return { guardedHref };
      if (name === "@/lib/asset-loader") return assets;
      if (name === "@tanstack/react-router")
        return {
          useRouter: () => ({
            preloadRoute(route) {
              routeRequests.push(route);
              return preload(route);
            },
          }),
        };
      throw new Error(name);
    },
  });
  const link = exports.GuardedLink({ to: "/world", assets: url ? [url] : [] }).children[0];
  return { link, routeRequests, preparations, navigations };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

for (const result of ["error", undefined]) {
  test(`a fulfilled TanStack preload with ${result} is retried on renewed intent`, async () => {
    const root = createRootRoute();
    let attempts = 0;
    const page = createRoute({
      getParentRoute: () => root,
      path: "/world",
      loader: async () => {
        if (++attempts === 1) {
          if (!result) throw redirect({ href: "/other", reloadDocument: true });
          throw new Error("offline");
        }
        return "ready";
      },
    });
    const router = createRouter({
      routeTree: root.addChildren([page]),
      history: createMemoryHistory({ initialEntries: ["/"] }),
      isServer: false,
    });
    const statuses = [];
    const { link, routeRequests } = mount(null, async (options) => {
      const matches = await router.preloadRoute(options);
      statuses.push(matches?.at(-1).status);
      return matches;
    });
    link.onFocus();
    link.onTouchStart();
    await flush();
    assert.deepEqual(statuses, [result]);
    link.onFocus();
    await flush();
    assert.deepEqual(statuses, [result, "success"]);
    link.onTouchStart();
    assert.equal(routeRequests.length, 2);
  });
}

function saveData(t) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const connection = { saveData: true };
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { connection } });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "navigator", original);
    else delete globalThis.navigator;
  });
  return connection;
}

test("Save-Data skips hover and focus preparation but keeps keyboard and touch activation", (t) => {
  saveData(t);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { link, routeRequests, preparations, navigations } = mount(null);
  link.onPointerEnter({ pointerType: "mouse" });
  t.mock.timers.tick(85);
  link.onFocus();
  assert.deepEqual(preparations, []);
  assert.deepEqual(routeRequests, []);
  const activate = (detail) =>
    link.onClick({ button: 0, detail, preventDefault() {}, stopPropagation() {} });
  activate(0);
  link.onTouchStart();
  assert.deepEqual(preparations, ["/world"]);
  assert.equal(routeRequests.length, 1);
  activate(1);
  assert.deepEqual(
    navigations.map(({ to, focusDestination }) => [to, focusDestination]),
    [
      ["/world", true],
      ["/world", false],
    ],
  );
});

test("a skipped low-priority warmup can run after the connection recovers", async (t) => {
  const url = "/link-recovery-offline.bin";
  const { link, routeRequests, preparations } = mount(url);
  const connection = saveData(t);
  const request = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(null, { status: 204 }),
  );
  link.onFocus();
  await flush();
  assert.equal(request.mock.callCount(), 0);
  assert.equal(routeRequests.length, 0);
  assert.deepEqual(preparations, []);
  connection.saveData = false;
  await flush();
  assert.equal(request.mock.callCount(), 0, "no polling or automatic retry");
  link.onFocus();
  await flush();
  assert.equal(request.mock.callCount(), 1);
  assert.equal(routeRequests.length, 1);
  assert.deepEqual(preparations, ["/world"]);
  assert.equal(assets.assetsWarmed([url]), true);
});

for (const event of ["onFocus", "onTouchStart"]) {
  test(`the link retries a failed asset on the next ${event} without repeating success`, async (t) => {
    const url = `/link-recovery-${event}.webp`;
    const { link, routeRequests } = mount(url);
    let attempts = 0;
    const original = Object.getOwnPropertyDescriptor(globalThis, "Image");
    globalThis.Image = class {
      naturalWidth = 32;
      async decode() {
        if (++attempts === 1) throw new Error("temporary decode failure");
      }
    };
    t.after(() => {
      if (original) Object.defineProperty(globalThis, "Image", original);
      else delete globalThis.Image;
    });
    link[event]();
    link[event]();
    await flush();
    assert.equal(attempts, 1, "concurrent intent shares a request");
    assert.equal(assets.assetsWarmed([url]), false);
    link[event]();
    await flush();
    assert.equal(attempts, 2, "the same mounted link can try again");
    assert.equal(assets.assetsWarmed([url]), true);
    link[event]();
    await flush();
    assert.equal(attempts, 2);
    assert.equal(routeRequests.length, 1);
  });
}
