import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const compile = ts.transpileModule(read("src/components/skip-link.tsx"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
// The skip link reads the episode route's own published-number check.
const episodeMeta = {};
runInNewContext(
  ts.transpileModule(read("src/lib/episode-route-meta.ts"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText,
  { exports: episodeMeta },
);

function skipFor(pathname, globals = {}) {
  const exports = {};
  runInNewContext(compile, {
    exports,
    ...globals,
    require(name) {
      if (name === "@tanstack/react-router")
        return { useRouterState: ({ select }) => select({ location: { pathname } }) };
      if (name === "@/lib/episode-route-meta") return episodeMeta;
      if (name === "react/jsx-runtime")
        return { jsx: (type, props) => ({ type, props }) };
      throw new Error(`Unexpected dependency: ${name}`);
    },
  });
  return exports.SkipLink();
}

test("the SSR skip link resolves real, focusable content across affected route layouts", () => {
  const targets = [
    ["/download", "export-heading", "../routes/download.tsx"],
    ["/form-archive", "form-archive-main", "../routes/form-archive.tsx"],
    ["/login", "main-content", "account/login-page.tsx"],
    ["/search", "search-title", "search/search-page.tsx"],
    ["/staff-registration", "staff-registration-title", "../routes/staff-registration.tsx"],
    ["/dream-chapter", "dream-title", "dream-chapter/dream-chapter.tsx"],
    ["/rexonance-saga", "rxs-title", "rexonance-saga/rexonance-saga.tsx"],
    ["/extreme-saga", "exs-title", "extreme-saga/extreme-saga.tsx"],
    ["/far-from-saga", "ffs-title", "far-from-saga/far-from-saga.tsx"],
    ["/illusionculum-saga", "ics-title", "illusionculum-saga/illusionculum-saga.tsx"],
    ["/meta-unitas-saga", "mus-title", "meta-unitas-saga/meta-unitas-saga.tsx"],
    ["/final-stage", "fst-title", "final-stage/final-stage.tsx"],
    ["/gallery", "gallery-title", "gallery/gallery-page.tsx"],
    ["/library", "library-main", "library/library-page.tsx"],
    ["/transformation-lab", "lab-title", "transformation-lab/transformation-lab.tsx"],
    ["/world", "top", "world/world-home.tsx"],
    ["/world-map", "world-map-title", "world-map/world-map.tsx"],
    ...Array.from({ length: 6 }, (_, i) => [
      `/world/ep/0${i + 1}`,
      "episode-title",
      "world/episode-page.tsx",
    ]),
  ];
  for (const [path, id, component] of targets) {
    const link = skipFor(path);
    assert.equal(link.props.href, `#${id}`, path);
    assert.equal(typeof link.props.onClick, "function", path);
    const source = read(`src/components/${component}`);
    const tags = source.match(/<(?:main|h1|section)\b[^>]*>/g) ?? [];
    const matches = tags.filter((tag) => tag.includes(`id="${id}"`));
    assert.equal(matches.length, 1, `unique reading target on ${path}`);
    assert.match(matches[0], /tabIndex=\{-1\}/);
    assert.match(matches[0], /data-skip-native-target/);
  }

  assert.equal(skipFor("/"), null);
  assert.equal(skipFor("/gallery-tours").props.href, "#main");
  assert.equal(skipFor("/world/ep/99").props.href, "#main");
  // Every published episode, not a fixed range, takes the episode heading.
  for (const { no } of episodeMeta.EPISODE_ROUTE_META) {
    assert.equal(skipFor(`/world/ep/${no}`).props.href, "#episode-title", no);
  }

  // The 404 and load-error pages are where "#main" lands for unknown paths.
  const errorPages = read("src/lib/error-component.tsx").match(/<main\b[^>]*>/g) ?? [];
  assert.equal(errorPages.length, 2);
  for (const tag of errorPages) {
    assert.match(tag, /id="main"/);
    assert.match(tag, /tabIndex=\{-1\}/);
    assert.match(tag, /data-skip-native-target/);
  }
});

test("native scroll clearance and focus paint only apply to the active fragment", () => {
  const css = read("src/styles-route-transitions.css");
  assert.match(css, /\[data-skip-native-target\]:target\s*\{\s*scroll-margin-block-start: 96px;/);
  assert.match(css, /\[data-skip-native-target\]:target:focus-visible,[^{}]*\{\s*outline: 2px solid/);
});

test("hydrated skips use the archive's ready frame, otherwise its reading landmark", () => {
  class Frame {}
  const bounds = { top: 100, bottom: 500, width: 400, height: 400 };
  const main = {};
  const frame = new Frame();
  let focused;
  for (const el of [main, frame]) {
    Object.assign(el, {
      matches: () => true,
      closest: () => null,
      getClientRects: () => [bounds],
      getBoundingClientRect: () => bounds,
      addEventListener() {},
      focus: () => { focused = el; },
    });
  }
  for (const inert of [true, false]) {
    const document = {
      querySelectorAll(selector) {
        if (selector === "main iframe[title]") return [frame];
        if (selector === "main iframe[title]:not([inert])") return inert ? [] : [frame];
        return [];
      },
      querySelector(selector) { return selector === "main" ? main : null; },
    };
    const link = skipFor("/form-archive", {
      document,
      window: { innerHeight: 800 },
      HTMLIFrameElement: Frame,
    });
    link.props.onClick({ detail: 1, preventDefault() {} });
    assert.equal(focused, inert ? main : frame);
  }
});
