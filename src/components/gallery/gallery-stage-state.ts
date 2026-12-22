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

/** Account for cover crops in the horizontal strip and the wide-screen column. */
export function galleryCandidateSizes(width: number, height: number) {
  const ratio = width / height;
  const horizontal = Math.max(1, ratio / 1.25).toFixed(4);
  const vertical = Math.max(1, ratio / 2).toFixed(4);
  const minimumCrop = Math.ceil(48 * ratio);
  return [
    `(max-width: 900px) max(${minimumCrop}px, (min(600px, 100vw - clamp(24px, 6vw, 112px)) - 34px) / 5 * ${horizontal})`,
    `max(${minimumCrop}px, (clamp(102px, 10vw, 144px) - 6px) * ${vertical})`,
  ].join(", ");
}
