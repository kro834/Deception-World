// Review (2026-10-16, owner: 「前がけの生成完了時にズレるのを修正して。」): a
// seated plate is drawn on the call's flight canvas until its gold is whole
// (`to`), then painted once on the settled canvas. On fine pointers the
// flight canvas bleeds past the figure, and the browser snaps each canvas's
// box to whole pixels on its own: with the bleed in percent of the figure,
// the same figure pixel landed up to 1.9 device px apart on the two
// canvases and each plate dropped about 1 device px at its hand-off. The
// flight canvas's edges now lie whole CSS px outside the figure's (its
// backing store the figure's plus those pixels), and since round 4 the
// settled canvas shares that box and backing. This plays
// the rich entry call on a production preview (1440x900 at 2x, fine pointer):
//  1. the boxes: the flight canvas bleeds left and up by whole CSS px, never
//     past the stylesheet's bleed nor below the figure, and its backing store
//     is the figure's plus those pixels at 2x; the settled canvas shares its
//     box and backing (round 4, patch A);
//  2. the pixels: across each plate's hand-off (`to` − 2 ms → `to` + 2 ms)
//     the best sub-pixel fit of the frame after onto the frame before is no
//     shift at all. Any animation on the figure and its ancestors is held
//     at one time for both frames (the figure itself never moves since the
//     jolt went, sweep 2 F84), so only the canvases' drawing differs; the fit ignores
//     the fifth of the pixels that change most (chips and sparks passing,
//     the glint starting);
//  3. the screen: last, the engine's draws are muted and the same grid of
//     dots is drawn at the same figure pixels on each canvas; shown one at a
//     time, the dots land on the same device pixels: exactly (< 0.05 device
//     px) both ways. (Until round 4 the settled canvas kept the figure's box
//     and Chrome showed its 856 backing px over 858 device px, 0.16 device px
//     across; patch A put it on the flight canvas's box.)
// 2026-11-29 (im-robust): check 2 no longer fits screenshots. Since 2026-11-11 the WebGL skin
// (rexonance-suit-skin.ts) grows the armour and the nanite canvases stand by under it
// (data-standby, nothing drawn), so a screenshot across a plate's `to` shows the skin's moving
// liquid front plus layers that run on real time (the resonance field, dust, the fire): three
// screenshots at one held call time differ by 10/255 on average, and the "best shift" was
// random (+-1.5 px at the search window's edge, also across the 4 ms before the hand-off).
// The hand-off still exists in the classic canvas path (no WebGL), so check 2 runs there and
// compares the engine's own draw calls: a plate's whole-art draw on the flight canvas just
// before `to` and on the settled canvas just after must land on one device rect.
// PIXEL_FIT=1 brings the old screenshot fit back (it fails on the live layers).
// ALL=1 scrubs every plate with gold; PLATES=id,id picks plates; OUT=<dir>
// keeps the frames. LEGACY_GEOMETRY=1 puts the flight canvas back on its old
// box (the stylesheet's percentages at its rounded CSS size; checks 1 and 3
// only) to show that this verify fails on it.
// BASE_URL=http://127.0.0.1:8705 PW_BROWSER_CHANNEL=chrome node scripts/verify-rexonance-call-registration.mjs
import assert from "node:assert/strict";
import { chromium } from "playwright";
import sharp from "sharp";
import { REXONANCE_SUIT_GOLD_AT } from "../src/lib/rexonance-calls.ts";
import { REXONANCE_SUIT_PIECES, REXONANCE_SUIT_SIZE } from "../src/lib/rexonance-suit.ts";
import { entryElapsedTime } from "../src/lib/rexonance-ignition.js";
import { showMenuRow } from "./verify-menu-region.mjs";

const base = process.env.BASE_URL ?? process.env.BASE ?? "http://127.0.0.1:8705";
const DPR = 2;
const VIEW = { width: 1440, height: 900 };
const legacy = process.env.LEGACY_GEOMETRY === "1";
const pieces = new Map(REXONANCE_SUIT_PIECES.map((piece) => [piece.id, piece]));
const withGold = REXONANCE_SUIT_PIECES.filter((piece) => {
  const at = REXONANCE_SUIT_GOLD_AT[piece.id];
  return at && at[1] > at[0];
});
const ids = legacy
  ? []
  : process.env.ALL
    ? withGold.map((piece) => piece.id)
    : (
        process.env.PLATES ??
        "boot-foot-l,boot-shin-l,knee-disc-r,tasset-low,tasset-top,arm-fist-l,arm-fist-r,chest-pec-l,shoulder-outer-r,ribbon-lower-l"
      )
        .split(",")
        .filter(Boolean);
for (const id of ids)
  assert.ok(pieces.has(id) && REXONANCE_SUIT_GOLD_AT[id], `unknown plate ${id}`);
// In the call's order (the engine replays from the start when rewound).
ids.sort((a, b) => REXONANCE_SUIT_GOLD_AT[a][1] - REXONANCE_SUIT_GOLD_AT[b][1]);

const browser = await chromium.launch({ channel: process.env.PW_BROWSER_CHANNEL ?? "chrome" });
const context = await browser.newContext({ viewport: VIEW, deviceScaleFactor: DPR });
const page = await context.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
const failures = [];
const check = (ok, message) => ok || failures.push(message);

// Every document animation to `time` (the engine reads the call meter's);
// those on the figure and its ancestors to `hold`.
const seekOn = (on, time, hold = time) =>
  on.evaluate(
    ([at, still]) => {
      const box = document.querySelector(".rx-suit-nanites");
      const chain = new Set();
      for (let element = box; element; element = element.parentElement) chain.add(element);
      for (const animation of document.getAnimations()) {
        if (animation.timeline && !(animation.timeline instanceof DocumentTimeline)) continue;
        try {
          animation.pause();
          animation.currentTime = chain.has(animation.effect?.target) ? still : at;
        } catch {
          // A scroll-driven animation of the page below: not the call's.
        }
      }
      return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    },
    [time, hold],
  );
const seek = (time, hold = time) => seekOn(page, time, hold);

async function enter(on = page) {
  const page = on;
  const seek = (time, hold = time) => seekOn(page, time, hold);
  await page.goto(`${base}/world`, { waitUntil: "networkidle" });
  await page.waitForFunction(
    () =>
      !document.documentElement.hasAttribute("data-loading") &&
      !document.querySelector(".load-gate"),
    null,
    { timeout: 30000 },
  );
  // The suit's plan and the nanite kit prepare in idle time.
  await page.waitForTimeout(5000);
  await page.locator(".side-panel-trigger").first().click();
  // 2026-11-23: the menu is an orbital dial; turn it to the row's region first.
  await showMenuRow(page, 'a[href="/rexonance-saga#top"]');
  const link = page.locator('#site-side-panel a[href="/rexonance-saga#top"]').first();
  await link.waitFor({ state: "visible" });
  await link.evaluate((element) => element.scrollIntoView({ block: "center" }));
  await link.click();
  await page.locator('.rx-call-sequence[data-mode="entry"]').waitFor({ timeout: 10000 });
  await page
    .waitForFunction(
      () => document.querySelectorAll(".rx-suit-nanites > canvas").length === 2,
      null,
      { timeout: 2000 },
    )
    .catch(() => {});
  await seek(600);
  if (legacy)
    await page.evaluate(() => {
      // HEAD 6b7943a: the flight canvas on the stylesheet's bleed (percent of
      // the figure) at its rounded CSS size.
      const flight = document.querySelectorAll(".rx-suit-nanites > canvas")[1];
      flight.removeAttribute("style");
      flight.width = Math.round(flight.offsetWidth * 2);
      flight.height = Math.round(flight.offsetHeight * 2);
    });
  return page.evaluate(() => {
    const box = document.querySelector(".rx-suit-nanites");
    // 2026-11-28: the resonance field (2026-10-21, fba01849) puts its own two WebGL
    // canvases (.rx-suit-field) in the box before the engine's settled and flight canvases
    // (`canvas:last-child` stays the flight one). They are not the 2D pair this check is about.
    const canvases = box ? [...box.querySelectorAll("canvas:not(.rx-suit-field)")] : [];
    const rect = (element) => {
      const r = element.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    };
    return {
      bleed: box?.dataset.bleed !== undefined,
      swarm: document.querySelector(".rx-suit")?.dataset.swarm ?? null,
      box: box ? rect(box) : null,
      client: box ? [box.clientWidth, box.clientHeight] : null,
      canvases: canvases.map((canvas) => ({
        rect: rect(canvas),
        backing: [canvas.width, canvas.height],
        style: canvas.getAttribute("style"),
      })),
    };
  });
}

// 1. The boxes.
const info = await enter();
assert.equal(info.canvases.length, 2, "the nanite engine runs (settled + flight canvases)");
assert.ok(info.bleed, "the rich call bleeds its flight canvas on a fine pointer");
assert.equal(info.swarm, "canvas", "the rich call draws its own swarm");
console.log("boxes", JSON.stringify({ box: info.box, canvases: info.canvases }));
{
  const [settled, flight] = info.canvases;
  const { box } = info;
  const near = (a, b) => Math.abs(a - b) <= 1 / 64 + 1e-9;
  // Round 4 (patch A): the settled canvas shares the flight canvas's box, style and backing (was: the figure's box).
  for (const key of ["x", "y", "w", "h"])
    check(
      near(settled.rect[key], flight.rect[key]),
      `the settled canvas left the flight canvas's box (${key})`,
    );
  check(
    settled.style === flight.style,
    `the settled canvas's style ${settled.style} is not the flight canvas's`,
  );
  check(
    settled.backing[0] === flight.backing[0] && settled.backing[1] === flight.backing[1],
    `the settled canvas's backing ${settled.backing} is not the flight canvas's ${flight.backing}`,
  );
  const figure = info.client.map((size) => Math.round(size * DPR));
  // The flight canvas: whole CSS px outside the figure on every side.
  const insets = {
    left: box.x - flight.rect.x,
    top: box.y - flight.rect.y,
    right: flight.rect.x + flight.rect.w - (box.x + box.w),
    bottom: flight.rect.y + flight.rect.h - (box.y + box.h),
  };
  console.log("flight insets (CSS px)", JSON.stringify(insets));
  for (const [side, inset] of Object.entries(insets))
    check(
      near(inset, Math.round(inset)) && inset > -1 / 64,
      `the flight canvas's ${side} edge is ${inset} CSS px from the figure's, not whole`,
    );
  check(insets.left >= 1 && insets.top >= 1, "the flight canvas does not bleed left and up");
  // Never past the stylesheet's bleed, nor below. 2026-11-28: that bleed is the firestorm's room
  // (e4273509 / 104e2bd5, 2026-10-19): top -18 % / left -25 % / 150 % x 134 % of the figure, i.e.
  // 25 % left and right, 18 % up and 16 % below (the old -4 % / -2 % / 114 % x 102 % predates it).
  check(insets.left <= box.w * 0.25 + 1 / 64, `the flight canvas bleeds ${insets.left} px left`);
  check(insets.top <= box.h * 0.18 + 1 / 64, `the flight canvas bleeds ${insets.top} px up`);
  check(insets.right <= box.w * 0.25 + 1 / 64, `the flight canvas bleeds ${insets.right} px right`);
  check(insets.bottom <= box.h * 0.16 + 1 / 64, `the flight canvas bleeds ${insets.bottom} px below the figure`);
  const expected = [
    figure[0] + Math.round((insets.left + insets.right) * DPR),
    figure[1] + Math.round((insets.top + insets.bottom) * DPR),
  ];
  check(
    flight.backing[0] === expected[0] && flight.backing[1] === expected[1],
    `the flight canvas's backing ${flight.backing} is not the figure's plus its bleed (${expected})`,
  );
}

// 2. The pixels.
const U = 4; // quarter pixels
const R = 6; // ±1.5 device px
const load = (buffer, width, height) =>
  sharp(buffer)
    .extract({ left: 0, top: 0, width, height })
    .greyscale()
    .resize(width * U, height * U, { kernel: "cubic" })
    .raw()
    .toBuffer();
// The mean of the lowest 80 % of |a − b shifted| (8-bit, by histogram), for
// each shift on the grid.
function fit(a, b, width, height) {
  const W = width * U;
  const H = height * U;
  const histogram = new Float64Array(256);
  let best = null;
  let still = 0;
  for (let dy = -R; dy <= R; dy += 1)
    for (let dx = -R; dx <= R; dx += 1) {
      histogram.fill(0);
      let n = 0;
      for (let y = R; y < H - R; y += 2)
        for (let x = R; x < W - R; x += 2) {
          histogram[Math.abs(a[y * W + x] - b[(y + dy) * W + x + dx])] += 1;
          n += 1;
        }
      const keep = Math.floor(n * 0.8);
      let left = keep;
      let sum = 0;
      for (let v = 0; v < 256 && left > 0; v += 1) {
        const take = Math.min(left, histogram[v]);
        sum += take * v;
        left -= take;
      }
      const mad = sum / keep;
      if (dx === 0 && dy === 0) still = mad;
      if (!best || mad < best.mad - 1e-9) best = { dx: dx / U, dy: dy / U, mad };
    }
  return { still, best };
}
const show = ({ still, best }) =>
  `still ${still.toFixed(2)} best (${best.dx},${best.dy}) ${best.mad.toFixed(2)}`;

const scrubs = [];
let sinceEnter = 0;
let at = info;
const pixelFit = process.env.PIXEL_FIT === "1";
for (const id of pixelFit ? ids : []) {
  // The overlay closes on its own in real time: re-enter every few plates.
  if (sinceEnter >= 4) {
    at = await enter();
    sinceEnter = 0;
  }
  sinceEnter += 1;
  const piece = pieces.get(id);
  const to = REXONANCE_SUIT_GOLD_AT[id][1];
  const scale = at.box.w / REXONANCE_SUIT_SIZE.width;
  const inset = 3;
  const clip = {
    x: Math.max(0, Math.floor(at.box.x + (piece.x + inset) * scale)),
    y: Math.max(0, Math.floor(at.box.y + (piece.y + inset) * scale)),
  };
  clip.width = Math.min(Math.ceil((piece.w - inset * 2) * scale), VIEW.width - clip.x);
  clip.height = Math.min(Math.ceil((piece.h - inset * 2) * scale), VIEW.height - clip.y);
  const shots = [];
  for (const time of [to - 6, to - 2, to + 2]) {
    await seek(time, to - 2);
    const path = process.env.OUT ? `${process.env.OUT}/${id}-${time}.png` : undefined;
    shots.push(await page.screenshot({ clip, path }));
  }
  scrubs.push({ id, to, shots });
}

// 2b. The hand-offs, by the engine's own draw calls, in the classic canvas path (no WebGL: the
// skin owns the armour otherwise and the nanite canvases stand by). A plate's whole-art draw on the
// flight canvas just before its `to` and on the settled canvas just after must be one device rect.
if (!legacy && !pixelFit) {
  const classicBrowser = await chromium.launch({
    channel: process.env.PW_BROWSER_CHANNEL ?? "chrome",
    args: ["--disable-3d-apis", "--disable-webgl", "--disable-webgl2"],
  });
  const classicContext = await classicBrowser.newContext({
    viewport: VIEW,
    deviceScaleFactor: DPR,
  });
  await classicContext.addInitScript(() => {
    window.__calls = [];
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (source, ...args) {
      const host = this.canvas.parentElement;
      if (host?.classList?.contains("rx-suit-nanites") && args.length === 8) {
        const m = this.getTransform();
        window.__calls.push({
          canvas: [...host.querySelectorAll("canvas")].indexOf(this.canvas),
          args: args.slice(),
          m: [m.a, m.d, m.e, m.f],
          alpha: this.globalAlpha,
        });
      }
      return draw.call(this, source, ...args);
    };
  });
  const classic = await classicContext.newPage();
  classic.on("pageerror", (error) => errors.push(error.message));
  const rect = (call) => [
    call.args[4] * call.m[0] + call.m[2],
    call.args[5] * call.m[1] + call.m[3],
    call.args[6] * call.m[0],
    call.args[7] * call.m[1],
  ];
  const plateCalls = (calls, piece) =>
    calls.filter(
      (call) =>
        call.args[0] === piece.ax &&
        call.args[1] === piece.ay &&
        call.args[2] === piece.w &&
        call.args[3] === piece.h,
    );
  let proven = 0;
  for (const id of ids) {
    // The overlay closes on its own in real time (its hand-over timer is not the call meter's):
    // each plate gets a fresh call.
    await enter(classic);
    const piece = pieces.get(id);
    const to = REXONANCE_SUIT_GOLD_AT[id][1];
    // 2026-11-29: the engine's clock is the call's canonical time (entryCanonicalTime; since
    // 2026-10-21 the vortex holds 360 ms), while the meter and these seeks run on elapsed time.
    const meterAt = (canonical) => entryElapsedTime(canonical);
    await classic.evaluate(() => (window.__calls.length = 0));
    await seekOn(classic, meterAt(to - 2), meterAt(to - 2));
    await classic
      .waitForFunction(() => window.__calls.some((call) => call.canvas === 1), null, { timeout: 2000 })
      .catch(() => {});
    const before = plateCalls(await classic.evaluate(() => window.__calls.splice(0)), piece);
    await seekOn(classic, meterAt(to + 2), meterAt(to - 2));
    await classic
      .waitForFunction(() => window.__calls.some((call) => call.canvas === 0), null, { timeout: 2000 })
      .catch(() => {});
    const after = plateCalls(await classic.evaluate(() => window.__calls.splice(0)), piece);
    // The plate itself is the alpha-1 draw; the others (alpha < 1) are the staging's ghosts.
    const flight = before.filter((call) => call.canvas === 1 && call.alpha === 1).map(rect);
    const settled = after.filter((call) => call.canvas === 0).map(rect);
    if (!flight.length || !settled.length) {
      console.log(
        `${id} @${to}: no hand-off in the window (flight ${flight.length}, settled ${settled.length})`,
      );
      continue;
    }
    proven += 1;
    const gap = Math.max(
      ...flight.flatMap((a) =>
        settled.map((b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])))),
      ),
    );
    console.log(
      `${id} @${to}: flight ${flight[0].map((v) => v.toFixed(3))} settled ${settled[0].map((v) => v.toFixed(3))} gap ${gap.toExponential(1)} backing px`,
    );
    check(gap < 1e-6, `${id}: the settled draw lies ${gap} backing px from the flight draw`);
  }
  check(proven >= Math.min(3, ids.length), `only ${proven} hand-offs were seen in the draw calls`);
  await classicBrowser.close();
}

// 3. The screen: one grid of dots, drawn on each canvas in turn.
if (!legacy) at = await enter();
const STEP = 40;
const placed = await page.evaluate((step) => {
  const box = document.querySelector(".rx-suit-nanites");
  const canvases = [...box.querySelectorAll("canvas:not(.rx-suit-field)")]; // 2026-11-28: the WebGL field canvases have no 2D context
  const P = CanvasRenderingContext2D.prototype;
  // The figure's origin on each canvas, in its backing pixels.
  const r = (element) => element.getBoundingClientRect();
  const out = [];
  for (const canvas of canvases) {
    const g = canvas.getContext("2d");
    // Mute the engine on this context; draw through the prototype.
    for (const key of [
      "drawImage",
      "fillRect",
      "clearRect",
      "fill",
      "stroke",
      "strokeRect",
      "putImageData",
    ])
      g[key] = () => {};
    const rect = r(canvas);
    const kx = canvas.width / rect.width;
    const ky = canvas.height / rect.height;
    const ox = Math.round((r(box).left - rect.left) * kx);
    const oy = Math.round((r(box).top - rect.top) * ky);
    P.setTransform.call(g, 1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.fillStyle = "#000";
    P.fillRect.call(g, 0, 0, canvas.width, canvas.height);
    g.fillStyle = "#fff";
    // 2x2 dots on the figure's pixels (whole backing px from its origin).
    for (let y = 20; y < 1500; y += step)
      for (let x = 20; x < 830; x += step) P.fillRect.call(g, ox + x, oy + y, 2, 2);
    out.push({
      ox,
      oy,
      rect: { x: rect.left, y: rect.top, w: rect.width, h: rect.height },
      backing: [canvas.width, canvas.height],
    });
  }
  document.querySelector(".rx-call-sequence").style.visibility = "hidden";
  return out;
}, STEP);
const maps = [];
for (let k = 0; k < 2; k += 1) {
  await page.evaluate((index) => {
    for (const [i, canvas] of [...document.querySelectorAll(".rx-suit-nanites > canvas")].entries())
      canvas.style.visibility = i === index ? "visible" : "hidden";
    return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }, k);
  const c = placed[k];
  const clip = {
    x: Math.max(0, Math.floor(c.rect.x)),
    y: Math.max(0, Math.floor(c.rect.y)),
  };
  clip.width = Math.min(VIEW.width - clip.x, Math.ceil(c.rect.w) + 2);
  clip.height = Math.min(VIEW.height - clip.y, Math.ceil(c.rect.h) + 2);
  const { data, info: image } = await sharp(await page.screenshot({ clip }))
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const kx = (c.rect.w * DPR) / c.backing[0];
  const ky = (c.rect.h * DPR) / c.backing[1];
  const points = [];
  for (let y = 20; y < 1500; y += STEP)
    for (let x = 20; x < 830; x += STEP) {
      // The dot's centre where the box says it is (device px), then its
      // centroid within ±5 px of that.
      const ix = (c.rect.x - clip.x) * DPR + (c.ox + x + 1) * kx;
      const iy = (c.rect.y - clip.y) * DPR + (c.oy + y + 1) * ky;
      let sx = 0;
      let sy = 0;
      let sw = 0;
      for (let py = Math.floor(iy - 5); py <= Math.ceil(iy + 5); py += 1)
        for (let px = Math.floor(ix - 5); px <= Math.ceil(ix + 5); px += 1) {
          if (px < 0 || py < 0 || px >= image.width || py >= image.height) continue;
          const v = data[py * image.width + px];
          if (v < 20) continue;
          sx += (px + 0.5) * v;
          sy += (py + 0.5) * v;
          sw += v;
        }
      if (sw > 200) points.push([x + 1, y + 1, sx / sw + clip.x * DPR, sy / sw + clip.y * DPR]);
    }
  maps.push(points);
}
// The same figure pixel, as each canvas puts it on the screen.
const byKey = new Map(maps[1].map(([x, y, dx, dy]) => [`${x},${y}`, [dx, dy]]));
let worstX = 0;
let worstY = 0;
let pairs = 0;
for (const [x, y, dx, dy] of maps[0]) {
  const other = byKey.get(`${x},${y}`);
  if (!other) continue;
  pairs += 1;
  worstX = Math.max(worstX, Math.abs(dx - other[0]));
  worstY = Math.max(worstY, Math.abs(dy - other[1]));
}
console.log(
  `screen: ${pairs} dots on both canvases, worst gap ${worstX.toFixed(3)} device px across, ${worstY.toFixed(3)} down`,
);
// 2026-11-28: with the larger bleed part of the box lies off the 1440x900 viewport, so fewer grid dots are on screen (278).
check(pairs > 200, `only ${pairs} dots found on both canvases`);
check(
  worstY < 0.05,
  `the canvases put the same figure pixel ${worstY.toFixed(3)} device px apart down`,
);
// Round 4 (patch A): exact across too, now that both canvases share one box (was < 0.25).
check(
  worstX < 0.05,
  `the canvases put the same figure pixel ${worstX.toFixed(3)} device px apart across`,
);

await browser.close();

for (const { id, to, shots } of scrubs) {
  const { width: w, height: h } = await sharp(shots[0]).metadata();
  const [early, before, after] = await Promise.all(shots.map((shot) => load(shot, w, h)));
  const handOff = fit(before, after, w, h);
  const ahead = fit(early, before, w, h);
  console.log(`${id} @${to}: hand-off ${show(handOff)} | the 4 ms before it ${show(ahead)}`);
  // No shift fits the frame after the hand-off better than no shift at all.
  const { still, best } = handOff;
  check(
    (best.dx === 0 && best.dy === 0) || still - best.mad < 0.05,
    `${id} shifts (${best.dx},${best.dy}) device px at its hand-off (${to} ms): ${show(handOff)}`,
  );
}
check(errors.length === 0, `page errors: ${errors.join(" | ")}`);
assert.deepEqual(failures, [], "the canvases register and the hand-offs hold still");
console.log(`PASS: the canvases register; ${pixelFit ? ids.length : "the classic hand-offs"} hold still`);
