import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, isAbsolute, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { Script, createContext } from "node:vm";

const localRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = existsSync(resolve(localRoot, "package.json")) ? localRoot : process.cwd();
const require = createRequire(resolve(repoRoot, "package.json"));
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

function resolveFile(relativePath) {
  const staged = resolve(localRoot, relativePath);
  if (existsSync(staged)) return staged;
  return resolve(repoRoot, relativePath);
}

const read = (relativePath) => readFileSync(resolveFile(relativePath), "utf8");

// Target files explicitly tracked for scripts/harness.mjs selection:
const READING_ROOM_PATH = "src/components/dream-chapter/dream-reading-room.tsx";
const SCREENING_ROOM_PATH = "src/components/dream-chapter/dream-screening-room.tsx";
const SCREENING_CSS_PATH = "src/components/dream-chapter/dream-screening-room.css";
const READER_CSS_PATH = "src/styles-dream-reader.css";
const DREAM_ROUTE_PATH = "src/routes/dream-chapter.tsx";
const GLOSSARY_LIB_PATH = "src/lib/dream-glossary-search.ts";
const GLOSSARY_SEARCH_PATH = "src/components/dream-chapter/dream-glossary-search.tsx";
const DREAM_EXTRA_PATH = "src/components/dream-chapter/dream-chapter-extra.tsx";

const moduleCache = new Map();

function resolveModuleCandidate(baseDir, specifier) {
  const relativeFromRoot = specifier.startsWith("@/")
    ? `src/${specifier.slice(2)}`
    : null;
  const candidates = relativeFromRoot
    ? [
        relativeFromRoot,
        `${relativeFromRoot}.ts`,
        `${relativeFromRoot}.tsx`,
        `${relativeFromRoot}.js`,
      ].map((rel) => resolveFile(rel))
    : (() => {
        const direct = resolve(baseDir, specifier);
        const relDir = baseDir.startsWith(`${localRoot}/`)
          ? baseDir.slice(localRoot.length + 1)
          : baseDir.startsWith(`${repoRoot}/`)
            ? baseDir.slice(repoRoot.length + 1)
            : null;
        const baseCandidates = [direct, `${direct}.ts`, `${direct}.tsx`, `${direct}.js`];
        if (!relDir) return baseCandidates;
        const relSpec = resolve("/", relDir, specifier).slice(1);
        return [
          ...[relSpec, `${relSpec}.ts`, `${relSpec}.tsx`, `${relSpec}.js`].map((rel) =>
            resolveFile(rel),
          ),
          ...baseCandidates,
        ];
      })();

  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

function loadTsModule(relativeOrAbsolutePath, overrides = {}, globals = {}) {
  const absolutePath = isAbsolute(relativeOrAbsolutePath)
    ? relativeOrAbsolutePath
    : resolveFile(relativeOrAbsolutePath);
  const cacheable = Object.keys(overrides).length === 0 && Object.keys(globals).length === 0;
  if (cacheable && moduleCache.has(absolutePath)) return moduleCache.get(absolutePath);

  const code = ts.transpileModule(readFileSync(absolutePath, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;

  const exports = {};
  if (cacheable) moduleCache.set(absolutePath, exports);

  const context = createContext({
    exports,
    Array,
    Boolean,
    Error,
    Map,
    Number,
    Object,
    RegExp,
    Set,
    String,
    ...globals,
    require(specifier) {
      if (specifier in overrides) return overrides[specifier];
      if (specifier.endsWith(".css") || specifier.endsWith(".css?url")) {
        return { default: `/assets/${specifier}` };
      }
      if (specifier.startsWith("@/") || specifier.startsWith(".")) {
        const resolved = resolveModuleCandidate(dirname(absolutePath), specifier);
        if (resolved) return loadTsModule(resolved);
      }
      return require(specifier);
    },
  });

  new Script(code, { filename: absolutePath }).runInContext(context);
  return exports;
}

test("1. reading room marks every CASE paragraph for quote capture and auto-closes on hash jumps", () => {
  const { DREAM_CASES } = loadTsModule("src/components/dream-chapter/dream-chapter-data.ts");

  for (const episode of DREAM_CASES) {
    const { DreamReadingRoom } = loadTsModule(
      READING_ROOM_PATH,
      { "@tanstack/react-router": { useRouter: () => ({}) } },
      {
        localStorage: {
          getItem: () =>
            JSON.stringify({
              version: 1,
              size: "standard",
              spacing: "standard",
              bookmark: { caseNo: episode.no, paragraph: 1 },
            }),
        },
      },
    );

    const html = renderToStaticMarkup(
      React.createElement(DreamReadingRoom, { trigger: null, onClose() {} }),
    );

    assert.equal(
      (html.match(/data-room-paragraph="\d+"/g) ?? []).length,
      episode.paragraphs.length,
    );

    for (let index = 0; index < episode.paragraphs.length; index += 1) {
      const no = index + 1;
      assert.match(
        html,
        new RegExp(
          `<p[^>]*\\bdata-room-paragraph="${no}"[^>]*\\bdata-dream-reading-paragraph(?:="")?[^>]*\\bdata-case-no="${episode.no}"[^>]*\\bdata-paragraph-no="${no}"`,
        ),
        `CASE ${episode.no} paragraph ${no} carries quote-capture attributes`,
      );
    }

    assert.doesNotMatch(html, /CASE 5は公開中の範囲までを収録/);
    assert.match(html, /Take back the SAKU\./);
  }

  const roomSource = read(READING_ROOM_PATH);
  assert.ok(
    roomSource.indexOf("acquireViewportScrollLock({ freezeBody: true })") <
      roomSource.indexOf("modal.showModal()"),
  );
  assert.match(roomSource, /modal\.addEventListener\("click",\s*onAnchorClick\)/);
  assert.match(roomSource, /window\.addEventListener\("hashchange",\s*dismissForAnchor\)/);
  assert.match(roomSource, /historyDismissed = true;\s*close\(\);\s*release\(\);/);
  assert.match(
    roomSource,
    /return \(\) => \{\s*stopHistory\(\);\s*release\(\);\s*modal\.removeEventListener\("click",\s*onAnchorClick\);\s*window\.removeEventListener\("hashchange",\s*dismissForAnchor\);/,
  );
});

test("2. screening room steps posters on horizontal single-touch swipes and retreats arrows when zoomed", () => {
  const jsxRuntime = require("react/jsx-runtime");
  let dialogProps = null;
  let stageProps = null;
  let pictureProps = null;
  const arrowProps = [];

  const wrapJsx = (factory) => (type, props, key) => {
    if (type === "dialog") dialogProps = props;
    if (props?.className === "dream-screening-stage") stageProps = props;
    if (props?.className === "dream-screening-arrow") arrowProps.push(props);
    if (
      typeof props?.className === "string" &&
      props.className.startsWith("dream-screening-picture")
    ) {
      pictureProps = props;
    }
    return factory(type, props, key);
  };

  const stepped = [];
  const { DreamScreeningRoom } = loadTsModule(SCREENING_ROOM_PATH, {
    "@tanstack/react-router": {
      useRouter: () => ({ history: { subscribe: () => () => {} } }),
    },
    "./dream-screening-selection.js": {
      createScreeningSelection: () => ({
        select: async (next) => stepped.push(next),
        invalidate() {},
      }),
    },
    "react/jsx-runtime": {
      ...jsxRuntime,
      jsx: wrapJsx(jsxRuntime.jsx),
      jsxs: wrapJsx(jsxRuntime.jsxs),
    },
  });

  renderToStaticMarkup(
    React.createElement(DreamScreeningRoom, { initialIndex: 4, trigger: null, onClose() {} }),
  );

  assert.equal(stageProps?.["data-zoomed"], undefined);
  assert.equal(arrowProps.length, 2);
  assert.ok(arrowProps.every((props) => props.disabled === false));
  assert.equal(typeof pictureProps?.onTouchStart, "function");
  assert.equal(typeof pictureProps?.onTouchMove, "function");
  assert.equal(typeof pictureProps?.onTouchEnd, "function");
  assert.equal(typeof pictureProps?.onTouchCancel, "function");

  // Left swipe advances (+1: 4 -> 5).
  pictureProps.onTouchStart({ touches: [{ identifier: 1, clientX: 260, clientY: 180 }] });
  pictureProps.onTouchMove({ touches: [{ identifier: 1, clientX: 180, clientY: 184 }] });
  pictureProps.onTouchEnd({ changedTouches: [{ identifier: 1, clientX: 172, clientY: 185 }] });
  assert.deepEqual(stepped, [5]);

  // Right swipe retreats (-1: 4 -> 3).
  pictureProps.onTouchStart({ touches: [{ identifier: 2, clientX: 110, clientY: 180 }] });
  pictureProps.onTouchMove({ touches: [{ identifier: 2, clientX: 186, clientY: 176 }] });
  pictureProps.onTouchEnd({ changedTouches: [{ identifier: 2, clientX: 194, clientY: 176 }] });
  assert.deepEqual(stepped, [5, 3]);

  // Vertical-dominant scroll and multi-touch pinch do not step posters.
  pictureProps.onTouchStart({ touches: [{ identifier: 3, clientX: 200, clientY: 120 }] });
  pictureProps.onTouchMove({ touches: [{ identifier: 3, clientX: 188, clientY: 185 }] });
  pictureProps.onTouchEnd({ changedTouches: [{ identifier: 3, clientX: 120, clientY: 195 }] });
  pictureProps.onTouchStart({
    touches: [
      { identifier: 4, clientX: 120, clientY: 140 },
      { identifier: 5, clientX: 220, clientY: 140 },
    ],
  });
  pictureProps.onTouchEnd({ changedTouches: [{ identifier: 4, clientX: 40, clientY: 140 }] });
  assert.deepEqual(stepped, [5, 3]);

  // A second finger on the header reaches the dialog, outside the picture.
  // It can land after a full horizontal move and either finger can lift first.
  const moved = { identifier: 6, clientX: 130, clientY: 200 };
  const header = { identifier: 7, clientX: 190, clientY: 34 };
  for (const touches of [[header], []]) {
    pictureProps.onTouchStart({ touches: [{ ...moved, clientX: 240 }] });
    pictureProps.onTouchMove({ touches: [moved] });
    dialogProps.onTouchStartCapture?.({ touches: [moved, header] });
    pictureProps.onTouchEnd({ touches, changedTouches: [moved] });
    assert.deepEqual(stepped, [5, 3], "a second finger outside the picture cancels the swipe");
  }

  const screeningSource = read(SCREENING_ROOM_PATH);
  assert.match(screeningSource, /data-zoomed=\{zoomed \? "true" : undefined\}/);
  assert.equal((screeningSource.match(/disabled=\{zoomed\}/g) ?? []).length, 2);

  const screeningCss = read(SCREENING_CSS_PATH);
  assert.match(
    screeningCss,
    /\.dream-screening-stage\[data-zoomed="true"\]\s*>\s*\.dream-screening-arrow[\s\S]*?opacity:\s*0;[\s\S]*?pointer-events:\s*none;/,
  );
  assert.match(
    screeningCss,
    /\.dream-screening-picture:not\(\.is-zoomed\)\s*\{[^}]*touch-action:\s*pan-y pinch-zoom;/,
  );
  assert.match(
    screeningCss,
    /\.dream-screening-picture\.is-zoomed\s*\{[^}]*touch-action:\s*pan-x pan-y pinch-zoom;/,
  );
});

test("3. reader stylesheet bounds 40+ paragraph lists without !important, sub-12px type, or sticky/fixed", () => {
  const css = read(READER_CSS_PATH);

  assert.doesNotMatch(css, /!important/);
  assert.doesNotMatch(css, /position:\s*(?:fixed|sticky)/);

  for (const [, size] of css.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)) {
    assert.ok(Number(size) >= 12, `font-size ${size}px must stay >= 12px`);
  }

  assert.match(
    css,
    /\.dream-reading-room\s+\.dream-reading-paragraph-pills\s*\{[^}]*display:\s*grid;[^}]*grid-template-columns:\s*repeat\(auto-fill,\s*minmax\(44px,\s*1fr\)\);[^}]*max-height:\s*min\(216px,\s*28dvh\);[^}]*overflow-y:\s*auto;/,
  );
  assert.match(
    css,
    /\.dream-reading-room\s+\.dream-reading-paragraph-pills\s+button\s*\{[^}]*min-width:\s*44px;[^}]*min-height:\s*44px;[^}]*font-size:\s*12px;/,
  );
  assert.match(
    css,
    /\.dream-page\.dream-page\s+\.dream-reader-index\s+\.dream-reader-paragraph-guide\s+ol\s*\{[^}]*max-height:\s*min\(480px,\s*58dvh\);[^}]*overflow-y:\s*auto;/,
  );
});

test("4. /dream-chapter route metadata reflects Case 5 'Take back the SAKU.' and the one-year-prior canon", () => {
  let capturedRoute = null;
  loadTsModule(DREAM_ROUTE_PATH, {
    "@tanstack/react-router": {
      createFileRoute: (path) => (config) => {
        capturedRoute = { path, config };
        return capturedRoute;
      },
    },
    "@/components/dream-chapter/dream-chapter": { DreamChapter: () => null },
  });

  assert.equal(capturedRoute?.path, "/dream-chapter");
  const head = capturedRoute.config.head();
  const title = head.meta.find((entry) => entry.title)?.title ?? "";
  const description = head.meta.find((entry) => entry.name === "description")?.content ?? "";
  const ogDescription =
    head.meta.find((entry) => entry.property === "og:description")?.content ?? "";

  assert.equal(title, "DREAM CHAPTER｜Deception World");
  assert.match(description, /本編1年前の正史/);
  assert.match(description, /ドリームチャプター/);
  assert.match(description, /Case 0〜Case 5『Take back the SAKU\.』/);
  assert.doesNotMatch(description, /中盤まで/);

  assert.match(ogDescription, /本編1年前の正史/);
  assert.match(ogDescription, /ドリームチャプター/);
  assert.match(ogDescription, /Case 0〜Case 5『Take back the SAKU\.』/);
  assert.equal(head.links.filter((link) => link.rel === "preload").length, 2);
});

test("5. glossary search indexes DREAM_GLOSSARY_INDEX on #dream-index-term-* and unfolds closed details", () => {
  const { DREAM_GLOSSARY } = loadTsModule("src/components/dream-chapter/dream-chapter-data.ts");
  const { DREAM_GLOSSARY_INDEX, DREAM_GLOSSARY_SUPPLEMENT } = loadTsModule(
    "src/components/dream-chapter/dream-chapter-extra-data.ts",
  );
  const {
    buildDreamGlossarySearch,
    filterDreamGlossarySearch,
    focusDreamGlossaryTerm,
    openDreamGlossaryTermFold,
  } = loadTsModule(GLOSSARY_LIB_PATH);

  const combined = buildDreamGlossarySearch(
    DREAM_GLOSSARY,
    DREAM_GLOSSARY_SUPPLEMENT,
    DREAM_GLOSSARY_INDEX,
  );
  assert.equal(combined.length, DREAM_GLOSSARY.length + DREAM_GLOSSARY_INDEX.length);
  assert.equal(combined[DREAM_GLOSSARY.length].href, "#dream-index-term-1");
  assert.ok(
    combined
      .slice(DREAM_GLOSSARY.length)
      .every((entry, idx) => entry.href === `#dream-index-term-${idx + 1}`),
  );

  assert.ok(filterDreamGlossarySearch(combined, "ぶんぶんまる").some((e) => e.term === "文々。新聞"));
  assert.ok(filterDreamGlossarySearch(combined, "さーどあい").some((e) => e.term === "サードアイ"));

  const newTerms = buildDreamGlossarySearch([
    { term: "アルフィクト", body: ["神。"] },
    { term: "アグノストゴアナイトメア", body: ["悪夢。"] },
    { term: "十二神将", body: ["十二体。"] },
    { term: "CODE", body: ["組織。"] },
    { term: "デュアルメアカプセム", body: ["カプセム。"] },
    { term: "ノクスドライバー / ヴォイドカプセム", body: ["装備。"] },
  ]);
  for (const [kana, expectedTerm] of [
    ["あるふぃくと", "アルフィクト"],
    ["あぐのすとごあないとめあ", "アグノストゴアナイトメア"],
    ["じゅうにしんしょう", "十二神将"],
    ["こーど", "CODE"],
    ["おるでるむ", "デュアルメアカプセム"],
    ["ゔぉいどかぷせむ", "ノクスドライバー / ヴォイドカプセム"],
  ]) {
    assert.deepEqual(
      Array.from(filterDreamGlossarySearch(newTerms, kana), (entry) => entry.term),
      [expectedTerm],
    );
  }

  const fold = { tagName: "DETAILS", open: false };
  const target = {
    parentElement: fold,
    getAttribute: () => null,
    setAttribute() {},
    removeAttribute() {},
    focus() {},
    addEventListener() {},
  };
  const doc = {
    activeElement: target,
    getElementById: (id) => (id === "dream-index-term-1" ? target : null),
  };
  assert.equal(openDreamGlossaryTermFold("dream-index-term-1", doc), target);
  assert.equal(fold.open, true);
  fold.open = false;
  assert.equal(focusDreamGlossaryTerm("dream-index-term-1", doc), true);
  assert.equal(fold.open, true);

  assert.match(read(DREAM_EXTRA_PATH), /id=\{`dream-index-term-\${index \+ 1}`\}/);
  assert.match(
    read(GLOSSARY_SEARCH_PATH),
    /buildDreamGlossarySearch\(\s*DREAM_GLOSSARY,\s*DREAM_GLOSSARY_SUPPLEMENT,\s*DREAM_GLOSSARY_INDEX,\s*\)/,
  );
});
