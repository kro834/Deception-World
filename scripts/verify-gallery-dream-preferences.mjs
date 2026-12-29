// BASE_URL=http://127.0.0.1:4265 PW_ENGINE=chromium|webkit [PW_EXECUTABLE_PATH=...]
// node scripts/verify-gallery-dream-preferences.mjs [gallery|dream|both]
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { acquireVerifierLock, localUrl } from "./harness/runtime.mjs";

const origin = localUrl(process.env.BASE_URL || "http://127.0.0.1:4265");
const engine = process.env.PW_ENGINE || "chromium";
const suite = process.argv[2] || "both";
assert.ok(["chromium", "webkit"].includes(engine), "Expected PW_ENGINE=chromium or webkit");
assert.ok(["gallery", "dream", "both"].includes(suite), "Expected gallery, dream or both");

const sentinels = [
  { name: "deception-world.gallery-favorites.v1", value: '["g09"]' },
  { name: "deception-world.gallery-feature.v1", value: "g08" },
  { name: "unrelated-preference", value: "unchanged" },
];
const read = (page, key) => page.evaluate((k) => localStorage.getItem(k), key);
const seed = (page, key, value) =>
  page.evaluate(([k, v]) => localStorage.setItem(k, v), [key, value]);

async function navigate(page, path) {
  const target = origin + path;
  // A repeated goto with a fragment can be a same-document navigation.
  if (page.url() === target) await page.reload({ waitUntil: "domcontentloaded" });
  else await page.goto(target, { waitUntil: "domcontentloaded" });
}

// Hold one real notification in the receiving tab only. Its storage already
// contains the peer's write, while its controls still offer the older choices.
function installStorageDelay() {
  window.addEventListener("storage", (event) => {
    if (event.key !== window.__delayPreference || event.storageArea !== localStorage) return;
    event.stopImmediatePropagation();
    delete window.__delayPreference;
    const { key, oldValue, newValue, storageArea, url } = event;
    window.__heldGalleryEvent = { key, oldValue, newValue, storageArea, url };
  });
}

async function delayStorage(page, key, writeInPeer, editHere) {
  await page.evaluate((key) => {
    window.__delayPreference = key;
  }, key);
  await writeInPeer();
  await page.bringToFront();
  await page.waitForFunction((key) => window.__heldGalleryEvent?.key === key, key);
  await editHere();
  await page.evaluate(() => {
    // A stopped native event cannot reliably be dispatched a second time.
    window.dispatchEvent(new StorageEvent("storage", window.__heldGalleryEvent));
    delete window.__heldGalleryEvent;
    // Allow a stale React update to reach the controls before checking them.
    window.__replayed = false;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        window.__replayed = true;
      }),
    );
  });
  await page.waitForFunction(() => window.__replayed, undefined, { polling: 50, timeout: 8000 });
}

async function checkGallery(a, b) {
  const key = "deception-world.gallery-display.v1";
  const settings = (page) => page.locator(".gallery-display-settings");
  async function visit(page) {
    await navigate(page, "/gallery");
    await page
      .locator('[data-gallery-artwork="g09"] .gallery-favorite-toggle[aria-pressed=true]')
      .waitFor({ state: "attached" });
    await page.locator(".gallery-arrival").waitFor({ state: "hidden" });
    if (!(await settings(page).evaluate((el) => el.open)))
      await settings(page).locator("summary").click();
  }
  async function expectGallery(page, density, background) {
    await page
      .locator(`.gallery-grid[data-gallery-density="${density}"]`)
      .waitFor({ state: "attached" });
    await page
      .locator(`#gallery-viewer[data-gallery-background="${background}"]`)
      .waitFor({ state: "attached" });
    for (const value of [density, background]) {
      assert.ok(await settings(page).locator(`input[value="${value}"]`).isChecked(), value);
    }
  }

  for (const page of [a, b]) {
    await visit(page);
    await expectGallery(page, "standard", "ink");
    assert.equal(await read(page, key), null);
  }
  // Positive control: the held event alone must update the receiving tab.
  await delayStorage(
    b,
    key,
    () => settings(a).getByText("コンパクト", { exact: true }).click(),
    () => expectGallery(b, "standard", "ink"),
  );
  await expectGallery(b, "compact", "ink");
  await settings(b).getByText("暖色", { exact: true }).click();
  await expectGallery(a, "compact", "warm");
  assert.deepEqual(JSON.parse(await read(b, key)), { density: "compact", background: "warm" });
  await delayStorage(
    b,
    key,
    () => settings(a).getByText("ゆったり", { exact: true }).click(),
    async () => {
      await expectGallery(b, "compact", "warm");
      await settings(b).getByText("明色", { exact: true }).click();
    },
  );
  assert.deepEqual(JSON.parse(await read(b, key)), { density: "spacious", background: "light" });
  await expectGallery(a, "spacious", "light");
  await expectGallery(b, "spacious", "light");
  await visit(b);
  await expectGallery(b, "spacious", "light");

  await seed(a, key, '{"density":"future","background":"light"}');
  await expectGallery(b, "standard", "light");
  await seed(a, key, "{broken");
  await expectGallery(b, "standard", "ink");
  await visit(b);
  await expectGallery(b, "standard", "ink");
  assert.equal(await read(b, key), "{broken", "visiting should not overwrite damaged data");
  await settings(b).getByText("ゆったり", { exact: true }).click();
  await expectGallery(a, "spacious", "ink");
  assert.deepEqual(JSON.parse(await read(b, key)), { density: "spacious", background: "ink" });
  await settings(a).getByRole("button", { name: "表示設定を標準に戻す" }).click();
  await expectGallery(b, "standard", "ink");
  assert.equal(await read(a, key), null);

  const favorites = "deception-world.gallery-favorites.v1";
  const card = (page) => page.locator('[data-gallery-artwork="g01"]');
  const favorite = (scope, pressed) =>
    scope.getByRole("button", { name: "001のお気に入り", exact: true, pressed });
  assert.equal(await favorite(card(a), false).count(), 1, "work 001 has a named favorite toggle");
  await delayStorage(
    b,
    favorites,
    () => favorite(card(a), false).click(),
    async () => {
      assert.equal(await favorite(card(b), false).count(), 1);
      await favorite(card(b), false).click();
    },
  );
  assert.deepEqual(JSON.parse(await read(b, favorites)), ["g09", "g01"]);
  for (const page of [a, b]) await favorite(card(page), true).waitFor({ state: "attached" });
  await favorite(card(b), true).click();
  for (const page of [a, b]) await favorite(card(page), false).waitFor({ state: "attached" });

  await card(b).locator(".gallery-work-open").click();
  const viewer = b.getByRole("dialog", { name: "001", exact: true });
  await viewer.locator(".gallery-viewer-tools > summary").press("Enter");
  for (const pressed of [false, true]) {
    await favorite(viewer, pressed).press("Space");
    await favorite(viewer, !pressed).waitFor();
    await favorite(card(a), !pressed).waitFor({ state: "attached" });
  }
  await b.keyboard.press("Escape");
  await viewer.waitFor({ state: "hidden" });
  await favorite(card(b), false).waitFor({ state: "attached" });
}

async function checkDream(a, b) {
  const key = "deception-world:dream-reader:v1";
  const button = (page, name) =>
    page.locator(".dream-reader-support").getByRole("button", { name, exact: true });
  async function visit(page) {
    await navigate(page, "/dream-chapter#dream-chapter-index");
    await page
      .locator("html:not([data-loading]) .dream-reading-entry button:enabled")
      .waitFor({ state: "attached" });
  }
  async function expectReader(page, size, spacing, bookmarked = false) {
    await page
      .locator(
        `.dream-reader[data-dream-reader-size="${size}"][data-dream-reader-spacing="${spacing}"]`,
      )
      .waitFor({ state: "attached" });
    for (const [name, pressed] of [
      ["大きく", size === "large"],
      ["ゆったり", spacing === "comfortable"],
    ]) {
      await page
        .locator(".dream-reader-support")
        .getByRole("button", { name, exact: true, pressed })
        .waitFor({ state: "attached" });
    }
    await page
      .locator(
        bookmarked
          ? '.dream-reader-bookmark a[href="#dream-case-5-paragraph-4"]'
          : ".dream-reader-bookmark-empty",
      )
      .waitFor({ state: "attached" });
  }

  for (const page of [a, b]) {
    await visit(page);
    await expectReader(page, "standard", "standard");
    assert.equal(await read(page, key), null);
  }
  const bookmark = { caseNo: "5", paragraph: 4 };
  await seed(
    b,
    key,
    JSON.stringify({ version: 1, size: "standard", spacing: "standard", bookmark }),
  );
  await visit(b);
  await expectReader(b, "standard", "standard", true);
  await expectReader(a, "standard", "standard", true);
  await button(a, "大きく").click();
  await expectReader(b, "large", "standard", true);
  await button(a, "しおりを外す").click();
  await expectReader(b, "large", "standard");
  await button(b, "ゆったり").click();
  await expectReader(a, "large", "comfortable");
  assert.deepEqual(JSON.parse(await read(b, key)), {
    version: 1,
    size: "large",
    spacing: "comfortable",
    bookmark: null,
  });
  await visit(a);
  await expectReader(a, "large", "comfortable");

  await seed(
    b,
    key,
    '{"version":1,"size":"future","spacing":"comfortable","bookmark":{"caseNo":"5","paragraph":999}}',
  );
  await expectReader(a, "standard", "comfortable");
  await seed(b, key, "{broken");
  await expectReader(a, "standard", "standard");
  await visit(a);
  await expectReader(a, "standard", "standard");
  assert.equal(await read(a, key), "{broken", "visiting should not overwrite damaged data");
  await button(a, "大きく").click();
  await expectReader(b, "large", "standard");
  assert.deepEqual(JSON.parse(await read(a, key)), {
    version: 1,
    size: "large",
    spacing: "standard",
    bookmark: null,
  });
  await a.evaluate((k) => localStorage.removeItem(k), key);
  await expectReader(b, "standard", "standard");
  assert.equal(await read(b, key), null);
}

const release = acquireVerifierLock(process.cwd());
let browser;
try {
  const executablePath =
    process.env.PW_EXECUTABLE_PATH || process.env[`PW_${engine.toUpperCase()}_EXECUTABLE`];
  browser = await (engine === "webkit" ? webkit : chromium).launch({
    executablePath,
    channel: engine === "chromium" && !executablePath ? process.env.PW_BROWSER_CHANNEL : undefined,
  });
  for (const [name, check] of Object.entries({ gallery: checkGallery, dream: checkDream })) {
    if (suite !== "both" && name !== suite) continue;
    const context = await browser.newContext({
      reducedMotion: "reduce",
      viewport: { width: 860, height: 950 },
      serviceWorkers: "block",
      storageState: { cookies: [], origins: [{ origin, localStorage: sentinels }] },
    });
    try {
      context.setDefaultTimeout(45_000);
      context.setDefaultNavigationTimeout(60_000);
      const errors = [];
      context.on("page", (page) => page.on("pageerror", (error) => errors.push(error.message)));
      await context.routeWebSocket("**/*", (socket) => socket.close());
      await context.route("**/*", (route) => {
        const request = route.request();
        const url = new URL(request.url());
        if (
          url.origin !== origin ||
          !["GET", "HEAD"].includes(request.method()) ||
          url.pathname.startsWith("/api/auth/")
        )
          return route.abort();
        // Same read-only catalogue fixtures as verify-gallery-personal.mjs.
        if (url.pathname === "/api/gallery/config")
          return route.fulfill({ json: { ready: false } });
        if (url.pathname === "/api/gallery")
          return route.fulfill({ json: { posts: [], titles: {} } });
        return route.continue();
      });
      if (name === "gallery") await context.addInitScript(installStorageDelay);
      const a = await context.newPage();
      const b = await context.newPage();
      await check(a, b);
      for (const { name: key, value } of sentinels) assert.equal(await read(b, key), value, key);
      assert.deepEqual(errors, []);
      console.log(`PASS ${name} preferences on ${engine} ${browser.version()} at ${origin}`);
    } finally {
      await context.close();
    }
  }
} finally {
  try {
    await browser?.close();
  } finally {
    release();
  }
}
