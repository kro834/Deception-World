import { useEffect, useLayoutEffect, useState } from "react";
import { flushSync } from "react-dom";
import {
  PRISM_CLASP,
  REXONANCE_PRISM_ARRIVAL,
  REXONANCE_PRISM_DRIVER,
  REXONANCE_PRISM_FIGURE,
} from "@/lib/rexonance-prism-driver.js";

/** Spend the existing blackout preparing the regular entry, without
 * delaying the call or fetching the map for other forms and still tiers. */
export function RexonancePrismPreload() {
  useEffect(() => {
    void import("@/lib/rexonance-prism-growth").catch(() => undefined);
  }, []);
  return (
    <>
      <link rel="preload" as="image" href={REXONANCE_PRISM_FIGURE} fetchPriority="high" />
      <link rel="preload" as="image" href={REXONANCE_PRISM_ARRIVAL} fetchPriority="high" />
    </>
  );
}

// Give the first paint the precise device contour of the growth mask,
// even while the canvas is decoding. No second driver asset is involved.
const clasp = "polygon(" + PRISM_CLASP.map(([x, y]) =>
  (100 * x / 1024).toFixed(4) + "% " + (100 * y / 1475).toFixed(4) + "%"
).join(", ") + ")";

// A cached image can finish before hydration. A missing or rejected image
// must leave both the assembled suit and its separate buckle in place.
function markReady(image: HTMLImageElement | null) {
  if (image?.complete && image.naturalWidth) image.dataset.ready = "";
}

/** High also forms under the MAX and ULTRA burns. The whole painting also backs
 * the still tiers and the original assembly if the growth surface fails. */
export function RexonanceDriver({ hidden }: { hidden?: boolean }) {
  return (
    <>
      <img
        className="rx-prism-driver"
        width={571}
        height={1040}
        src={REXONANCE_PRISM_DRIVER}
        alt=""
        aria-hidden="true"
        draggable={false}
        hidden={hidden}
        onError={(event) => { event.currentTarget.style.visibility = "hidden"; }}
      />
      <img
        ref={markReady}
        style={{ "--rx-clasp": clasp } as React.CSSProperties}
        className="rx-prism-finish"
        width={1024}
        height={1475}
        src={REXONANCE_PRISM_FIGURE}
        alt=""
        aria-hidden="true"
        draggable={false}
        hidden={hidden}
        decoding="async"
        onLoad={(event) => markReady(event.currentTarget)}
        onError={(event) => { delete event.currentTarget.dataset.ready; }}
      />
      <canvas
        className="rx-prism-growth"
        width={0}
        height={0}
        aria-hidden="true"
        hidden={hidden}
      />
    </>
  );
}

/** The driver and the finished painting on the page's runway (1.6 MB with the
 * arrival art), from the reader's first scroll on. The runway stands about ten
 * phone screens down, and its other sheets already wait for a scroll past the
 * hero. The first scroll event comes before that one: this listener captures
 * on the window and commits at once, so the scene always finds the painting
 * and its canvas in place when its preparation begins. A page restored or
 * linked further down, or a view that already reaches near the runway, has
 * them from the start. */
export function RunwayDriver() {
  const [wanted, setWanted] = useState(false);
  useLayoutEffect(() => {
    const runway = document.getElementById("assembly-runway");
    if (wanted || !runway) return;
    if (window.scrollY > 0 || typeof IntersectionObserver !== "function") {
      setWanted(true);
      return;
    }
    const want = () => flushSync(() => setWanted(true));
    const onScroll = () => { if (window.scrollY > 0) want(); };
    // Wider than the engine's own warm-up (3.5 screens), and observed first.
    const near = new IntersectionObserver(
      (entries) => { if (entries.some((entry) => entry.isIntersecting)) want(); },
      { rootMargin: `${window.innerHeight * 4}px 0px` },
    );
    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    near.observe(runway);
    return () => {
      window.removeEventListener("scroll", onScroll, { capture: true });
      near.disconnect();
    };
  }, [wanted]);
  return wanted ? <RexonanceDriver /> : null;
}
