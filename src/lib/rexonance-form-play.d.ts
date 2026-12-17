export const FORM_PLAY: {
  readonly hold: number;
  readonly slack: number;
  readonly step: number;
  readonly flashes: number;
  readonly dazzle: number;
  readonly enter: number;
  readonly leave: number;
  readonly rewind: number;
};
export type FormPlan = {
  readonly span: readonly [number, number];
  readonly ms: number;
  readonly kept: number;
  readonly quiet: number;
  readonly flash?: number;
};
export function formTurn(runway: HTMLElement): { at: number };
export function createFormPlay(options: {
  kindle: number;
  end: number;
  forms: Readonly<Record<string, FormPlan>>;
}): {
  readonly progress: number;
  readonly playing: boolean;
  readonly open: boolean;
  readonly finished: boolean;
  readonly glare: number;
  step(
    form: string | undefined,
    at: number,
    dt: number,
    view: number,
    ready: boolean,
    rate?: number,
    loose?: number,
  ): number;
  approach(at: number, seen: boolean): void;
  owes(form: string | undefined): boolean;
  reset(): void;
};
