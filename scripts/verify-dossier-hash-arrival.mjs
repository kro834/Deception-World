// A link from another page to a chapter of a character file (the World's Dogs
// card, the EP.5 pickup: /characters/dante#character-section-04) must land
// with that chapter below the file's bars, as a direct link does. 2026-12-01:
// the router's one landing was made while the section still stood lifted for
// the arrival's entrance, so a phone landed 45-75px past it (the heading under
// the bar) and a tablet or desktop landed far from it. settleRouteHash now runs
// again as the shutter lifts.
//   BASE_URL=http://localhost:8860 PW_BROWSER_CHANNEL=chrome node scripts/verify-dossier-hash-arrival.mjs
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.BASE_URL ?? "http://localhost:8082";
const HASH = "character-section-04";
const PROFILES = [
  ["390", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }],
  ["320", { viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true }],
  ["820", { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true }],
  ["1440", { viewport: { width: 1440, height: 900 } }],
];
const ready = (page) =>
  page.waitForFunction(
    () =>
      document.documentElement.dataset.family &&
      !document.documentElement.hasAttribute("data-loading") &&
      !document.documentElement.hasAttribute("data-route-cover") &&
      !document.documentElement.hasAttribute("data-route-scroll-settling"),
    null,
    { timeout: 60000 },
  );
const direct = async (browser, options) => {
  const ctx = await browser.newContext(options);
  const page = await ctx.newPage();
  await page.goto(`${base}/characters/dante?v=${Date.now()}#${HASH}`, {
    waitUntil: "domcontentloaded",
  });
  await ready(page);
  await page.waitForTimeout(3000);
  const top = await page.evaluate(
    (id) => Math.round(document.getElementById(id).getBoundingClientRect().top),
    HASH,
  );
  await ctx.close();
  return top;
};
const browser = await chromium.launch({ channel: process.env.PW_BROWSER_CHANNEL || undefined });
const failures = [];
try {
  for (const [name, options] of PROFILES) {
    const wanted = await direct(browser, options);
    const ctx = await browser.newContext(options);
    const page = await ctx.newPage();
    await page.goto(`${base}/world?v=${Date.now()}`, { waitUntil: "domcontentloaded" });
    await ready(page);
    await page.waitForTimeout(2500);
    const tab = page.locator("#manager-tab-3");
    await tab.scrollIntoViewIfNeeded();
    await tab.click();
    await page.waitForTimeout(800);
    const card = page.locator(`.other-archive-card[href="/characters/dante#${HASH}"]`).first();
    await card.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await card.click();
    await page.waitForFunction(() => location.pathname === "/characters/dante", null, {
      timeout: 30000,
    });
    await ready(page);
    await page.waitForTimeout(3000);
    const landed = await page.evaluate((id) => {
      const bar = document.querySelector(".manager-topbar, .topbar");
      return {
        top: Math.round(document.getElementById(id).getBoundingClientRect().top),
        bar: Math.round(bar.getBoundingClientRect().bottom),
      };
    }, HASH);
    if (Math.abs(landed.top - wanted) > 8)
      failures.push(`${name}: the section lands at ${landed.top}px, a direct link at ${wanted}px`);
    if (landed.top < landed.bar)
      failures.push(
        `${name}: the section starts at ${landed.top}px, under the bar (${landed.bar}px)`,
      );
    await ctx.close();
  }
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], "in-app arrival on a character file's chapter");
console.log("dossier hash arrival: ok");
