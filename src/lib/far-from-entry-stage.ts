import type { FarFromStageKey } from "./far-from-saga-artwork.ts";

/** Gate clock knots, aligned to the page's assembly beats and final form overwrite. */
export const FAR_FROM_ENTRY_ASSEMBLY_CLOCK = [
  [0, 0],
  [640, 0.07],
  [1020, 0.16],
  [1700, 0.62],
  [2420, 0.82],
  [2700, 0.915],
  [3240, 0.975],
] as const;

export function farFromEntryAssemblyProgress(elapsed: number): number {
  const clock = FAR_FROM_ENTRY_ASSEMBLY_CLOCK;
  const time = Math.max(0, Math.min(clock.at(-1)![0], Number.isFinite(elapsed) ? elapsed : 0));
  for (let index = 1; index < clock.length; index += 1) {
    const [endTime, endProgress] = clock[index];
    if (time <= endTime) {
      const [startTime, startProgress] = clock[index - 1];
      const ratio = (time - startTime) / (endTime - startTime);
      return startProgress + (endProgress - startProgress) * ratio;
    }
  }
  return clock.at(-1)![1];
}

export function farFromEntryForm(stage: FarFromStageKey): string {
  return stage === "middle" ? "standard" : stage;
}

export function farFromEntryFallbackArt(stage: FarFromStageKey): string {
  switch (stage) {
    case "middle": return "/far-from-suit-20261023/figure.webp";
    case "high": return "/far-from-suit-20261023/high.webp";
    case "xhigh": return "/far-from-suit-20261023/xhigh.webp";
    case "max": return "/far-from-suit-20261023/max.webp";
    case "ultra": return "/far-from-ultra-20261022/ultra-interface-768.webp";
  }
}
