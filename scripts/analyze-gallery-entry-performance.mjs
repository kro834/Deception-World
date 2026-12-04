import { readdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { analyzeGalleryEntryVideo } from "./gallery-entry-pixels.mjs";
const dir = process.argv[2];
if (!dir) throw new Error("Usage: node scripts/analyze-gallery-entry-performance.mjs OUTPUT_DIR");
const files = (await readdir(dir))
  .filter((x) => /-(?:direct|revisit|world)-\d+\.json$/.test(x))
  .sort();
const results = [];
for (const file of files) {
  const path = join(dir, file),
    row = JSON.parse(await readFile(path, "utf8"));
  delete row.pixels;
  delete row.pixelError;
  try {
    const expectedId = row.scenario === "revisit" ? "g02" : "g03";
    const imagePath = resolve("public/gallery", `${expectedId}-480.webp`);
    row.expectedArtworkId = expectedId;
    row.viewerMatchesExpected = Boolean(
      row.viewer &&
      row.viewerImage &&
      new URL(row.viewerImage).pathname.startsWith(`/gallery/${expectedId}-`),
    );
    row.pixels = await analyzeGalleryEntryVideo({
      videoPath: row.video,
      clock: row.pixelClock,
      startedEpochMs: row.frames[0].epochMs - row.frames[0].t + row.measureOrigin,
      clickEpochMs: row.tap.inputStarted,
      expectedArtworkPath: imagePath,
      defaultArtworkPath: resolve("public/gallery/g03-480.webp"),
      viewport: { width: 390, height: 844 },
      frames: row.frames,
    });
  } catch (error) {
    row.pixelError = String(error);
  }
  await writeFile(path, JSON.stringify(row, null, 2));
  results.push({
    scenario: row.scenario,
    run: row.run,
    viewer: row.viewerMatchesExpected,
    setup: row.setup,
    candidateMs: row.tap?.t - row.measureOrigin,
    pixels: row.pixels,
    error: row.error || row.pixelError,
  });
  console.log(JSON.stringify(results.at(-1)));
}
await writeFile(join(dir, "pixel-summary.json"), JSON.stringify(results, null, 2));
const csv = [
  [
    "scenario",
    "run",
    "candidate_ms",
    "first_visible_ms",
    "uncertainty_ms",
    "default_flash_observed",
    "correct_viewer_open",
    "error",
  ],
  ...results.map((r) => [
    r.scenario,
    r.run,
    r.candidateMs,
    r.pixels?.preInput?.expected?.first?.entryMs,
    r.pixels?.preInput?.expected?.first?.uncertaintyMs,
    !!r.pixels?.preInput?.default,
    r.viewer,
    r.error,
  ]),
];
await writeFile(
  join(dir, "pixel-summary.csv"),
  csv
    .map((row) => row.map((value) => `"${String(value ?? "").replaceAll('"', '""')}"`).join(","))
    .join("\n") + "\n",
);
if (
  !results.length ||
  results.some(
    (row) =>
      row.error || !row.viewer || !row.pixels?.preInput.expected || row.pixels.preInput.default,
  )
) {
  process.exitCode = 1;
}
