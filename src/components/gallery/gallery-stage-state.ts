// Preview choices belong to one history entry, independently of saved preferences.
type StagePreview = { id: string; awaitingSave?: string | null };
const previews = new Map<string, StagePreview>();

export function readGalleryStagePreview(entry: string): string | null {
  return previews.get(entry)?.id ?? null;
}

export function rememberGalleryStagePreview(entry: string, id: string | null, awaitingSave?: string | null) {
  if (id === null) previews.delete(entry);
  else previews.set(entry, { id, awaitingSave });
}

export function copyGalleryStagePreview(from: string, to: string) {
  const preview = previews.get(from);
  if (preview) previews.set(to, preview);
  else previews.delete(to);
}

// Only a failed write follows a matching storage confirmation. An ordinary
// preview is a deliberate choice, even if a different tab saves that work.
export function confirmGalleryStagePreview(entry: string, saved: string | null) {
  return previews.get(entry)?.awaitingSave === saved && previews.delete(entry);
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
