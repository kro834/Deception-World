// Owner's rx17 art audit: exact call-clock 600..2400ms, every 40ms.
// Only the test clock is controlled; the real warm-up and canvas engine run.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import sharp from "sharp";
import { entryCanonicalTime, entryElapsedTime } from "../src/lib/rexonance-ignition.js";
import { REXONANCE_SUIT_PIECES, REXONANCE_SUIT_SIZE } from "../src/lib/rexonance-suit.ts";
import { showMenuRow } from "./verify-menu-region.mjs";

const base = process.env.BASE_URL ?? "http://127.0.0.1:8082";
const output = process.env.RX17_OUTPUT ?? "/private/tmp/rx17-review/baseline";
const profiles = {
  desktop: { viewport: { width: 1440, height: 900 } },
  phone: {
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 3,
  },
};
// This is also isolated by the unit audit without importing/launching Chrome.
// It validates actual recorded CSS state, not idealized source timing values.
export function assertRexonanceFaceHold({ shots, supplements }, name) {
  const faceAt = (time) => {
    const shot = [...shots, ...supplements].find((candidate) => candidate.clock === time);
    assert.ok(shot, `${name}: actual face evidence is missing at ${time}ms`);
    assert.equal(shot.faceGroups.length, 6, `${name}: six face groups at ${time}ms`);
    return shot.faceGroups;
  };
  assert.ok(faceAt(1990).every((group) => Number(group.opacity) === 0));
  assert.ok(Number(faceAt(2000)[0].opacity) > 0 && Number(faceAt(2000)[0].opacity) < 1);
  assert.ok(faceAt(2120).every((group) => Number(group.opacity) === 1));
  assert.deepEqual(faceAt(2480), faceAt(2120), `${name}: filled squares hold on the face`);
  assert.deepEqual(faceAt(2518), faceAt(2480), `${name}: scatter does not start early`);
  // The published CSS's 79% keyframe begins the first group's scatter at
  // 2519.3ms (the nominal clock is 2520ms). Do not fabricate a static frame
  // on that boundary: the first group may just begin, the other five hold.
  const boundary = faceAt(2520);
  assert.ok(
    Number(boundary[0].opacity) > 0.95 && Number(boundary[0].opacity) <= 1,
    `${name}: the first group only begins scattering at the boundary`,
  );
  assert.deepEqual(
    boundary.slice(1),
    faceAt(2518).slice(1),
    `${name}: later groups remain held at the scatter boundary`,
  );
  assert.notDeepEqual(faceAt(2560), faceAt(2518), `${name}: squares scatter after the hold`);
  assert.ok(faceAt(2650).every((group) => Number(group.opacity) < 0.09));
}

const browser = await chromium.launch({ channel: process.env.PW_BROWSER_CHANNEL ?? "chrome" });
const reports = [];
const partRegions = Object.fromEntries(
  ["helm", "tail", "ribbon"].map((group) => {
    const pieces = REXONANCE_SUIT_PIECES.filter((piece) => piece.group === group);
    const left = Math.max(0, Math.min(...pieces.map((piece) => piece.x)) - 12);
    const top = Math.max(0, Math.min(...pieces.map((piece) => piece.y)) - 12);
    const right = Math.min(
      REXONANCE_SUIT_SIZE.width,
      Math.max(...pieces.map((piece) => piece.x + piece.w)) + 12,
    );
    const bottom = Math.min(
      REXONANCE_SUIT_SIZE.height,
      Math.max(...pieces.map((piece) => piece.y + piece.h)) + 12,
    );
    return [group, { left, top, width: right - left, height: bottom - top }];
  }),
);

async function contactSheet(shots, path, { cellW = 220, cellH = 370, columns = 8 } = {}) {
  const composites = [];
  for (let i = 0; i < shots.length; i += 1) {
    const shot = shots[i];
    const tile = await sharp(shot.file)
      .resize(cellW, cellH - 24, { fit: "contain", background: "#080a10" })
      .png()
      .toBuffer();
    composites.push({
      input: tile,
      left: (i % columns) * cellW,
      top: Math.floor(i / columns) * cellH + 24,
    });
    composites.push({
      input: Buffer.from(
        `<svg width="${cellW}" height="24"><text x="10" y="18" fill="white" font-size="16">${shot.clock} ms</text></svg>`,
      ),
      left: (i % columns) * cellW,
      top: Math.floor(i / columns) * cellH,
    });
  }
  await sharp({
    create: {
      width: cellW * columns,
      height: cellH * Math.ceil(shots.length / columns),
      channels: 3,
      background: "#080a10",
    },
  })
    .composite(composites)
    .png()
    .toFile(path);
}

try {
  for (const [name, profile] of Object.entries(profiles)) {
    const dir = join(output, name);
    mkdirSync(dir, { recursive: true });
    const context = await browser.newContext(profile);
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${base}/world`, { waitUntil: "networkidle" });
    await page.waitForFunction(() => !document.querySelector(".load-gate"));
    await page.waitForTimeout(3500);
    // 2026-11-29 (im-robust): the kit is warmed when the side menu opens (owner, 2026-11-20), not
    // after the page loads, so the menu opens first; and the kit is comets, fx and guide since the
    // nano pass (2026-11-21 dropped the hex cells.webp).
    const trigger = page.locator(".side-panel-trigger").first();
    await (profile.hasTouch ? trigger.tap() : trigger.click());
    // 2026-11-23: the menu is an orbital dial; turn it to the row's region first.
    await showMenuRow(page, 'a[href="/rexonance-saga#top"]');
    const link = page.locator('#site-side-panel a[href="/rexonance-saga#top"]').first();
    await link.waitFor({ state: "visible" });
    await link.scrollIntoViewIfNeeded();
    // Round 3 (review 30): this audit is of the rich path, so the nanite
    // kit must be in: its sheets fetched, then its idle preparation.
    await page.waitForFunction(
      () =>
        ["comets.webp", "fx.webp", "guide.webp"].every((name) =>
          performance
            .getEntriesByType("resource")
            .some(
              (entry) => entry.name.includes("/rexonance-nanites-") && entry.name.endsWith(name),
            ),
        ),
      null,
      { timeout: 20000 },
    );
    await page.waitForTimeout(5000);
    await page.waitForTimeout(500);
    const time = Date.now() + 5000;
    await page.clock.install({ time: time - 1000 });
    await page.clock.pauseAt(time);
    await page.evaluate(() => {
      window.rx17Animations = new Map();
      window.rx17Freeze = (target) => {
        const now = performance.now();
        const meter = document.querySelector(".rx-call-meter > i")?.getAnimations()[0];
        if (meter && window.rx17Origin === undefined) window.rx17Origin = now;
        for (const animation of document.getAnimations()) {
          if (!window.rx17Animations.has(animation)) window.rx17Animations.set(animation, now);
          try {
            animation.pause();
            animation.currentTime =
              target === undefined
                ? now - window.rx17Animations.get(animation)
                : target - (window.rx17Animations.get(animation) - window.rx17Origin);
          } catch {
            /* finished animations */
          }
        }
        return meter ? Number(meter.currentTime) : null;
      };
    });
    await (profile.hasTouch ? link.tap() : link.click());
    let clock = null;
    // 2026-11-29: the suit and its meter mount about 1.3 s after the sequence (the route cover
    // runs first), so the frozen test clock needs far more than 40 frames before the meter exists.
    for (let frame = 0; frame < 400 && (clock === null || clock < 420); frame += 1) {
      await page.clock.runFor(1000 / 60);
      clock = await page.evaluate(() => window.rx17Freeze());
    }
    await page.locator('.rx-suit[data-nanites="canvas"]').waitFor({ state: "attached" });
    const box = await page.locator(".rx-suit-figure").boundingBox();
    assert.ok(box);
    const vp = profile.viewport;
    const x = Math.max(0, box.x - 12),
      y = Math.max(0, box.y - 12);
    const clip = {
      x,
      y,
      width: Math.min(vp.width - x, box.width + 24),
      height: Math.min(vp.height - y, box.height + 24),
    };
    const capture = async (ms, supplement = false) => {
      await page.evaluate((target) => window.rx17Freeze(target), ms);
      // Two rAFs paint the real engine from this exact, paused meter time.
      await page.clock.runFor(34);
      const state = await page.evaluate(() => {
        const suit = document.querySelector(".rx-suit");
        const meter = document.querySelector(".rx-call-meter > i")?.getAnimations()[0];
        // Round 3 (review 30): the flight canvas actually drew (a sparse
        // sample of its pixels).
        // 2026-11-29: the resonance field's two WebGL canvases come first in the box; the flight canvas is the last.
        const flight = suit?.querySelector(".rx-suit-nanites > canvas:last-child");
        let painted = 0;
        if (flight?.width) {
          const data = flight.getContext("2d").getImageData(0, 0, flight.width, flight.height).data;
          for (let i = 3; i < data.length; i += 4 * 97) if (data[i]) painted += 1;
        }
        return {
          clock: Number(meter?.currentTime),
          suit: suit?.dataset.suit,
          nanites: suit?.dataset.nanites,
          swarm: suit?.dataset.swarm,
          painted,
          standby: Boolean(suit?.querySelector(".rx-suit-nanites")?.hasAttribute("data-standby")),
          tier: suit?.closest(".rx-call-sequence")?.dataset.tier,
          canvases: [...(suit?.querySelectorAll(".rx-suit-nanites > canvas:not(.rx-suit-field)") ?? [])].map(
            (canvas) => ({ width: canvas.width, height: canvas.height }),
          ),
          faceGroups: [...(suit?.querySelectorAll(".rx-suit-pixels") ?? [])].map((group) => ({
            opacity: getComputedStyle(group).opacity,
            transform: getComputedStyle(group).transform,
          })),
        };
      });
      assert.equal(state.clock, ms);
      assert.equal(state.nanites, "canvas", `${name} ${ms}: DOM fallback is not proof`);
      // Round 3 (review 30): the rich path ran (its swarm, not the SVG
      // motes) while the engine draws, and its flight canvas painted.
      if (ms <= 2400)
        assert.equal(state.swarm, "canvas", `${name} ${ms}: the extras must run (data-swarm)`);
      // 2026-11-29: once the WebGL skin's front covers the figure (canonical ~600 ms, elapsed
      // ~960 ms with the 360 ms vortex hold) the classic canvases stand by and draw nothing
      // (rexonance-suit-surge showClassic, data-standby): from then on the skin draws the armour.
      if (state.standby)
        assert.ok(ms >= 900, `${name} ${ms}: the classic canvases stood by before the skin's front`);
      else if (ms <= 2000)
        assert.ok(state.painted > 50, `${name} ${ms}: the flight canvas drew (${state.painted})`);

      assert.equal(state.suit, "build");
      assert.equal(state.tier, "full");
      assert.equal(state.canvases.length, 2);
      assert.ok(state.canvases.every((canvas) => canvas.width > 0 && canvas.height > 0));
      assert.equal(state.faceGroups.length, 6);
      const prefix = supplement ? "supplement-" : "";
      const file = join(dir, `${prefix}${String(ms).padStart(4, "0")}.png`);
      await page.screenshot({ path: file, clip });
      const meta = await sharp(file).metadata();
      const densityX = meta.width / clip.width;
      const densityY = meta.height / clip.height;
      const parts = {};
      for (const [part, region] of Object.entries(partRegions)) {
        const left = Math.max(
          0,
          Math.floor(
            (box.x - clip.x + (region.left * box.width) / REXONANCE_SUIT_SIZE.width) * densityX,
          ),
        );
        const top = Math.max(
          0,
          Math.floor(
            (box.y - clip.y + (region.top * box.height) / REXONANCE_SUIT_SIZE.height) * densityY,
          ),
        );
        const width = Math.min(
          meta.width - left,
          Math.ceil(((region.width * box.width) / REXONANCE_SUIT_SIZE.width) * densityX),
        );
        const height = Math.min(
          meta.height - top,
          Math.ceil(((region.height * box.height) / REXONANCE_SUIT_SIZE.height) * densityY),
        );
        assert.ok(width > 0 && height > 0, `${name} ${part}: actual screenshot region`);
        const partFile = join(dir, `${prefix}${String(ms).padStart(4, "0")}-${part}.png`);
        await sharp(file).extract({ left, top, width, height }).png().toFile(partFile);
        parts[part] = { file: partFile, left, top, width, height };
      }
      return { file, ...state, parts };
    };
    // Separate evidence around the final gold lock, face fill, published hold,
    // and scatter. These do not alter the owner's 46-frame audit contract.
    // Capture monotonically: the real engine releases its rAF after the
    // last glint, so rewinding it after 2400ms would fabricate gold evidence.
    const regularTimes = Array.from({ length: 46 }, (_, index) => 600 + index * 40);
    // 2026-11-29: the face's gold fill and scatter are authored on the call's canonical clock
    // (1990 … 2650 ms; assertRexonanceFaceHold keeps those values), and the meter, which the
    // captures seek, runs on elapsed time with the 360 ms vortex hold (2026-10-21): the times
    // are captured at entryElapsedTime(canonical), and handed to the face contract on the
    // canonical clock. 2120 (the filled face) is not among the regular elapsed frames any more.
    const supplementTimes = [1986, 1990, 2000, 2120, 2480, 2518, 2520, 2560, 2650].map((time) =>
      Math.round(entryElapsedTime(time)),
    );
    const moments = [...new Set([...regularTimes, ...supplementTimes])].sort((a, b) => a - b);
    const shots = [];
    const supplements = [];
    for (const ms of moments) {
      if (regularTimes.includes(ms)) shots.push(await capture(ms));
      if (supplementTimes.includes(ms)) {
        if (regularTimes.includes(ms)) {
          // At shared moments use the exact same painted frame, without
          // advancing the page clock for another screenshot.
          supplements.push(shots.at(-1));
        } else supplements.push(await capture(ms, true));
      }
    }
    assert.equal(shots.length, 46);
    assert.equal(supplements.length, 9);
    // …and once the engine is done, RIDER！'s motes are back (data-swarm svg).
    // 2026-11-29: the engine's clock is the canonical one (the 360 ms vortex hold, 2026-10-21),
    // so the last capture (2650 ms elapsed = 2290 canonical) is not yet past its end: take the
    // frozen meter on beyond it, then let the engine tick.
    await page.evaluate(() => window.rx17Freeze(3400));
    await page.clock.runFor(200);
    assert.equal(
      await page.evaluate(() => document.querySelector(".rx-suit")?.dataset.swarm),
      "svg",
      `${name}: the SVG motes return at the finish`,
    );

    const canonical = (shot) => ({ ...shot, clock: Math.round(entryCanonicalTime(shot.clock)) });
    assertRexonanceFaceHold(
      { shots: shots.map(canonical), supplements: supplements.map(canonical) },
      name,
    );
    assert.deepEqual(errors, []);
    await contactSheet(shots, join(output, `${name}-timeline.png`));
    for (const part of Object.keys(partRegions)) {
      const relevant = shots.filter(
        (shot) => shot.clock >= (part === "helm" ? 1600 : 1400) && shot.clock <= 2040,
      );
      await contactSheet(
        relevant.map((shot) => ({ file: shot.parts[part].file, clock: shot.clock })),
        join(output, `${name}-${part}.png`),
        { cellW: 220, cellH: 240, columns: 6 },
      );
    }
    await contactSheet(
      supplements.map((shot) => ({ file: shot.parts.helm.file, clock: shot.clock })),
      join(output, `${name}-face-supplements.png`),
      { cellW: 220, cellH: 240, columns: 4 },
    );
    reports.push({
      profile: name,
      ...profile,
      engine: "canvas",
      box,
      clip,
      shots,
      supplements,
      errors,
    });
    await context.close();
  }
  writeFileSync(join(output, "frames.json"), JSON.stringify({ base, reports }, null, 2));
  console.log(
    JSON.stringify({
      output,
      profiles: reports.map((r) => ({
        profile: r.profile,
        engine: r.engine,
        frames: r.shots.length,
      })),
    }),
  );
} finally {
  await browser.close();
}
