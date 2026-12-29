import assert from "node:assert/strict";
import { chromium, devices } from "playwright";
import { entryElapsedTime } from "../src/lib/rexonance-ignition.js";
import { REXONANCE_NANITE_DIR } from "../src/lib/rexonance-nanites.ts";
import { REXONANCE_PRISM_ARRIVAL } from "../src/lib/rexonance-prism-driver.js";
import { REXONANCE_SUIT_ATLAS, REXONANCE_SUIT_GOLD_ATLAS } from "../src/lib/rexonance-suit.ts";
import { localUrl } from "./harness/runtime.mjs";
import { showMenuRow } from "./verify-menu-region.mjs";

const base = localUrl(process.env.BASE_URL ?? "http://127.0.0.1:8733");
const portrait = { width: 390, height: 844 };
const landscape = { width: portrait.height, height: portrait.width };
const phase = entryElapsedTime(1440);
const executablePath = process.env.PW_CHROMIUM_EXECUTABLE;
const browser = await chromium.launch({
  ...(executablePath
    ? { executablePath }
    : { channel: process.env.PW_BROWSER_CHANNEL ?? "chrome" }),
  args: ["--disable-webgl"],
});

try {
  const context = await browser.newContext({
    ...devices["iPhone 13"],
    viewport: portrait,
    reducedMotion: "no-preference",
    serviceWorkers: "block",
  });
  // Lock both builds to the same classic 2D renderer while the optional
  // Prism arrival texture and rich swarm kit are unavailable.
  await context.route("**/*", (route) => {
    const { origin, pathname } = new URL(route.request().url());
    return origin === base &&
      pathname !== REXONANCE_PRISM_ARRIVAL &&
      !pathname.startsWith(`${REXONANCE_NANITE_DIR}/`)
      ? route.continue()
      : route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${base}/world`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    () =>
      !document.documentElement.hasAttribute("data-loading") &&
      !document.querySelector(".load-gate"),
  );
  await page.locator(".side-panel-trigger").first().tap();
  const linkSelector = 'a[href="/rexonance-saga#top"]';
  await showMenuRow(page, linkSelector);
  const link = page.locator(`#site-side-panel ${linkSelector}`).first();
  await link.scrollIntoViewIfNeeded();
  await link.focus();
  await page.waitForFunction(
    (paths) =>
      paths.every((path) =>
        performance
          .getEntriesByType("resource")
          .some((entry) => new URL(entry.name).pathname === path),
      ),
    [REXONANCE_SUIT_ATLAS.src, REXONANCE_SUIT_GOLD_ATLAS.src],
  );
  await page.waitForTimeout(2000);

  // Hold the route's wall clock while the live painter reads the paused call meter.
  const time = Date.now() + 5000;
  await page.clock.install({ time: time - 1000 });
  await page.clock.pauseAt(time);
  await link.tap();
  let ready = false;
  for (let frame = 0; frame < 130 && !ready; frame++) {
    await page.clock.runFor(32);
    ready = await page.evaluate(() => {
      const suit = document.querySelector(".rx-call-sequence[data-mode=entry] .rx-suit");
      const meter = suit?.closest(".rx-call-sequence")?.querySelector(".rx-call-meter > i");
      const animation = meter?.getAnimations()[0];
      if (!animation) return false;
      animation.pause();
      animation.currentTime = 120;
      return suit.dataset.nanites === "canvas";
    });
  }
  assert.ok(ready, "the World menu entry started the nanite painter");
  await page.evaluate((at) => {
    const call = document.querySelector(".rx-call-sequence[data-mode=entry]");
    for (const animation of call.getAnimations({ subtree: true })) {
      animation.pause();
      animation.currentTime = at;
    }
  }, phase);

  const flight = await page.locator(".rx-suit-nanites > canvas:last-child").elementHandle();
  const observations = [];
  for (const viewport of [portrait, landscape, portrait]) {
    await page.setViewportSize(viewport);
    await page.clock.runFor(34);
    observations.push(
      await page.evaluate((same) => {
        const host = document.querySelector(".rx-suit-nanites");
        const call = host.closest(".rx-call-sequence");
        const canvases = [...host.querySelectorAll("canvas:not(.rx-suit-field)")];
        const offsets = canvases.map((canvas) => {
          const { left, top, width, height } = getComputedStyle(canvas);
          const { e, f } = canvas.getContext("2d").getTransform();
          return [
            parseFloat(left) + (e * parseFloat(width)) / canvas.width,
            parseFloat(top) + (f * parseFloat(height)) / canvas.height,
          ];
        });
        const current = canvases.at(-1);
        const pixels = current
          .getContext("2d")
          .getImageData(0, 0, current.width, current.height).data;
        let painted = 0;
        for (let i = 3; i < pixels.length; i += 4 * 97) if (pixels[i]) painted++;
        return {
          viewport: [innerWidth, innerHeight],
          clock: call.querySelector(".rx-call-meter > i").getAnimations()[0]?.currentTime,
          settings: [devicePixelRatio, call.dataset.tier, host.closest(".rx-suit").dataset.swarm],
          sameCanvas: current === same,
          fallback: Boolean(call.querySelector(".rx-prism-growth[data-fallback]")),
          active: !host.hasAttribute("data-standby"),
          painted,
          offsets,
        };
      }, flight),
    );
  }

  console.log(JSON.stringify({ browser: browser.version(), observations }));
  assert.deepEqual(
    observations.map(({ viewport }) => viewport),
    [
      [390, 844],
      [844, 390],
      [390, 844],
    ],
  );
  for (const {
    viewport,
    clock,
    settings,
    sameCanvas,
    fallback,
    active,
    painted,
    offsets,
  } of observations) {
    assert.equal(clock, phase);
    assert.deepEqual(settings, [3, "full", "svg"]);
    assert.ok(
      sameCanvas && fallback && active && painted > 0,
      "the same fallback canvas is painting",
    );
    assert.equal(offsets.length, 2);
    for (const [x, y] of offsets) {
      assert.ok(
        Math.abs(x) <= 1 && Math.abs(y) <= 1,
        `${viewport}: origin moved ${x}, ${y} CSS px`,
      );
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
