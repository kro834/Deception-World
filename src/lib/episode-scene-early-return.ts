import { defaultParseSearch } from "@tanstack/react-router";
import { EPISODE_SCENE_NATIVE_KEY } from "./episode-scene-early-link.js";
import {
  isWorldEpisodePath,
  isWorldEpisodeSceneId,
  makeEpisodeSceneOrigin,
  type EpisodeSceneJourney,
} from "./episode-scene-paths.ts";

type ReturnJourney = Omit<EpisodeSceneJourney, "sourceIndex"> & { href: string; entry: string };

declare module "@tanstack/history" {
  interface HistoryState {
    episodeSceneDocumentJourney?: ReturnJourney;
  }
}

const MAX_AGE_MS = 120_000;
const MAX_SIZE = 2048;

export function readEpisodeSceneDocumentVisit(
  raw: string | null,
  href: string,
  referrer: string,
  entry: string,
  now = Date.now(),
): ReturnJourney | undefined {
  if (!raw || raw.length > MAX_SIZE || !referrer || !entry) return undefined;
  try {
    const pending = JSON.parse(raw);
    const { created, hash } = pending;
    if (
      typeof hash !== "string" ||
      !isWorldEpisodeSceneId(hash) ||
      !Number.isSafeInteger(created) ||
      now < created ||
      now - created >= MAX_AGE_MS
    )
      return undefined;
    const source = new URL(pending.source);
    const target = new URL(pending.destination);
    source.hash = "";
    if (
      source.href !== referrer ||
      source.origin !== target.origin ||
      target.href !== href ||
      !isWorldEpisodePath(source.pathname)
    )
      return undefined;

    const targetHash = target.hash.slice(1);
    const dossier =
      /^\/(?:riders|managers|characters)\/[a-z0-9-]+$/.test(target.pathname) &&
      (/^(?:dossier-profile|identity-records|character-section-\d{2})$/.test(targetHash) ||
        (target.pathname === "/riders/leddic" && targetHash === "partner-record")) &&
      !target.search;
    const dreamDossier =
      target.pathname === "/dream-chapter" &&
      /^(?:dream-character-ciel|dream-character-keiya)$/.test(targetHash) &&
      !target.search;
    const node = target.searchParams.get("node") ?? undefined;
    const expectedNode = `event:${source.pathname.split("/").at(-1)}:${Number(hash.slice(9)) - 1}`;
    const map =
      target.pathname === "/world-map" &&
      targetHash === "wm-selected-record" &&
      [...target.searchParams.keys()].length === 1 &&
      node === expectedNode;
    if (!dossier && !dreamDossier && !map) return undefined;

    return {
      origin: makeEpisodeSceneOrigin(source.pathname, hash, defaultParseSearch(source.search)),
      destination: { pathname: target.pathname, hash: targetHash, node },
      sourceHasSceneHash: new URL(pending.source).hash === `#${hash}`,
      href,
      entry,
    };
  } catch {
    return undefined;
  }
}

export function claimEpisodeSceneDocumentVisit(environment = window): ReturnJourney | undefined {
  const { href } = environment.location;
  const state = environment.history.state;
  const entry = state?.__TSR_key;
  if (typeof entry !== "string") return undefined;
  const restored = state.episodeSceneDocumentJourney as ReturnJourney | undefined;
  if (restored?.entry === entry && restored.href === href) return restored;
  try {
    const storage = environment.sessionStorage;
    const raw = storage.getItem(EPISODE_SCENE_NATIVE_KEY);
    const visit = readEpisodeSceneDocumentVisit(raw, href, environment.document.referrer, entry);
    // Hydration can still finish in the departing episode. Only the
    // destination's document should consume the pending transfer.
    if (!visit) {
      if (raw && !isWorldEpisodePath(new URL(href).pathname))
        storage.removeItem(EPISODE_SCENE_NATIVE_KEY);
      return undefined;
    }
    storage.removeItem(EPISODE_SCENE_NATIVE_KEY);
    try {
      environment.History.prototype.replaceState.call(
        environment.history,
        { ...state, episodeSceneDocumentJourney: visit },
        "",
      );
    } catch {
      // The current document can still offer the return if history writes fail.
    }
    return visit;
  } catch {
    return undefined;
  }
}
