import assert from "node:assert/strict";
import { chromium } from "playwright";

// Serve a local build with SITE_AUTH_MODE=local and VITE_AUTH_ENABLED=true.
// This uses stubbed responses; it never creates or signs in to an account.
const base = new URL(process.env.BASE_URL || "http://127.0.0.1:8082");
assert.ok(
  ["http:", "https:"].includes(base.protocol) &&
    ["127.0.0.1", "localhost", "[::1]"].includes(base.hostname) &&
    !base.username && !base.password,
  "The account fixture must run against a loopback server",
);

const episode = new URL("/world/ep/06", base);
const returnUrl = new URL("#discussion-world-ep-06", episode);
const user = { id: "fixture-user", name: "テスト会員", email: "member@example.invalid" };
const token = "fixture-session";
const session = { id: token, userId: user.id, token };
let signedIn = false;
let attempts = 0;

const browser = await chromium.launch(
  process.env.PW_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE }
    : { channel: "chrome" },
);

try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    serviceWorkers: "block",
  });
  await page.route("**/*", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== base.origin) return route.abort();
    if (url.pathname === "/api/auth/get-session") {
      return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify(signedIn ? { user, session } : null),
      });
    }
    if (url.pathname === "/api/auth/sign-in/email" && request.method() === "POST") {
      attempts += 1;
      if (attempts === 1) {
        return route.fulfill({ status: 401, json: { code: "INVALID_EMAIL_OR_PASSWORD" } });
      }
      signedIn = true;
      return route.fulfill({ json: { user, token, redirect: false } });
    }
    if (url.pathname.startsWith("/api/auth/")) return route.abort();
    if (url.pathname === "/api/discussion") {
      return route.fulfill({
        json: url.searchParams.get("view") === "viewer"
          ? { signedIn, canModerate: false, liked: false, likedCommentIds: [], ownCommentIds: [] }
          : { comments: [], commentCount: 0, likeCount: 0, nextCursor: null },
      });
    }
    return route.continue();
  });

  await page.goto(episode.href, { waitUntil: "domcontentloaded" });
  const discussion = page.locator('[data-discussion-page="page:world-ep-06"]');
  await discussion.locator("h2").scrollIntoViewIfNeeded();
  await discussion.getByRole("link", { name: "ログインして参加", exact: true }).click();
  const login = page.getByRole("button", { name: "ログイン", exact: true });
  await login.waitFor();
  const loginUrl = page.url();
  assert.equal(new URL(loginUrl).searchParams.get("returnTo"), returnUrl.pathname + returnUrl.hash);

  const password = page.getByLabel("パスワード", { exact: true });
  const rejected = "メールアドレスまたはパスワードが正しくありません。";
  await page.getByLabel("メールアドレス").fill(user.email);
  await password.fill("fixture-only-incorrect");
  await page.keyboard.press("Tab");
  assert.ok(await login.evaluate((button) => button === document.activeElement));
  await page.keyboard.press("Enter");
  await page.getByRole("alert").filter({ hasText: rejected }).waitFor();
  await page.waitForFunction(() =>
    document.activeElement?.matches('.dw-account-form button[type="submit"]'),
  );
  const accessibility = await page.context().newCDPSession(page);
  const { nodes } = await accessibility.send("Accessibility.getFullAXTree");
  await accessibility.detach();
  const focusedButton = nodes.find(
    ({ role, properties }) =>
      role?.value === "button" &&
      properties?.some(({ name, value }) => name === "focused" && value.value === true),
  );
  assert.equal(focusedButton?.description?.value?.replace(/\s/g, ""), rejected);
  assert.equal(page.url(), loginUrl);

  await page.keyboard.press("Shift+Tab");
  assert.ok(await password.evaluate((input) => input === document.activeElement));
  await password.fill("fixture-only-accepted");
  await page.keyboard.press("Enter");
  await page.waitForURL(returnUrl.href);
  await discussion.getByLabel("コメントを書く").waitFor();
  assert.equal(attempts, 2);

  await page.goBack({ waitUntil: "domcontentloaded" });
  assert.equal(page.url(), episode.href, "Back must skip the completed login page");
  await page.goForward({ waitUntil: "domcontentloaded" });
  assert.equal(page.url(), returnUrl.href);
  console.log("Account return preserves the discussion and skips finished login in Back history");
} finally {
  await browser.close();
}
