import { blendVariables, platesOf } from "./plate.ts";

/* The pictures of the episodes: their key art and every still of their
   galleries. Measured like print-plates.ts. */

/** `file WIDTHxHEIGHT top right bottom left`, with side samples. */
export const EPISODE_PLATE_ROWS = `
episode-01-hide-and-seek-delivery.webp 1086x1448 06040b 0e0814324536647647 130c11 0e0915435436547648
episode-02-legends-delivery.webp 1448x1086 9b655d 4f2b27hb9hbaea9c87 341616 5b2722lcajb9g98e77
episode-03-deception-world-delivery.webp 1086x1448 331032 4f1120d57h79i69h59 2c0817 3f1025d49e69e69e69
episode-04-kill-delivery.webp 1122x1402 3f3c42 262328aaba9a999888 1b191d 1f1c21878889999878
episode-05-arrival.webp 1536x1024 a7abb6 665c6almnjklihjgde 55434d 5b5a64fefffgiijklm
episode-06-rexonance.webp 1672x941 5a3069 9f3860pcin9enafrdk 8e4e94 5b59b3eeqefpghriit
episode-07-ragnarok.webp 1536x1024 393a42 685e66fefkjknkmnjo 7f6969 6d5f65kijmklmkljhi
manager-rex-loi.webp 1024x1536 7c706c 4d4344ihhihhecc977 30282a 463a3bhggdccb9adbb
episodes/01/still-01.webp 1260x1680 958d8d 3d3a3agggeeedccbaa 2c2a2b 1e1e1e
episodes/01/still-02.webp 1672x941 211a17 0e0a09 1b1515 171210754976977655
episodes/01/still-03.webp 1024x1535 1c212e 1a1f2c78a67978a78a 3a4058 424759abdccffgiggj
episodes/02/still-01.webp 1448x1086 9b655d 4f2b27hb9hbaea9c87 341616 5b2722lcajb9g98e77
episodes/02/still-02.webp 1086x1448 1c1213 170b0b 170d0e 1b0b0d744844844744
episodes/02/still-03.webp 1535x1024 463b32 291319767a78c56c35 21181b 212423777888899699
episodes/02/still-04.webp 1448x1086 09080b 241218b9ab67834623 120c0f 0c0b0e
episodes/03/still-01.webp 1024x1536 874160 b1587duiorhlpgknei 5f3344 6d3e56mfihcfhcfhbe
episodes/03/still-02.webp 1050x1498 ac958b 6f5751pmkmihfcccaa 251516 5b4643olkjggc99967
episodes/03/still-03.webp 1122x1402 020100 0a0304 0a0506 0c0304
episodes/04/still-01.webp 1086x1448 100f11 252125777878989a9a 141113 221b1e444878a89966
episodes/05/still-01.webp 1536x1024 a7abb6 665c6almnjklihjgde 55434d 5b5a64fefffgiijklm
episodes/05/still-02.webp 1672x941 1b3a2c 3da06a9jeamgcoicmh 30664a 1f69416fb7hd9jebnh
episodes/05/still-03.webp 1025x1535 676776 5c5e6dggighihhjiik 4c4d5b 595c6dghjhhjhhjiik
episodes/05/still-04.webp 1024x1536 4f4757 312931889bbcedefef 36282d 2a242c98ababbab978
episodes/06/still-01.webp 1536x1024 95919a 77737aonpmlmjijhgh 473e40 615c61kkkhhigfggff
episodes/06/still-02.webp 1536x1024 a09ba5 73676foopnmnjfhe9b 330f1a 71696donolklihhhff
episodes/06/still-03.webp 1536x1024 8f848c 695a60jijifghfgigh 595252 585455
episodes/06/still-04.webp 1672x941 5a3069 9f3860pcin9enafrdk 8e4e94 5b59b3eeqefpghriit
episodes/06/still-05.webp 1672x941 6d5e7b 756994lkpkiokinnkp 7c628d a887b0njoplqrnstot
episodes/06/still-06.webp 1199x1312 a1a7bf b4a3absqrtrsspqolm 5b5460 776c85klojiljhjkhk
episodes/07/still-01.webp 1122x1402 321c14 5e5c67jecmihhjlckp 583341 8e5874nggnhjnglmfl
episodes/07/still-02.webp 1024x1536 625256 967682spqplmmhijef 887361 5a4847a89ecdhfehed
episodes/07/still-03.webp 1536x1024 39261b 3e2a1efb8gdafc9da8 4a3726 644b3bifcjfdhecfca
`;

/** An episode's picture by any of its file names. */
export const episodePlate = platesOf(EPISODE_PLATE_ROWS);

/** Its grounds and measures as `--pl-*` variables, for `style`. */
export const episodePlateStyle = (src: string) => blendVariables(episodePlate(src));
