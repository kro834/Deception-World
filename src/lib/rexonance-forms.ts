import { PRISM_FORMS, REXONANCE_PRISM_FIGURE } from "./rexonance-prism-driver.js";

// MAX and ULTRA share High's standing pose and use its full 1024 × 1475 frame.
export const REXONANCE_FORM_FIGURES = {
  ...PRISM_FORMS,
  // Owner's frontal alpha cutout, head-to-toe aligned with room for both ribbons.
  excelsior: "/rexonance-forms-20261011/excelsior-cutout-20261012.webp",
} as const;
/** EXCELSIOR's picture is this much wider either side than the figure's
 * frame (it is broader and never shrunk; owner, 2026-10-12). */
export const REXONANCE_FORM_PAD = 120;

export const REXONANCE_ASSEMBLY_FORMS = {
  ...REXONANCE_FORM_FIGURES,
  prism: REXONANCE_PRISM_FIGURE,
  pad: REXONANCE_FORM_PAD,
} as const;
