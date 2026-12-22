// Keyboard and short-landscape regressions. Both players use local fixtures.
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { browserChannel, localUrl } from "./harness/runtime.mjs";

const base = localUrl(process.env.BASE_URL);
const engine = process.env.PW_ENGINE === "webkit" ? "webkit" : "chromium";
const browser = await (engine === "webkit" ? webkit : chromium).launch({
  ...(engine === "chromium" ? { channel: browserChannel() } : {}),
  proxy: { server: "http://127.0.0.1:1", bypass: new URL(base).hostname },
});

async function check(path, width, key = "") {
  const context = await browser.newContext({
    viewport: { width, height: 320 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  try {
    const errors = [];
    await context.route("**/*", (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (req.method() !== "GET") return route.abort();
      if (url.origin === base && !url.pathname.startsWith("/api/")) return route.continue();
      if (
        req.resourceType() === "document" &&
        /^https:\/\/www\.youtube(?:-nocookie)?\.com\/embed\//.test(url.href)
      )
        return route.fulfill({ contentType: "text/html", body: "<title>Local player</title>" });
      return route.abort();
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(base + path, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => {
      const section = document.getElementById(location.hash.slice(1));
      return (
        section &&
        !document.documentElement.matches("[data-loading],[data-route-scroll-settling]") &&
        Math.abs(
          section.getBoundingClientRect().top -
            parseFloat(getComputedStyle(section).scrollMarginTop),
        ) <= 3
      );
    });
    const section = page.locator(path.endsWith("#ed") ? "#ed.theme-video" : "#op.theme-video");
    const link = section.locator("header > a");
    const player = section.locator("iframe");
    if (key) {
      await player.waitFor({ state: "attached" });
      await page.waitForFunction(
        () => document.querySelector(".site-shell")?.dataset.mirageBoot === "done",
      );
    }
    const linkBox = await link.boundingBox();
    assert.ok(linkBox && linkBox.width >= 44 && linkBox.height >= 44);
    const top = await page.evaluate(() =>
      Math.max(
        0,
        ...[...document.querySelectorAll(".topbar, .dream-site-header, .dream-chapter-nav")].map(
          (bar) => bar.getBoundingClientRect().bottom,
        ),
      ),
    );
    assert.ok(linkBox.y >= top && linkBox.y + linkBox.height <= 320);
    if (key) {
      const before = await page.evaluate(() => scrollY);
      assert.ok(await page.evaluate(() => document.activeElement === document.body));
      await page.keyboard.press(key);
      await link.and(page.locator(":focus")).waitFor({ timeout: 3000 });
      assert.ok(Math.abs(before - (await page.evaluate(() => scrollY))) <= 2);
      const box = await player.boundingBox();
      assert.ok(box && box.height >= 200 && box.y + box.height / 2 + 24 <= 320);
    } else {
      const disclosure = section.locator("summary.theme-video-play");
      const layout = await disclosure.evaluate((summary) => {
        const text = document.createRange();
        text.selectNodeContents(summary.lastChild);
        return [
          summary.querySelector("span").getBoundingClientRect().top,
          text.getBoundingClientRect().bottom,
        ];
      });
      assert.ok(layout[0] >= top && layout[1] <= 320, JSON.stringify(layout));
      assert.equal(await player.count(), 0);
      const box = await disclosure.boundingBox();
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      await player.waitFor({ state: "visible" });
      const after = await player.boundingBox();
      for (const axis of ["x", "y", "width", "height"])
        assert.ok(Math.abs(after[axis] - box[axis]) <= 2, axis);
    }
    assert.deepEqual(errors, []);
    console.log("PASS", engine, path, width, key || "tap");
  } finally {
    await context.close();
  }
}

try {
  await check("/world#ed", 667, "Tab");
  if (engine === "webkit" && process.platform === "darwin")
    await check("/world#ed", 667, "Alt+Tab");
  await check("/world#op", 896);
  await check("/dream-chapter#op", 667);
} finally {
  await browser.close();
}
