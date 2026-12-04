// The command atlas shows a 64px square, or a wider cover on tall phones.
// A landscape needs enough pixels for its height as well as its width.
// Each ladder is made of uncropped, already-published copies of one artwork;
// leave unrelated atlas/launcher art and the navigation warmups unchanged.
type Step = readonly [path: string, width: number];
type Badge = { slot: number; steps: Step[] };
const badges: Record<string, Badge> = {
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
  "/record-art/saga-rexonance-960.webp": {
    slot: 64,
    steps: [
      ["/archive-media/thumbs/saga-rexonance.webp", 240],
      ["/record-art/saga-rexonance-480.webp", 480],
      ["/record-art/saga-rexonance-960.webp", 960],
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
    ],
  },
};

export function atlasSceneImage(src: string): { src: string; sizes?: string; srcSet?: string } {
  const badge = badges[src];
  if (!badge) return { src };
  return {
    src,
    // The cover is just under half the panel. Account for the source width
    // needed to cover its 128px maximum height without enlarging the badge.
    sizes: `(pointer: coarse) and (orientation: portrait) and (max-width: 600px) and (min-height: 640px) max(calc(48vw - 15px), calc(${badge.slot / 64} * clamp(96px, 13dvh, 128px))), ${badge.slot}px`,
    srcSet: badge.steps.map(([file, width]) => `${file} ${width}w`).join(", "),
  };
}
