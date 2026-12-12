type Segment = { id: string; top: number; span: number };
type ReadingAnchor = { id: string; fraction: number };

/** Keep a semantic position, not an obsolete portrait pixel offset. */
export function rexonanceReadingAnchor(
  segments: readonly Segment[],
  y: number,
): ReadingAnchor | null {
  // The browser rounds a fragment landing to a device pixel. It can sit a
  // fraction of a CSS pixel before the chapter or the end of the movie.
  const segment = [...segments].reverse().find((item) => y >= item.top - 1);
  if (!segment) return null;
  return {
    id: segment.id,
    fraction: y <= segment.top + 1 ? 0 : Math.min(1, (y - segment.top) / Math.max(1, segment.span)),
  };
}

export function rexonanceReadingOffset(
  segments: readonly Segment[],
  anchor: ReadingAnchor,
): number | null {
  const segment = segments.find((item) => item.id === anchor.id);
  return segment ? segment.top + segment.span * anchor.fraction : null;
}

/** The auto transformation movie, playing, places the page itself on every
 * frame, measured in the new layout (src/lib/assembly-movie.ts): a restore
 * would put the page back where the movie stood when the window changed —
 * a jump backwards mid-movie, and a scroll the movie reads as the reader's
 * (owner, 2026-10-23: 「自動変身再生が必ず読み込まれ、正常に動作する様にして。」). */
export function rexonanceMoviePlaying(page: ParentNode) {
  return Boolean(page.querySelector('.rzn-movie[data-state="playing"]'));
}

/** Width-changing reflow only. Toolbar height changes and pinch zoom never
 * move the reader. The scroll handler only records a number; layout is read
 * after resize/ResizeObserver, not on each scrolling animation frame. While
 * the auto transformation movie plays, the movie keeps the place. */
export function mountRexonanceReadingPosition(page: HTMLElement) {
  const pathname = window.location.pathname;
  let width = innerWidth;
  let y = scrollY;
  let segments: Segment[] = [];
  let previous: Segment[] = [];
  let frame = 0;
  let restoring = false;
  let disposed = false;
  const measure = () => {
    const sections = [
      ...page.querySelectorAll<HTMLElement>(".rxs-section[id], #assembly, #assembly-runway"),
    ]
      .flatMap((el) => {
        const top = el.getBoundingClientRect().top + scrollY;
        const height = el.offsetHeight;
        const frame =
          el.id === "assembly-runway" ? el.querySelector<HTMLElement>(".rzn-frame") : null;
        const style = frame && getComputedStyle(frame);
        if (frame && style?.position === "sticky" && height > frame.offsetHeight) {
          // Match the movie and scroll renderer, including the frame's
          // height cap. Give the interval from the final frame to the
          // next chapter its own span so it cannot stretch the movie.
          const start = top - (parseFloat(style.top) || 0);
          const travel = height - frame.offsetHeight;
          return [
            { id: el.id, top: start, height: travel },
            { id: "assembly-replay", top: start + travel, height: frame.offsetHeight },
          ];
        }
        // A native chapter link lands below the fixed bar. At #stages this
        // offset otherwise puts the reader back on the previous runway.
        const margin = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
        return [{ id: el.id, top: top - margin, height }];
      })
      .sort((a, b) => a.top - b.top);
    return sections.map((section, i) => ({
      id: section.id,
      top: section.top,
      span: Math.max(1, (sections[i + 1]?.top ?? section.top + section.height) - section.top),
    }));
  };
  const cancel = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    restoring = false;
  };
  const refresh = () => {
    if (restoring || width !== innerWidth || disposed) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      frame = 0;
      segments = measure();
    });
  };
  const restore = (anchor: ReadingAnchor | null, expected?: number) => {
    cancel();
    restoring = true;
    const hash = window.location.hash;
    let lastTop: number | undefined;
    // On WebKit, the header reserve and the cards above the chapter can
    // each change one frame after the first landing. Only follow a moving
    // chapter start, never a movie position or a reader inside a section.
    let follow =
      anchor?.fraction === 0 && anchor.id !== "assembly-runway" && anchor.id !== "assembly-replay"
        ? 2
        : 0;
    const align = () => {
      frame = 0;
      if (disposed) return;
      segments = measure();
      const top = anchor && rexonanceReadingOffset(segments, anchor);
      const keep =
        window.location.pathname === pathname &&
        window.location.hash === hash &&
        (visualViewport?.scale ?? 1) === 1 &&
        (expected == null || Math.abs(scrollY - expected) <= 1) &&
        !rexonanceMoviePlaying(page);
      if (keep && typeof top === "number" && top !== lastTop) {
        if (lastTop == null || Math.abs(scrollY - top) > 1) scrollTo({ top, behavior: "instant" });
        lastTop = top;
        expected = scrollY;
        if (follow > 0) {
          follow -= 1;
          frame = requestAnimationFrame(align);
        }
      }
      y = scrollY;
      restoring = frame !== 0;
    };
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(align);
    });
  };
  const turn = () => {
    if (width === innerWidth || (visualViewport?.scale ?? 1) !== 1) return false;
    previous = segments;
    width = innerWidth;
    return true;
  };
  const resize = () => {
    if (!turn()) return;
    // A movie can place its final frame and stop before align runs.
    // Refresh the layout without restoring its pre-turn progress.
    restore(rexonanceMoviePlaying(page) ? null : rexonanceReadingAnchor(segments, y));
  };
  const followHistory = () => {
    // History can arrive between a width change and its resize event. The
    // restored position replaces the movie's last scroll in either order.
    y = scrollY;
    const turned = turn();
    const { hash } = window.location;
    const id = hash.slice(1);
    // Only recognise a pixel-rounded chapter start from the last layout.
    // A reader's scroll within a chapter belongs to history as saved.
    if (
      (visualViewport?.scale ?? 1) === 1 &&
      window.location.pathname === pathname &&
      id !== "assembly-runway" &&
      id !== "assembly-replay" &&
      previous.some((item) => item.id === id && Math.abs(item.top - y) <= 1)
    ) {
      restore({ id, fraction: 0 }, y);
    } else if (turned || restoring) {
      cancel();
      refresh();
    }
  };
  const scroll = () => {
    if (!restoring) y = scrollY;
  };
  // An actual new gesture always wins over restoring the previous one.
  const gestures = ["pointerdown", "touchstart", "wheel", "keydown"] as const;
  const interrupt = () => {
    if (restoring) {
      cancel();
      y = scrollY;
      refresh();
    }
  };
  // The seek moves the page synchronously. Its input can arrive before
  // either scroll or resize, even after it has measured the new runway.
  const seek = (event: Event) => {
    if (event.target !== page.querySelector(".rzn-movie-seek input")) return;
    const turned = turn();
    if (restoring) interrupt();
    else {
      y = scrollY;
      if (turned) refresh();
    }
  };
  segments = measure();
  const observer = new ResizeObserver(refresh);
  observer.observe(page);
  window.addEventListener("resize", resize);
  window.addEventListener("popstate", followHistory);
  window.addEventListener("scroll", scroll, { passive: true });
  page.addEventListener("input", seek, { passive: true });
  for (const event of gestures) window.addEventListener(event, interrupt, { passive: true });
  return () => {
    disposed = true;
    cancel();
    observer.disconnect();
    window.removeEventListener("resize", resize);
    window.removeEventListener("popstate", followHistory);
    window.removeEventListener("scroll", scroll);
    page.removeEventListener("input", seek);
    for (const event of gestures) window.removeEventListener(event, interrupt);
  };
}
