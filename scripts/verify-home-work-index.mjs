// Cold entry, shareable works URL and the rider disclosure use real navigation.
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";

const base = process.env.BASE_URL || "http://127.0.0.1:8082";
for (const engine of (process.env.ENGINES || "chromium,webkit").split(",")) {
  const browser =
    engine === "webkit" ? await webkit.launch() : await chromium.launch({ channel: "chrome" });
  try {
    for (const javascript of [true, false]) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        javaScriptEnabled: javascript,
      });
      try {
        await context.route(
          /^https:\/\/(?:fonts\.(?:googleapis|gstatic)\.com|grok\.com)\//,
          (route) => route.abort(),
        );
        const page = await context.newPage();
        const errors = [];
        page.on("pageerror", (error) => errors.push(error.message));
        await page.goto(base, { waitUntil: "domcontentloaded" });
        const index = page.getByRole("link", { name: "作品を選ぶ", exact: true });
        assert.equal(await index.getAttribute("href"), "/?view=works");
        if (javascript) {
          // Activation during playback must never become a synthetic SKIP or ENTER.
          await page.locator(".cine-stage.is-playing").waitFor();
          await index.press("Enter");
        } else {
          await index.click();
        }
        await page.waitForURL("**/?view=works");
        if (javascript) {
          await page.locator('.command-deck-scene-buttons[role="tablist"]').waitFor();
          const shelf = page.locator(".home-rider-shelf");
          await shelf.waitFor();
          assert.equal(await shelf.evaluate((el) => el.open), false);
          const toggle = shelf.locator("summary");
          await toggle.press("Space");
          await page.locator('.home-rider-shelf[open] a[href="/riders/saga"]').waitFor();
          assert.equal(await shelf.locator("nav a").count(), 8);
          await page.reload({ waitUntil: "domcontentloaded" });
          await page.locator(".home-rider-shelf[open]").waitFor();
          await toggle.press("Enter");
          await page.locator(".home-rider-shelf:not([open])").waitFor();
          await page.goBack();
          await page.locator(".cine-stage").waitFor();
          await page.goForward();
          await page.locator(".command-deck").waitFor();
          assert.equal(await page.locator(".cine-stage").count(), 0);
        } else {
          for (const path of ["/world", "/dream-chapter", "/final-stage"]) {
            assert.ok(
              await page.locator(`a[href="${path}"]:visible`).count(),
              `no-script door ${path}`,
            );
          }
          await page.locator('a[href="/dream-chapter"]:visible').first().press("Enter");
          await page.waitForURL("**/dream-chapter");
        }
        assert.deepEqual(errors, []);
        console.log(
          engine,
          javascript
            ? "early keyboard entry, shelf, reload and history passed"
            : "scriptless entry to Dream passed",
        );
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
}
