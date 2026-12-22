#!/usr/bin/env node
// Paint the MAX and ULTRA finishes on the registered HIGH cutout. The masks
// follow material on the front view, in pixels on the 1024 × 1475 master.
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { driver, tail } from "./rexonance-prism-regions.mjs";
import { PRISM_FORMS, REXONANCE_PRISM_FIGURE } from "../src/lib/rexonance-prism-driver.js";

const asset = (name) => new URL(`../public/${name.replace(/^\//, "")}`, import.meta.url);
const width = 1024;
const height = 1475;
const raw = { width, height, channels: 4 };
const clamp = (value) => Math.max(0, Math.min(1, value));
const mix = (from, to, weight) => from + (to - from) * weight;

function ramp(from, to, value) {
  const weight = clamp((value - from) / (to - from));
  return weight * weight * (3 - 2 * weight);
}

const polygon = (points, opacity = 1) =>
  `<polygon points="${points.map((p) => p.join(",")).join(" ")}" opacity="${opacity}"/>`;
const path = (shape, opacity = 1) => `<path d="${shape}" opacity="${opacity}"/>`;
const oval = (cx, cy, rx, ry, opacity = 1) =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" opacity="${opacity}"/>`;
const pair = (shapes) => shapes + `<g transform="translate(${width} 0) scale(-1 1)">${shapes}</g>`;

async function mask(shapes, feather) {
  const plate = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect width="100%" height="100%" fill="black"/><g fill="white">${shapes}</g>
  </svg>`;
  return sharp(Buffer.from(plate)).blur(feather).toColourspace("b-w").raw().toBuffer();
}

const clasp = polygon(driver);
const claspWindow = path("M424 581 443 562 487 561 500 552 524 552 537 561 582 562 600 581 581 602 536 603 525 612 499 612 488 603 443 602Z");
const stones = [
  oval(512, 368, 36, 37),
  pair([
    oval(347, 297, 28, 29),
    path("M226 545 236 580 216 623 210 588Z"),
    path("M431 740 449 783 411 826 396 783Z"),
    path("M398 912Q425 928 420 952T385 984Q364 960 375 936Z"),
    path("M357 1275 382 1309 350 1344 332 1302Z"),
    path("M336 1372 366 1397 329 1419 309 1398Z", .82),
  ].join("")),
].join("");

const crowns = pair([
  // The broad upper blade, high inner blade, and thin leading edge above
  // the shoulder's pink fan all catch the turquoise light on MAX.
  path("M197 122Q204 162 265 195L328 226 325 260Q269 233 229 204 199 174 197 122Z"),
  path("M321 102Q333 146 377 185L413 238 401 269Q372 218 337 205 303 186 321 102Z"),
  path("M136 271Q198 224 242 233L302 253 309 280Q258 262 224 259 171 250 136 271Z", .9),
].join(""));
const visor = path("M426 153Q459 182 492 197L512 216 531 197Q565 182 598 153Q581 195 553 222L535 242 512 269 491 242 471 222Q443 195 426 153Z");
const waistBlades = path("M470 601 512 616 554 601 548 733 531 823 512 870 493 823 476 733Z");
const chestV = path("M431 419Q468 432 490 464L512 499 534 464Q556 432 593 419Q559 445 543 476L512 530 481 476Q465 445 431 419Z");
const ultraKeel = path("M445 407Q484 421 512 454Q540 421 579 407Q553 435 539 457L520 493 512 522 504 493 485 457Q471 435 445 407Z")
  + path("M485 623 512 635 539 623 534 716 529 762 522 778 530 791 521 826 512 857 503 826 494 791 502 778 495 762 490 716Z", .9);
const crownStone = path("M512 100 532 140 520 175 512 191 504 175 492 140Z", .78);
const maxCoat = pair([
  path("M268 485 314 517 317 572 290 623 254 651 249 690 202 686 207 642 237 588Z"),
  path("M348 430Q392 407 424 433T489 527L473 542Q458 489 423 478T348 430Z"),
  path("M431 615 464 608 479 657 453 713 422 737 395 727 381 733 399 671Z", .76),
  path("M365 969 414 1000 415 1080 393 1160 386 1248 349 1245 340 1142 335 1063Z", .89),
].join(""));
const ultraShoulders = pair([
  path("M204 149Q233 176 263 192L338 236 316 253Q252 228 219 202Z", .92),
  path("M320 128 343 162 381 198 405 242 385 238Q354 201 324 187Z", .9),
  path("M155 261Q198 232 230 234L291 252 303 275Q249 257 217 253 180 254 155 261Z", .93),
].join(""));

const [claspMask, glassMask, jewelMask, maxPanelMask, maxCoatMask, tailMask, ultraAccentMask, ultraKeelMask] = await Promise.all([
  mask(clasp, 1.3),
  mask(claspWindow, 2),
  mask(stones, 2.5),
  mask(visor + crowns + oval(512, 372, 64, 58) + chestV + waistBlades, 4),
  mask(maxCoat, 5),
  mask(polygon(tail.outline), 3),
  mask(ultraShoulders + waistBlades + chestV + crownStone
    + path("M628 199 636 144 673 102 708 85 675 125 656 170Z", .72)
    + path("M766 61 801 41 853 39 871 56 838 69 805 63Z", .74)
    + path("M886 252 900 269 920 296 919 339 893 302Z", .58), 4),
  mask(ultraKeel, 3),
]);

function toHsv(red, green, blue) {
  const maximum = Math.max(red, green, blue);
  const minimum = Math.min(red, green, blue);
  const range = maximum - minimum;
  if (!range) return [0, 0, maximum];
  let sector = (red - green) / range + 4;
  if (maximum === red) sector = (green - blue) / range;
  else if (maximum === green) sector = (blue - red) / range + 2;
  return [(sector * 60 + 360) % 360, range / maximum, maximum];
}

function fromHsv(hue, saturation, value) {
  const channel = (offset) => {
    const phase = (offset + hue / 60) % 6;
    return Math.round(value * (1 - saturation * Math.max(0, Math.min(phase, 4 - phase, 1))));
  };
  return [channel(5), channel(3), channel(1)];
}

function tint(original, hue, saturation, value, weight) {
  const [sourceHue, sourceSaturation, sourceValue] = original;
  const rotation = (hue - sourceHue + 540) % 360 - 180;
  return [
    (sourceHue + rotation * weight + 360) % 360,
    clamp(mix(sourceSaturation, saturation, weight)),
    Math.min(255, mix(sourceValue, value, weight)),
  ];
}

function maxFinish(original, paint) {
  const { x, y, cool, warm, pink, shine, clasp, glass, jewel, panel, coat, tail } = paint;
  const [hue, saturation, value] = original;
  // Gold reflections and the neutral star cores remain intact. Dark armor
  // drifts toward cobalt, with turquoise on the beveled shoulder and limb plates.
  const coldPlate = tint(original, 226, saturation * .97, value * 1.055, cool * (1 - shine) * .93);
  const body = mix(.94, .065, pink);
  const tailTip = 1 - ramp(273, 388, y);
  const tailAccent = tail * mix(.25, tailTip, pink);
  const panelColor = panel * mix(1, .22, ramp(815, 867, y));
  const accents = Math.max(panelColor, coat * mix(.88, .44, pink), jewel, tailAccent);
  const enamel = Math.max(body * shine, accents * mix(.54, 1, shine));
  const teal = mix(165, 181, ramp(173, 262, hue)) - 6 * jewel;
  let finish = tint(coldPlate, teal, saturation * 1.18, value * mix(1.09, 1.035, shine), cool * enamel);
  finish = tint(finish, teal, Math.max(saturation, .7), value * 1.23,
    (1 - shine) * cool * Math.max(coat, panelColor * .55));
  finish = tint(finish, hue + 8, saturation * 1.15, value * 1.035, warm * .79);
  // Silver rails surround a dark green chamber with a bright mint center.
  if (clasp > 0) {
    const core = 1 - ramp(12, 48, Math.abs(x - 512));
    finish = tint(finish, 213, saturation * .18, value * .88, clasp * cool);
    finish = tint(finish, mix(144, 160, core), Math.min(1, saturation * 1.22),
      value * mix(.64, 1, core), glass * clasp * cool);
  }
  return finish;
}

function ultraFinish(original, paint) {
  const { x, y, cool, warm, pink, shine, clasp, glass, jewel, accent, keel } = paint;
  const [hue, saturation, value] = original;
  // Indigo and fuchsia stay in the fabric, visor and most of the tail.
  const purple = tint(original, mix(232, 321, pink), Math.min(1, saturation * 1.08),
    value * 1.035, cool * mix(.23, .48, shine));
  // Keep pink glints in the upper fan and hanging waist blades. The clear
  // gem cuts and chest chevron get the strongest emerald treatment.
  const edge = accent * mix(.98, .32, pink);
  const lightInlay = accent * ramp(39, 101, value) * (1 - warm);
  const emerald = Math.max(jewel, edge * mix(.45, 1, shine));
  const green = mix(136, 147, ramp(173, 262, hue));
  let finish = tint(purple, green, saturation * 1.17, value * 1.04, cool * emerald);
  finish = tint(finish, green, Math.max(saturation, .81), value * 1.15, lightInlay * (1 - shine) * .73);
  finish = tint(finish, green, Math.max(saturation, .85 * (1 - ramp(215, 255, value))),
    value * 1.35 + 36, keel * (1 - warm) * ramp(12, 45, value) * .86);
  finish = tint(finish, hue + 3, saturation * 1.09, value, warm * .64);
  if (clasp > 0) {
    const lowerEdge = ramp(581, 601, y);
    const core = 1 - ramp(9, 26, Math.hypot(x - 512, (y - 582) * 1.25));
    finish = tint(purple, mix(225, 317, lowerEdge), saturation * .91, value * .86, clasp * cool * .9);
    finish = tint(finish, 148, saturation, value * 1.035, glass * clasp * cool * core);
  }
  return finish;
}

function colorFigure(base, color) {
  const result = Buffer.from(base);
  for (let pixel = 0, byte = 0; byte < base.length; pixel += 1, byte += 4) {
    if (!base[byte + 3]) continue;
    const original = toHsv(base[byte], base[byte + 1], base[byte + 2]);
    const [hue, saturation, value] = original;
    const cool = ramp(154, 181, hue) * (1 - ramp(342, 357, hue)) * ramp(.015, .15, saturation);
    const warm = ramp(3, 15, hue) * (1 - ramp(49, 69, hue)) * ramp(.095, .5, saturation);
    if (!cool && !warm && !ultraAccentMask[pixel] && !ultraKeelMask[pixel]) continue;
    const finish = color(original, {
      x: pixel % width,
      y: Math.floor(pixel / width),
      cool,
      warm,
      pink: ramp(253, 302, hue),
      shine: ramp(37, 145, value) * ramp(.08, .31, saturation),
      clasp: claspMask[pixel] / 255,
      glass: glassMask[pixel] / 255,
      jewel: jewelMask[pixel] / 255,
      panel: maxPanelMask[pixel] / 255,
      coat: maxCoatMask[pixel] / 255,
      tail: tailMask[pixel] / 255,
      accent: ultraAccentMask[pixel] / 255,
      keel: ultraKeelMask[pixel] / 255,
    });
    const [red, green, blue] = fromHsv(...finish);
    result[byte] = red;
    result[byte + 1] = green;
    result[byte + 2] = blue;
  }
  return result;
}

const { data: base, info } = await sharp(await readFile(asset(REXONANCE_PRISM_FIGURE)))
  .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
if (info.width !== width || info.height !== height || info.channels !== raw.channels) {
  throw new Error(`Unexpected HIGH cutout size ${info.width} × ${info.height} × ${info.channels}`);
}

// ULTRA's forehead is a separate piece, not a green reflection on High's
// narrow central fin. Register the actual portrait between the inner edges
// of the horns, ending at the notch above the visor. The crystal tip projects
// a few pixels beyond High's dome. Only that tip can change the silhouette.
const crest = { left: 469, top: 77, width: 88, height: 132 };
async function fitUltraCrest(pixels) {
  const portrait = new URL("../design/rexonance-portraits-20261221/ultra.webp", import.meta.url);
  const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="960" viewBox="0 0 160 240">
    <path fill="white" d="M79 24 L87 70 Q114 74 135 97 Q115 139 79 202 Q45 147 23 97 Q47 73 71 70 Z"/>
  </svg>`);
  const plate = await sharp(await readFile(portrait)).extract({ left: 706, top: 150, width: 160, height: 240 })
    .resize(640, 960).ensureAlpha().composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
  const stamp = await sharp(plate).resize(crest.width, crest.height).png().toBuffer();
  const placed = await sharp(pixels, { raw }).composite([{ input: stamp, left: crest.left, top: crest.top }]).raw().toBuffer();
  for (let y = crest.top; y < crest.top + crest.height; y++) {
    for (let x = crest.left; x < crest.left + crest.width; x++) {
      const byte = (y * width + x) * 4;
      const count = Math.abs(x - 512) <= 6 && y >= 88 && y < 114 ? 4 : 3;
      placed.copy(pixels, byte, byte, byte + count);
    }
  }
  return pixels;
}

const check = process.argv.includes("--check");
for (const [form, finish] of [["max", maxFinish], ["ultra", ultraFinish]]) {
  const filename = PRISM_FORMS[form];
  const target = asset(filename);
  const painted = colorFigure(base, finish);
  const pixels = form === "ultra" ? await fitUltraCrest(painted) : painted;
  const result = await sharp(pixels, { raw }).webp({ lossless: true, effort: 6 }).toBuffer();
  // Lossless WebP must round-trip every alpha byte, including the feathered edge.
  const decoded = await sharp(result).ensureAlpha().raw().toBuffer();
  for (let byte = 3; byte < base.length; byte += 4) {
    const pixel = (byte - 3) / 4;
    const tip = form === "ultra" && Math.abs(pixel % width - 512) <= 6 &&
      pixel >= 88 * width && pixel < 114 * width;
    if (pixels[byte] !== decoded[byte] || (!tip && base[byte] !== decoded[byte])) throw new Error(`${filename}: alpha differs at pixel ${(byte - 3) / 4}`);
  }
  if (check) {
    if (!result.equals(await readFile(target))) throw new Error(`${filename} is stale`);
  } else {
    await writeFile(target, result);
  }
  console.log(`${check ? "Verified" : "Wrote"} ${filename} (${result.length} bytes, verified silhouette)`);
}
