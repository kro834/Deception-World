export const ULTRA_BURN: {
  readonly front: readonly [number, number];
  readonly lag: number;
  readonly reveal: number;
  readonly rimLead: number;
  readonly hold: number;
  readonly rimFade: number;
  readonly clean: readonly [number, number];
  readonly sites: { readonly fine: number; readonly coarse: number };
  readonly rate: readonly [number, number];
  readonly quiet: number;
};
export function ultraFlameColour(t: number, c: number, alpha?: number): string;
export function ultraCombustion(u: number): number;
export function ultraBurnReach(x: number, y: number, core: readonly [number, number]): number;
export function ultraBurnAt(
  x: number,
  y: number,
  core: readonly [number, number],
  reach: number,
): number;
export function ultraBurnReveal(u: number, at: number): number;
export function ultraBurnRim(u: number, at: number): number;
export function ultraBurnBand(u: number, at: number): number;
export function ultraBurnHeat(u: number): number;
export function createRexonanceUltraBurn(
  doc: Document,
  size: { width: number; height: number },
  core: readonly [number, number],
  coarse?: boolean,
): {
  draw(
    ctx: CanvasRenderingContext2D,
    u: number,
    standard: CanvasImageSource | null,
    ultra: CanvasImageSource | null,
    clock?: number,
  ): void;
  prepare(standard: CanvasImageSource, ultra: CanvasImageSource): void;
  dispose(): void;
};
