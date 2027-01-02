import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

// EP feature pages (/world/ep/NN), 2026-12-01. The pages keep their own copy of
// the World cards' art so they never load the World home module; these checks
// keep the two in step and hold the pages to the repository's own text.
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const home = read("../src/components/world/world-home.tsx");
const pages = read("../src/components/world/episode-pages-data.ts");
const page = read("../src/components/world/episode-page.tsx");
const annex = read("../src/components/world/world-annex-data.ts");

function records(source, start) {
  const body = source.slice(source.indexOf(start));
  return [
    ...body.matchAll(/\n {4}no: "(\d\d(?:-\d+)?)",\n {4}title: "([^"]+)",[\s\S]*?\n {4,6}src: "([^"]+)",/g),
  ].map((match) => ({ no: match[1], title: match[2], src: match[3] }));
}

function labels(source, start, no) {
  const body = source.slice(source.indexOf(start));
  const from = body.indexOf(`no: "${no}",`);
  const next = body.indexOf("\n  {\n    no:", from);
  const record = body.slice(from, next === -1 ? undefined : next);
  const cast = record.replace(/\n {4}stills: \[\n[\s\S]*?\n {4}\],/g, "");
  return [...cast.matchAll(/label: "([^"]+)"/g)].map((match) => match[1]);
}

test("every World episode card has a feature page with the same title and key art", () => {
  const cards = records(home, "const EPISODES");
  const feature = records(pages, "EPISODE_PAGE_RECORDS");
  assert.equal(cards.length, 8);
  assert.deepEqual(feature, cards);
  for (const { no } of cards) {
    assert.deepEqual(
      labels(pages, "EPISODE_PAGE_RECORDS", no),
      labels(home, "const EPISODES", no),
      `EP.${no} pickups`,
    );
  }
});

test("the episode route's entry-bundle head data matches the feature pages", () => {
  const route = read("../src/routes/world_.ep.$no.tsx");
  const meta = read("../src/lib/episode-route-meta.ts");
  // beforeLoad/head ship in the entry bundle on every page; keep the story out.
  assert.doesNotMatch(route, /episode-pages-data|world-annex-data/);
  assert.doesNotMatch(meta, /import /);
  assert.deepEqual(records(meta, "EPISODE_ROUTE_META"), records(pages, "EPISODE_PAGE_RECORDS"));
});

test("each feature page's art exists in public/", () => {
  for (const [, src] of pages.matchAll(/(?:src|thumbnail): "(\/[^"]+)"/g)) {
    assert.ok(existsSync(new URL(`../public${src}`, import.meta.url)), src);
  }
});

test("the story comes from WORLD_EPISODE_NOTES, not from text written into the page", () => {
  assert.match(
    pages,
    /import \{ WORLD_EPISODE_NOTES, type WorldAnnexLine \} from "\.\/world-annex-data\.ts"/,
  );
  assert.doesNotMatch(pages, /synopsis: \[/);
  for (const no of ["01", "02", "03", "04", "05", "06", "07", "08-1"])
    assert.match(annex, new RegExp(`no: "${no}",`));
  assert.doesNotMatch(annex, /no: "08",/);
  assert.match(page, /あらすじは公開準備中です。/);
  assert.match(page, /情報解禁まで、今しばらくお待ちください。/);
  // Long stories open with their lead and fold the rest behind a disclosure.
  assert.match(page, /className=\{scene.number === 1 \? "ep-lead" : undefined\}/);
  assert.match(page, /<WordPortalText parts=\{portal\[scene.number - 1\]\} from=\{from\} \/>/);
  assert.match(page, /scenes.slice\(1, STORY_OPENING\).map\(renderScene\)/);
  assert.match(page, /<details className="ep-story-more" open=\{openAtArrival \|\| undefined\}>/);
});

test("the next-episode teaser switches stills and the last page holds empty frames", () => {
  assert.match(page, /role="tablist"/);
  assert.match(page, /aria-label="前の画像"/);
  assert.match(page, /aria-label="次の画像"/);
  assert.match(page, /<GlimpsePlaceholder no=\{upcomingNo\} \/>/);
  // No moving pictures: the teaser is stills only.
  assert.doesNotMatch(page, /<video|youtube|iframe/i);
});

test("the gallery prints no caption text under its stills; the teaser keeps its labels", () => {
  // Owner (2026-12-17): 画像集の説明文を廃止. The labels stay as accessible names only.
  const gallery = /<GlimpseSwitcher\s+key=\{page\.no\}[\s\S]*?\/>/.exec(page)?.[0] ?? "";
  assert.match(gallery, /glimpses=\{page\.stills\}/);
  assert.match(gallery, /showLabel=\{false\}/);
  const teaser = /<GlimpseSwitcher\s+key=\{next\.no\}[\s\S]*?\/>/.exec(page)?.[0] ?? "";
  assert.match(teaser, /glimpses=\{episodeGlimpses\(next\)\}/);
  assert.doesNotMatch(teaser, /showLabel/);
  assert.match(page, /\{showLabel \? current\.label : null\}/);
  // A single still has no counter either, so its caption bar is not rendered at all.
  assert.match(page, /\{showTabs \|\| showLabel \? \(\s*<p className=\{`ep-glimpse-caption/);
});

test("the route serves /world/ep/NN outside the World layout and rejects unknown numbers", () => {
  const route = read("../src/routes/world_.ep.$no.tsx");
  assert.match(route, /createFileRoute\("\/world_\/ep\/\$no"\)/);
  assert.match(route, /if \(!isEpisodePageNo\(params\.no\)\) throw notFound\(\);/);
  const tree = read("../src/routeTree.gen.ts");
  assert.match(tree, /path: '\/world\/ep\/\$no'/);
});

test("World episode cards link to their feature page above the select layer", () => {
  assert.match(home, /to=\{`\/world\/ep\/\$\{ep\.no\}`\}/);
  assert.match(home, /className="episode-page-link"/);
  const css = read("../src/styles-world-episode-links.css");
  assert.match(css, /z-index: 7;/);
  assert.match(
    read("../src/styles-world-archive-tools.css"),
    /@import "\.\/styles-world-episode-links\.css";/,
  );
});

test("EP.07 is selectable and uses the supplied RAGNAROK jacket and only the owner-supplied story stills", () => {
  assert.doesNotMatch(home, /SEALED_EPISODE|episode-card is-sealed/);
  assert.deepEqual(records(home, "const EPISODES").find(({ no }) => no === "07"), {
    no: "07",
    title: "RAGNAROK",
    src: "/episode-07-ragnarok.webp",
  });
  const seventh = pages.slice(pages.indexOf('no: "07",'), pages.indexOf('no: "08-1",'));
  // The three stills the owner supplied on 2026-12-17, in the order sent; none are invented.
  const stills = /\n {4}stills: \[\n([\s\S]*?)\n {4}\],/.exec(seventh)?.[1] ?? "";
  assert.deepEqual(
    [...stills.matchAll(/(?:src|thumbnail): "([^"]+)"/g)].map((match) => match[1]),
    ["01", "02", "03"].flatMap((n) => [
      `/episodes/07/still-${n}.webp`,
      `/episodes/07/still-${n}-thumb.webp`,
    ]),
  );
  assert.match(seventh, /to: "\/riders\/cipher"/);
  assert.doesNotMatch(pages, /"07": "RAGNAROK"/);
});

test("the episode-specific discussion panel stays on EP.06, leaving EP.07 to its own site thread", () => {
  const site = read("../src/components/discussion/site-discussion.tsx");
  assert.match(page, /no === "06" && \(\s*<PageDiscussion\s+target=\{DISCUSSION_EPISODE_TARGET\}/);
  assert.match(site, /const target = discussionPageTarget\(pathname\)/);
  assert.match(site, /!nativePage && <PageDiscussion key=\{target\} target=\{target\}/);
});

test("episode guide and hero label the curated pickups, not a complete cast", () => {
  assert.match(page, /<dt>注目<\/dt>\s*<dd>\{page\.cast\.length\}<\/dd>/);
  assert.match(page, /<h3>注目の人物・形態<\/h3>[\s\S]*?page\.cast\.map/);
  assert.deepEqual(labels(pages, "EPISODE_PAGE_RECORDS", "06"), ["仮面ライダーレクソナンスサーガ"]);
});
