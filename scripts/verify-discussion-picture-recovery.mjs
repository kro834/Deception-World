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

// Leave the document just as a login round trip would. A hash-only jump
// keeps the chosen still mounted and would mask a broken return.
async function checkEpisodeReturn(no, group, index) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, hasTouch: true,
    reducedMotion: "reduce", serviceWorkers: "block",
  });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const errors = [];
    const threads = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await context.routeWebSocket("**/*", (socket) => socket.close());
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== base.origin || route.request().method() !== "GET") return route.abort();
      if (url.pathname !== "/api/discussion")
        return url.pathname.startsWith("/api/") ? route.abort() : route.continue();
      if (url.searchParams.get("view") === "viewer")
        return route.fulfill({ json: { signedIn: false, canModerate: false, liked: false, likedCommentIds: [], ownCommentIds: [] } });
      const thread = url.searchParams.get("target");
      if (thread?.startsWith("image:")) threads.push(thread);
      return route.fulfill({ json: { comments: [], commentCount: 0, likeCount: 0, nextCursor: null } });
    });
    const path = `/world/ep/${no}`;
    await page.goto(new URL(`${path}#${group}`, base).href);
    await page.waitForFunction(() => document.documentElement.dataset.worldPageVisible === "true");
    const strip = page.locator(`#${group} .ep-glimpse-strip`);
    const chosen = strip.getByRole("tab").nth(index);
    await chosen.tap();
    assert.equal(await chosen.getAttribute("aria-selected"), "true");
    const art = page.locator(`#${group} .ep-glimpse-stage > img`);
    const src = await art.getAttribute("src");
    const alt = await art.getAttribute("alt");
    const id = await discussionImageTarget(src, base.origin);
    assert.ok(id);
    const list = page.locator(".discussion-picture-index");
    await list.locator("summary").click();
    await list.getByRole("button", { name: alt, exact: true }).first().click();
    const dialog = page.locator(".discussion-dialog[open]");
    const signIn = dialog.getByRole("link", { name: "ログインして参加" });
    const returnTo = new URL(await signIn.getAttribute("href"), base).searchParams.get("returnTo");
    assert.equal(returnTo, path + hashFor(id));
    await page.goto("about:blank");
    await page.goto(new URL(returnTo, base).href);
    await signIn.waitFor();
    assert.deepEqual(threads, [id, id], "only the chosen artwork's thread was opened");
    assert.equal(await dialog.getByRole("heading").innerText(), alt + "のコメント");
    assert.equal(await art.getAttribute("src"), src);
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    await chosen.and(page.locator(":focus")).waitFor();
    assert.equal(await chosen.getAttribute("aria-selected"), "true");
    assert.equal(new URL(page.url()).hash, "");
    assert.equal(await page.evaluate(() => document.body.style.position), "");
    const commentsModule = /\/site-discussion(?:-[\w-]+\.js|\.tsx)(?:\?|$)/;
    // EP.06's cover comments are usable while the index that handles the
    // teaser's login return is still loading. The newer choice must win.
    if (no === "06") {
      for (const closeEarly of [false, true]) {
        const held = Promise.withResolvers();
        const prior = [...threads];
        try {
          await page.goto("about:blank");
          await page.route(commentsModule, async (route) => {
            await held.promise;
            await route.continue();
          });
          await Promise.all([
            page.waitForRequest(commentsModule),
            page.goto(new URL(returnTo, base).href, { waitUntil: "domcontentloaded" }),
          ]);
          await page.waitForFunction(() => document.documentElement.dataset.worldPageVisible === "true");
          const before = await art.getAttribute("src");
          assert.notEqual(before, src);
          const cover = page.locator(".discussion-trigger--cover").first();
          await cover.tap();
          await signIn.waitFor();
          const heading = await dialog.getByRole("heading").innerText();
          assert.match(heading, /表紙のコメント/);
          assert.equal(new URL(page.url()).hash, "");
          if (closeEarly) {
            await page.keyboard.press("Escape");
            await dialog.waitFor({ state: "detached" });
          }
          held.resolve();
          await list.locator("li").first().waitFor({ state: "attached" });
          await page.evaluate(() => new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
          assert.deepEqual(await dialog.locator("h2").allTextContents(), closeEarly ? [] : [heading]);
          assert.deepEqual(threads, [...prior, "image:ep06-cover"]);
          assert.equal(await art.getAttribute("src"), before);
          if (!closeEarly) await page.keyboard.press("Escape");
          await cover.and(page.locator(":focus")).waitFor();
        } finally {
          held.resolve();
          await page.unroute(commentsModule);
        }
      }
    }
    if (group === "ep-gallery") {
      // A modifier or IME key on its own while the register is unavailable
      // must not silently consume a valid login return.
      const gate = Promise.withResolvers();
      const prior = [...threads];
      try {
        await page.goto("about:blank");
        await page.route(registryScript, async (route) => {
          await gate.promise;
          await route.continue();
        });
        await Promise.all([
          page.waitForRequest(registryScript),
          page.goto(new URL(returnTo, base).href, { waitUntil: "domcontentloaded" }),
        ]);
        await page.locator("footer.site-discussion").waitFor({ state: "attached" });
        await page.evaluate(() => new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve))));
        await page.keyboard.press("Shift");
        await page.keyboard.press("Control");
        assert.equal(await dialog.count(), 0);
        gate.resolve();
        await signIn.waitFor();
        assert.deepEqual(threads, [...prior, id]);
        assert.equal(await art.getAttribute("src"), src);
        await page.keyboard.press("Escape");
        await chosen.and(page.locator(":focus")).waitFor();
      } finally {
        gate.resolve();
        await page.unroute(registryScript);
      }
      // An unrelated, even valid, artwork cannot select a tab on this page.
      await page.goto(new URL(path + hashFor(foreign), base).href);
      await page.waitForFunction(() => document.querySelector(".discussion-picture-index li"));
      assert.equal(await dialog.count(), 0);
      for (const delayedScript of [registryScript, commentsModule]) {
        const held = Promise.withResolvers();
        const earlierReads = [...threads];
        try {
          await page.goto("about:blank");
          await page.route(delayedScript, async (route) => {
            await held.promise;
            await route.continue();
          });
          await Promise.all([
            page.waitForRequest(delayedScript),
            page.goto(new URL(returnTo, base).href, { waitUntil: "domcontentloaded" }),
          ]);
          await strip.getByRole("tab").nth(1).tap();
          const deliberate = await art.getAttribute("src");
          assert.equal(new URL(page.url()).hash, "", "a fresh choice retires a stale return URL");
          assert.notEqual(deliberate, src);
          held.resolve();
          await page.locator(".discussion-picture-index li").first().waitFor({ state: "attached" });
          await page.evaluate(() => new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve))));
          assert.equal(await dialog.count(), 0);
          assert.equal(await art.getAttribute("src"), deliberate);
          assert.deepEqual(threads, earlierReads, "a late module cannot undo the reader's choice");
          const otherId = await discussionImageTarget(deliberate, base.origin);
          const otherAlt = await art.getAttribute("alt");
          await list.locator("summary").click();
          await list.getByRole("button", { name: otherAlt, exact: true }).first().click();
          await signIn.waitFor();
          await page.keyboard.press("Escape");
          await dialog.waitFor({ state: "detached" });
          await strip.getByRole("tab").first().tap();
          const first = await art.getAttribute("src");
          const firstAlt = await art.getAttribute("alt");
          await list.getByRole("button", { name: firstAlt, exact: true }).first().waitFor({ state: "attached" });
          await page.evaluate(() => new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
          assert.equal(await art.getAttribute("src"), first, "closing another thread cannot revive the cancelled return");
          assert.deepEqual(threads, [...earlierReads, otherId]);
          assert.equal(await dialog.count(), 0);
        } finally {
          held.resolve();
          await page.unroute(delayedScript);
        }
      }
    }
    assert.deepEqual(errors, []);
    console.log("PASS episode image comment returns to its tab", no, group, engine.name());
  } finally {
    await context.close();
  }
}

try {
  await checkDeferredModule("editor");
  await checkDeferredModule("account");
  await checkEpisodeReturn("07", "ep-gallery", 2);
  await checkEpisodeReturn("06", "ep-next", 1);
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
