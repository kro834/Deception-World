import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium, webkit } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";

const base = new URL(checkedUrl(process.env.BASE_URL || "http://127.0.0.1:8082"));
const output = process.env.OUTPUT_DIR ?? "output/playwright/gallery-title-recovery";
const storageKey = "deception-world.gallery-titles.v1";
const legacyTitle = "ブラウザーに残っている題名";
const draft = "私の下書き";
const date = "2026-12-07T00:00:00.000Z";
const user = {
  id: "gallery-test-account",
  name: "Gallery test member",
  email: "gallery@example.test",
  emailVerified: true,
  createdAt: date,
  updatedAt: date,
};

const isFocused = (locator) => locator.evaluate((node) => node === document.activeElement);
const insideHeader = (locator) =>
  locator.evaluate((node) => {
    const header = node.closest(".gallery-viewer-header").getBoundingClientRect();
    const control = node.getBoundingClientRect();
    return control.top >= header.top - 1 && control.bottom <= header.bottom + 1;
  });

// A title belongs to one print. Scrolling it to the last line must keep
// the number visible, and selecting the next print must start at the top.
async function captionSwitch(browser, engine) {
  const page = await browser.newPage({
    viewport: { width: 320, height: 740 },
    hasTouch: true,
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  const titles = {
    g03: { title: "一枚目の作品".repeat(16), version: 1 },
    g04: { title: "新しい絵の物語".repeat(14), version: 1 },
  };
  try {
    await page.route("**/*", (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== base.origin || request.method() !== "GET") return route.abort();
      if (url.pathname === "/api/gallery")
        return route.fulfill({ json: { titles, posts: [], viewer: { signedIn: false } } });
      return url.pathname.startsWith("/api/") ? route.abort() : route.continue();
    });
    await page.goto(new URL("/gallery", base).href);
    const caption = page.locator(".gallery-feature > figcaption");
    await caption.filter({ hasText: titles.g03.title }).waitFor();
    await caption.press("End");
    await page.waitForFunction(() => {
      const frame = document.querySelector(".gallery-feature > figcaption");
      return frame && frame.scrollTop > 0 && frame.scrollTop + frame.clientHeight >= frame.scrollHeight - 1;
    });
    const number = await caption.evaluate((frame) => {
      const ring = frame.querySelector(".gallery-ring-number").getBoundingClientRect();
      const box = frame.getBoundingClientRect();
      return ring.top >= box.top - 1 && ring.bottom <= box.bottom + 1;
    });
    assert.ok(number, "scrolling the title must not lose the work number");
    await page.locator('.gallery-stage-candidates [aria-label="004をプレビュー"]').tap();
    await caption.filter({ hasText: titles.g04.title }).waitFor();
    const position = await caption.evaluate((frame) => {
      const box = frame.getBoundingClientRect();
      return {
        scrollTop: frame.scrollTop,
        height: box.height,
        firstLine: frame.lastElementChild.getBoundingClientRect().top >= box.top - 1,
        fits: frame.scrollWidth <= frame.clientWidth + 1,
      };
    });
    assert.deepEqual(position, { scrollTop: 0, height: 84, firstLine: true, fits: true });
    console.log(engine, "A second long title starts on the first line");
  } finally {
    await page.close();
  }
}

await mkdir(output, { recursive: true });
for (const [engine, launch] of [
  ["chrome", () => chromium.launch({ channel: "chrome" })],
  ["webkit", () => webkit.launch()],
]) {
  const browser = await launch();
  try {
    for (const viewport of [
      { width: 320, height: 640 },
      { width: 390, height: 844 },
    ]) {
      const context = await browser.newContext({
        viewport,
        reducedMotion: "reduce",
        hasTouch: true,
      });
      try {
        const patches = [];
        const blockedWrites = [];
        let reply;
        await context.addInitScript(
          ([key, title]) => localStorage.setItem(key, JSON.stringify({ g02: title })),
          [storageKey, legacyTitle],
        );
        await context.route("**/*", async (route) => {
          const request = route.request();
          const url = new URL(request.url());
          if (
            url.origin === base.origin &&
            url.pathname === "/api/gallery/title" &&
            request.method() === "PATCH"
          ) {
            patches.push(request.postDataJSON());
            return route.fulfill(await reply.promise);
          }
          if (request.method() !== "GET" && request.method() !== "HEAD") {
            blockedWrites.push(request.method() + " " + url.pathname);
            return route.abort();
          }
          if (url.origin !== base.origin) return route.abort();
          switch (url.pathname) {
            case "/api/auth/get-session":
              return route.fulfill({
                json: {
                  user,
                  session: {
                    id: "gallery-test-session",
                    userId: user.id,
                    expiresAt: "2099-01-01T00:00:00Z",
                  },
                },
              });
            case "/api/gallery/config":
              return route.fulfill({ json: { ready: false } });
            case "/api/gallery":
              return route.fulfill({
                json: {
                  posts: [],
                  titles: { g02: { title: "現在の公開タイトル", version: 3 } },
                  viewer: { signedIn: true, canEditOfficialTitles: true },
                },
              });
            default:
              return route.continue();
          }
        });

        const page = await context.newPage();
        await page.goto(new URL("/gallery?work=g02", base).href);
        const dialog = page.locator("dialog.gallery-viewer[open]");
        const original = dialog.getByRole("button", {
          name: "以前の個人タイトルを公開",
          exact: true,
        });
        const input = dialog.getByLabel("タイトル", { exact: true });
        const submit = dialog.getByRole("button", { name: "タイトルを公開", exact: true });
        const error = dialog.locator(".gallery-save-message[role=alert]");

        await original.press("Enter");
        assert.equal(await input.inputValue(), legacyTitle);
        await page.keyboard.press("Escape");
        await input.waitFor({ state: "hidden" });
        assert.ok(
          await isFocused(original),
          "Escape must return to the original legacy title button",
        );
        await page.keyboard.press("Enter");
        await input.fill(draft);
        const scrollY = await page.evaluate(() => window.scrollY);

        const save = async (response) => {
          reply = Promise.withResolvers();
          try {
            await submit.press("Enter");
            await dialog.getByRole("button", { name: "公開しています…", exact: true }).waitFor();
            assert.ok(
              await isFocused(dialog),
              "focus left the dialog while the save control was disabled",
            );
          } finally {
            reply.resolve(response);
          }
        };

        await save({
          status: 409,
          json: { error: "競合", current: { title: "新しい公開タイトル", version: 4 } },
        });
        const retry = dialog.getByRole("button", {
          name: "下書きを最新versionで再試行",
          exact: true,
        });
        await retry.waitFor();
        assert.ok(await isFocused(retry), "conflict recovery needs keyboard focus");
        assert.ok(await insideHeader(error), "conflict message is clipped");
        assert.ok(await insideHeader(retry), "conflict recovery button is clipped");
        assert.equal(await input.inputValue(), draft);
        await page.screenshot({ path: `${output}/${engine}-${viewport.width}-conflict.png` });
        await page.keyboard.press("Enter");
        assert.ok(await isFocused(input));
        assert.equal(await input.inputValue(), draft);

        await save({
          status: 429,
          json: { error: "更新が続きました" },
          headers: { "Retry-After": "7" },
        });
        await error.waitFor();
        assert.match(await error.textContent(), /7秒ほど待って/);
        assert.ok(await isFocused(submit), "a rate-limited save needs an accessible retry");
        assert.ok(await insideHeader(error), "rate-limit message is clipped");
        assert.ok(await insideHeader(submit), "save retry button is clipped");
        assert.equal(await input.inputValue(), draft);
        await page.screenshot({ path: `${output}/${engine}-${viewport.width}-rate-limit.png` });

        await save({ json: { title: draft, version: 5 } });
        const success = dialog.locator(".gallery-save-message[role=status]");
        await success.waitFor();
        assert.ok(await isFocused(success));
        assert.ok(await insideHeader(success), "confirmation is clipped");
        assert.equal(await dialog.locator(".gallery-personal-title").textContent(), draft);
        await page.screenshot({ path: `${output}/${engine}-${viewport.width}-success.png` });
        await page.keyboard.press("Tab");
        assert.ok(await dialog.evaluate((node) => node.contains(document.activeElement)));
        assert.equal(await page.evaluate(() => window.scrollY), scrollY);
        assert.equal(
          await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).g02, storageKey),
          legacyTitle,
        );
        assert.deepEqual(
          patches,
          [3, 4, 4].map((expectedVersion) => ({ artworkId: "g02", title: draft, expectedVersion })),
        );
        assert.deepEqual(blockedWrites, []);
        console.log(
          `${engine} ${viewport.width}×${viewport.height}: title cancel, conflict, rate limit and retry passed`,
        );
      } finally {
        await context.close();
      }
    }
    await captionSwitch(browser, engine);
  } finally {
    await browser.close();
  }
}
