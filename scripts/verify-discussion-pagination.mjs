import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = new URL(process.env.BASE_URL || "http://127.0.0.1:8082");
assert.ok(
  ["http:", "https:"].includes(base.protocol) &&
    ["127.0.0.1", "localhost", "[::1]"].includes(base.hostname) &&
    !base.username && !base.password,
  "The discussion fixture must run against a loopback server",
);

const episode = "world-ep-06";
const rider = "riders-saga";
const comments = Array.from({ length: 45 }, (_, index) => ({
  id: "12345678-9090-4000-8000-" + String(index + 1).padStart(12, "0"),
  authorName: "ローカルテスト",
  body: `フィクスチャ コメント ${index + 1}`,
  createdAt: "2026-12-01T00:00:00.000Z",
  editedAt: null,
  likeCount: 0,
}));
const second = comments[19].id;
const final = comments[39].id;
const requests = new Map();
let recoverInitialRider = false;
let releaseFinal;
const waitForFocusChange = new Promise((resolve) => { releaseFinal = resolve; });
const browser = await chromium.launch(
  process.env.PW_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE }
    : { channel: "chrome" },
);

try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 }, isMobile: true, serviceWorkers: "block",
  });
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== base.origin) return route.abort();
    if (url.pathname === "/api/auth/get-session") {
      return route.fulfill({ contentType: "application/json", body: "null" });
    }
    if (url.pathname.startsWith("/api/auth/")) return route.abort();
    if (url.pathname !== "/api/discussion") return route.continue();
    assert.equal(request.method(), "GET", "Signed-out reading must not perform a mutation");
    if (url.searchParams.get("view") === "viewer") {
      return route.fulfill({
        json: { signedIn: false, canModerate: false, liked: false, likedCommentIds: [], ownCommentIds: [] },
      });
    }

    const target = url.searchParams.get("target");
    const cursor = url.searchParams.get("cursor");
    const pathRequests = requests.get(target) ?? [];
    pathRequests.push(cursor);
    requests.set(target, pathRequests);
    const attempt = pathRequests.filter((value) => value === cursor).length;
    // The rider's initial read fails until Retry; the final cursor fails once.
    if ((cursor === final && attempt === 1) ||
      (cursor === null && target === `page:${rider}` && !recoverInitialRider)) {
      return route.fulfill({ status: 503, json: { code: "FIXTURE_UNAVAILABLE" } });
    }
    if (cursor === final && target === `page:${rider}`) await waitForFocusChange;
    const [start, end, nextCursor] = cursor === final ? [40, 45, null]
      : cursor === second ? [20, 40, final] : [0, 20, second];
    return route.fulfill({
      json: { comments: comments.slice(start, end), commentCount: 45, likeCount: 0, nextCursor },
    });
  });

  for (const [path, slug] of [["/world/ep/06", episode], ["/riders/saga", rider]]) {
    const target = `page:${slug}`;
    const sectionSelector = `[data-discussion-page="${target}"]`;
    await page.goto(new URL(`${path}#discussion-${slug}`, base).href, { waitUntil: "domcontentloaded" });
    const section = page.locator(sectionSelector);
    const account = section.getByRole("link", { name: "ログインして参加", exact: true });
    const more = section.getByRole("button", { name: "コメントをさらに表示", exact: true });
    const retry = section.getByRole("button", { name: "再読み込み", exact: true });
    const rows = section.locator(".discussion-comments > li");
    if (slug === rider) {
      await retry.waitFor();
      assert.equal(await rows.count(), 0, "The initial failure should not render comments");
      recoverInitialRider = true;
      await retry.click();
    }
    await account.waitFor();
    assert.equal(await rows.count(), 20, `${path} initial page should load`);
    // StrictMode can issue an extra initial request in development; count from
    // the first visible list so no later retry can silently restart it.
    const initialRequests = requests.get(target).length;

    await more.press("Enter");
    await section.getByText(comments[39].body, { exact: true }).waitFor();
    assert.ok(await more.evaluate((button) => document.activeElement === button),
      `${path}: keyboard focus should stay on More between pages`);

    await more.press("Enter");
    await retry.waitFor();
    assert.equal(await rows.count(), 40, `${path}: later failures should keep previously loaded pages`);
    assert.ok(await retry.evaluate((button) => document.activeElement === button),
      `${path}: pagination failure should leave the retry control focused`);
    await retry.press("Enter");

    if (slug === rider) {
      await page.waitForFunction((selector) =>
        document.querySelector(selector + ' .discussion-content[aria-busy="true"]'), sectionSelector);
      await account.focus();
      releaseFinal();
    }
    await section.getByText(comments[44].body, { exact: true }).waitFor();
    assert.equal(await rows.count(), 45, `${path}: retry should append the failed page`);
    assert.deepEqual(requests.get(target).slice(initialRequests), [second, final, final]);
    if (slug === episode) {
      await page.waitForFunction((body) =>
        document.activeElement?.matches(".discussion-comments > li") &&
        document.activeElement.textContent.includes(body), comments[40].body);
    } else {
      assert.ok(await account.evaluate((link) => document.activeElement === link),
        "A completed request must not take focus from the reader's new control");
    }
    console.log(`${path}: cursor retry, signed-out reading and pagination focus passed`);
  }
} finally {
  releaseFinal();
  await browser.close();
}
