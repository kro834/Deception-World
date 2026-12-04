import {
  WORLD_BRIEF,
  WORLD_CAST_ROSTER,
  WORLD_EPISODE_NOTES,
  worldEpisodeEventId,
} from "../components/world/world-annex-data.ts";
import { FORM_ARCHIVE_FORMS } from "../components/search/form-archive-index.ts";

import { LIBRARY_ENTRIES } from "./library-data.ts";
import { DREAM_CHAPTERS } from "./dream-chapter-index.ts";
import {
  DREAM_CAST_ROSTER,
  DREAM_CHARACTERS,
  DREAM_FACTIONS,
} from "../components/dream-chapter/dream-chapter-data.ts";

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
  ...DREAM_FACTIONS.map((f) => ({
    id: `dream-organization:${f.id}`,
    title: f.name,
    kind: "organization" as const,
    subtitle: "夢の章 / 組織",
    href: `/dream-chapter#dream-faction-${f.id}`,
  })),
  ...DREAM_CHAPTERS.map((c) => ({
    id: `dream-chapter:${c.no}`,
    title: `CASE ${c.no} / ${c.title}`,
    kind: "chapter" as const,
    subtitle: "夢の章",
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
// Reviewed against DREAM_CASES: shortened spoken names are not matched across
// arbitrary prose. This small explicit table records only witnessed appearances.
export const DREAM_MAP_APPEARANCES = [
  { no: "0", people: ["ciel", "keiya", "kaisaku"] },
  { no: "1", people: ["ciel", "keiya", "kaisaku", "dynamite", "nagamori"] },
  { no: "2", people: ["ciel", "keiya", "kaisaku", "aya"] },
  { no: "3", people: ["ciel", "keiya", "kaisaku"] },
  { no: "4", people: ["ciel", "kaisaku"] },
  { no: "5", people: ["ciel", "keiya", "kaisaku"] },
] as const;
export const WORLD_MAP_EDGES: readonly MapEdge[] = [
  ...DREAM_MAP_APPEARANCES.flatMap((c) =>
    c.people.map((id) => ({
      from: `dream-person:${id}`,
      to: `dream-chapter:${c.no}`,
      label: "章に登場",
      evidence: `/dream-chapter#dream-case-${c.no}`,
    })),
  ),
  // Exact equality with the structured affiliation field, never prose inference.
  ...DREAM_CAST_ROSTER.flatMap((p) =>
    DREAM_FACTIONS.filter((f) => f.name === p.affiliation).map((f) => ({
      from: `dream-person:${p.id}`,
      to: `dream-organization:${f.id}`,
      label: "所属",
      evidence: `/dream-chapter#dream-roster-${p.id}`,
    })),
  ),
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
        ...WORLD_CAST_ROSTER.filter((p) => publicName(p.name) && text.includes(p.name)).map((p) => ({
          from: `person:${p.id}`,
          to,
          label: "記録に登場",
          evidence,
        })),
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
export function filterMapNodes(query: string, kind: string) {
  // A fixed locale: the server's and the reader's default locales differ, and
  // a Turkish or Lithuanian one lowers "I" differently, so the hydrated list
  // would not match the server's.
  const terms = query.normalize("NFKC").toLocaleLowerCase("ja").trim().split(/\s+/).filter(Boolean);
  return WORLD_MAP_NODES.filter((node) => {
    if (kind !== "all" && node.kind !== kind) return false;
    if (terms.length === 0) return true;
    const record = `${node.title} ${node.subtitle} ${node.excerpt ?? ""} ${node.dossierTitle ?? ""}`
      .normalize("NFKC")
      .toLocaleLowerCase("ja");
    return terms.every((term) => record.includes(term));
  });
}
/** The first 120 UTF-16 units, without splitting a surrogate pair (a lone
 * half is written back to the URL as U+FFFD and then matches nothing). */
export function clipMapQuery(value: string) {
  const clipped = value.slice(0, 120);
  return /[\uD800-\uDBFF]$/.test(clipped) ? clipped.slice(0, -1) : clipped;
}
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
