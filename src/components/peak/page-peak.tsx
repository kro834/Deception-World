import { useEffect, useRef, type CSSProperties } from "react";
import { keepPeak } from "./peak-life";
import { PlateSheet } from "./plate-sheet";

/* Said here too: the sheet may land after a visit's first paint, and the layer
   must never take room in the page. */
const PLACE: CSSProperties = { position: "absolute", width: 0, height: 0, visibility: "hidden" };

const loadEngine = () =>
  import("@/lib/page-peak")
    .catch(async () => {
      const { keepRetriedImport } = await import("@/lib/chunk-retry.js");
      return keepRetriedImport(() => import("@/lib/page-peak"))();
    })
    .then(({ mountPagePeak }) => mountPagePeak);

/** Lets the page's `img[data-peak]` build itself while the reader scrolls.
 * Render it once, directly inside `<main>`: main is positioned and forms no
 * stacking context. `paused`: a pinned suit-up or a flight is running (menus,
 * dialogs and page covers are noticed without it). */
export function PagePeak({ paused = false }: { paused?: boolean }) {
  const layer = useRef<HTMLDivElement>(null);
  const life = useRef<ReturnType<typeof keepPeak> | null>(null);
  const held = useRef(paused);

  useEffect(() => {
    if (!layer.current) return;
    const kept = keepPeak(layer.current, loadEngine, () => held.current);
    life.current = kept;
    return () => {
      life.current = null;
      kept.leave();
    };
  }, []);

  useEffect(() => {
    held.current = paused;
    life.current?.sync();
  }, [paused]);

  return (
    <>
      <PlateSheet />
      <div ref={layer} className="pk-layer" aria-hidden="true" style={PLACE}>
        <div className="pk-ruler">
          <div />
        </div>
      </div>
    </>
  );
}
