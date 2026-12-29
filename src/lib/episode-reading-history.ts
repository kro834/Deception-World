import { preserveInitialHashScroll } from "./route-initial-hash-scroll.js";

// Ephemeral reading state belongs to one browser history entry, not to every
// visit to an episode. Never put a reader's selections into the shareable URL.
type ReadingPosition = {
  storyOpen: boolean;
  /** A scene still named in the URL after the reader collapsed its story. */
  closedScene?: string;
  galleryIndex: number;
  /** The still this visit's gallery opened on by itself (0 if left out). */
  galleryStart?: number;
  previewIndex: number;
  openReferences?: readonly string[];
  sceneIndexOpen?: boolean;
};

export function createEpisodeReadingHistory(limit = 64) {
  const visits = new Map<string, ReadingPosition & { episode: string }>();
  return {
    save(episode: string, key: string | undefined, position: ReadingPosition) {
      if (!key) return;
      visits.delete(key);
      if (
        !position.storyOpen &&
        !position.closedScene &&
        position.galleryIndex === (position.galleryStart ?? 0) &&
        !position.previewIndex &&
        !position.openReferences?.length &&
        !position.sceneIndexOpen
      )
        return;
      visits.set(key, { episode, ...position });
      if (visits.size > limit) visits.delete(visits.keys().next().value!);
    },
    read(episode: string, key?: string) {
      const saved = key ? visits.get(key) : undefined;
      return saved?.episode === episode ? saved : undefined;
    },
  };
}

export const episodeReadingHistory = createEpisodeReadingHistory();

const EPISODE_RELOAD_KEY = "dw-episode-reload-disclosures-v1";
const DISCLOSURES = "details:is(.ep-story-more, .ep-scene-index, [data-episode-scene-references])";
const disclosureKey = (details: HTMLDetailsElement) =>
  details.dataset.episodeSceneReferences ??
  (details.classList.contains("ep-story-more") ? "story" : "index");

// The shared scroll restore already has the offset. Restore the open panels
// during layout so that offset still points to the same part of the story.
export function watchEpisodeReloadDisclosures(story: HTMLElement, path: string) {
  const currentEntry = () => {
    const { hash, href, pathname } = window.location;
    const key = window.history.state?.__TSR_key;
    if (hash || typeof key !== "string" || pathname.toLowerCase().replace(/\/$/, "") !== path)
      return;
    return { href, key };
  };

  const entry = currentEntry();
  const [navigation] = window.performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
  if (entry && navigation?.type === "reload" && navigation.name === entry.href) {
    try {
      const storage = window.sessionStorage;
      const saved = JSON.parse(storage.getItem(EPISODE_RELOAD_KEY) ?? "null");
      if (saved?.key === entry.key && saved.href === entry.href && Array.isArray(saved.open)) {
        // A later SPA Back has its own snapshot for this same key.
        storage.removeItem(EPISODE_RELOAD_KEY);
        if (!preserveInitialHashScroll()) {
          for (const details of story.querySelectorAll<HTMLDetailsElement>(DISCLOSURES)) {
            if (saved.open.includes(disclosureKey(details))) details.open = true;
          }
        }
      }
    } catch {
      // A blocked or damaged session store leaves the default layout available.
    }
  }

  const save = () => {
    const leaving = currentEntry();
    if (!leaving || !story.isConnected) return;
    const open = Array.from(
      story.querySelectorAll<HTMLDetailsElement>(DISCLOSURES + "[open]"),
      disclosureKey,
    );
    try {
      const storage = window.sessionStorage;
      if (open.length) storage.setItem(EPISODE_RELOAD_KEY, JSON.stringify({ ...leaving, open }));
      else storage.removeItem(EPISODE_RELOAD_KEY);
    } catch {
      // The next document can still load normally.
    }
  };
  window.addEventListener("pagehide", save);
  return () => window.removeEventListener("pagehide", save);
}
