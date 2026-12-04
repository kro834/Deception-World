import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = new URL(process.env.BASE_URL || "http://127.0.0.1:8082");
assert.ok(
  ["http:", "https:"].includes(base.protocol) &&
    ["127.0.0.1", "localhost", "[::1]"].includes(base.hostname) &&
    !base.username && !base.password,
  "The discussion fixture must run against a loopback server",
);

const target = "page:world-ep-06";
const sectionSelector = `[data-discussion-page="${target}"]`;
const url = new URL("/world/ep/06#discussion-world-ep-06", base);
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
const requests = [];
let failInitial = true;
let failViewer = true;
let failCursor = false;
let releaseViewer;
const waitForViewerRetry = new Promise((resolve) => { releaseViewer = resolve; });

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
    const requested = new URL(request.url());
    if (requested.origin !== base.origin) return route.abort();
    if (requested.pathname === "/api/auth/get-session") {
      return route.fulfill({ contentType: "application/json", body: "null" });
    }
    if (requested.pathname.startsWith("/api/auth/")) return route.abort();
    if (requested.pathname !== "/api/discussion") return route.continue();
    assert.equal(request.method(), "GET");
    assert.equal(requested.searchParams.get("target"), target);
    if (requested.searchParams.get("view") === "viewer") {
      const ids = requested.searchParams.get("commentIds").split(",");
      requests.push({ kind: "viewer", ids });
      if (ids.length === 40 && failViewer) {
        failViewer = false;
        return route.fulfill({ status: 503, json: { code: "FIXTURE_VIEWER_UNAVAILABLE" } });
      }
      if (ids.length === 40) await waitForViewerRetry;
      return route.fulfill({
        json: { signedIn: false, canModerate: false, liked: false, likedCommentIds: [], ownCommentIds: [] },
      });
    }

    const cursor = requested.searchParams.get("cursor");
    requests.push({ kind: "comments", cursor });
    if ((cursor === null && failInitial) || (cursor === final && failCursor)) {
      failCursor = false;
      return route.fulfill({ status: 503, json: { code: "FIXTURE_COMMENTS_UNAVAILABLE" } });
    }
    const [start, end, nextCursor] = cursor === final ? [40, 45, null]
      : cursor === second ? [20, 40, final] : [0, 20, second];
    return route.fulfill({
      json: { comments: comments.slice(start, end), commentCount: 45, likeCount: 0, nextCursor },
    });
  });

  await page.goto(url.href, { waitUntil: "domcontentloaded" });
  const section = page.locator(sectionSelector);
  const account = section.getByRole("link", { name: "ログインして参加", exact: true });
  const more = section.getByRole("button", { name: "コメントをさらに表示", exact: true });
  const readRetry = section.getByRole("button", { name: "再読み込み", exact: true });
  const viewerRetry = section.getByRole("button", { name: "参加状態を再確認", exact: true });
  const rows = section.locator(".discussion-comments > li");

  await readRetry.waitFor();
  assert.equal(await rows.count(), 0);
  const firstRequestCount = requests.length;
  failInitial = false;
  await readRetry.click();
  await account.waitFor();
  assert.equal(await rows.count(), 20);
  assert.deepEqual(requests[firstRequestCount], { kind: "comments", cursor: null });

  await more.press("Enter");
  await viewerRetry.waitFor();
  assert.equal(await rows.count(), 40);
  const viewerRequestCount = requests.length;
  await viewerRetry.press("Enter");
  await page.waitForFunction((selector) =>
    document.querySelector(`${selector} [aria-disabled="true"]`) === document.activeElement,
  sectionSelector);
  assert.equal(await rows.count(), 40);
  releaseViewer();
  await viewerRetry.waitFor({ state: "hidden" });
  await page.waitForFunction((selector) =>
    document.querySelector(`${selector} .discussion-account a`) === document.activeElement,
  sectionSelector);
  assert.deepEqual(requests.slice(viewerRequestCount), [
    { kind: "viewer", ids: comments.slice(0, 40).map(({ id }) => id) },
  ]);
  assert.equal(await rows.count(), 40);

  // Both surfaces fail: a kept viewer fault must not compete with the next-page retry.
  failViewer = true;
  failCursor = true;
  await page.reload({ waitUntil: "domcontentloaded" });
  await account.waitFor();
  await more.press("Enter");
  await viewerRetry.waitFor();
  await more.press("Enter");
  await readRetry.waitFor();
  assert.equal(await rows.count(), 40);
  assert.equal(await section.getByRole("alert").count(), 1);
  assert.equal(await viewerRetry.count(), 0);
  assert.ok(await readRetry.evaluate((button) => document.activeElement === button));

  const cursorRequestCount = requests.length;
  await readRetry.press("Enter");
  await section.getByText(comments[44].body, { exact: true }).waitFor();
  await page.waitForFunction((body) => document.activeElement?.textContent.includes(body), comments[40].body);
  assert.equal(await rows.count(), 45);
  assert.deepEqual(requests[cursorRequestCount], { kind: "comments", cursor: final });
  assert.equal(await viewerRetry.count(), 0);
  console.log("EP.06: initial, viewer and cursor retries stay separate; simultaneous failures keep one focused action");
} finally {
  releaseViewer();
  await browser.close();
}
