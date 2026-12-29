/** The visitor's own choice of the wide colours (display-p3 rules).
 * Chrome reports (color-gamut: p3) only for a screen that covers 90% of P3.
 * Adobe RGB covers 88%, so such a monitor counts as sRGB and nothing can tell
 * the two apart. The choice is applied before paint by COLOUR_RANGE_SCRIPT
 * (device-profile-gate.js); nobody else's page changes. */
export const COLOUR_RANGE_KEY = "deception-world:colour-range:v1";
export type ColourRange = "unavailable" | "disabled" | "off" | "on";

const P3 = "(color-gamut: p3)";
const MONITOR = "(hover: hover) and (pointer: fine)";
const DEFAULT_COLOURS = "(forced-colors: none) and (prefers-contrast: no-preference)";

/** Offered only where it can matter: a P3 screen has the colours already. */
export function getColourRange(): ColourRange {
  const root = document.documentElement;
  if (
    root.dataset.worldEffects === "economy" ||
    !window.matchMedia(MONITOR).matches ||
    window.matchMedia(P3).matches
  )
    return "unavailable";
  // The wide-colour styles and canvas output use the same accessibility gate.
  if (!window.matchMedia(DEFAULT_COLOURS).matches) return "disabled";
  return root.dataset.colourRange === "wide" ? "on" : "off";
}

export function subscribeColourRange(changed: () => void) {
  const queries = [P3, MONITOR, DEFAULT_COLOURS].map((query) => window.matchMedia(query));
  for (const query of queries) query.addEventListener("change", changed);
  return () => {
    for (const query of queries) query.removeEventListener("change", changed);
  };
}

/** Reloads like 描画品質, so every sheet and canvas starts from one state. */
export function setWideColours(wide: boolean) {
  try {
    if (wide) window.localStorage.setItem(COLOUR_RANGE_KEY, "wide");
    else window.localStorage.removeItem(COLOUR_RANGE_KEY);
  } catch {
    return;
  }
  window.location.reload();
}
