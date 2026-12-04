import { webkit } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
const base = process.env.BASE_URL;
if (!base) throw Error("BASE_URL required");
const out = resolve(process.env.OUTPUT || "output/playwright/gallery-entry-regression");
await mkdir(out, { recursive: true });
const browser = await webkit.launch();
const results = [];
for (const [width, height] of [
  [320, 740],
  [390, 844],
  [1024, 768],
  [1440, 900],
]) {
  const context = await browser.newContext({
    viewport: { width, height },
    ignoreHTTPSErrors: true,
  });
  const page = await context.newPage();
  try {
    await page.goto(base + "/gallery", { waitUntil: "domcontentloaded" });
    await page.locator(".gallery-feature-open img").first().waitFor({ timeout: 30000 });
    await page.waitForTimeout(1200);
    const state = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - innerWidth,
      images: [...document.querySelectorAll(".gallery-feature-open img")].map((i) => ({
        src: i.currentSrc,
        loaded: i.complete && i.naturalWidth > 0,
        rect: i.getBoundingClientRect().toJSON(),
      })),
    }));
    await page.screenshot({ path: `${out}/${width}.png` });
    results.push({ width, height, ...state });
  } catch (e) {
    results.push({ width, height, error: String(e) });
  } finally {
    await context.close();
  }
}
{
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    javaScriptEnabled: false,
    ignoreHTTPSErrors: true,
  });
  const page = await context.newPage();
  try {
    await page.goto(base + "/gallery", { waitUntil: "load" });
    results.push({
      test: "no-js",
      state: await page.evaluate(() => ({
        images: [...document.querySelectorAll(".gallery-feature-open img")].map((i) => ({
          src: i.currentSrc,
          loaded: i.complete && i.naturalWidth > 0,
        })),
        overflow: document.documentElement.scrollWidth - innerWidth,
      })),
    });
    await page.screenshot({ path: `${out}/no-js.png` });
  } catch (e) {
    results.push({ test: "no-js", error: String(e) });
  } finally {
    await context.close();
  }
}
{
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    ignoreHTTPSErrors: true,
  });
  const page = await context.newPage();
  try {
    await page.goto(base + "/gallery-tours", { waitUntil: "domcontentloaded" });
    await page.locator('a[href="/gallery"]').first().click();
    await page.waitForURL("**/gallery");
    await page.goBack({ waitUntil: "domcontentloaded" });
    results.push({
      test: "browser-back",
      url: page.url(),
      passed: new URL(page.url()).pathname === "/gallery-tours",
    });
  } catch (e) {
    results.push({ test: "browser-back", error: String(e) });
  } finally {
    await context.close();
  }
}
await browser.close();
for (const result of results) {
  if (result.error) result.passed = false;
  else if (result.test !== "browser-back") {
    const state = result.state ?? result;
    result.passed =
      state.overflow === 0 &&
      state.images.some(
        (image) => image.loaded && (!image.rect || (image.rect.width > 0 && image.rect.height > 0)),
      );
  }
}
await writeFile(`${out}/results.json`, JSON.stringify(results, null, 2));
console.log(JSON.stringify(results));
if (results.some((result) => !result.passed)) process.exitCode = 1;
