import assert from "node:assert/strict";
import { chromium } from "playwright";

// The World topbar's section marker (aria-current="location" on STORY /
// RIDERS / RECORDS, world-home.tsx WorldSectionNav). An anchor jump lands a
// section at its scroll-margin-top, which follows the measured header height,
// and the marker must name that section on every viewport, landscape phones
// included (their toolbar-less height is 340-430px). A small height-only
// resize with no scroll (a window edge, split screen, DeX) re-syncs it.
//
//   BASE_URL=http://127.0.0.1:8098 PW_BROWSER_CHANNEL=chrome node scripts/verify-world-section-nav.mjs
const base = process.env.BASE_URL || "http://127.0.0.1:8082";
const browser = await chromium.launch({ channel: process.env.PW_BROWSER_CHANNEL || "chrome" });
const ANDROID_UA =
  "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";
const IPAD_UA =
  "Mozilla/5.0 (iPad; CPU OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1";
// Headless Chrome reports the host's cores; pin a capable device.
const CAPABLE = () => {
  for (const [key, value] of [
    ["hardwareConcurrency", 8],
    ["deviceMemory", 8],
  ]) {
    Object.defineProperty(Navigator.prototype, key, { get: () => value, configurable: true });
  }
};

async function openWorld(options) {
  const context = await browser.newContext(options);
  await context.addInitScript(CAPABLE);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(new URL("/world", base).href, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".site-shell.mirage-edition .topbar nav a[href='#riders']");
  await page.waitForFunction(
    () =>
      !document.documentElement.hasAttribute("data-loading") &&
      !document.documentElement.hasAttribute("data-route-scroll-settling"),
    undefined,
    { timeout: 20_000 },
  );
  // Hydration and the dev LoadGate settle after the first paint.
  await page.waitForTimeout(2_000);
  return { context, page, errors };
}

const current = (page) =>
  page.evaluate(
    () =>
      document.querySelector('.topbar nav a[aria-current="location"]')?.getAttribute("href") ??
      null,
  );

function scrollPosition(section) {
  const y = Math.round(window.scrollY);
  const element = section ? document.getElementById(section) : null;
  if (!element) return { y, top: null, margin: null };
  return {
    y,
    top: Math.round(element.getBoundingClientRect().top),
    margin: Math.round(parseFloat(getComputedStyle(element).scrollMarginTop)),
  };
}

const landingTolerance = 2;

async function rest(page, section = null) {
  let last = -1;
  for (let tick = 0; tick < 40; tick += 1) {
    await page.waitForTimeout(100);
    const { y, top, margin } = await page.evaluate(scrollPosition, section);
    // A long smooth jump can stall for more than one sample before moving
    // again. Only count stationary samples at the expected landing.
    const landed = top !== null && Math.abs(top - margin) <= landingTolerance;
    if (y === last && (!section || landed)) break;
    last = y;
  }
  await page.waitForTimeout(250);
}

async function checkArtwork(page, name) {
  const problems = await page.evaluate(async () => {
    await document.fonts.ready;
    const failures = [];
    const rect = (node) => node.getBoundingClientRect();
    const overlaps = (a, b) =>
      a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    const map = document.querySelector(".ws-contents > .ws-map");
    const heading = rect(document.getElementById("ws-contents-title"));
    const chapters = [...map.querySelectorAll(":scope > li > a")];
    if (chapters.length !== 6) failures.push("expected six chapter links");
    if (getComputedStyle(map, "::before").content !== "none") failures.push("track behind chapters");
    const pictures = chapters.map((link) => rect(link.querySelector("img")));
    for (const [index, link] of chapters.entries()) {
      const label = link.querySelector(".ws-map-label");
      const number = label.querySelector("b");
      const title = rect(label.querySelector("span"));
      const numberBox = rect(number);
      const labelBox = rect(label);
      const numberStyle = getComputedStyle(number);
      // 2026-12-23: each caption stands on the foot of its own picture, wholly
      // inside it, and touches no other picture or caption.
      const own = pictures[index];
      if (
        labelBox.left < own.left - 1 ||
        labelBox.right > own.right + 1 ||
        labelBox.bottom > own.bottom + 1 ||
        numberBox.top < own.top + own.height * 0.4
      ) {
        failures.push(number.textContent + ": caption leaves the foot of its picture");
      }
      if (pictures.some((picture, other) => other !== index && overlaps(labelBox, picture))) {
        failures.push(number.textContent + ": caption overlaps another picture");
      }
      if (numberBox.bottom > title.top + 1 || title.bottom > labelBox.bottom + 1 || title.right > labelBox.right + 1) {
        failures.push(number.textContent + ": number and title are not set one above the other");
      }
      if (overlaps(labelBox, heading)) failures.push(number.textContent + ": caption covers the heading");
      if (getComputedStyle(link, "::after").content !== "none" || numberStyle.borderTopWidth !== "0px") {
        failures.push(number.textContent + ": ornamental frame on picture or number");
      }
    }
    const dial = document.querySelector("#riders .rider-copy-block > .rider-ring-dial");
    const marker = dial?.querySelector("i.is-on");
    if (!marker || dial.querySelectorAll("i").length !== 8) failures.push("missing rider positions");
    if (dial && overlaps(rect(dial), rect(document.querySelector("#riders .rider-visual")))) {
      failures.push("rider dial overlaps the portrait");
    }
    if (marker && getComputedStyle(marker).boxShadow !== "none") failures.push("shadow on the full dial arm");
    return failures;
  });
  assert.deepEqual(problems, [], name + " artwork");
}

// The landscape iPad story uses the wall's inner gutters around its copy.
{
  const { context, page, errors } = await openWorld({
    viewport: { width: 1024, height: 768 },
    deviceScaleFactor: 2,
    userAgent: IPAD_UA,
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
  });
  try {
    await page.waitForSelector('html[data-ipad-viewport="contained"]');
    await page.locator('.world-stage-actions a[href="#story"]').tap();
    await page.waitForURL("**/world#story");
    const story = page.locator("#story > .story-layout");
    await story.scrollIntoViewIfNeeded();
    const { leadGap, textWidth } = await story.evaluate(async (layout) => {
      await document.fonts.ready;
      const heading = layout.querySelector(".story-heading").getBoundingClientRect();
      const copy = layout.querySelector(".story-copy");
      const lead = copy.querySelector(".story-lead").getBoundingClientRect();
      const style = getComputedStyle(copy);
      return {
        leadGap: lead.top - heading.bottom,
        textWidth: copy.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
      };
    });
    console.log(JSON.stringify({ check: "ipad-landscape-story-density", leadGap, textWidth }));
    assert.ok(leadGap >= 0 && leadGap <= 32, `iPad: heading to synopsis is ${leadGap}px`);
    assert.ok(textWidth >= 400, `iPad: synopsis text measure is ${textWidth}px`);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

// Anchor landings: the landscape phones fail without the scroll-margin-aware
// marker (a fixed 92px line never reaches a section landed at 96px).
for (const viewport of [
  { name: "landscape-844", width: 844, height: 390, android: true },
  { name: "landscape-915", width: 915, height: 412, android: true },
  { name: "landscape-740", width: 740, height: 360, android: true },
  { name: "landscape-667", width: 667, height: 375, android: true },
  { name: "phone-390", width: 390, height: 844, android: true },
  { name: "tablet-1024", width: 1024, height: 768 },
]) {
  const { context, page, errors } = await openWorld({
    viewport: { width: viewport.width, height: viewport.height },
    ...(viewport.android ? { userAgent: ANDROID_UA, isMobile: true, hasTouch: true } : {}),
  });
  await checkArtwork(page, viewport.name);
  const landings = [];
  for (const id of ["story", "riders", "records"]) {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await rest(page);
    const link = page.locator(`.topbar nav a[href="#${id}"]`);
    await link.waitFor({ state: "visible", timeout: 8_000 });
    if (id === "story") {
      await page.locator('.topbar a.brand[href="#top"]').focus();
      await page.keyboard.press("Tab");
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("href")), "#story");
      await page.keyboard.press("Enter");
    } else {
      await link.click();
    }
    await page.waitForURL(`**/world#${id}`);
    await rest(page, id);
    const { top, margin } = await page.evaluate(scrollPosition, id);
    const marked = await current(page);
    assert.ok(
      top !== null && Math.abs(top - margin) <= landingTolerance,
      `${viewport.name} #${id}: landed at ${top}, scroll-margin ${margin}`,
    );
    assert.equal(marked, `#${id}`, `${viewport.name} #${id}: aria-current ${marked}`);
    landings.push({ id, top, margin, marked });
  }
  if (viewport.name === "phone-390") {
    await page.setViewportSize({ width: 320, height: 568 });
    await checkArtwork(page, "phone-320");
  }
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ check: "anchor-landing", name: viewport.name, landings }));
  await context.close();
}

// A height-only resize under the toolbar tolerance with no scroll: the
// marker follows once it settles (the hero is svh-sized, so the sections move).
{
  const { context, page, errors } = await openWorld({ viewport: { width: 1280, height: 900 } });
  await page.evaluate(() => {
    const riders = document.getElementById("riders");
    window.scrollTo({
      top: riders.getBoundingClientRect().top + window.scrollY - 238,
      behavior: "instant",
    });
  });
  await rest(page);
  const before = { marked: await current(page), scrollY: await page.evaluate(() => scrollY) };
  assert.equal(before.marked, "#story", `before the resize ${JSON.stringify(before)}`);
  await page.setViewportSize({ width: 1280, height: 780 });
  await page.waitForTimeout(400);
  const after = await page.evaluate(() => ({
    scrollY: window.scrollY,
    top: Math.round(document.getElementById("riders").getBoundingClientRect().top),
    marker: Math.min(200, window.innerHeight * 0.22),
  }));
  const marked = await current(page);
  assert.equal(after.scrollY, before.scrollY, "the resize scrolled the page");
  assert.ok(after.top <= after.marker, `#riders did not pass the marker ${JSON.stringify(after)}`);
  assert.equal(marked, "#riders", `a resize without a scroll left aria-current on ${marked}`);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ check: "resize-without-scroll", before, after, marked }));
  await context.close();
}

await browser.close();
console.log("world section nav ok");
