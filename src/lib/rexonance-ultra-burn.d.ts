export const ULTRA_BURN: {
  readonly front: readonly [number, number];
  readonly lag: number;
  readonly reveal: number;
  readonly rimLead: number;
  readonly hold: number;
  readonly rimFade: number;
  readonly clean: readonly [number, number];
  readonly blaze: readonly [number, number, number];
  readonly swell: number;
  readonly embers: number;
  readonly release: number;
  readonly settle: readonly [number, number];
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
export function ultraBurnBlaze(u: number): number;
export function ultraBurnEmbers(u: number, at: number): number;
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
/** The tongues' sheet geometry (shapes per tone, a tongue's cell). */
export const FLAME_TONGUES: { readonly shapes: number; readonly width: number; readonly height: number };
/** Paints `tones` rows of the tongues into `image`, coloured by `colour`
 * (tone, temperature 0 – 1) → rgb 0 – 1; `layered` (ULTRA's): the heat in
 * layers, the fringe a halo (unset: as MAX's). */
export function paintFlameTongues(
  image: ImageData,
  tones: number,
  colour: (tone: number, t: number) => readonly number[],
  layered?: boolean,
): void;
