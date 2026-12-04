/**
 * Shared single source of truth for the gallery curtain's 9 die-cut stickers.
 * Kept pure (zero React/DOM imports) so `__root.tsx` warmup and `gallery-curtain.tsx`
 * derive from the exact same definitions without pulling the curtain component
 * into the initial entry bundle.
 */
export const GALLERY_CURTAIN_STICKER_ITEMS = [
  { src: "sticker-01", side: "left", x: 22, y: 20, r: -9, h: 1 },
  { src: "sticker-02", side: "left", x: 64, y: 27, r: 7, h: 0.96 },
  { src: "sticker-03", side: "left", x: 34, y: 52, r: 4, h: 1.08 },
  { src: "sticker-04", side: "left", x: 72, y: 61, r: -6, h: 0.98 },
  { src: "sticker-05", side: "left", x: 30, y: 82, r: -3, h: 0.94 },
  { src: "sticker-06", side: "right", x: 36, y: 24, r: 6, h: 1 },
  { src: "sticker-07", side: "right", x: 74, y: 40, r: -8, h: 1.02 },
  { src: "sticker-08", side: "right", x: 32, y: 63, r: -4, h: 1.04 },
  { src: "sticker-09", side: "right", x: 70, y: 81, r: 8, h: 0.96 },
] as const;

export const galleryCurtainStickerSrc = (name: string) => `/gallery/stickers/${name}.webp`;

/** Warmed by the menu's gallery link, so the stickers are on the cloth
 * from the curtain's first frame. */
export const GALLERY_CURTAIN_STICKERS: readonly string[] = GALLERY_CURTAIN_STICKER_ITEMS.map(
  ({ src }) => galleryCurtainStickerSrc(src),
);
