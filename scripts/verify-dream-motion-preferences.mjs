// BASE_URL=http://127.0.0.1:8574 PW_ENGINE=chromium|webkit node scripts/verify-dream-motion-preferences.mjs
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { RENDER_QUALITY_KEY } from "../src/lib/render-quality.ts";
import { checkedUrl } from "./browser-guard.mjs";

const base = checkedUrl(process.env.BASE_URL || "http://127.0.0.1:8574");
const engine = process.env.PW_ENGINE || "chromium";
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
const browser =
  engine === "webkit"
    ? await webkit.launch()
    : await chromium.launch(
        executablePath
          ? { executablePath }
          : { channel: process.env.PW_BROWSER_CHANNEL || "chrome" },
      );

async function openControls(page) {
  await page.locator(".dream-screening-trigger:enabled").waitFor({ state: "attached" });
  const details = page.locator(".dream-cinema-console");
  if (!(await details.evaluate((node) => node.open))) {
    await details.locator("summary").filter({ hasText: "夢境の演出" }).click();
  }
  return details.getByRole("button", { name: /夢境の動き/ });
}

// The user's switch and the effective motion policy are independent.
async function checkMotion(page, choice, active = choice) {
  const mode = active ? "on" : "off";
  await page
    .locator(`.dream-cinema-effects[data-motion="${mode}"]`)
    .getByRole("button", {
      name: choice ? "夢境の動き：入" : "夢境の動き：切",
      pressed: choice,
      exact: true,
    })
    .waitFor({ timeout: 8000 });
  await page
    .locator(`.dream-cinema-atmosphere[data-motion="${mode}"]`)
    .waitFor({ state: "attached" });
}

async function preference(page) {
  const toggle = await openControls(page);
  await checkMotion(page, true);
  await toggle.click();
  await checkMotion(page, false);
  await page.reload({ waitUntil: "domcontentloaded" });
  const restored = await openControls(page);
  await checkMotion(page, false);
  await restored.click();
  await checkMotion(page, true);
}

async function posters(page, scenario) {
  const toggle = await openControls(page);
  const normal = scenario === "normal";
  if (scenario === "lightweight") {
    assert.equal(await page.locator("html").getAttribute("data-world-effects"), "economy");
  } else if (!normal) {
    await checkMotion(page, true);
    await page.emulateMedia({ reducedMotion: "reduce" });
  }
  await checkMotion(page, true, normal);
  const lock = page.locator(".dream-poster-lock");
  await lock.click();
  assert.equal(await lock.getAttribute("aria-pressed"), "true");
  if (normal) {
    await toggle.click();
    await checkMotion(page, false);
    assert.equal(await lock.getAttribute("aria-pressed"), "true");
    await toggle.click();
    await checkMotion(page, true);
  }
  await page.getByRole("button", { name: "次のポスターを表示", exact: true }).click();
  await page.locator('#dream-poster-tab-1[aria-selected="true"]').waitFor();
  if (scenario === "reduced-motion") {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await checkMotion(page, true);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await checkMotion(page, true, false);
  }
  assert.equal(await lock.getAttribute("aria-pressed"), "true");
  const panel = page.locator("#dream-poster-panel");
  assert.equal(await panel.getAttribute("aria-labelledby"), "dream-poster-tab-1");

  // Sample the busy commit itself. Cached pictures can finish before click() returns.
  const trace = await panel.evaluateHandle((node) => {
    const shuffle = node.closest(".dream-poster-stage").querySelector(".dream-poster-shuffle");
    const sample = () => ({
      image: getComputedStyle(node.querySelector(":scope > img")).animationName,
      icon: getComputedStyle(shuffle.querySelector(":scope > b")).animationName,
    });
    const before = sample();
    let busy;
    const prior = [];
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        if (record.target === node) prior.push(record.oldValue);
        if (record.target === shuffle && shuffle.getAttribute("aria-busy") === "true")
          busy = sample();
      }
    });
    observer.observe(node, { attributeFilter: ["aria-labelledby"], attributeOldValue: true });
    observer.observe(shuffle, { attributeFilter: ["aria-busy"] });
    return () => {
      observer.disconnect();
      return { before, busy, after: sample(), prior };
    };
  });
  await page.getByRole("button", { name: "ポスターをシャッフル", exact: true }).click();
  await page
    .locator('#dream-poster-panel[aria-busy="false"]:not([aria-labelledby="dream-poster-tab-1"])')
    .waitFor();
  const { before, busy, after, prior } = await trace.evaluate((finish) => finish());
  const idle = { image: normal ? "dream-poster-enter" : "none", icon: "none" };
  const shuffling = normal
    ? { image: "dream-poster-shuffle-in", icon: "dream-shuffle-symbol" }
    : idle;
  assert.deepEqual(
    { before, busy, after },
    { before: idle, busy: shuffling, after: idle },
    "manual selection, shuffle and final picture follow the motion policy",
  );
  if (!normal)
    assert.deepEqual(
      prior,
      ["dream-poster-tab-1"],
      "quiet shuffle must go straight to its final picture",
    );
  assert.equal(await lock.getAttribute("aria-pressed"), "true");
}

const failures = [];
try {
  for (const scenario of ["preference", "reduced-motion", "lightweight", "normal"]) {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      reducedMotion: "no-preference",
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    try {
      if (scenario === "lightweight") {
        await page.addInitScript(
          ({ key, origin }) => {
            if (window !== window.top || location.origin !== origin) return;
            localStorage.setItem(key, JSON.stringify({ quality: "lightweight", revision: 1 }));
          },
          { key: RENDER_QUALITY_KEY, origin: new URL(base).origin },
        );
      }
      await page.goto(new URL("/dream-chapter", base).href, { waitUntil: "domcontentloaded" });
      if (scenario === "preference") await preference(page);
      else await posters(page, scenario);
      assert.deepEqual(errors, []);
      console.log(`${engine} ${scenario} passed`);
    } catch (error) {
      failures.push(new Error(`${engine} ${scenario}: ${error.message}`, { cause: error }));
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
if (failures.length) throw new AggregateError(failures, "Dream motion regressions");
