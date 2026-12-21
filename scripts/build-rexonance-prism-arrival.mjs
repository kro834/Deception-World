#!/usr/bin/env node
// Bake the final artwork's growth times at half resolution. R maps 1–255 to
// scroll .238–.736, G maps 1–255 to entry 470–1880ms. B is its region ID.
// Driver = (0,0,1); untouched background = (255,255,0). Around the art the
// same arrival values extend into transparent pixels to retire the undersuit.
// node scripts/build-rexonance-prism-arrival.mjs [--check] [--debug=<dir>]

import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import {
  PART, arm, charm, driver, helmet, hipRibbons, leg, shoulder, shoulderRibbonOutline, shoulderRibbons, tail,
} from "./rexonance-prism-regions.mjs";

const publicDir = fileURLToPath(new URL("../public/", import.meta.url));
const artwork = join(publicDir, "rexonance-prism-figure-20261221.webp");
const target = join(publicDir, "rexonance-prism-arrival-20261221.png");
const originalWidth = 1024;
const originalHeight = 1475;
const width = originalWidth / 2;
const height = Math.ceil(originalHeight / 2);
const scrollRange = [.238, .736];
const entryRange = [470, 1880];
const helmetBeats = [[.619, 1230], [.637, 1430], [.669, 1710], [.736, 1880]];
const alphaMin = 6;
const retirementReach = 28;

const clamp = (v) => Math.max(0, Math.min(1, v));
const mix = (a, b, u) => a + (b - a) * u;
const step = (a, b, value) => {
  const u = clamp((value - a) / (b - a));
  return u * u * (3 - 2 * u);
};

function inside(outline, x, y) {
  let result = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i, i += 1) {
    const [ax, ay] = outline[i];
    const [bx, by] = outline[j];
    if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) result = !result;
  }
  return result;
}

function makeRail(points) {
  return points.slice(1).map(([x, y, q, ms], i) => {
    const [ax, ay, aq, ams] = points[i];
    const dx = x - ax;
    const dy = y - ay;
    return { ax, ay, dx, dy, aq, ams, q, ms, inverseLengthSquared: 1 / (dx * dx + dy * dy) };
  });
}

// Times follow projection along the actual curve, with a small outward delay
// across its width. Each strand is projected separately to avoid shortcuts.
function railFront(rail, x, y) {
  let closest = Infinity;
  let scroll = 0;
  let entry = 0;
  for (const { ax, ay, dx, dy, aq, ams, q, ms, inverseLengthSquared } of rail) {
    const px = x - ax;
    const py = y - ay;
    const u = clamp((px * dx + py * dy) * inverseLengthSquared);
    const ex = px - dx * u;
    const ey = py - dy * u;
    const distanceSquared = ex * ex + ey * ey;
    if (distanceSquared >= closest) continue;
    closest = distanceSquared;
    scroll = mix(aq, q, u);
    entry = mix(ams, ms, u);
  }
  const distance = Math.sqrt(closest);
  const wrap = Math.min(45, distance);
  return { distance, scroll: scroll + wrap * .00019, entry: entry + wrap * .43 };
}

function ribbonFront(rails, x, y) {
  const fronts = rails.map((rail) => railFront(rail, x, y));
  const nearest = Math.min(...fronts.map((front) => front.distance));
  let weight = 0;
  let scroll = 0;
  let entry = 0;
  for (const front of fronts) {
    const share = 1 - step(0, 12, front.distance - nearest);
    weight += share;
    scroll += front.scroll * share;
    entry += front.entry * share;
  }
  return [scroll / weight, entry / weight];
}

const armRail = makeRail(arm.rail);
const legRail = makeRail(leg.rail);
const tailRail = makeRail(tail.rail);
const innerFlareRail = makeRail(tail.innerFlare);
const outerFlareRail = makeRail(tail.outerFlare);
const charmRail = makeRail(charm.rail);
const shoulderRibbonRails = shoulderRibbons.map(makeRail);
const hipRibbonRails = hipRibbons.map(makeRail);

function helmetFront(x, y) {
  const side = Math.abs(x - 512);
  const crown = mix(.688, .619, step(131, 274, y));
  const width = mix(84, 44, step(171, 245, y));
  const visor = .637 + .032 * (1 - clamp(side / width));
  const face = step(145, 177, y) * (1 - step(249, 272, y));
  const shell = mix(crown, visor, face);
  const innerHorn = mix(48, 12, step(55, 193, y));
  const hornMask = Math.max(1 - step(86, 108, y), step(innerHorn - 9, innerHorn + 4, side));
  const horn = .654 + .082 * (1 - clamp((y - 13) / 189));
  const scroll = mix(shell, horn, hornMask * (1 - step(185, 216, y)));
  for (let i = 1; i < helmetBeats.length; i += 1) {
    const [to, end] = helmetBeats[i];
    if (scroll <= to) {
      const [from, start] = helmetBeats[i - 1];
      return [scroll, mix(start, end, clamp((scroll - from) / (to - from)))];
    }
  }
  return [scroll, 1880];
}

function torsoFront(x, y) {
  const distance = Math.hypot(x - 512, (y - 370) * .81);
  return [.238 + .00058 * distance, 470 + 1.25 * distance];
}

function shoulderFront(x, y) {
  const distance = Math.hypot(x - 347, y - 299);
  const [scroll, entry] = torsoFront(x, y);
  const disk = 1 - step(4, 62, distance);
  const wing = 1 - step(338, 360, x);
  return [
    mix(scroll - .0084 * disk, .331 + .00041 * distance, wing),
    mix(entry - 14.4 * disk, 674 + .84 * distance, wing),
  ];
}

function tailFront(x, y) {
  const spine = railFront(tailRail, x, y);
  const inner = step(178, 192, y) * (1 - step(266, 293, y)) * step(850, 860, x) * (1 - step(890, 905, x));
  const hornEdge = mix(977, 946, step(222, 306, y));
  const outer = step(208, 226, y) * (1 - step(294, 326, y)) * step(hornEdge - 5, hornEdge + 4, x);
  const innerFlare = railFront(innerFlareRail, x, y);
  const outerFlare = railFront(outerFlareRail, x, y);
  const scroll = mix(mix(spine.scroll, innerFlare.scroll, inner), outerFlare.scroll, outer);
  const entry = mix(mix(spine.entry, innerFlare.entry, inner), outerFlare.entry, outer);
  return [Math.min(.452, scroll), entry];
}

function arrival(x, y) {
  if (y > 530 && y < 628 && inside(driver, x, y)) return [0, 0, PART.driver];
  if (y < 280 && x > 403 && x < 620 && inside(helmet, x, y)) return [...helmetFront(x, y), PART.helmet];
  if (y < 415 && x > 617 && (y < 112 || (y > 179 && x > 888) || inside(tail.outline, x, y)))
    return [...tailFront(x, y), PART.tail];
  if (y > 880 && y < 1233 && x > 690 && x < 755 && inside(charm.outline, x, y)) {
    const front = railFront(charmRail, x, y);
    return [front.scroll, front.entry, PART.charm];
  }
  const right = x >= 512;
  const side = right ? originalWidth - x : x;
  const id = (left) => left + Number(right);
  if (y < 442 && side < 443 && inside(shoulder, side, y)) return [...shoulderFront(side, y), id(PART.leftShoulder)];
  if (y > 345 && y < 828 && side < 367 && inside(arm.outline, side, y)) {
    const front = railFront(armRail, side, y);
    return [front.scroll, front.entry, id(PART.leftArm)];
  }
  if (y > 600 && side > 266 && inside(leg.outline, side, y)) {
    const front = railFront(legRail, side, y);
    return [Math.min(.623, front.scroll), front.entry, id(PART.leftLeg)];
  }
  if (y > 382 && y < 1010 && side < 278 && inside(shoulderRibbonOutline, side, y))
    return [...ribbonFront(shoulderRibbonRails, side, y), id(PART.leftShoulderRibbon)];
  if (y > 590 && side < 459 && y < 1350) {
    const [scroll, entry] = ribbonFront(hipRibbonRails, side, y);
    return [Math.min(.623, scroll), entry, id(PART.leftHipRibbon)];
  }
  return [...torsoFront(side, y), PART.torso];
}

function encode(value, [start, end]) {
  return 1 + Math.round(254 * clamp((value - start) / (end - start)));
}

// Expand one ring at a time. Multiple adjacent paths into the same empty
// texel keep the latest local arrival in each clock. The device never bleeds
// into empty space and foreground times stay exactly as authored.
function extendIntoGaps(texture, alpha) {
  const size = width * height;
  const ring = new Int8Array(size).fill(-1);
  const queue = new Int32Array(size);
  let end = 0;
  for (let i = 0; i < size; i += 1) {
    if (alpha[i] < alphaMin) continue;
    ring[i] = 0;
    if (texture[i * 3 + 2] !== PART.driver) queue[end++] = i;
  }
  for (let position = 0; position < end; position += 1) {
    const i = queue[position];
    const distance = ring[i] + 1;
    if (distance > retirementReach) continue;
    const x = i % width;
    const y = Math.floor(i / width);
    const src = i * 3;
    for (let row = Math.max(0, y - 1); row <= Math.min(height - 1, y + 1); row += 1) {
      for (let column = Math.max(0, x - 1); column <= Math.min(width - 1, x + 1); column += 1) {
        const next = row * width + column;
        const dst = next * 3;
        if (ring[next] === -1) {
          ring[next] = distance;
          queue[end++] = next;
          texture[dst] = texture[src];
          texture[dst + 1] = texture[src + 1];
          texture[dst + 2] = texture[src + 2];
        } else if (ring[next] === distance) {
          if (texture[src] > texture[dst]) {
            texture[dst] = texture[src];
            texture[dst + 2] = texture[src + 2];
          }
          texture[dst + 1] = Math.max(texture[dst + 1], texture[src + 1]);
        }
      }
    }
  }
}

async function bake() {
  const input = sharp(artwork);
  const dimensions = await input.metadata();
  if (dimensions.width !== originalWidth || dimensions.height !== originalHeight || !dimensions.hasAlpha)
    throw new Error("The authored coordinates require the registered 1024 × 1475 artwork with alpha");
  const art = await input.resize(width, height, { fit: "fill", kernel: "linear" }).raw().toBuffer();
  const texture = Buffer.alloc(width * height * 3, 255);
  const alpha = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      const dst = i * 3;
      alpha[i] = art[i * 4 + 3];
      texture[dst + 2] = 0;
      if (alpha[i] < alphaMin) continue;
      const [scroll, entry, part] = arrival((x + .5) * originalWidth / width, (y + .5) * originalHeight / height);
      texture[dst] = part === PART.driver ? 0 : encode(scroll, scrollRange);
      texture[dst + 1] = part === PART.driver ? 0 : encode(entry, entryRange);
      texture[dst + 2] = part;
    }
  }
  extendIntoGaps(texture, alpha);
  return { alpha, art, texture };
}

const image = (data, channels = 3) => sharp(data, { raw: { width, height, channels } });

async function debug(dir, { art, alpha, texture }) {
  const palette = [
    [0, 0, 0], [250, 60, 48], [249, 157, 91], [222, 208, 89], [112, 228, 99],
    [152, 225, 75], [80, 223, 196], [67, 198, 171], [84, 161, 246], [74, 187, 242],
    [210, 108, 249], [183, 108, 241], [234, 125, 191], [248, 128, 168], [53, 226, 247], [255, 238, 108],
  ];
  const regions = Buffer.alloc(width * height * 3);
  const driverOnly = Buffer.alloc(width * height * 4);
  const scrollTimes = Buffer.alloc(width * height * 3);
  for (let i = 0; i < alpha.length; i += 1) {
    const id = texture[i * 3 + 2];
    const time = texture[i * 3];
    const outline = palette[id];
    for (let c = 0; c < 3; c += 1) {
      const background = [35, 40, 49][c];
      const original = mix(background, art[i * 4 + c], alpha[i] / 255);
      regions[i * 3 + c] = id ? mix(original, outline[c], alpha[i] < alphaMin ? .24 : .63) : background;
      scrollTimes[i * 3 + c] = id ? mix([32, 128, 236][c], [250, 105, 56][c], time / 255) : background;
      driverOnly[i * 4 + c] = art[i * 4 + c];
    }
    if (id === PART.driver) driverOnly[i * 4 + 3] = alpha[i];
  }
  await mkdir(dir, { recursive: true });
  await Promise.all([
    image(regions).png().toFile(join(dir, "prism-arrival-parts.png")),
    image(scrollTimes).png().toFile(join(dir, "prism-arrival-scroll.png")),
    image(driverOnly, 4).extract({ left: 181, top: 264, width: 149, height: 52 }).resize(596, 208).png().toFile(join(dir, "prism-arrival-driver.png")),
  ]);
}

const baked = await bake();
if (process.argv.includes("--check")) {
  const { data, info } = await sharp(target).raw().toBuffer({ resolveWithObject: true });
  if (info.width !== width || info.height !== height || info.channels !== 3 || !data.equals(baked.texture))
    throw new Error("Rexonance arrival texture differs from the reproducible bake");
  console.log(`Rexonance arrival texture matches the ${width} × ${height} RGB bake`);
} else {
  const result = await image(baked.texture).png({ compressionLevel: 9, palette: false }).toFile(target);
  console.log(`Rexonance arrival texture: ${width} × ${height} RGB, ${result.size} bytes`);
}
const debugDir = process.argv.find((arg) => arg.startsWith("--debug="))?.slice(8);
if (debugDir) await debug(debugDir, baked);
