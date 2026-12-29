// Production-build regression for the initial dashboard, replay and shared menu.
// Browser device profiles are not a substitute for physical iPad verification.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { chromium, webkit } from "playwright";
import { openCommandDeck } from "./verify-menu-region.mjs";
import { LATEST_PUBLISHED_EPISODE } from "../src/lib/episode-route-meta.ts";
import { SWEET_WAR_LOGO, SWEET_WAR_SRCSET, SWEET_WAR_STATUS, SWEET_WAR_TITLE } from "../src/lib/sweet-war.ts";

const base = process.env.BASE_URL || "http://127.0.0.1:8301";
const output = process.env.DECK_SHOTS_DIR || "output/playwright/command-deck";
const engines = (process.env.DECK_ENGINES || "chromium,webkit").split(",");
const results = [];
await mkdir(output, { recursive: true });

const works = {
  world: ["/world", ["story", "riders", "manager-archive"]],
  dream: ["/dream-chapter", ["cases", "characters", "posters"]],
  final: ["/final-stage", []],
};

async function waitForArtwork(page, name, index) {
  const panel = page.getByRole("tabpanel");
  const image = panel.locator(
    `[data-artwork-id="${name}-${index}"] .artwork-stage__image--current:not([aria-hidden]) img`,
  );
  await image.waitFor();
  await image.evaluate((node) => node.decode());
  if (name === "final") return image;
  const count = panel.locator(".command-deck-art-controls b");
  assert.equal(await count.textContent(), String(index + 1).padStart(2, "0"));
  const choices = panel.getByRole("group", { name: "ポスターを選ぶ" }).getByRole("button");
  assert.equal(await choices.nth(index).getAttribute("aria-pressed"), "true");
  return image;
}

async function currentPrint(page, name = "world") {
  // A rapid Sweet War → World turn may still show the last decoded World print.
  // Sample its number only after the new selection has finished decoding.
  const number = page.locator(`.command-deck[data-scene="${name}"] [role=tabpanel] .command-deck-art-count[aria-busy="false"] b`);
  await page.locator(`.command-deck[data-scene="${name}"] .command-deck-art-strip button[aria-pressed="true"]:enabled`).waitFor();
  const n = Number(await number.textContent());
  assert.ok(Number.isInteger(n) && n >= 1 && n <= (name === "world" ? 12 : 3));
  await waitForArtwork(page, name, n - 1);
  return n;
}

async function checkWorkLinks(page, name) {
  const [path, chapters] = works[name];
  const selected = page.getByRole("tab", { selected: true });
  // Back on World's lead print, the cover moves to that print's small file a
  // moment later, and the browser refuses a decode that this interrupts. Only
  // then decode again, the new file; a file that is broken still fails.
  await selected.locator(".command-deck-work-cover").evaluate(async (image) => {
    const source = image.getAttribute("src");
    const swapped = new Promise((resolve) => {
      new MutationObserver(resolve).observe(image, { attributes: true, attributeFilter: ["src"] });
      setTimeout(resolve, 100);
    });
    await image.decode().catch(async (error) => {
      await swapped;
      if (image.getAttribute("src") === source) throw error;
      await image.decode();
    });
  });
  assert.equal(await selected.getAttribute("href"), path);
  const panel = page.getByRole("tabpanel");
  assert.equal(await panel.getAttribute("aria-labelledby"), await selected.getAttribute("id"));
  assert.equal(await panel.locator(".command-deck-enter").getAttribute("href"), path);
  assert.deepEqual(
    await panel
      .locator(".command-deck-chapter-links a")
      .evaluateAll((links) => links.map((link) => link.getAttribute("href"))),
    chapters.map((hash) => path + "#" + hash),
  );
  if (name === "dream") {
    assert.equal(await selected.locator(".command-deck-scene-ja").textContent(), "ドリームチャプター");
    assert.equal(await panel.locator(".command-deck-enter strong").textContent(), "ドリームチャプターへ");
    const feature = panel.locator(".command-deck-featured-jump a");
    assert.ok(await feature.evaluate((link) => {
      const badge = link.querySelector(".command-deck-featured-badge").getBoundingClientRect();
      const rect = link.getBoundingClientRect();
      return badge.left >= rect.left - 1 && badge.right <= rect.right + 1 &&
        link.scrollWidth <= link.clientWidth + 1 && rect.height >= 44;
    }), "the CASE badge fits alongside the full title or on its own row");
  }
  if (name === "world") {
    const feature = panel.locator(".command-deck-featured-jump a");
    assert.equal(await feature.getAttribute("href"), LATEST_PUBLISHED_EPISODE.href);
    assert.equal(await feature.locator(".command-deck-featured-badge").textContent(), "最新話");
    assert.equal(await feature.locator("strong").textContent(), `${LATEST_PUBLISHED_EPISODE.label}を開く`);
    const latest = page.locator(`.command-deck-chrono-steps a[href="${LATEST_PUBLISHED_EPISODE.href}"]`);
    assert.equal(await latest.locator("strong").textContent(), `EP.01〜${LATEST_PUBLISHED_EPISODE.label}`);
  }
  return panel;
}

// Playwright's tap scrolls elements into view. Check the real initial
// viewport and hit targets before any such action can mask an overflow.
async function checkFirstScreen(page, label, singleArtwork = false) {
  await page.locator('.command-deck-artwork-stage[data-moving="false"]').waitFor();
  const geometry = await page.evaluate((singleArtwork) => {
    const work = document.querySelector(".command-deck-works");
    const header = document.querySelector(".command-deck-header");
    const aperture = work.querySelector(".artwork-stage__aperture");
    const inViewport = ({ top, bottom, left, right }) =>
      top >= -1 && bottom <= innerHeight + 1 && left >= -1 && right <= innerWidth + 1;
    const targets = [...work.querySelectorAll(
      "[role=tab], .command-deck-enter, .command-deck-featured-jump a, " +
      ".command-deck-chapter-links a, .command-deck-art-controls button",
    )];
    const miss = (target) => {
      const box = target.getBoundingClientRect();
      const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      if (box.width >= 44 && box.height >= 44 && inViewport(box) && target.contains(hit)) {
        return [];
      }
      return [{
        name: target.getAttribute("aria-label") || target.textContent.trim(),
        width: box.width,
        height: box.height,
        top: box.top,
        bottom: box.bottom,
        receivesPointer: target.contains(hit),
      }];
    };
    // Check the three initially visible previews, including the chosen one.
    // Check each additional group at the same document position, moving
    // only the thumbnail rail. A Playwright tap would scroll the whole page.
    const missedTargets = [];
    const strip = work.querySelector(".command-deck-art-strip");
    if (singleArtwork) {
      missedTargets.push(...targets.flatMap(miss));
    } else {
      const thumbnails = [...strip.querySelectorAll("button")];
      const originalOffset = strip.scrollLeft;
      const startIndex = Math.round(originalOffset / (strip.clientWidth / 3));
      const visible = thumbnails.slice(startIndex, startIndex + 3);
      missedTargets.push(...targets.filter((target) => !thumbnails.includes(target)).flatMap(miss));
      missedTargets.push(...visible.flatMap(miss));
      if (visible.length !== 3 || !visible.some((button) => button.getAttribute("aria-pressed") === "true"))
        missedTargets.push({ name: "selected poster must be among the three visible previews" });
      for (let start = 0; start < thumbnails.length; start += 3) {
        strip.scrollLeft = (start / 3) * strip.clientWidth;
        missedTargets.push(...thumbnails.slice(start, start + 3).flatMap(miss));
      }
      strip.scrollLeft = originalOffset;
    }
    return {
      width: innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      bodyOverflow: getComputedStyle(document.body).overflowY,
      canvasIntercepts: [...document.querySelectorAll(".command-deck canvas")].some(
        (canvas) => getComputedStyle(canvas).pointerEvents !== "none",
      ),
      scrollY,
      workHeight: work.getBoundingClientRect().height,
      workBottom: work.getBoundingClientRect().bottom,
      headerHeight: header.getBoundingClientRect().height,
      artworkInViewport: inViewport(aperture.getBoundingClientRect()),
      countInViewport: singleArtwork ? null : inViewport(work.querySelector(".command-deck-art-count").getBoundingClientRect()),
      missedTargets,
    };
  }, singleArtwork);
  assert.equal(geometry.scrollY, 0, `${label}: the document starts at the top`);
  assert.ok(geometry.scrollWidth <= geometry.width + 1, `${label}: horizontal overflow`);
  assert.equal(geometry.bodyOverflow, "auto");
  assert.equal(geometry.canvasIntercepts, false);
  assert.ok(geometry.artworkInViewport, `${label}: complete artwork is visible`);
  if (!singleArtwork) assert.ok(geometry.countInViewport, `${label}: poster count is visible`);
  assert.deepEqual(geometry.missedTargets, [], `${label}: each control is on screen, receives a pointer and is at least 44×44`);
  assert.ok(
    geometry.workHeight + geometry.headerHeight <= page.viewportSize().height,
    `${label}: works fit the viewport`,
  );
  assert.ok(
    geometry.workBottom <= page.viewportSize().height + 1,
    `${label}: works fit including the gap below the header (bottom ${geometry.workBottom})`,
  );
  return geometry;
}

async function checkWorkTabWrapping(page) {
  // Exercise the same folded labels in both engines without changing the
  // viewport or the size of poster controls elsewhere on the page.
  const enlarged = await page.addStyleTag({
    content: `.command-deck .command-deck-works .command-deck-scene-buttons :is(strong, .command-deck-scene-ja) {
      font-size: 24px !important;
    }`,
  });
  try {
    await page.evaluate(() => document.fonts.ready);
    const tablist = page.getByRole("tablist", { name: "作品を切り替える" });
    const tabs = await tablist.getByRole("tab").evaluateAll((nodes) =>
      nodes.map((tab) => {
        const english = tab.querySelector("strong");
        const japanese = tab.querySelector(".command-deck-scene-ja");
        const index = tab.querySelector(".command-deck-work-index");
        const box = tab.getBoundingClientRect();
        const bounds = (label) => label.getBoundingClientRect();
        const fits = (label) => {
          const range = document.createRange();
          range.selectNodeContents(label);
          return [...range.getClientRects()].every((r) =>
            !r.width || (r.left >= box.left - 1 && r.right <= box.right + 1 &&
              r.top >= box.top - 1 && r.bottom <= box.bottom + 1),
          );
        };
        return {
          work: tab.dataset.work,
          english: bounds(english).top,
          japanese: bounds(japanese).top,
          index: bounds(index).top,
          wrapped: [english, japanese].some((label) =>
            bounds(label).height > 1.5 * parseFloat(getComputedStyle(label).lineHeight),
          ),
          fits: [english, japanese, index].every(fits),
        };
      }),
    );
    assert.equal(tabs.length, 3);
    assert.ok(tabs.some((tab) => tab.wrapped), "enlarged work labels wrap");
    for (const row of ["english", "japanese", "index"]) {
      const tops = tabs.map((tab) => tab[row]);
      assert.ok(Math.max(...tops) - Math.min(...tops) <= 1, `unaligned ${row}: ${JSON.stringify(tabs)}`);
    }
    assert.ok(tabs.every((tab) => tab.fits), `clipped work label: ${JSON.stringify(tabs)}`);
    return tabs;
  } finally {
    await enlarged.evaluate((style) => style.remove());
  }
}

// Decoding the new print does not retire the outgoing image. At measured
// stops and the wrap back to 01, wait for both on the expected stage.
// Keep the rapid thumbnail reversal and the Dream 02 → Sweet War switch intact.
function waitForPosterRest(page, name, index) {
  return page.locator(
    `.command-deck-work-panel[role="tabpanel"] .command-deck-artwork-stage[data-artwork-id="${name}-${index}"][data-moving="false"]:not(:has(.artwork-stage__image--out))`,
  ).waitFor();
}

async function checkCompletePrint(image, name, n) {
  assert.ok(
    await image.evaluate((image) => {
      const box = image.getBoundingClientRect();
      const frame = image.closest(".artwork-stage__aperture").getBoundingClientRect();
      return (
        box.width > 0 &&
        box.height > 0 &&
        box.top >= frame.top - 1 &&
        box.bottom <= frame.bottom + 1 &&
        box.left >= frame.left - 1 &&
        box.right <= frame.right + 1 &&
        getComputedStyle(image).objectFit === "contain"
      );
    }),
    `${name} artwork ${n + 1}: the complete image fits above its controls`,
  );
}

async function checkSweetWar(page) {
  const panel = await checkWorkLinks(page, "final");
  const image = await waitForArtwork(page, "final", 0);
  await waitForPosterRest(page, "final", 0);
  await checkCompletePrint(image, "Sweet War", 0);
  assert.equal(await image.getAttribute("alt"), SWEET_WAR_TITLE + "のロゴ");
  assert.equal(await image.getAttribute("srcset"), SWEET_WAR_SRCSET);
  assert.equal(await panel.getByRole("heading", { name: "SWEET WAR" }).count(), 1);
  assert.equal(await panel.locator(".command-deck-stage-lead").textContent(), SWEET_WAR_STATUS);
  assert.equal(await panel.locator(".command-deck-enter strong").textContent(), "スイートウォーへ");
  assert.equal(await panel.locator(".command-deck-chapter-links, .command-deck-art-controls, .command-deck-featured-jump, .command-deck-chronology-kicker").count(), 0);
  assert.equal(await page.getByRole("tab", { selected: true }).locator(".command-deck-scene-ja").textContent(), "スイートウォー");
  assert.equal(await panel.locator(".artwork-stage__image img").count(), 1);
}

async function checkWork(page, name, cycleArt) {
  const panel = await checkWorkLinks(page, name);
  const choices = panel.getByRole("group", { name: "ポスターを選ぶ" }).getByRole("button");
  const total = name === "world" ? 12 : 3;
  assert.equal(await choices.count(), total);
  await currentPrint(page, name);
  await choices.first().click();
  await waitForArtwork(page, name, 0);
  // Finish setup before the deliberate rapid 1 → 3 → 1 reversal below.
  await waitForPosterRest(page, name, 0);
  if (!cycleArt) return;
  console.log("Cycling posters", name, await page.locator(".command-deck-engine").getAttribute("data-renderer"));
  await choices.nth(2).tap();
  await waitForArtwork(page, name, 2);
  await choices.first().tap();
  for (let n = 0; n < total; n++) {
    const image = await waitForArtwork(page, name, n);
    const choice = choices.nth(n);
    await waitForPosterRest(page, name, n);
    assert.ok(await choice.evaluate((button) => {
      const { width, height, left, right } = button.getBoundingClientRect();
      const strip = button.parentElement.getBoundingClientRect();
      return width >= 44 && height >= 44 && left >= strip.left - 1 && right <= strip.right + 1;
    }), `${name} poster ${n + 1}: the thumbnail has a full-size touch target`);
    assert.match(await choice.locator("img").getAttribute("src"), /-112\.webp$/);
    await checkCompletePrint(image, name, n);
    const next = panel.getByRole("button", { name: "次のビジュアル" });
    assert.ok(
      await next.evaluate((button) => {
        const { x, y, width, height } = button.getBoundingClientRect();
        return button.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      }),
      `${name} artwork ${n + 1}: its next button receives the touch`,
    );
    await next.tap();
  }
  await waitForArtwork(page, name, 0);
  await waitForPosterRest(page, name, 0);
}

async function checkNativePosterSwipe(page) {
  const session = await page.context().newCDPSession(page);
  try {
    const aperture = page.locator(".command-deck-works .artwork-stage__aperture");
    await aperture.scrollIntoViewIfNeeded();
    const box = await aperture.boundingBox();
    const start = { x: box.x + box.width * 0.72, y: box.y + box.height * 0.72 };
    const swipe = async (dx, dy) => {
      await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [start] });
      for (const step of [0.25, 0.5, 0.75, 1]) {
        await session.send("Input.dispatchTouchEvent", {
          type: "touchMove", touchPoints: [{ x: start.x + dx * step, y: start.y + dy * step }],
        });
      }
      await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    await swipe(-80, 4);
    await waitForArtwork(page, "world", 1);
    const scrollTop = await page.evaluate(() => window.scrollY);
    await swipe(3, -75);
    await page.waitForFunction((previous) => window.scrollY > previous, scrollTop);
    assert.equal(await page.locator(".command-deck-art-controls b").textContent(), "02");
    await page.getByRole("group", { name: "ポスターを選ぶ" }).getByRole("button").first().tap();
    await waitForArtwork(page, "world", 0);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  } finally {
    await session.detach();
  }
}

function holdUntilReleased(page, pattern, { fail = false } = {}) {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  let finish;
  const handled = new Promise((resolve) => { finish = resolve; });
  const armed = page.route(pattern, async (route) => {
    await gate;
    try {
      if (fail) await route.abort("failed");
      else await route.continue();
    } catch {
      // The superseded hidden image can be removed before its request resumes.
    } finally {
      finish();
    }
  }, { times: 1 });
  return { armed, release, handled };
}

// The recovery and transfer cases need a known start so images 2/3 are cold.
async function startWithFirstPrint(page) {
  await page.addInitScript(() => {
    const random = Math.random;
    Math.random = () => document.currentScript?.textContent.includes("window.__dwPoster") ? 0 : random();
  });
}

async function checkArtworkRecovery(page) {
  await startWithFirstPrint(page);
  await page.goto(new URL("/?view=works", base).href);
  const choices = page.getByRole("group", { name: "ポスターを選ぶ" }).getByRole("button");
  const recovery = page.locator(".command-deck-poster-recovery");
  await waitForArtwork(page, "world", 0);

  const failingPrint = /\/poster-card-16-delivery\.webp(?:\?|$)/;
  const slow = holdUntilReleased(page, failingPrint, { fail: true });
  await slow.armed;
  const slowRequest = page.waitForRequest(failingPrint);
  await choices.nth(1).click();
  await slowRequest;
  try {
    await page.locator(".command-deck-art-strip button[data-pending]").waitFor();
    await waitForArtwork(page, "world", 0);
    assert.equal(await choices.nth(1).getAttribute("aria-pressed"), "false");
    assert.equal(await page.locator(".command-deck-art-count").getAttribute("aria-busy"), "true");
  } finally {
    slow.release();
  }
  await slow.handled;
  await recovery.waitFor();
  await waitForArtwork(page, "world", 0);
  const retry = recovery.getByRole("button", { name: "再試行" });
  await retry.focus();
  await page.keyboard.press("Enter");
  await waitForArtwork(page, "world", 1);
  await recovery.waitFor({ state: "detached" });
  assert.ok(await choices.nth(1).evaluate((choice) => choice === document.activeElement));

  const ninthPrint = /\/work-posters\/world-9(?:-640|-960)?\.webp(?:\?|$)/;
  const ninth = holdUntilReleased(page, ninthPrint);
  await ninth.armed;
  const nextRequest = page.waitForRequest(ninthPrint);
  await choices.nth(8).click();
  await nextRequest;
  try {
    await page.locator(".command-deck-art-strip button[data-pending]").waitFor();
    // A responsive reload of the outgoing print can fail during the switch.
    // Keep the new print's loading message clear of both links on the poster.
    await page.locator(".command-deck-works .artwork-stage__image--current img").dispatchEvent("error");
    const loading = page.locator(".command-deck-poster-placeholder > span");
    await loading.waitFor();
    assert.equal(await recovery.count(), 0, "an obsolete image cannot offer a retry");
    assert.ok(await loading.evaluate((label) => {
      const panel = label.closest('[role="tabpanel"]');
      const frame = label.parentElement.getBoundingClientRect();
      const bounds = label.getBoundingClientRect();
      const links = panel.querySelectorAll(".command-deck-enter, .command-deck-featured-jump a");
      return bounds.top >= frame.top && bounds.bottom <= frame.bottom &&
        bounds.left >= frame.left && bounds.right <= frame.right && links.length === 2 &&
        [...links].every((link) => bounds.bottom <= link.getBoundingClientRect().top);
    }), "pending poster feedback fits above the World and episode links");
  } finally {
    ninth.release();
  }
  await ninth.handled;
  await waitForArtwork(page, "world", 8);
  assert.equal(await recovery.count(), 0);
  await choices.nth(1).click();
  await waitForArtwork(page, "world", 1);

  const deferredPrint = /\/poster-card-17-delivery\.webp(?:\?|$)/;
  const late = holdUntilReleased(page, deferredPrint);
  await late.armed;
  const lateRequest = page.waitForRequest(deferredPrint);
  await choices.nth(2).click();
  await lateRequest;
  try {
    await page.locator(".command-deck-art-strip button[data-pending]").waitFor();
    await choices.first().click();
    await waitForArtwork(page, "world", 0);
  } finally {
    late.release();
  }
  await late.handled;
  await page.evaluate(() => new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  }));
  await waitForArtwork(page, "world", 0);
  await recovery.waitFor({ state: "detached" });

  // Dream 01 is already in the work tab and the timeline. Chromium can
  // reuse their decoded larger candidate even when the stage asks for a
  // smaller one, so exercise the failure on the cold second print.
  await page.locator("#command-deck-tab-dream").evaluate((tab) => {
    tab.addEventListener("click", () => {
      const random = Math.random;
      Math.random = () => 0.5;
      setTimeout(() => { Math.random = random; }, 0);
    }, { once: true, capture: true });
  });
  const dreamPrint = /\/dream-chapter-poster-(?:thumb-01-(?:480|720)|01-delivery)\.webp(?:\?|$)/;
  const unavailable = holdUntilReleased(page, dreamPrint, { fail: true });
  await unavailable.armed;
  const dreamRequest = page.waitForRequest(dreamPrint);
  await page.getByRole("tab", { name: /Dream/ }).click();
  await dreamRequest;
  try {
    const panel = await checkWorkLinks(page, "dream");
    assert.equal(await panel.locator(".artwork-stage__image--current:visible img").count(), 0);
    assert.equal(await panel.locator(".command-deck-art-count b").textContent(), "–");
  } finally {
    unavailable.release();
  }
  await unavailable.handled;
  await recovery.waitFor();
  const dream = await checkWorkLinks(page, "dream");
  assert.equal(await dream.locator(".artwork-stage__image--current:visible img").count(), 0);
  const failed = await page.evaluate(() => JSON.parse(sessionStorage.getItem("dw-command-deck-selection-v1")).artwork);
  assert.equal(failed, 1, "the failed second print is remembered across reload");
  await page.reload();
  await checkWorkLinks(page, "dream");
  assert.notEqual(await currentPrint(page, "dream"), failed + 1);
  await choices.nth(failed).click();
  await waitForArtwork(page, "dream", failed);
}

// What the browser itself said last, and what the machine had left: printed
// only when a page crashes, which by itself names no cause.
const browserSaid = [];
const logger = {
  isEnabled: (name) => name === "browser",
  log: (_name, _severity, message) => {
    browserSaid.push(String(message).slice(0, 400));
    if (browserSaid.length > 60) browserSaid.shift();
  },
};
function describeCrash() {
  console.error("Browser output before the failure:\n" + browserSaid.join("\n"));
  if (process.platform !== "linux") return;
  for (const [command, ...args] of [["free", "-m"], ["ps", "-eo", "rss,comm", "--sort=-rss"]]) {
    const { stdout } = spawnSync(command, args, { encoding: "utf8" });
    console.error((stdout ?? "").split("\n").slice(0, 14).join("\n"));
  }
  // The kernel's own line names the library a killed page process died in.
  if (!process.env.CI) return;
  const { stdout } = spawnSync("sudo", ["-n", "dmesg"], { encoding: "utf8", timeout: 5000 });
  const died = (stdout ?? "").split("\n").filter((line) => /segfault|trap |oom|killed/i.test(line));
  console.error("Kernel:\n" + (died.slice(-8).join("\n") || "no line about a killed process"));
}

// A wait that ran out names no cause either: the page's script, its clock and
// its frames can each have stopped alone. Printed only on a failure, which
// stays one.
async function describeStall(page, profile) {
  const within = (work) =>
    Promise.race([
      Promise.resolve(work).catch((error) => `failed: ${String(error).slice(0, 200)}`),
      new Promise((resolve) => setTimeout(resolve, 5000, "no answer in 5 s")),
    ]);
  const state = await within(page.evaluate(() => {
    const stage = document.querySelector(".command-deck-artwork-stage");
    return {
      scene: document.querySelector(".command-deck")?.getAttribute("data-scene"),
      renderer: document.querySelector(".command-deck-engine")?.getAttribute("data-renderer"),
      artwork: stage?.getAttribute("data-artwork-id"),
      moving: stage?.getAttribute("data-moving"),
      leaving: stage?.querySelectorAll(".artwork-stage__image--out").length,
      visibility: document.visibilityState,
      uptimeMs: Math.round(performance.now()),
    };
  }));
  const clock = await within(page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 100, "runs"))));
  const frames = await within(page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve("run")))));
  console.error("Deck stopped:", profile, JSON.stringify({ state, clock, frames }));
  describeCrash();
}

for (const engine of engines) {
  // Linux CI may composite through Mesa llvmpipe. Keep one raster worker
  // per renderer without forcing a backend or disabling compositing.
  const launch = () => engine === "webkit"
    ? webkit.launch(process.platform === "linux"
        ? { logger, env: { ...process.env, LP_NUM_THREADS: "1" } }
        : { logger })
    : chromium.launch({ channel: "chrome" });
  let browser = await launch();
  try {
    for (const [width, height] of [
      [320, 740],
      [390, 844],
      [507, 900],
      [844, 390],
      [768, 1024],
      [1024, 768],
      [1366, 1024],
      // A laptop with the tab and bookmarks bars open still needs all three works.
      [1440, 620],
      [1440, 900],
      [1440, 1000],
    ]) {
      // Isolate WebKit's intensive poster cycles, including their graphics
      // processes. A crash still fails the run and no profile is retried.
      if (engine === "webkit" && width !== 320) {
        await browser.close();
        browser = await launch();
      }
      console.log("Checking deck", engine, width, height);
      const context = await browser.newContext({
        viewport: { width, height },
        hasTouch: width < 1400,
        reducedMotion: width === 507 ? "reduce" : "no-preference",
      });
      const profile = `${engine} ${width}×${height}`;
      const disconnected = () => console.error("Unexpected browser disconnect:", profile);
      browser.once("disconnected", disconnected);
      let releasing = false;
      let lost = false;
      const page = await context.newPage();
      try {
        page.once("crash", () => {
          lost = true;
          console.error("Deck page crashed:", profile);
          describeCrash();
        });
        page.once("close", () => {
          if (!releasing) console.error("Unexpected deck page close:", profile);
        });
        const errors = [];
        page.on("pageerror", (error) => errors.push(error.message));
        // Verify what a first-time visitor sees on the direct dashboard entry.
        await page.goto(base);
        await page.getByRole("tabpanel").waitFor();
        await page.evaluate(() => document.fonts.ready);
        await page.locator('.command-deck[data-scene="world"]').waitFor();
        assert.equal(
          await page.getByRole("link", { name: "オープニング", exact: true }).count(),
          1,
        );
        const first = await currentPrint(page);
        if (width === 390) {
          await page.reload();
          await page.getByRole("tabpanel").waitFor();
          await page.evaluate(() => document.fonts.ready);
          assert.notEqual(await currentPrint(page), first, "reload draws a different World print");
        }
        const geometry = { world: await checkFirstScreen(page, `${profile} World`) };
        if (width === 320 || width === 390) geometry.wrappedTabs = await checkWorkTabWrapping(page);
        if (engine === "chromium" && width === 1440 && height === 900) {
          // A full-screen laptop may reserve space above the toolbar.
          const session = await context.newCDPSession(page);
          try {
            for (const top of [40, 0]) {
              await session.send("Emulation.setSafeAreaInsetsOverride", { insets: { top, topMax: top } });
              await page.waitForFunction(
                (y) => document.querySelector(".command-deck-header").getBoundingClientRect().top === y,
                top,
              );
              await checkFirstScreen(page, `${profile} with ${top}px top inset`);
            }
          } finally {
            await session.detach();
          }
        }
        await page.screenshot({ path: `${output}/${engine}-${width}x${height}.png`, fullPage: true });
        const tabs = page.getByRole("tablist", { name: "作品を切り替える" }).getByRole("tab");
        assert.equal(await tabs.count(), 3);
        if (width === 1024) {
          const rail = page.locator("#command-deck-work-panel .command-deck-art-strip");
          await rail.getByRole("button").last().click();
          await waitForArtwork(page, "world", 11);
          await waitForPosterRest(page, "world", 11);
          for (const viewport of [{ width: 320, height: 740 }, { width, height }]) {
            await page.setViewportSize(viewport);
            await page.waitForFunction(({ width, height }) => {
              if (innerWidth !== width || innerHeight !== height) return false;
              const strip = document.querySelector("#command-deck-work-panel .command-deck-art-strip");
              const bounds = strip.getBoundingClientRect();
              const current = strip.lastElementChild.getBoundingClientRect();
              return current.left >= bounds.left - 1 && current.right <= bounds.right + 1;
            }, viewport, { timeout: 3000 });
            await waitForArtwork(page, "world", 11);
          }
        }
        await tabs.nth(0).press("End");
        assert.equal(await tabs.nth(2).evaluate((tab) => tab === document.activeElement), true);
        await tabs.nth(2).press("ArrowRight");
        const cycleArt = [320, 390, 844].includes(width);
        await checkWork(page, "world", cycleArt);
        if (engine === "chromium" && width === 390) await checkNativePosterSwipe(page);
        await page.locator('.command-deck-scene-buttons a[href="/dream-chapter"]').click();
        await page.locator('.command-deck[data-scene="dream"]').waitFor();
        assert.equal(new URL(page.url()).pathname, "/", "scene selection remains on the deck");
        await currentPrint(page, "dream");
        geometry.dream = await checkFirstScreen(page, `${profile} Dream`);
        await checkWork(page, "dream", cycleArt);
        // A change of aspect ratio can leave the cursor over the new image.
        // Exercise that state even if the first draw didn't land there.
        if (width === 1440 && height === 900) {
          const frame = page.locator(".command-deck-works .artwork-stage__aperture");
          const image = await waitForArtwork(page, "dream", 0);
          await frame.hover();
          await frame.evaluate(async (element) => {
            await new Promise((resolve) => requestAnimationFrame(resolve));
            await Promise.all(element.getAnimations({ subtree: true })
              .filter((animation) => animation.transitionProperty === "scale")
              .map((animation) => animation.finished));
          });
          assert.ok(await frame.evaluate((element) => element.matches(":hover")), "the poster is hovered");
          await checkCompletePrint(image, "hovered Dream", 0);
          await page.mouse.move(0, 0);
        }
        await page.getByRole("button", { name: "次のビジュアル" }).click();
        await waitForArtwork(page, "dream", 1);
        await page.locator('.command-deck-scene-buttons a[href="/final-stage"]').click();
        await page.locator('.command-deck[data-scene="final"]').waitFor();
        await checkSweetWar(page);
        geometry.final = await checkFirstScreen(page, `${profile} Sweet War`, true);
        if (width === 768) {
          await page.setViewportSize({ width: 1024, height: 768 });
          await page.locator(".command-deck-footer").scrollIntoViewIfNeeded();
          assert.ok(
            await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
          );
          await page.setViewportSize({ width, height });
        }
        assert.deepEqual(errors, [], `${engine} ${width}: script errors`);
        results.push({ engine, width, height, interactions: "passed", geometry });
      } catch (error) {
        if (!lost) await describeStall(page, profile);
        throw error;
      } finally {
        releasing = true;
        try {
          await context.close();
        } finally {
          browser.off("disconnected", disconnected);
        }
      }
      assert.ok(browser.isConnected(), `${profile}: disconnected during context release`);
    }

    if (engine === "chromium") {
      // Mobile preloading can select an extra, larger print before first layout.
      const page = await browser.newPage({
        viewport: { width: 375, height: 667 },
        isMobile: true,
        deviceScaleFactor: 3,
      });
      try {
        await startWithFirstPrint(page);
        const prints = [];
        page.on("request", (request) => {
          const path = new URL(request.url()).pathname;
          if (/^\/(?:deception-world-poster-delivery(?:-\d+)?|work-posters\/world-1-(?:384|1024))\.webp$/.test(path)) {
            prints.push(path);
          }
        });
        await page.goto(base);
        await waitForArtwork(page, "world", 0);
        await page.locator("#command-deck-tab-world .command-deck-work-cover").evaluate((image) => image.decode());
        // The print fills a phone's first screen since 2026-12-23: one copy.
        assert.deepEqual(prints, ["/work-posters/world-1-1024.webp"]);
        results.push({ engine, flow: "mobile-shared-lead-poster", pass: true });
      } finally {
        await page.close();
      }
    }

    const artworkContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      // Exercise the high-density version of the stage image.
      deviceScaleFactor: 2,
      hasTouch: true,
      reducedMotion: "reduce",
    });
    try {
      const page = await artworkContext.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await checkArtworkRecovery(page);
      assert.deepEqual(errors, []);
      results.push({ engine, flow: "poster-delay-failure-retry-latest-choice-and-reload", pass: true });
    } finally {
      await artworkContext.close();
    }

    const noScript = await browser.newContext({
      javaScriptEnabled: false,
      viewport: { width: 768, height: 1024 },
    });
    try {
      const page = await noScript.newPage();
      await page.goto(base);
      // 2026-12-06: "/" always opens on the CommandDeck dashboard (never the opening).
      assert.equal(await page.locator('main.cine-stage[aria-label*="オープニング"]').count(), 0);
      assert.ok(
        (await page.locator(".command-deck, nav.home-works-fallback").count()) >= 1,
        "SSR dashboard missing",
      );
      results.push({ engine, javascript: false, ssr: "dashboard", pass: true });
    } finally {
      await noScript.close();
    }

    const replayContext = await browser.newContext({ viewport: { width: 834, height: 1194 } });
    try {
      await replayContext.addInitScript(() => sessionStorage.setItem("dw-opening-seen", "1"));
      const page = await replayContext.newPage();
      await page.goto(new URL("/?opening=1", base).href);
      await page.locator(".cine-stage.is-playing").waitFor();
      await page.getByRole("button", { name: "オープニングをスキップ" }).click();
      await page.locator(".cine-stage.is-complete").waitFor();
      await page.getByRole("button", { name: "ディセプションワールドへ入る" }).click();
      await page.waitForURL("**/world");
      await page.goBack();
      await page.locator(".cine-stage.is-complete").waitFor({ timeout: 3000 });
      assert.equal(await page.locator(".cine-stage.is-playing").count(), 0);
      const sweetWar = page.getByRole("link", { name: `スイートウォー ${SWEET_WAR_STATUS}` });
      await sweetWar.waitFor();
      assert.equal(await sweetWar.getAttribute("href"), "/final-stage");
      assert.equal(await sweetWar.locator("img").getAttribute("src"), SWEET_WAR_LOGO);
      await sweetWar.locator("img").evaluate((image) => image.decode());
      await Promise.all([page.waitForURL("**/final-stage"), sweetWar.click()]);
      await page.getByRole("heading", { level: 1, name: SWEET_WAR_TITLE, exact: true }).waitFor();
      await openCommandDeck(page, base);
      await page.getByRole("link", { name: "オープニング", exact: true }).click();
      await page.locator(".cine-stage.is-playing").waitFor();
      await page.goBack();
      await page.locator(".command-deck").waitFor();
      results.push({ engine, flow: "explicit-replay-once-and-settled-history-return", pass: true });
    } finally {
      await replayContext.close();
    }

    const context = await browser.newContext({
      viewport: { width: 834, height: 1194 },
      hasTouch: true,
      reducedMotion: "reduce",
    });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await openCommandDeck(page, base);
      await currentPrint(page);
      await page.goto(new URL("/?view=works", base).href);
      const beforeReload = await currentPrint(page);
      await page.reload();
      const reloaded = await currentPrint(page);
      assert.notEqual(reloaded, beforeReload, "the works link also refreshes the World print");
      await page.locator("#command-deck-tab-dream").click();
      const firstDream = await currentPrint(page, "dream");
      await page.reload();
      const reloadedDream = await currentPrint(page, "dream");
      assert.notEqual(reloadedDream, firstDream, "Dream reload draws a new poster");

      await page.locator("#command-deck-tab-final").click();
      await checkSweetWar(page);
      await page.reload();
      await checkSweetWar(page);
      await Promise.all([
        page.waitForURL("**/final-stage"),
        page.getByRole("tabpanel").locator(".command-deck-enter").click(),
      ]);
      await page.getByRole("heading", { level: 1, name: SWEET_WAR_TITLE, exact: true }).waitFor();
      await page.goBack();
      await page.locator('.command-deck[data-scene="final"]').waitFor();
      await checkSweetWar(page);

      await page.locator("#command-deck-tab-dream").click();
      assert.notEqual(await currentPrint(page, "dream"), reloadedDream, "Dream remembers its previous poster independently");
      await page.locator("#command-deck-tab-world").click();
      const reopened = await currentPrint(page);
      assert.notEqual(reopened, reloaded, "reopening World selects another print");
      await page.getByRole("link", { name: "オープニング", exact: true }).click();
      await page.locator(".cine-stage.is-complete").waitFor();
      assert.equal(await page.locator(".command-deck").count(), 0);
      await page.goBack();
      await page.locator(".command-deck").waitFor();
      assert.equal(await currentPrint(page), reopened, "Back restores the same World print");
      assert.equal(await page.evaluate(() => getComputedStyle(document.body).overflowY), "auto");
      await page.locator(".command-deck-enter").click();
      await page.waitForURL("**/world");
      await page.locator(".side-panel-trigger").click();
      await page.locator('#site-side-panel[data-open="true"]').waitFor();
      await page.waitForFunction(() =>
        document.querySelector("#site-side-panel")?.contains(document.activeElement),
      );
      await page.keyboard.press("Escape");
      await page.locator('#site-side-panel[data-open="false"]').waitFor({ state: "attached" });
      assert.equal(
        await page.evaluate(() => document.activeElement?.classList.contains("side-panel-trigger")),
        true,
      );
      await page.goBack();
      await page.locator(".command-deck").waitFor();
      assert.equal(await page.locator(".cine-stage").count(), 0);
      assert.deepEqual(errors, []);
      results.push({ engine, flow: "deck-replay-back-world-menu-escape-back", pass: true });
    } finally {
      await context.close();
    }
  } finally {
    await browser.close();
  }
}
await writeFile(`${output}/report.json`, JSON.stringify(results, null, 2));
console.log(JSON.stringify({ passed: results.length, results }, null, 2));
