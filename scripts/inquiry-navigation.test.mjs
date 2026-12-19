import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  defaultParseSearch,
} from "@tanstack/react-router";
import * as scenePaths from "../src/lib/episode-scene-paths.ts";
import { readEpisodeSceneDocumentVisit } from "../src/lib/episode-scene-early-return.ts";
import { guardedHref } from "../src/lib/guarded-href.ts";
import * as worldReading from "../src/lib/world-reading-section.ts";

function compile(path) {
  return ts.transpileModule(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
}

const guides = {};
runInNewContext(compile("src/lib/inquiry-guides.ts"), { exports: guides });
const navigationSource = compile("src/components/library/inquiry-navigation.tsx");
const Link = Symbol("Router Link");

function mount(location) {
  const calls = [];
  const exports = {};
  runInNewContext(navigationSource, {
    exports,
    require(name) {
      if (name === "react") return { useRef: (current) => ({ current }) };
      if (name === "react/jsx-runtime") {
        const jsx = (type, props, key) => ({ type, props, key });
        return { jsx, jsxs: jsx };
      }
      if (name === "@tanstack/react-router")
        return {
          Link,
          useRouterState: ({ select }) => select({ location }),
          useRouter: () => ({ navigate: (options) => calls.push(options) }),
        };
      if (name === "@/lib/inquiry-guides") return guides;
      if (name === "@/lib/world-reading-section") return worldReading;
      if (name === "./record-return-navigation")
        return { RecordReturnNavigation: Symbol("Record return") };
      if (name === "./scene-return-navigation")
        return { SceneReturnNavigation: Symbol("Scene return") };
      throw new Error(`Unexpected dependency: ${name}`);
    },
  });
  return { tree: exports.InquiryGuideNavigation(), calls };
}

function nodes(tree, predicate) {
  if (Array.isArray(tree)) return tree.flatMap((node) => nodes(node, predicate));
  if (!tree || typeof tree !== "object") return [];
  return [...(predicate(tree) ? [tree] : []), ...nodes(tree.props?.children, predicate)];
}

function text(tree) {
  if (Array.isArray(tree)) return tree.map(text).join("");
  if (tree === null || tree === undefined || typeof tree === "boolean") return "";
  if (typeof tree === "object") return text(tree.props?.children);
  return String(tree);
}

test("ordinary visits, invalid query values and unrelated routes do not activate the guide", () => {
  for (const guide of [undefined, "unknown", "", ["keepers"], { id: "keepers" }, 1]) {
    assert.equal(
      mount({ pathname: "/world", search: { guide }, hash: "manager-archive" }).tree,
      null,
    );
  }
  for (const pathname of ["/library", "/gallery", "/search", "/managers/zeus-extra"]) {
    assert.equal(mount({ pathname, search: { guide: "keepers" }, hash: "" }).tree, null);
  }
});

test("every guide stop offers only its actual neighbours and returns to the same guide", () => {
  for (const guide of guides.INQUIRY_GUIDES) {
    for (const [index, stop] of guide.stops.entries()) {
      const { tree } = mount({ pathname: stop.to, search: { guide: guide.id }, hash: "elsewhere" });
      assert.equal(tree.type, "details");
      assert.equal(tree.key, `${guide.id}:${stop.id}`);
      assert.equal(tree.props["data-tone"], guide.color);
      assert.equal(
        text(nodes(tree, (node) => node.type === "summary")[0]),
        `◇探索案内${index + 1} / ${guide.stops.length}`,
      );
      const links = nodes(tree, (node) => node.type === Link);
      const neighbours = [guide.stops[index - 1], guide.stops[index + 1]].filter(Boolean);
      assert.equal(links.length, neighbours.length + 1);
      neighbours.forEach((neighbour, position) => {
        assert.equal(links[position].props.to, neighbour.to);
        assert.equal(links[position].props.hash, neighbour.hash);
        assert.equal(links[position].props.search.guide, guide.id);
      });
      const returning = links.at(-1);
      assert.equal(returning.props.to, "/library");
      assert.equal(returning.props.hash, "inquiry");
      assert.equal(returning.props.search.guide, guide.id);
      assert.match(text(returning), /問いの案内へ戻る/);
      assert.ok(text(tree).includes(stop.lookFor));
      assert.match(text(tree), /読了の記録ではありません/);
    }
  }
});

test("ending a World guide keeps the reader's offset independently of the fragment", () => {
  for (const hash of ["top", "story", "manager-archive", "riders", "world-column-02", "glossary"]) {
    const { tree, calls } = mount({ pathname: "/world", search: { guide: "keepers" }, hash });
    nodes(tree, (node) => node.type === "button")[0].props.onClick();
    assert.equal(calls[0].hash, hash);
    assert.equal(calls[0].hashScrollIntoView, false);
    assert.equal(calls[0].resetScroll, false);
    assert.equal(calls[0].replace, true);
  }
});

test("only reading sections opt out of the router's normal fragment behavior", () => {
  for (const [pathname, guide, hash, expected] of [
    ["/managers/rex-loi", "keepers", "dossier-profile", false],
    ["/riders/saga", "forms", "dossier-profile", false],
    ["/dream-chapter", "chronology", "cases", false],
    ["/world", "keepers", "ed", undefined],
    ["/world", "keepers", "re-dive", undefined],
    ["/world/ep/05", "chronology", "scene-2", undefined],
    ["/form-archive", "forms", "other", undefined],
  ]) {
    const { tree, calls } = mount({ pathname, search: { guide }, hash });
    nodes(tree, (node) => node.type === "button")[0].props.onClick();
    assert.equal(calls[0].hashScrollIntoView, expected);
    assert.equal(calls[0].hash, hash);
  }
});

test("ending the guide preserves the document, anchor and every unrelated query value", () => {
  const search = { guide: "keepers", q: "ゼウス", shown: 48, category: "people" };
  const { tree, calls } = mount({ pathname: "/managers/zeus", search, hash: "dossier-abilities" });
  const button = nodes(tree, (node) => node.type === "button")[0];
  button.props.onClick();
  assert.equal(calls.length, 1);
  const navigation = calls[0];
  assert.equal(navigation.to, "/managers/zeus");
  assert.equal(navigation.hash, "dossier-abilities");
  assert.equal(navigation.replace, true);
  assert.equal(navigation.resetScroll, false);
  assert.equal(navigation.hashScrollIntoView, false);
  const current = { ...search, extra: "added since render" };
  const nextSearch = navigation.search(current);
  assert.equal(nextSearch.guide, undefined);
  assert.equal(nextSearch.q, current.q);
  assert.equal(nextSearch.shown, current.shown);
  assert.equal(nextSearch.category, current.category);
  assert.equal(nextSearch.extra, current.extra);
  assert.equal(current.guide, "keepers", "the router's current search must not be mutated");
});

test("Escape closes the open disclosure and restores summary focus without ending the guide", () => {
  const { tree, calls } = mount({
    pathname: "/world",
    search: { guide: "keepers" },
    hash: "manager-archive",
  });
  let focusCount = 0;
  const details = {
    open: true,
    querySelector(selector) {
      assert.equal(selector, "summary");
      return { focus: () => focusCount++ };
    },
  };
  tree.props.ref.current = details;
  let prevented = 0;
  let stopped = 0;
  const key = (value) =>
    tree.props.onKeyDown({
      key: value,
      preventDefault: () => prevented++,
      stopPropagation: () => stopped++,
    });
  key("Enter");
  assert.equal(details.open, true);
  assert.equal(focusCount, 0);
  key("Escape");
  assert.equal(details.open, false);
  assert.equal(focusCount, 1);
  assert.equal(prevented, 1);
  assert.equal(stopped, 1);
  assert.equal(calls.length, 0);
  key("Escape");
  assert.equal(focusCount, 1, "closed disclosure must leave Escape available to the page");
  assert.equal(prevented, 1);
  assert.equal(stopped, 1);
});

test("Escape remains safe before a details element has been attached", () => {
  const { tree } = mount({ pathname: "/world", search: { guide: "keepers" }, hash: "" });
  tree.props.onKeyDown({
    key: "Escape",
    preventDefault: () => assert.fail("unattached disclosure must not consume Escape"),
    stopPropagation: () => assert.fail("unattached disclosure must not stop propagation"),
  });
});

const referenceSource = compile("src/components/world/episode-scene-navigation.tsx");
const returnSource = compile("src/components/library/scene-return-navigation.tsx");
const episodePath = "/world/ep/05";
const sceneHash = "ep-scene-04";

function loadSceneComponent(source, imports) {
  const exports = {};
  const jsx = (type, props) => ({ type, props });
  runInNewContext(source, {
    URL, exports,
    require(name) {
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "fragment" };
      if (name === "@/lib/episode-scene-paths") return scenePaths;
      if (name === "@/lib/record-arrival") return { watchRecordArrival() {} };
      if (name === "@/lib/inquiry-guides") return guides;
      if (name.endsWith("?url")) return { default: "/scene-return.css" };
      if (Object.hasOwn(imports, name)) return imports[name];
      throw new Error(`Unexpected dependency: ${name}`);
    },
  });
  return exports;
}

function sceneDeparture(search, { path = episodePath, entry = path, hash = "", doubleTap = false } = {}) {
  const source = { pathname: entry, search: "", hash, state: { __TSR_index: 4 } };
  let navigation;
  const { EpisodeSceneReferences } = loadSceneComponent(referenceSource, {
    "@tanstack/react-router": {
      defaultParseSearch,
      useRouter: () => ({
        history: { location: source },
        navigate: (options) => { navigation = options; },
      }),
    },
    "@/lib/guarded-href": { guardedHref },
    "./episode-scenes": {},
  });
  const scene = { id: sceneHash, number: 4, dossiers: [], mapNode: `event:${path.slice(-2)}:3` };
  const tree = EpisodeSceneReferences({ scene, path, initiallyOpen: true });
  const [anchor] = nodes(tree, (node) => node.type === "a");
  source.search = search;
  anchor.props.onClick({ button: 0, detail: 0, preventDefault() {} });
  assert.ok(navigation, `the first activation must navigate from ${entry}`);
  if (doubleTap) {
    const first = navigation;
    source.pathname = first.to;
    source.search = "?node=event:05:3";
    source.hash = "#wm-selected-record";
    let cancelled = false;
    anchor.props.onClick({ button: 0, detail: 1, preventDefault() { cancelled = true; } });
    assert.equal(cancelled, true);
    assert.equal(navigation, first, "the stale scene link must not start a second trip");
  }
  assert.equal(navigation.search.node, scene.mapNode);
  assert.deepEqual(Object.keys(navigation.search), ["node"]);
  return {
    href: anchor.props.href,
    pathname: navigation.to,
    hash: navigation.hash,
    search: { ...navigation.search, guide: "forms", unrelated: "same-page-only" },
    state: { __TSR_key: "entry", __TSR_index: 5, ...navigation.state },
  };
}

function mountSceneReturn(location, visit) {
  const root = createRootRoute();
  const routeTree = root.addChildren([
    createRoute({ getParentRoute: () => root, path: "/world-map" }),
    createRoute({ getParentRoute: () => root, path: "/world/ep/$no" }),
  ]);
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [location.href] }),
  });
  let back = 0;
  let effect;
  let native;
  let hook = 0;
  const { SceneReturnNavigation } = loadSceneComponent(returnSource, {
    react: {
      useState: () => (++hook === 1 ? [undefined, () => {}] : [native, (value) => { native = value; }]),
      useEffect: (callback) => { effect = callback; },
    },
    "@tanstack/react-router": {
      Link,
      useRouter: () => ({ history: { back: () => back++ } }),
      useRouterState: ({ select }) => select({ location }),
    },
    "@/lib/episode-scene-early-return": { claimEpisodeSceneDocumentVisit: () => visit },
  });
  SceneReturnNavigation();
  effect();
  hook = 0;
  const [link] = nodes(SceneReturnNavigation(), (node) => node.type === Link);
  const href = link && router.buildLocation(link.props).href;
  return { link, href, back: () => back };
}

test("two presses while the map loads retain the original scene, entry and guide", () => {
  const location = sceneDeparture("?guide=chronology", { hash: `#${sceneHash}`, doubleTap: true });
  const journey = scenePaths.readEpisodeSceneJourney(location);
  assert.equal(journey.sourceIndex, 4);
  assert.equal(journey.sourceHasSceneHash, true);
  assert.equal(journey.origin.guide, "chronology");
});

test("a case-insensitive episode URL can open its map once and link back to the canonical scene", () => {
  for (const entry of ["/World/EP/05", "/world/ep/05/"]) {
    const location = sceneDeparture("?guide=chronology", { entry, hash: `#${sceneHash}`, doubleTap: true });
    const journey = scenePaths.readEpisodeSceneJourney(location);
    assert.equal(journey.sourceHasSceneHash, true);
    assert.equal(journey.origin.pathname, episodePath);
    assert.equal(mountSceneReturn(location).href, `${episodePath}?guide=chronology#${sceneHash}`);
    // Native Back restores the exact URL originally supplied by the reader.
    const back = mount({ pathname: entry, search: { guide: "chronology" }, hash: sceneHash });
    assert.equal(back.tree?.type, "details", "the original spelling must retain its guide");
    assert.equal(mount({ pathname: entry, search: { guide: "forms" }, hash: sceneHash }).tree, null);
  }
});

test("an episode scene returns to its explicit inquiry guide and only that query", () => {
  for (const [path, search, expected] of [
    [episodePath, "?guide=chronology&other=omit", "?guide=chronology"],
    [episodePath, "?guide=%22chronology%22", "?guide=chronology"],
    [episodePath, "?guide=chronology&guide=chronology", ""],
    [episodePath, "?guide=%5B%22chronology%22%5D", ""],
    [episodePath, "?guide=keepers", ""],
    [episodePath, "?guide=unlisted", ""],
    [episodePath, "?other=omit", ""],
    ["/world/ep/06", "?guide=chronology", ""],
  ]) {
    const state = mountSceneReturn(sceneDeparture(search, { path }));
    assert.equal(state.href, `${path}${expected}#${sceneHash}`, search);
    state.link.props.onClick({ button: 0, detail: 0, preventDefault: assert.fail });
    assert.equal(state.back(), 0);
  }

  const anchored = mountSceneReturn(sceneDeparture("?guide=chronology", { hash: `#${sceneHash}` }));
  assert.equal(anchored.href, `${episodePath}?guide=chronology#${sceneHash}`);
  anchored.link.props.onClick({ button: 0, metaKey: true, preventDefault: assert.fail });
  assert.equal(anchored.back(), 0);
  let cancelled = false;
  anchored.link.props.onClick({ button: 0, preventDefault: () => { cancelled = true; } });
  assert.equal(cancelled, true);
  assert.equal(anchored.back(), 1);
});

test("a native scene visit offers the same guide link only on its own document entry", () => {
  const host = "https://deception.invalid";
  const source = `${host}${episodePath}?guide=chronology&extra=omit`;
  const pathname = "/world-map";
  const hash = "wm-selected-record";
  const search = "?node=event%3A05%3A3";
  const href = `${pathname}${search}#${hash}`;
  const destination = host + href;
  const visit = readEpisodeSceneDocumentVisit(
    JSON.stringify({ source, destination, hash: sceneHash, created: 100 }),
    destination, source, "entry", 101,
  );
  const location = {
    href, pathname, hash, search: defaultParseSearch(search), state: { __TSR_key: "entry" },
  };
  assert.equal(mountSceneReturn(location, visit).href, `${episodePath}?guide=chronology#${sceneHash}`);
  assert.equal(mountSceneReturn({ ...location, state: { __TSR_key: "elsewhere" } }, visit).href, undefined);
  assert.equal(mountSceneReturn({ ...location, href: href.replace("05", "06") }, visit).href, undefined);
});
