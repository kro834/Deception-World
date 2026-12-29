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

async function verifyEarlyGalleryTouch() {
  const origin = localUrl(base);
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 3,
    isMobile: true, hasTouch: true, reducedMotion: "reduce", serviceWorkers: "block",
  });
  let releaseBoot;
  const bootGate = new Promise((resolve) => { releaseBoot = resolve; });
  const heldScripts = new Set();
  try {
    await page.route("**/*", async (route) => {
      const request = route.request();
      if (new URL(request.url()).origin !== origin || !["GET", "HEAD"].includes(request.method()))
        return route.abort();
      // Hold the page's actual client scripts, not a filename/hash baked into
      // the test. The HTML, CSS and inline initial-landing guard still run.
      if (request.resourceType() === "script") {
        heldScripts.add(request.url());
        await bootGate;
      }
      return route.continue();
    });
    await page.goto(new URL("/saga-cinema#visuals", origin).href, { waitUntil: "commit" });
    const button = page.locator("#open-gallery");
    await button.waitFor();
    await page.waitForFunction(() => typeof window.__dwTakeInitialHashScroll === "function" &&
      document.readyState !== "loading");
    const bootstrap = await page.evaluate(() => [...document.scripts]
      .find((script) => script.type === "module" && script.src && new URL(script.src).origin === location.origin)?.src);
    assert.ok(bootstrap && heldScripts.has(bootstrap), "the page's actual bootstrap request is held");
    assert.equal(await page.locator("html[data-press-ready]").count(), 0, "the reader presses before hydration");
    await button.scrollIntoViewIfNeeded();
    await page.waitForFunction(() => {
      const button = document.getElementById("open-gallery");
      const box = button?.getBoundingClientRect();
      return box && button.contains(document.elementFromPoint(
        Math.round(box.left + box.width / 2), Math.round(box.top + box.height / 2),
      ));
    }, null, { polling: 16 });
    const point = await button.evaluate((element) => {
      const box = element.getBoundingClientRect();
      return { id: 1, x: Math.round(box.left + box.width / 2), y: Math.round(box.top + box.height / 2) };
    });
    const startY = await page.evaluate(() => scrollY);
    const session = await page.context().newCDPSession(page);
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
    releaseBoot();
    await page.locator("html[data-press-ready]").waitFor({ timeout: 20_000 });
    const held = await page.evaluate(({ x, y }) => ({
      scroll: scrollY,
      hit: document.getElementById("open-gallery")?.contains(document.elementFromPoint(x, y)),
    }), point);
    // Finish the trusted press, then verify its real selection; never select a
    // poster by script to make the subsequent multi-touch test green.
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    assert.ok(Math.abs(held.scroll - startY) <= 2 && held.hit,
      `the landing must not move the held gallery control: ${startY} -> ${held.scroll}`);
    await page.locator('#gallery-dialog[open] .gallery-dots button[aria-label="邂逅"][aria-pressed="true"]').waitFor();
    await page.waitForURL(new URL("/saga-cinema#poster-kaiko", origin).href);
    console.log("PASS Saga gallery preserves an early touch across hydration");
  } finally {
    releaseBoot();
    await page.close();
  }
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
    // Programmatic locator scrolling is not a reader gesture. Wait out the
    // direct fragment's arrival hold before exercising the touch handoff.
    await page.locator("html[data-press-ready]:not([data-loading], [data-route-scroll-settling]) #open-gallery").tap();
    const gallery = page.locator("#gallery-dialog[open]");
    const picture = gallery.locator("#gallery-image");
    const selected = gallery.locator('.gallery-dots button[aria-pressed="true"]');
    await gallery.locator(".zeus-button").waitFor();
    await page.waitForFunction(() => {
      const image = document.querySelector("#gallery-dialog[open] #gallery-image");
      return image?.complete && image.naturalWidth > 0;
    });
    assert.equal(await selected.getAttribute("aria-label"), "邂逅", "gallery starts on the first poster before touch input");
    await page.waitForURL(new URL("/saga-cinema#poster-kaiko", origin).href);
    const url = page.url();
    await page.evaluate(() => {
      window.__sagaTouchHandoff = [];
      for (const type of ["touchstart", "touchend"]) window.addEventListener(type, (event) => {
        window.__sagaTouchHandoff.push({
          type,
          active: Array.from(event.touches, (touch) => touch.identifier),
          changed: Array.from(event.changedTouches, (touch) => touch.identifier),
        });
      }, { capture: true, passive: true });
    });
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
        await page.evaluate(() => { window.__sagaTouchHandoff.length = 0; });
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
        const contacts = await page.evaluate(() => window.__sagaTouchHandoff);
        assert.ok(contacts.some(({ type, active }) => type === "touchstart" && active.includes(1) && active.includes(2)),
          `${selector}: the browser delivered both contacts`);
        assert.ok(contacts.some(({ type, active, changed }) => type === "touchend" && active.length === 1 &&
          active[0] === (liftPrimaryFirst ? 2 : 1) && changed.includes(liftPrimaryFirst ? 1 : 2)),
          `${selector}: the browser delivered the intended first release`);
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
  if (engine === "chromium") {
    await verifyEarlyGalleryTouch();
    await verifyGalleryTouchHandoff();
  }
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
