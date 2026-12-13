// BASE_URL=http://127.0.0.1:8586 BROWSER=chrome|webkit node scripts/verify-dream-poster-stepping.mjs
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";
import { DREAM_POSTERS } from "../src/components/dream-chapter/dream-chapter-data.ts";
import { DREAM_PROGRAMME_PRINTS, posterImage } from "../src/lib/thumbnail-images.ts";
const origin = checkedUrl(process.env.BASE_URL ?? "http://127.0.0.1:8586");
const posterSources = (source) =>
  [
    source,
    posterImage(source).src,
    ...DREAM_PROGRAMME_PRINTS[source].variants.map((x) => x.path),
  ].filter(Boolean);
const candidates = posterSources(DREAM_POSTERS[1].src);

async function openPosters(p) {
  await p.goto(new URL("/dream-chapter", origin).href, { waitUntil: "domcontentloaded" });
  await p.waitForFunction(() => document.querySelector(".dream-screening-trigger:not(:disabled)"));
}

// The loading note and the longer retry hint share the same overlay.
async function checkPosterMessage(page, hasText) {
  const message = page.locator(".dream-poster-load-status").filter({ hasText });
  await message.waitFor({ state: "visible", timeout: 6000 });
  const hud = await message.evaluate((status) => {
    const panel = status.closest("#dream-poster-panel");
    const frame = panel.getBoundingClientRect();
    const caption = panel.querySelector("figcaption").getBoundingClientRect();
    const note = status.getBoundingClientRect();
    const arrows = Array.from(panel.querySelectorAll(".dream-poster-hud-step button"), (button) => {
      const { left, top, right, bottom, width, height } = button.getBoundingClientRect();
      return {
        target: width >= 44 && height >= 44,
        hit: button.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2)),
        clear: bottom <= note.top || top >= note.bottom || right <= note.left || left >= note.right,
      };
    });
    return {
      visible:
        note.top >= frame.top &&
        note.bottom <= caption.top &&
        note.left >= frame.left &&
        note.right <= frame.right,
      arrows,
    };
  });
  assert.ok(hud.visible, "message stays inside the poster above its caption");
  assert.equal(hud.arrows.length, 2);
  for (const arrow of hud.arrows) {
    assert.ok(arrow.target && arrow.hit, "each arrow keeps its 44px hit target");
    assert.ok(arrow.clear, "poster arrows must not overlap the poster message");
  }
}

const browser =
  process.env.BROWSER === "webkit"
    ? await webkit.launch()
    : await chromium.launch({ channel: process.env.PW_BROWSER_CHANNEL || "chrome" });
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  await p.addInitScript((paths) => {
    const original = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = async function () {
      await original.call(this);
      const gate = window.__dreamStepGate;
      if (
        gate &&
        !this.isConnected &&
        [this.src, this.currentSrc].some((src) => src && paths.includes(new URL(src).pathname))
      ) {
        gate.hits++;
        await gate.promise;
      }
    };
  }, candidates);
  const gate = () =>
    p.evaluate(() => {
      let done;
      const promise = new Promise((resolve) => {
        done = resolve;
      });
      window.__dreamStepGate = { promise, done, hits: 0 };
    });
  const held = () =>
    p.waitForFunction(() => window.__dreamStepGate?.hits > 0, undefined, { timeout: 6000 });
  const release = () =>
    p.evaluate(() => {
      window.__dreamStepGate.done();
      window.__dreamStepGate = null;
    });
  await openPosters(p);
  const outerNext = p.getByRole("button", { name: "次のポスターを表示", exact: true }),
    outerPrev = p.getByRole("button", { name: "前のポスターを表示", exact: true });
  const outerTab = (i) => p.locator(`#dream-poster-tab-${i}`);
  const selectedTab = (i) =>
    p.waitForFunction(
      (i) =>
        document.querySelector(`#dream-poster-tab-${i}`)?.getAttribute("aria-selected") ===
          "true" && document.querySelector(".dream-poster-current img")?.naturalWidth > 0,
      i,
      { timeout: 6000 },
    );
  await gate();
  await outerNext.click();
  await held();
  assert.equal(
    await outerTab(0).getAttribute("aria-selected"),
    "true",
    "retain decoded old poster",
  );
  await checkPosterMessage(p, "読み込み中");
  await outerNext.click();
  await selectedTab(2);
  await release();
  await outerTab(0).click();
  await selectedTab(0);
  await gate();
  await outerNext.click();
  await held();
  await outerPrev.click();
  await release();
  await p.waitForFunction(() => document.querySelector(".dream-poster-load-status")?.hidden);
  assert.equal(
    await outerTab(0).getAttribute("aria-selected"),
    "true",
    "Next then Previous cancels a pending advance",
  );
  await p.locator(".dream-screening-trigger").click();
  await p.locator(".dream-screening-picture img").waitFor();
  const roomIndex = () =>
    p.locator("[data-poster-index][aria-current='true']").getAttribute("data-poster-index");
  const selectedRoom = (i) =>
    p.waitForFunction(
      (i) =>
        document.querySelector(`[data-poster-index="${i}"][aria-current=true]`) &&
        document.querySelector(".dream-screening-picture img")?.naturalWidth > 0,
      i,
      { timeout: 6000 },
    );
  await gate();
  await p.keyboard.press("ArrowRight");
  await held();
  assert.equal(await roomIndex(), "0");
  await p.keyboard.press("ArrowRight");
  await selectedRoom(2);
  await release();
  await p.locator("[data-poster-index='0']").click();
  await selectedRoom(0);
  await gate();
  await p.getByRole("button", { name: "次のポスター", exact: true }).click();
  await held();
  await p.getByRole("button", { name: "前のポスター", exact: true }).click();
  await release();
  await p.waitForFunction(
    () => !document.querySelector(".dream-screening-status")?.textContent.includes("読み込み中"),
  );
  assert.equal(await roomIndex(), "0", "screening buttons reverse pending advance");
  await p.locator(".dream-screening-close").click();
  await selectedTab(0);

  // LOCK pauses the reel but must not cancel a manual step in flight.
  await gate();
  await outerNext.click();
  await held();
  const lock = p.locator(".dream-poster-lock");
  await lock.click();
  assert.equal(await outerTab(0).getAttribute("aria-selected"), "true");
  await release();
  await selectedTab(1);
  assert.equal(await lock.getAttribute("aria-pressed"), "true");
  await outerPrev.click();
  await selectedTab(0);

  // Read the strip bounds without focusing or scrolling the target into view.
  for (const [width, height, axis] of [
    [390, 844, "scrollLeft"],
    [1024, 768, "scrollTop"],
  ]) {
    await p.setViewportSize({ width, height });
    await outerPrev.click();
    await selectedTab(14);
    await p.waitForFunction(
      (axis) => {
        const tab = document.querySelector("#dream-poster-tab-14");
        const bounds = tab.getBoundingClientRect();
        const strip = tab.parentElement.getBoundingClientRect();
        return (
          tab.parentElement[axis] > 0 &&
          bounds.left >= strip.left - 1 &&
          bounds.right <= strip.right + 1 &&
          bounds.top >= strip.top - 1 &&
          bounds.bottom <= strip.bottom + 1
        );
      },
      axis,
      { timeout: 3000 },
    );
    await outerNext.click();
    await selectedTab(0);
  }
  await p.close();

  const narrow = await browser.newPage({
    viewport: { width: 320, height: 740 },
    reducedMotion: "reduce",
  });
  const failedSources = posterSources(DREAM_POSTERS[14].src);
  const failRequest = Promise.withResolvers();
  await narrow.route(
    (url) => failedSources.includes(url.pathname),
    (route) => failRequest.promise.then(() => route.abort()),
  );
  await openPosters(narrow);
  const previous = narrow.getByRole("button", { name: "前のポスターを表示", exact: true });
  await previous.scrollIntoViewIfNeeded();
  const stripLeft = () =>
    narrow.locator(".dream-poster-thumbnails").evaluate((el) => el.scrollLeft);
  const beforeFailure = await stripLeft();
  await previous.click();
  await checkPosterMessage(narrow, "読み込み中");
  assert.equal(await stripLeft(), beforeFailure, "the strip waits for 15 to decode");
  failRequest.resolve();
  await checkPosterMessage(narrow, "読み込めませんでした");
  assert.equal(await narrow.locator("#dream-poster-tab-0").getAttribute("aria-selected"), "true");
  assert.equal(await stripLeft(), beforeFailure, "a failed wrap must not move the strip to 15");
  await narrow.close();

  // RESET must repair the displayed image even when poster 1 is already selected.
  const retry = await browser.newPage({
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  const firstSources = posterSources(DREAM_POSTERS[0].src);
  const first = (url) => firstSources.includes(url.pathname);
  let blocked = false;
  await retry.route(first, (route) => {
    blocked = true;
    return route.abort();
  });
  await openPosters(retry);
  await retry.locator("#dream-poster-panel > img").scrollIntoViewIfNeeded();
  const firstImage = (loaded) =>
    retry.waitForFunction(
      (loaded) => {
        const image = document.querySelector('#dream-poster-panel[aria-busy="false"] > img');
        const status = document.querySelector(".dream-poster-load-status");
        return (
          image?.complete &&
          Boolean(image.naturalWidth) === loaded &&
          status?.hidden === loaded &&
          (loaded || status.textContent.includes("もう一度選択")) &&
          document.querySelector("#dream-poster-tab-0")?.getAttribute("aria-selected") === "true"
        );
      },
      loaded,
      { timeout: 6000 },
    );
  await firstImage(false);
  assert.ok(blocked, "the first poster actually failed");
  await retry.unroute(first);
  await retry.locator(".dream-poster-reset").click();
  await firstImage(true);
  console.log(
    JSON.stringify({
      ok: true,
      browser: browser.version(),
      checks: [
        "outer-loading-message-clear-of-arrows",
        "outer-two-next",
        "outer-next-previous",
        "room-keyboard-two-next",
        "room-buttons-next-previous",
        "exit-keeps-shown-image",
        "outer-lock-retains-pending-step",
        "outer-wrap-reveals-15-horizontal-and-vertical",
        "outer-failed-wrap-retains-strip-position",
        "outer-error-message-clear-of-arrows-320",
        "outer-reset-repairs-first-image",
      ],
    }),
  );
} finally {
  await browser.close();
}
