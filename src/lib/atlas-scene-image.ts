// The command atlas shows a 64px square, or a wider cover on tall screens.
// A landscape needs enough pixels for its height as well as its width.
// Each ladder is published copies of one artwork at one crop (one discussion
// target, one aspect ratio); leave unrelated atlas/launcher art and the
// navigation warmups unchanged. `src` stays the file the slot loaded before.
// 2026-12-17 (owner: 「全てやって」): a ladder may climb past that file. On a
// 3x phone the cover is 516-603 device px wide and a 資料 card 480-555, and a
// 240-400px copy was drawn 1.5-2.4 times too large, so each ladder now ends
// at its artwork's first published copy that wide (or its largest one).
import { SWEET_WAR_LOGO } from "./sweet-war.ts";

type Step = readonly [path: string, width: number];
type Badge = { slot: number; steps: Step[] };

const REXONANCE_THUMBNAIL: Step[] = [
  ["/rider-saga-rexonance-thumbnail-20260827-240.webp", 240],
  ["/rider-saga-rexonance-thumbnail-20260827-400.webp", 400],
  ["/rider-saga-rexonance-thumbnail-20260827.webp", 680],
];

// The Form Archive's Realm Royal (its 資料 card and its ページ内 cover): the
// published artwork, uncropped (its archive thumbnail is a 240px top cut with
// no larger copy). scripts/build-thumbnail-variants.mjs draws the 240 and 480
// copies from the 1008px file (ATLAS_IMAGE_SETS).
const REALM_ROYAL: Step[] = [
  ["/rider-realm-royal-240.webp", 240],
  ["/rider-realm-royal-480.webp", 480],
  ["/rider-realm-royal-delivery-640.webp", 640],
];

const badges: Record<string, Badge> = {
  "/rider-saga-portrait-20261223-240.webp": {
    slot: 64,
    steps: [
      ["/rider-saga-portrait-20261223-240.webp", 240],
      ["/rider-saga-portrait-20261223-400.webp", 400],
      ["/rider-saga-portrait-20261223.webp", 720],
    ],
  },
  "/deception-world-poster-delivery.webp": {
    slot: 64,
    steps: [
      ["/work-posters/world-1-112.webp", 112],
      ["/work-posters/world-1-384.webp", 384],
      ["/deception-world-poster-delivery-640.webp", 640],
      ["/deception-world-poster-delivery-720.webp", 720],
      ["/deception-world-poster-delivery.webp", 1024],
    ],
  },
  "/rider-saga-rexonance-thumbnail-20260827.jpeg": {
    slot: 64,
    steps: [
      ["/rider-saga-rexonance-thumbnail-20260827-240.webp", 240],
      ["/rider-saga-rexonance-thumbnail-20260827-400.webp", 400],
      ["/rider-saga-rexonance-thumbnail-20260827.jpeg", 680],
    ],
  },
  "/record-art/saga-rexonance-20261221-960.webp": {
    slot: 64,
    steps: [
      ["/archive-media/thumbs/saga-rexonance-20261221.webp", 240],
      ["/record-art/saga-rexonance-20261221-480.webp", 480],
      ["/record-art/saga-rexonance-20261221-960.webp", 960],
    ],
  },
  "/dream-chapter-poster-05-delivery.webp": {
    slot: 86, // 64px × 4:3
    steps: [
      ["/work-posters/dream-1-112.webp", 112],
      ["/gallery/g111-288.webp", 288],
      ["/work-posters/dream-1-384.webp", 384],
      ["/dream-chapter-poster-05-768.webp", 768],
      ["/dream-chapter-poster-05-1088.webp", 1088],
      ["/dream-chapter-poster-05-delivery.webp", 1448],
    ],
  },
  [SWEET_WAR_LOGO]: {
    slot: 96,
    steps: [
      [SWEET_WAR_LOGO, 640],
      ["/sweet-war-logo-960.webp", 960],
    ],
  },
  "/final-stage-logo-delivery-640.webp": {
    slot: 96, // 64px × 3:2
    steps: [
      ["/work-posters/final-1-112.webp", 112],
      ["/work-posters/final-1-384.webp", 384],
      ["/final-stage-logo-delivery-640.webp", 640],
    ],
  },
  "/gallery/g03-480.webp": {
    slot: 96,
    steps: [
      ["/gallery/g03-288.webp", 288],
      ["/gallery/g03-480.webp", 480],
      ["/gallery/g03-900.webp", 900],
    ],
  },
  // The Form Archive's cover: the uncropped Realm Royal, as its 資料 card.
  "/rider-realm-royal-240.webp": { slot: 64, steps: REALM_ROYAL },
  // A file's own picture (launcherTile): RIDERS, RIKUEI, RELATED, 夜明護尊.
  "/rider-saga-rexonance-thumbnail-20260827-240.webp": { slot: 64, steps: REXONANCE_THUMBNAIL },
  "/rider-realm-240.webp": {
    slot: 64,
    steps: [
      ["/rider-realm-240.webp", 240],
      ["/rider-realm-400.webp", 400],
      ["/rider-realm.webp", 720],
    ],
  },
  "/rider-loa-240.webp": {
    slot: 64,
    steps: [
      ["/rider-loa-240.webp", 240],
      ["/rider-loa-400.webp", 400],
      ["/rider-loa.webp", 720],
    ],
  },
  "/rider-vandal-thumbnail-20260827-240.webp": {
    slot: 64,
    steps: [
      ["/rider-vandal-thumbnail-20260827-240.webp", 240],
      ["/rider-vandal-thumbnail-20260827-400.webp", 400],
      ["/rider-vandal-thumbnail-20260827.webp", 720],
    ],
  },
  "/rider-leddic-home-240.webp": {
    slot: 64,
    steps: [
      ["/rider-leddic-home-240.webp", 240],
      ["/rider-leddic-home-400.webp", 400],
      ["/rider-leddic-home.webp", 720],
    ],
  },
  "/rider-algenome-240.webp": {
    slot: 64,
    steps: [
      ["/rider-algenome-240.webp", 240],
      ["/rider-algenome-400.webp", 400],
      ["/rider-algenome.webp", 720],
    ],
  },
  "/rider-over-zeztz-thumbnail-20260829-240.webp": {
    slot: 64,
    steps: [
      ["/rider-over-zeztz-thumbnail-20260829-240.webp", 240],
      ["/rider-over-zeztz-thumbnail-20260829-400.webp", 400],
      ["/rider-over-zeztz-thumbnail-20260829.webp", 720],
    ],
  },
  "/rider-cipher-thumbnail-20260825-240.webp": {
    slot: 64,
    steps: [
      ["/rider-cipher-thumbnail-20260825-240.webp", 240],
      ["/rider-cipher-thumbnail-20260825-400.webp", 400],
      ["/rider-cipher-thumbnail-20260825.webp", 720],
    ],
  },
  "/manager-zeus-detail-240.webp": {
    slot: 64,
    steps: [
      ["/manager-zeus-detail-240.webp", 240],
      ["/manager-zeus-detail-720.webp", 720],
    ],
  },
  "/manager-rex-loi-240.webp": {
    slot: 64,
    steps: [
      ["/manager-rex-loi-240.webp", 240],
      ["/manager-rex-loi-720.webp", 720],
    ],
  },
  "/manager-shuza-240.webp": {
    slot: 64,
    steps: [
      ["/manager-shuza-240.webp", 240],
      ["/manager-shuza-720.webp", 720],
    ],
  },
  // No copy between 240 and the 1080px file.
  "/manager-lejas-240.webp": {
    slot: 64,
    steps: [
      ["/manager-lejas-240.webp", 240],
      ["/manager-lejas.webp", 1080],
    ],
  },
  "/manager-opus-240.webp": {
    slot: 64,
    steps: [
      ["/manager-opus-240.webp", 240],
      ["/manager-opus-720.webp", 720],
    ],
  },
  "/manager-reemu-240.webp": {
    slot: 64,
    steps: [
      ["/manager-reemu-240.webp", 240],
      ["/manager-reemu-720.webp", 720],
    ],
  },
  "/character-terra-240.webp": {
    slot: 64,
    steps: [
      ["/character-terra-240.webp", 240],
      ["/character-terra-360.webp", 360],
      ["/character-terra-720.webp", 720],
    ],
  },
  "/character-luna-240.webp": {
    slot: 64,
    steps: [
      ["/character-luna-240.webp", 240],
      ["/character-luna-360.webp", 360],
      ["/character-luna-720.webp", 720],
    ],
  },
  "/character-yoake-mamori-delivery-240.webp": {
    slot: 64,
    steps: [
      ["/character-yoake-mamori-delivery-240.webp", 240],
      ["/character-yoake-mamori-delivery-360.webp", 360],
      ["/character-yoake-mamori-delivery.webp", 736],
    ],
  },
  "/character-dante-thumb.webp": {
    slot: 64,
    steps: [
      ["/character-dante-thumb.webp", 360],
      ["/character-dante-thumb-720.webp", 720],
    ],
  },
  // The special sites' menu tiles are 400px cuts of their key visuals; the
  // 640px key visual is the same picture at the same crop.
  "/far-from-saga-20261022/middle-tile-400.webp": {
    slot: 64,
    steps: [
      ["/far-from-saga-20261022/middle-tile-400.webp", 400],
      ["/far-from-saga-20261022/middle-640.webp", 640],
    ],
  },
  "/meta-unitas-saga-20261023/middle-tile-400.webp": {
    slot: 64,
    steps: [
      ["/meta-unitas-saga-20261023/middle-tile-400.webp", 400],
      ["/meta-unitas-saga-20261023/middle-640.webp", 640],
    ],
  },
  // These two cuts frame their own pictures, so their builders write a
  // larger copy of the same cut (scripts/build-illusionculum-saga.mjs,
  // scripts/build-teloboros-artwork.mjs).
  "/illusionculum-saga-20261023/hero-tile-400.webp": {
    slot: 64,
    steps: [
      ["/illusionculum-saga-20261023/hero-tile-400.webp", 400],
      ["/illusionculum-saga-20261023/hero-tile-640.webp", 640],
    ],
  },
  "/teloboros-saga/menu.webp?v=20261205": {
    slot: 104, // 64px × 480:296
    steps: [
      ["/teloboros-saga/menu.webp?v=20261205", 480],
      ["/teloboros-saga/menu-720.webp?v=20261205", 720],
    ],
  },
};

// The 資料 cards (FIND A RECORD): a 72 × 46 thumbnail (58 × 38 on a narrow
// or short screen); on a tall phone the card's full width, two to a row (one
// under 360px), cover-cropped to clamp(48px, 8dvh, 74px) tall, so a portrait
// needs its width in pixels.
const RECORD_SIZES =
  "auto, (min-width: 1260px) and (min-height: 700px) min(255px, calc(17.5vw - 15px)), " +
  "(pointer: coarse) and (orientation: portrait) and (max-width: 359px) and (min-height: 640px) calc(100vw - 50px), " +
  "(orientation: portrait) and (min-width: 360px) and (max-width: 600px) and (min-height: 640px) calc(50vw - 28px), " +
  "(max-width: 479px) 58px, (max-height: 560px) 58px, 72px";

const records: Record<string, Step[]> = {
  "/rider-saga-rexonance-thumbnail-20260827-240.webp": REXONANCE_THUMBNAIL,
  "/rider-realm-royal-240.webp": REALM_ROYAL,
};

/** `slot`: "scene" for the ページ内 cover and badge, "record" for a 資料 card. */
export function atlasSceneImage(
  src: string,
  slot: "scene" | "record" = "scene",
): { src: string; sizes?: string; srcSet?: string } {
  if (slot === "record") {
    const steps = records[src];
    if (!steps) return { src };
    return {
      src,
      sizes: RECORD_SIZES,
      srcSet: steps.map(([file, width]) => `${file} ${width}w`).join(", "),
    };
  }
  const badge = badges[src];
  if (!badge) return { src };
  return {
    src,
    // The cover is just under half the panel. Account for the source width
    // needed to cover its 128px maximum height without enlarging the badge.
    sizes: `(min-width: 300px) and (min-height: 640px) max(min(196px, calc(48vw - 15px)), calc(${badge.slot / 64} * clamp(96px, 13dvh, 128px))), ${badge.slot}px`,
    srcSet: badge.steps.map(([file, width]) => `${file} ${width}w`).join(", "),
  };
}

// Copies the menu needs that had not been published. Drawn by
// scripts/build-thumbnail-variants.mjs from `source` (one pass, never enlarged).
export const ATLAS_IMAGE_SETS = [
  {
    source: "/rider-saga-portrait-20261223.webp",
    variants: [{ path: "/rider-saga-portrait-20261223-240.webp", width: 240, build: true }],
  },
  {
    source: "/rider-realm-royal.webp",
    variants: [
      { path: "/rider-realm-royal-240.webp", width: 240, build: true },
      { path: "/rider-realm-royal-480.webp", width: 480, build: true },
    ],
  },
];
