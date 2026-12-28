import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { Script, createContext } from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import * as data from "../src/components/dream-chapter/dream-chapter-data.ts";
import * as extra from "../src/components/dream-chapter/dream-chapter-extra-data.ts";
import * as reader from "../src/lib/dream-reader-state.js";
import * as phrases from "../src/lib/phrase-units.js";

const require = createRequire(import.meta.url);
const read = (relPath) => readFileSync(new URL(`../${relPath}`, import.meta.url), "utf8");

function loadTsxModule(path, overrides = {}) {
  const source = read(path);
  const exports = {};
  const context = createContext({
    exports,
    CustomEvent: globalThis.CustomEvent,
    IntersectionObserver: globalThis.IntersectionObserver,
    get document() {
      return globalThis.document;
    },
    get window() {
      return globalThis.window;
    },
    require(name) {
      if (name in overrides) return overrides[name];
      if (name === "./dream-chapter-data") return data;
      if (name === "./dream-chapter-extra-data") return extra;
      if (name === "@/lib/dream-reader-state.js") return reader;
      if (name === "@/lib/phrase-units.js") return phrases;
      if (name === "@/lib/dream-chapter-navigation.js") {
        return { mountDreamChapterNavigation: () => () => {} };
      }
      return require(name);
    },
  });
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  new Script(compiled).runInContext(context);
  return exports;
}

/** Minimal stateful React tree evaluator supporting React's render-phase setState retry. */
function createStatefulHarness(RootComponent, initialProps = {}) {
  const states = [];
  let cursor = 0;
  let rendering = false;
  let dirtyDuringRender = false;
  let props = initialProps;

  const MockReact = {
    ...React,
    useId: () => ":r0:",
    useRef: (init) => ({ current: init }),
    useEffect: () => {},
    useLayoutEffect: () => {},
    useState(init) {
      const idx = cursor++;
      if (!(idx in states)) {
        states[idx] = typeof init === "function" ? init() : init;
      }
      const setState = (next) => {
        const nextVal = typeof next === "function" ? next(states[idx]) : next;
        if (!Object.is(states[idx], nextVal)) {
          states[idx] = nextVal;
          if (rendering) dirtyDuringRender = true;
        }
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
    if (typeof node.type === "function") {
      return expand(node.type(node.props ?? {}));
    }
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
    render(nextProps = props) {
      props = nextProps;
      let tree;
      let passes = 0;
      do {
        dirtyDuringRender = false;
        cursor = 0;
        rendering = true;
        tree = expand(MockReact.createElement(RootComponent, props));
        rendering = false;
        passes++;
      } while (dirtyDuringRender && passes < 6);
      return {
        tree,
        findAll: (predicate) => findAll(tree, predicate),
      };
    },
    MockReact,
  };
}

test("dream-chapter-stage exports only components and covers all seven canonical cases with stagePhase, valid anchors and non-completion guard", () => {
  const stageMod = loadTsxModule("src/components/dream-chapter/dream-chapter-stage.tsx");
  assert.deepEqual(Object.keys(stageMod).sort(), ["DreamChapterStage", "DreamChronoBridge"]);

  const validPattern =
    /^#dream-(?:case-[0-6](?:-paragraph-[1-9]\d*)?|case-note-[0-6]|chronicle-case-[0-6])$/;

  const observedPhases = [];
  let case5Code = "";
  const case5Details = [];

  for (const episode of data.DREAM_CASES) {
    const html = renderToStaticMarkup(
      React.createElement(stageMod.DreamChronoBridge, { chapter: episode.no }),
    );
    const caseAttr = html.match(/data-case-phase="([^"]+)"/)?.[1];
    const stagePhase = html.match(/data-stage-phase="([^"]+)"/)?.[1];
    assert.equal(caseAttr, episode.no);
    assert.ok(stagePhase, `stagePhase for case ${episode.no}`);
    observedPhases.push(`${caseAttr}:${stagePhase}`);

    const code = html.match(/class="dream-chrono-bridge-code"[^>]*>([^<]+)</)?.[1] ?? "";
    const motif = html.match(/class="dream-chrono-bridge-motif"[^>]*>([^<]+)</)?.[1] ?? "";
    assert.ok(code.length > 0, `phase ${episode.no} code`);
    assert.ok(motif.length > 0, `phase ${episode.no} motif`);

    for (const laneClass of ["is-reality", "is-threshold", "is-dreamscape"]) {
      const laneBlock = html.match(
        new RegExp(`<article class="dream-chrono-lane ${laneClass}">([\\s\\S]*?)<\\/article>`),
      )?.[1];
      assert.ok(laneBlock, `${episode.no}.${laneClass}`);
      const head = laneBlock.match(/<h4>([^<]+)<\/h4>/)?.[1] ?? "";
      const detail = laneBlock.match(/<p>([^<]+)<\/p>/)?.[1] ?? "";
      const href = laneBlock.match(/<a href="([^"]+)"/)?.[1] ?? "";
      assert.ok(head.length > 4, `${episode.no}.${laneClass}.head`);
      assert.ok(detail.length >= 25, `${episode.no}.${laneClass}.detail`);
      assert.match(href, validPattern, `${episode.no}.${laneClass}.href`);
      if (episode.no === "5") case5Details.push(detail);
    }

    if (episode.no === "5") case5Code = code;
  }

  assert.deepEqual(observedPhases, [
    "0:intersect",
    "1:safeguard",
    "2:unlock",
    "3:dawn",
    "4:arrival",
    "5:revolt",
    "6:revolt",
  ]);
  assert.match(case5Code, /TAKE BACK THE SAKU\./);
  assert.doesNotMatch(
    case5Details.join(""),
    /奪還(?:に成功|を果た|を完了)|元の現実(?:へ|に)帰還を果た|全員が帰還|復活を遂げ/,
  );
});

test("SSR safety: DreamChronoBridge, DreamChapterStage and DreamStoryIndex render and handle clicks with no window/document", () => {
  let activeReact = React;
  const reactProxy = new Proxy(React, {
    get(_, prop) {
      return activeReact[prop];
    },
  });
  const jsxRuntime = require("react/jsx-runtime");
  const stageMod = loadTsxModule("src/components/dream-chapter/dream-chapter-stage.tsx", {
    react: reactProxy,
    "react/jsx-runtime": jsxRuntime,
  });
  const navMod = loadTsxModule("src/components/dream-chapter/dream-story-navigation.tsx", {
    react: reactProxy,
    "react/jsx-runtime": jsxRuntime,
    "./dream-chapter-stage": stageMod,
  });

  assert.equal(typeof globalThis.document, "undefined");

  const bridgeHtml = renderToStaticMarkup(
    React.createElement(stageMod.DreamChronoBridge, {
      chapter: "4",
      bookmarkCase: "2",
    }),
  );
  assert.match(bridgeHtml, /id="dream-chrono-bridge"/);
  assert.match(bridgeHtml, /data-case-phase="4"/);
  assert.match(bridgeHtml, /data-stage-phase="arrival"/);
  assert.match(bridgeHtml, /data-bridge-axis="all"/);
  assert.match(bridgeHtml, /ひび割れた紅月/);
  assert.match(bridgeHtml, /栞/);
  assert.equal((bridgeHtml.match(/class="dream-chrono-lane /g) ?? []).length, 3);

  const stageHtml = renderToStaticMarkup(
    React.createElement(stageMod.DreamChapterStage, { chapter: "5" }),
  );
  assert.match(stageHtml, /data-case="5"/);
  assert.match(stageHtml, /data-stage-case="5"/);
  assert.match(stageHtml, /data-stage-phase="revolt"/);
  // Single h3 inside .dream-chapter-stage contract (verify-dream-chapter-stage.mjs)
  assert.equal((stageHtml.match(/<h3\b/g) ?? []).length, 1);

  const indexHtml = renderToStaticMarkup(React.createElement(navMod.DreamStoryIndex));
  assert.match(indexHtml, /id="dream-chrono-bridge"/);
  assert.match(indexHtml, /id="dream-chapter-stage"/);
  assert.match(indexHtml, /aria-label="章の舞台"/);
  const navSection = indexHtml.match(/<nav[^>]*id="dream-chapter-index"[\s\S]*?<\/nav>/)?.[0];
  assert.ok(navSection);
  assert.equal((navSection.match(/href="#dream-case-[0-6]"/g) ?? []).length, 7);

  // Verify clicking a tab without global document/window does not throw
  const ssrHarness = createStatefulHarness(stageMod.DreamChronoBridge, { chapter: "0" });
  activeReact = ssrHarness.MockReact;
  const ssrView = ssrHarness.render();
  const case5Node = ssrView.findAll((n) => n.props?.["data-case-node"] === "5")[0];
  assert.ok(case5Node);
  assert.doesNotThrow(() => case5Node.props.onClick());
  activeReact = React;
});

test("3-axis filter switching and bidirectional DreamChronoBridge <-> DreamChapterStage + dataset.dreamPhase sync work", (t) => {
  const events = [];
  const docElement = { dataset: {} };
  const prevDoc = Object.getOwnPropertyDescriptor(globalThis, "document");
  const prevWin = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: { documentElement: docElement },
  });
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent(ev) {
        events.push(ev.detail);
      },
    },
  });
  t.after(() => {
    if (prevDoc) Object.defineProperty(globalThis, "document", prevDoc);
    else delete globalThis.document;
    if (prevWin) Object.defineProperty(globalThis, "window", prevWin);
    else delete globalThis.window;
  });

  let activeReact = React;
  const reactProxy = new Proxy(React, {
    get(_, prop) {
      return activeReact[prop];
    },
  });
  const jsxRuntime = require("react/jsx-runtime");
  const stageMod = loadTsxModule("src/components/dream-chapter/dream-chapter-stage.tsx", {
    react: reactProxy,
    "react/jsx-runtime": jsxRuntime,
  });
  const navMod = loadTsxModule("src/components/dream-chapter/dream-story-navigation.tsx", {
    react: reactProxy,
    "react/jsx-runtime": jsxRuntime,
    "./dream-chapter-stage": stageMod,
  });

  const harness = createStatefulHarness(navMod.DreamStoryIndex);
  activeReact = harness.MockReact;

  let view = harness.render();
  assert.equal(
    view.findAll((n) => n.type === "article" && String(n.props?.className).includes("dream-chrono-lane")).length,
    3,
  );

  for (const [axisLabel, expectedClass] of [
    ["現実・帰還", "is-reality"],
    ["境界・心層", "is-threshold"],
    ["夢境・幻想郷", "is-dreamscape"],
  ]) {
    const axisBtn = view
      .findAll((n) => n.type === "button" && n.props?.children === axisLabel)
      .at(0);
    assert.ok(axisBtn, axisLabel);
    axisBtn.props.onClick();
    view = harness.render();
    const lanes = view.findAll(
      (n) => n.type === "article" && String(n.props?.className).includes("dream-chrono-lane"),
    );
    assert.equal(lanes.length, 1, axisLabel);
    assert.ok(lanes[0].props.className.includes(expectedClass), expectedClass);
  }

  view
    .findAll((n) => n.type === "button" && n.props?.children === "三層並置")[0]
    .props.onClick();
  view = harness.render();
  assert.equal(
    view.findAll((n) => n.type === "article" && String(n.props?.className).includes("dream-chrono-lane")).length,
    3,
  );

  // Select Case 5 on DreamChronoBridge -> updates DreamChapterStage, dreamCase & dreamPhase
  const case5Tab = view.findAll((n) => n.props?.["data-case-node"] === "5")[0];
  assert.ok(case5Tab);
  case5Tab.props.onClick();
  view = harness.render();

  const stageSection = view.findAll((n) => n.props?.id === "dream-chapter-stage")[0];
  assert.equal(stageSection.props["data-case"], "5");
  assert.equal(stageSection.props["data-stage-case"], "5");
  assert.equal(stageSection.props["data-stage-phase"], "revolt");
  assert.equal(docElement.dataset.dreamCase, "5");
  assert.equal(docElement.dataset.dreamPhase, "revolt");
  assert.equal(docElement.dataset.dreamMood, "revolt");
  assert.ok(events.some((e) => e?.caseNo === "5" && e?.phase === "revolt" && e?.operated === true));

  const case6Tab = view.findAll((n) => n.props?.["data-case-node"] === "6")[0];
  assert.ok(case6Tab);
  case6Tab.props.onClick();
  view = harness.render();
  assert.equal(view.findAll((n) => n.props?.id === "dream-chapter-stage")[0].props["data-case"], "6");
  // Character 72 falls after the first オ. Both the visible preview and its
  // accessible name must include the rest of the quoted term.
  const guide = view.findAll((n) => n.props?.href === "#dream-case-6-paragraph-5")[0];
  const label = guide.props["aria-label"];
  assert.match(label, /『オムニアムカプセム』…$/u);
  const excerpt = label.slice(label.indexOf("：") + 1);
  assert.ok(view.findAll((n) => n.type === "span" && n.props.children === excerpt).length);
  assert.equal(docElement.dataset.dreamCase, "6");
  assert.equal(docElement.dataset.dreamPhase, "revolt");
  assert.ok(events.some((e) => e?.caseNo === "6" && e?.operated === true));

  // Select Case 3 on DreamChapterStage -> syncs DreamChronoBridge & dreamPhase back to dawn AND keeps data-operated="true"
  const stageButtons = view.findAll(
    (n) =>
      n.type === "button" &&
      typeof n.props?.["aria-label"] === "string" &&
      n.props["aria-label"].startsWith("CASE 3"),
  );
  assert.equal(stageButtons.length, 1);
  stageButtons[0].props.onClick();
  view = harness.render();

  const updatedStageSection = view.findAll((n) => n.props?.id === "dream-chapter-stage")[0];
  assert.equal(updatedStageSection.props["data-operated"], "true");
  assert.equal(updatedStageSection.props["data-case"], "3");

  const bridgeSection = view.findAll((n) => n.props?.id === "dream-chrono-bridge")[0];
  assert.equal(bridgeSection.props["data-case-phase"], "3");
  assert.equal(bridgeSection.props["data-stage-phase"], "dawn");
  assert.equal(docElement.dataset.dreamCase, "3");
  assert.equal(docElement.dataset.dreamPhase, "dawn");
  assert.equal(docElement.dataset.dreamMood, "dawn");
});

test("dream-chapter.tsx & stage CSS preserve crosslinks, zero full-width spaces, <=720ms animations and >=12px floor", () => {
  const chapterSource = read("src/components/dream-chapter/dream-chapter.tsx");
  assert.doesNotMatch(chapterSource, /\u3000/, "no full-width ideographic spaces");
  assert.doesNotMatch(chapterSource, /from "\.\/dream-chapter-stage"/);
  assert.match(chapterSource, /new CustomEvent\("dreamcasechange"/);
  assert.match(chapterSource, /href="#dream-chrono-bridge"/);
  assert.match(chapterSource, /to="\/riders\/saga"/);
  assert.match(chapterSource, /to="\/characters\/yoake-mamori"/);
  assert.match(chapterSource, /各章のあらすじには、物語の展開・ネタバレを含みます。/);
  const casesSlice = chapterSource.slice(
    chapterSource.indexOf('id="cases"'),
    chapterSource.indexOf('<footer className="dream-footer">'),
  );
  assert.doesNotMatch(
    casesSlice,
    /onPointer|onTouch|preventDefault|acquireViewportScrollLock|<dialog/,
  );

  const css = read("src/styles-dream-chapter-stage.css").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.match(css, /\.dream-chrono-bridge\b/);
  assert.match(css, /\.dream-chrono-bridge-nodes\s*\{[^}]*overflow-x: auto;[^}]*touch-action: pan-x pan-y pinch-zoom;/);
  assert.match(css, /\/dream-cinema-bamboo\.webp/);
  assert.match(css, /@media \(max-width: 700px\)/);
  assert.match(css, /@media \(max-width: 360px\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /@media \(forced-colors: active\)/);
  assert.match(css, /data-world-effects="economy"/);
  assert.match(css, /data-world-effects="saver"/);
  assert.match(css, /data-world-effects="static"/);
  assert.doesNotMatch(css, /!important|\binfinite\b/);

  for (const [, dur] of css.matchAll(/animation:\s*[\w-]+\s+(\d+)ms/g)) {
    assert.ok(Number(dur) <= 720, `animation exceeds 720ms: ${dur}ms`);
  }

  for (const [, size] of css.matchAll(/font-size:\s*([^;]+);/g)) {
    const min =
      size.match(/^clamp\((\d+(?:\.\d+)?)px/)?.[1] ?? size.match(/^(\d+(?:\.\d+)?)px$/)?.[1];
    if (min != null) assert.ok(Number(min) >= 12, `font-size below 12px: ${size}`);
  }
});
