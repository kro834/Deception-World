// rx6: the site-wide quick search, recent searches and the library hub.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import {
  isQuickSearchShortcut,
  isTypingTarget,
  quickSearchBlocked,
} from "../src/components/search/quick-search-shortcut.ts";
import {
  parseRecentSearches,
  pushRecentSearch,
  RECENT_SEARCH_LIMIT,
} from "../src/components/search/search-recent.ts";
import {
  buildLibraryExport,
  continueReading,
  formatVisitClock,
  formatVisitTime,
  groupVisits,
  nextChapter,
} from "../src/lib/library-hub.ts";
import { LIBRARY_ENTRIES } from "../src/lib/library-data.ts";
import * as searchHelpers from "../src/components/search/search-ui-helpers.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const key = (overrides) => ({
  key: "/",
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  defaultPrevented: false,
  ...overrides,
});

// Execute the rendered handlers with independently controlled input and result
// values, so a pending React render can be reproduced without a timing race.
const compile = (file) =>
  ts.transpileModule(read(`src/components/search/${file}.tsx`), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
const compiledDialog = compile("quick-search-dialog");
const compiledPage = compile("search-page");

function searchFixture(fullPage = false, { runEffects = false } = {}) {
  const states = [];
  const effectDeps = [];
  let effectIndex = 0;
  const memos = [];
  let memoIndex = 0;
  let recentList = [];
  let changed = false;
  const refs = [];
  const frames = [];
  const events = [];
  const effects = [];
  const layoutEffects = [];
  let stateIndex = 0;
  let refIndex = 0;
  let tree;
  let now = 1000;
  let query = "";
  const documents = [];
  let catalogue = { documents, failed: false, retry: () => events.push(["retry"]) };
  let deferredQuery;
  const exports = {};
  const result = { document: { id: "zeus", category: "people", to: "/managers/zeus" } };
  const nextResult = { document: { id: "rider", category: "people", to: "/riders/rider" } };
  const searchResults = new Map([
    ["ゼウス", [result]],
    ["ライダー", [nextResult]],
  ]);
  runInNewContext(fullPage ? compiledPage : compiledDialog, {
    exports,
    performance: { now: () => now },
    URLSearchParams,
    document: { getElementById: () => null },
    window: {
      requestAnimationFrame: (action) => frames.push(action),
      setTimeout: () => 1,
      clearTimeout() {},
    },
    require: (name) => {
      if (name === "react")
        return {
          useState: (initial) => {
            const index = stateIndex++;
            if (!(index in states)) states[index] = initial;
            return [
              states[index],
              (value) => {
                const next = typeof value === "function" ? value(states[index]) : value;
                if (!Object.is(next, states[index])) changed = true;
                states[index] = next;
              },
            ];
          },
          useRef: (current) => (refs[refIndex++] ??= { current }),
          useMemo(calculate, deps) {
            const index = memoIndex++;
            const previous = memos[index];
            if (
              runEffects &&
              previous &&
              deps.every((value, at) => Object.is(value, previous.deps[at]))
            )
              return previous.value;
            memos[index] = { deps, value: calculate() };
            return memos[index].value;
          },
          useDeferredValue: (value) => deferredQuery ?? value,
          useLayoutEffect(callback, deps) {
            const index = effectIndex++;
            const previous = effectDeps[index];
            if (previous && deps.every((value, at) => Object.is(value, previous[at]))) return;
            effectDeps[index] = deps;
            layoutEffects.push(callback);
          },
          useEffect(callback, deps) {
            if (fullPage && !deps) effects.push(callback);
            const index = effectIndex++;
            if (!runEffects || !deps) return;
            const previous = effectDeps[index];
            if (previous && deps.every((value, at) => Object.is(value, previous[at]))) return;
            effectDeps[index] = deps;
            effects.push(callback);
          },
          useCallback: (callback) => callback,
          useId: () => "search",
          memo: (component) => component,
        };
      if (name === "react/jsx-runtime")
        return {
          jsx: (type, props) => ({ type, props }),
          jsxs: (type, props) => ({ type, props }),
        };
      if (name === "@/components/load-gate")
        return { useLoadGate: () => ({ go: (options) => events.push(["go", options]) }) };
      if (name === "@/lib/viewport-scroll-lock.js")
        return { acquireViewportScrollLock: () => () => {} };
      if (name === "./quick-search-shortcut") return { QUICK_SEARCH_QUERY_LIMIT: 120 };
      if (name === "@tanstack/react-router")
        return { useRouter: () => ({ navigate: (options) => events.push(["router", options]) }) };
      if (name === "./use-quick-search-catalogue") return { useQuickSearchCatalogue: () => catalogue };
      if (name === "./search-data" || name === "@/lib/search-categories")
        return { SEARCH_DOCUMENTS: [], SEARCH_CATEGORIES: [{ id: "all" }, { id: "people" }] };
      if (name === "./search-engine")
        return {
          searchDocuments: (_, query) => searchResults.get(query.trim()) ?? [],
          suggestSearchQueries: () => [],
          groupSearchResults: (results) =>
            results.length ? [{ category: "people", results }] : [],
        };
      if (name === "./search-recent")
        return {
          useRecentSearches: () => recentList,
          clearRecentSearches: () => {
            recentList = [];
            return true;
          },
          rememberSearch: (query) => events.push(["remember", query]),
        };
      if (name === "./search-ui-helpers") return searchHelpers;
      if (name === "@/components/screening-ended")
        return { ScreeningEndedBadge: () => null, isScreeningEnded: () => false };
      if (name === "./use-open-result")
        return {
          useOpenResult:
            () =>
            (...args) =>
              events.push(["open", ...args]),
        };
      if (name === "@/components/world/use-world-mode") return { useWorldMode() {} };
      if (name === "@/lib/record-return-state") return { recordReturnCardId: (_surface, id) => id };
      if (name === "@/lib/record-art") return { documentArt: () => ({}) };
      if (
        name === "./search-ui" ||
        name === "@/lib/record-images" ||
        name === "@/components/library/record-art" ||
        name === "@/components/world/world-chrome" ||
        name.endsWith("?url")
      )
        return {};
      throw new Error(`Unexpected quick-search dependency: ${name}`);
    },
  });
  function render() {
    stateIndex = refIndex = effectIndex = memoIndex = 0;
    tree = fullPage
      ? exports.SearchPage({
          query,
          category: "all",
          shown: 24,
          onQueryChange: (value) => {
            query = value;
            events.push(["query", value]);
          },
        })
      : exports.default({
          open: true,
          pathname: "/world",
          takeSeed: () => ({ text: "", submitted: false }),
          onClose: () => events.push(["close"]),
        });
    changed = false;
    for (const effect of layoutEffects.splice(0)) effect();
    for (const effect of effects.splice(0)) effect();
    // An effect that set state renders again, as React would.
    if (runEffects && changed) render();
  }
  function find(predicate) {
    function visit(node) {
      if (!node || typeof node !== "object") return undefined;
      if (predicate(node)) return node;
      for (const child of [node.props?.children].flat(Infinity)) {
        const found = visit(child);
        if (found) return found;
      }
    }
    return visit(tree);
  }
  function press(key, native = {}) {
    let prevented = false;
    find((node) => node.type === "input").props.onKeyDown({
      key,
      repeat: Boolean(native.repeat),
      nativeEvent: { key, ...native },
      preventDefault: () => {
        prevented = true;
      },
    });
    if (fullPage && key === "Enter" && !prevented)
      find((node) => node.type === "form").props.onSubmit({ preventDefault() {} });
    render();
    return prevented;
  }
  render();
  return {
    events,
    frames,
    find,
    press,
    advance(ms) {
      now += ms;
    },
    catalogue(status) {
      catalogue = { ...catalogue, documents: status === "ready" ? documents : null, failed: status === "failed" };
      render();
    },
    setRecent(list) {
      recentList = list;
      render();
    },
    startComposition() {
      find((node) => node.type === "input").props.onCompositionStart();
      render();
    },
    endComposition(value) {
      find((node) => node.type === "input").props.onCompositionEnd({ currentTarget: { value } });
      render();
    },
    type(query, deferred) {
      deferredQuery = deferred;
      find((node) => node.type === "input").props.onChange({ target: { value: query } });
      render();
    },
    click(predicate, overrides = {}) {
      let prevented = false;
      find(predicate).props.onClick({
        detail: 1,
        ...overrides,
        preventDefault: () => {
          prevented = true;
        },
      });
      return prevented;
    },
    flushFrame() {
      assert.equal(frames.length, 1);
      frames.shift()();
    },
  };
}

const quickSearchFixture = () => searchFixture();

for (const selection of ["query Enter", "all-results arrow selection"]) {
  test(`${selection} requests destination focus only after the quick dialog closes`, () => {
    const dialog = quickSearchFixture();
    dialog.type("  ゼウス  ");
    if (selection === "all-results arrow selection") {
      dialog.press("ArrowUp");
      assert.equal(
        dialog.find((node) => node.type === "input").props["aria-activedescendant"],
        "qs-all",
      );
    }
    dialog.press("Enter");
    assert.deepEqual(dialog.events, [["remember", "ゼウス"], ["close"]]);
    dialog.flushFrame();
    const [kind, options] = dialog.events.at(-1);
    assert.equal(kind, "go");
    assert.equal(options.to, "/search");
    assert.equal(options.search.q, "ゼウス");
    assert.equal(options.focusDestination, true);
  });
}

for (const [query, target] of [
  ["ゼウス", "all"],
  ["", "footer"],
  ["未登録の検索語", "footer"],
]) {
  for (const detail of [0, 1]) {
    test(`${target} search link with ${JSON.stringify(query)} keeps activation detail ${detail}`, () => {
      const dialog = quickSearchFixture();
      dialog.type(query);
      const predicate =
        target === "all"
          ? (node) => node.props?.id === "qs-all"
          : (node) => node.props?.className === "quick-search-full";
      assert.equal(dialog.click(predicate, { detail }), true);
      assert.equal(dialog.events.at(-1)[0], "close");
      dialog.flushFrame();
      const [kind, options] = dialog.events.at(-1);
      assert.equal(kind, "go");
      assert.equal(options.to, "/search");
      assert.equal(options.search.q, query);
      assert.equal(options.focusDestination, detail === 0);
    });
  }
}

test("modified all-results links preserve native navigation and leave the dialog open", () => {
  for (const modifier of ["metaKey", "ctrlKey", "shiftKey", "altKey"]) {
    const dialog = quickSearchFixture();
    dialog.type("ゼウス");
    const predicate = (node) => node.props?.id === "qs-all";
    assert.equal(dialog.find(predicate).props.href, `/search?q=${encodeURIComponent("ゼウス")}`);
    assert.equal(dialog.click(predicate, { [modifier]: true }), false);
    assert.deepEqual(dialog.events, []);
    assert.equal(dialog.frames.length, 0);
  }
});

test("IME confirmation and Enter without results do not launch all-results navigation", () => {
  const dialog = quickSearchFixture();
  dialog.type("ゼウス");
  dialog.press("Enter", { isComposing: true });
  assert.deepEqual(dialog.events, []);
  dialog.type("未登録の検索語");
  dialog.press("Enter");
  assert.deepEqual(dialog.events, []);
  assert.equal(dialog.frames.length, 0);
});

test("a held IME confirmation Enter cannot submit; a fresh Enter uses the committed query", () => {
  const dialog = quickSearchFixture();
  dialog.startComposition();
  dialog.type("ぜうす");
  dialog.press("Enter", { isComposing: true });
  dialog.endComposition("ゼウス");
  dialog.advance(350);

  assert.equal(dialog.press("Enter", { repeat: true }), true);
  assert.deepEqual(dialog.events, []);
  assert.equal(dialog.frames.length, 0);
  assert.equal(dialog.find((node) => node.type === "input").props.value, "ゼウス");

  dialog.press("Enter");
  assert.deepEqual(dialog.events, [["remember", "ゼウス"], ["close"]]);
  dialog.flushFrame();
  assert.equal(dialog.events.at(-1)[1].search.q, "ゼウス");
});

test("the search page does not submit a held IME confirmation; the next Enter submits", () => {
  const page = searchFixture(true);
  page.startComposition();
  page.type("しえる");
  page.press("Enter", { isComposing: true });
  page.endComposition("シエル");
  page.advance(350);
  assert.equal(page.press("Enter", { repeat: true }), true);
  assert.deepEqual(page.events, []);
  assert.equal(page.press("Enter"), false);
  assert.deepEqual(page.events, [["remember", "シエル"], ["query", "シエル"]]);
});

test("leaving a fresh full-search draft through a route link first commits the field", () => {
  for (const className of ["search-brand", "search-library-door", "search-map-link"]) {
    const page = searchFixture(true);
    page.type("六詠", "ゼウス");
    const link = page.find((node) => node.props?.className === className);
    if (className === "search-map-link") assert.equal(link.props.search.q, "六詠");
    link.props.beforeNavigate();
    assert.deepEqual(page.events, [["query", "六詠"]]);
    link.props.beforeNavigate();
    assert.deepEqual(page.events, [["query", "六詠"]], "one replace per draft");
  }
});

test("Enter uses the current query when the highlighted result belongs to the previous query", () => {
  const dialog = quickSearchFixture();
  dialog.type("ゼウス");
  dialog.press("ArrowDown");
  assert.equal(
    dialog.find((node) => node.type === "input").props["aria-activedescendant"],
    "qs-zeus",
  );

  dialog.type("未登録の検索語", "ゼウス");
  dialog.press("Enter");
  assert.deepEqual(dialog.events, []);
  assert.equal(dialog.frames.length, 0);

  dialog.type("ライダー", "ゼウス");
  dialog.press("Enter");
  assert.deepEqual(dialog.events, [["remember", "ライダー"], ["close"]]);
  dialog.flushFrame();
  const [kind, options] = dialog.events.at(-1);
  assert.equal(kind, "go");
  assert.equal(options.to, "/search");
  assert.equal(options.search.q, "ライダー");
  assert.equal(options.focusDestination, true);
});

test("the quick-search footer hands off the current draft while its result list is pending", () => {
  const dialog = quickSearchFixture();
  const footer = (node) => node.props?.className === "quick-search-full";
  const query = "未登録の検索語";
  dialog.type("ゼウス");
  dialog.type(query, "ゼウス");
  const oldOption = dialog.find((node) => node.props?.id === "qs-zeus").props;
  oldOption.onOpen(oldOption.result, false);
  assert.deepEqual(dialog.events, []);
  assert.equal(dialog.find(footer).props.href, `/search?q=${encodeURIComponent(query)}`);
  assert.equal(dialog.click(footer, { metaKey: true }), false);
  assert.deepEqual(dialog.events, []);
  assert.equal(dialog.click(footer), true);
  dialog.flushFrame();
  assert.equal(dialog.events.at(-1)[1].search.q, query);
});

test("full search submits the current draft while the previously selected result is pending", () => {
  const page = searchFixture(true);
  page.type("ゼウス");
  page.press("ArrowDown");
  assert.equal(page.find((node) => node.type === "input").props["aria-activedescendant"], "zeus");
  page.type("ライダー", "ゼウス");
  const pendingSelection = page.find((node) => node.type === "input").props[
    "aria-activedescendant"
  ];
  page.press("Enter");
  assert.deepEqual(page.events, [
    ["remember", "ライダー"],
    ["query", "ライダー"],
  ]);
  assert.equal(pendingSelection, undefined);
  const { props: oldCard } = page.find((node) => node.props?.option?.id === "zeus");
  oldCard.onOpen(oldCard.option.result, false);
  assert.equal(page.events.length, 2);
  page.type("ライダー");
  page.press("ArrowDown");
  page.press("Enter");
  const [kind, result, fromKeyboard, source] = page.events.at(-1);
  assert.equal(kind, "open");
  assert.equal(result.document.id, "rider");
  assert.equal(fromKeyboard, true);
  assert.equal(source.cardId, "rider");
  assert.equal(source.search.q, "ライダー");
});

test("a highlight does not move onto another option when the history list changes", () => {
  const dialog = searchFixture(false, { runEffects: true });
  dialog.setRecent(["ゼウス", "六詠"]);
  const input = () => dialog.find((node) => node.type === "input");
  dialog.press("ArrowDown");
  dialog.press("ArrowDown");
  assert.equal(input().props["aria-activedescendant"], "qs-recent-1");
  // Cleared here (or in another tab): the second row is now a page link.
  dialog.click((node) => node.type === "button" && node.props.children === "検索履歴を消す");
  dialog.setRecent([]);
  assert.equal(input().props["aria-activedescendant"], undefined);
  dialog.press("Enter");
  assert.deepEqual(dialog.events, []);
  assert.equal(dialog.frames.length, 0);
});

test('"/" and Ctrl/⌘+K open it; other keys, IME and repeats do not', () => {
  assert.ok(isQuickSearchShortcut(key()));
  assert.ok(isQuickSearchShortcut(key({ key: "k", ctrlKey: true })));
  assert.ok(isQuickSearchShortcut(key({ key: "k", metaKey: true })));
  assert.ok(!isQuickSearchShortcut(key({ key: "k" })));
  assert.ok(!isQuickSearchShortcut(key({ key: "/", ctrlKey: true })));
  assert.ok(!isQuickSearchShortcut(key({ key: "k", ctrlKey: true, shiftKey: true })));
  assert.ok(!isQuickSearchShortcut(key({ isComposing: true })));
  assert.ok(!isQuickSearchShortcut(key({ repeat: true })));
  assert.ok(!isQuickSearchShortcut(key({ defaultPrevented: true })));
});

test("typing places and dialogs keep their keys", () => {
  const element = (match, editable = false) => ({
    isContentEditable: editable,
    closest: (selector) => (match && selector.includes(match) ? {} : null),
  });
  assert.ok(isTypingTarget(element("input")));
  assert.ok(isTypingTarget(element("textarea")));
  assert.ok(isTypingTarget(element("dialog")));
  assert.ok(isTypingTarget(element('[role="dialog"]')));
  assert.ok(isTypingTarget(element(null, true)));
  assert.ok(!isTypingTarget(element(null)));
  assert.ok(!isTypingTarget(null));
});

test("the opening, load covers, open dialogs and the open side menu block it", () => {
  const doc = ({ attributes = [], selectors = [] } = {}) => ({
    documentElement: { hasAttribute: (name) => attributes.includes(name) },
    querySelector: (selector) => (selectors.some((item) => selector.includes(item)) ? {} : null),
  });
  assert.ok(quickSearchBlocked(doc(), "/"));
  assert.ok(!quickSearchBlocked(doc(), "/world"));
  assert.ok(quickSearchBlocked(doc({ attributes: ["data-loading"] }), "/world"));
  assert.ok(quickSearchBlocked(doc({ selectors: ["dialog[open]"] }), "/world"));
  assert.ok(
    quickSearchBlocked(doc({ selectors: ['[role="dialog"][aria-modal="true"]'] }), "/world"),
  );
  assert.ok(
    quickSearchBlocked(doc({ selectors: ['#site-side-panel[data-open="true"]'] }), "/world"),
  );
});

test("closing a native dialog can leave the styling flag set until the next microtask", () => {
  const doc = {
    documentElement: { hasAttribute: (name) => name === "data-dialog-open" },
    querySelector: () => null,
  };
  assert.equal(quickSearchBlocked(doc, "/world"), false);
});

test("the root pays only for a small host; the overlay and its index load on first use", () => {
  const root = read("src/routes/__root.tsx");
  assert.match(
    root,
    /import \{ QuickSearchHost \} from "@\/components\/search\/quick-search-host";/,
  );
  assert.match(root, /<QuickSearchHost \/>/);
  assert.doesNotMatch(root, /search-data|quick-search-dialog/);
  const host = read("src/components/search/quick-search-host.tsx");
  assert.match(
    read("src/components/search/quick-search-events.ts"),
    /export const loadQuickSearch = \(\) => import\("\.\/quick-search-dialog"\);/,
  );
  assert.match(host, /lazy\(loadQuickSearch\)/);
  assert.doesNotMatch(host, /from "\.\/search-data"|from "\.\/search-engine"/);
  const dialog = read("src/components/search/quick-search-dialog.tsx");
  // Its sheet arrives with it, as a URL (route-css-delivery.test.mjs).
  assert.match(
    dialog,
    /import quickSearchCssUrl from "\.\.\/\.\.\/styles-quick-search\.css\?url";/,
  );
  assert.match(
    dialog,
    /<link rel="stylesheet" href=\{quickSearchCssUrl\} precedence="default" \/>/,
  );
  assert.match(dialog, /<dialog/);
  assert.match(dialog, /role="combobox"/);
  assert.match(dialog, /role="listbox"/);
  assert.match(dialog, /aria-activedescendant=/);
  const chrome = read("src/components/world/world-chrome.tsx");
  assert.match(chrome, /className="side-panel-link-button side-panel-quick-search"/);
  assert.match(chrome, /aria-keyshortcuts="\/ Control\+K Meta\+K"/);
  assert.match(chrome, /window\.requestAnimationFrame\(openQuickSearch\)/);
});

test("the search page is a combobox over a grouped listbox, with ?q= kept after a pause", () => {
  const page = read("src/components/search/search-page.tsx");
  assert.match(page, /role="combobox"/);
  assert.match(page, /aria-controls=\{listboxId\}/);
  assert.match(page, /aria-activedescendant=\{activeOption\?\.id\}/);
  assert.match(page, /role="listbox"/);
  assert.match(page, /role="group"/);
  assert.match(page, /const URL_DELAY_MS = 280;/);
  assert.match(page, /useDeferredValue\(draft\)/);
  assert.match(page, /event\.key === "Escape"/);
  const ui = read("src/components/search/search-ui.tsx");
  assert.match(read("src/components/search/search-ui-helpers.ts"), /export function stepActive/);
  assert.match(ui, /role="option"/);
  assert.match(ui, /aria-selected=\{active\}/);
});

test("search, quick search and library sheets keep the 12px floor and gated motion", () => {
  for (const path of [
    "src/styles-search.css",
    "src/styles-quick-search.css",
    "src/styles-library.css",
  ]) {
    const css = read(path);
    for (const [, size, unit] of css.matchAll(/font-size:\s*([\d.]+)(px|rem)/g)) {
      const px = unit === "rem" ? Number(size) * 16 : Number(size);
      assert.ok(px >= 12, `${path}: ${size}${unit}`);
    }
    // Motion lives only inside reduced-motion gates that also skip economy.
    let outside = css;
    for (let at = outside.indexOf("@media (prefers-reduced-motion: no-preference)"); at >= 0;) {
      let depth = 0;
      let end = outside.indexOf("{", at);
      for (; end < outside.length; end += 1) {
        if (outside[end] === "{") depth += 1;
        else if (outside[end] === "}" && --depth === 0) break;
      }
      const block = outside.slice(at, end + 1);
      assert.match(block, /html:not\(\[data-world-effects="economy"\]\)/, path);
      outside = outside.slice(0, at) + outside.slice(end + 1);
      at = outside.indexOf("@media (prefers-reduced-motion: no-preference)");
    }
    assert.doesNotMatch(outside, /\b(?:animation|transition)\s*:/, `${path}: ungated motion`);
    assert.match(css, /@media \(forced-colors: active\)/);
  }
});

test("recent searches are bounded, deduplicated and tolerant of bad storage", () => {
  assert.deepEqual(parseRecentSearches(null), []);
  assert.deepEqual(parseRecentSearches("not json"), []);
  assert.deepEqual(parseRecentSearches('{"a":1}'), []);
  assert.deepEqual(parseRecentSearches('["ゼウス", 3, "ゼウス", " ", "zeus"]'), ["ゼウス", "zeus"]);
  let list = [];
  for (let index = 0; index < 12; index += 1) list = pushRecentSearch(list, `語${index}`);
  assert.equal(list.length, RECENT_SEARCH_LIMIT);
  assert.equal(list[0], "語11");
  list = pushRecentSearch(list, " 語5 ");
  assert.equal(list[0], "語5");
  assert.equal(list.filter((item) => item === "語5").length, 1);
  assert.deepEqual(pushRecentSearch(["ZEUS"], "zeus"), ["zeus"]);
});

test("the library hub picks up where the reader left off and dates the history", () => {
  const now = new Date(2026, 9, 9, 15, 0).getTime();
  assert.equal(formatVisitTime(now - 10_000, now), "たった今");
  assert.equal(formatVisitTime(now - 5 * 60_000, now), "5分前");
  assert.equal(formatVisitTime(now - 3 * 3_600_000, now), "3時間前");
  assert.equal(formatVisitTime(new Date(2026, 9, 8, 22, 0).getTime(), now), "昨日");
  assert.equal(formatVisitTime(new Date(2026, 9, 5, 12, 0).getTime(), now), "4日前");
  assert.equal(formatVisitTime(new Date(2026, 8, 28, 12, 0).getTime(), now), "9月28日");
  assert.equal(formatVisitClock(new Date(2026, 9, 8, 21, 4).getTime(), now), "21:04");
  const saved = {
    version: 1,
    bookmarks: ["saga"],
    recent: [
      { id: "zeus", at: now - 3_600_000 * 20 },
      { id: "dream-case-2", at: now - 60_000 },
      { id: "realm", at: now - 86_400_000 * 3 },
    ],
  };
  const resume = continueReading(saved);
  assert.equal(resume.entry.id, "dream-case-2");
  assert.equal(resume.next.id, "dream-case-3");
  assert.equal(
    nextChapter(LIBRARY_ENTRIES.find((entry) => entry.id === "dream-case-5")),
    undefined,
  );
  assert.equal(continueReading({ version: 1, bookmarks: [], recent: [] }), undefined);
  assert.deepEqual(
    groupVisits(saved.recent, now).map((group) => [
      group.label,
      group.visits.map((v) => v.entry.id),
    ]),
    [
      ["今日", ["dream-case-2"]],
      ["昨日", ["zeus"]],
      ["それ以前", ["realm"]],
    ],
  );
  const exported = buildLibraryExport(saved, ["ゼウス"], now);
  assert.equal(exported.format, "deception-world-library");
  assert.deepEqual(exported.bookmarks, [
    { id: "saga", title: "仮面ライダーサーガ", path: "/riders/saga" },
  ]);
  assert.deepEqual(exported.searches, ["ゼウス"]);
  assert.equal(exported.recent.length, 3);
});

test("the library page puts the hub before the guides and offers export and a confirmed clear", () => {
  const page = read("src/components/library/library-page.tsx");
  assert.ok(page.indexOf("<LibraryHub") < page.indexOf("<LibraryInquiry"));
  const hub = read("src/components/library/library-hub.tsx");
  assert.match(hub, /書き出す（JSON）/);
  assert.match(hub, /本当に消去する/);
  assert.match(
    hub,
    /const libraryCleared = kind === "all" \? clearLibraryAll\(\) : clearLibraryBookmarks\(\);/,
  );
  assert.match(hub, /const searchesCleared = clearRecentSearches\(\);/);
  assert.match(hub, /libraryCleared && searchesCleared/);
});

test("keys typed while the overlay first loads are kept and seeded into the field", () => {
  const host = readFileSync(
    new URL("../src/components/search/quick-search-host.tsx", import.meta.url),
    "utf8",
  );
  const dialog = readFileSync(
    new URL("../src/components/search/quick-search-dialog.tsx", import.meta.url),
    "utf8",
  );
  assert.match(host, /pendingRef\.current \+= event\.key/);
  assert.match(host, /!event\.isComposing/);
  assert.match(host, /takeSeed=\{takeSeed\}/);
  assert.match(dialog, /const \{ text: seed, submitted \} = takeSeed\(\);/);
  assert.match(dialog, /if \(seed\) setDraft\(seed\);/);
});


test("the quick search defers Enter until the archive can answer the current query", () => {
  const dialog = searchFixture(false, { runEffects: true });
  dialog.catalogue("loading");
  dialog.type("ゼウス");
  dialog.press("Enter");
  assert.equal(dialog.frames.length, 0);
  assert.equal(dialog.find(node => node.props?.children === "一致する資料が見つかりませんでした。"), undefined);
  dialog.catalogue("ready");
  dialog.flushFrame();
  assert.equal(dialog.events.at(-1)[1].search.q, "ゼウス");
});

test("editing, clearing, IME and a failed archive cannot submit an earlier query on recovery", () => {
  for (const change of ["edit", "clear", "composition", "failure"]) {
    const dialog = searchFixture(false, { runEffects: true });
    dialog.catalogue("loading");
    dialog.type("ゼウス");
    dialog.press("Enter");
    if (change === "edit") dialog.type("ライダー");
    if (change === "clear") dialog.press("Escape");
    if (change === "composition") { dialog.startComposition(); dialog.endComposition("ライダー"); }
    if (change === "failure") {
      dialog.catalogue("failed");
      assert.equal(dialog.find(node => node.props?.className === "quick-search-full").props.href, "/search?q=" + encodeURIComponent("ゼウス"));
      assert.equal(dialog.find(node => node.props?.className === "quick-search-full").props.onClick, undefined);
    }
    dialog.catalogue("ready");
    assert.equal(dialog.frames.length, 0, change);
  }
});
