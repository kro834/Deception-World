import { execFile } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";

const require = createRequire(import.meta.url);
const exec = promisify(execFile);
const SAMPLE_SIZE = 9;
const MARKER_TILE = 32;
const MARKER_COLORS = [
  [255, 15, 190],
  [2, 246, 31],
  [255, 237, 3],
];

/** Put one timestamped paint marker in a corner, away from the tested UI. */
export async function markGalleryPixelClock(page) {
  return page.evaluate(
    async ({ colors, tileSize }) => {
      if (location.href === "about:blank" && !document.querySelector('meta[name="viewport"]')) {
        const viewport = document.createElement("meta");
        viewport.name = "viewport";
        viewport.content = "width=device-width, initial-scale=1";
        document.head.append(viewport);
      }
      const marker = document.createElement("div");
      marker.setAttribute("aria-hidden", "true");
      marker.setAttribute("popover", "manual");
      marker.style.cssText =
        "position:fixed;inset:0 auto auto 0;margin:0;padding:0;border:0;background:transparent;display:flex;pointer-events:none;z-index:2147483647";
      for (const color of colors) {
        const tile = document.createElement("div");
        tile.style.cssText = `width:${tileSize}px;height:${tileSize}px;background:rgb(${color});`;
        marker.append(tile);
      }
      return new Promise((resolve) => {
        requestAnimationFrame(() => {
          const epoch = performance.timeOrigin + performance.now();
          document.documentElement.append(marker);
          if (marker.showPopover) marker.showPopover();
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              setTimeout(() => marker.remove(), 150);
              resolve(epoch);
            }),
          );
        });
      });
    },
    { colors: MARKER_COLORS, tileSize: MARKER_TILE },
  );
}

function ffmpegExecutable() {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  const { registry } = require("playwright-core/lib/coreBundle");
  return registry.registry.findExecutable("ffmpeg").executablePathOrDie();
}

async function rgbImage(path) {
  const { data, info } = await sharp(path)
    .toColourspace("srgb")
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height, channels: info.channels };
}

function pixel(image, x, y) {
  const start = (Math.round(y) * image.width + Math.round(x)) * image.channels;
  return image.data.subarray(start, start + 3);
}

function difference(a, b) {
  return (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])) / 3;
}

function hasMarker(image, viewport) {
  // Initial browser paints can be scaled before the viewport override settles.
  for (let factor = 0.36; factor <= 1.08; factor += 0.04) {
    if (
      MARKER_COLORS.every(
        (color, index) =>
          difference(
            pixel(
              image,
              ((0.5 + index) * MARKER_TILE * factor * image.width) / viewport.width,
              (0.5 * MARKER_TILE * factor * image.height) / viewport.height,
            ),
            color,
          ) <= 55,
      )
    )
      return true;
  }
  return false;
}

async function makeTemplate(path) {
  const { width, height } = await sharp(path).metadata();
  const { data } = await sharp(path)
    .toColourspace("srgb")
    .removeAlpha()
    .resize(SAMPLE_SIZE * 5, SAMPLE_SIZE * 5, { fit: "fill" })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const image = { data, width: SAMPLE_SIZE * 5, channels: 3 };
  const samples = [];
  for (let y = 0; y < 5; y++)
    for (let x = 0; x < 5; x++) {
      const offsetX = 5 + x * 8;
      const offsetY = 5 + y * 8;
      samples.push({
        x: (offsetX + 0.5) / image.width,
        y: (offsetY + 0.5) / image.width,
        color: pixel(image, offsetX, offsetY),
      });
    }
  return { aspect: width / height, samples };
}

/** Match distributed color patches inside the full-size object's contain box. */
function match(template, image, rect, viewport) {
  const width = Math.min(rect.width, rect.height * template.aspect);
  const height = width / template.aspect;
  if (width < 96 || height < 96) return null;
  const left = rect.x + (rect.width - width) / 2;
  const top = rect.y + (rect.height - height) / 2;
  const scaleX = image.width / viewport.width;
  const scaleY = image.height / viewport.height;
  const matches = [];
  const errors = [];
  for (const sample of template.samples) {
    const x = (left + width * sample.x) * scaleX;
    const y = (top + height * sample.y) * scaleY;
    const radius = Math.max(1, Math.floor(Math.min(width * scaleX, height * scaleY) / 55));
    if (
      x < radius + 1 ||
      y < radius + 1 ||
      x >= image.width - radius - 1 ||
      y >= image.height - radius - 1
    )
      continue;
    const color = [0, 0, 0];
    for (const dy of [-radius, 0, radius])
      for (const dx of [-radius, 0, radius]) {
        const point = pixel(image, x + dx, y + dy);
        for (let index = 0; index < 3; index++) color[index] += point[index] / 9;
      }
    const error = difference(sample.color, color);
    errors.push(error);
    if (error <= 25) matches.push(sample);
  }
  if (
    matches.length < 15 ||
    new Set(matches.map((sample) => sample.x)).size < 3 ||
    new Set(matches.map((sample) => sample.y)).size < 3
  )
    return null;
  const mean = errors.reduce((sum, error) => sum + error, 0) / errors.length;
  if (mean > 24) return null;
  return { patches: matches.length, meanColorError: Number(mean.toFixed(1)) };
}

function candidateRects(frames, epochMS) {
  const nearby = frames.filter(({ epochMs, rect }) => rect && Math.abs(epochMs - epochMS) <= 100);
  const reference =
    frames.findLast(({ epochMs, rect }) => rect && epochMs <= epochMS) ??
    frames.find(({ rect }) => rect);
  return [
    ...new Map(
      [...nearby, ...(reference ? [reference] : [])].map(({ rect }) => [
        JSON.stringify(rect),
        rect,
      ]),
    ).values(),
  ];
}

/**
 * Recorded video supplies paint evidence; DOM observations only supply search
 * geometry. The nominal timing uncertainty combines the video cadence and one
 * display refresh for the marker paint. Report near-tap samples separately from
 * the frames that can be confidently attributed to the pre-input screen.
 */
export async function analyzeGalleryEntryVideo({
  videoPath,
  clock,
  startedEpochMs,
  clickEpochMs,
  expectedArtworkPath,
  defaultArtworkPath,
  viewport,
  frames,
}) {
  if (![clock, startedEpochMs, clickEpochMs].every(Number.isFinite))
    throw new Error("Gallery pixel test requires the paint marker, entry and pre-input timestamps");
  const directory = await mkdtemp(join(dirname(videoPath), "pixels-"));
  try {
    await exec(ffmpegExecutable(), [
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      videoPath,
      "-fps_mode",
      "passthrough",
      "-enc_time_base",
      "1:1000",
      "-frame_pts",
      "1",
      join(directory, "%d.png"),
    ]);
    const timestamps = (await readdir(directory))
      .filter((name) => /^\d+\.png$/.test(name))
      .map((name) => Number.parseInt(name, 10))
      .sort((a, b) => a - b);
    const frameGaps = timestamps
      .slice(1)
      .map((time, index) => time - timestamps[index])
      .sort((a, b) => a - b);
    if (!frameGaps.length) throw new Error("Gallery video contains fewer than two decoded frames");
    const samplingMs = frameGaps[Math.floor(frameGaps.length / 2)];
    const alignmentMs = samplingMs + 17;
    let markerVideoMs;
    for (let index = 0; index < timestamps.length - 1; index++) {
      const time = timestamps[index];
      const image = await rgbImage(join(directory, `${time}.png`));
      if (!hasMarker(image, viewport)) continue;
      const next = await rgbImage(join(directory, `${timestamps[index + 1]}.png`));
      if (hasMarker(next, viewport)) {
        markerVideoMs = time;
        break;
      }
    }
    if (markerVideoMs === undefined) throw new Error("Gallery pixel clock marker was not captured");

    const expected = await makeTemplate(expectedArtworkPath);
    const defaultArtwork =
      defaultArtworkPath && defaultArtworkPath !== expectedArtworkPath
        ? await makeTemplate(defaultArtworkPath)
        : null;
    const entryVideoMs = markerVideoMs + startedEpochMs - clock;
    const tapVideoMs = markerVideoMs + clickEpochMs - clock;
    const first = { expected: null, default: null };
    const preInput = { expected: null, default: null };
    let examined = 0;
    for (const time of timestamps) {
      if (time < entryVideoMs - alignmentMs || time > tapVideoMs + samplingMs) continue;
      const epoch = time - markerVideoMs + clock;
      const rects = candidateRects(frames, epoch);
      if (!rects.length) continue;
      const image = await rgbImage(join(directory, `${time}.png`));
      examined++;
      for (const [name, template] of [
        ["expected", expected],
        ["default", defaultArtwork],
      ]) {
        if (!template) continue;
        for (const rect of rects) {
          const score = match(template, image, rect, viewport);
          if (!score) continue;
          const result = {
            videoMs: time,
            entryMs: Number((time - entryVideoMs).toFixed(1)),
            uncertaintyMs: alignmentMs,
            overlapsInput: time + alignmentMs >= tapVideoMs,
            ...score,
          };
          first[name] ??= result;
          if (!result.overlapsInput) {
            const interval = preInput[name] ?? { first: result, last: result, frames: 0 };
            interval.last = result;
            interval.frames++;
            preInput[name] = interval;
          }
          break;
        }
      }
    }
    return {
      first,
      preInput,
      examined,
      markerVideoMs,
      entryVideoMs,
      tapVideoMs,
      samplingMs,
      alignmentMs,
    };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
