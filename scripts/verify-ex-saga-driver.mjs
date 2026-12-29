import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { browserChannel, localUrl } from "./harness/runtime.mjs";
import {
  EX_SAGA_DRIVER_STATES,
  EX_SAGA_DRIVER_STATE_ORDER,
} from "../src/components/ex-saga-driver/ex-saga-driver-data.ts";

assert.ok(process.env.BASE_URL, "BASE_URL is required");
const base = localUrl(process.env.BASE_URL);
const engine = process.env.PW_ENGINE ?? "chromium";
assert.ok(["chromium", "webkit"].includes(engine));
const paths = EX_SAGA_DRIVER_STATE_ORDER.map((id) => EX_SAGA_DRIVER_STATES[id].imageSrc);
const browser = await (engine === "webkit" ? webkit : chromium).launch({
  ...(engine === "chromium" ? { channel: browserChannel() } : {}),
  proxy: { server: "http://127.0.0.1:1", bypass: new URL(base).hostname },
});

async function checkRealmRoyalCycle(page) {
  const dossier = `${base}/riders/realm`;
  const equipment = `${base}/ex-saga-driver`;
  const finalStage = `${base}/final-stage#realm-royal`;
  await page.goto(`${dossier}#form-records`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.driverReady === true);
  const equipmentLink = page.locator('#form-records a[href="/ex-saga-driver"]');
  await equipmentLink.scrollIntoViewIfNeeded();
  await equipmentLink.press("Enter");
  await page.waitForURL(equipment);

  const coreLink = page
    .locator(".exd-core-row")
    .filter({ hasText: "Reastra Core & Legends Roulette" })
    .getByRole("link", { name: "ファイナルステージ記録" });
  await coreLink.scrollIntoViewIfNeeded();
  await coreLink.press("Enter");
  await page.waitForURL((url) => url.pathname === "/final-stage");
  assert.equal(page.url(), finalStage, "CORE-07 opens the Realm Royal record");
  await page.locator(".fst-page #realm-royal").waitFor();

  const person = page.getByRole("link", { name: "レルムの人物・能力を見る" });
  await person.scrollIntoViewIfNeeded();
  await person.press("Enter");
  await page.waitForURL(dossier);
  await page.goBack();
  await page.waitForURL(finalStage);
  await page.locator(".fst-page #realm-royal").waitFor();
  await page.goBack();
  await page.waitForURL(equipment);
  await coreLink.waitFor();
  console.log(`PASS ${engine}: Realm dossier → CORE-07 → Realm Royal → dossier and Back`);
}

try {
  // Keep the double-failure run in a fresh context. WebKit can reuse a
  // decoded plate across a reload without issuing either blocked request.
  const cases = [320, 390].flatMap((width) => [
    { width, outage: false },
    { width, outage: true },
  ]);
  for (const { width, outage } of cases) {
    const context = await browser.newContext({
      viewport: { width, height: 844 },
      hasTouch: true,
      isMobile: true,
      serviceWorkers: "block",
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    const { promise: hold, resolve: release } = Promise.withResolvers();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const requests = [];
    const unavailable = new Set(outage ? [paths[2], paths[0]] : []);
    try {
      await page.addInitScript(() => {
        document.addEventListener("deception-world:startup-ready", () => {
          window.driverReady = true;
        });
      });
      await page.routeWebSocket("**/*", (ws) => ws.close());
      await page.route("**/*", async (route) => {
        const req = route.request();
        const url = new URL(req.url());
        if (
          url.origin !== base ||
          !["GET", "HEAD"].includes(req.method()) ||
          /^\/api(?:\/|$)/i.test(url.pathname)
        )
          return route.abort();
        if (paths.includes(url.pathname) && req.resourceType() === "image") {
          requests.push(url.pathname + url.search);
          if (unavailable.has(url.pathname)) return route.abort("failed");
          if (!outage && url.pathname === paths[0] && !url.search) await hold;
          if (!outage && url.pathname === paths[1] && !url.search) return route.abort("failed");
        }
        return route.continue();
      });
      await page.goto(`${base}/ex-saga-driver`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => window.driverReady === true);
      await page.locator(".exd-hero-actions .exd-btn-primary").tap();
      await page.waitForURL((url) => url.hash === "#states");
      const tabs = page.locator(".exd-stage .exd-pill");
      const ready = async (selector, path, retry = false) =>
        page.waitForFunction(
          ({ selector, path, retry }) => {
            const img = document.querySelector(selector);
            if (
              !img?.complete ||
              !img.naturalWidth ||
              !img.currentSrc ||
              img.hasAttribute("data-exd-pending")
            )
              return false;
            const url = new URL(img.currentSrc);
            return url.pathname === path && (!retry || url.searchParams.get("retry") === "1");
          },
          { selector, path, retry },
          { timeout: 8000 },
        );
      const sides = page.locator(".exd-compare-side");
      if (outage) {
        // An upstream failure need not change navigator.onLine. A failed
        // automatic retry should stay on the correct preview, then recover
        // via the next explicit selection, without a fresh page load.
        const failedTwice = async (selector, path) => {
          await page.waitForFunction(
            ({ selector, path }) => {
              const image = document.querySelector(selector);
              return image?.complete && !image.naturalWidth &&
                image.getAttribute("src") === path + "?retry=1" &&
                image.hasAttribute("data-exd-pending");
            },
            { selector, path },
            { timeout: 8000 },
          );
          assert.deepEqual(requests.filter((p) => p.startsWith(path)), [path, path + "?retry=1"]);
          unavailable.delete(path);
        };
        const restoredOnce = async (selector, path) => {
          await ready(selector, path);
          assert.deepEqual(requests.filter((p) => p.startsWith(path)), [path, path + "?retry=1", path]);
        };
        const inspect = '.exd-stage-img[data-visible="true"]';
        await failedTwice(inspect, paths[2]);
        await tabs.nth(1).tap();
        await page.waitForSelector('.exd-stage-plate[data-exd-plate="dual-ex"][data-visible="true"]');
        await tabs.nth(2).tap();
        await restoredOnce(inspect, paths[2]);
        await page.locator(".exd-stage .exd-tool-btn").nth(1).tap();
        await failedTwice(".exd-split-img.is-left", paths[0]);
        await sides.nth(0).locator(".exd-mini-pill").first().tap();
        await restoredOnce(".exd-split-img.is-left", paths[0]);
        await ready(".exd-split-img.is-right", paths[2]);
        assert.deepEqual(errors, []);
        console.log(`PASS ${engine} ${width}px: reselection after two failed requests`);
        if (width === 390) {
          await checkRealmRoyalCycle(page);
          assert.deepEqual(errors, []);
        }
        continue;
      }
      await ready('.exd-stage-img[data-visible="true"]', paths[2]);
      assert.ok(
        !requests.some((p) => p.startsWith(paths[0]) || p.startsWith(paths[1])),
        "hidden originals requested on first Inspect",
      );
      await Promise.all([
        page.waitForRequest(new URL(paths[0], base).href, { timeout: 5000 }),
        tabs.nth(0).tap(),
      ]);
      // A request can start before WebKit paints the selected plate. Keep
      // the full response blocked until the preview alone is visible.
      await page.waitForFunction(
        () => {
          const plate = document.querySelector(
            '.exd-stage-plate[data-exd-plate="base"][data-visible="true"]',
          );
          return plate && Number(getComputedStyle(plate).opacity) >= 0.95;
        },
        null,
        { timeout: 3000 },
      );
      const preview = await page.evaluate(async () => {
        const plates = ["base", "dual-ex"].map((id) =>
          document.querySelector(`.exd-stage-plate[data-exd-plate="${id}"]`),
        );
        const bg = plates.map((plate) => getComputedStyle(plate).backgroundImage);
        const url = bg[0].match(/^url\(["']?(.*?)["']?\)$/)?.[1];
        const img = new Image();
        img.src = url ?? "";
        try {
          await img.decode();
        } catch {
          /* reported below */
        }
        const box = plates[0].getBoundingClientRect();
        return {
          bg,
          width: img.naturalWidth,
          height: img.naturalHeight,
          opacity: Number(getComputedStyle(plates[0]).opacity),
          size: [box.width, box.height],
          pending: plates[0].querySelector("img")?.hasAttribute("data-exd-pending"),
        };
      });
      assert.ok(
        preview.width > 0 &&
          preview.width < 1672 &&
          preview.height > 0 &&
          preview.height < 941 &&
          preview.bg[0] !== preview.bg[1] &&
          preview.opacity >= 0.95 &&
          preview.size.every((n) => n > 0) &&
          preview.pending,
        "pending Base needs its own visible reduced preview",
      );
      await tabs.nth(1).tap();
      await page.waitForSelector('.exd-stage-plate[data-exd-plate="dual-ex"][data-visible="true"]');
      const caption = await page.locator(".exd-plate-caption").innerText();
      await ready('.exd-stage-img[data-visible="true"]', paths[1], true);
      release();
      await ready('.exd-stage-plate[data-exd-plate="base"] img', paths[0]);
      assert.equal(await tabs.nth(1).getAttribute("aria-selected"), "true");
      assert.equal(
        await page.locator(".exd-plate-caption").innerText(),
        caption,
        "late response changed description",
      );
      assert.equal(
        await page
          .locator('.exd-stage-img[data-visible="true"]')
          .evaluate((img) => new URL(img.currentSrc).pathname),
        paths[1],
        "late response changed artwork",
      );
      await page.locator(".exd-stage .exd-tool-btn").nth(1).tap();
      await sides.nth(0).locator(".exd-mini-pill").nth(1).tap();
      await sides.nth(1).locator(".exd-mini-pill").nth(2).tap();
      await ready(".exd-split-img.is-left", paths[1], true);
      await ready(".exd-split-img.is-right", paths[2]);
      const labels = await page.locator(".exd-split-label").evaluateAll((nodes) =>
        nodes.map((el) => {
          const b = el.getBoundingClientRect();
          return {
            x: b.x,
            right: b.right,
            y: b.y,
            bottom: b.bottom,
            fits: el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1,
          };
        }),
      );
      assert.equal(labels.length, 2);
      assert.ok(
        labels.every((label) => label.fits) &&
          (labels[0].right <= labels[1].x ||
            labels[1].right <= labels[0].x ||
            labels[0].bottom <= labels[1].y ||
            labels[1].bottom <= labels[0].y),
        "long labels overlap or are clipped",
      );
      for (const el of await page
        .locator(".exd-stage .exd-pill, .exd-tool-btn, .exd-mini-pill, .exd-range-bar input")
        .all()) {
        await el.scrollIntoViewIfNeeded();
        const box = await el.boundingBox();
        assert.ok(box && box.width >= 44 && box.height >= 44, "comparison control below 44px");
      }
      const range = page.locator('.exd-range-bar input[type="range"]');
      await range.scrollIntoViewIfNeeded();
      const box = await range.boundingBox();
      await page.touchscreen.tap(box.x + 2, box.y + box.height / 2);
      const left = Number(await range.inputValue());
      await page.touchscreen.tap(box.x + box.width - 2, box.y + box.height / 2);
      assert.ok(Number(await range.inputValue()) > left, "range taps do not change value");
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        "horizontal overflow",
      );

      if (width === 390) {
        const recordLink = page.getByRole("link", { name: "ファイナルステージ記録", exact: true });
        await recordLink.tap();
        await page.waitForURL((url) => url.pathname === "/final-stage");
        assert.equal(new URL(page.url()).hash, "#realm-royal", "CORE-07 record destination");
        await page.getByRole("region", { name: "仮面ライダーレルムロイヤルの記録" }).waitFor();
        console.log(`PASS ${engine} ${width}px: CORE-07 opens the Realm Royal record`);
      }

      assert.deepEqual(errors, []);
      console.log(`PASS ${engine} ${width}px: deferred, stale, retry and comparison controls`);
    } finally {
      release();
      await context.close();
    }
  }
} finally {
  await browser.close();
}
