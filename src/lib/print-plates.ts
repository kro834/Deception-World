import { platesOf, plateVariables } from "./plate.ts";

export { contrast, fieldOn, INK, inkOn, wordsOn, type Plate, type PlateBox } from "./plate.ts";

/* Every picture a person's file can show large: the 18 portraits, the rider
   behind each door (and Zeus's wide close-up), and the final stage's other
   cast. The colours are the mean of the outer 4% of the delivered file, the
   boxes were set by eye at full size. scripts/print-plates.test.mjs measures
   the files again: a changed picture fails there until its row is new. */

/** `file WIDTHxHEIGHT top right bottom left [head] [hand]`, boxes in %. */
export const PRINT_PLATE_ROWS = `
civilian-yuma-20260826-delivery.webp 960x1280 efefef f2f2f2 929199 f2f2f2 35 2 65 28
civilian-bell-20260826-delivery.webp 853x1280 e4dde5 ece7ed a39cad f3edf3 33 0 74 31
civilian-lore-delivery.webp 1200x1800 = a40402 ca979b a50202 27 0 81 28
civilian-vandal-delivery.webp 1145x1374 ece7e8 ebe7e9 ded8d9 ece7e9 42 2 58 18
civilian-leddic-delivery.webp 1086x1448 212024 0a0a0c 0d0d0f 48464d 30 0 76 36
civilian-argenome-delivery.webp 1102x1427 908887 b7b9ba 121214 413b3c 14 2 84 58 58 50 95 85
character-james-20260829.webp 720x1165 b0acb6 a29baa 423c45 b1afbb 44 2 81 32
civilian-cipher-delivery.webp 960x1280 4c2f47 784e7a 6d4068 432a4a 25 4 72 25
manager-zeus-detail.webp 1080x1350 f1f1f1 e5dfda a29a94 e6e4e1 28 0 72 27
manager-rex-loi.webp 1024x1536 7c706c 4d4344 30282a 463a3b 47 0 76 20 12 24 40 45
manager-opus.webp 1080x1435 05050d 070612 070410 070611 31 3 62 30
manager-shuza.webp 1050x1498 0e060a 29131a 0c070b 29161d 36 11 77 35
manager-lejas.webp 1080x1350 0e0d0d 070707 080808 070707 42 1 58 14
manager-reemu.webp 941x1672 393339 3d302d 3e3538 2f2d36 27 10 68 36 58 33 78 47
character-dante.webp 1000x1250 e9e4e6 ece7e9 d4d0d2 ece7e9 40 2 58 15
character-luna.webp 1028x1800 443f2a 9d9b8e 645f47 7e7d65 21 1 75 31
character-terra-1470.webp 1470x1948 f9f8f6 deded9 c3c2ba fefefe 36 0 70 31
character-yoake-mamori-delivery.webp 736x976 555569 9598a4 d3d9dd 727286 27 0 73 28
saga-extreme-middle-20261006.webp 1023x1538 0d0e16 1e2640 46475a 191924
rider-profile-realm-delivery.webp 1221x1800 0b0304 150205 150103 120103
rider-profile-lore-delivery.webp 1800x1800 4c505f 1e223e 475a93 293051
rider-profile-leddic-delivery.webp 1200x1800 f6f6f4 ffffff e9e9e8 ffffff
rider-profile-argenome-delivery.webp 1350x1800 515a6e afaeb4 666a7a adaeb7
rider-profile-over-zeztz-delivery.webp 1271x1800 be0202 bd0202 ad0304 bb0202
rider-cipher-delivery.webp 1024x1280 070409 000001 0d0e14 000001
rider-vandal-20260826-delivery.webp 900x1201 050204 250517 33091f 12030c
manager-opus-rider-delivery.webp 1086x1449 020207 06050f 0d0812 05040b
manager-shuza-rider-delivery.webp 1085x1449 aaa7ad afacb2 c3c0c5 aca9b0
manager-lejas-rider-delivery.webp 1086x1448 bbb9bf a9a6a8 aaa7a9 cac7cb
manager-reemu-rider-delivery.webp 1086x1448 020204 020204 0c0b0e 050507
rider-realm-earth-delivery.webp 1026x1533 0b100b 11241b 18281b 202112
rider-realm-moon-delivery.webp 1024x1536 16321b 64791c c4bb10 637318
character-varg-20261021.webp 1088x1445 4a414f 848a93 806770 80848d
manager-zeus.jpeg 1424x1105 e0dddb eeeceb 8a8380 eae8e7
character-nagi-20260922.webp 1086x1448 8e85ab cbbfd0 685e6d 6c6386
nightmare-machiavel-gore.jpeg 1023x1537 04020a 3c0a1c 710a17 15091f
character-archive.webp 1086x1448 b0c2de a7bde2 8196b9 9cb7e0
`;

/** A person's or rider's picture by any of its file names. */
export const plate = platesOf(PRINT_PLATE_ROWS);

/** Its grounds and measures as `--pl-*` variables, for `style`. */
export const plateStyle = (src: string) => plateVariables(plate(src));
