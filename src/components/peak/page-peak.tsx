import { useEffect, useRef, type CSSProperties } from "react";
import type { startPeak } from "./peak-life";
import { PlateSheet } from "./plate-sheet";

/* Said here too: the sheet may land after a visit's first paint, and the layer
   must never take room in the page. */
const PLACE: CSSProperties = { position: "absolute", width: 0, height: 0, visibility: "hidden" };

/** Lets the page's `img[data-peak]` build itself while the reader scrolls.
 * Render it once, directly inside `<main>`: main is positioned and forms no
 * stacking context. `paused`: a pinned suit-up or a flight is running (menus,
 * dialogs and page covers are noticed without it). */
export function PagePeak({ paused = false }: { paused?: boolean }) {
  const layer = useRef<HTMLDivElement>(null);
  const life = useRef<ReturnType<typeof startPeak> | null>(null);
  const held = useRef(paused);

  useEffect(() => {
    // The finished pictures stand from the start: what builds them can wait.
    let left = false;
    const start = () =>
      import("./peak-life").then(
        ({ startPeak }) => {
          if (!left && layer.current) life.current = startPeak(layer.current, () => held.current);
        },
        () => undefined,
      );
    (window.requestIdleCallback ?? window.setTimeout)(start);
    return () => {
      left = true;
      life.current?.leave();
      life.current = null;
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
