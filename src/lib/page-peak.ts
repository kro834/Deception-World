/** The light the facets carry while a picture builds itself. */
export type PeakTone = "ice" | "gold" | "violet";

export type PagePeak = {
  /** A pinned suit-up or an open modal dialog: stop drawing, free the buffer, show the image. */
  setPaused(on: boolean): void;
  /** Remove the canvas and the listeners, show every image, lose the context. */
  dispose(): void;
  /** For the tests. */
  stats(): { prints: number; bufferPixels: number; textureBytes: number; frames: number };
};

/** Builds the `img[data-peak]` pictures inside `root` while the reader
 * scrolls, on one canvas inside `host` (`.pk-layer`). Null where it cannot
 * run (no WebGL2): the finished pictures stand. The engine is not in yet, so
 * they stand everywhere. */
export function mountPagePeak(root: HTMLElement, host: HTMLElement): PagePeak | null {
  void root;
  void host;
  return null;
}
