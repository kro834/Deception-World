// BASE_URL=http://127.0.0.1:4179 BROWSER=chrome|webkit node scripts/verify-rexonance-selection-recovery.mjs
// The failed-asset scenario deliberately waits for the real movie retry backoff.
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";

const base = process.env.BASE_URL || "http://127.0.0.1:4179";
const kind = process.env.BROWSER || "chrome";
assert.ok(["chrome", "webkit"].includes(kind), `Unknown browser: ${kind}`);
const browser = await (kind === "chrome" ? chromium.launch({ channel: "chrome" }) : webkit.launch());
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
let navigations = 0;
let blocked = 0;
let blockAssets = true;
page.on("request", (request) => { if (request.isNavigationRequest() && request.frame() === page.mainFrame()) navigations += 1; });
await page.route("**/rexonance-suit-20261023/**", (route) => {
  if (blockAssets) { blocked += 1; return route.abort("failed"); }
  return route.continue();
});
try {
  await page.goto(`${base}/rexonance-saga`, { waitUntil: "domcontentloaded" });
  const runway = page.locator(".rzn-suitup");
  const picker = page.locator(".rxs-assembly-form");
  await runway.waitFor({ timeout: 60000 });
  await runway.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelector(".rzn-suitup")?.dataset.rznLoad === "error", null, { timeout: 30000 });
  await picker.selectOption("max");
  await page.waitForFunction(() => document.querySelector(".rzn-movie")?.dataset.state === "error", null, { timeout: 80000 });
  assert.ok(blocked > 0, "Expected real asset requests to fail");
  const before = navigations;
  await picker.selectOption("ultra");
  await page.waitForTimeout(1500);
  assert.equal(navigations, before, "Choosing a form must not reload the document after retries fail");
  assert.equal(await picker.inputValue(), "ultra");
  assert.equal(await runway.getAttribute("data-form"), "ultra");
  await picker.selectOption("ultra");
  await picker.selectOption("standard");
  await picker.selectOption("max");
  await page.waitForTimeout(1000);
  assert.equal(navigations, before, "Rapid choices must not reload the document");
  assert.equal(await runway.getAttribute("data-form"), "max", "Latest rapid choice must win");
  blockAssets = false;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await page.waitForFunction(() => document.querySelector(".rzn-suitup")?.dataset.rznLoad === "ready", null, { timeout: 60000 });
  assert.equal(navigations, before, "Recovery must not reload the document");
  assert.equal(await runway.getAttribute("data-form"), "max", "Recovery must retain the chosen form");
  await page.waitForFunction(() => ["playing", "ended"].includes(document.querySelector(".rzn-movie")?.dataset.state), null, { timeout: 30000 });
  // The static clasp is only a stand-in for High. The registered paintings
  // include their own hardware, even after a real load failure and replay.
  assert.equal(await runway.locator(".rx-prism-driver").isVisible(), false, "MAX has its own green driver");
  console.log("PASS automatic playback resumed after recovery");
  console.log(`PASS ${kind}: failed assets, latest selection and online recovery (${blocked} blocked requests)`);
  const reduced = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  try {
    const still = await reduced.newPage();
    await still.goto(`${base}/rexonance-saga`, { waitUntil: "domcontentloaded" });
    await still.waitForFunction(() => document.querySelector("main[data-motion-ready]") && !document.documentElement.hasAttribute("data-loading"), null, { timeout: 60000 });
    const reducedPicker = still.locator(".rxs-assembly-form");
    await reducedPicker.waitFor({ timeout: 60000 });
    await reducedPicker.scrollIntoViewIfNeeded();
    // The server-rendered control appears before the client finishes hydration.
    await still.locator('.rzn-suitup[data-rzn-load="static"]').waitFor({ state: "attached" });
    assert.deepEqual(await reducedPicker.locator("option").evaluateAll((options) => options.map((option) => option.value)), ["standard", "max", "ultra"]);
    await reducedPicker.selectOption("ultra");
    await still.waitForFunction(() => document.querySelector(".rzn-suitup")?.dataset.form === "ultra");
    assert.equal(await reducedPicker.inputValue(), "ultra");
    assert.equal(await still.locator(".rzn-frame > .rx-prism-driver").isVisible(), false, "ULTRA uses the painted buckle");
    assert.equal(await still.locator(".rzn-suitup").getAttribute("data-rzn-load"), "static");
    assert.ok(!["playing", "loading"].includes(await still.locator(".rzn-movie").getAttribute("data-state")));
    console.log(`PASS ${kind}: reduced-motion form selection`);
  } finally { await reduced.close(); }
} finally {
  await context.close();
  await browser.close();
}
