// The dashboard and its document preload must ask for the same poster candidate.
// Its source remains the existing delivery asset. This module has no catalogue
// imports, so the route head can use it without pulling all the poster data in.
const leadSizes = [
  "/deception-world-poster-delivery-640.webp 640w",
  "/deception-world-poster-delivery-720.webp 720w",
  "/deception-world-poster-delivery.webp 1024w",
];

export const COMMAND_DECK_LEAD_POSTER = {
  src: "/deception-world-poster-delivery.webp",
  width: 1024,
  height: 1536,
  fallbackSrc: "/deception-world-poster-delivery-640.webp",
  srcSet: leadSizes.join(", "),
} as const;

// The aperture is bounded by both the column width and the height of the
// projection bay in styles-command-deck-works.css. Account for both so a
// portrait on a phone does not request the same width as a landscape print.
export function commandDeckArtworkSizes(width: number, height: number) {
  const ratio = width / height;
  const px = (value: number) => `${Math.ceil(value * ratio)}px`;
  const svh = (value: number) => `${+(value * ratio).toFixed(2)}svh`;
  const withReserve = (reserve: number) => `calc(${svh(100)} - ${px(reserve)})`;
  return [
    `(min-width: 560px) and (orientation: landscape) and (max-height: 500px) min(44vw, clamp(${px(96)}, ${svh(32)}, ${px(150)}))`,
    `(max-width: 359px) and (orientation: portrait) min(90vw, clamp(${px(145)}, min(${svh(37)}, ${withReserve(432)}), ${px(325)}))`,
    `(max-width: 659px) min(90vw, clamp(${px(168)}, min(${svh(44)}, ${withReserve(383)}), ${px(390)}))`,
    `min(46vw, clamp(${px(240)}, ${svh(56)}, ${px(570)}))`,
  ].join(", ");
}
