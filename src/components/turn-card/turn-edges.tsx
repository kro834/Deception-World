import { useCallback, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import {
  getCastSideServerSnapshot,
  getCastSideSnapshot,
  subscribeCastSide,
  type CastSide,
} from "@/lib/cast-side";
import { CAST_SIDE_RING_ORDER } from "@/lib/cast-side-pairs";
import { registerTurnGroup } from "@/lib/turn-card-engine";
import { TURN_TRACK_SEGMENTS, TURN_TRACK_STOPS } from "@/lib/turn-track";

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

/* The ring's lit track: six arcs on the ring's own track, one between each
   pair of neighbouring portraits (I → II … VI → I). Each is drawn three
   times wide and faint for its glow and once fine, in the one gradient of
   the approved picture. Its box leaves no room for the glow on the two
   sides where it meets a neighbour, so two stretches never show at once at
   a portrait. Which of them show is the stylesheet's and the engine's: all
   on the rider side, none on the person side. No text. */
const TRACK_STROKES = ["is-halo-far", "is-halo-mid", "is-halo-near", "is-core"] as const;

function CastTurnTrack({ group }: { group: string }) {
  return (
    <div className="turn-track" aria-hidden="true">
      {TURN_TRACK_SEGMENTS.map((segment, index) => {
        const gradient = `turn-track-lit-${group}-${index}`;
        return (
          <div
            key={index}
            className="turn-track-seg"
            data-turn-seg={segment.card}
            style={{
              ["--turn-track-left" as string]: `${segment.left}%`,
              ["--turn-track-top" as string]: `${segment.top}%`,
              ["--turn-track-width" as string]: `${segment.width}%`,
              ["--turn-track-height" as string]: `${segment.height}%`,
              [`--turn-track-pad-${segment.meets[0]}` as string]: "0px",
              [`--turn-track-pad-${segment.meets[1]}` as string]: "0px",
            }}
          >
            <svg>
              <defs>
                <linearGradient
                  id={gradient}
                  gradientUnits="userSpaceOnUse"
                  x1={`${segment.x1}%`}
                  y1={`${segment.y1}%`}
                  x2={`${segment.x2}%`}
                  y2={`${segment.y2}%`}
                >
                  {TURN_TRACK_STOPS.map((stop) => (
                    <stop key={stop.offset} offset={stop.offset} stopColor={stop.color} />
                  ))}
                </linearGradient>
              </defs>
              {TRACK_STROKES.map((stroke) => (
                <ellipse
                  key={stroke}
                  className={stroke}
                  cx={`${segment.cx}%`}
                  cy={`${segment.cy}%`}
                  rx={`${segment.rx}%`}
                  ry={`${segment.ry}%`}
                  stroke={`url(#${gradient})`}
                />
              ))}
            </svg>
          </div>
        );
      })}
    </div>
  );
}

/** The 六詠 ring's lit track and its edges (II to VI), after VI inside the
    ring. The ring itself is the group. */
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
    <>
      <CastTurnTrack group={group} />
      <div className="turn-edges" data-turn-edges={group} ref={ref}>
        {CAST_SIDE_RING_ORDER.map((key) => (
          <CastTurnEdge key={key} labelledBy={`turn-name-${key}`} shape="disc" />
        ))}
      </div>
    </>
  );
}
