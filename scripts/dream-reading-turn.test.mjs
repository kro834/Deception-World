import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { Script, createContext } from "node:vm";
import React from "react";
import ts from "typescript";
import {
  DREAM_CASES,
  DREAM_CHARACTERS,
} from "../src/components/dream-chapter/dream-chapter-data.ts";
import { selectDreamQuoteRange } from "../src/components/dream-chapter/dream-quote-range.ts";
import {
  DREAM_READER_STORAGE_KEY,
  validateDreamReaderState,
} from "../src/lib/dream-reader-state.js";

const require = createRequire(import.meta.url);
const read = (relPath) => readFileSync(new URL(`../${relPath}`, import.meta.url), "utf8");

function createRoomHarness(initialCase = "1") {
  const states = [];
  let cursor = 0;
  let activeReact = React;

  const reactProxy = new Proxy(React, {
    get(_, prop) {
      return activeReact[prop];
    },
  });
  const jsxRuntime = require("react/jsx-runtime");

  const code = ts.transpileModule(read("src/components/dream-chapter/dream-reading-room.tsx"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;

  const exports = {};
  const context = createContext({
    exports,
    localStorage: {
      getItem: () =>
        JSON.stringify({
          version: 1,
          size: "standard",
          spacing: "standard",
          bookmark: { caseNo: initialCase, paragraph: 1 },
        }),
      setItem() {},
    },
    require(specifier) {
      if (specifier === "react") return reactProxy;
      if (specifier === "react/jsx-runtime") return jsxRuntime;
      if (specifier === "@tanstack/react-router")
        return { useRouter: () => ({ history: { subscribe: () => () => {} } }) };
      if (specifier === "@/lib/viewport-scroll-lock.js")
        return { acquireViewportScrollLock: () => () => {} };
      if (specifier === "@/lib/dream-reader-state.js")
        return {
          DREAM_READER_STORAGE_KEY,
          DREAM_READER_DEFAULTS: { size: "standard", spacing: "standard", bookmark: null },
          validateDreamReaderState,
        };
      if (specifier === "./dream-quote-range") return { selectDreamQuoteRange };
      if (specifier === "./dream-dialog-history") return { claimDreamDialogEntry: () => () => {} };
      if (specifier === "./dream-chapter-data") return { DREAM_CASES, DREAM_CHARACTERS };
      return require(specifier);
    },
  });
  new Script(code, { filename: "dream-reading-room.tsx" }).runInContext(context);

  activeReact = {
    ...React,
    useId: () => ":r0:",
    useRef: (init) => ({ current: init }),
    useEffect: () => {},
    useLayoutEffect: () => {},
    useCallback: (fn) => fn,
    useState(init) {
      const idx = cursor++;
      if (!(idx in states)) {
        states[idx] = typeof init === "function" ? init() : init;
      }
      const setState = (next) => {
        states[idx] = typeof next === "function" ? next(states[idx]) : next;
      };
      return [states[idx], setState];
    },
  };

  function expand(node) {
    if (
      node == null ||
      typeof node === "boolean" ||
      typeof node === "string" ||
      typeof node === "number"
    ) {
      return node;
    }
    if (Array.isArray(node)) return node.map(expand);
    if (typeof node.type === "function") return expand(node.type(node.props ?? {}));
    const children = node.props?.children;
    const expandedChildren =
      children === undefined
        ? undefined
        : Array.isArray(children)
          ? children.map(expand)
          : expand(children);
    return { ...node, props: { ...node.props, children: expandedChildren } };
  }

  function findAll(node, predicate, out = []) {
    if (!node || typeof node !== "object") return out;
    if (Array.isArray(node)) {
      node.forEach((child) => findAll(child, predicate, out));
      return out;
    }
    if (predicate(node)) out.push(node);
    if (node.props?.children !== undefined) findAll(node.props.children, predicate, out);
    return out;
  }

  return {
    render(props = { trigger: null, onClose() {} }) {
      cursor = 0;
      const tree = expand(activeReact.createElement(exports.DreamReadingRoom, props));
      return {
        tree,
        findAll: (predicate) => findAll(tree, predicate),
      };
    },
  };
}

test("DreamReadingRoom sets data-turn-direction='next' | 'prev' across chapter buttons, select and footer pager", () => {
  const harness = createRoomHarness("1");

  // Initial open has no turn direction.
  let view = harness.render();
  let paper = view.findAll((n) => n.props?.className === "dream-reading-paper")[0];
  assert.equal(paper.props["data-turn-direction"], undefined);
  assert.equal(view.tree.props["data-turn-direction"], undefined);

  // Next button (1 -> 2): data-turn-direction="next"
  const nextBtn = view
    .findAll((n) => n.type === "button" && n.props?.children === "次の章 →")
    .at(0);
  assert.ok(nextBtn);
  nextBtn.props.onClick();
  view = harness.render();
  paper = view.findAll((n) => n.props?.className === "dream-reading-paper")[0];
  assert.equal(paper.props["data-turn-direction"], "next");
  assert.equal(view.tree.props["data-turn-direction"], "next");

  // Prev button (2 -> 1): data-turn-direction="prev"
  const prevBtn = view
    .findAll((n) => n.type === "button" && n.props?.children === "← 前の章")
    .at(0);
  assert.ok(prevBtn);
  prevBtn.props.onClick();
  view = harness.render();
  paper = view.findAll((n) => n.props?.className === "dream-reading-paper")[0];
  assert.equal(paper.props["data-turn-direction"], "prev");
  assert.equal(view.tree.props["data-turn-direction"], "prev");

  // Select dropdown jump forward (1 -> 5): data-turn-direction="next"
  const chapterSelect = view
    .findAll(
      (n) =>
        n.type === "label" &&
        n.props?.className === "dream-reading-chapter-select",
    )[0]
    .props.children.find((child) => child?.type === "select");
  chapterSelect.props.onChange({ target: { value: "5" } });
  view = harness.render();
  paper = view.findAll((n) => n.props?.className === "dream-reading-paper")[0];
  assert.equal(paper.props["data-turn-direction"], "next");

  // Sidebar chapter button backward (5 -> 3): data-turn-direction="prev"
  const sidebarButtons = view.findAll(
    (n) =>
      n.type === "nav" && n.props?.className === "dream-reading-chapters",
  )[0].props.children;
  sidebarButtons[3].props.onClick();
  view = harness.render();
  paper = view.findAll((n) => n.props?.className === "dream-reading-paper")[0];
  assert.equal(paper.props["data-turn-direction"], "prev");

  // Clicking the already active chapter (3 -> 3) preserves current turn state without throwing.
  sidebarButtons[3].props.onClick();
  view = harness.render();
  paper = view.findAll((n) => n.props?.className === "dream-reading-paper")[0];
  assert.equal(paper.props["data-turn-direction"], "prev");
});

test("styles-dream-reader.css directional washi slide obeys <=320ms, motion gates, zero !important/infinite/fixed/sticky and balanced syntax", () => {
  const rawCss = read("src/styles-dream-reader.css");
  assert.doesNotMatch(rawCss, /!important/);
  assert.doesNotMatch(rawCss, /\binfinite\b/);
  assert.doesNotMatch(rawCss, /position:\s*(?:fixed|sticky)/);

  const css = rawCss.replace(/\/\*[\s\S]*?\*\//g, "");
  let depth = 0;
  for (const ch of css) {
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      assert.ok(depth >= 0, "unbalanced closing brace in styles-dream-reader.css");
    }
  }
  assert.equal(depth, 0, "all CSS blocks are balanced");

  assert.match(css, /\.dream-reading-paper\[data-turn-direction="next"\]/);
  assert.match(css, /\.dream-reading-paper\[data-turn-direction="prev"\]/);
  assert.match(css, /@media \(prefers-reduced-motion: no-preference\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /data-world-effects="economy"/);
  assert.match(css, /data-world-effects="saver"/);
  assert.match(css, /data-world-effects="static"/);
  assert.match(css, /data-motion-enabled="false"/);
  assert.match(css, /@media \(forced-colors: active\)/);

  const durations = [...css.matchAll(/animation:\s*[\w-]+\s+(\d+)ms/g)].map((m) => Number(m[1]));
  assert.ok(durations.length >= 3, "defines next, prev and luster finite animations");
  for (const dur of durations) {
    assert.ok(dur <= 320, `animation duration ${dur}ms must stay <= 320ms`);
  }

  // Verify horizontal shift stays strictly within .dream-reading-scroll padding (12px mobile / 20px+ desktop)
  // and vertical Y shift is 0 so Playwright scrollWidth and glyph-anchor tests remain invariant.
  assert.match(css, /translate3d\(var\(--room-turn-offset,\s*10px\),\s*0,\s*0\)/);
  assert.match(css, /translate3d\(calc\(var\(--room-turn-offset,\s*10px\)\s*\*\s*-1\),\s*0,\s*0\)/);
});
