import { blendVariables, platesOf } from "./plate.ts";

/* The pictures of the final stage (its cast, its last forms and its logo plate)
   and the cinema's four posters. Measured like print-plates.ts, where the cast's
   rows stand too: a page loads one table (scripts/page-peak.test.mjs). */

/** `file WIDTHxHEIGHT top right bottom left`, with side samples. */
export const FILM_PLATE_ROWS = `
final-stage-logo.webp 1536x1024 000000 010102 000000 020101
rider-far-from-saga-middle.webp 1070x1470 0b0c12 2c2e50dcgbcgabfabg 1f1d3a 2529569afbcicci99f
realm-royal-selected-20261007.webp 1200x1857 0e121e 3b3843aaddcdedfeef 372b35 1e2236769bacabd89c
realm-wrath-selected-20261007.webp 1200x1859 0e121e 41232ba8be9bf89f78 41191f 2b1c2a779c9bd8ab7a
realm-abyss-selected-20261007.webp 1200x1859 0d121e 22314f8bf9cg9ch7bg 18284d 1b1f36779aad9ae79c
realm-birth-selected-20261007.webp 1200x1859 0e131e 2b3e318ccaecbebaea 253a2d 222828779abcacb9b9
realm-ultra-selected-20261007.webp 1200x1801 17151c 38334bbbedbeccebbe 332b3c 2a2336867cacbae99d
saga-cinema-assets/chapter-1.jpg 853x1280 9f867c 8a5f48lgdlgdnheqkg 372d2f 906752rmiqlimhehdb
saga-cinema-assets/chapter-2.jpg 853x1280 182130 161b269be9ac668334 05060a 151a258ac9ac679446
saga-cinema-assets/chapter-3.jpg 853x1280 384053 493936ecbeccfccdba 101014 15172189b77a667445
saga-cinema-assets/chapter-4.jpg 853x1280 1d2a44 353d4d8adcdgffhffg 373436 292f4079c9aebceaac
civilian-yuma-20260826-delivery.webp 960x1280 efefef f2f2f2 929199 f2f2f2
civilian-bell-20260826-delivery.webp 853x1280 e4dde5 ece7ed a39cad f3edf3
civilian-lore-delivery.webp 1200x1800 = a40402 ca979b a50202
character-nagi-20260922.webp 1086x1448 8e85ab cbbfd0tsutsusrssqs 685e6d 6c6386nmqjimhfkgej
manager-rex-loi.webp 1024x1536 7c706c 4d4344ihhihhecc977 30282a 463a3bhggdccb9adbb
manager-zeus-detail.webp 1080x1350 f1f1f1 e5dfdayyxxwwwvtvut a29a94 e6e4e1yyyxxwvuuuut
nightmare-machiavel-gore.jpeg 1023x1537 04020a 3c0a1c737a37e37i47 710a17 15091f42574794984a
character-archive.webp 1086x1448 b0c2de a7bde2oquqswruxrux 8196b9 9cb7e0mpvprwqtwqtw
`;

/** The final stage's or the cinema's picture by any of its file names. */
export const filmPlate = platesOf(FILM_PLATE_ROWS);

/** Its grounds and measures as `--pl-*` variables, for `style`. */
export const filmPlateStyle = (src: string) => blendVariables(filmPlate(src));
