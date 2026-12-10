export function loadDirectFormSheets<T>(
  sources: Readonly<Record<string, string>>,
  key: string,
  intermediate: string | undefined,
  picture: (url: string, priority: "high") => Promise<T>,
): Promise<Record<string, T>>;
type Form = "max" | "ultra" | "excelsior";
export const ULTRA_ENTRY: {
  readonly build: readonly [number, number];
  readonly surge: readonly [number, number];
  readonly burn: readonly [number, number];
};
export const MAX_ENTRY: {
  readonly build: readonly [number, number];
  readonly blast: readonly [number, number];
};
export const ULTRA_ENTRY_MORE: { readonly fine: number; readonly coarse: number };
export const ULTRA_ENTRY_INRUSH: { readonly fine: number; readonly coarse: number };
export function rexonanceLanding(
  form: Form,
  x: number,
  y: number,
  coreX: number,
  coreY: number,
): number;
export function createRexonanceDirectAssembly(
  doc: Document,
  size: { width: number; height: number },
  core: readonly [number, number],
  pad: number,
  coarse: boolean,
): {
  draw(
    ctx: CanvasRenderingContext2D,
    progress: number,
    form: Form,
    under: CanvasImageSource,
    driver: CanvasImageSource | null,
    target: CanvasImageSource | null,
    /** ULTRA and MAX: the standard suit's art (its suit-up, then the burn
     * or the blast). */
    standard?: CanvasImageSource | null,
    /** The canvas's reach above the figure (MAX's blast stays inside it). */
    room?: number,
  ): void;
  dispose(): void;
};
export function createRexonanceWearerFit(
  doc: Document,
  size: { width: number; height: number },
  under: CanvasImageSource,
  figure: CanvasImageSource,
  pieces: readonly {
    id: string;
    group: string;
    ax: number;
    ay: number;
    x: number;
    y: number;
    w: number;
    h: number;
    contact: number;
  }[],
  atlas?: CanvasImageSource | null,
): { at(progress: number): CanvasImageSource; dispose(): void };
