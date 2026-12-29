import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { assertPosterSelection, posterForPath, tabId } from "./dream-poster-readiness.mjs";

// These two posters aren't used as static Act stills.
const firstTarget = 2;
const newerTarget = 5;

function readSelection(page) {
  return page.evaluate(() => {
    const image = document.querySelector(".dream-poster-current > img");
    return {
      selected: document.querySelector('.dream-poster-thumbnails [role="tab"][aria-selected="true"]')
        ?.id,
      labelledBy: image?.parentElement?.getAttribute("aria-labelledby"),
      path: image?.currentSrc ? new URL(image.currentSrc).pathname : null,
      loaded: Boolean(image?.complete && image.naturalWidth > 0),
    };
  });
}

// A locator can become actionable just as a long page settles around it.
// Scroll to a real hit target, wait for three unchanged hit-tested frames,
// then require one trusted click on that target; never retry an input.
async function clickPosterControl(page, selector) {
  await page.locator(selector).evaluate((node) =>
    node.scrollIntoView({ block: "center", inline: "center", behavior: "instant" }),
  );
  await page.evaluate(() => { delete window.posterHit; });
  const hit = await page.waitForFunction((selector) => {
    const node = document.querySelector(selector);
    if (!node || document.documentElement.matches("[data-route-scroll-settling], [data-loading], [data-route-cover]")) {
      delete window.posterHit;
      return false;
    }
    const rect = node.getBoundingClientRect();
    const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
    if (!node.contains(document.elementFromPoint(x, y))) {
      delete window.posterHit;
      return false;
    }
    const previous = window.posterHit;
    const count = previous && Math.abs(previous.x - x) < 0.5 && Math.abs(previous.y - y) < 0.5
      ? previous.count + 1 : 1;
    window.posterHit = { x, y, count };
    return count >= 3 && { x, y };
  }, selector);
  const point = await hit.jsonValue();
  await hit.dispose();
  await page.evaluate((selector) => {
    window.posterClick = null;
    document.addEventListener("click", (event) => {
      window.posterClick = {
        received: event.isTrusted && Boolean(event.target.closest?.(selector)),
        previousBusy: document.querySelector("#dream-poster-panel")?.getAttribute("aria-busy"),
      };
    }, { capture: true, once: true });
  }, selector);
  await page.mouse.click(point.x, point.y);
  const click = await page.evaluate(() => window.posterClick);
  assert.equal(click?.received, true, `${selector}: trusted click reached the actual control`);
  return click;
}

// Hold real selected requests until the input has reached the loader. In
// the supersession case, both requests must be pending before deliberately
// serving the newer one first. The original response delays are unchanged.
function posterRequestGate() {
  const hit = Promise.withResolvers();
  const release = Promise.withResolvers();
  return {
    hit: hit.resolve,
    release: release.resolve,
    released: release.promise,
    async wait(index) {
      let timeout;
      try {
        await Promise.race([
          hit.promise,
          new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error(`poster ${index}: selected request never reached the delay route`)), 3500); }),
        ]);
      } finally { clearTimeout(timeout); }
    },
  };
}

const base = process.env.BASE_URL || "http://127.0.0.1:8082";
const engine = process.env.PW_ENGINE || "chromium";
// A fresh process also isolates decoded-image caches and per-tab GPU memory
// across the seven network-fault cases, not just their HTTP contexts.
for (const scenario of ["selection", "latest-selection", "failed-selection", "shuffle", "reduced-shuffle", "cancel-shuffle", "autoplay"]) {
  const browser = await (engine === "webkit" ? webkit : chromium).launch(
    engine === "webkit" ? {} : process.env.PW_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.PW_CHROMIUM_EXECUTABLE }
      : { channel: "chrome" },
  );
  const gated = new Map();
  // A slow renderer may advance the unlocked opening poster while the
  // fixture scrolls to LOCK. Keep that one prewarm pending only during
  // manual setup; once the actual LOCK is acknowledged it may finish.
  if (scenario !== "autoplay") gated.set(1, posterRequestGate());
  if (["selection", "latest-selection", "failed-selection"].includes(scenario)) {
    gated.set(firstTarget, posterRequestGate());
    if (scenario === "latest-selection") gated.set(newerTarget, posterRequestGate());
  }
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      reducedMotion: scenario === "reduced-shuffle" ? "reduce" : "no-preference",
    });
    const errors = [];
    let failedOnce = false;
    const delayed = new Set();
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", async (route) => {
      const poster = posterForPath.get(new URL(route.request().url()).pathname);
      if (poster !== undefined && poster !== 0) {
        delayed.add(poster);
        const gate = gated.get(poster);
        if (gate) { gate.hit(); await gate.released; }
        const delay = scenario === "autoplay" ? 6200
          : scenario === "latest-selection" && poster === newerTarget ? 400 : 2000;
        await new Promise((resolve) => setTimeout(resolve, delay));
        if (scenario === "failed-selection" && poster === firstTarget && !failedOnce) {
          failedOnce = true;
          await route.abort().catch(() => undefined);
          return;
        }
      }
      await route.continue().catch(() => undefined);
    });
    await page.goto(new URL("/dream-chapter", base).href, { waitUntil: "domcontentloaded" });
    if (scenario === "autoplay") {
      await page.waitForFunction(() => document.documentElement.dataset.dreamChapter === "true");
    } else {
      await page.waitForFunction(() =>
        document.documentElement.dataset.dreamChapter === "true" &&
        !document.documentElement.matches("[data-route-scroll-settling], [data-loading], [data-route-cover]") &&
        document.querySelectorAll('.dream-poster-thumbnails [role="tab"]').length === 15 &&
        document.querySelector(".dream-screening-trigger:not(:disabled)"),
      );
    }
    await page.locator(".dream-poster-controls").evaluate((element) =>
      element.scrollIntoView({ block: "center", behavior: "instant" }),
    );
    if (scenario !== "autoplay") {
      await clickPosterControl(page, ".dream-poster-lock");
      await page.waitForFunction(() => document.querySelector(".dream-poster-lock")?.getAttribute("aria-pressed") === "true");
      assert.equal((await readSelection(page)).selected, tabId(0), "LOCK precedes the first autoplay advance");
      gated.get(1).release();
    }
    await page.waitForFunction(() => {
      const image = document.querySelector(".dream-poster-current img");
      return image?.complete && image.naturalWidth > 0;
    });
    if (scenario !== "autoplay") {
      const initial = await readSelection(page);
      assertPosterSelection(initial, `${scenario}: initial`);
      assert.equal(initial.selected, tabId(0));
    }
    await page.evaluate(() => {
      window.posterReadiness = { frames: 0, missing: 0, visibleTabs: [] };
      window.samplePosters = true;
      const sample = () => {
        const image = document.querySelector(".dream-poster-current img");
        const record = window.posterReadiness;
        record.frames++;
        if (!image?.complete || !image.naturalWidth) record.missing++;
        const visibleTab = image?.closest("figure")?.getAttribute("aria-labelledby");
        if (visibleTab !== record.visibleTabs.at(-1)) record.visibleTabs.push(visibleTab);
        if (window.samplePosters) requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    if (scenario.includes("shuffle")) {
      await page.locator(".dream-poster-shuffle").focus();
      await page.keyboard.press("Enter");
      if (scenario === "cancel-shuffle") await page.locator(".dream-poster-reset").click();
    } else if (scenario !== "autoplay") {
      await clickPosterControl(page, `#${tabId(firstTarget)}`);
      await gated.get(firstTarget).wait(firstTarget);
      await page.waitForFunction(() => document.querySelector("#dream-poster-panel")?.getAttribute("aria-busy") === "true");
      assert.equal((await readSelection(page)).selected, tabId(0), "the original panel stays visible while its replacement is held");
      if (scenario === "latest-selection") {
        const click = await clickPosterControl(page, `#${tabId(newerTarget)}`);
        assert.equal(click.previousBusy, "true", "the first requested poster is still pending when superseded");
        await gated.get(newerTarget).wait(newerTarget);
        assert.equal((await readSelection(page)).selected, tabId(0));
      }
      for (const gate of gated.values()) gate.release();
    }
    await page.waitForTimeout(scenario === "autoplay" ? 8500 : 3500);
    const samples = await page.evaluate(() => {
      window.samplePosters = false;
      return {
        ...window.posterReadiness,
        busy: document.querySelector(".dream-poster-shuffle")?.getAttribute("aria-busy"),
      };
    });
    const result = { ...samples, ...(await readSelection(page)) };
    console.log(engine, scenario, result);
    assert.ok(result.frames > 20);
    assert.equal(result.missing, 0, `${scenario}: an undecoded poster replaced the visible image`);
    assert.equal(result.busy, "false");
    if (scenario !== "autoplay") assert.equal(await page.locator("#dream-poster-panel").getAttribute("aria-busy"), "false");
    assertPosterSelection(result, scenario);
    if (scenario === "selection" || scenario === "failed-selection" || scenario === "latest-selection") {
      assert.ok(delayed.has(firstTarget), "the selected poster actually encountered the network delay");
    }
    if (scenario === "selection") assert.equal(result.selected, tabId(firstTarget));
    if (scenario === "latest-selection") {
      assert.ok(delayed.has(newerTarget));
      assert.equal(result.selected, tabId(newerTarget));
      assert.ok(!result.visibleTabs.includes(tabId(firstTarget)), "superseded selection appeared late");
    }
    if (scenario === "failed-selection" || scenario === "cancel-shuffle") {
      assert.equal(result.selected, "dream-poster-tab-0");
    }
    if (scenario === "shuffle" || scenario === "reduced-shuffle") {
      assert.notEqual(result.selected, "dream-poster-tab-0", "shuffle did not select a loaded result");
    }
    if (scenario === "autoplay") {
      assert.ok(delayed.has(1), "autoplay was tested against a delayed next poster");
      assert.equal(result.selected, tabId(1));
    }
    if (scenario === "failed-selection") {
      assert.ok(failedOnce, "the first request actually failed");
      await clickPosterControl(page, `#${tabId(firstTarget)}`);
      await page.waitForFunction((id) =>
        document.getElementById(id)?.getAttribute("aria-selected") === "true", tabId(firstTarget),
      );
      assertPosterSelection(await readSelection(page), `${scenario} retry`);
      console.log(engine, "failed image retried successfully");
    }
    assert.deepEqual(errors, []);
  } finally {
    for (const gate of gated.values()) gate.release();
    await browser.close();
  }
}
