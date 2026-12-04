import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const compile = ts.transpileModule(read("src/components/skip-link.tsx"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

function skipFor(pathname) {
  const exports = {};
  runInNewContext(compile, {
    exports,
    require(name) {
      if (name === "@tanstack/react-router")
        return { useRouterState: ({ select }) => select({ location: { pathname } }) };
      if (name === "react/jsx-runtime")
        return { jsx: (type, props) => ({ type, props }) };
      throw new Error(`Unexpected dependency: ${name}`);
    },
  });
  return exports.SkipLink();
}

test("the SSR skip link resolves real, focusable content across affected route layouts", () => {
  const targets = [
    ["/dream-chapter", "dream-title", "dream-chapter/dream-chapter.tsx"],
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
    assert.match(matches[0], /tabIndex=\{-1\}[^>]*data-skip-native-target/);
  }

  assert.equal(skipFor("/"), null);
  assert.equal(skipFor("/gallery-tours").props.href, "#main");
  assert.equal(skipFor("/world/ep/99").props.href, "#main");
});

test("native scroll clearance and focus paint only apply to the active fragment", () => {
  const css = read("src/styles-route-transitions.css");
  assert.match(css, /\[data-skip-native-target\]:target\s*\{\s*scroll-margin-block-start: 96px;/);
  assert.match(css, /\[data-skip-native-target\]:target:focus-visible,[^{}]*\{\s*outline: 2px solid/);
});
