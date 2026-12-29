// Standalone opening-control browser regression. Run against a built preview or
// dev server with BASE_URL=http://localhost:8080 and PW_ENGINE=chrome|webkit.
// OUTPUT_DIR defaults to output/playwright/opening-controls.
// Emulated browser sizes do not constitute physical iPad Safari verification.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, webkit } from "playwright";
import { browserChannel } from "./harness/runtime.mjs";

const base = process.env.BASE_URL || "http://localhost:8080";
const requestedEngine = (process.env.PW_ENGINE || "chrome").toLowerCase();
assert.ok(
  ["chrome", "chromium", "webkit"].includes(requestedEngine),
  `PW_ENGINE must be chrome or webkit, got ${requestedEngine}`,
);
const engine = requestedEngine === "webkit" ? "webkit" : browserChannel();
const browserType = engine === "webkit" ? webkit : chromium;
const outputDir =
  process.env.OUTPUT_DIR || resolve(dirnameOfScript(), "../output/playwright/opening-controls");
mkdirSync(outputDir, { recursive: true });
const browser = await browserType.launch(engine === "webkit" ? {} : { channel: engine });

const profiles = [
  { name: "320x568", viewport: { width: 320, height: 568 } },
  { name: "320x844", viewport: { width: 320, height: 844 } },
  { name: "568x320", viewport: { width: 568, height: 320 } },
  { name: "667x375", viewport: { width: 667, height: 375 } },
];

function dirnameOfScript() {
  return fileURLToPath(new URL(".", import.meta.url));
}

const home = new URL("/?opening=1", base).href;
const enterName = "ENTER THE WORLD（ディセプションワールドへ入る）";

function collectErrors(page, errors, diagnostics) {
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const text = message.text();
    if (/Viewport argument key ["']interactive-widget["'] not recognized and ignored\./.test(text)) {
      diagnostics.push(text);
    } else {
      errors.push(`console: ${text}`);
    }
  });
}

async function expectFocus(page, selector, label) {
  await page.waitForFunction(
    (target) => document.activeElement?.matches(target),
    selector,
    { timeout: 2000 },
  );
  assert.equal(
    await page.evaluate((target) => document.activeElement?.matches(target), selector),
    true,
    label,
  );
}

async function checkWorkIndex(page, profileName) {
  const link = page.getByRole("link", { name: "作品を選ぶ", exact: true });
  const state = await link.evaluate((element) => {
    const { left, top, right, bottom, width, height } = element.getBoundingClientRect();
    const center = document.elementFromPoint(left + width / 2, top + height / 2);
    const visibleButtons = document.querySelectorAll(
      ".cine-stage button:not(:disabled):not([hidden])",
    );
    const overlapsButton = [...visibleButtons].some((button) => {
      const box = button.getBoundingClientRect();
      return (
        box.width > 0 && box.height > 0 &&
        left < box.right && top < box.bottom && right > box.left && bottom > box.top
      );
    });
    return {
      width,
      height,
      withinViewport: left >= 0 && top >= 0 && right <= innerWidth && bottom <= innerHeight,
      receivesTap: element.contains(center),
      overlapsButton,
    };
  });
  assert.ok(
    state.width >= 44 && state.height >= 44,
    `${profileName}: work link target ${JSON.stringify(state)}`,
  );
  assert.ok(
    state.withinViewport && state.receivesTap,
    `${profileName}: the work link is reachable on the first screen`,
  );
  assert.equal(
    state.overlapsButton,
    false,
    `${profileName}: the work link clears the title controls`,
  );
}

async function checkWorkIndexReturn() {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  try {
    await page.goto(new URL("/?opening=1", base).href, { waitUntil: "domcontentloaded" });
    await page.locator(".cine-stage.is-playing").waitFor();
    const index = page.getByRole("link", { name: "作品を選ぶ", exact: true });
    assert.equal(await index.evaluate((link) => document.activeElement === link), false);
    await index.press("Enter");
    await page.locator(".command-deck").waitFor();
    await page.goBack();
    await expectFocus(page, ".cine-work-index", "Back returns focus to the work selector");
    await page.goForward();
    await page.locator(".command-deck").waitFor();
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator(".command-deck").waitFor();
    await page.goBack();
    await expectFocus(page, ".cine-work-index", "Back after reloading works returns focus to the selector");
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator(".cine-stage.is-playing").waitFor();
    assert.equal(await index.evaluate((link) => document.activeElement === link), false);
    await index.press("Enter");
    await page.locator(".command-deck-replay").press("Enter");
    await page.locator(".cine-stage.is-playing").waitFor();
    assert.equal(await index.evaluate((link) => document.activeElement === link), false);
    await index.press("Enter");
    await page.locator(".command-deck").waitFor();
    await page.goBack();
    await expectFocus(page, ".cine-work-index", "Back from a second index restores its own selector");
    await page.goBack();
    await page.locator(".command-deck").waitFor();
    await page.goForward();
    await page.locator(".cine-stage").waitFor();
    assert.equal(await index.evaluate((link) => document.activeElement === link), false);
    await page.goBack();
    await page.locator(".command-deck").waitFor();
    await page.goBack();
    await page.locator(".cine-stage").waitFor();
    // 1582fa16: only the newest departure retains its return-focus marker so
    // superseded entries do not leave stale markers in memory or sessionStorage.
    assert.equal(
      await index.evaluate((link) => document.activeElement === link),
      false,
      "superseded title drops its stale return focus",
    );
    console.log(
      JSON.stringify({
        engine,
        workIndexFocus: "fresh entry, Back, reload and newest-departure return focus passed",
      }),
    );
  } finally {
    await context.close();
  }
}

async function checkShortcuts(page, profile) {
  const nav = page.locator(".cine-work-shortcuts");
  const sideShelf = profile.viewport.width >= 568 &&
    profile.viewport.width > profile.viewport.height && profile.viewport.height <= 560;
  await nav.waitFor({ state: "visible" });
  const state = await nav.evaluate(async (element, side) => {
    const images = [...element.querySelectorAll("img")];
    await Promise.all(images.map((image) => image.decode()));
    const rect = element.getBoundingClientRect();
    const title = document.querySelector(".cine-title-lockup").getBoundingClientRect();
    const caption = document.querySelector(".cine-title-caption").getBoundingClientRect();
    const entry = document.querySelector(".cine-btn-primary").getBoundingClientRect();
    const links = [...element.querySelectorAll("a")].map((link) => {
      const box = link.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      const title = link.querySelector(".cine-work-shortcut-title");
      const art = link.querySelector(".cine-work-shortcut-art") ?? link.querySelector("img");
      const titleBox = title.getBoundingClientRect();
      const artBox = art.getBoundingClientRect();
      return {
        path: link.pathname,
        target: box.width >= 44 && box.height >= 44 && link.contains(hit),
        titleSize: parseFloat(getComputedStyle(title).fontSize),
        artworkClearOfTitle: artBox.bottom <= titleBox.top + 0.5 && artBox.height >= 40,
        fitsTitle: titleBox.left >= box.left && titleBox.right <= box.right &&
          titleBox.height <= parseFloat(getComputedStyle(title).lineHeight) + 1,
        statusSize: parseFloat(getComputedStyle(link.querySelector(".screening-ended-badge") ?? title).fontSize),
      };
    });
    return {
      links,
      titleGap: side ? rect.left - Math.max(title.right, caption.right) :
        rect.top - Math.max(title.bottom, caption.bottom),
      entryGap: side ? rect.left - entry.right : entry.top - rect.bottom,
      withinViewport: rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight,
    };
  }, sideShelf);
  const detail = `${profile.name}: ${JSON.stringify(state)}`;
  assert.deepEqual(state.links.map(({ path }) => path), ["/dream-chapter", "/final-stage"], detail);
  assert.ok(state.withinViewport && state.titleGap >= 4 && state.entryGap >= 4, detail);
  assert.ok(state.links.every((link) => link.target && link.titleSize >= 14 && link.statusSize >= 12), detail);
  assert.ok(state.links.every((link) => link.artworkClearOfTitle && link.fitsTitle), detail);
  return { titleGap: state.titleGap, entryGap: state.entryGap };
}

async function checkPlayingGeometry(page, profileName) {
  // Measure again after the toolbar's first paint has settled.
  await page.waitForFunction(
    () => {
      const gap = () =>
        document.querySelector(".cine-btn-primary").getBoundingClientRect().top -
        document.querySelector(".cine-skip").getBoundingClientRect().bottom;
      const now = performance.now();
      const last = window.__openingGap;
      if (!last || now - last.t >= 200) {
        const settled = last && Math.abs(gap() - last.gap) < 0.5;
        window.__openingGap = { t: now, gap: gap() };
        return Boolean(settled);
      }
      return false;
    },
    null,
    { polling: 50, timeout: 5000 },
  );
  const geometry = await page.evaluate(() => {
    const rect = (selector) => {
      const element = document.querySelector(selector);
      if (!element) throw new Error(`Missing ${selector}`);
      const { x, y, top, right, bottom, left, width, height } = element.getBoundingClientRect();
      return { x, y, top, right, bottom, left, width, height };
    };
    return {
      skip: rect(".cine-skip"),
      works: rect(".cine-work-index"),
      progress: rect(".cine-progress"),
      progressMarkerCount: document.querySelector(".cine-progress").childElementCount,
      entry: rect(".cine-btn-primary"),
      viewport: { width: innerWidth, height: innerHeight },
      scrollWidth: document.documentElement.scrollWidth,
    };
  });
  const gap = geometry.entry.top - geometry.skip.bottom;
  assert.ok(
    geometry.skip.left >= 0 && geometry.skip.right <= geometry.viewport.width,
    `${profileName}: SKIP is inside viewport (${JSON.stringify(geometry.skip)})`,
  );
  assert.ok(
    geometry.skip.top >= 0 && geometry.skip.bottom <= geometry.viewport.height,
    `${profileName}: SKIP is vertically inside viewport (${JSON.stringify(geometry.skip)})`,
  );
  const { progress, skip, works } = geometry;
  assert.ok(
    skip.width >= 44 && skip.height >= 44 && Math.abs(skip.top - works.top) <= 1,
    `${profileName}: the two toolbar targets share a row (${JSON.stringify({ skip, works })})`,
  );
  assert.ok(
    progress.width >= 44 && geometry.progressMarkerCount === 1 &&
      progress.top - Math.max(skip.bottom, works.bottom) >= 1,
    `${profileName}: one progress rule clears the toolbar targets`,
  );
  assert.ok(
    gap >= 11.5,
    `${profileName}: SKIP to planned ENTER gap is ${gap.toFixed(2)}px, expected 12px`,
  );
  assert.ok(
    geometry.scrollWidth <= geometry.viewport.width + 1,
    `${profileName}: page overflows horizontally (${geometry.scrollWidth}px > ${geometry.viewport.width}px)`,
  );
  return { gap, skip: geometry.skip, entry: geometry.entry };
}

async function checkActionRow(page, profileName, reducedMotion = false) {
  // Speech input should be able to address the primary button by the words on screen.
  // Keep the Japanese destination in its name as well.
  const primary = page.locator(".cine-btn-primary");
  const visible = (await primary.innerText()).trim();
  assert.equal(visible, "ENTER THE WORLD", profileName);
  assert.equal(await primary.and(page.getByRole("button", {
    name: `${visible}（ディセプションワールドへ入る）`, exact: true,
  })).count(), 1, `${profileName}: visible entry label is part of its accessible name`);
  const data = await page.locator(".cine-replay-slot").evaluate((row) => {
    const enter = row.querySelector(".cine-btn-primary");
    const replay = row.querySelector(".cine-btn-secondary");
    const entry = enter.getBoundingClientRect();
    const label = enter.querySelector("span").getBoundingClientRect();
    const again = replay.getBoundingClientRect();
    return {
      fitsLabel: label.left >= entry.left + 6 && label.right <= entry.right - 6,
      entryHeight: entry.height,
      replayHeight: again.height,
      sameRow: Math.abs(entry.top - again.top) <= 1 && again.left >= entry.right + 4,
      withinViewport: entry.left >= 0 && entry.bottom <= innerHeight &&
        (again.height === 0 || (again.right <= innerWidth && again.bottom <= innerHeight)),
    };
  });
  const detail = `${profileName}: ${JSON.stringify(data)}`;
  assert.ok(data.fitsLabel && data.withinViewport && data.entryHeight >= 44, detail);
  if (reducedMotion) assert.equal(data.replayHeight, 0, detail);
  else assert.ok(data.sameRow && data.replayHeight >= 44, detail);
}

async function waitForWorld(page) {
  await page.waitForURL((url) => url.pathname === "/world", { timeout: 15000 });
}

async function checkRejectedAutoplay(input, decodeWhileBlocked = false) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: input === "touch",
    serviceWorkers: "block",
  });
  try {
    await context.addInitScript(() => {
      const play = HTMLMediaElement.prototype.play;
      const attempts = (window.__openingAutoplayAttempts = []);
      let replayInput;
      // Model a policy that accepts play() only inside the trusted replay event.
      window.addEventListener(
        "click",
        (event) => {
          if (event.isTrusted && event.target.closest?.(".cine-btn-secondary")) replayInput = event;
        },
        true,
      );
      window.addEventListener(
        "keydown",
        (event) => {
          if (event.isTrusted && event.key.toLowerCase() === "r") replayInput = event;
        },
        true,
      );
      HTMLMediaElement.prototype.play = function () {
        if (!this.matches(".cine-atmosphere")) return play.call(this);
        const direct = Boolean(replayInput && replayInput.eventPhase !== Event.NONE);
        attempts.push(direct);
        return direct || window.__allowOrdinaryAtmosphere
          ? play.call(this)
          : Promise.reject(new DOMException("Autoplay blocked by the test policy", "NotAllowedError"));
      };
    });

    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(home, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__openingAutoplayAttempts.length > 0);
    const video = page.locator(".cine-atmosphere");
    assert.equal(
      await video.evaluate((element) => element.paused && element.currentTime === 0),
      true,
      "a denied opening stays on its poster",
    );
    assert.equal(await video.getAttribute("poster"), "/atmosphere-poster.jpg");
    assert.equal(await video.getAttribute("src"), "/atmosphere.mp4");

    if (decodeWhileBlocked) {
      // Exercise the overlap with the pending-denial path without depending
      // on decoder timing; native decode failure is tested separately below.
      await video.evaluate((element) => {
        window.__failedOpeningElement = element;
        Object.defineProperty(element, "error", {
          configurable: true,
          value: { code: MediaError.MEDIA_ERR_DECODE },
        });
        element.dispatchEvent(new Event("error"));
        delete element.error;
        window.__allowOrdinaryAtmosphere = true;
      });
      assert.equal(await video.getAttribute("src"), null);
    }

    const enter = page.locator(".cine-btn-primary");
    const ready = page.locator('.cine-stage[data-opening-entry="ready"]');
    assert.equal(await enter.isEnabled(), false, "blocked playback leaves the title playing");
    await page.keyboard.press("Escape");
    await ready.waitFor();
    assert.equal(await enter.isEnabled(), true, "skip still settles a blocked opening");
    if (input === "touch") {
      // Clear the intended SKIP-to-replay double-tap guard.
      await page.waitForTimeout(650);
      await page.getByRole("button", { name: "もう一度" }).tap();
    } else {
      await page.keyboard.press("r");
    }

    await page.locator(".cine-stage.is-playing").waitFor();
    await page.waitForFunction(() => window.__openingAutoplayAttempts.length >= 2);
    assert.deepEqual(
      await page.evaluate(() => window.__openingAutoplayAttempts),
      [false, !decodeWhileBlocked],
      `${input}: a denial retries directly but a failed decoder starts a new delayed take`,
    );
    await page.waitForFunction(() => {
      const element = document.querySelector(".cine-atmosphere");
      return !element.paused && element.currentTime > 1;
    });

    await page.keyboard.press("Escape");
    await ready.waitFor();
    assert.equal(await video.evaluate((element) => element.paused), true);
    assert.equal(await enter.isEnabled(), true);
    assert.deepEqual(
      await page.evaluate(() => window.__openingAutoplayAttempts),
      [false, !decodeWhileBlocked],
    );
    if (decodeWhileBlocked) {
      assert.equal(await video.evaluate((element) => element !== window.__failedOpeningElement), true);
    } else {
      await video.evaluate((element) => {
        window.__recoveredOpeningElement = element;
        window.__allowOrdinaryAtmosphere = true;
      });
      if (input === "touch") {
        await page.waitForTimeout(650);
        await page.getByRole("button", { name: "もう一度" }).tap();
      } else {
        await page.keyboard.press("r");
      }
      await page.locator(".cine-stage.is-playing").waitFor();
      await page.waitForFunction(() => window.__openingAutoplayAttempts.length >= 3);
      assert.deepEqual(
        await page.evaluate(() => window.__openingAutoplayAttempts),
        [false, true, false],
        "a successful recovery does not keep the next replay in the direct denial path",
      );
      assert.equal(await video.evaluate((element) => element !== window.__recoveredOpeningElement), true);
      await page.keyboard.press("Escape");
      await ready.waitFor();
    }
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ engine, input, openingAutoplayRecovery: "passed" }));
  } finally {
    await context.close();
  }
}

async function checkNormalControls(profile) {
  const context = await browser.newContext({ viewport: profile.viewport, hasTouch: true });
  const page = await context.newPage();
  const errors = [];
  const diagnostics = [];
  collectErrors(page, errors, diagnostics);
  try {
    await page.goto(home, { waitUntil: "domcontentloaded" });
    await page.locator(".cine-stage.is-playing").waitFor({ timeout: 10000 });
    await checkWorkIndex(page, profile.name);
    assert.equal(await page.locator(".cine-work-shortcuts img").count(), 0);
    const geometry = await checkPlayingGeometry(page, profile.name);
    await page.locator(".cine-logo-core").evaluate((logo) => logo.decode());
    await page.waitForFunction(
      () => Number(getComputedStyle(document.querySelector(".cine-logo-wrap")).opacity) >= 0.98,
      null,
      { timeout: 3000 },
    );
    await page.screenshot({ path: join(outputDir, `${engine}-${profile.name}-playing.png`) });

    await page.keyboard.press("Escape");
    await page.locator(".cine-stage.is-complete").waitFor({ timeout: 3000 });
    await expectFocus(page, ".cine-btn-primary", `${profile.name}: Escape moves focus to ENTER`);
    await checkWorkIndex(page, profile.name);
    await checkShortcuts(page, profile);

    await page.waitForTimeout(750);
    await checkActionRow(page, profile.name);
    await page.screenshot({ path: join(outputDir, `${engine}-${profile.name}-settled.png`) });
    await page.keyboard.press("r");
    await page.locator(".cine-stage.is-playing").waitFor({ timeout: 3000 });
    await expectFocus(page, ".cine-skip", `${profile.name}: R replay moves focus to SKIP`);

    await page.keyboard.press("Escape");
    await page.locator(".cine-stage.is-complete").waitFor({ timeout: 3000 });
    await expectFocus(page, ".cine-btn-primary", `${profile.name}: second Escape restores ENTER focus`);
    await page.keyboard.press("Enter");
    await waitForWorld(page);

    assert.deepEqual(errors, [], `${profile.name}: browser console errors`);
    console.log(
      JSON.stringify({ engine, viewport: profile.name, gap: geometry.gap, keyboard: "passed", diagnostics }),
    );
  } finally {
    await context.close();
  }
}

async function checkReducedMotion(profile) {
  const context = await browser.newContext({
    viewport: profile.viewport,
    hasTouch: true,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  const errors = [];
  const diagnostics = [];
  collectErrors(page, errors, diagnostics);
  try {
    await page.goto(home);
    await page.locator('.cine-stage[data-opening-entry="ready"]').waitFor({ timeout: 5000 });
    await checkWorkIndex(page, profile.name);
    const enter = page.getByRole("button", { name: enterName, exact: true });
    await enter.waitFor({ state: "visible" });
    const shelf = await checkShortcuts(page, profile);
    await checkActionRow(page, profile.name, true);
    await page.keyboard.press("r");
    assert.equal(await page.locator(".cine-stage.is-complete").count(), 1);
    assert.equal(await enter.isEnabled(), true, `${profile.name}: reduced-motion entry is enabled`);
    assert.equal(
      await page.locator(".cine-stage").evaluate((stage) => stage.classList.contains("is-complete")),
      true,
      `${profile.name}: reduced motion settles the title directly`,
    );
    await page.screenshot({ path: join(outputDir, `${engine}-${profile.name}-reduced.png`) });

    await enter.focus();
    await page.keyboard.press("Enter");
    await waitForWorld(page);
    assert.deepEqual(errors, [], `${profile.name}: reduced-motion browser console errors`);
    console.log(JSON.stringify({ engine, viewport: profile.name, reducedMotion: "entry ready", shelf, diagnostics }));
  } finally {
    await context.close();
  }
}

async function checkShortcutDestinations() {
  const profiles = [
    { name: "390x844", viewport: { width: 390, height: 844 }, to: "/dream-chapter" },
    { name: "700x700", viewport: { width: 700, height: 700 }, to: "/final-stage" },
    { name: "1024x768", viewport: { width: 1024, height: 768 }, to: "/dream-chapter" },
    { name: "1440x900", viewport: { width: 1440, height: 900 }, to: "/final-stage" },
  ];
  for (const profile of profiles) {
    const context = await browser.newContext({ viewport: profile.viewport, reducedMotion: "reduce" });
    const page = await context.newPage();
    try {
      await page.goto(home);
      await checkWorkIndex(page, profile.name);
      const shelf = await checkShortcuts(page, profile);
      await page.screenshot({ path: join(outputDir, `${engine}-${profile.name}-works.png`) });
      await page.locator(`.cine-work-shortcuts a[href="${profile.to}"]`).click();
      await page.waitForURL((url) => url.pathname === profile.to, { timeout: 15000 });
      console.log(JSON.stringify({ engine, viewport: profile.name, shelf, opened: profile.to }));
    } finally {
      await context.close();
    }
  }
}

async function checkAtmosphereDecodeFallback() {
  const context = await browser.newContext({
    viewport: { width: 760, height: 640 },
    reducedMotion: "no-preference",
  });
  try {
    const page = await context.newPage();
    const film = await readFile(new URL("../public/atmosphere.mp4", import.meta.url));
    // Keep the header and first samples so Chromium starts playback before
    // reporting a native decode error. Replay gets the intact clip.
    await page.route(
      "**/atmosphere.mp4",
      (route) => route.fulfill({
        contentType: "video/mp4",
        headers: { "cache-control": "no-store" },
        body: film.subarray(0, 80_000),
      }),
      { times: 1 },
    );
    await page.addInitScript(() => {
      document.addEventListener("error", ({ target }) => {
        if (
          target instanceof HTMLVideoElement &&
          target.matches(".cine-atmosphere") &&
          target.error?.code === MediaError.MEDIA_ERR_DECODE
        ) {
          window.__atmosphereDecodeFailureTime = target.currentTime;
        }
      }, true);
    });

    await page.goto(home, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__atmosphereDecodeFailureTime > 0);
    const video = page.locator(".cine-atmosphere");
    assert.deepEqual(
      await video.evaluate((element) => ({
        source: element.getAttribute("src"),
        poster: element.getAttribute("poster"),
        ready: element.readyState !== HTMLMediaElement.HAVE_NOTHING,
      })),
      { source: null, poster: "/atmosphere-poster.jpg", ready: false },
      "a mid-playback decode error restores the original atmosphere poster",
    );
    await page.locator(".cine-stage.is-playing").evaluate(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    assert.equal(await video.getAttribute("src"), null, "resuming never restarts the failed take");

    await page.keyboard.press("Escape");
    await page.locator(".cine-stage.is-complete").waitFor();
    await page.getByRole("button", { name: "もう一度", exact: true }).press("Enter");
    await page.locator(".cine-stage.is-playing").waitFor();
    await page.waitForFunction(() => {
      const element = document.querySelector(".cine-atmosphere");
      return element?.currentTime > 0 && element.error === null;
    });
    console.log(JSON.stringify({ engine, atmosphereDecodeFallback: "poster, resume and replay passed" }));
  } finally {
    await context.close();
  }
}

try {
  for (const input of ["touch", "keyboard"]) await checkRejectedAutoplay(input);
  await checkRejectedAutoplay("keyboard", true);
  if (engine !== "webkit") await checkAtmosphereDecodeFallback();
  await checkWorkIndexReturn();
  for (const profile of profiles) {
    await checkNormalControls(profile);
    await checkReducedMotion(profile);
  }
  await checkShortcutDestinations();
} finally {
  await browser.close();
}
