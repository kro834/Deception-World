import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";

const base = new URL(process.env.BASE_URL || "http://127.0.0.1:8271");
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(base.hostname));
async function verify(engineName) {
  const engine = engineName === "webkit" ? webkit : chromium;
  const browser = await (engine === webkit ? webkit.launch() : chromium.launch({ channel: "chrome" }));
  const asset = "asset-manager-zeus-detail-08b0b3dc721a5aee068e13a5fbc61a82";
  const picture = `/managers/zeus#discussion-picture-${asset}~1`;
  const loginChunk = /\/(?:assets\/login(?:-page)?-[\w-]+\.js|src\/components\/account\/login-page\.tsx)(?:\?|$)/;

  try {
    for (const exit of ["Back", "return link"]) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
      let release;
      const gate = new Promise((resolve) => { release = resolve; });
      try {
        const page = await context.newPage();
        // These are navigation checks. An empty, anonymous discussion provides
        // the real sign-in link even in a preview with no database configured.
        const reads = new Set();
        await context.route(
          (url) => url.origin === base.origin && url.pathname === "/api/discussion" &&
            url.searchParams.get("target") === `image:${asset}`,
          (route) => {
            assert.equal(route.request().method(), "GET");
            const viewer = new URL(route.request().url()).searchParams.get("view") === "viewer";
            reads.add(viewer ? "viewer" : "thread");
            return route.fulfill({
              json: viewer
                ? { signedIn: false, canModerate: false, liked: false, likedCommentIds: [], ownCommentIds: [] }
                : { comments: [], commentCount: 0, likeCount: 0, nextCursor: null },
            });
          },
        );
        await context.route(loginChunk, async (route) => {
          await gate;
          await route.continue().catch(() => {});
        });
        await page.goto(new URL(picture, base).href, { waitUntil: "domcontentloaded" });
        const account = page.locator(".discussion-dialog[open]").getByRole("link", { name: "ログインして参加" });
        await account.waitFor({ state: "visible" });
        assert.deepEqual(reads, new Set(["thread", "viewer"]));
        await Promise.all([
          page.waitForRequest((request) => loginChunk.test(request.url())),
          account.press("Enter", { noWaitAfter: true }),
        ]);
        const back = page.getByRole("link", { name: "元のページに戻る" });
        await back.waitFor();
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

    // If both the initial import and the retry still fail on the next
    // document, the timestamp on the retry must not buy another reload.
    for (const offline of [false, true]) {
      const attempt = await browser.newContext({ serviceWorkers: "block" });
      try {
        if (offline) await attempt.addInitScript(() =>
          Object.defineProperty(navigator, "onLine", { configurable: true, value: false }),
        );
        const page = await attempt.newPage();
        const target = new URL("/login?returnTo=%2Fworld", base);
        const allowed = offline ? 1 : 2;
        let documents = 0;
        let failures = 0;
        await attempt.route(target.href, (route) => {
          if (!route.request().isNavigationRequest() || ++documents <= allowed) return route.continue();
          // A regression must stop the loop even when its assertion fails.
          return route.fulfill({ contentType: "text/html", body: '<main id="unexpected-reload"></main>' });
        });
        await attempt.route(loginChunk, (route) => {
          failures++;
          return route.fulfill({ status: 404, body: "view is still unavailable" });
        });
        await page.goto(target.href, { waitUntil: "commit" });
        await page.locator(".app-load-error-actions button, #unexpected-reload").first().waitFor();
        assert.equal(documents, allowed, "recovery stops even on a permanently missing JS file");
        assert.equal(page.url(), target.href);
        assert.ok(failures >= 2, "the first document completed its retry");
        const reload = page.locator(".app-load-error-actions button");
        assert.equal(await reload.isDisabled(), offline);
        const guards = await page.evaluate(() =>
          Object.keys(sessionStorage).filter((key) => key.startsWith("tanstack_router_reload:")),
        );
        assert.equal(guards.length, offline ? 0 : 1);
        assert.ok(guards.every((key) => !key.includes("?retry=")));
        console.log("PASS persistent login chunk failure, offline =", offline);
      } finally {
        await attempt.close();
      }
    }
  } finally {
    await browser.close();
  }
}

for (const engine of process.env.PW_ENGINE ? [process.env.PW_ENGINE] : ["chromium", "webkit"]) {
  assert.ok(["chromium", "webkit"].includes(engine));
  await verify(engine);
}
