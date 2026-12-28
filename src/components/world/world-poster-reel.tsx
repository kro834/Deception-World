import { usePosterAction, watchPosterSwipe } from "@/lib/poster-swipe";
import { useEffect, useRef, type CSSProperties, type KeyboardEvent } from "react";

// The same contact sheet supplies the miniature prints and the diffuse light
// behind the full-size artwork. Only a selected print needs a full image.
function tile(index: number) {
  return {
    backgroundPosition: `${((index % 8) / 7) * 100}% ${(Math.floor(index / 8) / 3) * 100}%`,
  };
}

export function PosterLight({ index }: { index: number }) {
  return <i className="world-print-light" aria-hidden="true" style={tile(index)} />;
}

type ReelProps = {
  posters: readonly { src: string; alt: string }[];
  current: number;
  previous: number | null;
  busy: boolean;
  select: (index: number) => Promise<void>;
};

export function WorldPosterReel({ posters, current, previous, busy, select }: ReelProps) {
  const target = useRef<{ index: number } | null>(null);
  const reel = useRef<HTMLDivElement>(null);
  const wrap = (index: number) => (index + posters.length) % posters.length;
  const advance = previous === null ? 0 : wrap(current - previous);
  const direction = advance > posters.length / 2 ? -1 : Math.sign(advance);
  const choose = async (index: number) => {
    // A → B → A can leave two requests for the same number in flight.
    const request = { index };
    target.current = request;
    try {
      await select(index);
    } finally {
      if (target.current === request) target.current = null;
    }
  };

  // Both surfaces share the keyboard's pending target. A burst of swipes
  // advances even if the first new poster is still being decoded.
  const step = usePosterAction((delta: -1 | 1) => {
    void choose(wrap((target.current?.index ?? current) + delta));
  });
  useEffect(() => {
    const strip = reel.current;
    const print = strip?.closest(".world-poster-stage")?.querySelector<HTMLElement>("#poster-stage");
    const stopStrip = watchPosterSwipe(strip, { onSwipe: step });
    const stopPrint = watchPosterSwipe(print ?? null, { onSwipe: step });
    return () => {
      stopStrip();
      stopPrint();
    };
  }, [step]);

  // A single Tab stop. Key repeats move relative to the requested print even
  // when a previous request has not finished decoding yet.
  function move(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const from = target.current?.index ?? current;
    let next: number;
    switch (event.key) {
      case "ArrowLeft":
        next = wrap(from - 1);
        break;
      case "ArrowRight":
        next = wrap(from + 1);
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = posters.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    void choose(next);
  }

  return (
    <div
      className="world-print-reel"
      ref={reel}
      data-turn={direction === 0 ? undefined : direction > 0 ? "next" : "previous"}
      role="group"
      aria-label="ポスターを選ぶ"
      aria-busy={busy}
      onKeyDown={move}
    >
      {[-3, -2, -1, 0, 1, 2, 3].map((offset) => {
        const index = wrap(current + offset);
        const art = posters[index];
        return (
          <button
            key={offset}
            type="button"
            className="world-print-key"
            aria-label={`${index + 1} / ${posters.length} ${art.alt}`}
            aria-current={offset === 0 ? "true" : undefined}
            tabIndex={offset === 0 ? 0 : -1}
            style={{ "--step": offset, "--distance": Math.abs(offset) } as CSSProperties}
            onClick={(event) => {
              if (event.currentTarget === document.activeElement) {
                reel.current
                  ?.querySelector<HTMLButtonElement>("[aria-current]")
                  ?.focus({ preventScroll: true });
              }
              void choose(index);
            }}
          >
            <span aria-hidden="true" key={art.src} style={tile(index)}>
              {String(index + 1).padStart(2, "0")}
            </span>
          </button>
        );
      })}
    </div>
  );
}
