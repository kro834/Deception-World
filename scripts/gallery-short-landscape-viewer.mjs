import assert from "node:assert/strict";
import { localUrl } from "./harness/runtime.mjs";

export async function checkGalleryShortLandscape(browser, base) {
  const origin = localUrl(base);
  const context = await browser.newContext({
    viewport: { width: 568, height: 260 },
    deviceScaleFactor: 1,
    hasTouch: true,
    isMobile: true,
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  try {
    await context.route("**/*", (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin || request.method() !== "GET") return route.abort();
      if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 503, json: {} });
      return route.continue();
    });
    const page = await context.newPage();
    await page.goto(`${origin}/gallery`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => !document.documentElement.hasAttribute("data-loading"));
    await page.locator(".gallery-search input").fill("020-021");
    await page.waitForFunction(() => document.querySelectorAll(".gallery-work-open").length === 2);
    await page.locator(".gallery-shuffle-start").tap();

    const dialog = page.locator(".gallery-viewer[open]");
    await dialog.getByRole("button", { name: "次の作品 →" }).tap();
    const end = dialog.locator(".gallery-shuffle-end");
    await end.waitFor();
    const settings = dialog.locator(".gallery-viewer-tools > summary");
    await settings.tap();
    await dialog.locator(".gallery-viewer-tools[open]").waitFor();

    const zoom = dialog.getByRole("button", { name: "2倍で鑑賞", exact: true });
    const comments = dialog.locator(".discussion-trigger--viewer");
    for (const [name, control] of [
      ["zoom", zoom],
      ["comments", comments],
    ]) {
      const geometry = await control.evaluate((button) => {
        const box = button.getBoundingClientRect();
        const x = box.left + box.width / 2;
        const stage = button.closest(".gallery-viewer-stage").getBoundingClientRect();
        const hits = [box.top + 1, box.top + box.height / 2, box.bottom - 1].every((y) =>
          button.contains(document.elementFromPoint(x, y)),
        );
        return { width: box.width, height: box.height, stageHeight: stage.height, hits };
      });
      assert.ok(
        geometry.width >= 44 && geometry.height >= 44 && geometry.hits,
        `568×260 final shuffle work with settings open clipped ${name}: ${JSON.stringify(geometry)}`,
      );
    }
    const settingsHit = await settings.evaluate((summary) => {
      const box = summary.getBoundingClientRect();
      return summary.contains(
        document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2),
      );
    });
    assert.ok(settingsHit, "expanded settings remained within reach");

    await zoom.tap();
    await dialog.getByRole("button", { name: "全体を表示", exact: true }).tap();
    // On the shortest screens the dialog scrolls to the final action row.
    await end.getByRole("button", { name: "もう一度混ぜる", exact: true }).tap();
    await end.waitFor({ state: "hidden" });
    assert.match(await dialog.locator(".gallery-ring-position").innerText(), /1\s*\/\s*2/);
    await dialog.getByRole("button", { name: "閉じる", exact: true }).tap();
    await dialog.waitFor({ state: "hidden" });
  } finally {
    await context.close();
  }
}
