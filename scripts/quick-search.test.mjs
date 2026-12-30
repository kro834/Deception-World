// rx6: the site-wide quick search, recent searches and the library hub.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { defaultParseSearch, defaultStringifySearch } from "@tanstack/react-router";
import { validateSearchState } from "../src/components/search/search-state.ts";
import ts from "typescript";
import * as quickSearchViewport from "../src/components/search/quick-search-viewport.ts";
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
const compiledRecentFocus = ts.transpileModule(read("src/components/search/use-recent-search-focus.ts"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;

function searchFixture(fullPage = false, { runEffects = false, ResizeObserver, IntersectionObserver } = {}) {
  const states = [];
  const effectDeps = [];
  const cleanups = [];
  const listeners = new EventTarget();
  const location = { pathname: "/search", search: "" };
  let effectIndex = 0;
  const memos = [];
  let memoIndex = 0;
  function memoize(calculate, deps) {
    const index = memoIndex++;
    const previous = memos[index];
    if (runEffects && previous && deps.every((value, at) => Object.is(value, previous.deps[at])))
      return previous.value;
    memos[index] = { deps, value: calculate() };
    return memos[index].value;
  }
  let recentList = [];
  let changed = false;
  const refs = [];
  const frames = [];
  const timers = new Map();
  let timerId = 0;
  const events = [];
  const surfaceEvents = [];
  const onClose = () => events.push(["close"]);
  const effects = [];
  const layoutEffects = [];
  let stateIndex = 0;
  let refIndex = 0;
  let tree;
  let open = true;
  let session = 1;
  let now = 1000;
  let query = "";
  let category = "all";
  const documents = [];
  let catalogue = { documents, failed: false, retry: () => events.push(["retry"]) };
  let deferredQuery;
  const exports = {};
  const result = { document: { id: "zeus", category: "people", to: "/managers/zeus" } };
  const nextResult = { document: { id: "rider", category: "people", to: "/riders/rider" } };
  const searchResults = new Map([
    ["ゼウス", [result]],
    ["ライダー", [nextResult]],
    [
      "六詠",
      Array.from({ length: 6 }, (_, index) => ({
        document: { ...result.document, id: `person-${index}` },
      })),
    ],
  ]);
  runInNewContext(fullPage ? compiledPage : compiledDialog, {
    exports,
    ResizeObserver,
    IntersectionObserver,
    Event,
    performance: { now: () => now },
    URLSearchParams,
    document: {
      dispatchEvent: (event) => surfaceEvents.push(event.type),
      getElementById: (id) => ({
        scrollIntoView: ({ block }) => events.push(["scroll", id, block]),
      }),
    },
    window: {
      location,
      addEventListener: listeners.addEventListener.bind(listeners),
      removeEventListener: listeners.removeEventListener.bind(listeners),
      cancelAnimationFrame(id) {
        frames.splice(id - 1, 1);
      },
      getComputedStyle: (node) => node.style,
      requestAnimationFrame: (action) => frames.push(action),
      setTimeout: (fn) => { timers.set(++timerId, fn); return timerId; },
      clearTimeout: (id) => timers.delete(id),
    },
    require: function loadModule(name) {
      if (name === "./use-recent-search-focus") {
        const hook = {};
        runInNewContext(compiledRecentFocus, { exports: hook, require: loadModule });
        return hook;
      }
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
          useMemo: memoize,
          useCallback: (callback, deps) => memoize(() => callback, deps),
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
            effects.push(() => {
              cleanups[index]?.();
              cleanups[index] = callback();
            });
          },
          useId: () => "search",
          memo: (component) => component,
        };
      if (name === "react/jsx-runtime")
        return {
          jsx: (type, props) => ({ type, props }),
          jsxs: (type, props) => ({ type, props }),
        };
      if (name === "@/lib/zeus-surface") return { ZEUS_SEARCH_RING_EVENT: "search-ring" };
      if (name === "@/components/load-gate")
        return { useLoadGate: () => ({ go: (options) => events.push(["go", options]) }) };
      if (name === "./quick-search-shortcut") return { QUICK_SEARCH_QUERY_LIMIT: 120 };
      if (name === "@tanstack/react-router")
        return {
          defaultParseSearch, defaultStringifySearch,
          useRouter: () => ({ navigate: (options) => events.push(["router", options]) }),
        };
      if (name === "./search-state") return { validateSearchState };
      if (name === "./quick-search-viewport") return quickSearchViewport;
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
          forgetSearch: (term) => {
            recentList = recentList.filter((query) => query !== term);
            return true;
          },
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
      if (name === "@/lib/record-art") return { documentArt: () => ({}), pathArt: () => ({}) };
      if (
        name === "./search-ui" ||
        name === "./search-art-grounds.generated" ||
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
          category,
          shown: 24,
          onShownChange: (count, term) => events.push(["expand", count, term]),
          onCategoryChange: (value) => {
            category = value;
            events.push(["category", value]);
          },
          onQueryChange: (value) => {
            query = value;
            events.push(["query", value]);
          },
        })
      : exports.default({
          open,
          session,
          pathname: "/world",
          takeSeed: () => ({ text: "", submitted: false }),
          onClose,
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
    timers,
    surfaceEvents,
    frames,
    location,
    leave: (name) => listeners.dispatchEvent(new Event(name)),
    find,
    press,
    setOpen(value) {
      if (value && !open) session++;
      open = value;
      render();
    },
    inputFocus(focused, relatedTarget = null) {
      const { props } = find((node) => node.type === "input");
      if (focused) props.onFocus?.();
      else props.onBlur?.({ relatedTarget });
      render();
    },
    advance(ms) {
      now += ms;
    },
    catalogue(status) {
      catalogue = { ...catalogue, documents: status === "ready" ? documents : null, failed: status === "failed" };
      render();
    },
    searchResults,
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
    flushDeferredSearch() {
      deferredQuery = undefined;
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
      if (fullPage) render();
      return prevented;
    },
    flushFrame() {
      assert.equal(frames.length, 1);
      frames.shift()();
    },
  };
}

const quickSearchFixture = () => searchFixture();

function quickSearchLayout(mode, ResizeObserver, IntersectionObserver) {
  const dialog = searchFixture(false, { runEffects: true, ResizeObserver, IntersectionObserver });
  const panel = {
    clientTop: 1,
    clientHeight: mode === "panel" ? 182 : 372,
    scrollTop: 0,
    getBoundingClientRect() {
      return { top: 32, bottom: 32 + this.clientHeight + 2 };
    },
  };
  const list = {
    parentElement: panel,
    style: { overflowY: mode === "panel" ? "visible" : "auto" },
    scrollTop: 0,
    clientTop: 1,
    clientHeight: mode === "panel" ? 360 : 120,
    getBoundingClientRect() {
      const top = 146 - panel.scrollTop;
      return { top, bottom: top + this.clientHeight + 1 };
    },
    ownerDocument: {
      getElementById(id) {
        return {
          id,
          getBoundingClientRect() {
            const y = list.getBoundingClientRect().top + 1 - list.scrollTop;
            if (id === "qs-all") return { top: y + 300, bottom: y + 348 };
            if (id === "qs-link-dream-chapter" || id === "qs-link-world")
              return { top: y + 300, bottom: y + 362 };
            assert.ok(id === "qs-zeus" || id === "qs-rider");
            return { top: y + 38, bottom: y + 140 };
          },
        };
      },
    },
  };
  dialog.find((node) => node.props?.id === "quick-search-list").props.ref.current = list;
  const field = () => dialog.find((node) => node.type === "input").props;
  const input = {
    getAttribute: (name) => field()[name] ?? null,
    focus() {
      list.ownerDocument.activeElement = input;
    },
  };
  field().ref.current = input;
  const focus = (className) => {
    if (className) {
      list.ownerDocument.activeElement = dialog.find((node) => node.props?.className === className);
      assert.ok(list.ownerDocument.activeElement);
    } else input.focus();
    dialog.inputFocus(!className);
  };
  focus();
  dialog.type("ゼウス");
  const bounds = (id) => list.ownerDocument.getElementById(id).getBoundingClientRect();
  return { dialog, panel, list, bounds, focus };
}

test("ArrowUp from the first row brings the field back above a landscape keyboard", () => {
  const { dialog, panel } = quickSearchLayout("panel");
  panel.clientHeight = 132;
  dialog.press("ArrowDown");
  assert.ok(panel.scrollTop > 100, "first row has moved the field out of view");
  dialog.press("ArrowUp");
  assert.equal(
    dialog.find((node) => node.type === "input").props["aria-activedescendant"],
    undefined,
  );
  assert.equal(panel.scrollTop, 0);
});

test("clearing recent queries from the foot reveals even an already focused input", () => {
  const { dialog, panel, list } = quickSearchLayout("panel");
  const input = list.ownerDocument.activeElement;
  dialog.type("");
  dialog.setRecent(["六詠", "ゼウス"]);
  panel.scrollTop = 190;
  dialog.click((node) => node.type === "button" && node.props.children === "検索履歴を消す");
  dialog.setRecent([]);
  assert.equal(list.ownerDocument.activeElement, input);
  assert.equal(panel.scrollTop, 0, "focus alone would leave the field above the visible panel");
});

test("clearing history in another tab recovers focus from a removed dialog action", () => {
  const { dialog, panel, list } = quickSearchLayout("panel");
  const doc = list.ownerDocument;
  const input = doc.activeElement;
  dialog.type("");
  dialog.setRecent(["六詠"]);
  const { ref } = dialog.find((node) => node.props?.children === "検索履歴を消す").props;
  const button = { ownerDocument: doc, isConnected: true };
  doc.activeElement = button;
  doc.body = {};
  panel.scrollTop = 190;
  const release = ref(button);
  release();
  button.isConnected = false;
  doc.activeElement = doc.body;
  dialog.setRecent([]);
  assert.equal(doc.activeElement, input);
  assert.equal(panel.scrollTop, 0);
});

test("editing or returning from a result exposes the field in a short split window", () => {
  const { dialog, panel } = quickSearchLayout("panel");
  // A fine pointer in an 844×150 window has a 76px scrollport below the
  // normal dialog margin. Its 52px field starts 91px down the content.
  panel.clientHeight = 76;
  panel.parentElement = { hasAttribute: (name) => name === "data-short-viewport" };
  panel.querySelector = () => ({
    getBoundingClientRect: () => ({
      top: 124 - panel.scrollTop,
      bottom: 176 - panel.scrollTop,
    }),
  });
  dialog.type("ライダー");
  assert.equal(panel.scrollTop, 67, "an edit shows the whole field");
  let offset = panel.scrollTop;
  const moves = [];
  Object.defineProperty(panel, "scrollTop", {
    get: () => offset,
    set: (value) => { moves.push(value); offset = value; },
  });
  dialog.type("ゼウス");
  assert.deepEqual(moves, [], "editing an already visible field cannot bounce via the top");
  dialog.press("ArrowDown");
  assert.ok(panel.scrollTop > 100);
  dialog.press("ArrowUp");
  assert.equal(panel.scrollTop, 67, "returning to the field keeps it above the fold");
});

test("retiring a selected result releases the compact field without stealing another control's scroll", () => {
  const { dialog, panel, list, focus } = quickSearchLayout("panel");
  let pinned = false;
  const field = {
    offsetHeight: 50,
    contains: (node) => node === input || node?.props?.className === "quick-search-clear",
    hasAttribute: (name) => name === "data-keep-query" && pinned,
    toggleAttribute(name, value) {
      assert.equal(name, "data-keep-query");
      pinned = value;
    },
    removeAttribute(name) { this.toggleAttribute(name, false); },
  };
  const input = list.ownerDocument.activeElement;
  input.parentElement = field;
  input.getBoundingClientRect = () => ({
    top: 91 - panel.scrollTop, bottom: 135 - panel.scrollTop,
  });
  panel.parentElement = { hasAttribute: (attr) => attr === "data-short-viewport" };
  panel.querySelector = () => input;

  dialog.press("ArrowUp");
  assert.equal(pinned, true);
  assert.ok(panel.scrollTop > 0);
  dialog.setRecent(["別タブ"]);
  assert.equal(pinned, true, "history does not replace a search result");
  dialog.catalogue("loading");
  assert.equal(pinned, false, "a replaced option cannot leave the field stuck");
  assert.equal(panel.scrollTop, 0, "the editing caret comes back into view");
  dialog.catalogue("ready");

  dialog.press("ArrowUp");
  focus("quick-search-clear");
  assert.equal(pinned, true);
  assert.ok(panel.scrollTop > 0);
  dialog.setRecent(["別タブで更新"]);
  assert.equal(pinned, true);
  dialog.catalogue("loading");
  assert.equal(pinned, false);
  assert.equal(panel.scrollTop, 0, "the clear button stays visible while it owns focus");
  dialog.catalogue("ready");

  focus();
  dialog.press("ArrowUp");
  assert.equal(pinned, true);
  focus("quick-search-full");
  panel.scrollTop = 350;
  dialog.setRecent([]);
  assert.equal(pinned, true);
  assert.equal(panel.scrollTop, 350, "changing history leaves the focused footer alone");
  dialog.catalogue("loading");
  assert.equal(pinned, false);
  assert.equal(panel.scrollTop, 350, "changing results leaves the focused footer alone");
  dialog.catalogue("ready");

  focus();
  dialog.press("ArrowUp");
  assert.equal(pinned, true);
  dialog.setOpen(false);
  assert.equal(pinned, false, "the next session starts with no sticky field");
  assert.ok(panel.scrollTop > 0, "closing the sheet does not scroll it");
});

test("retiring an unpinned selection recovers the editing field only once", () => {
  const { dialog, panel, list, focus } = quickSearchLayout("panel");
  const input = list.ownerDocument.activeElement;
  let pinned = false;
  input.parentElement = {
    offsetHeight: 50,
    contains: (node) => node === input || node?.props?.className === "quick-search-clear",
    hasAttribute: () => pinned,
    toggleAttribute: (_, enabled) => { pinned = enabled; },
    removeAttribute: () => { pinned = false; },
  };
  panel.clientHeight = 107;
  dialog.type("");
  dialog.press("ArrowUp");
  assert.equal(input.getAttribute("aria-activedescendant"), "qs-link-dream-chapter");
  assert.equal(pinned, false);
  assert.ok(panel.scrollTop > 0);
  dialog.setRecent(["別タブ"]);
  assert.equal(input.getAttribute("aria-activedescendant"), null);
  assert.equal(panel.scrollTop, 0, "the focused caret returns even without a sticky field");
  panel.scrollTop = 80;
  dialog.setRecent([]);
  focus("quick-search-full");
  focus();
  assert.equal(panel.scrollTop, 80, "history and refocus leave an unselected reader alone");

  panel.clientHeight = 132;
  input.parentElement.offsetHeight = 84;
  dialog.type("ゼウス");
  dialog.press("ArrowUp");
  assert.equal(pinned, false);
  focus("quick-search-clear");
  assert.ok(panel.scrollTop > 0);
  dialog.catalogue("loading");
  assert.equal(panel.scrollTop, 0, "the clear button also recovers after text enlargement");
});

test("reopening the sheet cannot scroll it to a previous session's highlighted option", () => {
  const { dialog, panel } = quickSearchLayout("panel");
  dialog.press("ArrowUp");
  assert.ok(panel.scrollTop > 0);
  dialog.setOpen(false);
  panel.scrollTop = 0;
  dialog.setOpen(true);
  assert.equal(panel.scrollTop, 0);
});

function observedQuickSearch(IntersectionObserver) {
  const listeners = new Map();
  class Observer {
    constructor(callback) {
      this.callback = callback;
    }
    observe(node) {
      listeners.set(node, this.callback);
    }
    disconnect() {
      for (const [node, callback] of listeners) {
        if (callback === this.callback) listeners.delete(node);
      }
    }
  }
  return { ...quickSearchLayout("panel", Observer, IntersectionObserver), listeners };
}

test("Tab in a short palette retains an option when the field fits alongside it", () => {
  for (const shiftKey of [false, true]) {
    const { dialog, panel, list, focus } = observedQuickSearch();
    panel.parentElement = { hasAttribute: (name) => name === "data-short-viewport" };
    let pinned = false;
    const field = list.ownerDocument.activeElement;
    panel.querySelector = (selector) => selector === "input" ? field : null;
    field.getBoundingClientRect = () => ({ top: 91 - panel.scrollTop, bottom: 135 - panel.scrollTop });
    field.parentElement = {
      offsetHeight: 50,
      removeAttribute(name) { this.toggleAttribute(name, false); },
      contains(node) { return node === field; },
      hasAttribute: (name) => name === "data-keep-query" && pinned,
      toggleAttribute(name, value) {
        assert.equal(name, "data-keep-query");
        pinned = value;
      },
    };
    const input = () => dialog.find((node) => node.type === "input").props;
    dialog.press("ArrowUp");
    assert.equal(pinned, true);
    assert.equal(dialog.press("Tab", { shiftKey }), false);
    focus("quick-search-clear");
    focus();
    assert.equal(input()["aria-activedescendant"], "qs-all");
    assert.equal(input().value, "ゼウス");
  }
});

test("Tab retires a row when the short palette cannot also show the field", () => {
  for (const shiftKey of [false, true]) {
    const { dialog, panel, focus } = observedQuickSearch();
    panel.parentElement = { hasAttribute: (name) => name === "data-short-viewport" };
    const input = () => dialog.find((node) => node.type === "input").props;
    dialog.press("ArrowUp");
    assert.equal(input()["aria-activedescendant"], "qs-all");
    assert.equal(dialog.press("Tab", { shiftKey }), false, "leave native focus order intact");
    focus("quick-search-clear");
    panel.scrollTop = 0;
    focus();
    assert.equal(panel.scrollTop, 0, "returning to the field must not scroll back to the row");
    assert.equal(input()["aria-activedescendant"], undefined);
    assert.equal(input().value, "ゼウス");
  }
});

test("a swipe past the pinned field reveals the final option without changing scroll or focus", () => {
  let sample, delayedEntry;
  class Intersection {
    constructor(callback, { root, rootMargin }) {
      assert.equal(root, panel);
      this.bottom = panel.clientHeight + parseFloat(rootMargin.split(" ")[2]);
      this.callback = callback;
    }
    observe(row) {
      assert.equal(row.id, input.getAttribute("aria-activedescendant"));
      sample = () => this.sample(row.id);
      delayedEntry = () => this.callback([{ isIntersecting: false }], this);
    }
    disconnect() { sample = null; }
    sample(id) {
      const { top, bottom } = bounds(id);
      const y = panel.getBoundingClientRect().top + panel.clientTop;
      this.callback([{ isIntersecting: bottom >= y && top <= y + this.bottom }], this);
    }
  }
  const { dialog, panel, list, bounds, listeners, focus } = observedQuickSearch(Intersection);
  const input = list.ownerDocument.activeElement;
  let pinned = false;
  input.parentElement = {
    offsetHeight: 50,
    contains: (node) => node === input,
    hasAttribute: () => pinned,
    removeAttribute: () => { pinned = false; },
    toggleAttribute(name, value) {
      assert.equal(name, "data-keep-query");
      pinned = value;
    },
  };
  dialog.press("ArrowUp");
  // Extra 69px after the last row for list padding and the footer.
  const height = panel.scrollTop + panel.clientHeight + 69;
  panel.scrollTop = height - panel.clientHeight;
  sample?.();
  assert.equal(pinned, true, "182px leaves room for all three controls");
  panel.clientHeight = 132;
  listeners.get(panel)();
  sample?.();
  assert.equal(pinned, true, "the caret stays beside the selected row after rotation");
  const selected = panel.scrollTop;
  panel.scrollTop = height - panel.clientHeight;
  sample?.();
  assert.equal(pinned, false, "the sticky input cannot cover the last option");
  delayedEntry();
  assert.equal(pinned, false, "an older intersection cannot pin the field over a newer swipe");
  listeners.get(panel)();
  sample?.();
  assert.equal(pinned, false, "an unchanged resize delivery must not undo a swipe to the footer");
  assert.equal(panel.scrollTop, height - panel.clientHeight);
  assert.equal(list.ownerDocument.activeElement, input);
  assert.equal(input.getAttribute("aria-activedescendant"), "qs-all");
  panel.scrollTop = selected;
  sample?.();
  assert.equal(pinned, true, "scrolling back restores the field");
  panel.scrollTop = height - panel.clientHeight;
  const stale = sample;
  stale();
  focus("quick-search-clear");
  assert.equal(sample, null);
  stale();
  assert.equal(pinned, true, "a queued crossing cannot hide the focused clear button");
  focus();
  input.parentElement.offsetHeight = 84;
  listeners.get(input.parentElement)();
  assert.equal(sample, null, "an enlarged field and row no longer fit together");
  assert.equal(pinned, false);
  input.parentElement.offsetHeight = 50;
  listeners.get(input.parentElement)();
  assert.equal(pinned, true);
  dialog.press("ArrowDown");
  assert.equal(sample, null, "records need no overlap observer");

  dialog.type("");
  for (const [id, size] of [["qs-link-dream-chapter", 132], ["qs-link-world", 152]]) {
    panel.clientHeight = size;
    panel.scrollHeight = 553;
    dialog.press("ArrowUp");
    assert.equal(input.getAttribute("aria-activedescendant"), id);
    assert.equal(pinned, true);
    // Both tiles occupy the same final grid row with 8px extra padding.
    const rowEnd = bounds(id).bottom - panel.getBoundingClientRect().top - panel.clientTop;
    panel.scrollTop += rowEnd + 69 + 8 - size;
    sample?.();
    assert.equal(pinned, false, id + " clears the field at the scroll limit");
    assert.equal(panel.scrollTop, panel.scrollHeight - size);
    // Simulate late font metrics after the reader has exposed the footer.
    const previous = list.getBoundingClientRect.bind(list);
    list.clientHeight += 13;
    list.getBoundingClientRect = () => {
      const box = previous();
      return { ...box, top: box.top + 13, bottom: box.bottom + 13 };
    };
    panel.scrollHeight += 13;
    listeners.get(list)();
    assert.equal(panel.scrollTop, panel.scrollHeight - size, "the footer stays in view");
    assert.equal(pinned, false);
    panel.clientWidth = (panel.clientWidth ?? 844) - 100;
    listeners.get(panel)();
    assert.ok(panel.scrollTop < panel.scrollHeight - size, "a split-view resize reveals the selection");
    assert.equal(pinned, true);
    list.clientHeight -= 13;
    list.getBoundingClientRect = previous;
  }
});

test("a resize cannot scroll the clear button or footer out of view after Tab", () => {
  const { dialog, panel, bounds, focus, listeners } = observedQuickSearch();
  dialog.press("ArrowUp");
  const pending = listeners.get(panel);
  focus("quick-search-clear");
  panel.scrollTop = 0;
  panel.clientHeight = 132;
  pending();
  assert.equal(panel.scrollTop, 0, "a queued resize must leave the clear button in view");
  assert.equal(listeners.size, 0);

  focus();
  assert.equal(bounds("qs-all").bottom, 165, "returning to the field reveals its selection");
  dialog.press("ArrowDown");
  const first = listeners.get(panel);
  focus("quick-search-full");
  panel.scrollTop = 350;
  panel.clientHeight = 182;
  first();
  assert.equal(panel.scrollTop, 350, "footer focus wins over the highlighted first row");
  focus();
  assert.equal(bounds("qs-zeus").top, 33);
  dialog.press("ArrowUp");
  first();
  assert.equal(panel.scrollTop, 0, "a late callback cannot revive a cleared highlight");
  panel.scrollTop = 70;
  focus("quick-search-full");
  focus();
  assert.equal(panel.scrollTop, 70, "refocusing without a selection leaves manual scroll alone");
  assert.equal(listeners.size, 0);
});

test("the active option follows the scroll area across keyboard and orientation changes", () => {
  const { dialog, panel, list, bounds, listeners } = observedQuickSearch();
  const end = (node) => node.getBoundingClientRect().top + node.clientTop + node.clientHeight;
  dialog.press("ArrowUp");
  assert.equal(bounds("qs-all").bottom, end(panel));

  // Keyboard closes. The panel now fits and the list becomes the scroller.
  Object.assign(panel, { scrollTop: 0, clientHeight: 372 });
  list.style.overflowY = "auto";
  list.clientHeight = 120;
  listeners.get(list)?.();
  assert.equal(bounds("qs-all").bottom, end(list));
  assert.equal(panel.scrollTop, 0);

  // The keyboard returns, then the visible area shrinks with the same list.
  Object.assign(list, { scrollTop: 0, clientHeight: 360 });
  list.style.overflowY = "visible";
  panel.clientHeight = 182;
  listeners.get(panel)?.();
  assert.equal(bounds("qs-all").bottom, end(panel));
  panel.clientHeight = 132;
  listeners.get(panel)?.();
  assert.equal(bounds("qs-all").bottom, end(panel));
  assert.equal(list.scrollTop, 0);

  dialog.press("ArrowDown");
  dialog.press("ArrowUp");
  panel.scrollTop = 70;
  panel.clientHeight = 180;
  listeners.get(panel)?.();
  assert.equal(panel.scrollTop, 70, "manual reading survives a resize with no selection");
  assert.equal(listeners.size, 0);
});

for (const mode of ["list", "panel"]) {
  test(`quick-search arrows and edits scroll the ${mode} that contains the results`, () => {
    const { dialog, panel, list, bounds } = quickSearchLayout(mode);
    const target = mode === "panel" ? panel : list;
    const other = mode === "panel" ? list : panel;
    const start = target.getBoundingClientRect().top + target.clientTop;
    dialog.press("ArrowUp");
    assert.equal(bounds("qs-all").bottom, start + target.clientHeight, "last row above lower border");
    dialog.press("ArrowDown");
    assert.equal(bounds("qs-zeus").top, start, "wrapped row below upper border");
    assert.equal(other.scrollTop, 0);
    dialog.type("ライダー");
    assert.equal(target.scrollTop, 0, "a new query returns to its field and first results");
    dialog.catalogue("failed");
    panel.scrollTop = 90;
    dialog.click((node) => node.type === "button" && node.props.children === "再試行");
    assert.equal(panel.scrollTop, 0, "retry returns to the focused field");
  });
}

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

test("new-tab search links preserve literal input through the router parser", () => {
  for (const query of ["3.0", '"ゼウス"', "[7]", "星+月"]) {
    const dialog = quickSearchFixture();
    const check = ({ props: { href } }) => {
      const url = new URL(href, "https://example.test");
      assert.equal(url.pathname, "/search");
      assert.equal(validateSearchState(defaultParseSearch(url.search)).q, query);
    };
    dialog.setRecent([query]);
    check(dialog.find((node) => node.props?.id === "qs-recent-0"));
    dialog.searchResults.set(query, dialog.searchResults.get("ゼウス"));
    dialog.type(query);
    check(dialog.find((node) => node.props?.id === "qs-all"));
    check(dialog.find((node) => node.props?.className === "quick-search-full"));

    const page = searchFixture(true);
    page.searchResults.set(query, page.searchResults.get("六詠"));
    page.type(query);
    const more = (node) => node.props?.className === "search-more-option";
    assert.equal(page.click(more, { metaKey: true }), false);
    check(page.find(more));
    assert.equal(new URL(page.find(more).props.href, "https://example.test").searchParams.get("category"), "people");
  }
});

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

test("holding Escape clears once and a fresh press closes even without a native cancel event", () => {
  const dialog = quickSearchFixture();
  const modal = {
    ownerDocument: { documentElement: { dataset: { worldEffects: "economy" } } },
    dataset: {},
    open: true,
    close() { this.open = false; },
  };
  dialog.find((node) => node.type === "dialog").props.ref.current = modal;
  dialog.type("ゼウス");
  assert.equal(dialog.press("Escape"), true);
  assert.equal(dialog.find((node) => node.type === "input").props.value, "");
  assert.equal(dialog.press("Escape", { repeat: true }), true, "block native dialog cancel");
  assert.deepEqual(dialog.events, []);
  assert.equal(modal.open, true);
  assert.equal(dialog.press("Escape"), true, "handle the second press on the search input");
  assert.equal(modal.open, false);
  assert.deepEqual(dialog.events, [["close"]]);
});

test("only a change to the visible category buttons announces a new search ring layout", () => {
  const page = searchFixture(true);
  assert.deepEqual(page.surfaceEvents, []);
  page.type("ゼウス");
  assert.deepEqual(page.surfaceEvents, ["search-ring"], "the categories shrink to the compact ring");
  page.type("ライダー");
  page.type("ライダー ");
  assert.equal(page.surfaceEvents.length, 1, "the same controls do not rescan the page on each key");
  page.type("該当なし");
  assert.equal(page.surfaceEvents.length, 2, "the last matching category disappeared");
  page.type("");
  assert.equal(page.surfaceEvents.length, 3, "browsing restores the full ring");
});

test("setting or clearing a search filter also changes the targets beside the ring", () => {
  const page = searchFixture(true);
  page.type("ゼウス");
  page.click((node) => node.props?.["data-category-id"] === "people");
  assert.equal(page.surfaceEvents.length, 2, "the clear-filter button appears");
  page.click((node) => node.props?.["data-category-id"] === "all");
  assert.equal(page.surfaceEvents.length, 3, "the clear-filter button disappears");
});

test("holding Escape after deselecting a full-search result keeps the query", () => {
  const page = searchFixture(true);
  const input = () => page.find((node) => node.type === "input").props;
  page.type("ゼウス");
  page.press("ArrowDown");
  assert.ok(input()["aria-activedescendant"]);
  assert.equal(page.press("Escape"), true);
  assert.equal(input()["aria-activedescendant"], undefined);
  assert.equal(page.press("Escape", { repeat: true }), true);
  assert.equal(input().value, "ゼウス");
  assert.equal(page.press("Escape"), true);
  assert.equal(input().value, "");
});

for (const full of [false, true]) {
  test(`a held IME Escape preserves the committed ${full ? "full" : "quick"} search query`, () => {
    const search = searchFixture(full);
    const value = () => search.find((node) => node.type === "input").props.value;
    search.startComposition();
    search.type("ぜうす");
    assert.equal(search.press("Escape", { keyCode: 229, isComposing: true }), true);
    search.endComposition("ゼウス");
    search.advance(1);
    assert.equal(search.press("Escape", { keyCode: 27 }), true);
    assert.equal(value(), "ゼウス");
    search.advance(350);
    assert.equal(search.press("Escape", { keyCode: 27, repeat: true }), true);
    assert.equal(value(), "ゼウス");
    assert.equal(search.press("Escape", { keyCode: 27 }), true);
    assert.equal(value(), "");
  });
}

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

test("Back retires pending search edits even if the restored entry has the same query", () => {
  for (const q of ["", "[7]"]) {
    const page = searchFixture(true, { runEffects: true });
    if (q) {
      page.type(q);
      page.press("Enter");
      page.events.length = 0;
    }
    page.type("六詠");
    assert.equal(page.timers.size, 1);
    page.location.search = defaultStringifySearch({ q: q || undefined });
    page.leave("popstate");
    page.flushDeferredSearch();
    for (const callback of page.timers.values()) callback();
    assert.deepEqual(page.events, [], "a stale debounce must not replace the restored URL");
    assert.equal(page.find((node) => node.type === "input").props.value, q);
    page.type("ゼウス");
    for (const callback of page.timers.values()) callback();
    assert.deepEqual(page.events, [["query", "ゼウス"]], "a new edit can still replace the URL");
  }
});

test("full search recognizes alternate casing on the same route", () => {
  for (const pathname of ["/Search", "/SEARCH/"]) {
    const page = searchFixture(true, { runEffects: true });
    page.location.pathname = pathname;
    page.type("六詠");
    for (const callback of page.timers.values()) callback();
    assert.deepEqual(page.events, [["query", "六詠"]]);
    page.flushDeferredSearch(); // Commit the first query before the next history entry.
    page.location.search = "?q=abc";
    page.leave("popstate");
    page.flushDeferredSearch();
    assert.equal(page.find((node) => node.type === "input").props.value, "abc");
  }
});

test("a pending full-search write cannot redirect a departure back to the search page", () => {
  for (const traversal of [true, false]) {
    const page = searchFixture(true, { runEffects: true });
    page.type("六詠");
    assert.equal(page.timers.size, 1);
    page.location.pathname = "/world";
    if (traversal) page.leave("popstate");
    // The next route is still loading, so SearchPage has not unmounted yet.
    for (const callback of page.timers.values()) callback();
    assert.deepEqual(page.events, [], traversal ? "history traversal" : "route navigation");
  }
});

test("a glossary term with spaces points to one quick-search option and opens its original record", async () => {
  const { DREAM_GLOSSARY } = await import("../src/components/dream-chapter/dream-chapter-data.ts");
  const { term } = DREAM_GLOSSARY.find((entry) => entry.term.startsWith("ノクスドライバー"));
  const id = "dream-term-" + term;
  const record = { document: { id, category: "world", to: "/dream-chapter", hash: "glossary" } };
  const encoded = { document: { ...record.document, id: id.replaceAll(" ", "%20") } };
  const dialog = quickSearchFixture();
  dialog.searchResults.set("ノクス", [record, encoded]);
  dialog.type("ノクス");
  dialog.press("ArrowDown");
  const activeId = dialog.find((node) => node.type === "input").props["aria-activedescendant"];
  assert.match(activeId, /^\S+$/);
  const option = dialog.find((node) => node.props?.id === activeId);
  assert.equal(option.props.active, true);
  assert.equal(option.props.result, record);
  assert.notEqual(dialog.find((node) => node.props?.result === encoded).props.id, activeId);
  dialog.press("Enter");
  dialog.flushFrame();
  assert.equal(dialog.events.at(-1)[1].document.id, id);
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

function fullSearchWithGroup() {
  const page = searchFixture(true, { runEffects: true });
  const input = () => page.find((node) => node.props?.id === "record-query").props;
  input().ref.current = {
    focus: ({ preventScroll }) => page.events.push(["focus", preventScroll]),
    scrollIntoView: ({ block, behavior }) => page.events.push(["field", block, behavior]),
  };
  page.type("六詠");
  return { page, input };
}

for (const action of ["reuse", "remove", "clear"]) {
  test(`a remote update restores focus only if the focused recent ${action} control is gone`, () => {
    const { page } = fullSearchWithGroup();
    page.type("");
    page.setRecent(["六詠"]);
    const control = () => page.find((node) => node.type === "button" &&
      (action === "reuse" ? node.props.children === "六詠" : node.props.className === `search-recent-${action}`));
    const doc = { body: {} };
    const button = { ownerDocument: doc, isConnected: true };
    const { ref } = control().props;
    page.events.length = 0;
    doc.activeElement = button;
    const detach = ref(button);
    page.setRecent(["六詠", "ゼウス"]);
    assert.equal(control().props.ref, ref, "a retained control keeps the same ref");
    detach();
    button.isConnected = false;
    doc.activeElement = {};
    page.setRecent([]);
    assert.deepEqual(page.events, [], "focus has already moved elsewhere");
    doc.activeElement = doc.body;
    page.setRecent(["六詠"]);
    assert.deepEqual(page.events, [], "a stale removal cannot move focus later");
    button.isConnected = true;
    doc.activeElement = button;
    control().props.ref(button)();
    button.isConnected = false;
    doc.activeElement = doc.body;
    page.setRecent([]);
    assert.deepEqual(page.events, [["focus", true], ["field", "nearest", "instant"]]);
  });
}

for (const action of ["remove", "clear"]) {
  test(`full search reveals the input after ${action} at the end of the recent list`, () => {
    const { page } = fullSearchWithGroup();
    page.type("");
    page.setRecent(Array.from({ length: 8 }, (_, i) => `資料${i}`));
    page.events.length = 0;
    page.click((node) => node.props?.className === `search-recent-${action}` &&
      (action === "clear" || node.props["aria-label"].includes("資料7")));
    assert.deepEqual(page.events, [["focus", true], ["field", "nearest", "instant"]]);
    assert.equal(
      page.find((node) => node.props?.className === "search-recent-notice").props.children,
      action === "remove" ? "最近の検索から「資料7」を削除しました。" : "検索履歴を消去しました。",
    );
    assert.equal(Boolean(page.find((node) => node.props?.className === "search-recent-term")), action === "remove");
  });
}

function observeSearchResultsFocus(page) {
  page.find((node) => node.props?.id === "record-results-heading").props.ref.current = {
    focus: ({ preventScroll }) => page.events.push(["results-focus", preventScroll]),
    scrollIntoView: ({ block, behavior }) => page.events.push(["results-scroll", block, behavior]),
  };
}

test("expansion commits the visible query and count without a later reset to page one", () => {
  const { page } = fullSearchWithGroup();
  page.click((node) => node.props?.["data-category-id"] === "people");
  page.searchResults.set("人物", Array.from({ length: 46 }, (_, i) => ({
    document: { id: "person-" + i, category: "people", to: "/characters" },
  })));
  page.type("人物");
  page.events.length = 0;
  assert.equal(page.timers.size, 1, "the draft has not reached the URL yet");
  page.click((node) => node.props?.className === "search-more");
  for (const callback of page.timers.values()) callback();
  assert.deepEqual(page.events, [["expand", 48, "人物"]]);
  page.type("別の検索語", "人物");
  page.click((node) => node.props?.className === "search-more");
  assert.equal(page.events.filter(([event]) => event === "expand").length, 1, "ignore stale results");
});

test("opening a classification from its show-all link moves focus to the new results", () => {
  const { page } = fullSearchWithGroup();
  observeSearchResultsFocus(page);
  const more = (node) => node.props?.id === "search-records-more-people";
  page.events.length = 0;
  assert.equal(page.click(more, { ctrlKey: true }), false);
  assert.deepEqual(page.events, []);
  assert.equal(page.click(more, { detail: 0 }), true);
  assert.deepEqual(page.events, [
    ["category", "people"],
    ["results-focus", true],
    ["results-scroll", "start", "instant"],
  ]);
});

test("submitting during a deferred search moves focus only when the current results arrive", () => {
  const page = searchFixture(true, { runEffects: true });
  observeSearchResultsFocus(page);
  page.type("ライダー", "ゼウス");
  page.press("Enter");
  assert.deepEqual(page.events, [
    ["remember", "ライダー"],
    ["query", "ライダー"],
  ]);
  // The deferred render catches up. Dispatching the same value would simulate a
  // later edit, which correctly cancels the original focus request.
  page.flushDeferredSearch();
  assert.deepEqual(page.events.slice(-2), [
    ["results-focus", true],
    ["results-scroll", "start", "instant"],
  ]);
});

test("opening a category by keyboard cannot scroll to the record at the old preview index", () => {
  const { page, input } = fullSearchWithGroup();
  for (let i = 0; i < 5; i++) page.press("ArrowDown");
  assert.equal(input()["aria-activedescendant"], "search-records-more-people");
  page.events.length = 0;
  assert.equal(page.press("Enter"), true);
  assert.deepEqual(page.events, [
    ["category", "people"],
    ["focus", true],
    ["field", "nearest", "instant"],
  ]);
  assert.equal(input()["aria-activedescendant"], undefined);
  page.press("ArrowDown");
  assert.equal(input()["aria-activedescendant"], "person-0");
  assert.deepEqual(page.events.at(-1), ["scroll", "person-0", "nearest"]);
});

test("Escape from the last option and Up from the first reveal the full-search field", () => {
  for (const [select, release] of [
    ["ArrowUp", "Escape"],
    ["ArrowDown", "ArrowUp"],
  ]) {
    const { page, input } = fullSearchWithGroup();
    page.press(select);
    assert.ok(input()["aria-activedescendant"]);
    assert.equal(page.press(release), true);
    assert.equal(input()["aria-activedescendant"], undefined);
    assert.equal(input().value, "六詠");
    assert.deepEqual(page.events.at(-1), ["field", "nearest", "instant"]);
  }
});

test("a category button or a new draft cannot inherit a full-search highlight", () => {
  const filtered = fullSearchWithGroup();
  filtered.page.press("ArrowUp");
  filtered.page.events.length = 0;
  filtered.page.click((node) => node.props?.["data-category-id"] === "people");
  assert.deepEqual(filtered.page.events, [["category", "people"]]);
  assert.equal(filtered.input()["aria-activedescendant"], undefined);

  const edited = fullSearchWithGroup();
  edited.page.press("ArrowDown");
  edited.page.events.length = 0;
  edited.page.type("ゼウス");
  edited.page.type("ゼウス様");
  assert.deepEqual(edited.page.events, [["field", "nearest", "instant"]]);
  assert.equal(edited.input()["aria-activedescendant"], undefined);
});

test("an unchanged filtered highlight stays still and ends when focus leaves full search", () => {
  const { page, input } = fullSearchWithGroup();
  page.click((node) => node.props?.["data-category-id"] === "people");
  page.press("ArrowUp");
  assert.equal(input()["aria-activedescendant"], "person-5");
  page.events.length = 0;

  page.setRecent(["ゼウス"]);
  assert.equal(input()["aria-activedescendant"], "person-5");
  assert.deepEqual(page.events, [], "updating history does not scroll the same selection again");

  page.inputFocus(false);
  page.setRecent(["ライダー"]);
  page.inputFocus(true);
  assert.equal(input()["aria-activedescendant"], undefined);
  assert.deepEqual(page.events, []);
  assert.equal(page.press("Enter"), false, "returning to the field submits the draft");
  assert.deepEqual(page.events, [
    ["remember", "六詠"],
    ["query", "六詠"],
  ]);
});

test("another tab updating recent queries cannot change where Enter opens a search result", () => {
  const dialog = searchFixture(false, { runEffects: true });
  dialog.type("ゼウス");
  dialog.press("ArrowDown");
  const active = () => dialog.find((node) => node.type === "input").props["aria-activedescendant"];
  assert.equal(active(), "qs-zeus");
  for (const updated of [["ライダー"], ["六詠", "ライダー"], []]) {
    dialog.setRecent(updated);
    assert.equal(active(), "qs-zeus", "the active result has not changed");
  }
  dialog.press("Enter");
  dialog.flushFrame();
  const [action, result, fromKeyboard] = dialog.events.at(-1);
  assert.equal(action, "open");
  assert.equal(result.document.to, "/managers/zeus");
  assert.equal(fromKeyboard, true);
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
  // "/" can now be the dashboard, the opening or a pending view swap.
  assert.equal(quickSearchBlocked(doc({ selectors: [".command-deck"] }), "/"), false);
  for (const selector of [".cine-stage", "dialog[open]", '#site-side-panel[data-open="true"]']) {
    assert.ok(quickSearchBlocked(doc({ selectors: [".command-deck", selector] }), "/"), selector);
  }
  assert.ok(quickSearchBlocked(doc({ selectors: [".command-deck"], attributes: ["data-loading"] }), "/"));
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
    nextChapter(LIBRARY_ENTRIES.find((entry) => entry.id === "dream-case-5"))?.id,
    "dream-case-6",
  );
  assert.equal(
    nextChapter(LIBRARY_ENTRIES.find((entry) => entry.id === "dream-case-6")),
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

test("moving to another control cancels deferred quick search and leaves a fresh Enter available", () => {
  for (const action of ["Tab", "Shift+Tab", "focus"]) {
    const dialog = searchFixture(false, { runEffects: true });
    dialog.catalogue("loading");
    dialog.type("ゼウス");
    assert.equal(dialog.press("Enter"), true);
    if (action === "focus") dialog.inputFocus(false, { tagName: "BUTTON" });
    else assert.equal(dialog.press("Tab", { shiftKey: action === "Shift+Tab" }), false);
    dialog.catalogue("ready");
    assert.equal(dialog.frames.length, 0, action);
    dialog.inputFocus(true);
    assert.equal(dialog.press("Enter"), true);
    dialog.flushFrame();
    assert.equal(dialog.events.at(-1)[1].search.q, "ゼウス");
  }
});

test("blur without another focus target keeps a deliberate search submission", () => {
  const dialog = searchFixture(false, { runEffects: true });
  dialog.catalogue("loading");
  dialog.type("ゼウス");
  dialog.press("Enter");
  dialog.inputFocus(false);
  dialog.catalogue("ready");
  dialog.flushFrame();
  assert.equal(dialog.events.at(-1)[1].search.q, "ゼウス");
});

test("leaving the page cancels both loading and next-frame search navigation", () => {
  for (const event of ["popstate", "pagehide"]) {
    for (const loading of [true, false]) {
      const dialog = searchFixture(false, { runEffects: true });
      if (loading) dialog.catalogue("loading");
      dialog.type("ゼウス");
      dialog.press("Enter");
      assert.equal(dialog.frames.length, loading ? 0 : 1);
      dialog.leave(event);
      if (loading) dialog.catalogue("ready");
      assert.equal(dialog.frames.length, 0, event);
      assert.equal(dialog.events.some(([kind]) => kind === "go"), false);
    }
  }
});

test("reopening before the next frame leaves the new session free to submit or dismiss", () => {
  for (const submit of [true, false]) {
    const dialog = searchFixture(false, { runEffects: true });
    dialog.type("ゼウス");
    dialog.press("Enter");
    dialog.setOpen(false);
    assert.equal(dialog.frames.length, 1, "ordinary close still allows navigation");
    dialog.setOpen(true);
    if (submit) {
      dialog.type("ライダー");
      dialog.press("Enter");
    }
    dialog.setOpen(false);
    assert.equal(dialog.frames.length, submit ? 1 : 0);
    if (submit) dialog.flushFrame();
    const targets = dialog.events.filter(([kind]) => kind === "go").map(([, route]) => route.search.q);
    assert.deepEqual(targets, submit ? ["ライダー"] : []);
  }
});

test("a menu search waits for focus restoration and cannot cross a history traversal", () => {
  const chrome = read("src/components/world/world-chrome.tsx");
  const start = chrome.indexOf("  const openMenuSearch =");
  const end = chrome.indexOf("\n  const onPanelKeyDown", start);
  assert.ok(start >= 0 && end > start);
  const handler = ts.transpileModule(chrome.slice(start, end), {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  for (const action of ["open", "popstate", "pagehide", "unmount", "repeat", "Escape", "Tab", "Option+Tab", "IME", "pointerdown"]) {
    const frames = new Map();
    const listeners = new Map();
    const events = [];
    let next = 0;
    const sideMenuRestoreFocusRef = { current: false };
    const cancelMenuSearch = { current: null };
    const dispatchQuickSearch = () => events.push("search");
    const open = runInNewContext(handler + "\nopenMenuSearch", {
      sideMenuRestoreFocusRef,
      cancelMenuSearch,
      watchQuickSearchDeparture: quickSearchViewport.watchQuickSearchDeparture,
      dispatchQuickSearch,
      openQuickSearch: dispatchQuickSearch,
      close() {
        assert.equal(sideMenuRestoreFocusRef.current, true);
        events.push("close");
      },
      window: {
        location: { href: "https://example.test/world#riders" },
        requestAnimationFrame(callback) {
          frames.set(next, callback);
          return next++;
        },
        cancelAnimationFrame: (id) => frames.delete(id),
        addEventListener(type, fn) {
          assert(!listeners.has(type), "only one pending handoff");
          listeners.set(type, fn);
        },
        removeEventListener(type, fn) {
          if (listeners.get(type) === fn) listeners.delete(type);
        },
      },
    });
    open();
    assert.deepEqual(events, ["close"]);
    if (action === "repeat") open();
    // Same URL, different history entry. No location comparison can detect this.
    if (action === "unmount") cancelMenuSearch.current?.();
    else if (["Escape", "Tab", "Option+Tab", "IME"].includes(action)) {
      listeners.get("keydown")?.({
        key: action === "Escape" || action === "IME" ? "Escape" : "Tab",
        altKey: action === "Option+Tab",
        isComposing: action === "IME",
      });
    } else listeners.get(action)?.();
    const allowed = action === "open" || action === "repeat" || action === "IME";
    assert.equal(frames.size, allowed ? 1 : 0, action);
    for (const fn of frames.values()) fn();
    assert.deepEqual(events.filter((event) => event === "search"), allowed ? ["search"] : []);
    assert.equal(listeners.size, 0);
    assert.equal(cancelMenuSearch.current, null);
  }
});
