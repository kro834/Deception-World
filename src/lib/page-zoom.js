// `html[data-page-zoomed]` says the reader has enlarged the page with two
// fingers. The page surfaces allow vertical panning only (touch-action:
// pan-y pinch-zoom), which also kept an enlarged page from moving sideways:
// its right-hand side could not be reached. The flag lifts that while the page
// is enlarged (styles-frosted-controls.css) and changes nothing at its own size.

const ATTRIBUTE = "data-page-zoomed";
// Browsers report scales a hair off 1 after a pinch back (the same margin as
// artwork-stage-gestures.ts).
const OWN_SIZE = 1.01;

/**
 * Keep the flag in step with the visual viewport and return a disposer.
 * @param {Document} [doc]
 */
export function watchPageZoom(doc = document) {
  const viewport = doc.defaultView?.visualViewport;
  if (!viewport) return () => {};
  const root = doc.documentElement;
  const sync = () => {
    const zoomed = viewport.scale > OWN_SIZE;
    if (zoomed !== root.hasAttribute(ATTRIBUTE)) root.toggleAttribute(ATTRIBUTE, zoomed);
  };
  sync();
  viewport.addEventListener("resize", sync);
  return () => {
    viewport.removeEventListener("resize", sync);
    root.removeAttribute(ATTRIBUTE);
  };
}
