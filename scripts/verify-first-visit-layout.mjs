#!/usr/bin/env node
/**
 * What is on screen keeps its place while the rest of it arrives.
 *
 *   BASE_URL=http://127.0.0.1:8172 node scripts/verify-first-visit-layout.mjs
 *   PW_ENGINE=webkit BASE_URL=… node scripts/verify-first-visit-layout.mjs
 *
 * A first visit draws a page in the system's face and swaps the web face in
 * when it comes; the comments card at the end of a page is read when the
 * reader gets there; a glossary card is measured as it goes by. None of the
 * three may move the page (2026-12-17: 44px, 51px, 116px, and a layout shift
 * of 0.71 over World's glossary at 390px).
 */
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";

const base = new URL(process.env.BASE_URL || "http://127.0.0.1:8271");
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(base.hostname), "loopback only");
const engine = process.env.PW_ENGINE === "webkit" ? webkit : chromium;
const browser = await (engine === webkit ? webkit.launch() : chromium.launch({ channel: "chrome" }));
const open = async (width, height = width > 1000 ? 900 : 844) => {
  const phone = width < 1000;
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile: phone,
    hasTouch: phone,
    serviceWorkers: "block",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  return { context, page };
};

/** The top of `below`, in the page, before and after the web face `face`. */
async function checkFace({ path, width, below, face, sample }) {
  const { context, page } = await open(width);
  try {
    let release;
    const held = new Promise((resolve) => (release = resolve));
    await context.route(/\.woff2|\/\/fonts\.(?:gstatic|googleapis)\.com/, async (route) => {
      await held;
      await route.continue().catch(() => {});
    });
    await page.goto(new URL(path, base).href, { waitUntil: "domcontentloaded" });
    const element = page.locator(below).first();
    await element.waitFor();
    const top = () =>
      element.evaluate(
        (node) =>
          new Promise((resolve) => {
            // Let an arrival's own rise end before the place is read.
            let last = NaN;
            let same = 0;
            const read = () => {
              const now = node.getBoundingClientRect().top + window.scrollY;
              same = Math.abs(now - last) < 0.5 ? same + 1 : 0;
              last = now;
              if (same > 20) resolve(Math.round(now));
              else requestAnimationFrame(read);
            };
            read();
          }),
      );
    const before = await top();
    release();
    const arrived = await page
      .waitForFunction(([font, text]) => document.fonts.check(font, text), [face, sample], { timeout: 15_000 })
      .then(() => true, () => false);
    if (!arrived) {
      console.log(`SKIP ${path} ${width}: the web face did not arrive (offline?)`);
      return;
    }
    const after = await top();
    assert.ok(
      Math.abs(after - before) <= 2,
      `${path} at ${width}px: ${below} moved from ${before} to ${after}px when the web face arrived`,
    );
    console.log(`PASS ${path} ${width} ${before} -> ${after}px when the web face arrives`);
  } finally {
    await context.close();
  }
}

/** The comments card has its last height from the moment it is there. */
async function checkCommentsCard(path, width) {
  const { context, page } = await open(width);
  try {
    await context.route("**/api/discussion?**", async (route) => {
      assert.equal(route.request().method(), "GET");
      const viewer = new URL(route.request().url()).searchParams.get("view") === "viewer";
      await new Promise((resolve) => setTimeout(resolve, 300));
      await route.fulfill({
        json: viewer
          ? { signedIn: false, canModerate: false, liked: false, likedCommentIds: [], ownCommentIds: [] }
          : { comments: [], commentCount: 0, likeCount: 0, nextCursor: null },
      });
    });
    await page.goto(new URL(path, base).href, { waitUntil: "load" });
    const card = page.locator(".site-discussion > .discussion-page");
    await card.waitFor({ state: "attached" });
    await page.evaluate(() => document.fonts.ready);
    await card.evaluate((node) => {
      const seen = (window.__cardHeights = []);
      const read = () => {
        const height = Math.round(node.getBoundingClientRect().height);
        const state = node.querySelector(".discussion-account")
          ? "answered"
          : node.querySelector(".discussion-actions")
            ? "counted"
            : node.querySelector(".discussion-content")
              ? "loading"
              : "heading";
        if (seen.at(-1)?.height !== height || seen.at(-1)?.state !== state) seen.push({ state, height });
        requestAnimationFrame(read);
      };
      read();
    });
    await card.evaluate((node) => node.scrollIntoView({ block: "end", behavior: "instant" }));
    await card.getByRole("link", { name: "ログインして参加" }).waitFor();
    const seen = await page.evaluate(() => window.__cardHeights);
    assert.equal(seen[0].state, "heading", "the card was watched from before it was read");
    const heights = seen.map(({ height }) => height);
    assert.ok(
      Math.max(...heights) - Math.min(...heights) <= 1,
      `${path} at ${width}px: the comments card changed height: ${seen.map((s) => `${s.state} ${s.height}`).join(" > ")}`,
    );
    console.log(`PASS ${path} ${width} comments card ${heights[0]}px from its heading to its answer`);
  } finally {
    await context.close();
  }
}

/** Reading World's glossary shifts nothing (Chrome reports layout shifts). */
async function checkGlossary(width) {
  const { context, page } = await open(width);
  try {
    await page.goto(new URL("/world", base).href, { waitUntil: "load" });
    const register = page.locator(".wa-glossary");
    await register.waitFor({ state: "attached" });
    await page.waitForTimeout(2500);
    await register.evaluate((node) => {
      window.__shift = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries())
          if (entry.sources.some(({ node: part }) => part && node.contains(part))) window.__shift += entry.value;
      }).observe({ type: "layout-shift" });
      window.scrollTo({ top: node.getBoundingClientRect().top + window.scrollY - window.innerHeight, behavior: "instant" });
    });
    await page.waitForTimeout(600);
    await page.mouse.move(width / 2, 400);
    for (let step = 0; step < 34; step++) {
      await page.mouse.wheel(0, 120);
      await page.waitForTimeout(40);
    }
    await page.waitForTimeout(300);
    const { shift, measured } = await page.evaluate(() => ({
      shift: window.__shift,
      measured: document.querySelectorAll('.wa-glossary > [data-reading-measured="true"]').length,
    }));
    assert.ok(measured > 3, `cards that were read are measured (${measured})`);
    assert.ok(shift < 0.01, `World's glossary at ${width}px: layout shift ${shift.toFixed(3)} over ${measured} cards`);
    console.log(`PASS /world ${width} glossary: layout shift ${shift.toFixed(3)}, ${measured} cards measured`);
  } finally {
    await context.close();
  }
}

const failures = [];
const check = async (run) => {
  try {
    await run();
  } catch (error) {
    failures.push(error);
    console.error(`FAIL ${error.message}`);
  }
};
try {
  await check(() =>
    checkFace({
      path: "/final-stage#archive",
      width: 390,
      below: ".fst-hero .rxs-hero-lede",
      face: '700 30px "Zen Kaku Gothic New"',
      sample: "ファイナルステージ",
    }),
  );
  await check(() =>
    checkFace({
      path: "/search",
      width: 390,
      below: ".search-workbench > .search-ring",
      face: '600 13px "Noto Sans JP"',
      sample: "Dream",
    }),
  );
  for (const width of [390, 1440]) await check(() => checkCommentsCard("/characters/dante", width));
  if (engine === chromium) await check(() => checkGlossary(390));
} finally {
  await browser.close();
}
assert.equal(failures.length, 0, `${failures.length} of the first-visit layout checks failed`);
console.log("first-visit layout: ok", engine.name());
