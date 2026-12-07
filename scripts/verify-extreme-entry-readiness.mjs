import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";
import { showMenuRow } from "./verify-menu-region.mjs";
import { EXTREME_SUITUP_CORE, extremeSuitupFigure } from "../src/lib/extreme-entry.ts";

const base = checkedUrl(process.env.BASE_URL || "http://127.0.0.1:8082");
const touch = process.env.PW_ENGINE === "webkit";
const client = await (touch ? webkit.launch() : chromium.launch({ channel: "chrome" }));
const viewport = touch ? { width: 390, height: 844 } : { width: 1440, height: 900 };
const controller = /\/assets\/extreme-entry-sequence-[^/]+\.js(?:\?.*)?$/;
const suitResources = /(?:\/extreme-suitup-20261111\/|\/assets\/extreme-suitup-engine-)/;
const select = 'a[href="/extreme-saga#top"]';

async function enter(page) {
  await page.goto(new URL("/world", base).href, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.documentElement.dataset.worldPageVisible === "true");
  await page.locator(".side-panel-trigger").first().click();
  await showMenuRow(page, select);
  const row = page.locator("#site-side-panel").locator(select).first();
  if (touch) await row.tap();
  else await row.click();
}

try {
  for (const action of ["play", "skip"]) {
    const context = await client.newContext({
      viewport,
      hasTouch: touch,
      isMobile: touch,
      serviceWorkers: "block",
    });
    const errors = [];
    const assets = [];
    let release;
    const blocked = new Promise((resolve) => {
      release = resolve;
    });
    try {
      const page = await context.newPage();
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("request", (request) => {
        if (suitResources.test(request.url())) assets.push(request.url());
      });
      await page.route(controller, async (route) => {
        await blocked;
        await route.continue();
      });
      const pending = page.waitForRequest(controller);
      await enter(page);
      await pending;
      const gate = page.locator(".load-gate.is-extreme-calls");
      const pilot = gate.locator(".exs-entry > span");
      await pilot.waitFor({ state: "visible", timeout: 5000 });
      const point = await pilot.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const stage = element.parentElement.getBoundingClientRect();
        return {
          x: box.left + box.width / 2,
          y: box.top + box.height / 2,
          w: stage.width,
          h: stage.height,
          opacity: getComputedStyle(element).opacity,
        };
      });
      const figure = extremeSuitupFigure(point.w, point.h);
      assert.ok(Math.abs(point.x - (figure.x + EXTREME_SUITUP_CORE[0] * figure.scale)) < 1);
      assert.ok(Math.abs(point.y - (figure.y + EXTREME_SUITUP_CORE[1] * figure.scale)) < 1);
      assert.equal(point.opacity, "1");
      const original = await pilot.elementHandle();
      assert.deepEqual(assets, [], "no suit engine or art before the controller");
      if (action === "skip") {
        if (touch) await gate.getByRole("button", { name: "変身演出をスキップ" }).tap();
        else await page.keyboard.press("Escape");
        await page.waitForURL((url) => url.pathname === "/extreme-saga");
        await gate.waitFor({ state: "detached" });
        const response = page.waitForResponse(controller);
        release();
        await (await response).finished();
        await page.evaluate(
          () =>
            new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
        );
        assert.equal(await page.locator(".load-gate").count(), 0);
        assert.deepEqual(assets, [], "leaving the pending sequence must not start its renderer");
      } else {
        release();
        await page.waitForFunction(
          (pilotNode) => pilotNode.isConnected && pilotNode.style.opacity === "0",
          original,
        );
        assert.ok(
          assets.some((url) => url.includes("/extreme-suitup-20261111/")),
          "the real suit took over",
        );
        await page.waitForURL((url) => url.pathname === "/extreme-saga");
        await gate.waitFor({ state: "detached" });
      }
      await original.dispose();
      assert.deepEqual(errors, []);
      console.log(JSON.stringify({ engine: touch ? "webkit" : "chrome", action, passed: true }));
    } finally {
      release();
      await context.close();
    }
  }
} finally {
  await client.close();
}
