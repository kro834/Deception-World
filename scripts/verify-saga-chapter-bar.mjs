// The Illusionculum and Meta Unitas local bar on phones: once the chapter
// button names the current chapter, the brand must still show its whole name
// (12-01: at 320px Illusionculum read イリュージ… over three lines), the
// buttons stay 44px or more, and nothing overflows sideways.
//   BASE_URL=http://localhost:8860 PW_BROWSER_CHANNEL=chrome node scripts/verify-saga-chapter-bar.mjs
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.BASE_URL ?? "http://localhost:8082";
const browser = await chromium.launch({ channel: process.env.PW_BROWSER_CHANNEL || undefined });
const failures = [];
try {
  for (const route of ["/illusionculum-saga", "/meta-unitas-saga"]) {
    for (const width of [320, 340, 360, 390]) {
      const ctx = await browser.newContext({
        viewport: { width, height: 700 },
        hasTouch: true,
        isMobile: true,
      });
      const page = await ctx.newPage();
      await page.goto(`${base}${route}?v=${Date.now()}`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(
        () =>
          document.documentElement.dataset.family &&
          !document.documentElement.hasAttribute("data-loading") &&
          !document.documentElement.hasAttribute("data-route-cover"),
        null,
        { timeout: 60000 },
      );
      await page.waitForTimeout(2000);
      await page.evaluate(() => scrollTo(0, 1200));
      await page.waitForTimeout(900);
      const r = await page.evaluate(() => {
        const name = document.querySelector(".rxs-brand b") ?? document.querySelector(".rxs-brand");
        const toggle = document.querySelector(".saga-chapter-toggle").getBoundingClientRect();
        const menu = document.querySelector(".rxs-menu-trigger").getBoundingClientRect();
        return {
          clipped: name.scrollWidth > name.clientWidth + 1,
          toggle: Math.round(toggle.height),
          menu: Math.round(Math.min(menu.width, menu.height)),
          overflow: document.documentElement.scrollWidth - innerWidth,
        };
      });
      const tag = `${route} ${width}`;
      if (r.clipped) failures.push(`${tag}: the brand name is clipped`);
      if (r.toggle < 44) failures.push(`${tag}: chapter button ${r.toggle}px`);
      if (r.menu < 44) failures.push(`${tag}: menu button ${r.menu}px`);
      if (r.overflow > 1) failures.push(`${tag}: sideways overflow ${r.overflow}px`);
      await ctx.close();
    }
  }
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], "saga local bar on phones");
console.log("saga chapter bar: ok");
