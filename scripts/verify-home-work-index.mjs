// Cold entry, shareable works URL and the rider disclosure use real navigation.
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";

async function checkDirectory(page) {
  const footer = page.locator(".command-deck-footer");
  const rows = await footer.locator("a").evaluateAll((links) => {
    const counts = new Map();
    for (const link of links) {
      const rect = link.getBoundingClientRect();
      if (rect.height < 44) throw new Error("資料リンクの高さが44px未満");
      const y = Math.round(rect.top);
      counts.set(y, (counts.get(y) || 0) + 1);
    }
    return [...counts.values()];
  });
  assert.deepEqual(rows, [2, 2], "four resource links form two complete rows on a phone");

  await page.setViewportSize({ width: 320, height: 568 });
  const header = await page.locator(".command-deck-header").evaluate((el) => ({
    height: el.offsetHeight,
    targets: [...el.querySelectorAll("nav a")].map((a) => [a.offsetWidth, a.offsetHeight]),
  }));
  assert.ok(header.height <= 72, `320px header wraps to ${header.height}px`);
  assert.ok(header.targets.every(([w, h]) => w >= 44 && h >= 44));

  await page.setViewportSize({ width: 1440, height: 900 });
  const toggle = page.locator(".home-rider-shelf > summary");
  const position = () => toggle.evaluate((el) => {
    const { left, top } = el.getBoundingClientRect();
    return [Math.round(left + scrollX), Math.round(top + scrollY)];
  });
  const closed = await position();
  await toggle.press("Enter");
  await page.locator(".home-rider-shelf[open]").waitFor();
  assert.deepEqual(await position(), closed, "opening riders keeps the summary in place");
  await toggle.press("Enter");
  await page.locator(".home-rider-shelf:not([open])").waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
}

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
        if (javascript) {
          await page.locator('.command-deck[data-scene="world"]').waitFor();
        }
        await page.goto(new URL("/?opening=1", base).href, { waitUntil: "domcontentloaded" });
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
          await checkDirectory(page);
          const toggle = shelf.locator("summary");
          await toggle.press("Space");
          await page.locator('.home-rider-shelf[open] a[href="/riders/saga"]').waitFor();
          assert.equal(await shelf.locator("nav a").count(), 8);
          await page.reload({ waitUntil: "domcontentloaded" });
          await page.locator(".home-rider-shelf[open]").waitFor();
          const rider = shelf.locator('a[href="/riders/saga"]');
          await rider.press("Enter");
          await page.waitForURL("**/riders/saga");
          await page.locator("html:not([data-loading])").waitFor();
          await page.goBack();
          await page.waitForFunction(() =>
            document.activeElement?.matches('.home-rider-shelf a[href="/riders/saga"]')
          );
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
