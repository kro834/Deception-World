import type { LabRider } from "./transformation-lab-state.js";
import type { RexonanceAssemblyConfig } from "./rexonance-resonance.js";
import { keepRetriedImport } from "./chunk-retry.js";

/* Each engine chunk loads through importWithRetry: a failed chunk stays failed
   under its URL in the browser's module map, so the stage's 再読み込み could
   never load it again with a plain import() (see chunk-retry.js). The module
   a retry brought is kept per loader: every later stage run (each rider
   switch) would otherwise meet the failed URL again, wait out the backoff and
   download the chunk under one more fresh URL. */
const farFromEngine = keepRetriedImport(() => import("./far-from-assembly-engine"));
const illusionculumEngine = keepRetriedImport(() => import("./illusionculum-assembly-engine"));
const illusionculumAccents = keepRetriedImport(() => import("./illusionculum-scroll-accents"));
const illusionculumSuit = keepRetriedImport(() => import("./illusionculum-suit"));
const metaUnitasEngine = keepRetriedImport(() => import("./meta-unitas-rx-engine"));
const rexonanceLab = keepRetriedImport(() => import("./transformation-lab-rexonance"));

export async function loadLabConfig(
  rider: LabRider,
  isCancelled?: () => boolean,
): Promise<RexonanceAssemblyConfig> {
  const options = { isCancelled };
  switch (rider) {
    case "far-from":
      return (await farFromEngine(options)).farFromAssemblyConfig();
    case "illusionculum": {
      const [engine, accents, suit] = await Promise.all([
        illusionculumEngine(options),
        illusionculumAccents(options),
        illusionculumSuit(options),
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
      return (await metaUnitasEngine(options)).metaUnitasAssemblyConfig();
    default:
      return (await rexonanceLab(options)).rexonanceLabConfig();
  }
}
