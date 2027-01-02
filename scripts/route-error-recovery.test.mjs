import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import { lazyRouteComponent } from "@tanstack/react-router";
import * as React from "react";
import ts from "typescript";
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import * as jsx from "react/jsx-runtime";
import { ZEUS_SURFACE_EVENT } from "../src/lib/zeus-surface.ts";

const source = readFileSync(new URL("../src/lib/load-error-boundary.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/styles-load-error.css", import.meta.url), "utf8");
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

function mount(server = false) {
  let reloads = 0;
  let subscribe;
  const page = new EventTarget();
  page.document = Object.assign(new EventTarget(), { activeElement: null });
  page.location = { reload: () => reloads++ };
  page.navigator = { onLine: true };
  const client = {
    useSyncExternalStore(watch, read) {
      subscribe = watch;
      return read();
    },
  };
  const exports = {};
  runInNewContext(code, {
    exports,
    window: server ? undefined : page,
    require: (name) => {
      if (name === "react") return server ? React : client;
      if (name === "react/jsx-runtime") return jsx;
      if (name === "lucide-react") return { TriangleAlert: () => null };
      if (name === "@/lib/zeus-surface") return { ZEUS_SURFACE_EVENT };
      assert.equal(name, "@/styles-load-error.css?url");
      return { default: "/load-error.css" };
    },
  });
  return {
    component: exports.AppErrorComponent,
    page,
    reloads: () => reloads,
    watch: (notify) => subscribe(notify),
  };
}

function find(element, type) {
  if (!element || typeof element !== "object") return null;
  if (element.type === type) return element;
  const children = element.props?.children;
  for (const child of Array.isArray(children) ? children : [children]) {
    const found = find(child, type);
    if (found) return found;
  }
  return null;
}

test("failed routes provide Japanese recovery without displaying internal error details", () => {
  const { component } = mount();
  const html = renderToStaticMarkup(component({ error: new Error("private module URL") }));
  assert.match(html, /ページを読み込めませんでした/);
  assert.match(html, /ページを再読み込み/);
  assert.match(html, /href="\/world"/);
  assert.doesNotMatch(html, /private module URL|Something went wrong/);
  assert.match(html, /aria-labelledby="load-error-heading"/);
});

test("retry creates a fresh document instead of reusing a rejected module promise", () => {
  const ui = mount();
  const tree = ui.component();
  const button = find(tree, "button");
  assert.equal(button.props.type, "button");
  button.props.onClick();
  assert.equal(ui.reloads(), 1);
  assert.equal(find(tree, "a").props.href, "/world");
});

test("the recovery sheet is isolated, static and has visible 48px controls", () => {
  assert.match(source, /href=\{loadErrorCss\}/);
  const sheet = find(mount().component(), "link");
  assert.equal(sheet.props.precedence, undefined, "the sheet cannot suspend the error controls");
  assert.match(source, /min-h-12/, "controls retain touch targets before the sheet loads");
  const base = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
  assert.match(
    base,
    /\.app-load-error-actions :where\(a, button\)\s*\{\s*text-decoration: underline;/,
  );
  assert.match(css, /min-height: 48px/);
  assert.match(css, /:focus-visible[\s\S]*?outline: 3px solid/);
  assert.doesNotMatch(css, /@keyframes|animation:|backdrop-filter:/);
});

test("offline recovery waits for a fresh request, even if connectivity changes during a click", () => {
  const ui = mount();
  const button = find(ui.component(), "button");
  let updates = 0;
  const stop = ui.watch(() => updates++);
  let moved = 0;
  ui.page.document.activeElement = {
    matches: (selector) => selector === ".app-load-error-actions button",
    closest: (selector) =>
      selector === "main" && { focus: ({ preventScroll }) => (moved += Number(preventScroll)) },
  };
  ui.page.navigator.onLine = false;
  button.props.onClick();
  assert.equal(ui.reloads(), 0, "an already rendered control checks again at activation");
  ui.page.dispatchEvent(new Event("offline"));
  assert.equal(moved, 1);
  const offline = ui.component();
  assert.equal(find(offline, "button").props.disabled, true);
  assert.match(renderToStaticMarkup(offline), /オフラインです。/);
  ui.page.navigator.onLine = true;
  ui.page.dispatchEvent(new Event("online"));
  assert.equal(updates, 2);
  assert.equal(moved, 1);
  assert.equal(ui.reloads(), 0, "restoring connectivity does not reload the current document");
  const restored = find(ui.component(), "button");
  assert.equal(restored.props.disabled, false);
  restored.props.onClick();
  assert.equal(ui.reloads(), 1);
  stop();
  ui.page.dispatchEvent(new Event("offline"));
  ui.page.dispatchEvent(new Event("online"));
  assert.equal(updates, 2, "both listeners leave with the error page");
});

test("the router renders one synchronous error page while the lazy 404 stalls or fails", async () => {
  const routerSource = readFileSync(new URL("../src/router.tsx", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(routerSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const exports = {};
  const missing = Promise.withResolvers();
  let loads = 0;
  runInNewContext(outputText, {
    exports,
    require(name) {
      if (name === "@tanstack/react-router") return { createRouter: (o) => o, lazyRouteComponent };
      if (name === "./routeTree.gen") return {};
      if (name === "@/lib/route-initial-hash-scroll.js") return { preserveInitialHashScroll: () => false };
      if (name === "@/lib/opened-place.js") return { holdsOpenedPlace: () => false };
      if (name === "@/lib/load-error-boundary") return { AppErrorComponent: mount(true).component };
      if (name === "@/lib/offline-chunk-failure") return { nameOfflineChunkFailures: () => {} };
      assert.equal(name, "@/lib/error-component");
      loads++;
      return missing.promise;
    },
  });
  const router = exports.getRouter();
  const render = () =>
    renderToString(
      jsx.jsx(router.defaultErrorComponent, {
        error: new Error("private route details"),
      }),
    );
  const first = render();
  assert.match(first, /<main id="main" tabindex="-1" data-skip-native-target=""/);
  assert.match(first, /class="app-load-error-panel/);
  assert.match(first, /ページを再読み込み/);
  assert.deepEqual(
    Array.from(first.matchAll(/<a [^>]*href="([^"]+)"/g), (m) => m[1]),
    ["/world", "/library", "/search"],
  );
  assert.doesNotMatch(first, /private route details|<template|<img|<script|data-precedence/);
  assert.equal(loads, 0, "normal startup and error recovery never fetch the 404 graph");
  const preload = router.defaultNotFoundComponent.preload();
  await new Promise(setImmediate);
  assert.equal(loads, 1);
  assert.equal(render(), first);
  missing.reject(new Error("Failed to fetch dynamically imported module: private URL"));
  await preload;
  assert.equal(render(), first);
});

for (const type of ["pageshow", "visibilitychange", "focus"]) {
  test(`a route error rechecks offline state on ${type} without an online event`, () => {
    const ui = mount();
    const { page } = ui;
    const target = type === "visibilitychange" ? page.document : page;
    const restore = () => {
      const event = new Event(type);
      if (type === "pageshow") Object.defineProperty(event, "persisted", { value: true });
      target.dispatchEvent(event);
    };
    let button = find(ui.component(), "button");
    const stop = ui.watch(() => { button = find(ui.component(), "button"); });
    let moved = 0;
    page.document.activeElement = {
      matches: (selector) => selector === ".app-load-error-actions button",
      closest: () => ({ focus: ({ preventScroll }) => (moved += Number(preventScroll)) }),
    };
    page.navigator.onLine = false;
    restore();
    assert.equal(button.props.disabled, true);
    assert.equal(moved, 1);
    page.navigator.onLine = true;
    restore();
    assert.equal(button.props.disabled, false);
    assert.equal(moved, 1);
    assert.equal(ui.reloads(), 0);
    button.props.onClick();
    assert.equal(ui.reloads(), 1);
    stop();
    page.navigator.onLine = false;
    restore();
    assert.equal(moved, 1, "the detached page has stopped listening");
    assert.equal(button.props.disabled, false);
  });
}

test("a page held on the way out is loaded again, the 404 page only when it is the one shown", async () => {
  const { outputText } = ts.transpileModule(
    readFileSync(new URL("../src/router.tsx", import.meta.url), "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } },
  );
  const exports = {};
  const window = {};
  const routesById = {};
  const state = { matches: [] };
  const retried = [];
  let retry;
  let loads = 0;
  runInNewContext(outputText, {
    exports,
    window,
    require(name) {
      if (name === "@tanstack/react-router")
        return { createRouter: (o) => ({ ...o, routesById, state }), lazyRouteComponent };
      if (name === "./routeTree.gen") return {};
      if (name === "@/lib/route-initial-hash-scroll.js") return { preserveInitialHashScroll: () => false };
      if (name === "@/lib/opened-place.js") return { holdsOpenedPlace: () => false };
      if (name === "@/lib/load-error-boundary") return { AppErrorComponent: () => null };
      if (name === "@/lib/offline-chunk-failure")
        return {
          nameOfflineChunkFailures: (view) => assert.equal(view, window),
          holdDepartingPage: (view, again) => { assert.equal(view, window); retry = again; },
          retryRoutes: async (routes, matches) => { retried.push([routes, matches]); },
        };
      assert.equal(name, "@/lib/error-component");
      loads++;
      return Promise.reject(new Error("Failed to fetch dynamically imported module: private URL"));
    },
  });
  exports.getRouter();
  state.matches = [{ routeId: "__root__", status: "success" }];
  await retry();
  assert.equal(loads, 0, "a known page never fetches the 404 graph");
  for (const match of [{ _notFound: true }, { status: "notFound" }]) {
    state.matches = [match];
    await retry();
  }
  assert.equal(loads, 2);
  assert.ok(retried.every(([routes]) => routes === routesById));
  assert.equal(retried.at(-1)[1], state.matches, "the matches of the moment, not of the start");
});
