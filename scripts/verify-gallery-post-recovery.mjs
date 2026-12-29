// BASE_URL=http://127.0.0.1:8877 node scripts/verify-gallery-post-recovery.mjs [scenario ...]
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  base, closePostFixture, engine, launchPostBrowser, member, pixel as first, servePostResource,
} from "./gallery-discussion-post-fixture.mjs";

const scenarios = [
  "selection", "pending", "retry", "uncertain", "refresh", "lost-refresh", "expired", "published-expired",
  "lost-expired", "stage-failure",
];
const selected = process.argv.slice(2);
for (const name of selected) assert.ok(scenarios.includes(name), `Unknown scenario: ${name}`);

// Two single-pixel PNGs of different lengths so a retry can be identified before storage.
const second = Buffer.concat([
  first.subarray(0, 33),
  Buffer.from("000000097048597300000ec400000ec401952b0e1b", "hex"), // pHYs, 96 dpi
  first.subarray(33),
]);
const file = (name, buffer = first) => ({ name, mimeType: "image/png", buffer });
const date = "2026-12-01T00:00:00Z";
const storage = "/storage/v1/object/upload/sign/gallery-upload-staging/";
const upload = "/api/gallery/upload";
const refreshError = "共有作品を読み込めませんでした。";

async function mockGallery(context, scenario) {
  const gate = Promise.withResolvers();
  const received = Promise.withResolvers();
  const reservations = new Map();
  const posts = [];
  const writes = [];
  const issues = [];
  let refreshed = 0;
  let failNextRefresh = scenario === "refresh" || scenario === "lost-refresh";
  let signedIn = true;
  let rejectedReads = 0;
  let signedOutReads = 0;
  // No server connection. Closing a dev-server socket would trigger reloads.
  await context.routeWebSocket("**/*", () => {});
  await context.route("**/*", async (route) => {
    const request = route.request();
    const { origin, pathname, searchParams } = new URL(request.url());
    if (origin !== base) return servePostResource(route, "/gallery", issues);
    const method = request.method();
    const reply = (json, status = 200) => route.fulfill({ status, json });
    if (method === "GET" || method === "HEAD") {
      switch (pathname) {
        case "/api/auth/get-session":
          return reply(member);
        case "/api/gallery/config":
          return reply({ ready: true, url: base, publishableKey: "fixture-only" });
        case "/api/gallery":
          if (!signedIn && method === "GET") {
            if (searchParams.get("includeDeleted") === "1") {
              rejectedReads++;
              return reply({ error: "会員としてログインしてください。" }, 401);
            }
            signedOutReads++;
          }
          if (failNextRefresh && posts.length && method === "GET") {
            failNextRefresh = false;
            return reply({ error: refreshError }, 503);
          }
          refreshed = posts.length;
          return reply({ posts, titles: {}, viewer: { signedIn, canEditOfficialTitles: false } });
        case "/api/discussion":
          return reply(searchParams.get("view") === "viewer"
            ? { signedIn: true, canModerate: false, liked: false, likedCommentIds: [], ownCommentIds: [] }
            : { comments: [], commentCount: 0, likeCount: 0, nextCursor: null });
      }
      return servePostResource(route, "/gallery", issues);
    }
    if (method === "POST" && pathname === upload) {
      const n = reservations.size + 1;
      const uploadId = `u-12345678-1234-4123-8123-${String(n).padStart(12, "0")}`;
      reservations.set(uploadId, n);
      writes.push(request.postDataJSON().size);
      if (scenario === "pending") {
        received.resolve();
        await gate.promise;
      }
      if ((scenario === "retry" && n === 2) || (scenario === "expired" && n === 1))
        return reply({ error: "時間をおいてお試しください。" }, 429);
      if ((scenario === "expired" || scenario === "published-expired") && n === 2) {
        signedIn = false;
        return reply({ error: "会員としてログインしてください。" }, 401);
      }
      return reply({ uploadId, path: `${uploadId}/source`, token: "fixture" });
    }
    if (method === "PUT" && pathname.startsWith(storage)) {
      const id = pathname.slice(storage.length).split("/")[0];
      if (reservations.has(id) && pathname === `${storage}${id}/source` && searchParams.get("token") === "fixture") {
        writes.push(`store ${reservations.get(id)}`);
        if (scenario === "stage-failure" && reservations.get(id) === 2)
          return reply({ message: "fixture storage rejection" }, 400);
        return reply({ Key: `${id}/source` });
      }
    }
    if (method === "POST" && pathname === `${upload}/complete`) {
      const { uploadId: id } = request.postDataJSON();
      const n = reservations.get(id);
      if (n) {
        writes.push(`finish ${n}`);
        const post = { id, sequence: n, width: 1, height: 1, url: `/fixture.png?n=${n}`, createdAt: date };
        posts.push(post);
        // The mutation landed. Only the reply was lost.
        if (scenario === "lost-expired") {
          signedIn = false;
          return route.abort();
        }
        if ((scenario === "uncertain" && n === 2) || scenario === "lost-refresh") return route.abort();
        return reply({ post });
      }
    }
    return servePostResource(route, "/gallery", issues);
  });
  return {
    writes, issues, release: gate.resolve, refreshed: () => refreshed,
    waitForUpload() {
      const timer = setTimeout(() => received.reject(new Error("No upload received")), 10_000);
      return received.promise.finally(() => clearTimeout(timer));
    },
    rejectedReads: () => rejectedReads,
    signedOutReads: () => signedOutReads,
    signIn() { signedIn = true; },
  };
}

const browser = await launchPostBrowser();
try {
  for (const scenario of selected.length ? selected : scenarios) {
    await test(`${engine} gallery post: ${scenario}`, async (t) => {
      const context = await browser.newContext({
        serviceWorkers: "block", viewport: { width: 390, height: 844 }, reducedMotion: "reduce",
      });
      const mock = await mockGallery(context, scenario);
      t.after(async () => {
        mock.release();
        await closePostFixture(context);
        assert.deepEqual(mock.issues, []);
      });
      const page = await context.newPage();
      page.setDefaultTimeout(10_000);
      page.setDefaultNavigationTimeout(45_000);
      page.on("pageerror", (error) => mock.issues.push(error.message));
      // Keep interception registered for the entire selection journey. Removing
      // the last listener then adding a waiter can race the browser's asynchronous
      // file chooser interception update on the next fresh Enter.
      let chooserEvents = 0;
      if (scenario === "selection") page.on("filechooser", () => { chooserEvents++; });
      const entry = scenario === "selection" ? "/gallery" : "/gallery#gallery-account";
      await page.goto(new URL(entry, base).href, { waitUntil: "domcontentloaded" });
      if (scenario === "selection") {
        await page.locator(".gallery-arrival").waitFor({ state: "hidden", timeout: 45_000 });
        await page.getByRole("link", { name: "画像を投稿", exact: true }).click();
      }

      const panel = page.locator(".gallery-account");
      const controls = panel.locator(".gallery-personal-controls");
      const chooser = panel.getByRole("button", { name: "自分の画像を追加" });
      await chooser.waitFor({ timeout: 45_000 });
      const items = controls.locator(".gallery-pending-images li");
      const submit = controls.locator(".gallery-pending-images")
        .getByRole("button", { name: /^(投稿する|処理しています…)$/ });
      const choose = async (...files) => {
        const [picker] = await Promise.all([
          page.waitForEvent("filechooser"),
          chooser.click(),
        ]);
        await picker.setFiles(files);
        if (files.length && files.length <= 5)
          await submit.filter({ hasText: /^投稿する$/ }).waitFor();
      };
      const cancel = controls.getByRole("button", { name: "選択を取り消す" });
      const error = panel.getByRole("alert");
      const messages = page.locator(".gallery-account > .gallery-personal-message");
      const status = messages.and(panel.getByRole("status"));
      const manualRefresh = () => Promise.all([
        page.waitForResponse((response) =>
          response.request().method() === "GET" && new URL(response.url()).pathname === "/api/gallery" && response.ok(),
        ),
        page.locator(".gallery-refresh").click(),
      ]);
      const confirmed = async () => {
        await panel.locator('.gallery-personal-controls[aria-busy="false"]').waitFor();
        if (scenario === "lost-refresh") {
          assert.equal(await status.filter({ hasText: "公開しました" }).count(), 0);
        } else {
          await status.filter({ hasText: "1点を公開しました。すべての訪問者が見られます。" }).waitFor();
        }
      };
      const success = async (count) => {
        await confirmed();
        assert.equal(mock.refreshed(), count);
        await page.getByRole("button", { name: /みんなの投稿/, pressed: true })
          .locator("span", { hasText: String(count) }).waitFor();
      };
      const a = file("first.png");
      const b = file("second.png", second);
      const published = [first.length, "store 1", "finish 1"];

      if (scenario === "selection") {
        await choose(a);
        await choose();
        assert.equal(await items.count(), 1, "picker cancellation must retain the original image");
        assert.match(await items.innerText(), /first\.png/);
        const pickerInput = controls.locator('input[type="file"]');
        await pickerInput.evaluate((input) => {
          input.addEventListener("click", () => input.setAttribute("data-picker-clicked", ""), {
            once: true,
          });
        });
        const beforeHold = chooserEvents;
        try {
          await cancel.focus();
          await page.keyboard.down("Enter");
          await submit.waitFor({ state: "hidden" });
          assert.ok(await chooser.evaluate((button) => button === document.activeElement));
          await page.keyboard.down("Enter");
          await page.keyboard.down("Enter");
        } finally {
          await page.keyboard.up("Enter");
        }
        assert.deepEqual(
          {
            clicked: (await pickerInput.getAttribute("data-picker-clicked")) !== null,
            reopened: chooserEvents !== beforeHold,
          },
          { clicked: false, reopened: false },
          "holding Enter while cancelling must leave the picker closed",
        );
        const [picker] = await Promise.all([
          page.waitForEvent("filechooser"),
          page.keyboard.press("Enter"),
        ]);
        await picker.setFiles(a);
        await items.filter({ hasText: "first.png" }).waitFor();
        assert.equal(chooserEvents, beforeHold + 1, "the fresh Enter must open exactly one picker");
        assert.equal((await pickerInput.getAttribute("data-picker-clicked")) !== null, true,
          "the fresh activation must click the file input");
        await choose(b);
        await items.filter({ hasText: "second.png" }).waitFor();
        assert.equal(await items.count(), 1, "a valid replacement must replace the original image");
        await choose(...Array.from({ length: 6 }, (_, i) => file(`${i}.png`)));
        await error.filter({ hasText: "5枚まで" }).waitFor();
        assert.equal(await items.count(), 0, "invalid replacement left the old image selected");
        assert.equal(await submit.count(), 0);
        assert.deepEqual(mock.writes, []);
        return;
      }

      if (scenario === "pending") {
        await choose(a);
        await Promise.all([
          mock.waitForUpload(),
          submit.evaluate((button) => {
            button.click();
            button.click();
          }),
        ]);
        await status.filter({ hasText: /1\s*\/\s*1/ }).waitFor();
        assert.equal(await controls.getAttribute("aria-busy"), "true");
        assert.equal(await submit.innerText(), "処理しています…");
        assert.ok(await submit.isDisabled());
        assert.ok(await cancel.isDisabled());
        assert.equal(await controls.locator("button:enabled").count(), 0);
        assert.deepEqual(mock.writes, [first.length]);
        mock.release();
        await success(1);
        assert.equal(await items.count(), 0);
        assert.deepEqual(mock.writes, published);
        return;
      }

      if (scenario === "expired" || scenario.endsWith("-expired")) {
        const landed = scenario !== "expired";
        const lost = scenario === "lost-expired";
        const expected = lost ? published : [...(landed ? published : [first.length]), second.length];
        const login = panel.getByRole("link", { name: "ログインして投稿・管理する" });
        if (lost) await choose(a);
        else await choose(a, b, file("third.png"));
        await submit.press("Enter");
        await login.waitFor();
        assert.ok(mock.rejectedReads() > 0, "the member refresh should receive a 401");
        assert.ok(mock.signedOutReads() > 0, "the viewer must fall back to a public GET");
        assert.equal(await controls.count(), 0);
        assert.deepEqual(mock.writes, expected);
        if (landed) {
          assert.equal(mock.refreshed(), 1);
          await panel.getByText(/再投稿(?:する)?前に.*みんなの投稿/u).waitFor();
          await login.or(panel.locator("summary#gallery-account")).and(page.locator(":focus")).waitFor();
        }
        assert.doesNotMatch(await panel.textContent(), /(?:first|second|third)\.png/);
        mock.signIn();
        await manualRefresh();
        await chooser.waitFor();
        assert.equal(await items.count(), 0, "a previous session's selection must not return");
        assert.equal(await submit.count(), 0);
        assert.deepEqual(mock.writes, expected);
        return;
      }

      if (scenario === "refresh" || scenario === "lost-refresh") {
        await choose(a);
        await submit.click();
        const issue = page.locator(".gallery-browse-panel [role=alert]").filter({ hasText: refreshError });
        await issue.waitFor();
        await confirmed();
        const localIssue = messages.filter({ hasText: "一覧を更新できませんでした" });
        assert.ok(await localIssue.isVisible(), "show the refresh failure next to the posting result");
        if (scenario === "lost-refresh") {
          const warning = await messages.allTextContents();
          assert.match(warning.join(" "), /再投稿する前に.*みんなの投稿/u);
        }
        assert.equal(mock.refreshed(), 0);
        assert.equal(await items.count(), 0);
        assert.equal(await submit.count(), 0);
        assert.deepEqual(mock.writes, published);
        await manualRefresh();
        await issue.waitFor({ state: "hidden" });
        await success(1);
        assert.equal(await localIssue.count(), 0);
        assert.deepEqual(mock.writes, published, "manual refresh must not re-upload");
        return;
      }

      await choose(a, b);
      await submit.click();
      await error.filter({ hasText: "second.png" }).waitFor();
      const retryable = scenario === "retry" || scenario === "stage-failure";
      await success(retryable ? 1 : 2);
      if (retryable) {
        const attempted = [...published, second.length];
        if (scenario === "stage-failure") {
          attempted.push("store 2");
          assert.match(await error.innerText(), /画像の送信に失敗しました/);
        }
        assert.deepEqual(mock.writes, attempted);
        assert.equal(await items.count(), 1, "only the rejected image should await manual retry");
        assert.match(await items.innerText(), /second\.png/);
        assert.equal(await submit.innerText(), "投稿する");
        await submit.press("Enter");
        await error.waitFor({ state: "hidden" });
        await success(2);
        assert.deepEqual(mock.writes, [...attempted, second.length, "store 3", "finish 3"]);
      } else {
        assert.match(await error.innerText(), /再投稿する前に.*みんなの投稿/u);
        assert.deepEqual(mock.writes, [...published, second.length, "store 2", "finish 2"]);
      }
      assert.equal(await items.count(), 0);
      assert.equal(await submit.count(), 0);
    });
  }
} finally {
  await browser.close();
}
