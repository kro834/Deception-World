import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";

const base = new URL(process.env.BASE_URL || "http://127.0.0.1:8271");
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(base.hostname));
async function verify(engineName) {
  const engine = engineName === "webkit" ? webkit : chromium;
  const browser = await (engine === webkit ? webkit.launch() : chromium.launch({ channel: "chrome" }));
  const picture = "/managers/zeus#discussion-picture-asset-manager-zeus-detail-08b0b3dc721a5aee068e13a5fbc61a82~1";
  const loginChunk = /\/(?:assets\/login(?:-page)?-[\w-]+\.js|src\/components\/account\/login-page\.tsx)(?:\?|$)/;

  try {
    for (const exit of ["Back", "return link"]) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
      let release;
      const gate = new Promise((resolve) => { release = resolve; });
      try {
        const page = await context.newPage();
        await context.route(loginChunk, async (route) => {
          await gate;
          await route.continue().catch(() => {});
        });
        const pending = page.waitForRequest((request) => loginChunk.test(request.url()));
        await page.goto(new URL(picture, base).href, { waitUntil: "domcontentloaded" });
        const account = page.locator(".discussion-dialog[open]").getByRole("link", { name: "ログインして参加" });
        await account.press("Enter", { noWaitAfter: true });
        const back = page.getByRole("link", { name: "元のページに戻る" });
        await back.waitFor();
        await pending;
        const login = new URL(page.url());
        assert.equal(login.pathname, "/login");
        assert.equal(login.searchParams.get("returnTo"), picture);
        assert.equal(await back.getAttribute("href"), picture);
        if (exit === "Back") await page.evaluate(() => history.back());
        else await back.press("Enter", { noWaitAfter: true });
        try {
          await page.waitForURL((url) => url.pathname + url.hash === picture, { waitUntil: "commit", timeout: 5000 });
        } finally {
          release();
        }
        await page.locator(".discussion-dialog[open]").waitFor();
        assert.equal(await page.evaluate(() => Object.keys(sessionStorage).some((key) => key.startsWith("tanstack_router_reload:"))), false);
        console.log(`PASS ${exit} leaves the slow login document for the requested picture`);
      } finally {
        release();
        await context.close();
      }
    }

    const context = await browser.newContext({ serviceWorkers: "block" });
    try {
      const page = await context.newPage();
      let loginDocuments = 0;
      let failures = 0;
      page.on("request", (request) => {
        if (request.isNavigationRequest() && new URL(request.url()).pathname === "/login") loginDocuments++;
      });
      await context.route(loginChunk, (route) => {
        if (loginDocuments > 1) return route.continue();
        failures++;
        return route.fulfill({ status: 404, body: "stale login bundle" });
      });
      const recovered = page.waitForResponse((response) => loginDocuments > 1 && loginChunk.test(response.url()) && response.ok());
      await page.goto(new URL("/login?returnTo=%2Fworld", base).href, { waitUntil: "commit" });
      await recovered;
      await page.waitForFunction(() => performance.getEntriesByType("navigation")[0]?.type === "reload");
      assert.ok(failures >= 2, "the active document retried its unavailable view");
      assert.equal(loginDocuments, 2, "genuinely stale assets still reload once");
      assert.ok(await page.evaluate(() => Object.keys(sessionStorage).some((key) => key.startsWith("tanstack_router_reload:"))));
      console.log("PASS an unavailable active login chunk retains the router's stale deployment recovery");
    } finally {
      await context.close();
    }
  } finally {
    await browser.close();
  }
}

for (const engine of process.env.PW_ENGINE ? [process.env.PW_ENGINE] : ["chromium", "webkit"]) {
  assert.ok(["chromium", "webkit"].includes(engine));
  await verify(engine);
}
