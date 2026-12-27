import assert from "node:assert/strict";
import test from "node:test";
import { EPISODE_ROUTE_META } from "../src/lib/episode-route-meta.ts";
import { DREAM_CHARACTERS } from "../src/components/dream-chapter/dream-chapter-data.ts";
import { searchDocuments } from "../src/components/search/search-engine.ts";
import {
  episodeScene,
  episodeSceneDossiers,
  episodeSceneExcerpt,
} from "../src/components/world/episode-scenes.ts";
import { WORLD_EPISODE_NOTES } from "../src/components/world/world-annex-data.ts";
import {
  dreamEpisodeParagraphId,
  readEpisodeSceneJourney,
  worldEpisodeSceneId,
} from "../src/lib/episode-scene-paths.ts";
import {
  advanceRecordReturn,
  makeRecordReturn,
  recordReturnCardId,
} from "../src/lib/record-return-state.ts";

test("World scene IDs retain the exact published text and map event order", () => {
  assert.deepEqual(
    WORLD_EPISODE_NOTES.map(({ no }) => no),
    EPISODE_ROUTE_META.map(({ no }) => no),
  );
  for (const { no, synopsis } of WORLD_EPISODE_NOTES) {
    const ids = new Set();
    for (const [index, text] of synopsis.entries()) {
      const scene = episodeScene(no, index, text);
      assert.equal(scene.text, text);
      assert.equal(scene.id, worldEpisodeSceneId(index));
      assert.equal(scene.mapNode, `event:${no}:${index}`);
      assert.equal(ids.has(scene.id), false);
      ids.add(scene.id);
    }
  }
  assert.equal(dreamEpisodeParagraphId("0", 0), "dream-case-0-paragraph-1");
});

test("scene previews complete names and titles at the 42-character cut", () => {
  for (const [episode, scene, ending] of [
    ["01", 3, "ジェームズ・スミス…"],
    ["05", 23, "『エクスサーガドライバー』…"],
    ["07", 6, "『クリスタルコア』…"],
  ]) {
    const text = WORLD_EPISODE_NOTES.find(({ no }) => no === episode).synopsis[scene - 1];
    const excerpt = episodeSceneExcerpt(text);
    assert.ok(excerpt.endsWith(ending), excerpt);
    assert.ok(text.startsWith(excerpt.slice(0, -1)));
  }
  assert.equal(episodeSceneExcerpt("第一文。第二文。"), "第一文。");
});

test("scene references resolve known aliases to the correct public dossier anchors", () => {
  const [scene] = WORLD_EPISODE_NOTES.find(({ no }) => no === "06").synopsis;
  assert.ok(
    episodeSceneDossiers(scene).some(
      ({ name, to, hash }) =>
        name === "ヴァルグ" && to === "/characters/dante" && hash === "character-section-04",
    ),
  );
  assert.ok(
    episodeSceneDossiers("マキャベルを退けた悠真は、千桐と華火を見つけた。").every(
      ({ name }) => name !== "ベル・アレイン",
    ),
  );
  assert.deepEqual(
    episodeSceneDossiers("マキャベルを退けた悠真は、千桐と華火を見つけた。").map(
      ({ name, hash }) => [name, hash],
    ),
    [
      ["月城悠真", "dossier-profile"],
      ["無神千桐", "partner-record"],
      ["在原華火", "dossier-profile"],
    ],
  );
});

test("EP6 scene 1 links to distinct records for both people in the shared LEDDIC file", () => {
  const [text] = WORLD_EPISODE_NOTES.find(({ no }) => no === "06").synopsis;
  const { dossiers } = episodeScene("06", 0, text);
  assert.deepEqual(
    dossiers.filter(({ to }) => to === "/riders/leddic").map(({ name, hash }) => [name, hash]),
    [
      ["無神千桐", "partner-record"],
      ["在原華火", "dossier-profile"],
    ],
  );
});

test("explicit Keiya and Ciel references use their separate published Dream files", () => {
  const ep6 = WORLD_EPISODE_NOTES.find(({ no }) => no === "06");
  for (const [term, id, expected] of [
    ["慶弥", "keiya", [1, 2, 11, 14]],
    ["シエル", "ciel", [4, 6, 7, 9, 11, 12]],
  ]) {
    const name = DREAM_CHARACTERS.find((person) => person.id === id).name.replaceAll(" ", "");
    const scenes = [];
    for (const [index, text] of ep6.synopsis.entries()) {
      const links = episodeSceneDossiers(text).filter((d) => d.hash === `dream-character-${id}`);
      assert.deepEqual(
        links.map((d) => [d.name, d.to]),
        text.includes(term) ? [[name, "/dream-chapter"]] : [],
      );
      if (links.length) scenes.push(index + 1);
    }
    assert.deepEqual(scenes, expected);
  }
  assert.deepEqual(
    episodeSceneDossiers("悠真とシエル、東風谷慶弥と夜明護尊。").map((d) => d.name),
    ["月城悠真", "シエル", "東風谷慶弥", "夜明護尊"],
  );
  assert.deepEqual(
    episodeSceneDossiers("悠真、夜明護尊とルシエル。").map((d) => d.name),
    ["月城悠真", "夜明護尊"],
  );
});

test("search only labels an exact passage if all text-only terms can be read there", () => {
  const paragraphs = [
    "初めに白い扉を開く。",
    "薄明の庭で紫の蝶と紅い月を見る。",
    "白い扉は薄明の庭の果てにもある。",
  ];
  const documents = [
    {
      id: "story",
      title: "CASE 0",
      category: "story",
      description: paragraphs[0],
      body: paragraphs.join("\n"),
      to: "/dream-chapter",
      hash: "dream-case-0",
      passages: paragraphs.map((text, index) => ({
        text,
        hash: dreamEpisodeParagraphId("0", index),
        label: `段落 ${index + 1}`,
      })),
    },
  ];
  const [opening] = searchDocuments(documents, "白い扉");
  const [later] = searchDocuments(documents, "CASE 0 白い扉 薄明");
  const [separate] = searchDocuments(documents, "白い扉 紫の蝶");
  const [title] = searchDocuments(documents, "CASE 0");
  assert.equal(opening.hash, "dream-case-0-paragraph-1");
  assert.equal(later.hash, "dream-case-0-paragraph-3");
  assert.equal(later.section, "段落 3");
  assert.equal(later.passage, true);
  assert.equal(later.snippet, paragraphs[2]);
  assert.equal(separate.hash, "dream-case-0");
  assert.equal(separate.passage, undefined);
  assert.equal(title.hash, "dream-case-0");
});

test("a dossier keeps the original search result while the exact scene journey is active", () => {
  const now = 1000;
  const origin = { pathname: "/world/ep/06", hash: "ep-scene-09" };
  const target = { pathname: "/world-map", hash: "wm-selected-record", node: "event:06:8" };
  const location = {
    ...target,
    search: { node: target.node },
    state: {
      __TSR_index: 4,
      episodeSceneJourney: {
        origin,
        destination: target,
        sourceIndex: 3,
        sourceHasSceneHash: true,
      },
    },
  };
  const source = {
    pathname: "/search",
    search: { q: "極小主権宇宙" },
    cardId: recordReturnCardId("search", "world-episode-06"),
  };
  const created = makeRecordReturn({ source, target: origin }, now);
  assert.ok(created);
  assert.equal(
    makeRecordReturn({ source, target: { ...origin, pathname: "/world/ep/99" } }, now),
    null,
  );
  const { context } = advanceRecordReturn(created, origin, now + 1);
  assert.equal(context.phase, "reading");
  assert.deepEqual(readEpisodeSceneJourney(location)?.origin, origin);
  assert.equal(advanceRecordReturn(context, location, now + 2).context, context);
  assert.equal(advanceRecordReturn(context, origin, now + 3).context, context);
  assert.equal(advanceRecordReturn(context, source, now + 4).restore?.source.cardId, source.cardId);
  const changedNode = { ...location, search: { node: "event:06:1" } };
  assert.equal(readEpisodeSceneJourney(changedNode), undefined);
  assert.equal(advanceRecordReturn(context, changedNode, now + 2).context, null);
  assert.equal(
    readEpisodeSceneJourney({ ...location, state: { ...location.state, __TSR_index: 5 } }),
    undefined,
  );
  assert.equal(readEpisodeSceneJourney({ ...location, hash: "wm-index-title" }), undefined);
});
