export const MAX_BLAST: {
  readonly ignite: readonly [number, number];
  readonly front: readonly [number, number];
  readonly floor: readonly [number, number];
  readonly catch: number;
  readonly lead: number;
  readonly band: readonly [number, number];
  readonly charLag: number;
  readonly charRun: number;
  readonly cracks: readonly [number, number];
  readonly draw: readonly [number, number];
  readonly swell: readonly [number, number];
  readonly burst: number;
  readonly flash: readonly [number, number];
  readonly reveal: readonly [number, number];
  readonly debris: readonly [number, number];
  readonly glow: readonly [number, number];
  readonly shade: number;
  readonly clear: readonly [number, number];
  readonly quiet: number;
  readonly plates: { readonly fine: number; readonly coarse: number };
  readonly sparks: { readonly fine: number; readonly coarse: number };
};
export function maxFlameColour(t: number, alpha?: number): string;
export function maxBlastReach(x: number, y: number, core: readonly [number, number]): number;
export function maxBlastLit(r: number): number;
export function maxBlastFire(u: number, at: number): number;
export function maxBlastGlow(u: number, at: number): number;
export function maxBlastChar(u: number, at: number): number;
export function maxBlastReveal(u: number, r: number): number;
export function maxBlastSwell(u: number): number;
export function maxBlastDraw(u: number): number;
export function maxBlastCracks(u: number, r: number): number;
export function maxBlastGlowing(u: number): number;
export function maxBlastFlash(u: number): number;
export function maxBlastRoar(u: number): number;
export function maxBlastShade(u: number): number;
export function maxBlastHeat(u: number): number;
export function createRexonanceMaxBlast(
  doc: Document,
  size: { width: number; height: number },
  core: readonly [number, number],
  coarse?: boolean,
): {
  draw(
    ctx: CanvasRenderingContext2D,
    u: number,
    standard: CanvasImageSource | null,
    max: CanvasImageSource | null,
    clock?: number,
    bounds?: ArrayLike<number> | null,
    flashes?: boolean,
  ): void;
  resetHeat(): void;
  prepare(standard: CanvasImageSource, max: CanvasImageSource, inSteps?: boolean): boolean;
  dispose(): void;
};
