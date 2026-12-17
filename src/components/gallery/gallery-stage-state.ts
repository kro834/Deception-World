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

/** Five equal tiles, covered by the print: square on a phone, 4:3 up to 1099px, then a 132px filmstrip. */
export function galleryCandidateSizes(width: number, height: number) {
  const ratio = width / height;
  const square = Math.max(1, ratio).toFixed(4);
  const tablet = Math.max(1, ratio * 0.75).toFixed(4);
  return [
    `(max-width: 400px) calc((20vw - 11.2px) * ${square})`,
    `(max-width: 540px) calc((20vw - 12.8px) * ${square})`,
    `(max-width: 700px) calc((20vw - 12.8px) * ${tablet})`,
    `(max-width: 1020px) calc(min(19.2vw - 11.2px, 174px) * ${tablet})`,
    `(max-width: 1099px) calc((20vw - 24px) * ${tablet})`,
    // The strip is as tall as the window beside it (680px at most).
    `max(132px, 110px * ${ratio.toFixed(4)})`,
  ].join(", ");
}
