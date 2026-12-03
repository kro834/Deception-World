import { useCallback, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import {
  getCastSideServerSnapshot,
  getCastSideSnapshot,
  subscribeCastSide,
  type CastSide,
} from "@/lib/cast-side";
import { CAST_SIDE_RING_ORDER } from "@/lib/cast-side-pairs";
import { registerTurnGroup } from "@/lib/turn-card-engine";

/* The cast turn's free edges (手首で裏返す, owner 2026-12-03). Each turning
   card has one: a 44 px button over its lit edge, without text (its name is
   the card's own name), that turns the cast on a sideways drag, a tap, a
   click, Enter or Space. Vertical drags scroll the page (touch-action). */

export function useCastSide(): CastSide {
  return useSyncExternalStore(subscribeCastSide, getCastSideSnapshot, getCastSideServerSnapshot);
}

/** Registers an element as a group of turning cards with the engine. */
export function useTurnGroup<T extends HTMLElement>() {
  const release = useRef<(() => void) | null>(null);
  useEffect(() => () => release.current?.(), []);
  return useCallback((node: T | null) => {
    release.current?.();
    release.current = node ? registerTurnGroup(node) : null;
  }, []);
}

export function CastTurnEdge({ labelledBy, shape }: { labelledBy: string; shape: "disc" | "rect" }) {
  const side = useCastSide();
  return (
    <button
      type="button"
      className={`turn-edge is-${shape}`}
      data-turn-edge=""
      aria-pressed={side === "rider"}
      aria-labelledby={labelledBy}
    />
  );
}

/** The 六詠 ring's edges (II to VI), after VI inside the ring. The ring
    itself is the group. */
export function CastTurnEdges({ group }: { group: "rikuei" }) {
  const ref = useRef<HTMLDivElement | null>(null);
  // A layout effect: leaving the page mid-turn ends the turn (and stores the
  // side) before the next page's own layout effects read the side, so a
  // portrait opened mid-turn opens on the side the cast lands on.
  useLayoutEffect(() => {
    const root = ref.current?.parentElement;
    return root ? registerTurnGroup(root) : undefined;
  }, []);
  return (
    <div className="turn-edges" data-turn-edges={group} ref={ref}>
      {CAST_SIDE_RING_ORDER.map((key) => (
        <CastTurnEdge key={key} labelledBy={`turn-name-${key}`} shape="disc" />
      ))}
    </div>
  );
}
