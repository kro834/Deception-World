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

/** Five 4:3 prints, with a 44px minimum height for narrow touch targets. */
export function galleryCandidateSizes(width: number, height: number) {
  const ratio = width / height;
  const scale = Math.max(1, ratio * 0.75).toFixed(4);
  const minimum = Math.ceil(44 * ratio);
  return [
    `(max-width: 700px) max(${minimum}px, (100vw - 64px) / 5 * ${scale})`,
    `max(${minimum}px, (min(704px, 100vw - 56px) - 40px) / 5 * ${scale})`,
  ].join(", ");
}
