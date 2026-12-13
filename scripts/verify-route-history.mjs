import assert from "node:assert/strict";
import { chromium } from "playwright";
// 2026-11-23: the menu is an orbital dial; a row is shown once its region is chosen.
import { showMenuRow } from "./verify-menu-region.mjs";

const base = process.env.BASE_URL || "http://127.0.0.1:8082";
const browser = await chromium.launch({ channel: process.env.PW_BROWSER_CHANNEL || "chrome" });
const results = [];

async function openMenu(page) {
  await page.locator(".side-panel-trigger").click();
  await page.waitForFunction(() => document.querySelector(".side-panel")?.dataset.open === "true");
  await page.waitForFunction(() =>
    document.querySelector(".side-panel")?.contains(document.activeElement),
  );
}

const world = new URL("/world#manager-archive-dogs", base).href;

async function chooseSaga(page) {
  await openMenu(page);
  const link = '.side-panel-links a[href="/riders/saga"]';
  await showMenuRow(page, link);
  await page.locator(link).click();
}

async function backBeforeCommit(page) {
  // data-loading also spans the new history entry. Hold only the rider module
  // so Back is unambiguously issued from World, even on a busy renderer.
  const chunk = /\/(?:assets\/_id-[\w-]{8}\.js|src\/routes\/riders\/(?:\$|%24)id\.tsx)(?:\?.*)?$/;
  const gate = Promise.withResolvers();
  let held;
  const hold = async (route) => {
    held = route.request();
    await gate.promise;
    await route.continue();
  };
  await page.route(chunk, hold);
  try {
    await Promise.all([page.waitForRequest(chunk), chooseSaga(page)]);
    await page.waitForFunction(() => document.documentElement.dataset.loading === "true");
    assert.ok(held, "Saga route preload must be held");
    assert.equal(page.url(), world, "Back must precede the Saga history entry");
    await page.goBack({ waitUntil: "domcontentloaded" });
    await page.waitForURL("**/characters/dante");
  } finally {
    gate.resolve();
  }
  // Removing the final interception before continue() finishes can release
  // the request a second time. Wait for the actual late response first.
  const response = await held.response();
  assert.ok(response?.ok(), "late Saga preload must actually return");
  assert.equal(await response.finished(), null, "late Saga preload must finish");
  await page.unroute(chunk, hold);
}

async function backAfterCommit(page) {
  // A separate, unrestricted visit exercises the opposite side of the commit.
  await page.goto(world, { waitUntil: "domcontentloaded" });
  const ready = () =>
    page.waitForFunction(
      () =>
        history.state?.__TSR_key &&
        document.querySelector('#manager-tab-3[aria-selected="true"]') &&
        !document.querySelector("html[data-loading], .load-gate"),
    );
  await ready();
  const key = await page.evaluate(() => history.state.__TSR_key);
  await chooseSaga(page);
  await page.waitForURL("**/riders/saga");
  const sagaKey = await page.evaluate(() => history.state?.__TSR_key);
  assert.ok(sagaKey && sagaKey !== key, "Saga must have a distinct history entry");
  await page.goBack({ waitUntil: "domcontentloaded" });
  await page.waitForURL(world);
  await ready();
  assert.equal(await page.evaluate(() => history.state.__TSR_key), key);
}

try {
  for (const viewport of [
    { name: "desktop", width: 1280, height: 800 },
    { name: "iphone", width: 390, height: 844 },
  ]) {
    const context = await browser.newContext({ viewport, hasTouch: viewport.name === "iphone" });
    const page = await context.newPage();
    await page.goto(new URL("/characters/dante", base).href, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1500);

    await openMenu(page);
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => document.activeElement?.matches(".side-panel-trigger"));
    assert.equal(await page.locator(".side-panel").getAttribute("data-open"), "false");
    results.push({
      viewport: viewport.name,
      check: "pointer menu then Escape restores its trigger",
    });

    await page.locator(".manager-back").click();
    await page.waitForURL("**/world*");
    await page.waitForTimeout(1800);
    await backBeforeCommit(page);
    await page.waitForTimeout(2000);
    assert.equal(
      new URL(page.url()).pathname,
      "/characters/dante",
      "an old cover must not navigate after Back",
    );
    assert.equal(await page.locator(".load-gate").count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.loading), undefined);
    results.push({
      viewport: viewport.name,
      check: "Back during a cover stays on restored history",
    });

    await chooseSaga(page);
    await page.waitForURL("**/riders/saga");
    await page.waitForFunction(
      () => !document.documentElement.dataset.loading && !document.querySelector(".load-gate"),
    );
    results.push({
      viewport: viewport.name,
      check: "the next route still works after cancellation",
    });

    await backAfterCommit(page);
    results.push({
      viewport: viewport.name,
      check: "Back after Saga commits restores the same World entry and archive tab",
    });

    await page.goto(new URL("/rexonance-saga", base).href, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1500);
    await openMenu(page);
    await showMenuRow(page, '.side-panel-links a[href="/rexonance-saga#performance"]');
    await page.locator('.side-panel-links a[href="/rexonance-saga#performance"]').click();
    assert.equal(
      await page.locator(".load-gate").count(),
      0,
      "a same-page menu link must not replay the route cover",
    );
    await page.waitForURL("**/rexonance-saga#performance");
    await page.waitForTimeout(1400);
    const landing = await page
      .locator("#performance")
      .evaluate((element) => element.getBoundingClientRect().top);
    assert.ok(
      landing >= -4 && landing < 160,
      `performance section must land under the header (${landing})`,
    );
    results.push({
      viewport: viewport.name,
      check: "same-page menu aligns the section without a cover",
      top: landing,
    });
    await context.close();
  }
  console.log(JSON.stringify(results, null, 2));
} finally {
  await browser.close();
}
