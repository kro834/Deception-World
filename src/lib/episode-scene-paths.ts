import { isEpisodePageNo } from "./episode-route-meta.ts";

export function worldEpisodeSceneId(index: number) {
  return `ep-scene-${String(index + 1).padStart(2, "0")}`;
}

export function dreamEpisodeParagraphId(no: string, index: number) {
  return `dream-case-${no}-paragraph-${index + 1}`;
}

export function isWorldEpisodePath(pathname: string) {
  const no = /^\/world\/ep\/(\d{2})$/.exec(pathname)?.[1];
  return no !== undefined && isEpisodePageNo(no);
}

export function isWorldEpisodeSceneId(hash: string) {
  return /^ep-scene-(?:0[1-9]|[1-9]\d+)$/.test(hash);
}

export type EpisodeSceneOrigin = { pathname: string; hash: string };
type SceneDestination = { pathname: string; hash: string; node?: string };

export type EpisodeSceneJourney = {
  origin: EpisodeSceneOrigin;
  destination: SceneDestination;
  sourceIndex: number;
  sourceHasSceneHash: boolean;
};

declare module "@tanstack/history" {
  interface HistoryState {
    episodeSceneJourney?: EpisodeSceneJourney;
    episodeSceneFocus?: boolean;
  }
}

export function readEpisodeSceneJourney(location: {
  pathname: string;
  hash?: string;
  search?: Record<string, unknown>;
  state?: unknown;
}): EpisodeSceneJourney | undefined {
  const state = location.state as
    { episodeSceneJourney?: EpisodeSceneJourney; __TSR_index?: number } | undefined;
  const journey = state?.episodeSceneJourney;
  if (
    !journey?.origin ||
    !journey.destination ||
    !Number.isSafeInteger(journey.sourceIndex) ||
    state?.__TSR_index !== journey.sourceIndex + 1 ||
    !isWorldEpisodePath(journey.origin.pathname) ||
    !isWorldEpisodeSceneId(journey.origin.hash) ||
    location.pathname !== journey.destination.pathname ||
    (location.hash ?? "").replace(/^#/, "") !== journey.destination.hash ||
    (journey.destination.node !== undefined && location.search?.node !== journey.destination.node)
  )
    return undefined;
  return journey;
}
