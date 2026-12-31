import { GALLERY_PUBLIC_POST_LIMIT } from "../../lib/gallery-limits.ts";
import { GALLERY_ARTWORKS } from "./gallery-data.ts";

const galleryViewerDeckLimit = GALLERY_PUBLIC_POST_LIMIT + GALLERY_ARTWORKS.length;

export type GalleryReadingPosition = { top: number; left: number };
export type GalleryViewerMode = "normal" | "shuffle";
export type GalleryViewerOpener =
  | { kind: "feature" | "shuffle" }
  | { kind: "grid"; artworkId: string };
export type GalleryViewerRecord = {
  id: string;
  ids: string[];
  position: GalleryReadingPosition;
  mode?: GalleryViewerMode;
  opener?: GalleryViewerOpener;
};

const currentFeatureSelector = ".artwork-stage__image--current .gallery-feature-open";

export function galleryViewerOpenerSelector(record: GalleryViewerRecord): string {
  const opener = record.opener;
  if (opener?.kind === "feature") return currentFeatureSelector;
  if (opener?.kind === "shuffle" || (!opener && record.mode === "shuffle"))
    return ".gallery-shuffle-start";
  const id = opener?.kind === "grid" ? opener.artworkId : record.id;
  return `[data-gallery-artwork="${CSS.escape(id)}"] .gallery-work-open`;
}

export function galleryReturnFocusTarget(
  opener: HTMLElement | null,
  kind: GalleryViewerOpener["kind"] | undefined,
  favorites: HTMLButtonElement | null,
): HTMLElement | null {
  if (opener?.isConnected && !opener.closest("[inert], :disabled")) return opener;
  if (kind === "feature") {
    const current = document.querySelector<HTMLElement>(currentFeatureSelector);
    return current && !current.closest("[inert]")
      ? current
      : document.querySelector<HTMLButtonElement>(".gallery-feature-save");
  }
  return favorites;
}

export type GalleryImageViewport = {
  width: number;
  height: number;
  scrollWidth: number;
  scrollHeight: number;
  left: number;
  top: number;
};

/** Retain the artwork point at the viewport centre when its available space changes. */
export function galleryImageResizePosition(
  previous: GalleryImageViewport | null,
  next: GalleryImageViewport,
  artwork?: { width: number; height: number },
): GalleryReadingPosition {
  const contained = (viewport: GalleryImageViewport | null) => {
    const width = viewport?.scrollWidth ?? 0;
    const height = viewport?.scrollHeight ?? 0;
    if (!artwork || artwork.width <= 0 || artwork.height <= 0) return { width, height };
    const scale = Math.min(width / artwork.width, height / artwork.height);
    return { width: artwork.width * scale, height: artwork.height * scale };
  };
  const before = contained(previous);
  const after = contained(next);
  const axis = (
    previousSize: number,
    previousExtent: number,
    previousOffset: number,
    previousImage: number,
    size: number,
    extent: number,
    image: number,
  ) => {
    const centre =
      previousImage > 0
        ? (previousOffset + previousSize / 2 - (previousExtent - previousImage) / 2) / previousImage
        : 0.5;
    return Math.max(0, Math.min(extent - size, (extent - image) / 2 + centre * image - size / 2));
  };
  return {
    left: axis(
      previous?.width ?? 0,
      previous?.scrollWidth ?? 0,
      previous?.left ?? 0,
      before.width,
      next.width,
      next.scrollWidth,
      after.width,
    ),
    top: axis(
      previous?.height ?? 0,
      previous?.scrollHeight ?? 0,
      previous?.top ?? 0,
      before.height,
      next.height,
      next.scrollHeight,
      after.height,
    ),
  };
}

export function galleryImagePanPosition(
  viewport: GalleryImageViewport,
  key: string,
): GalleryReadingPosition | null {
  const horizontal = key === "ArrowLeft" ? -1 : key === "ArrowRight" ? 1 : 0;
  const vertical = key === "ArrowUp" ? -1 : key === "ArrowDown" ? 1 : 0;
  if (!horizontal && !vertical) return null;
  return {
    left: Math.max(
      0,
      Math.min(
        viewport.scrollWidth - viewport.width,
        viewport.left + horizontal * Math.max(40, Math.min(120, viewport.width * 0.15)),
      ),
    ),
    top: Math.max(
      0,
      Math.min(
        viewport.scrollHeight - viewport.height,
        viewport.top + vertical * Math.max(40, Math.min(120, viewport.height * 0.15)),
      ),
    ),
  };
}

// The cache-busting retry mark now also serves the dossier, episode and
// exhibition pictures (src/lib/image-recovery.ts).
export { imageRetrySource as galleryImageRetrySource } from "../../lib/image-recovery.ts";

/** Document layout, excluding the frozen body's offset and entrance transforms. */
export function galleryLayoutTop(element: HTMLElement): number {
  const body = element.ownerDocument.body;
  let top = 0;
  for (
    let node: HTMLElement | null = element;
    node && node !== body;
    node = node.offsetParent as HTMLElement | null
  )
    top += node.offsetTop;
  return top;
}

/** Where to put the page when the viewer closes the other way round from how it
 * opened: a card that stood low in a tall window is below a low one. Keep its
 * height in the window as far as the whole card stays between bar and edge. */
export function galleryTurnedReturnTop(
  top: number,
  card: { top: number; height: number },
  view: { height: number; bar: number },
): number {
  const lowest = Math.max(view.bar, view.height - card.height - 16);
  return card.top - Math.max(view.bar, Math.min(lowest, card.top - top));
}

/** WebKit can finish a native focus scroll while the first viewer sheet loads.
 * Pair the activation position with the card's original layout, but let any
 * subsequent reader input supersede both. A scroll event alone is ambiguous. */
export function holdGalleryKeyboardAnchor(opener: HTMLElement) {
  const doc = opener.ownerDocument;
  const view = doc.defaultView;
  if (!view || doc.activeElement !== opener) return;
  const position = { top: view.scrollY, left: view.scrollX };
  const openerTop = galleryLayoutTop(opener);
  const inputs = ["pointerdown", "touchstart", "wheel", "keydown", "input"] as const;
  let moved = false;
  const onInput = () => { moved = true; };
  for (const type of inputs)
    view.addEventListener(type, onInput, { capture: true, passive: true });
  return () => {
    for (const type of inputs) view.removeEventListener(type, onInput, { capture: true });
    if (!moved && doc.activeElement === opener) return { position, openerTop };
  };
}

export function galleryRevealDelta(
  control: { top: number; bottom: number },
  viewport: { top: number; bottom: number },
): number {
  if (control.top < viewport.top) return control.top - viewport.top;
  return Math.max(0, control.bottom - viewport.bottom);
}

/** History is input, including older deployments and a restored browser session. */
export function readGalleryViewerRecord(value: unknown): GalleryViewerRecord | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Partial<GalleryViewerRecord>;
  if (
    typeof record.id !== "string" ||
    !Array.isArray(record.ids) ||
    !record.ids.length ||
    record.ids.length > galleryViewerDeckLimit ||
    !record.ids.every((id) => typeof id === "string") ||
    !record.ids.includes(record.id) ||
    (record.mode !== undefined && record.mode !== "normal" && record.mode !== "shuffle") ||
    !record.position ||
    !Number.isFinite(record.position.top) ||
    !Number.isFinite(record.position.left) ||
    record.position.top < 0 ||
    record.position.left < 0
  )
    return null;
  const opener = record.opener;
  return {
    id: record.id,
    ids: [...new Set(record.ids)],
    position: { ...record.position },
    ...(record.mode === undefined ? {} : { mode: record.mode }),
    ...(opener?.kind === "feature" || opener?.kind === "shuffle"
      ? { opener: { kind: opener.kind } }
      : opener?.kind === "grid" && typeof opener.artworkId === "string" && opener.artworkId
        ? { opener: { kind: opener.kind, artworkId: opener.artworkId } }
        : {}),
  };
}

/** The reading order belongs to this viewing session, not the changing filter. */
export function galleryViewerSequence<T extends { id: string }>(
  available: readonly T[],
  filtered: readonly T[],
  selected: T,
): T[] {
  return filtered.some((work) => work.id === selected.id) ? [...filtered] : [...available];
}

export function galleryAdjacentId(
  ids: readonly string[],
  selected: string,
  step: number,
  mode: GalleryViewerMode = "normal",
) {
  const index = ids.indexOf(selected);
  if (index < 0 || ids.length < 2) return null;
  if (mode === "shuffle") return ids[index + step] ?? null;
  return ids[(((index + step) % ids.length) + ids.length) % ids.length];
}

export { gallerySwipeStep } from "../../lib/artwork-stage-gestures.ts";

/** Keep the lock until the router settles; restore once, never after the next swipe. */
export function settleGalleryViewerReturn(options: {
  subscribeRendered: (done: () => void) => () => void;
  schedule: (done: () => void) => () => void;
  scheduleFrame?: (done: () => void) => () => void;
  leaveEntry: () => void;
  finish: () => void;
}) {
  const scheduleFrame =
    options.scheduleFrame ??
    ((done) => {
      const frame = window.requestAnimationFrame(done);
      return () => window.cancelAnimationFrame(frame);
    });
  let settled = false;
  let unsubscribe = () => {};
  let cancel = () => {};
  let cancelFrame: (() => void) | undefined;
  const finish = () => {
    if (settled) return;
    settled = true;
    unsubscribe();
    cancel();
    cancelFrame?.();
    options.finish();
  };
  unsubscribe = options.subscribeRendered(() => {
    if (settled || cancelFrame) return;
    // WebKit can restore the frozen page's zero offset after the router's
    // commit. Keep its fixed position until the browser has painted that frame.
    cancelFrame = scheduleFrame(() => {
      cancelFrame = scheduleFrame(finish);
    });
  });
  cancel = options.schedule(finish);
  options.leaveEntry();
  return finish;
}
