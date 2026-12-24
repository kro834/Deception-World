import type { CSSProperties } from "react";
import { blendVariables, inkOn, platesOf } from "./plate.ts";

export {
  contrast,
  fieldOn,
  INK,
  inkOn,
  wordsOn,
  type LitPlate,
  type Plate,
  type PlateBox,
} from "./plate.ts";

/* Every picture a person's file can show large: the 18 portraits, the rider
   behind each door (and Zeus's wide close-up), and the final stage's other
   cast. The colours are the mean of the outer 4% of the delivered file, the
   boxes were set by eye at full size. A right or left edge that changes from
   top to foot also has its light: the outer 8% in each quarter of the height,
   smoothed 1-2-1, three digits a quarter (`sideOf` in plate.ts).
   scripts/print-plates.test.mjs measures the files again: a changed picture
   fails there until its row is new, and the message gives the new colours. */

/** `file WIDTHxHEIGHT top right bottom left [head] [hand]`, boxes in %. */
export const PRINT_PLATE_ROWS = `
civilian-yuma-20260826-delivery.webp 960x1280 efefef f2f2f2 929199 f2f2f2 35 2 65 28
civilian-bell-20260826-delivery.webp 853x1280 e4dde5 ece7ed a39cad f3edf3 33 0 74 31
civilian-lore-delivery.webp 1200x1800 = a40402 ca979b a50202 27 0 81 28
civilian-vandal-delivery.webp 1145x1374 ece7e8 ebe7e9 ded8d9 ece7e9 42 2 58 18
civilian-leddic-delivery.webp 1086x1448 212024 0a0a0c334434445555 0d0d0f 48464dgghffgdcd99a 30 0 76 36
civilian-argenome-delivery.webp 1102x1427 908887 b7b9bayyywxwrrrkjj 121214 413b3cjhhgeea9a666 14 2 84 58 58 50 95 85
character-james-20260829.webp 720x1165 b0acb6 a29baarqsqprnmomjl 423c45 b1afbb 44 2 81 32
civilian-cipher-delivery.webp 960x1280 4c2f47 784e7anhnninlgknhn 6d4068 432a4afaffbgd9da69 25 4 72 25
manager-zeus-detail.webp 1080x1350 f1f1f1 e5dfdayyxxwwwvtvut a29a94 e6e4e1yyyxxwvuuuut 28 0 72 27
manager-rex-loi.webp 1024x1536 7c706c 4d4344ihhihhecc977 30282a 463a3bhggdccb9adbb 47 0 76 20 12 24 40 45
manager-opus.webp 1080x1435 05050d 070612224325336337 070410 070611224325336336 31 3 62 30
manager-shuza.webp 1050x1498 0e060a 29131a856a67a67846 0c070b 29161d856b79c89a67 36 11 77 35
manager-lejas.webp 1080x1350 0e0d0d 070707 080808 070707 42 1 58 14
manager-reemu.webp 941x1672 393339 3d302dbaacbbdbadbb 3e3538 2f2d36dbccbcbbca9a 27 10 68 36 58 33 78 47
character-dante.webp 1000x1250 e9e4e6 ece7e9 d4d0d2 ece7e9 40 2 58 15
character-luna.webp 1028x1800 443f2a 9d9b8errpssrponjig 645f47 7e7d65nnkooljiffea 21 1 75 31
character-terra-1470.webp 1470x1948 f9f8f6 deded9zzzwwvssqrrp c3c2ba fefefe 36 0 70 31
character-yoake-mamori-delivery.webp 736x976 555569 9598a4kkmmmoppqstu d3d9dd 727286cdhhhkmmnrss 27 0 73 28
saga-extreme-middle-20261006.webp 1023x1538 0d0e16 1e264045a79d9bgach 46475a 19192434656899bbbc
rider-profile-realm-delivery.webp 1221x1800 0b0304 150205723723623512 150103 120103301511812812
rider-profile-lore-delivery.webp 1800x1800 4c505f 1e223e34989fcdjabh 475a93 29305122578cdekgho
rider-profile-leddic-delivery.webp 1200x1800 f6f6f4 ffffff e9e9e8 ffffff
rider-profile-argenome-delivery.webp 1350x1800 515a6e afaeb4mmopqrttuutt 666a7a adaeb7ijkqqsuvwttu
rider-profile-over-zeztz-delivery.webp 1271x1800 be0202 bd0202 ad0304 bb0202t11t11s11q11
rider-cipher-delivery.webp 1024x1280 070409 000001 0d0e14 000001
rider-vandal-20260826-delivery.webp 900x1201 050204 250517513826b27b28 33091f 12030c312513725826
manager-opus-rider-delivery.webp 1086x1449 020207 06050f113225447437 0d0812 05040b113224335335
manager-shuza-rider-delivery.webp 1085x1449 aaa7ad afacb2qqrrrrrrssrs c3c0c5 aca9b0
manager-lejas-rider-delivery.webp 1086x1448 bbb9bf a9a6a8srsonnmmmrrr aaa7a9 cac7cbtttutuututtt
manager-reemu-rider-delivery.webp 1086x1448 020204 020204 0c0b0e 050507112222223445
rider-realm-earth-delivery.webp 1026x1533 0b100b 11241b6755876979a6 18281b 2021122335659a7bb7
rider-realm-moon-delivery.webp 1024x1536 16321b 64791cdf7fj9ln7rq4 c4bb10 637318497bf8no7tt4
character-varg-20261021.webp 1088x1445 4a414f 848a9389ahikrrsvvv 806770 80848d9abhhiqqqvvv
rider-ruler-polaris.webp 1023x1537 ebeaeb efefef d0d0d0 efefef
manager-zeus.jpeg 1424x1105 e0dddb eeecebyyyyyywwwuut 8a8380 eae8e7yyyyyyxxwutt
`;

/** A person's or rider's picture by any of its file names. */
export const plate = platesOf(PRINT_PLATE_ROWS);

/** テラ's and ジェームズ's sleeves leave their pictures on the right: the light
 * there is the wall's behind them, as on the left, or it would be a band of
 * cloth. */
const SLEEVE_RIGHT = /character-(?:terra|james)/;

/** Its grounds and measures as `--pl-*` variables, for `style`, and the ink for
 * a numeral at the picture's upper left (`--pl-ink`). */
export function plateStyle(src: string) {
  const { edges, sides, ...rest } = plate(src);
  const wall = SLEEVE_RIGHT.test(src);
  const found = {
    ...rest,
    edges: wall ? { ...edges, r: edges.l } : edges,
    sides: wall ? { ...sides, r: sides.l } : sides,
  };
  return { ...blendVariables(found), "--pl-ink": inkOn(sides.l[0]) } as CSSProperties;
}
