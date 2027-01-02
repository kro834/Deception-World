import {
  WORLD_BRIEF,
  WORLD_CAST_ROSTER,
  WORLD_EPISODE_NOTES,
  worldEpisodeEventId,
} from "../components/world/world-annex-data.ts";
import { FORM_ARCHIVE_FORMS } from "../components/search/form-archive-index.ts";

import { CIPHER_CIVILIAN_ALIASES, LIBRARY_ENTRIES } from "./library-data.ts";
import { DREAM_CHAPTERS } from "./dream-chapter-index.ts";
import { EPISODE_ROUTE_META, isEpisodePageNo } from "./episode-route-meta.ts";
import { clipMapQuery } from "./world-map-search.ts";
import { matchesEpisodeNumber, recordQueryWords } from "./record-query.ts";
import {
  DREAM_CAST_ROSTER,
  DREAM_CHARACTERS,
  DREAM_DOLMINENCE,
  DREAM_FACTIONS,
} from "./world-map-dream-records.generated.ts";

// rider-page.tsx publishes Vandal's person as レックス・ロワ. These two
// dossiers represent one canonical person, not an additional character.
const DOSSIER_PERSON_ALIASES: Readonly<Record<string, string>> = {
  "/riders/vandal": "/managers/rex-loi",
};
const extraDossiers = LIBRARY_ENTRIES.filter(
  (p) =>
    p.kind === "person" &&
    !Object.hasOwn(DOSSIER_PERSON_ALIASES, p.path) &&
    !WORLD_CAST_ROSTER.some((w) => w.to === p.path),
);
// A single published dossier can cover several people with different jobs.
const sharedDossierTitles = new Map(
  LIBRARY_ENTRIES.filter(
    (entry) =>
      entry.kind === "person" && WORLD_CAST_ROSTER.filter((p) => p.to === entry.path).length > 1,
  ).map((entry) => [entry.path, entry.title]),
);
const dreamPeople = [
  ...DREAM_CHARACTERS.map((p) => ({
    id: p.id,
    name: p.name,
    subtitle: p.role,
    href: `/dream-chapter#dream-character-${p.id}`,
  })),
  ...DREAM_CAST_ROSTER.map((p) => ({
    id: p.id,
    name: p.name,
    subtitle: p.affiliation,
    href: `/dream-chapter#dream-roster-${p.id}`,
  })),
];
export const MAP_KINDS = {
  person: "人物",
  organization: "組織",
  form: "形態",
  event: "出来事",
  chapter: "章",
} as const;
export type MapKind = keyof typeof MAP_KINDS;
export type MapNode = {
  id: string;
  title: string;
  kind: MapKind;
  href: string;
  subtitle: string;
  excerpt?: string;
  motto?: string;
  dossierTitle?: string;
};
export type MapEdge = { from: string; to: string; label: string; evidence: string };
const publicName = (name: string) => !/[?？]{2}|未公開|非公開/.test(name);
// Identity, captions and event excerpts come from public navigation/content tables.
export const WORLD_MAP_NODES: readonly MapNode[] = [
  ...extraDossiers
    .filter((p) => publicName(p.title))
    .map((p) => ({
      id: `dossier:${p.id}`,
      title: p.title,
      kind: "person" as const,
      subtitle: "公開人物資料",
      href: p.path,
    })),
  ...dreamPeople
    .filter((p) => publicName(p.name))
    .map((p) => ({
      id: `dream-person:${p.id}`,
      title: p.name,
      kind: "person" as const,
      subtitle: p.subtitle,
      href: p.href,
    })),
  {
    id: "dream-organization:dolminence",
    title: "ドルミネンス",
    kind: "organization" as const,
    subtitle: "ドリームチャプター / 組織",
    href: "/dream-chapter#dream-faction-dolminence",
  },
  ...DREAM_FACTIONS.map((f) => ({
    id: `dream-organization:${f.id}`,
    title: f.name,
    kind: "organization" as const,
    subtitle: "ドリームチャプター / 組織",
    href: `/dream-chapter#dream-faction-${f.id}`,
  })),
  ...DREAM_DOLMINENCE.map((d) => ({
    id: `dream-dolminence:${d.id}`,
    title: d.name,
    kind: "form" as const,
    subtitle: `ドリームチャプター / ${d.agent}`,
    href: `/dream-chapter#dream-dolminence-${d.id}`,
  })),
  ...DREAM_CHAPTERS.map((c) => ({
    id: `dream-chapter:${c.no}`,
    title: `CASE ${c.no} / ${c.title}`,
    kind: "chapter" as const,
    subtitle: "ドリームチャプター",
    motto: c.motto,
    href: `/dream-chapter#dream-case-${c.no}`,
  })),
  ...WORLD_CAST_ROSTER.filter((p) => publicName(p.name)).map((p) => ({
    id: `person:${p.id}`,
    title: p.name,
    kind: "person" as const,
    subtitle: p.role,
    dossierTitle: p.to ? sharedDossierTitles.get(p.to) : undefined,
    href: `/world#wa-person-${p.id}`,
  })),
  ...WORLD_BRIEF.map((p) => ({
    id: `organization:${p.id}`,
    title: p.name,
    kind: "organization" as const,
    subtitle: "世界と組織",
    href: `/world#wa-brief-${p.id}`,
  })),
  ...FORM_ARCHIVE_FORMS.filter((f) => publicName(f.name)).map((f) => ({
    id: `form:${f.archive}:${f.id}`,
    title: f.name,
    kind: "form" as const,
    subtitle: f.tier,
    href: `/form-archive?archive=${f.archive}&form=${encodeURIComponent(f.id)}#archive-switcher`,
  })),
  ...WORLD_EPISODE_NOTES.flatMap((c) => [
    {
      id: `chapter:${c.no}`,
      title: c.title,
      kind: "chapter" as const,
      subtitle: `EPISODE ${c.no} / ${c.stage}`,
      href: `/world#wa-episode-${c.no}`,
    },
    ...c.synopsis.map((excerpt, i) => ({
      id: `event:${c.no}:${i}`,
      title: `${c.title} · ${String(i + 1).padStart(2, "0")}`,
      kind: "event" as const,
      subtitle: `${c.stage} / 記録 ${i + 1}`,
      excerpt,
      href: `/world#${worldEpisodeEventId(c.no, i)}`,
    })),
  ]),
];

// Include expanded Case 5 roster witnesses (mei, baku, sora; excluding myodo who
// is not named in DREAM_CASES synopsis paragraphs) whenever present in DREAM_CAST_ROSTER.
const expandedCase5Witnesses = (["mei", "baku", "sora"] as const).filter((id) =>
  DREAM_CAST_ROSTER.some((p) => p.id === id),
);

// Reviewed against DREAM_CASES: shortened spoken names are not matched across
// arbitrary prose. This explicit table records only witnessed appearances.
export const DREAM_MAP_APPEARANCES = [
  {
    no: "0",
    people: ["ciel", "keiya", "kaisaku", "waldmann"],
    organizations: ["dolminence"],
    dolminence: [],
  },
  {
    no: "1",
    people: ["ciel", "keiya", "kaisaku", "dynamite", "reimu", "nagamori", "machiavel"],
    organizations: ["dolminence"],
    dolminence: [],
  },
  {
    no: "2",
    people: ["ciel", "keiya", "kaisaku", "aya", "reimu", "sanae", "yukari", "machiavel"],
    organizations: ["dolminence"],
    dolminence: [],
  },
  {
    no: "3",
    people: ["ciel", "keiya", "kaisaku", "yukari", "marisa", "youmu", "reimu"],
    organizations: [],
    dolminence: [],
  },
  {
    no: "4",
    people: ["ciel", "kaisaku", "waldmann", "reimu"],
    organizations: [],
    dolminence: ["lord-knight"],
  },
  {
    no: "5",
    people: [
      "ciel",
      "keiya",
      "kaisaku",
      "yuka",
      "waldmann",
      "machiavel",
      "reimu",
      "yukari",
      "marisa",
      "sanae",
      "youmu",
      "kugawara",
      "nagamori",
      "banzo",
      "aya",
      "remilia",
      ...expandedCase5Witnesses,
    ],
    organizations: ["dolminence", "hoyoshi"],
    dolminence: ["lupin", "dread", "lord-chaos", "lord-knight"],
  },
  {
    no: "6",
    people: ["keiya", "kaisaku", "yuka", "ciel", "sora", "baku", "sanae", "nagamori", "dynamite", "reimu", "marisa", "yukari", "youmu", "kugawara", "banzo", "remilia"],
    organizations: ["dolminence"],
    dolminence: ["lord-knight", "lord-chaos", "nihil"],
  },
] as const;

// Four canonical cross-era bridges linking the Dream Chapter (1 year prior)
// and the pre-series Azato / Vinculum interlude into the main story graph.
export const CHRONOLOGY_BRIDGE_EDGES: readonly MapEdge[] = [
  {
    from: "dream-person:ciel",
    to: "person:yuma",
    label: "時代横断",
    evidence: "/world#wa-person-yuma",
  },
  {
    from: "dream-person:keiya",
    to: "person:yoake",
    label: "時代横断",
    evidence: "/dream-chapter#dream-character-keiya",
  },
  {
    from: "dream-person:kaisaku",
    to: "form:saga:vinculum",
    label: "時代横断",
    evidence: "/dream-chapter#dream-character-kaisaku",
  },
  {
    from: "person:azato",
    to: "form:saga:vinculum",
    label: "時代横断",
    evidence: "/world#wa-person-azato",
  },
];

// Reviewed references, not roster aliases or claims of physical presence.
// Keep Ciel and Keiya on their own records, apart from the cross-era bridges.
const EP06_SCENE_11_MENTIONS = [
  { from: "dream-person:ciel", quote: "シエルの緑の炎" },
  { from: "dream-person:keiya", quote: "慶弥はもう、両足で大地を踏みしめていた" },
  { from: "dossier:cipher", quote: "リュシアンが戦いの行方を見届けていた" },
] as const;

// Bind witnesses to the reviewed passages. A name in a report alone isn't an appearance.
const episodeSevenCast: Readonly<Record<string, readonly string[]>> = {
  "『赤い血の海』で、悠真を引き止めかけた": ["person:yuma", "person:james", "person:mamoru"],
  "真守は、たとえ結末が同じでも": ["person:mamoru", "person:yuma"],
  "悠真は、六詠の記録に": ["person:yuma"],
  "悠真とシエルが“犬”を引き受け": ["person:yuma", "person:mamoru", "person:james", "person:chigiri", "person:hanabi"],
  "ダンテが所属していた『スカーズ』": ["person:yuma"],
  "悠真は『黒い扉』をくぐり": ["person:yuma"],
  "同じ頃、南極のスカーズ本拠地では": ["dossier:cipher"],
  "故郷を喰らったはずの『第五の犬』": ["dossier:cipher"],
  "『光の間』でアルケオンの気配に触れた": ["person:rex", "dossier:lejas", "dossier:opus", "person:reemu"],
  "和歌山県紀南の港町、潮見坂": ["person:yuma", "dream-person:ciel", "dream-person:machiavel"],
  "南極のスカーズ本部から潮見坂へ": ["person:yuma", "dream-person:ciel", "dossier:cipher"],
  "誰かを死なせまいとするときの声": ["person:yuma", "dossier:cipher", "dream-person:ciel"],
  "舟を何艘も繋いだまま": ["person:yuma", "dream-person:ciel", "dossier:cipher"],
  "助けた少年の背をさすりながら": ["person:yuma", "dossier:cipher", "dream-person:ciel"],
  "看板のガラス越しに": ["dossier:cipher", "person:yuma", "dream-person:ciel"],
  "町の男たちと折れた柱を": ["person:yuma", "dream-person:ciel", "dossier:cipher"],
  "坂の途中のフランス料理店": ["dossier:cipher", "person:yuma", "dream-person:ciel"],
  "妹を抱き上げたとき": ["dossier:cipher", "person:yuma"],
  "家族の話を聞いた今も": ["dossier:cipher", "person:yuma", "dream-person:ciel"],
  "天守閣の梁の上から": ["dossier:cipher", "person:yuma"],
  "ソネットと向き合う間": ["person:yuma", "dossier:cipher"],
  "ようやく名前で呼べた": ["person:yuma", "dossier:cipher"],
  "スカーズ本部でカロンの刃": ["person:yuma", "dossier:cipher"],
  "仮面ライダーエデンに変身したイデア": ["person:yuma", "dream-person:machiavel"],
  "ソネットが変身したギラファ": ["person:yuma", "dream-person:ciel", "dossier:cipher"],
  "『インバース』と現世を自分の魂で": ["person:yuma", "dream-person:ciel", "dossier:cipher"],
  "背中へ迫るギラファ": ["dossier:cipher"],
  "『開扉』――EDEN": ["dream-person:machiavel", "person:yuma"],
  "黒い扉の先の白い研究室で": ["person:yuma"],
  "南極で、自分の右手の位置": ["person:yuma", "dossier:cipher"],
  "最初に斬った通信手": ["person:yuma", "dossier:cipher", "dream-person:ciel"],
  "リュシアンは凍える青年に": ["dossier:cipher"],
  "青年が碧栄の第三班": ["person:yuma", "dossier:cipher"],
  "ロザの手首へ伸びた腕": ["person:yuma", "dream-person:ciel"],
  "補給室を訪れたオパス": ["dossier:cipher", "dossier:lejas", "dossier:opus"],
  "ソネットが焼成炉の予熱": ["person:yuma", "dossier:cipher"],
  "第四の“犬”エウレルの声": ["dossier:zeus", "dossier:lejas"],
  "悠真とシエルが変身した『メタ・ウニタス": ["person:yuma", "dream-person:ciel", "dossier:cipher", "dossier:zeus", "dossier:lejas", "dossier:opus"],
  "再びゼウスを呑もうとする兄": ["person:yuma", "dream-person:ciel", "dossier:zeus"],
};

const episodeCasts: Readonly<Record<string, typeof episodeSevenCast>> = {
  "07": episodeSevenCast,
  "08-1": {
    "胸の奥で、シエルがもう歩ける": ["person:yuma", "dream-person:ciel", "dossier:zeus", "dossier:cipher"],
    "焼成炉の主電源が落ちた": ["dossier:cipher", "person:yuma"],
    "今度はシエルが、ロザの被害記録": ["dream-person:ciel", "person:yuma", "dossier:zeus"],
    "レジャスとオパスが去った直後": ["person:rex", "person:reemu"],
    "ゼウスが開示した『原初の記録』": ["dossier:zeus"],
    "南極の出口を閉ざしたアルケオン": ["person:rex", "person:yuma", "dream-person:ciel", "dossier:zeus"],
    "レックスを倒したことを手土産に": ["person:rex", "dossier:opus"],
    "オパスが消される寸前": ["person:rex", "dossier:lejas", "dossier:opus"],
  },
};

export const WORLD_MAP_EDGES: readonly MapEdge[] = [
  ...DREAM_MAP_APPEARANCES.flatMap((c) => [
    ...c.people.map((id) => ({
      from: `dream-person:${id}`,
      to: `dream-chapter:${c.no}`,
      label: "章に登場",
      evidence: `/dream-chapter#dream-case-${c.no}`,
    })),
    ...c.organizations.map((id) => ({
      from: `dream-organization:${id}`,
      to: `dream-chapter:${c.no}`,
      label: "章に登場",
      evidence: `/dream-chapter#dream-case-${c.no}`,
    })),
    ...c.dolminence.map((id) => ({
      from: `dream-dolminence:${id}`,
      to: `dream-chapter:${c.no}`,
      label: "章に登場",
      evidence: `/dream-chapter#dream-case-${c.no}`,
    })),
  ]),
  ...DREAM_DOLMINENCE.map((d) => ({
    from: `dream-dolminence:${d.id}`,
    to: "dream-organization:dolminence",
    label: d.id === "lupin" ? "旧所属" : "陣営",
    evidence: `/dream-chapter#dream-dolminence-${d.id}`,
  })),
  // Exact equality with the structured affiliation field, never prose inference.
  ...DREAM_CAST_ROSTER.flatMap((p) =>
    DREAM_FACTIONS.filter((f) => f.name === p.affiliation).map((f) => ({
      from: `dream-person:${p.id}`,
      to: `dream-organization:${f.id}`,
      label: "所属",
      evidence: `/dream-chapter#dream-roster-${p.id}`,
    })),
  ),
  ...CHRONOLOGY_BRIDGE_EDGES,
  ...WORLD_CAST_ROSTER.filter((p) => p.role.startsWith("六詠")).map((p) => ({
    from: `person:${p.id}`,
    to: "organization:rikuei",
    label: "六詠",
    evidence: `/world#wa-person-${p.id}`,
  })),
  ...FORM_ARCHIVE_FORMS.filter((f) => publicName(f.name)).map((f) => ({
    from: `person:${f.archive === "saga" ? "yuma" : "bell"}`,
    to: `form:${f.archive}:${f.id}`,
    label: "変身者",
    evidence: `/form-archive?archive=${f.archive}&form=${encodeURIComponent(f.id)}`,
  })),
  ...WORLD_EPISODE_NOTES.flatMap((c) =>
    c.synopsis.flatMap((text, i) => {
      const to = `event:${c.no}:${i}`;
      const evidence = `/world#${worldEpisodeEventId(c.no, i)}`;
      return [
        {
          from: `chapter:${c.no}`,
          to,
          label: "記録に収録",
          evidence,
        },
        ...(to === "event:06:10"
          ? EP06_SCENE_11_MENTIONS.filter(({ quote }) => text.includes(quote)).map(({ from }) => ({
              from,
              to,
              label: "本文で言及",
              evidence,
            }))
          : []),
        ...(episodeCasts[c.no]
          ? Object.entries(episodeCasts[c.no])
              .filter(([opening]) => text.startsWith(opening))
              .flatMap(([, cast]) => cast.map((from) => ({ from, to, label: "場面に登場", evidence })))
          : WORLD_CAST_ROSTER.filter((p) => publicName(p.name) && text.includes(p.name)).map((p) => ({
              from: `person:${p.id}`,
              to,
              label: "記録に登場",
              evidence,
            }))),
        ...WORLD_BRIEF.filter((p) => text.includes(p.name)).map((p) => ({
          from: `organization:${p.id}`,
          to,
          label: "記録に登場",
          evidence,
        })),
      ];
    }),
  ),
];

export function mapNeighbors(id: string) {
  return new Set(
    WORLD_MAP_EDGES.flatMap((e) => (e.from === id ? [e.to] : e.to === id ? [e.from] : [])),
  );
}
const mapSearchText = new WeakMap<MapNode, string>();
function searchableNodeText(node: MapNode) {
  const cached = mapSearchText.get(node);
  if (cached !== undefined) return cached;
  // Search-only: these public names belong to the existing Cipher dossier.
  // Do not create another person or infer appearances from an alias.
  const names = node.id === "dossier:cipher" ? CIPHER_CIVILIAN_ALIASES.join(" ") : "";
  const text = `${node.title} ${node.subtitle} ${node.motto ?? ""} ${node.excerpt ?? ""} ${node.dossierTitle ?? ""} ${names}`
    .normalize("NFKC")
    .toLocaleLowerCase("ja");
  mapSearchText.set(node, text);
  return text;
}

export function filterMapNodes(query: string, kind: string) {
  // A fixed locale: the server's and the reader's default locales differ, and
  // a Turkish or Lithuanian one lowers "I" differently, so the hydrated list
  // would not match the server's.
  const terms = recordQueryWords(query);
  return WORLD_MAP_NODES.filter((node) => {
    if (kind !== "all" && node.kind !== kind) return false;
    if (terms.length === 0) return true;
    return terms.every(({ text, reference }) => {
      if (!reference) return searchableNodeText(node).includes(text);
      if (reference.kind === "case") return node.id === `dream-chapter:${reference.no}`;
      if (!node.id.startsWith("chapter:") && !node.id.startsWith("event:")) return false;
      return matchesEpisodeNumber(reference.no, node.id.split(":")[1]);
    });
  });
}
export { clipMapQuery };
export { readMapQuery } from "./world-map-search.ts";
export function validateMapSearch(search: Record<string, unknown>) {
  // Resolve a dossier at this route boundary, so shared navigation never imports
  // the graph's story datasets into every dossier bundle.
  if (typeof search.source === "string" && typeof search.node !== "string") {
    const href = worldMapHrefForDossier(search.source);
    if (href) {
      const params = new URL(href, "https://deception.invalid").searchParams;
      search = { ...search, ...Object.fromEntries(params) };
    }
  }
  return {
    q: typeof search.q === "string" ? clipMapQuery(search.q) : "",
    kind:
      typeof search.kind === "string" && Object.hasOwn(MAP_KINDS, search.kind)
        ? (search.kind as MapKind)
        : ("all" as const),
    node:
      typeof search.node === "string" && WORLD_MAP_NODES.some((n) => n.id === search.node)
        ? search.node
        : "person:yuma",
  };
}

/** Resolve only exact canonical dossier paths. Multiple people share Leddic's
 * dossier; search the shared title there instead of silently choosing one person. */
export function worldMapHrefForDossier(path: string): string | undefined {
  const requested = path.split(/[?#]/)[0].replace(/\/$/, "");
  const clean = DOSSIER_PERSON_ALIASES[requested] ?? requested;
  const roster = WORLD_CAST_ROSTER.filter((p) => p.to === clean);
  if (roster.length > 1) {
    const title = sharedDossierTitles.get(clean);
    return title ? `/world-map?kind=person&q=${encodeURIComponent(title)}` : "/world-map?kind=person";
  }
  if (roster.length === 1) return `/world-map?node=${encodeURIComponent(`person:${roster[0].id}`)}`;
  const dossier = extraDossiers.find((p) => p.path === clean);
  return dossier ? `/world-map?node=${encodeURIComponent(`dossier:${dossier.id}`)}` : undefined;
}
export function worldMapLabHref(id: string): string | undefined {
  const ids = ["rexonance", "far-from", "illusionculum", "meta-unitas"];
  const form = ids.find((f) => id === `form:saga:${f}`);
  return form ? `/transformation-lab?rider=${form}` : undefined;
}
export function worldMapEpisodeHref(id: string): string | undefined {
  const match = /^(?:chapter|event):(\d{2}(?:-\d+)?)(?::\d+)?$/.exec(id);
  const no = match ? match[1] : isEpisodePageNo(id) ? id : undefined;
  return no && isEpisodePageNo(no) ? `/world/ep/${no}` : undefined;
}

export type ChronoPreset = {
  id: string;
  order: string;
  label: string;
  eraId: string;
  node: string;
  accent: TimelineEra["accent"];
};

export type TimelineFront = {
  id: string;
  label: string;
  stage: string;
  summary: string;
  sourceHref: string;
  episodeHref?: string;
  nodeIds: readonly string[];
};

export type TimelineEra = {
  id: string;
  order: string;
  kicker: string;
  period: string;
  title: string;
  summary: string;
  sourceHref: string;
  sourceLabel: string;
  episodeHref?: string;
  accent: "myth" | "war" | "dream" | "interlude" | "main" | "arrival" | "continuation";
  nodeIds: readonly string[];
  fronts?: readonly TimelineFront[];
};

const epEventIds = (no: string, start = 0, end?: number) => {
  const ep = WORLD_EPISODE_NOTES.find((item) => item.no === no);
  if (!ep) return [];
  return ep.synopsis
    .map((_, index) => `event:${no}:${index}`)
    .slice(start, end ?? ep.synopsis.length);
};

const ep5Has20261206Canon =
  (WORLD_EPISODE_NOTES.find((item) => item.no === "05")?.synopsis.length ?? 0) >= 27;

const latestPublishedEpisode = EPISODE_ROUTE_META.at(-1)?.no;
const continuationEpisodes = WORLD_EPISODE_NOTES.slice(5).map((episode, index) => {
  const latest = episode.no === latestPublishedEpisode;
  return {
    episode,
    latest,
    order: String(index + 7).padStart(2, "0"),
    label: `${latest ? "最新 " : ""}EP${episode.no.replace(/^0/, "")}『${episode.title}』`,
  };
});

export const WORLD_MAP_CHRONO_PRESETS: readonly ChronoPreset[] = [
  {
    id: "preset-myth",
    order: "01",
    label: "神話・イサク",
    eraId: "era-myth-isaku",
    node: "person:rex",
    accent: "myth",
  },
  {
    id: "preset-sol",
    order: "02",
    label: "大戦・ソル",
    eraId: "era-great-war-sol",
    node: "organization:realms",
    accent: "war",
  },
  {
    id: "preset-dream",
    order: "03",
    label: "1年前・Case 6",
    eraId: "era-dream-saku",
    node: "dream-chapter:6",
    accent: "dream",
  },
  {
    id: "preset-azato",
    order: "04",
    label: "空白・アザト",
    eraId: "era-blank-azato",
    node: "person:azato",
    accent: "interlude",
  },
  {
    id: "preset-ep1-4",
    order: "05",
    label: "本編 EP1–4",
    eraId: "era-main-ep1-ep4",
    node: "chapter:01",
    accent: "main",
  },
  {
    id: "preset-ep5",
    order: "06",
    label: "EP5『来訪』",
    eraId: "era-main-ep5-arrival",
    node: "chapter:05",
    accent: "arrival",
  },
  ...continuationEpisodes
    .filter(({ episode }) => isEpisodePageNo(episode.no))
    .map(({ episode, order, label }): ChronoPreset => ({
      id: `preset-ep-${episode.no}`,
      order,
      label,
      eraId: `era-main-ep-${episode.no}`,
      node: `chapter:${episode.no}`,
      accent: "continuation",
    })),
];

export const WORLD_MAP_TIMELINE_ERAS: readonly TimelineEra[] = [
  {
    id: "era-myth-isaku",
    order: "ERA 01",
    kicker: "MYTHOS / GENESIS OF ISAKU",
    period: "神話・創世期",
    title: "神話・『イサク』創世＆五頭の犬",
    summary:
      "世界を捕食して存続する界外生命体“五頭の犬”と旧六詠の衝突。レックス・ロワは元来の地球を原型に、犬へ差し出すための分岐世界『イサク（ブランチプライム）』を創世した。やがて星々を喰らってきた『第五の犬』（本来のシエル）が降下し、居合わせた十九歳の青年・月城悠真を喰らってその肉体と名を得る。",
    sourceHref: "/world#world-column-05",
    sourceLabel: "コラム05「“犬”と“イサク”の謎」を読む",
    accent: "myth",
    nodeIds: [
      "person:rex",
      "organization:rikuei",
      "dossier:zeus",
      "dossier:dante",
      "person:yuma",
      "event:03:5",
      "event:05:9",
      "event:05:14",
    ],
  },
  {
    id: "era-great-war-sol",
    order: "ERA 02",
    kicker: "OLD WAR / SOL ALAIN & ANTI-AUTHORITY",
    period: "旧大戦・創設史",
    title: "大戦・ソル",
    summary:
      "『REALMS』創設者にして元総責任者兼元帥ソル・アレインの時代。ハイクに対管理権限の技術を作らせた「ソルの罪」は後のSCARSや反管理権限装備へ影を落とす。ソルの死後、長男テラが地上権、長女ルナが月影権を継いでアレイン家を共同統括し、末弟ベルがレルムズドライバー唯一の完全適合者となった。",
    sourceHref: "/world#wa-event-03-09",
    sourceLabel: "EP3 記録09（ソルの罪と対管理権限）を読む",
    accent: "war",
    nodeIds: [
      "organization:realms",
      "person:terra",
      "person:luna",
      "person:bell",
      "dossier:cipher",
      "dossier:dante",
      "event:03:8",
      "event:04:4",
    ],
  },
  {
    id: "era-dream-saku",
    order: "ERA 03",
    kicker: "1 YEAR PRIOR / RESIST DESPAIR.",
    period: "本編1年前",
    title: "ドリームチャプター Case 0〜6『Resist Despair.』",
    summary:
      "本編の約1年前。廃墟の碧栄から『幻想郷の夢』へ踏み込んだシエル・東風谷慶弥・怪作は、ベルベットルームのヴァルトマンや幻想郷の住人たちと結びながらドルミネンスおよび縫妖師と激突する。拒絶の悪夢マキャベルと融和してディルクルムサーガへ至ったシエルたちは、奪われた夢主・怪作を奪還すべく決戦『Take back the SAKU.』へ挑む。サヨは培養ポッドから怪作を救い出すが、最深部での戦いは怪作自身の悪夢を呼び覚ます。怪作がノクスとなってクロクたちに抗う一方、シエルはワンとの決着をつけ、本部最奥へ向かう。永遠亭と博麗神社の戦いが終わり、怪作はゲムデウスクロノスを破る。人里に戻った一行の前に、本物のゼロが降り立つ。",
    sourceHref: "/dream-chapter#dream-case-6",
    sourceLabel: "ドリームチャプター CASE 6「零れる」を読む",
    accent: "dream",
    nodeIds: [
      ...DREAM_CHAPTERS.map((c) => `dream-chapter:${c.no}`),
      "dream-person:ciel",
      "form:saga:diluculum",
      "dream-person:keiya",
      "dream-person:kaisaku",
      "dream-person:yuka",
      "dream-person:waldmann",
      "dream-person:machiavel",
      "dream-person:reimu",
      "dream-person:yukari",
      "dream-person:sanae",
      "dream-person:nagamori",
      "dream-person:kugawara",
      ...expandedCase5Witnesses.map((id) => `dream-person:${id}`),
      "dream-dolminence:lupin",
      "dream-dolminence:lord-knight",
      "dream-dolminence:lord-chaos",
      "dream-dolminence:dread",
      "dream-organization:dolminence",
      "dream-organization:hoyoshi",
      "dream-organization:nagamori-gumi",
    ],
    fronts: DREAM_CHAPTERS.map((c) => ({
      id: `dream-case-${c.no}`,
      label: `CASE ${c.no}「${c.title}」`,
      stage:
        c.no === "0"
          ? "碧栄・ベルベットルーム・人里"
          : c.no === "5"
            ? "幻想郷全域・ドルミネンス本部"
            : c.no === "6" ? "ドルミネンス本部・人里・命蓮寺・博麗神社・永遠亭" : "幻想郷",
      summary:
        c.no === "5"
          ? "サードアイ授与と十二神将・悪夢軍勢の一斉降下。人里の万津莫（ゼッツ オルデルム）、命蓮寺の音澄宙（マイス）、永遠亭・博麗神社の死闘と並行し、本部ではシエルがアグノストゴアナイトメアを宿すロードナイトと激突、最深部では慶弥・夕夏・サヨがクロク（クロノス）の時間停止に立ち向かう。サヨが培養ポッドを破り、怪作を救い出す。"
          : c.no === "6"
            ? "十二神将が倒れ、ワンを破ったシエルは本部最奥へ向かう。永遠亭では流壱と狗瓦がそれぞれの戦いを終えた。博麗神社では三人の連携で最後の核が露わになり、霊夢と魔理沙が如月を討つ。最深部で怪作はノクスとしてゲムデウスクロノスを撃破。怪作が大鎌を弾いた隙に、慶弥の拳がロードケイオスのベルトを砕いた。人里で伴蔵をかばった永守が倒れ、本物のゼロがニヒルに変身する。仲間の声で莫の記憶が繋がり、ジークが駆けつけた。赤い月を背に、怪作はノクス アルカナイトシャドウの一撃でニヒルを破る。"
            : `ドリームチャプター 第${c.no}幕の公開記録と登場人物の接続。`,
      sourceHref: `/dream-chapter#dream-case-${c.no}`,
      nodeIds: [
        `dream-chapter:${c.no}`,
        ...(DREAM_MAP_APPEARANCES.find((a) => a.no === c.no)?.people.map(
          (id) => `dream-person:${id}`,
        ) ?? []),
        ...(DREAM_MAP_APPEARANCES.find((a) => a.no === c.no)?.dolminence.map(
          (id) => `dream-dolminence:${id}`,
        ) ?? []),
      ],
    })),
  },
  {
    id: "era-blank-azato",
    order: "ERA 04",
    kicker: "INTERLUDE / AZATO INCIDENT & VINCULUM",
    period: "空白期間（本編開始前）",
    title: "空白期間：アザト事変＆ヴィンクルム覚醒",
    summary:
      "アルフィクトとローアの子・アザトが独断でサーガの世界の実行権を掌握し、碧栄の一部を壊滅させる不祥事を引き起こす。悠真は『仮面ライダーヴィンクルムサーガ』へ覚醒してアザトを討ち果たすが、本編開始前に本物のベル・アレインが悠真の手にかかり死亡。撃破直後の位相境界に経路不明の観測が走り、脚本消失と六詠介入の発端となった。",
    sourceHref: "/world#wa-person-azato",
    sourceLabel: "アザトの人物記録を読む",
    accent: "interlude",
    nodeIds: [
      "person:azato",
      "person:yuma",
      "form:saga:vinculum",
      "form:saga:last-vinculum",
      "person:bell",
      "person:roa",
      "person:rex",
      "organization:kanri",
      "organization:code",
      "event:02:0",
      "event:03:3",
      "event:03:4",
    ],
  },
  {
    id: "era-main-ep1-ep4",
    order: "ERA 05",
    kicker: "MAIN STORY / EPISODE 01–04",
    period: "本編 EP1〜EP4",
    title: "本編EP1〜EP4：六詠介入・レルムズ動乱・天守閣決戦",
    summary:
      "荒廃した碧栄での偽りのベルとの再会と六詠第六位リームー（フリート）の襲来（EP1）、フランス本部でのレルムレジェンズ覚醒と兄テラの死（EP2）、六詠第三位シュザと夜明護尊による天守閣拉致および赤い海への退避（EP3）、そしてヴァルグによるCODE北米本部壊滅の裏で繰り広げられたルーラー討伐・ダンテ乱入と赤い波動の消失（EP4）。",
    sourceHref: "/world#wa-episode-01",
    sourceLabel: "本編 EP1〜EP4 記録を読む",
    episodeHref: worldMapEpisodeHref("chapter:01"),
    accent: "main",
    nodeIds: [
      "chapter:01",
      "chapter:02",
      "chapter:03",
      "chapter:04",
      "person:yuma",
      "person:bell",
      "person:roa",
      "person:reemu",
      "person:shuza",
      "person:yoake",
      "person:mamoru",
      "person:james",
      "person:chigiri",
      "person:hanabi",
      "person:luna",
      "person:terra",
      "dossier:dante",
      "form:realm:legends",
    ],
    fronts: WORLD_EPISODE_NOTES.filter((ep) => ["01", "02", "03", "04"].includes(ep.no)).map(
      (ep) => ({
        id: `main-ep-${ep.no}`,
        label: `EP${ep.no}「${ep.title}」`,
        stage: ep.stage,
        summary: ep.synopsis[0] ?? "",
        sourceHref: `/world#wa-episode-${ep.no}`,
        episodeHref: worldMapEpisodeHref(`chapter:${ep.no}`),
        nodeIds: [`chapter:${ep.no}`, ...epEventIds(ep.no)],
      }),
    ),
  },
  {
    id: "era-main-ep5-arrival",
    order: "ERA 06",
    kicker: "EPISODE 05 — ALL FRONTS",
    period: "EP5『来訪』",
    title: "EP5『来訪』全戦線",
    summary:
      "アラスカで敗れ、管理人ローアを失った一行は、英国支部からストーンヘンジへ戦いの場を移す。ジェームズ、慶弥、真守、千桐、華火の5人はヴァルグを追い詰めるが、ヴァルグは『イサクのマスターピース』を喰らい、満腹になる。地球が凍り始め、5人は『亡界』と『滅界』に追い込まれた。一方、内なる海の『死者の研究室』では、悠真とシエルが和解し、緑の炎『再定義』でフェイブルを救う。二人の『ヴィンクルム』が本物のベルの形見『ステラコア』と共鳴し、『レクソナンスコア』が誕生。仮面ライダーレクソナンスサーガに変身した悠真が、次元隔壁を越えて仲間のもとへ向かう。",
    sourceHref: "/world#wa-episode-05",
    sourceLabel: "EP5「来訪」記録を読む",
    episodeHref: worldMapEpisodeHref("chapter:05"),
    accent: "arrival",
    nodeIds: [
      "chapter:05",
      "person:yuma",
      "form:saga:rexonance",
      "person:james",
      "person:yoake",
      "person:mamoru",
      "person:chigiri",
      "person:hanabi",
      "dossier:dante",
      "person:roa",
      "person:bell",
      "organization:code",
    ],
    fronts: [
      {
        id: "ep5-front-red-sea",
        label: "戦線01｜天守閣撤退・赤い海＆南極SCARS拠点",
        stage: "天守閣・城門の水堀・悠真の夢・南極SCARS",
        summary:
          "水堀で倒れたジェームズを救出し赤い海へ帰還。南極SCARSではリュシアンが『暫定“犬”』の出現を記録し、赤い海では偽りのベルが液状化して消滅、レスター支部長のエニグマ救難信号を受けロシア支部へ出撃する。",
        sourceHref: "/world#wa-event-05-01",
        episodeHref: worldMapEpisodeHref("chapter:05"),
        nodeIds: [...epEventIds("05", 0, 6), "dossier:cipher"],
      },
      {
        id: "ep5-front-alaska",
        label: "戦線02｜ロシア支部・アラスカの森＆ローア消滅",
        stage: "CODEロシア支部・アラスカの森・赤い海",
        summary:
          "赤い星雲の下で第二の“犬”ヴァルグと遭遇。三重の『原圧』と第五の犬の記憶喚起に追い詰められた一行をフェイブルが退避させ、仲間を守り抜いたローアが白いシルクハットを遺して消滅する。",
        sourceHref: "/world#wa-event-05-07",
        episodeHref: worldMapEpisodeHref("chapter:05"),
        nodeIds: [...epEventIds("05", 6, 11), "person:roa"],
      },
      {
        id: "ep5-front-stonehenge",
        label: "戦線03｜英国支部〜ストーンヘンジ転移決戦・地球凍結＆零距離の死闘",
        stage: "CODE英国支部・ストーンヘンジ",
        summary:
          "リュシアン不在のまま、ジェームズ、慶弥、真守、千桐、華火の5人は英国支部地下からストーンヘンジへ転移する。ヴァルグは拘束された右腕を引きちぎり、『イサクのマスターピース』を喰らった。保温の現実改変が解け、このままでは約三日で地球が凍りつく。真守は『亡界』を盗み取ってジェームズを救い、千桐は『滅界』の断絶帯へ突っ込みかけた華火を受け止めた。過負荷で感電した真守を今度はジェームズが空中で抱き留めるが、『レムウイング』は凍りついて砕ける。最後の氷床に集まった5人に、五条の『滅界』が迫る。",
        sourceHref: ep5Has20261206Canon ? "/world#wa-event-05-19" : "/world#wa-event-05-12",
        episodeHref: worldMapEpisodeHref("chapter:05"),
        nodeIds: [
          "person:james",
          "person:yoake",
          "person:mamoru",
          "person:chigiri",
          "person:hanabi",
          "dossier:dante",
          "event:05:11",
          "event:05:17",
          ...(ep5Has20261206Canon ? epEventIds("05", 18, 22) : []),
        ],
      },
      {
        id: "ep5-front-dead-lab",
        label: "戦線04｜内なる海『死者の研究室』・ステラコア超共鳴＆レクソナンスサーガ顕現",
        stage: "内なる海・死者の研究室",
        summary:
          "内なる海の『死者の研究室』で悠真とシエルが和解し、シエルは緑の炎『再定義』でフェイブルを救った。ローアが『受け口』を刻んだ『レジェンズエッジ』の柄を組み込んでも、『エクスサーガドライバー』は『終焉』の力だけでは起動しない。悠真は怪作との絆を借りて動かすことを拒む。フェイブル、ハイク、マキャベルと共に改修を重ねた末、本物のベルの形見『ステラコア』を介して悠真とシエルの二つの『ヴィンクルム』が共鳴した。『レクソナンスコア』が生まれ、悠真は仮面ライダーレクソナンスサーガへ初めて変身する。",
        sourceHref: "/ex-saga-driver",
        episodeHref: worldMapEpisodeHref("chapter:05"),
        nodeIds: [
          "person:yuma",
          "dream-person:ciel",
          "dream-person:kaisaku",
          "person:bell",
          "person:roa",
          "form:saga:vinculum",
          "form:saga:rexonance",
          ...epEventIds("05", 12, 17),
          ...(ep5Has20261206Canon ? epEventIds("05", 22, 27) : []),
        ],
      },
    ],
  },
  ...continuationEpisodes.map(
    ({ episode: ep, latest, order, label }): TimelineEra => ({
      id: `era-main-ep-${ep.no}`,
      order: `ERA ${order}`,
      kicker: `${latest ? "LATEST" : "CONTINUATION"} / EPISODE ${ep.no} "${ep.title}"`,
      period: label,
      title: `${latest ? "" : "続章 "}${label}：${ep.stage}`,
      summary: ep.no === "07"
        ? "光の間でレックスがレジャスとオパスの離反に遭う。潮見坂で第三の“犬”アガサから町を守ったリュシアンは、妹ニナの声がシエルの中に残っていないかと尋ね、ソネットに挑む悠真に右手を差し出す。ローアを撃ったことを詫びて協力を申し出た彼は、南極でサイファー ラグナロクに変身し、碧栄の追跡部隊の一人を現世に連れ戻す。『開扉』EDENでは、悠真とシエルが五代目ゼウスを棺から解き放ち、シエルは兄エウレルを見送った。"
        : ep.no === "08-1"
          ? "リュシアンが誰の魂も削らずに境界を断ち、青年は久我が最期を迎えた場所を知る。リームーの報告で、レックス・ロワと第一の“犬”アルケオンが同じ存在だと判明した。二つの地球に残る、署名のない事前承認。群れの飢えを抑える蓄えが尽きるまでに、悠真とシエルは双方を生かす道を探す。"
          : (ep.synopsis[0] ?? ""),
      sourceHref: `/world#wa-episode-${ep.no}`,
      sourceLabel: `EP${ep.no}「${ep.title}」全${ep.synopsis.length}記録を読む`,
      episodeHref: worldMapEpisodeHref(`chapter:${ep.no}`),
      accent: "continuation",
      nodeIds: [
        `chapter:${ep.no}`,
        "person:yuma",
        ...(ep.no === "08-1"
          ? ["person:rex", "person:reemu", "dream-person:ciel", "dossier:cipher", "dossier:zeus", "dossier:lejas", "dossier:opus"]
          : ep.no === "07"
            ? ["person:mamoru", "person:james", "dossier:cipher", "dream-person:ciel", "dossier:zeus"]
            : ["form:saga:rexonance"]),
        ...epEventIds(ep.no),
      ],
    }),
  ),
];

export function filterMapTimelineEras(
  query: string,
  kind: MapKind | "all",
  matchingNodes: readonly MapNode[],
) {
  const filtering = Boolean(query.trim()) || kind !== "all";
  const terms = kind === "all" ? recordQueryWords(query) : [];
  // Story references must still match the numbered records attached to the era.
  const matchEraText = terms.length > 0 && terms.every(({ reference }) => !reference);
  const byId = new Map(matchingNodes.map((node) => [node.id, node]));
  const resolveNodes = (ids: readonly string[]) => {
    const nodes: MapNode[] = [];
    for (const id of new Set(ids)) {
      const node = byId.get(id);
      if (node) nodes.push(node);
    }
    return nodes;
  };

  return WORLD_MAP_TIMELINE_ERAS.flatMap((era) => {
    const nodes = resolveNodes(era.nodeIds);
    const fronts = era.fronts
      ?.map((front) => ({ ...front, nodes: resolveNodes(front.nodeIds) }))
      .filter((front) => !filtering || front.nodes.length > 0);
    if (!filtering || nodes.length > 0 || (fronts?.length ?? 0) > 0)
      return [{ ...era, nodes, fronts }];
    if (matchEraText) {
      const text = `${era.period} ${era.title} ${era.summary} ${era.kicker}`
        .normalize("NFKC")
        .toLocaleLowerCase("ja");
      if (terms.every((term) => text.includes(term.text))) return [{ ...era, nodes, fronts }];
    }
    return [];
  });
}
