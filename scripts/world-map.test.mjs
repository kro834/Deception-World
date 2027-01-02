import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { defaultParseSearch, defaultStringifySearch } from "@tanstack/router-core";
import ts from "../node_modules/typescript/lib/typescript.js";
const cache = new Map();
function load(path, imports = {}) {
  path = resolve(path);
  if (cache.has(path)) return cache.get(path);
  const js = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  const module = { exports: {} };
  new Function("require", "module", "exports", js)(
    (name) =>
      Object.hasOwn(imports, name)
        ? imports[name]
        : load(resolve(dirname(path), name.endsWith(".ts") ? name : `${name}.ts`)),
    module,
    module.exports,
  );
  cache.set(path, module.exports);
  return module.exports;
}
const graph = load("src/lib/world-map-data.ts");
const mapHistoryModule = ts.transpileModule(
  readFileSync("src/components/world-map/world-map-history.ts", "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;

test("Forward restores the map camera when Back beats the last search render", () => {
  // A confirmed query replaces the entry synchronously but React has not yet
  // changed the graph. Use the router's real event order without a timer race.
  function roundTrip(queries) {
    const api = {};
    const window = { history: {}, addEventListener() {}, removeEventListener() {} };
    new Function("window", "document", "require", "exports", mapHistoryModule)(
      window, { activeElement: null }, () => graph, api,
    );
    const entry = (key, q) => ({
      pathname: "/world-map", href: "/world-map?q=" + q, hash: "", state: { __TSR_key: key },
    });
    const events = {};
    const listen = (event, callback) => {
      events[event] = callback;
      return () => delete events[event];
    };
    const start = entry("start", "");
    const previous = entry("previous", "");
    const router = {
      history: { location: start, subscribe: (cb) => listen("history", cb) },
      state: { resolvedLocation: start },
      subscribe: listen,
    };
    const initial = {
      q: "", page: 2, kind: "all", node: "a", view: { x: 28, y: -7, zoom: 1.3 },
      size: { width: 350, height: 420 }, recordOrigin: { node: "a", occurrence: 0 },
    };
    let pending;
    const applied = [];
    const snapshot = { current: initial };
    const stop = api.watchMapHistory(router, {
      graph: snapshot, pendingQuery: () => pending,
      cancelRequests() { pending = undefined; },
      apply(visit) { applied.push(visit); },
    });
    let last;
    for (const [i, q] of queries.entries()) {
      pending = q;
      last = entry("search-" + i, q ?? "other");
      events.history({ action: { type: "REPLACE" }, location: last });
    }
    events.history({ action: { type: "BACK" }, location: previous });
    events.onBeforeRouteMount({ toLocation: previous });
    router.state.resolvedLocation = previous;
    snapshot.current = { ...initial, view: { x: 0, y: 0, zoom: 1 }, page: 0 };
    events.history({ action: { type: "FORWARD" }, location: last });
    events.onBeforeRouteMount({ toLocation: last });
    stop();
    assert.deepEqual(events, {});
    return { applied, initial };
  }
  for (const queries of [["レ"], ["レ", "レディック"], ["レ", ""]]) {
    const { applied, initial } = roundTrip(queries);
    const q = queries.at(-1);
    assert.deepEqual(applied, [{ ...initial, q, page: q ? 0 : initial.page }]);
  }
  // An unrelated redirect must never borrow the departing map's camera.
  assert.deepEqual(roundTrip([undefined]).applied, []);
  assert.deepEqual(roundTrip(["レ", undefined]).applied, []);
});

const sources = load("src/components/world/world-annex-data.ts");
const forms = load("src/components/search/form-archive-index.ts");
// Capture navigation requests from the actual route; the logical history
// URL can move before React has rendered the next set of selected controls.
const mapRouter = { options: { parseSearch: defaultParseSearch }, history: { location: { search: "" } } };
const { Route: mapRoute } = load("src/routes/world-map.tsx", {
  "@tanstack/react-router": { createFileRoute: () => (options) => options, useRouter: () => mapRouter },
  "react/jsx-runtime": { jsx: (_type, props) => ({ props }) },
  "@/components/world-map/world-map": {},
  "@/lib/world-map-data": graph,
  "@/lib/world-head": {},
  "@/styles-world-map.css?url": "",
  "@/styles-ring-archive.css?url": "",
});
test("world map identities are unique, public and edges resolve to distinct nodes", () => {
  const ids = graph.WORLD_MAP_NODES.map((n) => n.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(
    new Set(graph.WORLD_MAP_NODES.map((n) => n.kind)),
    new Set(Object.keys(graph.MAP_KINDS)),
  );
  for (const n of graph.WORLD_MAP_NODES) {
    assert.doesNotMatch(n.title, /[?？]{2}|未公開|非公開/);
    assert.ok(n.href.startsWith("/"));
  }
  for (const e of graph.WORLD_MAP_EDGES) {
    assert.ok(ids.includes(e.from));
    assert.ok(ids.includes(e.to));
    assert.notEqual(e.from, e.to);
    assert.ok(e.evidence.startsWith("/"));
  }
});
test("every appearance relationship is backed by an exact mention in its cited episode paragraph", () => {
  for (const e of graph.WORLD_MAP_EDGES.filter((e) => e.label === "記録に登場")) {
    const [, no, index] = e.to.split(":");
    const episode = sources.WORLD_EPISODE_NOTES.find((c) => c.no === no);
    const subject = graph.WORLD_MAP_NODES.find((n) => n.id === e.from);
    assert.ok(episode.synopsis[Number(index)].includes(subject.title));
    assert.equal(e.evidence, `/world#${sources.worldEpisodeEventId(no, Number(index))}`);
  }
});
test("archive form ownership is retained without equating forms with people", () => {
  for (const f of forms.FORM_ARCHIVE_FORMS) {
    const node = graph.WORLD_MAP_NODES.find((n) => n.id === `form:${f.archive}:${f.id}`);
    assert.equal(node.title, f.name);
    const owner = `person:${f.archive === "saga" ? "yuma" : "bell"}`;
    assert.ok(graph.mapNeighbors(node.id).has(owner));
  }
});
test("search, kind filters and invalid shared URLs are deterministic", () => {
  assert.ok(graph.filterMapNodes("サーガ", "form").length);
  assert.ok(graph.filterMapNodes("", "chapter").every((n) => n.kind === "chapter"));
  assert.deepEqual(graph.filterMapNodes("存在しない記録99999", "all"), []);
  assert.deepEqual(graph.validateMapSearch({ q: 12, kind: "toString", node: "secret" }), {
    q: "",
    kind: "all",
    node: "person:yuma",
  });
  assert.equal(
    graph.validateMapSearch({ node: "person:bell", kind: "person" }).node,
    "person:bell",
  );
});
test("Cipher's published civilian names find its existing dossier, not a second person", () => {
  const library = load("src/lib/library-data.ts");
  const cipher = graph.WORLD_MAP_NODES.find((node) => node.id === "dossier:cipher");
  for (const query of [
    "リュシアン",
    ...library.CIPHER_CIVILIAN_ALIASES,
    "LUCIEN VALE\u0300RE",
    "サイファー",
    "ｻｲﾌｧｰ",
  ]) {
    assert.deepEqual(graph.filterMapNodes(query, "person"), [cipher], query);
  }
  assert.ok(graph.filterMapNodes("リュシアン", "all").includes(cipher));
  assert.equal(graph.worldMapHrefForDossier("/riders/cipher"), "/world-map?node=dossier%3Acipher");
  assert.equal(cipher.title, "仮面ライダーサイファー");
  assert.equal(cipher.href, "/riders/cipher");
});
test("EP06 scene 11 links its three named people in both directions without merging identities", () => {
  const event = "event:06:10";
  const scene = graph.WORLD_MAP_NODES.find((node) => node.id === event);
  assert.equal(scene.href, "/world#wa-event-06-11");
  const mentions = [
    ["dream-person:ciel", "シエル", "シエルの緑の炎"],
    ["dream-person:keiya", "東風谷 慶弥", "慶弥はもう、両足で大地を踏みしめていた"],
    ["dossier:cipher", "仮面ライダーサイファー", "リュシアンが戦いの行方を見届けていた"],
  ];
  const neighbors = graph.mapNeighbors(event);
  for (const [id, title, quote] of mentions) {
    assert.equal(graph.WORLD_MAP_NODES.find((node) => node.id === id).title, title);
    assert.ok(scene.excerpt.includes(quote));
    assert.ok(neighbors.has(id), id);
    assert.ok(graph.mapNeighbors(id).has(event), id);
    assert.deepEqual(
      graph.WORLD_MAP_EDGES.filter((e) => e.from === id && e.to === event),
      [{ from: id, to: event, label: "本文で言及", evidence: scene.href }],
    );
  }
  assert.ok(!neighbors.has("person:yuma"));
  assert.ok(!neighbors.has("person:yoake"));
  const absent = graph.WORLD_MAP_NODES.find(
    (n) => n.id.startsWith("event:05:") && n.excerpt.includes("リュシアン不在"),
  );
  assert.ok(absent);
  assert.ok(!graph.mapNeighbors(absent.id).has("dossier:cipher"));
});

test("world map keeps title and subtitle constraints in copied navigation labels", () => {
  const ids = (q) => Array.from(graph.filterMapNodes(q, "chapter"), (node) => node.id);
  assert.deepEqual(ids("CASE 6「零れる」— Resist Despair."), ["dream-chapter:6"]);
  assert.deepEqual(ids("CASE 2「開ける」本編を開く"), ["dream-chapter:2"]);
  assert.deepEqual(ids("EP.07「RAGNAROK」を開く"), ["chapter:07"]);
  assert.deepEqual(ids("CASE 6「零れる」— A Mismatched Subtitle."), []);
  assert.deepEqual(ids("CASE 5「零れる」— Resist Despair."), []);
  assert.deepEqual(ids("EP.99「RAGNAROK」を開く"), []);
});

test("map chapter and event searches accept the same numbers as the episode covers", () => {
  const ids = (q, kind) => Array.from(graph.filterMapNodes(q, kind), (n) => n.id);
  for (const q of ["EP.06", "EP 6", "第６話", "第六話", "エピソード６"])
    assert.deepEqual(ids(q, "chapter"), ["chapter:06"], q);
  assert.deepEqual(ids("CASE 05", "chapter"), ["dream-chapter:5"]);
  assert.deepEqual(ids("ケース０", "all"), ["dream-chapter:0"]);
  assert.deepEqual(ids("EP.06 供給大動脈", "event"), ["event:06:6", "event:06:7"]);
  assert.deepEqual(ids("EP 6", "person"), []);
  assert.deepEqual(ids("EP.99", "all"), []);
  assert.deepEqual(ids("最新話", "chapter"), [`chapter:${load("src/lib/episode-route-meta.ts").LATEST_PUBLISHED_EPISODE.no}`]);
});

test("a long shared query is cut without splitting a surrogate pair", () => {
  const cut = graph.validateMapSearch({ q: `${"a".repeat(119)}\u{1F600}b` }).q;
  assert.equal(cut, "a".repeat(119));
  assert.equal(graph.validateMapSearch({ q: `${"a".repeat(118)}\u{1F600}b` }).q.length, 120);
});

test("timeline uses each search word, including the secondary line printed in the heading", () => {
  const eras = (query, kind = "all") =>
    graph.filterMapTimelineEras(query, kind, graph.filterMapNodes(query, kind));
  const ids = (query, kind) => eras(query, kind).map(({ id }) => id);
  assert.deepEqual(ids("続章 ストーンヘンジ"), ["era-main-ep-06"]);
  assert.deepEqual(ids("ストーンヘンジ　続章"), ["era-main-ep-06"]);
  assert.deepEqual(ids("ｍｙｔｈｏｓ"), ["era-myth-isaku"]);
  assert.deepEqual(ids("MYTHOS", "person"), []);
  assert.deepEqual(ids("EP.06", "chapter"), ["era-main-ep-06"]);
  assert.deepEqual(ids("EP.07 ストーンヘンジ", "chapter"), []);
  assert.deepEqual(ids("EP.99"), []);
  assert.deepEqual(ids(""), graph.WORLD_MAP_TIMELINE_ERAS.map(({ id }) => id));
  const battle = eras("").find(({ id }) => id === "era-main-ep5-arrival");
  assert.equal(battle.fronts.length, 4);
  assert.ok(battle.fronts.every(({ nodes }) => nodes.length > 0));
});

test("plain numeric World Map URLs and ?view=timeline round-trip without accepting duplicate values", () => {
  const lookup = (url) => mapRoute.validateSearch(defaultParseSearch(url));
  const selection = { q: "6", kind: "event", node: "chapter:06", view: "list" };
  const raw = lookup("?q=6&kind=event&node=chapter%3A06&view=list");
  assert.deepEqual(raw, lookup(defaultStringifySearch(selection)));
  const { q, kind, node } = graph.validateMapSearch(raw);
  assert.deepEqual({ q, kind, node, view: raw.view }, selection);

  const timelineSelection = { q: "来訪", kind: "chapter", node: "chapter:05", view: "timeline" };
  const timelineRaw = lookup("?q=%E6%9D%A5%E8%A8%AA&kind=chapter&node=chapter%3A05&view=timeline");
  assert.deepEqual(timelineRaw, lookup(defaultStringifySearch(timelineSelection)));
  assert.deepEqual(
    { ...graph.validateMapSearch(timelineRaw), view: timelineRaw.view },
    timelineSelection,
  );
  assert.equal(lookup("?view=unknown").view, undefined);

  const matches = graph.filterMapNodes(q, kind);
  assert.ok(matches.length > 0 && matches.length < graph.filterMapNodes("", kind).length);
  assert.equal(lookup("?q=0").q, "0");
  assert.equal(graph.readMapQuery(defaultParseSearch("?q=0").q), "0");
  for (const url of ["?q=6&q=7", "?q=%5B6%5D", "?q=%7B%22k%22%3A6%7D", "?q=true", "?q=1e999"]) {
    assert.equal(lookup(url).q, undefined, url);
    assert.equal(graph.validateMapSearch(defaultParseSearch(url)).q, "", url);
  }
});

test("a numeric search restores its saved graph page after rebuilding the document", () => {
  const api = {};
  const window = { history: {}, addEventListener() {}, removeEventListener() {} };
  new Function("window", "document", "require", "exports", mapHistoryModule)(
    window, { activeElement: null }, () => graph, api,
  );
  const entry = (key, query) => ({
    pathname: "/world-map",
    href: "/world-map" + query,
    search: defaultParseSearch(query),
    searchStr: query,
    hash: "",
    state: { __TSR_key: key },
  });
  const from = entry("reloaded", "?q=0&view=list");
  const to = entry("saved", "?q=0");
  const callbacks = {};
  const listen = (name, callback) => {
    callbacks[name] = callback;
    return () => delete callbacks[name];
  };
  const router = {
    history: { location: from, subscribe: (callback) => listen("history", callback) },
    state: { resolvedLocation: from },
    subscribe: listen,
  };
  const saved = {
    key: "saved", page: 1, size: { width: 350, height: 420 },
    view: { x: 28, y: -7, zoom: 1.3 }, occurrence: 0,
  };
  const applied = [];
  const stop = api.watchMapHistory(router, {
    graph: { current: { ...saved, q: "0", kind: "all", node: "person:yuma", page: 0 } },
    pendingQuery() {},
    cancelRequests() {},
    apply(snapshot) { applied.push(snapshot); },
  });
  window.history.state = { ...to.state, worldMapPosition: saved };
  callbacks.history({ action: { type: "BACK" }, location: to });
  callbacks.onBeforeRouteMount({ fromLocation: from, toLocation: to });
  stop();
  const { page, view, size } = saved;
  assert.deepEqual(applied, [{
    q: "0", kind: "all", node: "person:yuma", page, view, size,
    recordOrigin: { node: "person:yuma", occurrence: 0 },
  }]);
});

test("reselecting a World Map control never adds a phantom Back entry at a short or shared URL", () => {
  const requests = [];
  mapRoute.useNavigate = () => (options) => requests.push(options);
  const visit = (raw) => {
    mapRouter.history.location.search = raw;
    const rendered = mapRoute.validateSearch(defaultParseSearch(raw));
    mapRoute.useSearch = () => rendered;
    return mapRoute.component().props.onChange;
  };
  let change = visit("");
  change({ node: "person:yuma" });
  change({ kind: "all" });
  change({ view: undefined });
  change = visit("?view=list&node=person%3Abell");
  change({ view: "list" });
  change({ node: "person:bell" });
  change = visit("?view=timeline&node=chapter%3A05");
  change({ view: "timeline" });
  change({ node: "chapter:05" });
  change = visit("?source=%2Fmanagers%2Fzeus");
  change({ node: "dossier:zeus" });
  assert.equal(requests.length, 0, "do not rewrite defaults, query ordering, aliases or history");

  change({ view: "list" });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].replace, false);
  const next = requests[0].search({ source: "/managers/zeus" });
  assert.deepEqual(next, { q: "", kind: "all", node: "dossier:zeus", view: "list" });
  mapRouter.history.location.search = defaultStringifySearch(next);
  change({ view: "timeline" });
  assert.equal(requests.length, 2, "switching from list to timeline is a real visit");
  const nextTimeline = requests[1].search(next);
  assert.deepEqual(nextTimeline, { q: "", kind: "all", node: "dossier:zeus", view: "timeline" });
  mapRouter.history.location.search = defaultStringifySearch(nextTimeline);
  change({ view: undefined }); // still running the earlier rendered callback
  assert.equal(requests.length, 3, "rapidly returning to the graph is a real change");
  change({ q: "6" });
  assert.equal(requests.length, 4);
  assert.equal(requests[3].replace, true, "typing keeps its replace-only editing history");

  change = visit("?q=6&kind=event&view=list");
  change({ q: "", kind: "all", node: "chapter:05", view: "timeline" });
  assert.equal(requests.length, 5);
  assert.equal(requests[4].replace, false, "Back must return to the filtered workspace");
  assert.deepEqual(requests[4].search({ q: "6", kind: "event", view: "list" }), {
    q: "",
    kind: "all",
    node: "chapter:05",
    view: "timeline",
  });
});

test("canonical dossier paths, lab links and episode direct links preserve identities", () => {
  assert.equal(graph.worldMapHrefForDossier("/managers/rex-loi"), "/world-map?node=person%3Arex");
  assert.equal(graph.worldMapHrefForDossier("/managers/zeus"), "/world-map?node=dossier%3Azeus");
  // The former シエル page (/characters/ciel) was removed on 2026-11-30: no dossier path maps
  // to the Dream chapter's シエル node any more (it stays, reached from the chapter itself).
  assert.equal(graph.worldMapHrefForDossier("/characters/ciel"), undefined);
  assert.match(graph.worldMapHrefForDossier("/riders/leddic"), /kind=person&q=/);
  assert.equal(graph.worldMapHrefForDossier("/managers/unknown"), undefined);
  for (const id of ["rexonance", "far-from", "illusionculum", "meta-unitas"])
    assert.equal(graph.worldMapLabHref(`form:saga:${id}`), `/transformation-lab?rider=${id}`);
  assert.equal(graph.worldMapLabHref("form:saga:rexonance-ultra"), undefined);
  for (const no of ["01", "02", "03", "04", "05", "06"]) {
    assert.equal(graph.worldMapEpisodeHref(`chapter:${no}`), `/world/ep/${no}`);
    assert.equal(graph.worldMapEpisodeHref(`event:${no}:0`), `/world/ep/${no}`);
    assert.equal(graph.worldMapEpisodeHref(no), `/world/ep/${no}`);
  }
  assert.equal(graph.worldMapEpisodeHref("dream-chapter:5"), undefined);
  assert.equal(graph.worldMapEpisodeHref("chapter:99"), undefined);
});
test("Dream chapter appearances and affiliations remain tied to reviewed public evidence", () => {
  const dream = load("src/components/dream-chapter/dream-chapter-data.ts");
  const names = {
    ciel: "シエル",
    keiya: "慶弥",
    kaisaku: "怪作",
    waldmann: "ヴァルトマン",
    dynamite: "Dyna・Mite",
    reimu: "霊夢",
    nagamori: "永守",
    machiavel: "マキャベル",
    aya: "文",
    sanae: "早苗",
    yukari: "紫",
    marisa: "魔理沙",
    youmu: "妖夢",
    yuka: "夕夏",
    kugawara: "狗瓦",
    banzo: "伴蔵",
    remilia: "レミリア",
    mei: "博麗芽依",
    baku: "万津莫",
    sora: "音澄宙",
  };
  const orgNames = {
    dolminence: "ドルミネンス",
    hoyoshi: "縫妖師",
    "nagamori-gumi": "永守組",
  };
  const dolminenceNames = {
    nihil: "ニヒル",
    "lord-knight": "ロードナイト",
    "lord-chaos": "ロードケイオス",
    dread: "ドレッド",
    lupin: "ルパン",
  };
  const sanitize = (p) =>
    p.replace(/紫の(?:蝶|粒子|波動)|永守(?:邸|亭)|注文|文字/g, "");
  for (const c of graph.DREAM_MAP_APPEARANCES) {
    const chapter = dream.DREAM_CASES.find((d) => d.no === c.no);
    assert.ok(chapter);
    for (const id of c.people)
      assert.ok(
        chapter.paragraphs.some((p) => sanitize(p).includes(names[id])),
        `${id} is witnessed in CASE ${c.no}`,
      );
    for (const id of c.organizations)
      assert.ok(
        chapter.paragraphs.some((p) => p.includes(orgNames[id])),
        `organization ${id} is witnessed in CASE ${c.no}`,
      );
    for (const id of c.dolminence)
      assert.ok(
        chapter.paragraphs.some((p) => p.includes(dolminenceNames[id])),
        `dolminence ${id} is witnessed in CASE ${c.no}`,
      );
  }
  const case5 = graph.DREAM_MAP_APPEARANCES.find((c) => c.no === "5");
  if (dream.DREAM_CAST_ROSTER.some((p) => p.id === "baku")) {
    for (const id of ["mei", "baku", "sora"])
      assert.ok(case5.people.includes(id), `${id} is connected to CASE 5`);
    assert.ok(!case5.people.includes("myodo"), "myodo is not named in CASE 5 synopsis paragraphs");
  }
  for (const e of graph.WORLD_MAP_EDGES.filter((e) => e.label === "所属")) {
    const person = dream.DREAM_CAST_ROSTER.find((p) => `dream-person:${p.id}` === e.from);
    const faction = dream.DREAM_FACTIONS.find((f) => `dream-organization:${f.id}` === e.to);
    assert.equal(person.affiliation, faction.name);
  }
});
test("dossier aliases have one canonical person, and incoming source links resolve without leaking source state", () => {
  assert.equal(
    graph.worldMapHrefForDossier("/riders/vandal"),
    graph.worldMapHrefForDossier("/managers/rex-loi"),
  );
  assert.ok(!graph.WORLD_MAP_NODES.some((n) => n.id === "dossier:vandal"));
  assert.equal(graph.WORLD_MAP_NODES.filter((n) => n.title === "シエル").length, 1);
  assert.equal(graph.validateMapSearch({ source: "/managers/zeus" }).node, "dossier:zeus");
  assert.equal(graph.validateMapSearch({ source: "/characters/ciel" }).node, "person:yuma");
  assert.equal(graph.validateMapSearch({ source: "/riders/vandal" }).node, "person:rex");
  assert.equal(graph.validateMapSearch({ source: "/riders/leddic" }).kind, "person");
  assert.ok(!Object.hasOwn(graph.validateMapSearch({ source: "/managers/zeus" }), "source"));
  const rider = readFileSync("src/components/world/rider-page.tsx", "utf8");
  assert.match(rider, /id: "vandal"[\s\S]{0,200}person: "レックス・ロワ"/);
});
test("Dream map records have the exact title, subtitle and link from the published data", () => {
  const dream = load("src/components/dream-chapter/dream-chapter-data.ts");
  const publicName = ({ name }) => !/[?？]{2}|未公開|非公開/.test(name);
  const records = [
    ...dream.DREAM_CHARACTERS.filter(publicName).map(({ id, name, role }) => ({
      id: `dream-person:${id}`,
      title: name,
      kind: "person",
      subtitle: role,
      href: `/dream-chapter#dream-character-${id}`,
    })),
    ...dream.DREAM_CAST_ROSTER.filter(publicName).map(({ id, name, affiliation }) => ({
      id: `dream-person:${id}`,
      title: name,
      kind: "person",
      subtitle: affiliation,
      href: `/dream-chapter#dream-roster-${id}`,
    })),
    ...dream.DREAM_FACTIONS.map(({ id, name }) => ({
      id: `dream-organization:${id}`,
      title: name,
      kind: "organization",
      subtitle: "ドリームチャプター / 組織",
      href: `/dream-chapter#dream-faction-${id}`,
    })),
    ...dream.DREAM_DOLMINENCE.map(({ id, name, agent }) => ({
      id: `dream-dolminence:${id}`,
      title: name,
      kind: "form",
      subtitle: `ドリームチャプター / ${agent}`,
      href: `/dream-chapter#dream-dolminence-${id}`,
    })),
  ];
  assert.deepEqual(
    graph.WORLD_MAP_NODES.filter((node) =>
      /^dream-(person|dolminence|organization):/.test(node.id) &&
      node.id !== "dream-organization:dolminence"
    ),
    records,
    "Regenerate the records with node scripts/build-route-records.mjs",
  );
});

test("every graph, timeline and evidence link targets a public canonical route and an actual source anchor", () => {
  const dream = load("src/components/dream-chapter/dream-chapter-data.ts");
  const library = load("src/lib/library-data.ts");
  const episodes = load("src/lib/episode-route-meta.ts");
  const mystery = load("src/components/world/world-mystery-data.ts");
  const publicPaths = new Set([
    ...library.LIBRARY_ENTRIES.map((e) => e.path),
    ...episodes.EPISODE_ROUTE_META.map((e) => `/world/ep/${e.no}`),
  ]);
  const worldSource = readFileSync("src/components/world/world-annex.tsx", "utf8");
  const worldHomeSource = readFileSync("src/components/world/world-home.tsx", "utf8");
  const dreamSource = readFileSync("src/components/dream-chapter/dream-chapter.tsx", "utf8");
  // Match the actual rendering templates as well as the corresponding public IDs.
  for (const template of [
    "wa-person-${entry.id}",
    "wa-brief-${entry.id}",
    "wa-episode-${episode.no}",
    "worldEpisodeEventId(episode.no, index)",
  ])
    assert.ok(worldSource.includes(template));
  assert.ok(worldHomeSource.includes("world-column-${item.no}"));
  for (const template of [
    "dream-character-${item.id}",
    "dream-roster-${entry.id}",
    "dream-dolminence-${record.id}",
    'id="dream-faction-dolminence"',
    "dream-faction-${faction.id}",
    "dream-case-${episode.no}",
  ])
    assert.ok(dreamSource.includes(template));
  const worldAnchors = new Set([
    ...sources.WORLD_CAST_ROSTER.map((p) => `wa-person-${p.id}`),
    ...sources.WORLD_BRIEF.map((p) => `wa-brief-${p.id}`),
    ...sources.WORLD_EPISODE_NOTES.map((c) => `wa-episode-${c.no}`),
    ...sources.WORLD_EPISODE_NOTES.flatMap((c) =>
      c.synopsis.map((_, i) => sources.worldEpisodeEventId(c.no, i)),
    ),
  ]);
  const timelineWorldAnchors = new Set([
    ...worldAnchors,
    `world-column-${mystery.DOG_ISAKU_COLUMN.no}`,
  ]);
  const dreamAnchors = new Set([
    ...dream.DREAM_CHARACTERS.map((p) => `dream-character-${p.id}`),
    ...dream.DREAM_CAST_ROSTER.map((p) => `dream-roster-${p.id}`),
    ...dream.DREAM_DOLMINENCE.map((d) => `dream-dolminence-${d.id}`),
    "dream-faction-dolminence",
    ...dream.DREAM_FACTIONS.map((f) => `dream-faction-${f.id}`),
    ...dream.DREAM_CASES.map((c) => `dream-case-${c.no}`),
  ]);
  for (const href of [
    ...graph.WORLD_MAP_NODES.map((n) => n.href),
    ...graph.WORLD_MAP_EDGES.map((e) => e.evidence),
  ]) {
    const url = new URL(href, "https://deception.invalid");
    assert.ok(publicPaths.has(url.pathname), href);
    if (url.pathname === "/world") assert.ok(worldAnchors.has(url.hash.slice(1)), href);
    if (url.pathname === "/dream-chapter") assert.ok(dreamAnchors.has(url.hash.slice(1)), href);
    if (url.pathname === "/form-archive")
      assert.ok(
        forms.FORM_ARCHIVE_FORMS.some(
          (f) =>
            f.archive === url.searchParams.get("archive") && f.id === url.searchParams.get("form"),
        ),
        href,
      );
  }
  const timelineHrefs = graph.WORLD_MAP_TIMELINE_ERAS.flatMap((era) => [
    era.sourceHref,
    ...(era.episodeHref ? [era.episodeHref] : []),
    ...(era.fronts ?? []).flatMap((f) => [
      f.sourceHref,
      ...(f.episodeHref ? [f.episodeHref] : []),
    ]),
  ]);
  for (const href of timelineHrefs) {
    const url = new URL(href, "https://deception.invalid");
    assert.ok(publicPaths.has(url.pathname), href);
    if (url.pathname === "/world") assert.ok(timelineWorldAnchors.has(url.hash.slice(1)), href);
    if (url.pathname === "/dream-chapter") assert.ok(dreamAnchors.has(url.hash.slice(1)), href);
  }
});

test("World's latest event opens its own paragraph and uses that paragraph as evidence", () => {
  const event = graph.WORLD_MAP_NODES.find((node) => node.id === "event:05:11");
  assert.equal(event.href, "/world#wa-event-05-12");
  assert.equal(graph.WORLD_MAP_EDGES.find((edge) => edge.to === event.id).evidence, event.href);
  const ep5 = sources.WORLD_EPISODE_NOTES.find(({ no }) => no === "05");
  assert.equal(event.excerpt, ep5.synopsis[11]);
  assert.ok(graph.filterMapNodes("カスタメアカプセム 英国支部", "event").includes(event));
  assert.equal(graph.filterMapNodes("カスタメアカプセム 英国支部", "person").length, 0);
  // December 1 adds six later records; the last from the log is the call to the UK branch.
  const alarm = graph.WORLD_MAP_NODES.find((node) => node.id === "event:05:17");
  assert.equal(alarm.href, "/world#wa-event-05-18");
  assert.equal(alarm.excerpt, ep5.synopsis[17]);
  assert.equal(graph.WORLD_MAP_EDGES.find((edge) => edge.to === alarm.id).evidence, alarm.href);
  const sixth = graph.WORLD_MAP_NODES.find((node) => node.id === "event:06:13");
  assert.equal(sixth.href, "/world#wa-event-06-14");
  assert.equal(sixth.excerpt, sources.WORLD_EPISODE_NOTES.find(c => c.no === "06").synopsis.at(-1));
  assert.equal(graph.WORLD_MAP_EDGES.find(e => e.to === sixth.id).evidence, sixth.href);
  const seventh = sources.WORLD_EPISODE_NOTES.find(({ no }) => no === "07");
  const decision = graph.WORLD_MAP_NODES.find((node) => node.id === "event:07:7");
  assert.equal(decision.href, "/world#wa-event-07-08");
  assert.equal(decision.excerpt, seventh.synopsis[7]);
  const hand = graph.WORLD_MAP_NODES.find((node) => node.id === "event:07:21");
  assert.equal(hand.href, "/world#wa-event-07-22");
  assert.equal(hand.excerpt, seventh.synopsis[21]);
  assert.equal(graph.WORLD_MAP_EDGES.find((edge) => edge.to === hand.id).evidence, hand.href);
  const latest = graph.WORLD_MAP_NODES.find((node) => node.id === "event:08-1:10");
  assert.equal(latest.href, "/world#wa-event-08-1-11");
  assert.equal(latest.excerpt, sources.WORLD_EPISODE_NOTES.at(-1).synopsis.at(-1));
  assert.equal(graph.WORLD_MAP_EDGES.find((edge) => edge.to === latest.id).evidence, latest.href);
});

test("December 15 links the new fronts to their own chapters and witnesses", () => {
  const dream = graph.WORLD_MAP_TIMELINE_ERAS.find(e => e.id === "era-dream-saku");
  assert.equal(dream.sourceHref, "/dream-chapter#dream-case-6");
  assert.equal(dream.fronts.at(-1).id, "dream-case-6");
  assert.equal(graph.WORLD_MAP_TIMELINE_ERAS.find(e => e.id === "era-main-ep-07").episodeHref, "/world/ep/07");
  assert.deepEqual(graph.filterMapNodes("CASE 06", "chapter").map(n => n.id), ["dream-chapter:6"]);
  assert.deepEqual(graph.filterMapNodes("EP.07", "chapter").map(n => n.id), ["chapter:07"]);
  const scenes = graph.WORLD_MAP_NODES.filter(n => n.id.startsWith("event:07:"));
  assert.equal(scenes.length, 40);
  for (const scene of scenes.slice(0, 8)) {
    const cast = graph.WORLD_MAP_EDGES.filter(e => e.to === scene.id && e.label === "場面に登場");
    assert.ok(cast.length && cast.every(e => e.evidence === scene.href));
    assert.equal(cast.some(e => e.from === "dossier:cipher"), scene.excerpt.includes("リュシアン"));
  }
});

test("the January continuation links EDEN and EP8-1 to their distinct scenes", () => {
  const nodes = (q, kind = "event") => graph.filterMapNodes(q, kind).map((n) => n.id);
  assert.deepEqual(nodes("EP7 開扉 EDEN"), ["event:07:28"]);
  assert.deepEqual(nodes("第8話", "chapter"), ["chapter:08-1"]);
  assert.deepEqual(nodes("最新 EP8-1『呪詛 Serenade』", "chapter"), ["chapter:08-1"]);
  assert.deepEqual(nodes("EP8-2", "chapter"), []);
  assert.deepEqual(nodes("EP8-1 境界・帰還監査役"), ["event:08-1:10"]);
  assert.equal(graph.worldMapEpisodeHref("event:08-1:10"), "/world/ep/08-1");
  assert.equal(graph.worldMapEpisodeHref("event:08-2:10"), undefined);
  const era = graph.WORLD_MAP_TIMELINE_ERAS.at(-1);
  assert.equal(era.sourceHref, "/world#wa-episode-08-1");
  assert.equal(era.episodeHref, "/world/ep/08-1");
  assert.deepEqual(era.nodeIds.filter((id) => id.startsWith("event:")),
    Array.from({length: 11}, (_, i) => `event:08-1:${i}`));
  const cast = (target) => graph.WORLD_MAP_EDGES
    .filter(({ to, label }) => to === target && label === "場面に登場")
    .map(({ from }) => from).sort();
  assert.deepEqual(cast("event:07:28"), ["dream-person:machiavel", "person:yuma"]);
  assert.deepEqual(cast("event:08-1:5"), ["person:reemu", "person:rex"]);
  assert.deepEqual(cast("event:08-1:10"), ["dossier:lejas", "dossier:opus", "person:rex"]);
  assert.match(era.summary, /レックス・ロワと第一の“犬”アルケオンが同じ存在.*署名のない事前承認/);
});

test("explicit graph selection wins over the original dossier source on subsequent navigation", () => {
  assert.equal(
    graph.validateMapSearch({ source: "/managers/zeus", node: "person:bell" }).node,
    "person:bell",
  );
});

test("a shared dossier lists every public person filed there without selecting one by their job", () => {
  const dossier = "/riders/leddic";
  const members = sources.WORLD_CAST_ROSTER.filter((p) => p.to === dossier);
  const { q, kind, node } = graph.validateMapSearch({ source: dossier });
  const ids = (query, category) => graph.filterMapNodes(query, category).map((n) => n.id);
  const both = members.map((p) => `person:${p.id}`);
  assert.deepEqual(both, ["person:hanabi", "person:chigiri"]);
  assert.equal(kind, "person");
  assert.deepEqual(ids(q, kind), both, "the real dossier source must find both Leddic users");
  assert.ok(!both.includes(node), "the shared source must not single out either person");
  assert.deepEqual(ids("レディック", "person"), both);
  for (const person of members) {
    const id = `person:${person.id}`;
    assert.deepEqual(ids(person.name, kind), [id]);
    assert.deepEqual(ids(person.role, kind), [id]);
    assert.deepEqual(ids(`レディック ${person.name}`, kind), [id]);
    assert.equal(graph.WORLD_MAP_NODES.find((n) => n.id === id).subtitle, person.role);
  }
  assert.deepEqual(ids(q, "organization"), []);
});

test("chronology bridge edges, presets and 2026-12-06 canonical timeline eras stay synchronized", () => {
  const nodeIds = new Set(graph.WORLD_MAP_NODES.map((n) => n.id));
  const eraIds = new Set(graph.WORLD_MAP_TIMELINE_ERAS.map((e) => e.id));
  assert.equal(graph.CHRONOLOGY_BRIDGE_EDGES.length, 4);
  for (const bridge of graph.CHRONOLOGY_BRIDGE_EDGES) {
    assert.equal(bridge.label, "時代横断");
    assert.ok(graph.mapNeighbors(bridge.from).has(bridge.to));
  }
  for (const preset of graph.WORLD_MAP_CHRONO_PRESETS) {
    assert.ok(eraIds.has(preset.eraId), preset.eraId);
    assert.ok(nodeIds.has(preset.node), preset.node);
  }
  assert.deepEqual(
    graph.WORLD_MAP_TIMELINE_ERAS.slice(0, 6).map((era) => era.id),
    [
      "era-myth-isaku",
      "era-great-war-sol",
      "era-dream-saku",
      "era-blank-azato",
      "era-main-ep1-ep4",
      "era-main-ep5-arrival",
    ],
  );
  const ep5 = graph.WORLD_MAP_TIMELINE_ERAS.find((era) => era.id === "era-main-ep5-arrival");
  assert.equal(ep5.episodeHref, "/world/ep/05");
  assert.equal(ep5.fronts.length, 4);
  const stonehenge = ep5.fronts.find((f) => f.id === "ep5-front-stonehenge");
  const deadLab = ep5.fronts.find((f) => f.id === "ep5-front-dead-lab");
  assert.ok(stonehenge.summary.includes("ストーンヘンジ"));
  assert.ok(stonehenge.summary.includes("リュシアン不在"));
  assert.ok(stonehenge.summary.includes("イサクのマスターピース"));
  assert.match(stonehenge.summary, /約三日で地球が凍りつく/);
  assert.match(stonehenge.summary, /千桐は.*華火を受け止めた/);
  assert.ok(!stonehenge.nodeIds.includes("dossier:cipher"));
  assert.ok(deadLab.summary.includes("死者の研究室"));
  assert.ok(deadLab.summary.includes("再定義"));
  assert.ok(deadLab.summary.includes("エクスサーガドライバー"));
  const ep5Source = sources.WORLD_EPISODE_NOTES.find((e) => e.no === "05");
  if (ep5Source.synopsis.length >= 27) {
    assert.equal(stonehenge.sourceHref, "/world#wa-event-05-19");
    assert.ok(stonehenge.nodeIds.includes("event:05:21"));
    assert.ok(deadLab.nodeIds.includes("event:05:26"));
  }
  for (const era of graph.WORLD_MAP_TIMELINE_ERAS) {
    assert.ok(era.sourceHref.startsWith("/"));
    assert.ok(era.nodeIds.length > 0, era.id);
    for (const id of era.nodeIds) assert.ok(nodeIds.has(id), `${era.id}: ${id}`);
    for (const front of era.fronts ?? []) {
      assert.ok(front.sourceHref.startsWith("/"));
      assert.ok(front.nodeIds.length > 0, front.id);
      for (const id of front.nodeIds) assert.ok(nodeIds.has(id), `${front.id}: ${id}`);
    }
  }
});

test("only the latest published episode receives the latest chronology label", () => {
  const { EPISODE_ROUTE_META } = load("src/lib/episode-route-meta.ts");
  const latest = EPISODE_ROUTE_META.at(-1);
  const label = `最新 EP${latest.no.replace(/^0/, "")}『${latest.title}』`;
  const presets = graph.WORLD_MAP_CHRONO_PRESETS.filter((preset) => preset.label.startsWith("最新"));
  const eras = graph.WORLD_MAP_TIMELINE_ERAS.filter((era) => era.period.startsWith("最新"));
  assert.deepEqual(presets.map((preset) => preset.label), [label]);
  assert.deepEqual(eras.map((era) => era.period), [label]);
  assert.equal(presets[0].node, `chapter:${latest.no}`);
  assert.equal(presets[0].eraId, eras[0].id);
  assert.equal(eras[0].sourceHref, `/world#wa-episode-${latest.no}`);
  assert.equal(eras[0].episodeHref, `/world/ep/${latest.no}`);
  assert.equal(
    graph.WORLD_MAP_TIMELINE_ERAS.find((era) => era.id === "era-main-ep5-arrival").period,
    "EP5『来訪』",
  );
});

const readingInputModule = ts.transpileModule(
  readFileSync("src/lib/dossier-anchor-frame.ts", "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;
class TestKey {
  key = "PageDown";
}
const readingInput = {};
new Function("KeyboardEvent", "PointerEvent", "exports", readingInputModule)(
  TestKey, class {}, readingInput,
);

// Reuse the map's actual history observer. Native fragment visits can move
// focus and scroll before the router sees the new history entry (WebKit).
function timelineVisit(mode, interruption, input = "keyboard", fromView = "timeline") {
  const tapped = input !== "keyboard";
  const remountEra = fromView !== "timeline";
  const fragment = mode === "era" || mode === "index" || mode === "detail-link";
  const upward = mode === "index";
  const node = mode === "preset" ? "chapter:07" : "person:rex";
  const targetId = upward
    ? "wm-timeline-title"
    : mode === "era" || mode === "preset"
      ? "era-main-ep-07"
      : "wm-selected-record";
  const location = (key, search, hash = "") => ({
    pathname: "/world-map",
    search,
    hash,
    href: "/world-map" + search + hash,
    state: { __TSR_key: key },
  });
  const search = upward ? "?view=timeline&q=rex&kind=person" : "?view=timeline";
  const origin = { map: "", list: "?view=list", timeline: search }[fromView];
  const start = location("A", origin, upward ? "#era-main-ep-07" : "");
  const destination = fragment
    ? location("B", start.search, "#" + targetId)
    : location("B", search + "&node=" + encodeURIComponent(node));
  const parsed = (entry) => ({ ...entry, searchStr: entry.search, hash: entry.hash.slice(1) });
  const events = new Map();
  const listen = (type, callback) => {
    events.set(type, callback);
    return () => events.delete(type);
  };
  const router = {
    history: { location: start, subscribe: (callback) => listen("history", callback) },
    state: { resolvedLocation: parsed(start) },
    subscribe: listen,
  };
  const originY = upward ? 26030 : 517;
  const awayY = upward ? 0 : 26030;
  const calls = [],
    scrolls = [];
  const window = {
    history: {},
    innerWidth: 390,
    innerHeight: 844,
    scrollY: originY,
    addEventListener: listen,
    removeEventListener(type, fn) {
      if (events.get(type) === fn) events.delete(type);
    },
    getComputedStyle: () => ({ overflowY: interruption === "desktop" ? "auto" : "visible" }),
    scrollTo({ top, behavior }) {
      assert.equal(behavior, "instant");
      window.scrollY = top;
      scrolls.push(top);
    },
  };
  let locked = false;
  const document = {
    body: { matches: () => false },
    documentElement: { matches: () => locked },
    activeElement: null,
    getElementById: (id) =>
      id === targetId && destinationElement.isConnected ? destinationElement : null,
    querySelectorAll: () => [firstCopy, opener],
  };
  class Element {
    isConnected = true;
    contains(element) {
      return this === element;
    }
    closest() {
      return null;
    }
    matches(selector) {
      return selector === ":focus-visible";
    }
    getClientRects() {
      return this.isConnected ? [{}] : [];
    }
    getAttribute() {
      return null;
    }
    focus(options) {
      assert.equal(options.preventScroll, true);
      calls.push(this);
      document.activeElement = this;
    }
  }
  class Button extends Element {
    value = node;
    matches(selector) {
      if (interruption === "pointer") return false;
      return (
        selector === ":focus-visible" ||
        selector.includes(mode === "preset" ? ".wm-chrono-presets" : ".wm-timeline-node")
      );
    }
    getAttribute(name) {
      return name === "formaction" && mode === "preset" ? "/world-map#" + targetId : null;
    }
  }
  class Link extends Element {
    hasAttribute() {
      return false;
    }
    getAttribute(name) {
      return name === "href" ? "#" + targetId : null;
    }
    closest(selector) {
      if (selector === ".wm-timeline" || selector === ".wm-page") return {};
      return mode === "detail-link" ? null : this;
    }
    getBoundingClientRect() {
      const top = originY - window.scrollY + 200;
      return { top, bottom: top + 44 };
    }
    scrollIntoView() {}
  }
  let destinationElement = Object.assign(new Element(), { id: targetId });
  const firstCopy = fragment ? new Link() : new Button();
  const opener = fragment ? new Link() : new Button();
  const field = Object.assign(new Element(), { value: "別の検索" });
  const api = {};
  new Function(
    "window",
    "document",
    "Element",
    "HTMLButtonElement",
    "HTMLAnchorElement",
    "require",
    "exports",
    mapHistoryModule,
  )(
    window, document, Element, Button, Link,
    (name) => name === "@/lib/dossier-anchor-frame" ? readingInput : graph,
    api,
  );
  const record = {
    node: "person:yuma",
    q: upward ? "rex" : "",
    kind: upward ? "person" : "all",
    page: upward ? 1 : 0,
    size: { width: 390, height: 844 },
    view: upward ? { x: 9, y: 5, zoom: 1.3 } : { x: 0, y: 0, zoom: 1 },
    recordOrigin: { node: "person:yuma", occurrence: 0 },
  };
  const snapshot = { current: record };
  const stop = api.watchMapHistory(router, {
    graph: snapshot,
    svgRef: { current: null },
    graphFocus: { current: null },
    cancelRequests() {},
    pendingQuery: () => undefined,
    apply: (state) => {
      snapshot.current = state;
    },
  });
  function begin(type, entry, during, beforeMount) {
    const fromLocation = router.state.resolvedLocation,
      toLocation = parsed(entry);
    events.get("history")({ action: { type }, location: entry });
    beforeMount?.();
    events.get("onBeforeRouteMount")({ fromLocation, toLocation });
    // The preset remains mounted across views. Its focusable era is removed
    // on Back and the next copy only exists after Forward's React commit.
    if (remountEra && type === "BACK") {
      destinationElement.isConnected = false;
      if (document.activeElement === destinationElement) document.activeElement = document.body;
    } else if (remountEra && type === "FORWARD") {
      destinationElement = Object.assign(new Element(), { id: targetId });
    }
    router.state.resolvedLocation = toLocation;
    during?.();
    return { fromLocation, toLocation };
  }
  function go(type, entry, during, beforeMount) {
    const change = begin(type, entry, during, beforeMount);
    events.get("onResolved")?.(change);
    events.get("onRendered")?.(change);
  }
  document.activeElement = input === "touch" ? document.body : opener;
  const nestedLabel = Object.assign(new Element(), {
    closest: (selector) => opener.closest(selector),
  });
  if (fragment) {
    events.get("click")?.({
      target: tapped ? nestedLabel : opener,
      button: 0,
      detail: tapped ? 1 : 0,
      isTrusted: interruption !== "synthetic",
      ctrlKey: interruption === "new-tab",
      defaultPrevented: interruption === "prevented",
    });
    if (mode !== "detail-link" && input !== "touch") document.activeElement = destinationElement;
  }
  go(fragment ? "GO" : "PUSH", destination);
  snapshot.current = {
    ...record, node, page: 0, view: { x: 0, y: 0, zoom: 1 },
    recordOrigin: { node, occurrence: 1 },
  };
  const landing = input === "touch" ? document.body : destinationElement;
  document.activeElement = landing;
  window.scrollY = awayY;
  if (interruption === "typed") document.activeElement = field;
  if (interruption === "another-copy") document.activeElement = firstCopy;
  if (interruption === "removed") opener.isConnected = false;
  if (interruption === "same-url") go("REPLACE", { ...destination, state: { __TSR_key: "C" } });
  if (interruption === "native-restored") window.scrollY = originY;
  const inputEvents = ["pointerdown", "touchstart", "touchmove", "wheel", "keydown"];
  if (interruption === "unacknowledged-render") {
    return (async () => {
      const back = begin("BACK", start);
      assert.deepEqual(snapshot.current, record);
      events.get("onResolved")?.({ ...back, toLocation: parsed(destination) });
      await Promise.resolve();
      assert.equal(events.has("wheel"), true, "another history key cannot end the pending render");
      events.get("onResolved")?.(back);
      await Promise.resolve();
      for (const name of inputEvents) assert.equal(events.has(name), false, name);
      events.get("onRendered")?.({ fromLocation: back.toLocation, toLocation: back.toLocation });
      assert.deepEqual(scrolls, [], "another render at this URL must not revive the prior arrival");
      assert.deepEqual(calls, []);
      assert.deepEqual(snapshot.current, record);
      stop();
      assert.equal(events.size, 0);
    })();
  }
  if (interruption === "newer-render-same-key") {
    return (async () => {
      const older = begin("BACK", start);
      events.get("onResolved")?.(older);
      go("FORWARD", destination);
      const newer = begin("BACK", start);
      await Promise.resolve();
      assert.equal(events.has("wheel"), true, "the earlier resolution cannot end a new render");
      events.get("onResolved")?.(newer);
      events.get("onRendered")?.(newer);
      await Promise.resolve();
      for (const name of inputEvents) assert.equal(events.has(name), false, name);
      assert.deepEqual(scrolls, [originY], "a render acknowledged in the same batch restores once");
      assert.deepEqual(snapshot.current, record);
      stop();
      assert.equal(events.size, 0);
    })();
  }
  go("BACK", start, () => {
    if (mode === "detail-link") {
      for (const event of inputEvents) assert.equal(events.has(event), false, event);
    }
    if (inputEvents.includes(interruption)) {
      // A compositor scroll or a key's default action may not have changed Y yet.
      events.get(interruption)?.(interruption === "keydown" ? new TestKey() : {});
    }
    if (interruption === "unmounted") {
      stop();
      assert.equal(events.size, 0, "an unmounted visit must release its input listeners");
    }
    if (interruption === "tab") document.activeElement = field;
    if (interruption === "menu") locked = true;
    if (interruption === "other-click") events.get("click")?.({ target: field, isTrusted: true });
    if (interruption === "rotate") window.innerWidth = 844;
    if (interruption === "zoom") window.visualViewport = { scale: 1.75 };
    if (interruption === "scroll") window.scrollY += 90;
  }, () => {
    if (interruption === "click-before-mount")
      events.get("click")?.({ target: new Element(), isTrusted: true });
  });
  assert.deepEqual(snapshot.current, record);
  for (const event of inputEvents) assert.equal(events.has(event), false, event);
  assert.equal(field.value, "別の検索");
  if (interruption?.startsWith("forward-")) {
    assert.equal(document.activeElement, opener);
    go("FORWARD", destination, () => {
      if (interruption === "forward-menu") locked = true;
      if (interruption === "forward-tab") document.activeElement = field;
      if (interruption === "forward-wheel") events.get("wheel")?.({});
    });
    assert.equal(document.activeElement, interruption === "forward-tab" ? field : opener);
    assert.deepEqual(calls, [opener], "Forward yields to later input and menu ownership");
  } else if (interruption && interruption !== "native-restored") {
    assert.equal(calls.length, 0, mode + " " + interruption);
    if (interruption === "tab" || interruption === "typed")
      assert.equal(document.activeElement, field);
  } else if (tapped) {
    assert.equal(window.scrollY, originY, input + " first Back to " + mode);
    assert.equal(document.activeElement, landing);
    go("FORWARD", destination, () => {
      window.scrollY = awayY;
    });
    assert.equal(window.scrollY, awayY);
    go("BACK", start, () => {
      if (interruption === "native-restored") window.scrollY = originY;
    });
    assert.equal(window.scrollY, originY, input + " second Back to " + mode);
    assert.equal(calls.length, 0, "a tap or mouse click never requests keyboard focus");
  } else {
    assert.equal(document.activeElement, opener, mode);
    if (fragment && mode !== "detail-link") assert.equal(window.scrollY, originY);
    go("FORWARD", destination);
    assert.equal(document.activeElement, destinationElement);
    go("BACK", start);
    assert.equal(document.activeElement, opener);
    assert.equal(calls.length, 3);
  }
  const corrected = !interruption && ["era", "index"].includes(mode);
  assert.deepEqual(scrolls, corrected ? (tapped ? [originY, originY] : [originY]) : []);
  if (interruption === "scroll") assert.equal(window.scrollY, awayY + 90);
  if (inputEvents.includes(interruption) || interruption === "click-before-mount")
    assert.equal(window.scrollY, awayY, "a later gesture owns the next scroll");
  stop();
  assert.equal(events.size, 0);
}

test("timeline Back and Forward follow the preset or the precise repeated person", () => {
  for (const mode of ["preset", "record"]) timelineVisit(mode);
});

test("keyboard history follows a preset across the map and list when its era unmounts", () => {
  for (const fromView of ["map", "list"]) {
    timelineVisit("preset", undefined, "keyboard", fromView);
    for (const why of [
      "menu", "typed", "tab", "removed", "another-copy", "same-url",
      "pointerdown", "wheel", "keydown", "click-before-mount",
      "forward-menu", "forward-tab", "forward-wheel",
    ])
      timelineVisit("preset", why, "keyboard", fromView);
  }
});

test("early native fragment scrolling preserves the opener, including repeated era-index links", () => {
  for (const mode of ["era", "index"]) {
    timelineVisit(mode);
    timelineVisit(mode, "native-restored");
    for (const why of ["desktop", "new-tab", "prevented"]) timelineVisit(mode, why);
  }
  timelineVisit("detail-link");
});

test("map history respects later reader actions and never borrows a different opener", () => {
  for (const mode of ["preset", "record", "era", "index"])
    for (const why of ["typed", "tab", "removed", "another-copy", "same-url"])
      timelineVisit(mode, why);
});

test("real timeline link activations restore the offset twice without focusing the opener", () => {
  for (const mode of ["era", "index"])
    for (const input of ["touch", "mouse"]) {
      timelineVisit(mode, undefined, input);
      timelineVisit(mode, "native-restored", input);
    }
  for (const mode of ["preset", "record"]) timelineVisit(mode, "pointer");
});

test("timeline correction yields to locks, later input, zoom and the desktop split view", () => {
  for (const input of ["touch", "mouse", "keyboard"])
    for (const mode of ["era", "index"])
      for (const interruption of [
        "desktop",
        "new-tab",
        "prevented",
        "synthetic",
        "menu",
        "other-click",
        "rotate",
        "zoom",
        "scroll",
        "typed",
        "tab",
        "removed",
        "same-url",
      ])
        timelineVisit(mode, interruption, input);
});

test("a gesture can take over timeline Back before its DOM commit without dropping map state", () => {
  for (const input of ["touch", "keyboard"])
    for (const event of ["pointerdown", "touchstart", "touchmove", "wheel", "keydown", "click-before-mount"])
      timelineVisit("index", event, input);
});

test("unmounting before the timeline Back renders releases the pending input listeners", () => {
  timelineVisit("index", "unmounted");
});

test("a resolved timeline traversal without a render retires its listeners and arrival", async () => {
  await timelineVisit("index", "unacknowledged-render", "touch");
});

test("the prior resolution cannot cancel a newer timeline render with the same history key", async () => {
  await timelineVisit("index", "newer-render-same-key", "touch");
});

test("December 25 map links preserve chapter identities and show the reviewed EP7 witnesses", () => {
  const cast = (target) =>
    graph.WORLD_MAP_EDGES.filter(({ to, label }) => to === target && label === "場面に登場")
      .map(({ from }) => from).sort();
  assert.deepEqual(cast("event:07:8"), [], "the researchers have no person node here");
  assert.deepEqual(cast("event:07:9"), ["dossier:lejas", "dossier:opus", "person:reemu", "person:rex"]);
  assert.deepEqual(cast("event:07:10"), ["dream-person:ciel", "dream-person:machiavel", "person:yuma"]);
  for (const i of [11, 12, 13, 14, 15, 16, 17, 19]) {
    assert.deepEqual(cast(`event:07:${i}`), ["dossier:cipher", "dream-person:ciel", "person:yuma"]);
  }
  for (const i of [18, 20, 21]) {
    assert.deepEqual(cast(`event:07:${i}`), ["dossier:cipher", "person:yuma"]);
  }
  assert.deepEqual(
    graph.filterMapNodes("潮見坂 アガサ", "event").map(({ id }) => id),
    ["event:07:13", "event:07:14", "event:07:15", "event:07:16"],
  );
  const seventh = graph.WORLD_MAP_TIMELINE_ERAS.find(({ id }) => id === "era-main-ep-07");
  assert.ok(seventh.nodeIds.includes("event:07:21"));
  assert.match(seventh.summary, /潮見坂.*アガサ.*妹ニナ.*ソネット.*右手.*ローア.*協力を申し出た/);
  assert.deepEqual(graph.filterMapNodes("ニナ エレーヌ", "event").map(n => n.href), ["/world#wa-event-07-18", "/world#wa-event-08-1-05"]);

  const case6 = graph.WORLD_MAP_TIMELINE_ERAS.find(({ id }) => id === "era-dream-saku").fronts.at(-1);
  assert.equal(case6.sourceHref, "/dream-chapter#dream-case-6");
  assert.match(case6.summary, /十二神将.*ワンを破ったシエル.*流壱と狗瓦.*三人の連携.*如月を討つ.*怪作はノクス.*ゲムデウスクロノスを撃破.*大鎌.*慶弥の拳.*ロードケイオス.*永守.*ゼロ.*ニヒル.*ジーク.*アルカナイトシャドウ.*ニヒルを破る/);
  for (const id of ["dream-person:ciel", "dream-person:sora", "dream-person:baku", "dream-dolminence:lord-knight", "dream-dolminence:lord-chaos", "dream-dolminence:nihil", "dream-person:banzo", "dream-person:remilia"]) {
    assert.ok(case6.nodeIds.includes(id), id);
    assert.ok(graph.WORLD_MAP_EDGES.some(({ from, to, evidence }) =>
      from === id && to === "dream-chapter:6" && evidence === case6.sourceHref), id);
  }
});
