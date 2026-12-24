// The Illusionculum, Meta Unitas (and Teloboros, below) local bar on phones: once the chapter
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
  // 2026-12-02: the Teloboros page's own bar (.tb-nav-bar): every chapter link
  // and the menu button 44px or more, inside the phone's width, no overflow.
  for (const width of [320, 340, 360, 390, 430, 700, 701, 744]) {
    const ctx = await browser.newContext({ viewport: { width, height: 700 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    await page.goto(`${base}/rexonance-saga-s-quasar?v=${Date.now()}`, { waitUntil: "domcontentloaded" });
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
    const read = () => page.evaluate(() => ({
      links: [...document.querySelectorAll(".tb-chapters a")]
        .filter((link) => link.getClientRects().length > 0)
        .map((link) => {
          const box = link.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(link);
          const text = range.getBoundingClientRect();
          return { text: link.textContent, w: Math.round(box.width), h: Math.round(box.height), left: box.left, right: box.right, bottom: box.bottom, textLeft: text.left, textRight: text.right };
        }),
      menu: (() => {
        const box = document.querySelector(".tb-nav-bar .side-panel-trigger").getBoundingClientRect();
        return Math.round(Math.min(box.width, box.height));
      })(),
      opener: (() => {
        const button = document.querySelector(".tb-nav-bar .saga-chapter-opener");
        const box = button.getBoundingClientRect();
        return { shown: button.getClientRects().length > 0, w: Math.round(box.width), h: Math.round(box.height) };
      })(),
      // Heights of the middles of what stands on the bar.
      row: [".tb-world-back", '.tb-chapters a[aria-current="location"]', ".saga-chapter-opener", ".side-panel-trigger"]
        .map((name) => document.querySelector(`.tb-nav-bar ${name}`)?.getBoundingClientRect())
        .filter((box) => box?.height)
        .map((box) => Math.round(box.top + box.height / 2)),
      bar: Math.round(document.querySelector(".tb-nav-shell").getBoundingClientRect().height),
      overflow: document.documentElement.scrollWidth - innerWidth,
    }));
    const r = await read();
    const tag = `/rexonance-saga-s-quasar ${width}`;
    // 2026-12-04: six chapters (形態段階 added). Over 700 px all six stand on
    // the bar. To 700 px (2026-12-24; before, under 340 px) the bar is one row:
    // the way back, the chapter in view, an opener that lists them, the menu.
    if (width > 700) {
      if (r.links.length !== 6) failures.push(`${tag}: ${r.links.length} chapter links on the bar, not 6`);
      if (r.opener.shown) failures.push(`${tag}: the chapter opener shows on a bar that fits all six`);
    } else {
      if (!r.opener.shown || r.opener.w < 44 || r.opener.h < 44) failures.push(`${tag}: chapter opener ${r.opener.w}x${r.opener.h}px`);
      if (r.links.length !== 1) failures.push(`${tag}: ${r.links.length} chapter links on the closed bar, not the one in view`);
      if (r.row.length !== 4 || Math.max(...r.row) - Math.min(...r.row) > 2) failures.push(`${tag}: the bar is not one row (middles at ${r.row.join(", ")})`);
      await page.locator(".tb-nav-bar .saga-chapter-opener").click();
      await page.waitForTimeout(900);
      const open = await read();
      if (open.links.length !== 6) failures.push(`${tag}: the opened list shows ${open.links.length} chapters, not 6`);
      if (open.bar !== r.bar) failures.push(`${tag}: the bar grew from ${r.bar}px to ${open.bar}px when opened`);
      if (open.overflow > 1) failures.push(`${tag}: sideways overflow ${open.overflow}px when opened`);
      for (const link of open.links) {
        if (link.w < 44 || link.h < 44) failures.push(`${tag}: opened ${link.text} ${link.w}x${link.h}px`);
        if (link.left < 0 || link.right > width + 1) failures.push(`${tag}: opened ${link.text} outside the screen`);
      }
      const current = await page.locator('.tb-chapters a[aria-current="location"]').count();
      if (current !== 1) failures.push(`${tag}: ${current} chapters marked current in the opened list`);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(500);
      const closed = await read();
      if (closed.links.length !== 1) failures.push(`${tag}: Escape did not close the chapter list`);
    }
    for (const link of r.links) {
      if (link.w < 44 || link.h < 44) failures.push(`${tag}: ${link.text} ${link.w}x${link.h}px`);
      if (link.left < 0 || link.right > width + 1) failures.push(`${tag}: ${link.text} outside the bar`);
    }
    // The names must stand apart (at 320 with six links 形態段階 and 性能比較 ran together).
    for (let at = 1; at < r.links.length; at += 1)
      if (r.links[at].textLeft - r.links[at - 1].textRight < 4)
        failures.push(`${tag}: ${r.links[at - 1].text} and ${r.links[at].text} run together`);
    if (r.menu < 44) failures.push(`${tag}: menu button ${r.menu}px`);
    if (r.overflow > 1) failures.push(`${tag}: sideways overflow ${r.overflow}px`);
    await ctx.close();
  }
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], "saga local bar on phones");
console.log("saga chapter bar: ok");
