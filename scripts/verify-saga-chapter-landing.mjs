// A jump to a chapter of the Illusionculum, Meta Unitas or Teloboros page (the chapter bar,
// a shared link, a reload on the hash) must land with the chapter's heading
// below the sticky local bar, at every width. 2026-12-01: from 681px the
// Illusionculum 03 形態 heading (and from 1100px the 02 変身 heading) stood
// under the bar, because the 11-26 padding trims left them 30-45px under their
// sections' tops and every chapter lands 64px inside its section.
//   BASE_URL=http://localhost:8860 PW_BROWSER_CHANNEL=chrome node scripts/verify-saga-chapter-landing.mjs
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.BASE_URL ?? "http://localhost:8082";
const SITES = {
  "/illusionculum-saga": ["overview", "suitup", "forms", "armour", "arsenal", "abilities"],
  "/meta-unitas-saga": ["overview", "suitup", "stages", "armor", "arsenal", "abilities"],
  // 2026-12-02: the Teloboros page's own bar (.tb-nav-shell), every chapter it lists.
  "/rexonance-saga-s-quasar": ["overview", "assembly", "forms", "performance", "finishers", "record"],
};
const BAR = { "/rexonance-saga-s-quasar": ".tb-nav-shell" };
const SIZES = [
  [390, 844, true],
  [820, 1180, true],
  [1100, 800, false],
  [1440, 900, false],
];
const browser = await chromium.launch({ channel: process.env.PW_BROWSER_CHANNEL || undefined });
const failures = [];
try {
  for (const [width, height, touch] of SIZES) {
    const ctx = await browser.newContext({
      viewport: { width, height },
      hasTouch: touch,
      isMobile: touch,
    });
    for (const [route, hashes] of Object.entries(SITES)) {
      for (const hash of hashes) {
        const page = await ctx.newPage();
        await page.goto(`${base}${route}?v=${Date.now()}#${hash}`, {
          waitUntil: "domcontentloaded",
        });
        await page.waitForFunction(
          () =>
            document.documentElement.dataset.family &&
            !document.documentElement.hasAttribute("data-loading") &&
            !document.documentElement.hasAttribute("data-route-cover"),
          null,
          { timeout: 60000 },
        );
        await page.waitForTimeout(3000);
        const r = await page.evaluate(([id, barSelector]) => {
          const bar = document.querySelector(barSelector).getBoundingClientRect();
          const section = document.getElementById(id);
          const heading = section.querySelector("h2") ?? section;
          const range = document.createRange();
          range.selectNodeContents(heading);
          return {
            bar: Math.round(bar.bottom),
            text: Math.round(range.getBoundingClientRect().top),
          };
        }, [hash, BAR[route] ?? ".rxs-local-nav"]);
        if (r.text < r.bar)
          failures.push(
            `${width} ${route}#${hash}: heading text at ${r.text}, bar ends at ${r.bar}`,
          );
        await page.close();
      }
    }
    await ctx.close();
  }
  const reduced = await browser.newContext({
    viewport: { width: 320, height: 700 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: "reduce",
  });
  try {
    const page = await reduced.newPage();
    const url = `${base}/rexonance-saga-s-quasar`;
    await page.goto(url, { waitUntil: "domcontentloaded" });
    const staticStage = page.locator('#assembly[data-enhanced="true"][data-reduced="true"]');
    await staticStage.waitFor({ state: "attached" });
    const chapterMap = page.locator(".tb-chapter-map");
    const links = await chapterMap.locator("a").evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("href")),
    );
    assert.deepEqual(links, SITES["/rexonance-saga-s-quasar"].map((hash) => `#${hash}`));
    await chapterMap.locator('a[href="#performance"]').click();
    await page.waitForURL("**#performance");
    await page.waitForFunction(() =>
      document.querySelector('.tb-chapters a[href="#performance"][aria-current="location"]'),
    );
    const stageBox = await staticStage.boundingBox();
    const consoleBox = await staticStage.locator(".tb-assembly__console").boundingBox();
    assert.ok(
      stageBox && consoleBox && consoleBox.y + consoleBox.height <= stageBox.y + stageBox.height + 1,
      "the reduced-motion assembly console must stay inside its section",
    );
  } finally {
    await reduced.close();
  }
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], "chapter headings under the local bar after a jump");
console.log("saga chapter landing: ok");
