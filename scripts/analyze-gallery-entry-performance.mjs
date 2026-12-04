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
  try {
    const expectedId = row.scenario === "revisit" ? "g02" : "g03";
    const imagePath = resolve("public/gallery", `${expectedId}-480.webp`);
    row.expectedArtworkId = expectedId;
    row.viewerMatchesExpected = row.viewerImage
      ? new URL(row.viewerImage).pathname.includes(`/${expectedId}-`)
      : false;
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
    viewer: row.viewer,
    setup: row.setup,
    candidateMs: row.tap?.t - row.measureOrigin,
    pixels: row.pixels,
    error: row.error || row.pixelError,
  });
  console.log(JSON.stringify(results.at(-1)));
}
await writeFile(join(dir, "pixel-summary.json"), JSON.stringify(results, null, 2));
