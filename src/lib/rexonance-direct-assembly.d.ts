export function loadDirectFormSheets<T>(
  sources: Readonly<Record<string, string>>,
  key: string,
  intermediate: string | undefined,
  picture: (url: string, priority: "high") => Promise<T>,
): Promise<Record<string, T>>;
type Form = "max" | "ultra" | "excelsior";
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
