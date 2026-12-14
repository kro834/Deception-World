import { worldEpisodeSceneId } from "../../lib/episode-scene-paths.ts";
import { WORLD_CAST_ROSTER } from "./world-annex-data.ts";

type SceneDossier = { name: string; to: string; hash: string; aliases?: readonly string[] };

// Only names and shortened spellings used in the published episode synopses.
// LEDDIC opens on 華火. Target 千桐's card, not the shared section starting with 華火.
const storyNames: Record<string, { aliases: readonly string[]; hash?: string }> = {
  yuma: { aliases: ["悠真"] },
  bell: { aliases: ["ベル"] },
  rex: { aliases: ["レックス"] },
  hanabi: { aliases: ["華火"] },
  chigiri: { aliases: ["千桐"], hash: "partner-record" },
  mamoru: { aliases: ["真守"] },
  james: { aliases: ["ジェームズ"] },
  luna: { aliases: ["ルナ"] },
  terra: { aliases: ["テラ"] },
};

const episodeDossiers: readonly SceneDossier[] = [
  ...WORLD_CAST_ROSTER.flatMap(({ id, name, to }) =>
    to && /^\/(?:riders|managers|characters)\//.test(to)
      ? [
          {
            name,
            to,
            hash: storyNames[id]?.hash ?? "dossier-profile",
            aliases: storyNames[id]?.aliases,
          },
        ]
      : [],
  ),
  // Match the name used in the scene, not an inferred counterpart in another record.
  { name: "シエル", to: "/dream-chapter", hash: "dream-character-ciel" },
  {
    name: "東風谷慶弥",
    to: "/dream-chapter",
    hash: "dream-character-keiya",
    aliases: ["慶弥"],
  },
  { name: "ダンテ", to: "/characters/dante", hash: "dossier-profile" },
  { name: "ヴァルグ", to: "/characters/dante", hash: "character-section-04" },
  {
    name: "リュシアン・ヴァレール",
    to: "/riders/cipher",
    hash: "dossier-profile",
    aliases: ["リュシアン"],
  },
];

function firstNameOffset(text: string, { name, aliases = [] }: SceneDossier) {
  let first = Infinity;
  for (const term of [name, ...aliases]) {
    let at = text.indexOf(term);
    while (at >= 0) {
      // Katakana aliases may be the middle of another name (マキャベル).
      const before = text[at - 1] ?? "";
      const after = text[at + term.length] ?? "";
      if (!/^[ァ-ヺー]+$/u.test(term) || !/[ァ-ヺー]/u.test(before + after)) {
        first = Math.min(first, at);
        break;
      }
      at = text.indexOf(term, at + term.length);
    }
  }
  return first;
}

export function episodeSceneDossiers(text: string): readonly SceneDossier[] {
  return episodeDossiers
    .map((dossier) => ({ dossier, at: firstNameOffset(text, dossier) }))
    .filter(({ at }) => Number.isFinite(at))
    .sort((a, b) => a.at - b.at)
    .map(({ dossier }) => dossier);
}

export function episodeScene(no: string, index: number, text: string) {
  return {
    id: worldEpisodeSceneId(index),
    number: index + 1,
    text,
    dossiers: episodeSceneDossiers(text),
    mapNode: `event:${no}:${index}`,
  };
}

export function episodeSceneExcerpt(text: string, limit = 42) {
  const first = text.match(/^.*?[。！？](?![」』])/u)?.[0] ?? text;
  const characters = Array.from(first);
  return characters.length > limit ? `${characters.slice(0, limit).join("")}…` : first;
}
