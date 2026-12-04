// 言葉の覗き穴: where a marked name is read (for the return ring) and the files
// its destination's route cover holds (as the site's own dossier links pass them).
import { documentArt, pathArt } from "@/lib/record-art";
import { RELATED_NAV, RIDER_NAV, RIKUEI_NAV } from "@/components/world/dossier-nav";
import { WORLD_EPISODE_NOTES } from "@/components/world/world-annex-data";
import type { WordPortalTerm } from "@/lib/word-portal-terms";

/** The record a name is read in: the return ring's picture and name. */
export type WordPortalFrom = { art?: string; pos?: string; label: string };

/** The source record of an episode's synopsis. */
export function wordPortalEpisodeFrom(no: string): WordPortalFrom {
  const note = WORLD_EPISODE_NOTES.find((item) => item.no === no);
  const art = documentArt({ id: `world-episode-${no}`, category: "story", to: "/world" }, 0);
  return { art: art.src, pos: art.pos, label: note ? `EP.${no} ${note.title}` : `EP.${no}` };
}

const WORLD_ART = pathArt("/world");
const annex = (label: string): WordPortalFrom => ({
  art: WORLD_ART.src,
  pos: WORLD_ART.pos,
  label,
});
/** The /world registers a name is read in: /world's own picture and the block's own heading. */
export const WORD_PORTAL_ANNEX_FROM = {
  glossary: annex("用語集"),
  brief: annex("世界と組織"),
  locations: annex("舞台"),
  cast: annex("人物一覧"),
} as const;

/** A dossier page a name is read in: its picture and its top bar's own label. */
export function wordPortalDossierFrom(path: string, label: string): WordPortalFrom {
  const art = pathArt(path);
  return { art: art.src, pos: art.pos, label };
}

const NAV_ASSETS = new Map<string, readonly string[]>(
  [...RIKUEI_NAV, ...RIDER_NAV, ...RELATED_NAV]
    .filter((item) => item.href)
    .map((item) => [item.href as string, item.assets]),
);

/**
 * The files the destination's route cover holds: a dossier's as the site's
 * own links pass them; /world's key art for a place or a term; a form's
 * archive thumbnail.
 */
export function wordPortalAssets(term: WordPortalTerm): readonly string[] {
  if (term.kind === "form") return term.thumb ? [term.thumb.src] : [];
  const nav = term.kind === "person" ? NAV_ASSETS.get(term.to) : undefined;
  if (nav?.length) return nav;
  const art = pathArt(term.to).src;
  return art ? [art] : [];
}
