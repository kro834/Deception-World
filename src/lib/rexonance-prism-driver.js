/** Frame 597 of the supplied 4K shot. Pre-registered with the 571 × 1040
 * suit, including the mounting band that covers the old round buckle. */
export const REXONANCE_PRISM_DRIVER = "/rexonance-prism-driver-20261221.webp";

/** Owner's front view. Only the empty margin above and below was trimmed:
 * the tips and soles line up with the original 1040px assembly. */
export const REXONANCE_PRISM_FIGURE = "/rexonance-prism-figure-20261221.webp";

/** Arrival artwork for the regular transformation form. */
export const REXONANCE_PRISM_ARRIVAL = "/rexonance-prism-arrival-20261221.png";

// The device includes both pink retaining pairs and the metal behind them.
// The gold abdominal tabs and purple hip ribbons are separate painted parts.
export const PRISM_CLASP = [
  [372, 577], [375, 571], [378, 566], [380, 555], [383, 552], [391, 550],
  [397, 552], [398, 555], [402, 553], [411, 552], [418, 554], [421, 562],
  [419, 569], [425, 567], [435, 556], [440, 548], [475, 548], [482, 542],
  [491, 536], [532, 536], [541, 538], [553, 548], [580, 548], [590, 556],
  [601, 566], [608, 569], [606, 561], [609, 555], [616, 552], [624, 552],
  [628, 555], [632, 551], [640, 550], [646, 553], [648, 566], [651, 575],
  [649, 591], [648, 600], [644, 603], [637, 604], [632, 604], [628, 601],
  [623, 604], [616, 605], [610, 605], [606, 601], [598, 607], [582, 615],
  [550, 616], [542, 622], [533, 625], [490, 625], [481, 622], [473, 616],
  [442, 615], [430, 607], [419, 600], [415, 604], [407, 606], [396, 605],
  [390, 602], [385, 604], [378, 601], [373, 595],
];

export const PRISM_FORMS = {
  max: "/rexonance-prism-max-standing-20261222.webp",
  ultra: "/rexonance-prism-ultra-standing-20261222.webp",
};

// The three full figures share a registered driver and height. Work
// in height-registered pixels so the fire also reaches the outer ribbons.
export const PRISM_WIDTH = 1024 * 1040 / 1475;
export function prismBurn(size) {
  const width = Math.round(size.height * 1024 / 1475);
  return {
    size: { width, height: size.height },
    core: [width / 2, 367 * size.height / 1475],
    left: (size.width - width) / 2,
  };
}
