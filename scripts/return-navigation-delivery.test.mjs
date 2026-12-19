import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import React from "react";
import { renderToString } from "react-dom/server";
import ts from "typescript";
import { RECORD_RETURN_KEY } from "../src/lib/record-return-state.ts";
import { EPISODE_SCENE_NATIVE_KEY } from "../src/lib/episode-scene-early-link.js";

const root = readFileSync(new URL("../src/routes/__root.tsx", import.meta.url), "utf8");
const tree = ts.createSourceFile("root.tsx", root, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const gate = tree.statements.find(
  (n) => ts.isFunctionDeclaration(n) && n.name?.text === "InquiryNavigation",
);
assert.ok(gate);
const code = ts.transpileModule(gate.getText(tree), {
  fileName: "entry.tsx",
  compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
}).outputText;
const make = new Function(
  "React",
  "useRouterState",
  "useState",
  "useEffect",
  "OptionalPartBoundary",
  "Suspense",
  "LazyInquiryNavigation",
  "window",
  "performance",
  "RECORD_RETURN_KEY",
  "EPISODE_SCENE_NATIVE_KEY",
  code + "\nreturn InquiryNavigation;",
);
const pages = ["/world", "/dream-chapter", "/gallery"];
const address = (href, state = {}) => ({
  href,
  pathname: new URL(href, "https://example.test").pathname,
  state: { __TSR_key: "one", __TSR_index: 2, ...state },
});
const boundary = ({ children }) => children;

function mount(
  first,
  { type = "navigate", storage = {}, entry = first.state, raw = first.href } = {},
) {
  let location = first;
  const window = {
    location: new URL(raw, "https://example.test"),
    history: { state: entry },
    sessionStorage: { getItem: (key) => storage[key] ?? null },
  };
  const performance = { getEntriesByType: () => (type ? [{ type }] : []) };
  const useRouterState = ({ select }) => select({ location });
  const select = () => {};
  let initialized = false;
  let current, after, dirty;
  const useState = (init) => {
    if (!initialized) {
      initialized = true;
      current = init();
    }
    return [
      current,
      (value) => {
        dirty = current !== value;
        current = value;
      },
    ];
  };
  const component = make(
    React,
    useRouterState,
    useState,
    (fn) => {
      after = fn;
    },
    boundary,
    React.Suspense,
    select,
    window,
    performance,
    RECORD_RETURN_KEY,
    EPISODE_SCENE_NATIVE_KEY,
  );
  const render = (next) => {
    if (next) {
      location = next;
      window.history.state = next.state;
      window.location = new URL(next.href, "https://example.test");
    }
    for (let i = 0; i < 3; i++) {
      dirty = false;
      const element = component();
      after?.();
      if (!dirty) return element?.props.children.props.children?.type === select;
    }
    throw Error("the return boundary did not settle");
  };
  const markup = (client) => {
    const Page = make(
      React,
      useRouterState,
      React.useState,
      React.useEffect,
      boundary,
      React.Suspense,
      () => (location.href.includes("?guide=") ? React.createElement("nav", null, "guide") : null),
      client ? window : undefined,
      performance,
      RECORD_RETURN_KEY,
      EPISODE_SCENE_NATIVE_KEY,
    );
    return renderToString(React.createElement(Page));
  };
  return { render, markup };
}

test("only a plain initial visit skips the return module, with the same server boundary", () => {
  for (const page of pages) {
    const ui = mount(address(page), {
      storage: {
        "deception-world:mirage-boot:v1": "1",
        dw_legacy_retirement_v1_done: "1",
        "tsr-scroll-restoration-v1_3": "{}",
      },
    });
    assert.equal(ui.render(), false);
    assert.equal(ui.render(address(page)), false);
    assert.equal(ui.markup(false), ui.markup(true));
    const guide = mount(address(page + "?guide=keepers"));
    assert.equal(guide.render(), true);
    assert.match(guide.markup(false), /<nav>guide<\/nav>/);
    assert.equal(guide.markup(false), guide.markup(true));
    for (const suffix of ["#chapter", "?q=title", "/"]) {
      assert.equal(mount(address(page + suffix)).render(), true);
      assert.equal(mount(address(page), { raw: page + suffix }).render(), true);
    }
  }
  for (const href of ["/", "/?opening=1"]) assert.equal(mount(address(href)).render(), false);
  for (const href of ["/library", "/search", "/world-map", "/world/ep/07", "/riders/saga"])
    assert.equal(mount(address(href)).render(), true);
});

test("a stored, uncertain or rebuilt visit mounts the existing return owner immediately", () => {
  const start = address("/world");
  const blocked = {
    get [RECORD_RETURN_KEY]() {
      throw Error("storage blocked");
    },
  };
  for (const options of [
    { type: "back_forward" },
    { type: "reload" },
    { type: "" },
    { storage: { [RECORD_RETURN_KEY]: "{}" } },
    { storage: { [EPISODE_SCENE_NATIVE_KEY]: "" } },
    { storage: blocked },
    { entry: null },
    { entry: { ...start.state, __TSR_key: "two" } },
    { entry: { ...start.state, __TSR_index: 3 } },
    { entry: { ...start.state, episodeSceneDocumentJourney: {} } },
    { entry: { ...start.state, episodeSceneJourney: {} } },
  ])
    assert.equal(mount(start, options).render(), true);
  for (const state of [{ __TSR_index: undefined }, { __TSR_key: undefined }])
    assert.equal(mount(address("/world", state)).render(), true);
});

test("a later chapter, result, guide or same-URL entry never sleeps again on Back", () => {
  const start = address("/world");
  for (const next of [
    address("/world#records"),
    address("/world?guide=keepers"),
    address("/world", { __TSR_key: "other" }),
    address("/world", { __TSR_index: 4 }),
    address("/world", { episodeSceneJourney: {} }),
    address("/world", { episodeSceneDocumentJourney: {} }),
    address("/search"),
    address("/library"),
    address("/gallery"),
    address("/dream-chapter"),
    address("/world/ep/07"),
  ]) {
    const ui = mount(start);
    assert.equal(ui.render(), false);
    assert.equal(ui.render(next), true);
    assert.equal(ui.render(start), true);
  }
});
