import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { discussionImageTarget } from "../src/lib/discussion/registry.ts";

const base = new URL(process.env.BASE_URL || "http://127.0.0.1:8271");
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(base.hostname));
const engine = process.env.PW_ENGINE === "webkit" ? webkit : chromium;
const browser = await (engine === webkit
  ? webkit.launch()
  : chromium.launch({ channel: "chrome" }));
const dossier = "/managers/zeus";
const title = "ゼウスのキャラクタービジュアル";
const image = "/manager-zeus-detail.jpeg";
const target = await discussionImageTarget(image, base.origin);
const foreign = await discussionImageTarget(
  "/archive-media/realm-13dd6a6227f86d33.jpg",
  base.origin,
);
assert.ok(target && foreign && target !== foreign);
const hashFor = (id, occurrence = 1) =>
  `#discussion-picture-${id.slice("image:".length)}~${occurrence}`;
const registryScript = /\/image-assets\.generated(?:-[\w-]+)?\.(?:js|ts)(?:\?|$)/;

// Resolve the actual dynamic imports from the loaded shell. Shared dependencies
// must remain available while the editor or account entry is stalled.
async function deferredEntry(page, name) {
  const shells = await page.evaluate(() => performance.getEntriesByType("resource")
    .map((entry) => entry.name)
    .filter((url) => /\/discussion-shell(?:-[\w-]+\.js|\.tsx)(?:\?|$)/.test(url)));
  assert.equal(shells.length, 1, "one discussion shell must load");
  const response = await page.request.get(shells[0]);
  assert.ok(response.ok(), "the discussion shell must be readable");
  const source = await response.text();
  const imports = [...source.matchAll(/\bimport\(\s*(["'`])([^"'`]+)\1\s*\)/g)]
    .map((match) => new URL(match[2], shells[0]).href);
  const pattern = name === "editor"
    ? /\/discussion(?:-[\w-]+\.js|\.tsx)(?:\?|$)/
    : /\/client(?:-[\w-]+\.js|\.ts)(?:\?|$)/;
  const matches = imports.filter((url) => pattern.test(url));
  assert.equal(matches.length, 1, `one dynamic ${name} entry must be present`);
  return matches[0];
}

async function checkDeferredModule(name) {
  // The cover and its close control stay interactive even if the editor
  // module is delayed, fails to load, or resolves after the reader leaves.
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, hasTouch: true,
    reducedMotion: "reduce", serviceWorkers: "block",
  });
  const stalled = Promise.withResolvers();
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    let imports = 0;
    let reads = 0;
    let fail = false;
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const requested = new Set();
    page.on("request", (request) => requested.add(request.url()));
    await context.route("**/api/**", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      assert.equal(request.method(), "GET");
      if (url.pathname !== "/api/discussion") return route.continue();
      reads++;
      return route.fulfill({ json: url.searchParams.get("view") === "viewer"
        ? { signedIn: false, canModerate: false, liked: false, likedCommentIds: [], ownCommentIds: [] }
        : { comments: [], commentCount: 0, likeCount: 0, nextCursor: null } });
    });
    await page.goto(new URL("/world/ep/06", base).href);
    await page.waitForFunction(() => document.documentElement.dataset.worldPageVisible === "true");
    const entry = await deferredEntry(page, name);
    assert.ok(!requested.has(entry), `do not preload the off-screen ${name} entry`);
    const entryUrl = new URL(entry);
    // Retries add a cache-busting query to the same entry.
    await context.route((url) => url.origin === entryUrl.origin && url.pathname === entryUrl.pathname, async (route) => {
      imports++;
      if (imports === 1) await stalled.promise;
      if (fail) return route.fulfill({ status: 503, body: "offline" });
      return route.continue();
    });
    const cover = page.locator(".discussion-trigger--cover").first();
    await cover.waitFor();
    assert.equal(imports, 0, "do not load the off-screen post form");
    const started = page.waitForRequest((request) => request.url() === entry);
    await cover.tap();
    await started;
    const dialog = page.locator(".discussion-dialog[open]");
    await dialog.getByRole("status").waitFor();
    await dialog.getByRole("button", { name: "閉じる", exact: true }).click();
    await dialog.waitFor({ state: "detached" });
    fail = true;
    stalled.resolve();
    await page.waitForTimeout(500);
    assert.equal(reads, 0, "closing a stalled thread must not run a late API read");
    assert.equal(await dialog.count(), 0);
    await cover.tap();
    const retry = dialog.getByRole("button", { name: "再読み込み", exact: true });
    await retry.waitFor();
    assert.equal(reads, 0);
    fail = false;
    await retry.click();
    await dialog.getByRole("link", { name: "ログインして参加" }).waitFor();
    assert.ok(reads > 0);
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    const recovered = imports;
    await cover.tap();
    await dialog.getByRole("link", { name: "ログインして参加" }).waitFor();
    assert.equal(imports, recovered, "reopening must reuse recovered code");
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    assert.deepEqual(errors, []);
    console.log("PASS deferred thread, close while stalled, retry and reopen", name, engine.name());
  } finally {
    stalled.resolve();
    await context.close();
  }

}

try {
  await checkDeferredModule("editor");
  await checkDeferredModule("account");
  for (const path of ["/world", dossier]) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    try {
      const page = await context.newPage();
      page.setDefaultTimeout(12000);
      let requests = 0;
      let blocked = true;
      await context.route("**/api/**", (route) => {
        assert.ok(["GET", "HEAD", "OPTIONS"].includes(route.request().method()));
        return route.continue();
      });
      await context.route(registryScript, (route) => {
        requests++;
        if (path === "/world" ? requests === 1 : blocked)
          return route.fulfill({ status: 503, body: "temporary image registry failure" });
        return route.continue();
      });
      const dialog = page.locator(".discussion-dialog[open]");
      const heading = dialog.getByRole("heading", { name: title + "のコメント", exact: true });
      const index = page.locator(".discussion-picture-index");
      const controls = index.getByRole("button", { name: title, exact: true });
      if (path === "/world") {
        await page.goto(new URL(path, base).href, { waitUntil: "domcontentloaded" });
        await index.locator("summary").press("Enter");
        await controls.press("Enter");
        await heading.waitFor();
        assert.ok(requests >= 2);
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "detached" });
        await page.waitForFunction((name) => document.activeElement?.textContent === name, title);
        continue;
      }

      const address = new URL(path + hashFor(target), base);
      await page.goto(address.href, { waitUntil: "domcontentloaded" });
      await page.waitForResponse(
        (response) =>
          registryScript.test(response.url()) &&
          response.url().includes("?retry=") &&
          response.status() === 503,
      );
      await page.waitForTimeout(100);
      assert.equal(await dialog.count(), 0);
      assert.equal(await index.count(), 0);
      const portrait = page.locator(".manager-portrait-frame > img");
      const src = await portrait.getAttribute("src");
      assert.equal(await discussionImageTarget(src, base.origin), target);
      const failedRequests = requests;
      await context.setOffline(true);
      blocked = false;
      await context.setOffline(false);
      await heading.waitFor();
      assert.ok(requests > failedRequests, "reconnection requested a fresh image registry");
      assert.equal(await portrait.getAttribute("src"), src);
      const account = dialog.getByRole("link", { name: "ログインして参加" });
      const login = new URL(await account.getAttribute("href"), base);
      assert.equal(login.searchParams.get("returnTo"), address.pathname + address.hash);
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "detached" });
      await page.waitForFunction(() => !location.hash);
      await page.evaluate((hash) => {
        location.hash = hash;
      }, address.hash);
      await heading.waitFor();
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "detached" });

      // A second occurrence can arrive after its return URL. Use the real
      // portrait as a duplicate fixture; a hidden occurrence must not count.
      await portrait.evaluate((original) => {
        const duplicate = original.cloneNode(true);
        duplicate.id = "picture-recovery-duplicate";
        duplicate.hidden = true;
        original.after(duplicate);
      });
      const duplicate = page.locator("#picture-recovery-duplicate");
      await page.evaluate(
        (hash) => {
          location.hash = hash;
        },
        hashFor(target, 2),
      );
      await page.waitForTimeout(150);
      assert.equal(await dialog.count(), 0);
      await duplicate.evaluate((element) => {
        element.hidden = false;
      });
      await heading.waitFor();
      const duplicateLogin = new URL(await account.getAttribute("href"), base);
      assert.equal(duplicateLogin.searchParams.get("returnTo"), path + hashFor(target, 2));
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "detached" });
      await duplicate.evaluate((element) => element.remove());
      await page.waitForFunction(
        () => document.querySelectorAll(".discussion-picture-index li").length === 1,
      );
      for (const hash of [hashFor(foreign), hashFor(target, 99)]) {
        await page.evaluate((next) => {
          location.hash = next;
        }, hash);
        await page.waitForTimeout(150);
        assert.equal(await dialog.count(), 0, hash);
      }
      await page.evaluate((hash) => {
        location.hash = hash;
      }, address.hash);
      await heading.waitFor();
      await page.goBack({ waitUntil: "commit" });
      await dialog.waitFor({ state: "detached" });
      await page.goForward({ waitUntil: "commit" });
      await heading.waitFor();
      await account.press("Enter");
      await page.waitForURL((url) => url.pathname === "/login");
      assert.equal(await dialog.count(), 0);
      assert.equal(await index.count(), 0);
      const returnLink = page.getByRole("link", { name: "元のページに戻る" });
      assert.equal(await returnLink.getAttribute("href"), address.pathname + address.hash);
      await returnLink.press("Enter");
      await heading.waitFor();
    } finally {
      await context.close();
    }
  }
  console.log(
    "PASS image registry recovery, keyboard, picture hash and native history",
    engine.name(),
  );
} finally {
  await browser.close();
}
