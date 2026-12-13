// Preview choices belong to one history entry, independently of saved preferences.
const previews = new Map<string, string>();
export function readGalleryStagePreview(entry: string): string | null {
  return previews.get(entry) ?? null;
}
export function rememberGalleryStagePreview(entry: string, id: string | null) {
  if (id === null) previews.delete(entry);
  else previews.set(entry, id);
}
export function resolveGalleryStageArtwork<T extends { id: string }>(
  artworks: readonly T[],
  preview: string | null,
  saved: string | null,
  fallback: T,
): T {
  return (
    artworks.find((artwork) => artwork.id === preview) ??
    artworks.find((artwork) => artwork.id === saved) ??
    fallback
  );
}

/** Five equal tiles. Cover crops wide works inside the square phone and 4:3 tablet cells. */
export function galleryCandidateSizes(width: number, height: number) {
  const ratio = width / height;
  const square = Math.max(1, ratio).toFixed(4);
  const tablet = Math.max(1, ratio * 0.75).toFixed(4);
  return [
    `(max-width: 400px) calc((20vw - 17.6px) * ${square})`,
    `(max-width: 540px) calc((20vw - 19.2px) * ${square})`,
    `(max-width: 700px) calc((20vw - 20px) * ${tablet})`,
    `(max-width: 900px) calc((18.76vw - 13.6px) * ${tablet})`,
    // The 900px shell and 300px caption leave at most 102px per tile.
    // Keep a small sampling margin for the cropped edge of wide prints.
    `(max-width: 1020px) max(108px, (6.4vw - 2px) * ${(ratio * 1.07).toFixed(4)})`,
    `max(min(13.8vw - 20px, 172px), (clamp(56px, 6.4vw, 92px) - 2px) * ${ratio.toFixed(4)})`,
  ].join(", ");
}
