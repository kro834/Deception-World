import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";

export const probeActionTimeoutMs = 15_000;

// Each side runs in its own context, sequentially. Never pass a delay above
// the signed 32-bit limit to Node, which would turn it into a 1 ms timeout.
export function probeTimeoutMs({ engines, profiles, routes, samples, baseline }) {
  const count = engines.length * profiles.length * routes.length * samples * (baseline ? 2 : 1);
  return Math.min(2 ** 31 - 1, Math.max(30 * 60_000, count * probeActionTimeoutMs));
}

// Store only the new observations after each sample. A stopped probe leaves
// independently readable records, never an incomplete final probe.json.
export async function createProbeWriter(output) {
  await mkdir(output, { recursive: true });
  const directory = await mkdtemp(join(output, "partial-"));
  let saved = 0;

  async function publish(file, data, indent) {
    const pending = join(directory, `${basename(file)}.tmp`);
    await writeFile(pending, `${JSON.stringify(data, null, indent)}\n`, { flag: "wx" });
    await rename(pending, file);
  }

  return {
    async checkpoint(runs) {
      const batch = runs.slice(saved);
      if (!batch.length) return;
      const file = `${String(saved + 1).padStart(6, "0")}.json`;
      await publish(join(directory, file), { status: "partial", runs: batch });
      saved = runs.length;
    },
    async finish(report) {
      await publish(join(output, "probe.json"), report, 2);
      try {
        await rm(directory, { recursive: true, force: true });
      } catch (error) {
        console.warn(`Probe report saved. Checkpoint cleanup failed: ${error.message}`);
      }
    },
  };
}
