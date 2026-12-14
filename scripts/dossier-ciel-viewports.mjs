import assert from "node:assert/strict";

// Add the observed 475→478 drift case to the existing WebKit motion run.
// Keep the keyboard and reduced-motion samples as independent controls.
export function dossierCielViewports({ slug, useWebkit, normalMotion }) {
  const sizes = normalMotion
    ? [[390, 844]]
    : [
        [320, 844],
        [390, 844],
        [667, 375],
      ];
  const cases = sizes.map(([width, height]) => ({ width, height, anchorProbe: false }));
  if (useWebkit && normalMotion && slug === "zeus") {
    cases.push({ width: 320, height: 844, anchorProbe: true });
  }
  return cases;
}

// Check the final glyph sample as well as the settling loop. Never compare
// against the browser's clamped target instead of the requested offset.
export function assertZeusAnchorReading(requested, { scrollY, visible }) {
  assert.ok(
    Math.abs(scrollY - requested) <= 2,
    `Zeus anchor: expected ${requested}px, got ${scrollY}px`,
  );
  if (requested === 475) assert.ok(visible >= 5, "Zeus text missing at 475px");
}
