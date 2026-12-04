import type { LabRider } from "./transformation-lab-state.js";
import type { RexonanceAssemblyConfig } from "./rexonance-resonance.js";
import { importWithRetry } from "./chunk-retry.js";

/* Each engine chunk loads through importWithRetry: a failed chunk stays failed
   under its URL in the browser's module map, so the stage's 再読み込み could
   never load it again with a plain import() (see chunk-retry.js). */
export async function loadLabConfig(
  rider: LabRider,
  isCancelled?: () => boolean,
): Promise<RexonanceAssemblyConfig> {
  const options = { isCancelled };
  switch (rider) {
    case "far-from":
      return (
        await importWithRetry(() => import("./far-from-assembly-engine"), options)
      ).farFromAssemblyConfig();
    case "illusionculum": {
      const [engine, accents, suit] = await Promise.all([
        importWithRetry(() => import("./illusionculum-assembly-engine"), options),
        importWithRetry(() => import("./illusionculum-scroll-accents"), options),
        importWithRetry(() => import("./illusionculum-suit"), options),
      ]);
      const config = engine.illusionculumAssemblyConfig();
      const compact = window.matchMedia("(any-pointer: coarse), (max-width: 767px)").matches;
      config.accents = accents.createIllusionculumScrollAccents({
        size: suit.ILLUSIONCULUM_SUIT_SIZE,
        pieces: suit.ILLUSIONCULUM_SUIT_PIECES,
        core: suit.ILLUSIONCULUM_SUIT_MARKS.core,
        seams: suit.ILLUSIONCULUM_SUIT_SEAMS,
        budget: accents.illusionculumScrollAccentBudget(window, { compact, entry: false }),
      });
      return config;
    }
    case "meta-unitas":
      return (
        await importWithRetry(() => import("./meta-unitas-rx-engine"), options)
      ).metaUnitasAssemblyConfig();
    default:
      return (
        await importWithRetry(() => import("./transformation-lab-rexonance"), options)
      ).rexonanceLabConfig();
  }
}
