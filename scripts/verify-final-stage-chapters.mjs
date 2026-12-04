// Built-preview interaction check: BASE_URL=http://127.0.0.1:8082 node scripts/verify-final-stage-chapters.mjs
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";

const base = checkedUrl(process.env.BASE_URL || "http://127.0.0.1:8082");
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await page.goto(new URL("/final-stage", base).href, { waitUntil: "networkidle" });
  const toggle = page.getByRole("button", { name: "章を選ぶ" });
  const nav = page.locator("#fst-chapters");
  await nav.waitFor({ state: "attached" });
  await toggle.tap();
  await page.waitForFunction(() => document.querySelector('#fst-chapters') && getComputedStyle(document.querySelector('#fst-chapters')).display !== 'none');
  assert.equal(await toggle.getAttribute("aria-expanded"), "true");
  assert.equal(await nav.locator("a:visible").count(), 3);
  assert.equal(await toggle.evaluate((element) => document.activeElement === element), true);
  await nav.locator("a").first().focus();
  await page.keyboard.press("Escape");
  assert.equal(await toggle.getAttribute("aria-expanded"), "false");
  assert.equal(await toggle.evaluate((element) => document.activeElement === element), true);
  await toggle.press("Enter");
  await page.waitForFunction(() => document.activeElement === document.querySelector("#fst-chapters a[href]"));
  await page.keyboard.press("Tab");
  assert.equal(await nav.getByRole("link", { name: "人物" }).evaluate((el) => document.activeElement === el), true);
  assert.equal(await toggle.getAttribute("aria-expanded"), "true");
  await page.keyboard.press("Escape");
  assert.equal(await toggle.getAttribute("aria-expanded"), "false");
  assert.equal(await toggle.evaluate((element) => document.activeElement === element), true);
  await toggle.tap();
  await nav.getByRole("link", { name: "人物" }).tap();
  assert.equal(new URL(page.url()).hash, "#characters");
  assert.equal(await toggle.getAttribute("aria-expanded"), "false");
  console.log("Final Stage chapter toggle: open, focus, Escape and chapter selection passed");
} finally {
  await browser.close();
}
