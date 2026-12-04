// Loopback browser check for recovery after the embedded document fails.
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";

const base = checkedUrl(process.env.BASE_URL ?? "http://127.0.0.1:8082");
const origin = new URL(base).origin;
const engine = process.env.BROWSER === "webkit" ? webkit : chromium;
const executablePath = process.env.PW_BROWSER_EXECUTABLE;
const browser = await engine.launch(
  executablePath
    ? { executablePath, headless: true }
    : engine === chromium
      ? { channel: process.env.PW_BROWSER_CHANNEL || "chrome" }
      : { headless: true },
);

try {
  for (const mode of ["port-only", "retry", "switch"]) {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
    });
    // Exercise the current-frame readiness channel even when regular frame
    // sources are unusable. A loaded error page cannot answer on that channel.
    await page.addInitScript(() => {
      if (window !== window.top) return;
      window.addEventListener(
        "message",
        (event) => {
          if (event.data?.type === "saga-archive:ready") event.stopImmediatePropagation();
        },
        true,
      );
    });
    let archiveRequests = 0;
    await page.route("**/*", (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin || !["GET", "HEAD"].includes(request.method()))
        return route.abort();
      if (request.isNavigationRequest() && url.pathname === "/saga-form-archive-embedded.html") {
        archiveRequests += 1;
        if (mode !== "port-only" && archiveRequests === 1)
          return route.fulfill({
            status: 503,
            contentType: "text/html",
            body: "<h1>Archive temporarily unavailable</h1>",
          });
      }
      return route.continue();
    });
    await page.goto(new URL("/form-archive?form=vertex&compare=rock.vertex", base).href, {
      waitUntil: "domcontentloaded",
    });
    const status = page.locator("#form-archive-main");
    const retry = page.getByRole("button", { name: "アーカイブを再読み込み" });
    if (mode !== "port-only") {
      await retry.waitFor({ state: "visible" });
      assert.equal(await status.getAttribute("data-archive-ready"), "false");
      assert.equal(await page.locator("iframe").evaluate((frame) => frame.inert), true);
      if (mode === "switch") await page.getByRole("tab", { name: "レルム" }).click();
      else {
        await retry.focus();
        await retry.press("Enter");
      }
    }
    await page.locator('#form-archive-main[data-archive-ready="true"]').waitFor();
    assert.equal(await retry.count(), 0);
    const expected = mode === "switch" ? "realm" : "saga";
    assert.equal(await status.getAttribute("data-archive-kind"), expected);
    assert.equal(await page.locator("iframe").evaluate((frame) => frame.inert), false);
    assert.equal(archiveRequests, mode === "retry" ? 2 : 1);
    if (mode !== "port-only") {
      await page.waitForFunction(
        (kind) => document.activeElement?.getAttribute("data-archive") === kind,
        expected,
      );
      if (mode === "retry") {
        const search = new URL(page.url()).searchParams;
        assert.equal(search.get("form"), "vertex");
        assert.equal(search.get("compare"), "rock.vertex");
      }
    }
    console.log(JSON.stringify({ mode, expected, archiveRequests }));
    await page.close();
  }
} finally {
  await browser.close();
}
