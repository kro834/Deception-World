export const FORM_PLAY: {
  readonly hold: number;
  readonly step: number;
  readonly flashes: number;
};
export function createFormPlay(options: {
  kindle: number;
  end: number;
  forms: Readonly<
    Record<
      string,
      { readonly span: readonly [number, number]; readonly ms: number; readonly flash?: number }
    >
  >;
}): {
  readonly progress: number;
  readonly playing: boolean;
  readonly flash: boolean;
  step(
    form: string | undefined,
    at: number,
    dt: number,
    seen: boolean,
    ready: boolean,
    rate?: number,
  ): number;
  approach(at: number, seen: boolean): void;
  owes(form: string | undefined): boolean;
  reset(): void;
};
