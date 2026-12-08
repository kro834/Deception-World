// BASE_URL=http://127.0.0.1:8586 PW_BROWSER_EXECUTABLE=/path/to/chromium node scripts/verify-world-map-startup.mjs
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";

const base = checkedUrl(process.env.BASE_URL ?? "http://127.0.0.1:8586");
const origin = new URL(base).origin;
const useWebKit = process.env.BROWSER === "webkit";
const browser = useWebKit
  ? await webkit.launch()
  : await chromium.launch({
      ...(process.env.PW_BROWSER_EXECUTABLE
        ? { executablePath: process.env.PW_BROWSER_EXECUTABLE }
        : { channel: process.env.PW_BROWSER_CHANNEL ?? "chrome" }),
      args:
        process.env.PW_SOFTWARE_RENDER === "1"
          ? ["--disable-gpu", "--renderer-process-limit=2"]
          : [],
    });

const clientScripts = Promise.withResolvers();
let heldScripts = 0;
let released = false;
const resumeScripts = () => {
  released = true;
  clientScripts.resolve();
};

try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    ...(useWebKit ? {} : { isMobile: true }),
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  page.setDefaultTimeout(25000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.context().route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin || !["GET", "HEAD"].includes(request.method())) return route.abort();
    if (!released && /\.m?js$/.test(url.pathname)) {
      heldScripts += 1;
      await clientScripts.promise;
    }
    return route.continue();
  });

  const start = new URL("/world-map", base);
  start.searchParams.set("source", "/riders/cipher");
  start.searchParams.set("q", "リュシアン");
  start.searchParams.set("kind", "person");
  await page.goto(start.href, { waitUntil: "commit" });
  const displayModes = page.getByRole("group", { name: "表示形式", exact: true });
  const map = displayModes.getByRole("button", { name: "関係図", exact: true });
  const list = displayModes.getByRole("button", { name: "接続一覧", exact: true });
  const timeline = displayModes.getByRole("button", { name: "正史時系列", exact: true });
  await list.waitFor();
  assert.ok(heldScripts > 0 && !released, "external app scripts must still be waiting");
  await map.tap();
  assert.equal(page.url(), start.href, "the current view must not cause a fresh visit");

  const opening = page.waitForURL((url) => url.searchParams.get("view") === "list", {
    waitUntil: "commit",
  });
  await Promise.all([opening, list.tap()]);
  assert.ok(!released, "one real touch must navigate before the app scripts are released");
  assert.deepEqual(Object.fromEntries(new URL(page.url()).searchParams), {
    q: "リュシアン",
    kind: "person",
    node: "dossier:cipher",
    view: "list",
  });
  resumeScripts();
  await page.locator('.wm-workspace[data-view="list"] .wm-index').waitFor();
  const cipher = page.locator(".wm-index-grid button").filter({ hasText: /サイファー/ });
  await cipher.waitFor();
  assert.equal(await page.locator(".wm-index-grid button").count(), 1);
  assert.equal(await cipher.getAttribute("aria-pressed"), "true");
  await page.locator('#wm-selected-record a[href="/riders/cipher"]').waitFor();

  // Observe a genuinely hydrated control before testing the client path.
  await page.evaluate(() => {
    window.__worldMapTestPage = true;
  });
  await page.waitForFunction(() => {
    const button = document.querySelector('.wm-display-mode button[value="timeline"]');
    return button && Object.keys(button).some((key) => key.startsWith("__reactProps$"));
  });
  await timeline.press("Space");
  await page.locator('.wm-workspace[data-view="timeline"]').waitFor();
  assert.equal(await page.evaluate(() => window.__worldMapTestPage), true, "no full page reload");
  assert.equal(new URL(page.url()).searchParams.get("q"), "リュシアン");
  const visited = page.url();
  await timeline.press("Enter");
  assert.equal(page.url(), visited, "reselection must not add a history entry");

  await page.goBack();
  await page.locator('.wm-workspace[data-view="list"]').waitFor();
  assert.equal(await list.getAttribute("aria-pressed"), "true");
  await page.goForward();
  await page.locator('.wm-workspace[data-view="timeline"]').waitFor();
  assert.equal(await timeline.getAttribute("aria-pressed"), "true");
  await map.press("Enter");
  await page.locator('.wm-workspace[data-view="map"]').waitFor();
  assert.equal(new URL(page.url()).searchParams.get("view"), null);
  assert.deepEqual(errors, []);
  console.log("PASS World Map: first touch before hydration, Cipher, Space/Enter and Back/Forward");
} finally {
  resumeScripts();
  await browser.close();
}
