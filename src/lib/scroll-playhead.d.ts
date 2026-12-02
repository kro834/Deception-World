export const PLAYHEAD: Readonly<{
  omega: number;
  omegaTouch: number;
  lag: number;
  cut: number;
  settle: number;
  dtMin: number;
  dtMax: number;
}>;

export class ScrollPlayhead {
  constructor(omega?: number);
  omega: number;
  /** The progress shown (−1: nothing shown yet). */
  x: number;
  /** Its velocity (progress / s). */
  v: number;
  /** The scroll's progress it chases. */
  target: number;
  reset(): void;
  snap(target: number): number;
  readonly settled: boolean;
  follow(target: number, dtMs: number, omega?: number): number;
}
