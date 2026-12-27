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
      if (name === "./route-scroll-guards")
        return { cancelHashAlignment: globals.cancelHashAlignment ?? (() => {}) };
      if (name === "react/jsx-runtime")
        return { jsx: (type, props) => ({ type, props }) };
      throw new Error(`Unexpected dependency: ${name}`);
    },
  });
  return exports.SkipLink();
}

test("the SSR skip link resolves real, focusable content across affected route layouts", () => {
  // Repository-relative paths also let the harness select this test for each target.
  const targets = [
    ["/download", "export-heading", "src/routes/download.tsx"],
    ["/form-archive", "form-archive-main", "src/routes/form-archive.tsx"],
    ["/login", "main-content", "src/components/account/login-page.tsx"],
    ["/search", "search-title", "src/components/search/search-page.tsx"],
    ["/staff-registration", "staff-registration-title", "src/routes/staff-registration.tsx"],
    ["/dream-chapter", "dream-title", "src/components/dream-chapter/dream-chapter.tsx"],
    ["/ex-saga-driver", "main", "src/components/ex-saga-driver/ex-saga-driver.tsx"],
    ["/rexonance-saga", "rxs-title", "src/components/rexonance-saga/rexonance-saga.tsx"],
    ["/rexonance-saga-s-quasar", "main", "src/components/teloboros-saga/teloboros-saga.tsx"],
    ["/extreme-saga", "exs-title", "src/components/extreme-saga/extreme-saga.tsx"],
    ["/far-from-saga", "ffs-title", "src/components/far-from-saga/far-from-saga.tsx"],
    ["/illusionculum-saga", "ics-title", "src/components/illusionculum-saga/illusionculum-saga.tsx"],
    ["/meta-unitas-saga", "mus-title", "src/components/meta-unitas-saga/meta-unitas-saga.tsx"],
    ["/final-stage", "fst-title", "src/components/final-stage/sweet-war.tsx"],
    ["/final-stage", "fst-title", "src/components/final-stage/final-stage.tsx"],
    ["/gallery", "gallery-title", "src/components/gallery/gallery-page.tsx"],
    ["/gallery-tours", "main", "src/components/gallery-tours/tours-page.tsx"],
    ["/exhibition", "main", "src/routes/exhibition.tsx"],
    ["/saga-cinema", "main", "src/components/saga-cinema/saga-cinema.tsx"],
    ["/library", "library-main", "src/components/library/library-page.tsx"],
    ["/transformation-lab", "lab-title", "src/components/transformation-lab/transformation-lab.tsx"],
    ["/world", "top", "src/components/world/world-home.tsx"],
    ["/world-map", "world-map-title", "src/components/world-map/world-map.tsx"],
    ...episodeMeta.EPISODE_ROUTE_META.map(({ no }) => [
      `/world/ep/${no}`,
      "episode-title",
      "src/components/world/episode-page.tsx",
    ]),
  ];
  for (const [path, id, component] of targets) {
    const link = skipFor(path);
    assert.equal(link.props.href, `#${id}`, path);
    assert.equal(skipFor(path.toUpperCase()).props.href, `#${id}`, path.toUpperCase());
    assert.equal(typeof link.props.onClick, "function", path);
    const source = read(component);
    const tags = source.match(/<(?:main|h1|section)\b[^>]*>/g) ?? [];
    const matches = tags.filter((tag) => tag.includes(`id="${id}"`));
    assert.equal(matches.length, 1, `unique reading target on ${path}`);
    assert.match(matches[0], /tabIndex=\{-1\}/);
    assert.match(matches[0], /data-skip-native-target/);
  }

  assert.equal(skipFor("/"), null);
  assert.equal(skipFor("/world/ep/99").props.href, "#main");
  assert.equal(skipFor("/World/EP/99").props.href, "#main");

  // The 404 and load-error pages are where "#main" lands for unknown paths.
  for (const path of ["src/lib/error-component.tsx", "src/lib/load-error-boundary.tsx"]) {
    const tags = read(path).match(/<main\b[^>]*>/g) ?? [];
    assert.equal(tags.length, 1, path);
    const [tag] = tags;
    assert.match(tag, /id="main"/);
    assert.match(tag, /tabIndex=\{-1\}/);
    assert.match(tag, /data-skip-native-target/);
  }
});

test("native scroll clearance and focus paint only apply to the active fragment", () => {
  const css = read("src/styles-route-transitions.css");
  assert.match(css, /\[data-skip-native-target\]:target\s*\{\s*scroll-margin-block-start: 96px;/);
  assert.match(css, /\[data-skip-native-target\]:target:focus-visible,[^{}]*\{\s*outline: 2px solid/);
  assert.match(
    css,
    /\.saga-cinema main\[data-skip-native-target\]:target:focus-visible \.logo-crop,[^{}]*\{\s*outline: 2px solid/,
  );
  const cover = read("src/styles-teloboros-saga.css");
  assert.match(cover, /\.tb-hero \{[^}]*overflow: clip;/);
  assert.match(cover, /\.tb-page \[data-skip-native-target\]:target\s*\{[^}]*var\(--tb-nav-offset\)/);
  assert.match(cover, /html\[data-mode="world"\] \.tb-page \[data-skip-native-target\]:target\s*\{[^}]*var\(--tb-nav-height\) \+ 12px - 96px/);
});

test("a hydrated keyboard skip stops a pending fragment jump before moving focus", () => {
  const events = [];
  const bounds = { top: -500, bottom: -440, height: 60, width: 300 };
  const heading = {
    matches: () => true,
    closest: () => null,
    dataset: {},
    getClientRects: () => [bounds],
    getBoundingClientRect: () => bounds,
    addEventListener() {},
    focus: () => events.push("focus"),
    scrollIntoView: () => events.push("align"),
  };
  const skip = skipFor("/world-map", {
    cancelHashAlignment: () => events.push("cancel"),
    document: { querySelectorAll: (s) => s === "main h1" ? [heading] : [] },
    window: { innerHeight: 844 },
    HTMLIFrameElement: class {},
  });
  skip.props.onClick({ detail: 0, preventDefault: () => events.push("prevent") });
  assert.deepEqual(events, ["prevent", "cancel", "focus", "align"]);
  assert.equal(heading.dataset.skipMark, "true");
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
