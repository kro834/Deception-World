import { platesOf, plateVariables } from "./plate.ts";

/* The pictures of the films: the seven episodes' key art and every still of
   their galleries, the two final forms with the final stage's logo plate, and
   the cinema's four posters. Measured like print-plates.ts. */

/** `file WIDTHxHEIGHT top right bottom left`. */
export const FILM_PLATE_ROWS = `
episode-01-hide-and-seek-delivery.webp 1086x1448 06040b 0e0814 130c11 0e0915
episode-02-legends-delivery.webp 1448x1086 9b655d 4f2b27 341616 5b2722
episode-03-deception-world-delivery.webp 1086x1448 331032 4f1120 2c0817 3f1025
episode-04-kill-delivery.webp 1122x1402 3f3c42 262328 1b191d 1f1c21
episode-05-arrival.webp 1536x1024 a7abb6 665c6a 55434d 5b5a64
episode-06-rexonance.webp 1672x941 5a3069 9f3860 8e4e94 5b59b3
episode-07-ragnarok.webp 1536x1024 393a42 685e66 7f6969 6d5f65
episodes/01/still-01.webp 1260x1680 958d8d 3d3a3a 2c2a2b 1e1e1e
episodes/01/still-02.webp 1672x941 211a17 0e0a09 1b1515 171210
episodes/01/still-03.webp 1024x1535 1c212e 1a1f2c 3a4058 424759
episodes/02/still-01.webp 1448x1086 9b655d 4e2b26 331615 5b2721
episodes/02/still-02.webp 1086x1448 1c1213 170b0b 170d0e 1b0b0d
episodes/02/still-03.webp 1535x1024 463b32 291319 21181b 212423
episodes/02/still-04.webp 1448x1086 09080b 241218 120c0f 0c0b0e
episodes/03/still-01.webp 1024x1536 874160 b1587d 5f3344 6d3e56
episodes/03/still-02.webp 1050x1498 ac958b 6f5751 251516 5b4643
episodes/03/still-03.webp 1122x1402 020100 0a0304 0a0506 0c0304
episodes/04/still-01.webp 1086x1448 100f11 252125 141113 221b1e
episodes/05/still-01.webp 1536x1024 a7abb6 665c6a 56434d 5b5a64
episodes/05/still-02.webp 1672x941 1b3a2c 3da06a 30664a 1f6941
episodes/05/still-03.webp 1025x1535 676776 5c5e6d 4c4d5b 595c6d
episodes/05/still-04.webp 1024x1536 4f4757 312931 36282d 2a242c
episodes/06/still-01.webp 1536x1024 95919a 77737a 473e40 615c61
episodes/06/still-02.webp 1536x1024 a09ba5 73676f 330f1a 71696d
episodes/06/still-03.webp 1536x1024 8f848c 695a60 595252 585455
episodes/06/still-04.webp 1672x941 5a3069 9f3861 8e4e95 5b59b3
episodes/06/still-05.webp 1672x941 6d5e7b 756994 7c628d a887b0
episodes/06/still-06.webp 1199x1312 a1a7bf b4a3ab 5b5460 776c85
episodes/07/still-01.webp 1122x1402 321c14 5e5c67 583341 8e5874
episodes/07/still-02.webp 1024x1536 625256 967682 887361 5a4847
episodes/07/still-03.webp 1536x1024 39261b 3e2a1e 4a3726 644b3b
final-stage-logo.webp 1536x1024 000000 010102 000000 020101
rider-far-from-saga-middle.webp 1070x1470 0b0c12 2c2e50 1f1d3a 252956
realm-royal-selected-20261007.webp 1200x1857 0e121e 3b3843 372b35 1e2236
realm-wrath-selected-20261007.webp 1200x1859 0e121e 41232b 41191f 2b1c2a
realm-abyss-selected-20261007.webp 1200x1859 0d121e 22314f 18284d 1b1f36
realm-birth-selected-20261007.webp 1200x1859 0e131e 2b3e31 253a2d 222828
realm-ultra-selected-20261007.webp 1200x1801 17151c 38334b 332b3c 2a2336
saga-cinema-assets/chapter-1.jpg 853x1280 9f867c 8a5f48 372d2f 906752
saga-cinema-assets/chapter-2.jpg 853x1280 182130 161b26 05060a 151a25
saga-cinema-assets/chapter-3.jpg 853x1280 384053 493936 101014 151721
saga-cinema-assets/chapter-4.jpg 853x1280 1d2a44 353d4d 373436 292f40
`;

/** An episode's, the final stage's or the cinema's picture by any of its file names. */
export const filmPlate = platesOf(FILM_PLATE_ROWS);

/** Its grounds and measures as `--pl-*` variables, for `style`. */
export const filmPlateStyle = (src: string) => plateVariables(filmPlate(src));
