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
test("a long shared query is cut without splitting a surrogate pair", () => {
  const cut = graph.validateMapSearch({ q: `${"a".repeat(119)}\u{1F600}b` }).q;
  assert.equal(cut, "a".repeat(119));
  assert.equal(graph.validateMapSearch({ q: `${"a".repeat(118)}\u{1F600}b` }).q.length, 120);
});
test("plain numeric World Map URLs retain their event search without accepting duplicate values", () => {
  const lookup = (url) => mapRoute.validateSearch(defaultParseSearch(url));
  const selection = { q: "6", kind: "event", node: "chapter:06", view: "list" };
  const raw = lookup("?q=6&kind=event&node=chapter%3A06&view=list");
  assert.deepEqual(raw, lookup(defaultStringifySearch(selection)));
  const { q, kind, node } = graph.validateMapSearch(raw);
  assert.deepEqual({ q, kind, node, view: raw.view }, selection);
  const matches = graph.filterMapNodes(q, kind);
  assert.ok(matches.length > 0 && matches.length < graph.filterMapNodes("", kind).length);
  assert.equal(lookup("?q=0").q, "0");
  for (const url of ["?q=6&q=7", "?q=%5B6%5D", "?q=%7B%22k%22%3A6%7D", "?q=true", "?q=1e999"])
    assert.equal(lookup(url).q, undefined, url);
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
  change = visit("?source=%2Fmanagers%2Fzeus");
  change({ node: "dossier:zeus" });
  assert.equal(requests.length, 0, "do not rewrite defaults, query ordering, aliases or history");

  change({ view: "list" });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].replace, false);
  const next = requests[0].search({ source: "/managers/zeus" });
  assert.deepEqual(next, { q: "", kind: "all", node: "dossier:zeus", view: "list" });
  mapRouter.history.location.search = defaultStringifySearch(next);
  change({ view: undefined }); // still running the earlier rendered callback
  assert.equal(requests.length, 2, "rapidly returning to the graph is a real change");
  change({ q: "6" });
  assert.equal(requests.length, 3);
  assert.equal(requests[2].replace, true, "typing keeps its replace-only editing history");
});

test("canonical dossier paths preserve identities and shared dossiers do not pick an arbitrary person", () => {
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
});
test("Dream chapter appearances and affiliations remain tied to reviewed public evidence", () => {
  const dream = load("src/components/dream-chapter/dream-chapter-data.ts");
  const names = {
    ciel: "シエル",
    keiya: "慶弥",
    kaisaku: "怪作",
    dynamite: "Dyna・Mite",
    nagamori: "永守荘司",
    aya: "射命丸文",
  };
  for (const c of graph.DREAM_MAP_APPEARANCES) {
    const chapter = dream.DREAM_CASES.find((d) => d.no === c.no);
    assert.ok(chapter);
    for (const id of c.people)
      assert.ok(
        chapter.paragraphs.some((p) => p.includes(names[id])),
        `${id} is witnessed in CASE ${c.no}`,
      );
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
test("every graph and evidence link targets a public canonical route and an actual source anchor", () => {
  const dream = load("src/components/dream-chapter/dream-chapter-data.ts");
  const library = load("src/lib/library-data.ts");
  const publicPaths = new Set(library.LIBRARY_ENTRIES.map((e) => e.path));
  const worldSource = readFileSync("src/components/world/world-annex.tsx", "utf8");
  const dreamSource = readFileSync("src/components/dream-chapter/dream-chapter.tsx", "utf8");
  // Match the actual rendering templates as well as the corresponding public IDs.
  for (const template of [
    "wa-person-${entry.id}",
    "wa-brief-${entry.id}",
    "wa-episode-${episode.no}",
    "worldEpisodeEventId(episode.no, index)",
  ])
    assert.ok(worldSource.includes(template));
  for (const template of [
    "dream-character-${item.id}",
    "dream-roster-${entry.id}",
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
  const dreamAnchors = new Set([
    ...dream.DREAM_CHARACTERS.map((p) => `dream-character-${p.id}`),
    ...dream.DREAM_CAST_ROSTER.map((p) => `dream-roster-${p.id}`),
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
  // EP6, from the owner's flow document, is now the newest record.
  const latest = graph.WORLD_MAP_NODES.find((node) => node.id === "event:06:13");
  assert.equal(latest.href, "/world#wa-event-06-14");
  assert.equal(latest.excerpt, sources.WORLD_EPISODE_NOTES.at(-1).synopsis.at(-1));
  assert.equal(graph.WORLD_MAP_EDGES.find((edge) => edge.to === latest.id).evidence, latest.href);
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
