import { releasePendingImage } from "../../lib/release-pending-images.js";

/** Abandon only the retired viewer node, after React has finished its commit. */
export function attachGalleryViewerImage(
  image: HTMLImageElement | null,
  owner?: { current: HTMLImageElement | null },
) {
  if (!image) return;
  if (owner) owner.current = image;
  return () => {
    if (owner?.current === image) owner.current = null;
    // The ref cleanup runs before DOM removal. A rehearsal or an in-commit
    // move can attach the same node again, so test its connection afterward.
    queueMicrotask(() => {
      if (!image.isConnected) releasePendingImage(image);
    });
  };
}
