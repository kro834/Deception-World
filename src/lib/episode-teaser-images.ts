// Only the small tabs below the next-episode still. The selected panel,
// dossier and discussion continue to use the original source and its ID.
// The largest tab is 94 CSS px. All these portraits cover it at 3x.
const portraits = [
  "/rider-profile-realm.jpeg",
  "/rider-realm-earth.jpeg",
  "/rider-realm-moon.jpeg",
  "/manager-shuza-rider.jpeg",
  "/rider-cipher.jpeg",
  "/rider-leddic-ishihen.jpeg",
  "/manager-lejas-rider.jpeg",
  "/rider-ruler-enigma.webp",
  "/rider-ruler-polaris.webp",
  "/rider-profile-argenome.jpeg",
  "/rider-over-zeztz-explom-20261019-v2.jpeg",
  "/rider-leddic-kemonohen-9237.jpeg",
  "/rider-rexonance-saga-pickup-20260923.webp",
];

export const EPISODE_TEASER_PRINTS: ReadonlyMap<string, string> = new Map(
  portraits.map((source) => [source, "/episodes/previews" + source.replace(/\.[^.]+$/, "-288.webp")]),
);

export function episodeTeaserThumbnail(source: string) {
  // The same art already has a suitable portrait on the character pages.
  if (source === "/character-yoake-mamori.jpeg") return "/character-yoake-mamori-delivery-360.webp";
  if (source === "/character-varg-20261021-720.webp") return "/character-varg-20261021-360.webp";
  return EPISODE_TEASER_PRINTS.get(source);
}
