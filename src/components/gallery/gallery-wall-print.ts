import type { GalleryArtwork } from "./gallery-data.ts";

/** Two upright works share a phone's row at 160 to 200px each: 480 to 600 dots,
 * just over the 480px file, so every one of them took (and decoded) the 900px
 * one. A wide work fills the row and keeps the 900px file. */
export const GALLERY_WALL_WIDTH = 640;

export function galleryWallPrint(work: Pick<GalleryArtwork, "id" | "width" | "height">) {
  if (work.width > work.height || work.width < 900) return undefined;
  return { path: `/gallery/wall/${work.id}-${GALLERY_WALL_WIDTH}.webp`, width: GALLERY_WALL_WIDTH };
}

/** The wall's own candidates: the catalogue's, with the print between 480 and 900. */
export function galleryWallSources(
  work: Pick<GalleryArtwork, "id" | "width" | "height" | "srcSet">,
) {
  const print = galleryWallPrint(work);
  if (!print) return work.srcSet;
  const choices = work.srcSet.split(", ");
  choices.splice(-1, 0, `${print.path} ${print.width}w`);
  return choices.join(", ");
}
