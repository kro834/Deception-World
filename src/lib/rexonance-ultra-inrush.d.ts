type Span = readonly [number, number];
type Beats = { readonly in: Span; readonly out: Span };
export const ULTRA_INRUSH: {
  readonly scroll: Beats;
  readonly entry: Beats;
  readonly flight: Span;
  readonly currents: readonly (readonly [number, number])[];
  readonly reactor: number;
  readonly packets: number;
  readonly stream: number;
  readonly stagger: { readonly step: number; readonly ramp: number };
  readonly order: readonly number[];
  readonly count: { readonly full: number; readonly light: number; readonly low: number };
  readonly bloom: number;
  readonly room: number;
};
export function ultraInrushGain(q: number, beats?: Beats): number;
export function ultraInrushCurrent(gain: number, r: number): number;
export function ultraInrushHud(q: number, total: number): [number, number];
export function ultraInrushCount(budget: { large: number }): number;
export function ultraInrushRoom(point: number): number;
export type UltraInrush = {
  readonly live: number;
  draw(
    ctx: CanvasRenderingContext2D,
    gain: number,
    clock: number,
    point: number,
    bounds?: ArrayLike<number> | null,
    share?: number,
  ): void;
  dispose(): void;
};
export function createRexonanceUltraInrush(
  doc: Document,
  landings: ArrayLike<number>,
  core: readonly [number, number],
  count: number,
): UltraInrush;
