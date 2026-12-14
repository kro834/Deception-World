// Loopback-only browser regression: the resting Ciel button must not cover dossier text.
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { localUrl } from "./harness/runtime.mjs";
import { assertZeusAnchorReading, dossierCielViewports } from "./dossier-ciel-viewports.mjs";

const base = new URL(localUrl(process.env.BASE_URL ?? "http://127.0.0.1:8082"));
const useWebkit = process.env.PW_BROWSER === "webkit";
const normalMotion = process.env.PW_DOSSIER_MOTION === "normal";
const browser = await (useWebkit ? webkit : chromium).launch({
  ...(process.env.PW_EXECUTABLE_PATH
    ? { executablePath: process.env.PW_EXECUTABLE_PATH }
    : !useWebkit && process.env.PW_BROWSER_CHANNEL
      ? { channel: process.env.PW_BROWSER_CHANNEL }
      : {}),
  proxy: { server: "http://127.0.0.1:9", bypass: base.hostname },
});

const overlap = (page) =>
  page.evaluate(() => {
    const button = document.querySelector(".ciel-button");
    const b = button.getBoundingClientRect();
    const range = document.createRange();
    let count = 0;
    let maxWidth = 0;
    let visible = 0;
    for (const el of document.querySelectorAll(
      "#dossier-index :is(.manager-copy-heading > *, .manager-copy-body > p)",
    )) {
      if (!el.getClientRects().length || getComputedStyle(el).visibility === "hidden") continue;
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent.trim()) continue;
        range.selectNodeContents(node);
        for (const r of range.getClientRects()) {
          if (r.bottom <= 0 || r.top >= innerHeight || !r.width) continue;
          visible++;
          const width = Math.min(innerWidth, r.right, b.right) - Math.max(0, r.left, b.left);
          const height = Math.min(innerHeight, r.bottom, b.bottom) - Math.max(0, r.top, b.top);
          if (width > 0.5 && height > 0.5) {
            count++;
            maxWidth = Math.max(maxWidth, width);
          }
        }
      }
    }
    return {
      count,
      visible,
      maxWidth: Math.round(maxWidth * 10) / 10,
      opacity: getComputedStyle(button).opacity,
      x: Math.round(b.x),
      y: Math.round(b.y),
      visibleWidth: Math.max(0, Math.min(innerWidth, b.right) - Math.max(0, b.left)),
      scrollY,
    };
  });

try {
  const failures = [];
  for (const slug of ["rex-loi", "zeus"]) {
    const cases = dossierCielViewports({ slug, useWebkit, normalMotion });
    for (const { width, height, anchorProbe } of cases) {
      const context = await browser.newContext({
        viewport: { width, height },
        hasTouch: true,
        reducedMotion: normalMotion ? "no-preference" : "reduce",
        serviceWorkers: "block",
      });
      try {
        await context.route("**/*", (route) => {
          const request = route.request();
          const url = new URL(request.url());
          const sameOrigin =
            url.protocol === base.protocol && url.origin === base.origin && !url.username && !url.password;
          return sameOrigin && ["GET", "HEAD"].includes(request.method())
            ? route.continue()
            : route.abort();
        });
        const page = await context.newPage();
        const response = await page.goto(new URL("/managers/" + slug, base).href, {
          waitUntil: "commit",
        });
        assert.equal(response.status(), 200);
        const tab = page.getByRole("tab", { name: /人物資料/ });
        await page.locator(".ciel-button").waitFor();
        await page.locator("#dossier-index[role=tabpanel]").waitFor({ state: "attached" });
        if (anchorProbe) await tab.tap();
        else if (useWebkit) await tab.press("Enter");
        else await tab.click();
        await page
          .locator('.dossier-orbit[data-part="dossier-index"]')
          .waitFor({ state: "attached" });
        await page.evaluate(async () => {
          await new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          );
          let timeout;
          try {
            await Promise.race([
              document.fonts.ready,
              new Promise((_, reject) => {
                timeout = setTimeout(() => reject(new Error("dossier fonts pending")), 10000);
              }),
            ]);
          } finally {
            clearTimeout(timeout);
          }
        });
        const readings = [];
        for (const scroll of [0, 100, 475]) {
          const target = await page.evaluate((y) => {
            const scroller = document.scrollingElement;
            const max = scroller.scrollHeight - scroller.clientHeight;
            const top = Math.min(y, max);
            if (y) window.scrollTo({ top, behavior: "instant" });
            return top;
          }, scroll);
          // A clamped scroll can otherwise "pass" without reaching the affected chapter.
          if (anchorProbe) assert.equal(target, scroll, "Zeus anchor target must be reachable");
          // Wait for the requested scroll, full drawing scale and stable
          // text/button positions. WPE can deliver scroll/layout asynchronously
          // even after scrollY first reports the target.
          await page.waitForTimeout(1100);
          await page.evaluate(async (targetY) => {
            const button = document.querySelector(".ciel-button");
            const sample = document.querySelector("#dossier-index .manager-copy-body > p");
            if (!button || !sample) throw new Error("dossier or Ciel is missing");
            const panel = sample.closest("#dossier-index");
            const chapter = sample.closest(".manager-copy-section");
            const busy = (el) =>
              el?.getAnimations().some((a) => a.pending || a.playState === "running");
            const deadline = performance.now() + 11000;
            let previous = "";
            let since = 0;
            while (performance.now() < deadline) {
              const b = button.getBoundingClientRect();
              const t = sample.getBoundingClientRect();
              const now = performance.now();
              const geometry = [
                scrollY,
                b.x,
                b.y,
                t.y,
                t.height,
                document.scrollingElement.scrollHeight,
              ]
                .map(Math.round)
                .join(",");
              const ready =
                document.fonts.status === "loaded" &&
                !busy(panel) &&
                !busy(chapter) &&
                Number(getComputedStyle(chapter).opacity) >= 0.99 &&
                Math.abs(scrollY - targetY) <= 2 &&
                !button.dataset.scrolling &&
                !button.dataset.relocating &&
                Math.abs(b.width - button.offsetWidth) <= 1 &&
                Number(getComputedStyle(button).opacity) >= 0.55;
              if (!ready || geometry !== previous) since = now;
              if (ready && now - since >= 650) return;
              previous = geometry;
              await new Promise((resolve) => setTimeout(resolve, 100));
            }
            throw new Error(
              "dossier/Ciel did not settle: " +
                JSON.stringify({
                  targetY,
                  scrollY,
                  max:
                    document.scrollingElement.scrollHeight - document.scrollingElement.clientHeight,
                  button: button.getBoundingClientRect().toJSON(),
                  state: { ...button.dataset },
                  opacity: getComputedStyle(button).opacity,
                }),
            );
          }, target);
          const result = await overlap(page);
          if (anchorProbe) assertZeusAnchorReading(scroll, result);
          readings.push(result);
          if (result.count !== 0 || result.visibleWidth < 24 || Number(result.opacity) < 0.55)
            failures.push({ slug, width, height, scroll, ...result });
        }
        console.log(JSON.stringify({ slug, width, height, readings }));
        assert.ok(readings[2].scrollY >= 90, "test actually scrolled into the dossier");
        assert.ok(
          readings.some((result) => result.visible >= 5),
          "dossier text entered viewport",
        );
        // The focused control remains whole, with an accessible name and no extra tab stop.
        const button = page.getByRole("button", { name: /シエルボタン.*トップ/ });
        await button.focus();
        await page.waitForTimeout(400);
        const focused = await button.evaluate((el) => document.activeElement === el);
        const focus = await overlap(page);
        if (!focused || focus.visibleWidth < 48)
          failures.push({ slug, width, height, focused, focus });
      } finally {
        await context.close();
      }
    }
  }
  assert.deepEqual(failures, [], "Ciel must stay clear of visible dossier glyphs");
} finally {
  await browser.close();
}
