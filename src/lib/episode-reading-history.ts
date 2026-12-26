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
