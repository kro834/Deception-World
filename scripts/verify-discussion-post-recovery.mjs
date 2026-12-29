// Run separately against a loopback preview. Every discussion response is a fixture.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import {
  base, closePostFixture, engine, launchPostBrowser, member, servePostResource,
} from "./gallery-discussion-post-fixture.mjs";

const target = "page:world-ep-06";
const draft = "第6話の感想";
const browser = await launchPostBrowser();
// Use WebKit's native button traversal on macOS, as in verify-episode-reading.
const nextControlKey = engine === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
console.log(`Discussion post fixtures on ${engine}`);
after(() => browser.close());

async function leaveWithHome(page) {
  // Let the browser finish the native Enter scroll and disabling the
  // focused button. Do not move focus or scroll on the reader's behalf.
  await page.evaluate(async () => {
    let last = window.scrollY;
    for (let frame = 0, stable = 0; frame < 30 && stable < 3; frame++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      stable = last === window.scrollY ? stable + 1 : 0;
      last = window.scrollY;
    }
  });
  await page.keyboard.press("Home");
  try {
    await page.waitForFunction(() => window.scrollY <= 1);
  } catch (error) {
    console.error("Home did not reach the top", await page.evaluate(() => ({
      y: window.scrollY, focus: document.activeElement?.tagName,
      height: document.documentElement.scrollHeight, hash: location.hash,
      overflow: getComputedStyle(document.body).overflow,
    })));
    throw error;
  }
}

async function fixture(t, {
  signedIn = true, holdViewer, refreshFailures = [], holdRefresh = false, holdRetry, viewport, existing = [], picture = false,
} = {}) {
  const context = await browser.newContext({
    viewport: viewport ?? { width: 390, height: 844 },
    isMobile: picture,
    hasTouch: true,
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  const unexpected = [];
  const accepted = new Map();
  const posts = [];
  const refreshGate = holdRefresh || refreshFailures.length ? Promise.withResolvers() : null;
  let reads = 0;
  let reply;
  t.after(async () => {
    refreshGate?.resolve();
    reply?.resolve("refused");
    await closePostFixture(context);
    assert.deepEqual(unexpected, []);
  });
  await context.routeWebSocket("**/*", () => {});
  await context.route("**/*", async (route) => {
    const request = route.request();
    const { origin, pathname, searchParams } = new URL(request.url());
    const method = request.method();
    if (origin !== base) return servePostResource(route, "/world/ep/06", unexpected);
    if (method === "GET" && pathname === "/api/auth/get-session")
      return route.fulfill({ json: signedIn ? member : null });
    const thread = searchParams.get("target");
    if (pathname === "/api/discussion" && (thread === target || (picture && thread?.startsWith("image:")))) {
      const view = searchParams.get("view");
      if (method === "GET" && view === "viewer") {
        if (holdViewer && searchParams.get("commentIds")) await holdViewer;
        const ids = new Set(searchParams.get("commentIds")?.split(","));
        return route.fulfill({
          json: {
            signedIn,
            canModerate: false,
            liked: false,
            likedCommentIds: [],
            ownCommentIds: [...accepted.values()].map(({ id }) => id).filter((id) => ids.has(id)),
          },
        });
      }
      if (method === "GET" && view === null) {
        reads++;
        // Initial list, automatic refresh, then the reader's manual retry.
        if (reads === 3 && holdRetry) await holdRetry;
        if (accepted.size && refreshGate) await refreshGate.promise;
        if (accepted.size && refreshFailures.length) return route.fulfill(refreshFailures.shift());
        const comments = [...accepted.values()].reverse().concat(existing);
        return route.fulfill({
          json: { comments, commentCount: comments.length, likeCount: 0, nextCursor: null },
        });
      }
      if (method === "POST" && view === null && reply && signedIn) {
        const post = request.postDataJSON();
        if (post.action === "post" && post.target === thread) {
          posts.push(post);
          const outcome = await reply.promise;
          if (outcome === "invalid") return route.fulfill({ json: { ok: false } });
          if (outcome === "refused") return route.fulfill({ status: 429, json: {} });
          if (outcome === "expired") return route.fulfill({ status: 401, json: {} });
          // Model a committed write even if its acknowledgement never arrives.
          if (!accepted.has(post.requestId))
            accepted.set(post.requestId, {
              id: crypto.randomUUID(),
              body: post.body,
              authorName: "ローカルテスト",
              createdAt: "2026-12-01T00:00:00.000Z",
              editedAt: null,
              likeCount: 0,
            });
          if (outcome === "lost") return route.abort("failed");
          return route.fulfill({ json: { ok: true } });
        }
      }
    }
    return servePostResource(route, "/world/ep/06", unexpected);
  });

  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  page.on("pageerror", (error) => unexpected.push(error.message));
  const hash = picture ? "" : "#discussion-world-ep-06";
  await page.goto(`${base}/world/ep/06${hash}`, {
    waitUntil: "domcontentloaded",
    timeout: 45_000,
  });
  if (picture) {
    await page.waitForFunction(() => document.documentElement.dataset.worldPageVisible === "true");
    await page.locator(".discussion-trigger--cover").first().tap();
  }
  const section = picture
    ? page.locator("dialog.discussion-dialog[open]")
    : page.locator(`[data-discussion-page="${target}"]`);
  const input = section.getByLabel("コメントを書く", { exact: true });
  const submit = section.locator('.discussion-form button[type="submit"]');
  const alert = section.getByRole("alert");
  const count = section.locator(".discussion-content > .discussion-actions > span").first();
  const idle = section.locator('.discussion-content[aria-busy="false"]');
  if (signedIn) await input.waitFor();
  else await section.getByRole("link", { name: "ログインして参加" }).waitFor();
  await page.waitForLoadState("load");
  await page.evaluate(async () => { await document.fonts.ready; });
  // A pending initial hash restoration can otherwise undo the reader’s Home key.
  await page.waitForFunction(() =>
    !document.documentElement.matches("[data-loading], [data-route-cover], [data-route-scroll-settling]"),
  );

  async function send(outcome, mode = "keyboard") {
    const previous = posts.length;
    const failedRefresh = refreshFailures.length > 0;
    const value = await input.inputValue();
    let pendingLabel;
    reply = Promise.withResolvers();
    try {
      if (mode === "double") {
        await submit.evaluate((button) => {
          button.form.requestSubmit(button);
          button.form.requestSubmit();
        });
      } else if (mode === "tab") {
        // Let the browser scroll on Tab. Locator.press would give the button focus for us.
        const focused = () => submit.evaluate((node) => node === document.activeElement);
        for (let n = 0; n < 6 && !(await focused()); n++) await page.keyboard.press(nextControlKey);
        assert.ok(await focused(), "Tab did not reach the post button");
        await page.keyboard.press("Enter");
      } else if (mode === "tap") await submit.tap();
      else await submit.press("Enter");
      await section.locator('.discussion-content[aria-busy="true"]').waitFor();
      assert.ok(await input.isDisabled());
      assert.ok(await submit.isDisabled());
      if (mode === "double") pendingLabel = await submit.innerText();
      if (mode === "move") await section.getByRole("link", { name: "アカウント" }).focus();
      if (mode === "away") {
        await leaveWithHome(page);
      }
    } finally {
      reply.resolve(outcome);
    }
    if (refreshGate && outcome === "ok") {
      // The receipt is independent of the slower GET. An impatient second
      // submit while that read is pending must not create another comment.
      try {
        const receipt = section.getByText("コメントを投稿しました。", { exact: true });
        await receipt.waitFor();
        assert.equal(await count.innerText(), "一覧を更新中…");
        if (viewport)
          assert.ok((await noticeState(receipt)).visible, "the receipt is hidden during the list read");
        assert.equal(await input.inputValue(), "");
        assert.ok(await submit.isDisabled());
        assert.ok(await input.isDisabled());
        await submit.evaluate((button) => button.form.requestSubmit());
      } finally {
        refreshGate.resolve();
      }
    }
    await idle.waitFor();
    reply = null;
    assert.equal(posts.length, previous + 1);
    if (mode === "double") assert.equal(pendingLabel, "投稿しています…");
    const { body, requestId } = posts.at(-1);
    assert.equal(body, value.trim());
    assert.match(requestId, /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i);
    if (outcome === "expired") {
      assert.match(await alert.textContent(), /ログインが必要です/);
      return requestId;
    }
    assert.equal((await submit.innerText()).trim(), "投稿する");
    if (["lost", "invalid", "refused"].includes(outcome)) {
      assert.equal(await input.inputValue(), value);
      assert.ok(await submit.isEnabled());
      await alert.waitFor();
      assert.equal(await section.getByText("コメントを投稿しました。").count(), 0);
    } else {
      assert.equal(await input.inputValue(), "");
      await section.getByText("コメントを投稿しました。", { exact: true }).waitFor();
      if (refreshGate) {
        const expected = failedRefresh
          ? `更新前 ${existing.length}件`
          : `コメント ${existing.length + accepted.size}件`;
        assert.equal(await count.innerText(), expected);
      }
    }
    return requestId;
  }
  async function signOut() {
    await page.waitForFunction(() =>
      performance.getEntriesByType("resource").some((item) => new URL(item.name).pathname === "/api/auth/get-session"),
    );
    signedIn = false;
    await Promise.all([
      page.waitForResponse((response) => new URL(response.url()).pathname === "/api/auth/get-session"),
      page.evaluate(() => window.dispatchEvent(new StorageEvent("storage", {
        key: "better-auth.message",
        newValue: JSON.stringify({ event: "session", data: { trigger: "signOut" } }),
      }))),
    ]);
  }
  return { page, section, input, submit, send, signOut, posts, accepted, alert, reads: () => reads };
}

test("the cover comment editor stays reachable when the visual viewport shrinks", async (t) => {
  const { page, section, input, posts } = await fixture(t, {
    picture: true,
    viewport: { width: 844, height: 390 },
  });
  await input.tap();
  await page.keyboard.type("Local draft");
  const background = () => page.evaluate(() => ({ y: scrollY, bodyTop: document.body.style.top }));
  const originalBackground = await background();
  // Model a keyboard that resizes the visual viewport alone, with Safari's
  // possible vertical pan. The editor, dialog scroll and hit testing are real.
  await page.evaluate(() => {
    const viewport = window.visualViewport;
    Object.defineProperties(viewport, {
      height: { configurable: true, value: 220 },
      offsetTop: { configurable: true, value: 22 },
    });
    viewport.dispatchEvent(new Event("resize"));
  });
  await page.waitForFunction(() => document.querySelector(".discussion-dialog[open]")
    ?.style.getPropertyValue("--discussion-viewport-height") === "220px");
  const geometry = await input.evaluate((field) => {
    const dialog = field.closest("dialog");
    const viewport = window.visualViewport;
    const heading = dialog.querySelector(".discussion-dialog-head").getBoundingClientRect();
    const start = dialog.getBoundingClientRect().top + dialog.clientTop;
    const box = field.getBoundingClientRect();
    const top = Math.max(viewport.offsetTop, start, heading.bottom);
    const bottom = Math.min(viewport.offsetTop + viewport.height, start + dialog.clientHeight);
    const hit = document.elementFromPoint(box.left + box.width / 2, (box.top + box.bottom) / 2);
    return { top, bottom, fieldTop: box.top, fieldBottom: box.bottom, hit: hit === field };
  });
  assert.ok(geometry.fieldTop >= geometry.top && geometry.fieldBottom <= geometry.bottom && geometry.hit,
    `focused editor is outside the visible scrollport: ${JSON.stringify(geometry)}`);
  assert.ok(await input.evaluate((field) => field === document.activeElement));
  assert.equal(await input.inputValue(), "Local draft");
  assert.deepEqual(await background(), originalBackground);

  // A pan after manual scrolling must not bring the field back over the thread.
  await section.evaluate((dialog) => {
    dialog.scrollTop = 0;
    const viewport = window.visualViewport;
    Object.defineProperty(viewport, "offsetTop", { configurable: true, value: 30 });
    viewport.dispatchEvent(new Event("scroll"));
  });
  await page.waitForFunction(() => document.querySelector(".discussion-dialog[open]")
    ?.style.getPropertyValue("--discussion-viewport-top") === "30px");
  assert.equal(await section.evaluate((dialog) => dialog.scrollTop), 0);
  await section.getByRole("button", { name: "閉じる", exact: true }).tap();
  await section.waitFor({ state: "detached" });
  assert.equal(posts.length, 0);
});

const landscape = { width: 667, height: 375 };
// Playwright considers an offscreen element visible. Measure it without scrolling it into view.
const noticeState = (notice) => notice.evaluate(async (node) => {
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  const box = node.getBoundingClientRect();
  const top = document.querySelector(".manager-topbar").getBoundingClientRect().bottom;
  const visible = box.top >= Math.max(top, 0) - 1 && box.bottom <= innerHeight + 1 &&
    [0.15, 0.5, 0.85].every((x) =>
      node.contains(document.elementFromPoint(box.left + x * box.width, box.top + box.height / 2)),
    );
  return { visible, scrollY, focusedForm: Boolean(document.activeElement?.closest(".discussion-form")) };
});

for (const mode of ["tab", "tap"]) {
  test(`landscape ${mode}: rejection and retry receipt clear the fixed header`, async (t) => {
    const { section, input, send, alert } = await fixture(t, { viewport: landscape, holdRefresh: true });
    if (mode === "tap") await input.tap();
    await input.fill(draft);
    const id = await send("refused", mode);
    assert.match(await alert.innerText(), /時間をおいて/);
    const failure = (await noticeState(alert)).visible;
    assert.equal(await send("ok", mode), id);
    const success = (await noticeState(section.locator(".discussion-status"))).visible;
    assert.deepEqual({ failure, success }, { failure: true, success: true });
  });
}

test("landscape: a failed list read leaves both the error and the receipt in view", async (t) => {
  const { input, section, send, alert, posts } = await fixture(t, {
    viewport: landscape, refreshFailures: [{ status: 503, json: {} }],
  });
  await input.fill(draft);
  await send("ok", "tab");
  assert.match(await alert.textContent(), /コメント一覧を更新できませんでした/);
  assert.ok((await noticeState(alert)).visible);
  assert.ok((await noticeState(section.locator(".discussion-status"))).visible);
  await alert.getByRole("button", { name: "再読み込み" }).press("Enter");
  await section.getByText(draft, { exact: true }).waitFor();
  assert.equal(await section.getByText("コメント 1件", { exact: true }).count(), 1);
  assert.equal(posts.length, 1);
});

test("landscape: a delayed response leaves the reader at the top of the episode", async (t) => {
  const { page, input, send, alert } = await fixture(t, { viewport: landscape });
  await input.fill(draft);
  assert.ok(await page.evaluate(() => window.scrollY > innerHeight));
  await send("refused", "away");
  const { scrollY, focusedForm } = await noticeState(alert);
  assert.ok(scrollY <= 1, "the rejection scrolled back to the form");
  assert.equal(focusedForm, false, "the rejection focused a form outside the viewport");
});

test("the signed-out reader sees the login link without a post form", async (t) => {
  const { input, posts } = await fixture(t, { signedIn: false });
  assert.equal(await input.count(), 0);
  assert.equal(posts.length, 0);
});

test("a confirmed sign-out retires the draft without trying a post", async (t) => {
  const { input, posts, section, signOut } = await fixture(t);
  await input.fill(draft);
  await signOut();
  await section.getByRole("link", { name: "ログインして参加" }).waitFor();
  assert.equal(await input.count(), 0);
  assert.equal(posts.length, 0);
});

test("blank drafts stay disabled, Enter adds a line, and two submissions send once", async (t) => {
  const { submit, input, send, posts } = await fixture(t);
  assert.equal(await input.getAttribute("maxlength"), "1000");
  assert.ok(await submit.isDisabled());
  await input.fill(" \u200b\n\u200d");
  assert.ok(await submit.isDisabled());
  const limit = "あ".repeat(1000);
  await input.fill(limit + "超");
  assert.equal(await input.inputValue(), limit);
  await input.fill(draft);
  await input.press("End");
  await input.press("Enter");
  assert.equal(await input.inputValue(), draft + "\n");
  assert.equal(posts.length, 0);
  await send("refused", "double");
});

test("a lost acknowledgement survives whitespace, edit-undo and another refused draft", async (t) => {
  const { input, submit, send, accepted, section } = await fixture(t);
  await input.fill(draft);
  const id = await send("lost");
  await submit.and(section.locator(":focus")).waitFor();
  await input.fill(draft + " \n");
  assert.equal(await send("lost"), id);
  await input.fill(draft + "追記");
  await input.fill(draft);
  assert.equal(await send("lost"), id);
  await input.fill("別の感想");
  assert.notEqual(await send("refused"), id);
  await input.fill(draft);
  assert.equal(await send("ok"), id);
  assert.equal(accepted.size, 1);
  assert.equal(await section.locator(".discussion-comments > li").count(), 1);
  await input.and(section.locator(":focus")).waitFor();
  await input.fill(draft);
  assert.notEqual(await send("ok", "tap"), id);
  assert.equal(accepted.size, 2);
  await section.getByRole("button", { name: "編集", exact: true }).nth(1).waitFor();
  assert.equal(await input.evaluate((node) => node === document.activeElement), false);
});

test("invalid success keeps the draft and a new submission respects moved focus", async (t) => {
  const { input, send, alert, section } = await fixture(t);
  await input.fill(draft);
  const id = await send("invalid");
  assert.match(await alert.textContent(), /投稿結果を確認できませんでした/);
  assert.equal(await send("invalid"), id);
  await input.fill(draft + "追記");
  assert.notEqual(await send("ok", "move"), id);
  await section.getByRole("button", { name: "編集", exact: true }).waitFor();
  const account = section.getByRole("link", { name: "アカウント" });
  assert.ok(await account.evaluate((link) => link === document.activeElement));
});

const unavailable = { status: 503, json: {} };
test("a second rejected draft cannot make a stale list look current", async (t) => {
  const { section, input, send, alert, posts, reads } = await fixture(t, {
    refreshFailures: [unavailable],
  });
  await input.fill(draft);
  await send("ok");
  await input.fill("別の下書き");
  await send("refused");
  assert.equal(await section.getByText("更新前 0件", { exact: true }).count(), 1);
  assert.equal(reads(), 2);
  await alert.getByRole("button", { name: "再読み込み" }).press("Enter");
  await section.getByText(draft, { exact: true }).waitFor();
  assert.equal(await section.getByText("コメント 1件", { exact: true }).count(), 1);
  assert.equal(await input.inputValue(), "別の下書き");
  assert.equal(posts.length, 2);
});

test("retrying a receipt never restores focus to a section left with Home", async (t) => {
  const gate = Promise.withResolvers();
  const { page, section, input, send, alert, posts } = await fixture(t, {
    refreshFailures: [unavailable], holdRetry: gate.promise,
  });
  await input.fill(draft);
  await send("ok");
  try {
    await alert.getByRole("button", { name: "再読み込み" }).press("Enter");
    await section.locator('.discussion-content[aria-busy="true"]').waitFor();
    await leaveWithHome(page);
  } finally {
    gate.resolve();
  }
  await section.getByText(draft, { exact: true }).waitFor();
  const state = await noticeState(section.locator(".discussion-status"));
  assert.ok(state.scrollY <= 1);
  assert.equal(await section.evaluate((node) => node.contains(document.activeElement)), false);
  assert.equal(posts.length, 1);
});

const priorComment = {
  id: "7dc9285f-8b04-44ba-8bf4-000000000001",
  authorName: "別の読者", body: "先に表示されたコメント",
  createdAt: "2026-11-30T00:00:00.000Z", editedAt: null, likeCount: 0,
};
for (const [reason, failures, existing = []] of [
  ["HTTP 503", [unavailable]],
  ["malformed list then HTTP 503", [{ status: 200, json: {} }, unavailable], [priorComment]],
]) {
  test(`list refresh after ${reason} keeps the receipt and retries only the read`, async (t) => {
    const { input, send, posts, reads, section, alert } = await fixture(t, {
      refreshFailures: [...failures], existing,
    });
    const retry = alert.getByRole("button", { name: "再読み込み" });
    const before = reads();
    await input.fill(draft);
    await send("ok");
    for (let attempt = 0; attempt < failures.length; attempt++) {
      if (attempt) await retry.and(section.locator(":focus")).waitFor();
      assert.match(await alert.textContent(), /コメント一覧を更新できませんでした/);
      assert.ok(await section.getByText("コメントを投稿しました。", { exact: true }).isVisible());
      assert.equal(await section.getByText(priorComment.body, { exact: true }).count(), existing.length);
      assert.equal(await section.getByText(`更新前 ${existing.length}件`, { exact: true }).count(), 1);
      assert.equal(reads(), before + attempt + 1);
      await retry.press("Enter");
    }
    await section.getByText(draft, { exact: true }).waitFor();
    assert.equal(reads(), before + failures.length + 1);
    assert.equal(posts.length, 1);
    assert.equal(await alert.count(), 0);
    const receipt = section.locator(".discussion-status:focus");
    await receipt.waitFor();
    assert.equal(await receipt.innerText(), "コメントを投稿しました。");
    assert.equal(await section.getByText(`コメント ${existing.length + 1}件`, { exact: true }).count(), 1);
    assert.equal(await section.getByText(priorComment.body, { exact: true }).count(), existing.length);
  });
}

test("a delayed signed-in viewer stays ignored after 401 and a fresh viewer starts clean", async (t) => {
  const gate = Promise.withResolvers();
  const { page, input, section, send, submit, alert, posts, reads } = await fixture(t, {
    holdViewer: gate.promise,
  });
  const login = section.getByRole("link", { name: "ログインして参加" });
  const nextDraft = "次の感想";
  let expiredId;
  let stale;
  try {
    await input.fill(draft);
    // The first post refreshes the list, then asks who owns the new comment.
    [stale] = await Promise.all([
      page.waitForRequest((req) => {
        const url = new URL(req.url());
        return req.method() === "GET" && url.pathname === "/api/discussion" &&
          url.searchParams.get("view") === "viewer" && Boolean(url.searchParams.get("commentIds"));
      }),
      send("ok"),
    ]);
    await input.fill(nextDraft);
    expiredId = await send("expired");
    await login.waitFor();
  } finally {
    gate.resolve();
  }
  // An aborted request has no response. Otherwise let the browser apply the stale body.
  await (await stale.response())?.finished();
  await page.evaluate(() =>
    new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  assert.equal(await input.count(), 0);
  assert.ok(await login.isVisible());

  const before = reads();
  await alert.getByRole("button", { name: "再読み込み" }).press("Enter");
  await input.waitFor();
  assert.equal(reads(), before + 1);
  assert.equal(posts.length, 2, "session recovery must not resend the previous draft");
  assert.equal(await input.inputValue(), "");
  assert.ok(await submit.isDisabled());
  await input.fill(nextDraft);
  assert.notEqual(await send("ok"), expiredId);
});
