import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
const dir = process.argv[2];
if (!dir) throw new Error("Usage: node scripts/summarize-gallery-entry-assets.mjs OUTPUT_DIR");
const files = (await readdir(dir))
  .filter((name) => /-(?:direct|revisit|world)-\d+\.json$/.test(name))
  .sort();
const records = [];
for (const file of files) {
  const row = JSON.parse(await readFile(join(dir, file), "utf8"));
  const assetPaths = Array.from(
    { length: 9 },
    (_, i) => `/gallery/stickers/sticker-${String(i + 1).padStart(2, "0")}.webp`,
  );
  const expectedId = row.scenario === "revisit" ? "g02" : "g03";
  assetPaths.unshift(`/gallery/${expectedId}-480.webp`);
  for (const asset of assetPaths) {
    const resources = (row.resources || []).filter((x) => new URL(x.name).pathname === asset);
    const requests = (row.requests || []).filter((x) => new URL(x.url).pathname === asset);
    const prior = (row.preparationRequests || []).filter((x) => new URL(x.url).pathname === asset);
    const belongsToAsset = (event) =>
      [event.src, event.resolvedSrc].some(
        (source) => source && new URL(source, row.base).pathname === asset,
      );
    const decode = (row.decode || []).filter(belongsToAsset);
    records.push({
      engine: row.engine,
      scenario: row.scenario,
      run: row.run,
      asset,
      observed:
        resources.length > 0
          ? "resource-timing"
          : requests.length > 0
            ? "request-only"
            : "not-observed",
      start: resources[0]?.startTime ?? null,
      end: resources[0]?.responseEnd ?? null,
      transferSize: resources[0]?.transferSize ?? null,
      timingCacheHint: resources.some((x) => x.transferSize === 0)
        ? "zero-transfer"
        : "not-confirmed",
      priorRequestCount: prior.length,
      requestStatuses: requests.map((x) => x.failure || x.status),
      preparationDecode: (row.preparationDecode || []).filter(belongsToAsset),
      decode: decode.map((x) => ({
        startedAt: x.startedAt,
        decodedAt: x.decodedAt,
        status: x.status,
        source: x.source,
        timeOrigin: x.timeOrigin,
      })),
    });
  }
}
await writeFile(join(dir, "asset-summary.json"), JSON.stringify(records, null, 2));
const cols = [
  "engine",
  "scenario",
  "run",
  "asset",
  "observed",
  "start",
  "end",
  "transferSize",
  "timingCacheHint",
  "priorRequestCount",
  "requestStatuses",
  "preparationDecode",
  "decode",
];
await writeFile(
  join(dir, "asset-summary.csv"),
  [
    cols,
    ...records.map((r) =>
      cols.map((k) => (typeof r[k] === "object" ? JSON.stringify(r[k]) : r[k])),
    ),
  ]
    .map((row) => row.map((value) => `"${String(value ?? "").replaceAll('"', '""')}"`).join(","))
    .join("\n") + "\n",
);
