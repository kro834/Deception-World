// Entry and return flow for the Saga cinema route. The route curtain must own
// entry; the chapter catalogue and poster dialogs remain usable afterward.
//
//   BASE_URL=http://localhost:8189 node scripts/verify-saga-cinema-transition.mjs
//   PW_ENGINE=webkit BASE_URL=http://localhost:8189 node scripts/verify-saga-cinema-transition.mjs
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, webkit } from "playwright";
import { showMenuRow } from "./verify-menu-region.mjs";
import { localUrl } from "./harness/runtime.mjs";

const base = process.env.BASE_URL || "http://localhost:8189";
const engine = process.env.PW_ENGINE === "webkit" ? "webkit" : "chromium";
const browserType = engine === "webkit" ? webkit : chromium;
const browser = await browserType.launch(
  engine === "webkit" ? {} : { channel: process.env.PW_BROWSER_CHANNEL || "chrome" },
);
const profiles = [
  { name: "phone-390", width: 390, height: 844, isMobile: true, hasTouch: true },
  { name: "desktop-1440", width: 1440, height: 900 },
];

async function waitForRouteReady(page, pathname) {
  await page.waitForFunction(
    (target) =>
      location.pathname === target &&
      !document.documentElement.hasAttribute("data-loading") &&
      !document.querySelector(".load-gate"),
    pathname,
    { timeout: 20_000 },
  );
}

async function assertNoPostNavigationIntro(page, label) {
  // Catalogue and gallery dialogs are deliberate; the old route-entry modal/replay is not.
  const state = await page.evaluate(() => ({
    opening: Boolean(document.querySelector("#opening")),
    replay: Boolean(document.querySelector("#replay-intro")),
    openDialogs: [...document.querySelectorAll("dialog[open]")].map((dialog) => dialog.id),
  }));
  assert.equal(state.opening, false, `${label}: no opening dialog`);
  assert.equal(state.replay, false, `${label}: no replay control`);
  assert.deepEqual(state.openDialogs, [], `${label}: no modal after route arrival`);
  assert.ok(await page.locator(".saga-cinema #top").count(), `${label}: Saga hero is present`);
}

async function waitForWorld(page) {
  await waitForRouteReady(page, "/world");
  await page.locator(".site-shell").waitFor();
}

async function verifyGalleryTouchHandoff() {
  const origin = localUrl(base);
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  try {
    await page.route("**/*", (route) => {
      const request = route.request();
      return new URL(request.url()).origin === origin && ["GET", "HEAD"].includes(request.method())
        ? route.continue()
        : route.abort();
    });
    await page.goto(new URL("/saga-cinema#visuals", origin).href, { waitUntil: "domcontentloaded" });
    await page.locator("html:not([data-loading]) #open-gallery").tap();
    const gallery = page.locator("#gallery-dialog[open]");
    const picture = gallery.locator("#gallery-image");
    const selected = gallery.locator('.gallery-dots button[aria-pressed="true"]');
    await gallery.locator(".zeus-button").waitFor();
    await page.waitForFunction(() => {
      const image = document.querySelector("#gallery-dialog[open] #gallery-image");
      return image?.complete && image.naturalWidth > 0;
    });
    const url = page.url();
    const session = await page.context().newCDPSession(page);
    const touch = (type, ...touchPoints) =>
      session.send("Input.dispatchTouchEvent", { type, touchPoints });
    const point = (target, id, horizontal) =>
      target.evaluate(
        (element, { id, horizontal }) => {
          const box = element.getBoundingClientRect();
          const x = Math.round(box.left + box.width * horizontal);
          const y = Math.round(box.top + box.height / 2);
          if (!element.contains(document.elementFromPoint(x, y)))
            throw new Error("Touch target is covered: " + (element.id || element.className));
          return { id, x, y };
        },
        { id, horizontal },
      );

    for (const selector of ["#gallery-caption", ".zeus-button"]) {
      for (const liftPrimaryFirst of [false, true]) {
        const primary = await point(picture, 1, 0.65);
        const secondary = await point(gallery.locator(selector), 2, 0.5);
        const moved = { ...primary, x: primary.x - 110 };
        await touch("touchStart", primary);
        if (liftPrimaryFirst) await touch("touchMove", moved);
        const activePrimary = liftPrimaryFirst ? moved : primary;
        await touch("touchStart", activePrimary, secondary);
        // End just one contact, then finish the sequence with the other.
        await touch("touchEnd", liftPrimaryFirst ? activePrimary : secondary);
        if (!liftPrimaryFirst) await touch("touchMove", moved);
        await touch("touchEnd");
        await page.evaluate(
          () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
        );
        assert.equal(
          await selected.getAttribute("aria-label"),
          "邂逅",
          `${selector}: lifting the ${liftPrimaryFirst ? "poster" : "other"} finger first keeps the poster`,
        );
        assert.equal(page.url(), url, "multi-touch must leave the poster fragment in place");
      }
    }
    const primary = await point(picture, 1, 0.65);
    await touch("touchStart", primary);
    await touch("touchMove", { ...primary, x: primary.x - 110 });
    await touch("touchEnd");
    await gallery.getByRole("button", { name: "覚醒", exact: true, pressed: true }).waitFor();
    await gallery.getByRole("button", { name: "ギャラリーを閉じる" }).press("ArrowLeft");
    await gallery.getByRole("button", { name: "邂逅", exact: true, pressed: true }).waitFor();
    console.log("PASS Saga gallery touch handoff, fresh swipe and ArrowLeft");
  } finally {
    await page.close();
  }
}

async function verifyDirectVisit(page, label) {
  await page.goto(new URL("/saga-cinema#top", base).toString(), { waitUntil: "domcontentloaded" });
  await page.locator(".saga-cinema").waitFor();
  await waitForRouteReady(page, "/saga-cinema");
  await page.waitForTimeout(350);
  await assertNoPostNavigationIntro(page, `${label} direct visit`);

  await page.locator("#films .film-card").first().scrollIntoViewIfNeeded();
  await page.locator("#films .film-card").first().click();
  const detail = page.locator("#film-dialog");
  await detail.waitFor({ state: "visible" });
  assert.equal(await detail.getAttribute("open"), "");
  assert.equal((await detail.locator("#dialog-title").innerText()).trim(), "邂逅");
  await detail.getByRole("button", { name: "ポスターを拡大" }).click();
  const gallery = page.locator("#gallery-dialog");
  await gallery.waitFor({ state: "visible" });
  await gallery.getByRole("button", { name: "次のビジュアル" }).click();
  assert.match(await gallery.locator("#gallery-caption").innerText(), /覚醒/u);
  await gallery.getByRole("button", { name: "ギャラリーを閉じる" }).click();
  await detail.getByRole("button", { name: "作品情報を閉じる" }).click();
  await detail.waitFor({ state: "hidden" });
  assert.equal(await page.locator("dialog[open]").count(), 0);

  await page.locator(".world-return-link").click();
  await waitForWorld(page);
  assert.equal(await page.locator(".load-gate.cinema-route-curtain").count(), 0);
}

async function verifyMenuEntry(page, label, { holdChunk = false } = {}) {
  await page.goto(new URL("/world", base).toString(), { waitUntil: "domcontentloaded" });
  await waitForWorld(page);
  const trigger = page.locator(".side-panel-trigger").first();
  if (await trigger.evaluate(() => matchMedia("(pointer: coarse)").matches)) await trigger.tap();
  else await trigger.click();
  // 2026-11-23: the menu is an orbital dial; turn it to the row's region first.
  await showMenuRow(page, 'a[href="/saga-cinema#top"]');
  const link = page.locator('#site-side-panel a[href="/saga-cinema#top"]').first();
  await link.waitFor({ state: "visible" });
  const activateLink = async () => {
    if (await link.evaluate(() => matchMedia("(pointer: coarse)").matches)) await link.tap();
    else await link.click();
  };
  let releaseChunk;
  let chunkRequested = false;
  if (holdChunk) {
    const chunkGate = new Promise((resolve) => {
      releaseChunk = resolve;
    });
    const routeChunk = /saga-cinema[^/]*\.(?:js|mjs|tsx)(?:[?#].*)?$/iu;
    await page.route(routeChunk, async (route) => {
      chunkRequested = true;
      await chunkGate;
      await route.continue();
    });
    const chunkSeen = page.waitForRequest((request) => routeChunk.test(request.url()), {
      timeout: 10_000,
    });
    await activateLink();
    await chunkSeen;
  } else {
    await activateLink();
  }

  const curtain = page.locator(".load-gate.cinema-route-curtain");
  try {
    if (holdChunk) {
      await page.waitForFunction(
        () =>
          location.pathname === "/world" &&
          document.documentElement.hasAttribute("data-loading") &&
          document.querySelector(".load-gate.cinema-route-curtain.is-covering"),
        null,
        { timeout: 10_000 },
      );
      assert.equal(chunkRequested, true, `${label}: Saga route chunk is held`);
      await page.waitForTimeout(500);
      const heldState = await page.evaluate(() => ({
        path: location.pathname,
        gate: document.querySelector(".load-gate.cinema-route-curtain")?.className ?? null,
        loading: document.documentElement.hasAttribute("data-loading"),
      }));
      assert.equal(heldState.path, "/world", `${label}: old route remains until chunk release`);
      assert.equal(heldState.loading, true, `${label}: destination stays covered while loading`);
      assert.match(heldState.gate ?? "", /is-covering/u, `${label}: curtain holds before commit`);
      if (engine === "chromium") {
        await page.screenshot({
          path: join(process.env.OUTPUT_DIR || tmpdir(), `cinema-transition-${page.viewportSize().width}.png`),
        });
      }
      releaseChunk();
    } else {
      await curtain.waitFor({ state: "visible", timeout: 10_000 });
    }
  } finally {
    releaseChunk?.();
  }
  await waitForRouteReady(page, "/saga-cinema");
  await assertNoPostNavigationIntro(page, `${label} menu entry`);
  assert.equal(await page.locator("dialog[open]").count(), 0);
  console.log(
    JSON.stringify({ check: "saga-cinema-menu-entry", label, curtain: true, heldChunk: holdChunk }),
  );
}

try {
  if (engine === "chromium") await verifyGalleryTouchHandoff();
  for (const profile of profiles) {
    for (const reducedMotion of [false, true]) {
      const label = `${engine}/${profile.name}/${reducedMotion ? "reduced" : "full"}`;
      const context = await browser.newContext({
        viewport: { width: profile.width, height: profile.height },
        isMobile: profile.isMobile,
        hasTouch: profile.hasTouch,
      });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.emulateMedia({ reducedMotion: reducedMotion ? "reduce" : "no-preference" });
      await verifyMenuEntry(page, label, { holdChunk: !reducedMotion });
      await verifyDirectVisit(page, label);
      assert.deepEqual(errors, [], `${label}: page errors`);
      await context.close();
      console.log(JSON.stringify({ check: "saga-cinema-flow", label, pageErrors: 0 }));
    }
  }
} finally {
  await browser.close();
}
