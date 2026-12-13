import { lstat, readFile } from "node:fs/promises";
import { join, basename } from "node:path";
import sharp from "sharp";
import { groupProbeRuns } from "./comparison-conditions.mjs";

const pngSignature = Buffer.from("89504e470d0a1a0a", "hex");
const pngEndChunk = Buffer.from("0000000049454e44ae426082", "hex");

function hasCompletePngChunks(image) {
  if (!image.subarray(0, pngSignature.length).equals(pngSignature)) return false;
  // Pixel decoding can succeed without IEND. Follow chunk lengths to require
  // the complete end chunk at the correct boundary, as well as the pixel data.
  for (let offset = pngSignature.length; offset + 12 <= image.length; ) {
    if (image.toString("ascii", offset + 4, offset + 8) === "IEND")
      return image.subarray(offset).equals(pngEndChunk);
    offset += 12 + image.readUInt32BE(offset);
  }
  return false;
}

function decodeImage(input, options) {
  return sharp(input, options).toColourspace("srgb").ensureAlpha().raw().toBuffer({
    resolveWithObject: true,
  });
}

async function decodeEvidencePng(path) {
  try {
    const info = await lstat(path);
    if (!info.isFile() || !info.size) throw new Error("Expected a nonempty regular file");
    const image = await readFile(path);
    if (!hasCompletePngChunks(image)) throw new Error("Expected a complete PNG");
    return await decodeImage(image, { failOn: "warning" });
  } catch (error) {
    throw new Error(`Invalid browser screenshot: ${basename(path)} (${error.message})`, {
      cause: error,
    });
  }
}

// A changed pixel is any RGBA channel difference. MAE is per channel, 0..255.
// Pixel differences are advisory. The harness can require usable input evidence.
export async function compareScreenshots(probe, probeOutput, { requireValidPng = false } = {}) {
  const results = [];
  const resolveImage = (file) => {
    if (
      typeof file !== "string" ||
      !file ||
      basename(file) !== file ||
      file === "." ||
      file === ".."
    )
      throw new Error("Invalid screenshot filename");
    return join(probeOutput, file);
  };
  for (const group of groupProbeRuns(probe)) {
    const baselineScenes = new Map(
      (group.baseline?.sceneScreenshots ?? []).map((scene) => [scene.progress, scene.screenshot]),
    );
    const candidateScenes = new Map(
      (group.candidate?.sceneScreenshots ?? []).map((scene) => [scene.progress, scene.screenshot]),
    );
    const captures = [
      {
        scene: "hero",
        progress: null,
        baseline: group.baseline?.screenshot,
        candidate: group.candidate?.screenshot,
      },
    ];
    const progressValues = [...new Set([...baselineScenes.keys(), ...candidateScenes.keys()])].sort(
      (a, b) => a - b,
    );
    for (const progress of progressValues)
      captures.push({
        scene: "transformation",
        progress,
        baseline: baselineScenes.get(progress),
        candidate: candidateScenes.get(progress),
      });
    for (const capture of captures) {
      const result = {
        engine: group.engine,
        profile: group.profile,
        route: group.route,
        sample: group.sample,
        ...capture,
        assessment: "advisory",
        status: "not-comparable",
        diffRatio: null,
        meanAbsError: null,
        diffScreenshot: null,
      };
      results.push(result);
      const files = [capture.baseline, capture.candidate];
      // Verify each capture before deciding whether its pixels can be compared.
      // Reuse the same decoded pixels when a comparable pair is available.
      const validated = requireValidPng
        ? await Promise.all(files.map((file) => file && decodeEvidencePng(resolveImage(file))))
        : null;
      if (!capture.baseline || !capture.candidate) {
        result.reason = "A baseline or candidate screenshot is missing";
        continue;
      }
      result.conditions = group.conditions;
      if (result.conditions.status !== "matched") {
        result.reason = result.conditions.reason;
        continue;
      }
      try {
        const [a, b] =
          validated ?? (await Promise.all(files.map((file) => decodeImage(resolveImage(file)))));
        result.baselineDimensions = { width: a.info.width, height: a.info.height };
        result.candidateDimensions = { width: b.info.width, height: b.info.height };
        if (a.info.width !== b.info.width || a.info.height !== b.info.height) {
          result.status = "dimension-mismatch";
          result.reason = "Screenshot dimensions differ";
          continue;
        }
        const pixels = a.info.width * a.info.height;
        const diff = Buffer.alloc(pixels * 4);
        let changed = 0;
        let sum = 0;
        for (let offset = 0; offset < diff.length; offset += 4) {
          let pixelChanged = false;
          for (let channel = 0; channel < 4; channel++) {
            const delta = Math.abs(a.data[offset + channel] - b.data[offset + channel]);
            sum += delta;
            pixelChanged ||= delta !== 0;
            if (channel < 3) diff[offset + channel] = delta;
            else if (delta) diff[offset] = Math.max(diff[offset], delta);
          }
          diff[offset + 3] = 255;
          if (pixelChanged) changed++;
        }
        result.diffRatio = changed / pixels;
        result.meanAbsError = sum / (pixels * 4);
        const file = `visual-diff-${String(results.length).padStart(4, "0")}.png`;
        await sharp(diff, { raw: { width: a.info.width, height: a.info.height, channels: 4 } })
          .png()
          .toFile(join(probeOutput, file));
        result.diffScreenshot = file;
        result.status = "compared";
      } catch (error) {
        result.status = "error";
        result.reason = String(error);
      }
    }
  }
  return results;
}
