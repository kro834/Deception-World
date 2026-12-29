// The moment React takes over a page the reader already has (slow line):
// nothing on screen moves, fades or is rebuilt, a sticky bar stays, and a press
// made while the app was loading is answered once.
// BASE_URL=http://127.0.0.1:8172 BROWSER=chrome|webkit node scripts/verify-hydration-handover.mjs
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";
import { browserChannel } from "./harness/runtime.mjs";

const base = checkedUrl(process.env.BASE_URL || "http://127.0.0.1:8172");
const engine = process.env.BROWSER === "webkit" ? "webkit" : "chrome";
const browser = await (engine === "webkit"
  ? webkit.launch()
  : chromium.launch({ channel: browserChannel() }));
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true };
const DESKTOP = { viewport: { width: 1440, height: 900 } };

const menu = ".side-panel-trigger";

const owned = (selector) => {
  const element = document.querySelector(selector);
  return Boolean(
    element && Object.keys(element).some((key) => key.startsWith("__reactProps$")),
  );
};

const entrancesOver = () =>
  document.getAnimations().every(
    ({ timeline, playState, effect }) =>
      timeline !== document.timeline ||
      playState !== "running" ||
      !Number.isFinite(effect?.getComputedTiming().endTime),
  );

/** Open `path` with the app's scripts held until `release()`. */
async function open(path, device, storage = {}) {
  const context = await browser.newContext({ ...device, serviceWorkers: "block" });
  context.setDefaultTimeout(30_000);
  await context.addInitScript(
    ([origin, saved]) => {
      if (window !== window.top || location.origin !== origin) return;
      for (const [key, value] of Object.entries(saved)) localStorage.setItem(key, value);
    },
    [new URL(base).origin, storage],
  );
  const gate = Promise.withResolvers();
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(base).origin) return route.abort();
    if (/^\/assets\/.+\.js$/.test(url.pathname)) await gate.promise;
    return route.continue().catch(() => {});
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(new URL(path, base).href, { waitUntil: "commit" });
  await page.locator("main").first().waitFor({ state: "visible" });
  // Read until the server's page is at rest: its own first-paint entrances are not the hand-over.
  await page.waitForTimeout(900);
  await page.waitForFunction(entrancesOver);
  // The browser glides to a fragment by itself, on a busy machine after all this:
  // wait until the section stands clear of the bar, not only for the page to move.
  if (path.includes("#"))
    await page.waitForFunction(() => {
      const target = document.querySelector(location.hash);
      const padding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      const margin = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
      return Math.abs(target.getBoundingClientRect().top - padding - margin) < 1;
    });
  await page.waitForFunction(() => document.fonts.status === "loaded");
  assert.equal(await page.evaluate(owned, "main"), false, `${path}: still the server's page`);
  return {
    page,
    errors,
    async release() {
      gate.resolve();
      await page.waitForFunction(owned, "main");
      await page.waitForTimeout(1300);
      // Far From's own entrance starts here and can take longer on a busy machine.
      await page.waitForFunction(entrancesOver);
    },
    async close() {
      gate.resolve();
      await context.close();
      assert.deepEqual(errors, [], `${path}: no page error`);
    },
  };
}

/** Start measuring `selectors` on every frame; `stop` returns what changed. */
const watch = (selectors) => {
  const opacity = (element) => {
    let value = 1;
    for (let node = element; node; node = node.parentElement)
      value *= Number(getComputedStyle(node).opacity);
    return value;
  };
  const main = document.querySelector("main");
  const items = selectors.map((selector) => {
    const element = document.querySelector(selector);
    if (!element) throw new Error(`nothing matches ${selector}`);
    const { x, y, width, height } = element.getBoundingClientRect();
    const shown = opacity(element);
    return { selector, element, box: [x, y, width, height], shown, lowest: shown };
  });
  let frame = requestAnimationFrame(function sample() {
    for (const item of items) item.lowest = Math.min(item.lowest, opacity(item.element));
    frame = requestAnimationFrame(sample);
  });
  window.__stopWatching = () => {
    cancelAnimationFrame(frame);
    return {
      sameMain: main === document.querySelector("main"),
      items: items.map(({ selector, element, box, shown, lowest }) => {
        const now = element.getBoundingClientRect();
        return {
          selector,
          kept: element.isConnected,
          moved: Math.max(
            ...[now.x, now.y, now.width, now.height].map((value, index) =>
              Math.abs(value - box[index]),
            ),
          ),
          dimmedTo: shown ? lowest / shown : 1,
        };
      }),
    };
  };
};

async function checkStill(path, device, selectors, { storage } = {}) {
  const { page, release, close } = await open(path, device, storage);
  try {
    await page.evaluate(watch, selectors);
    await release();
    const { sameMain, items } = await page.evaluate(() => window.__stopWatching());
    const where = `${path} at ${device.viewport.width}px`;
    assert.ok(sameMain, `${where}: the server's <main> is kept`);
    for (const { selector, kept, moved, dimmedTo } of items) {
      assert.ok(kept, `${where}: ${selector} is kept`);
      assert.ok(moved <= 1, `${where}: ${selector} moved ${moved.toFixed(1)}px`);
      assert.ok(dimmedTo > 0.9, `${where}: ${selector} dimmed to ${dimmedTo.toFixed(2)}`);
    }
    console.log(`${where}: ${items.length} parts stayed (${engine})`);
  } finally {
    await close();
  }
}

try {
  for (const device of [PHONE, DESKTOP]) {
    await checkStill("/gallery-tours", device, [menu, "h1", ".gallery-tour-introduction-lead"]);
    await checkStill("/extreme-saga", device, [menu, "h1", ".exf-billing"]);
    await checkStill("/illusionculum-saga", device, [menu, "h1", ".ics-hero-figure"]);
    await checkStill("/far-from-saga", device, [menu, "h1", ".rxs-hero-lede"]);
    await checkStill("/rexonance-saga", device, [menu, "h1 > span"]);
    await checkStill("/exhibition", device, [
      "h1", ".exhibition-room-lead", ".exhibition-room-work-heading",
    ]);
    await checkStill("/ex-saga-driver", device, [menu, ".exd-topbar", "h1"]);
    await checkStill("/login?returnTo=/gallery", device, [".dw-account-card", "h1"]);
  }
  // A link to a section lands once, clear of the bar.
  await checkStill("/library#library-browser", PHONE, [menu, "#library-browser"]);
  await checkStill("/gallery#gallery-collection-title", PHONE, [menu, "#gallery-collection-title"]);
  // A saved choice that is applied above the route leaves the route alone.
  const off = { storage: { "deception-world:zeus-button-enabled": "false" } };
  await checkStill("/world/ep/99", PHONE, ["h1"], off);

  {
    const { page, release, close } = await open("/ex-saga-driver", PHONE);
    const bar = () =>
      page.evaluate(() => {
        window.scrollTo({ top: 1500, behavior: "instant" });
        return document.querySelector(".exd-topbar").getBoundingClientRect().top;
      });
    assert.equal(await bar(), 0);
    await release();
    assert.equal(await bar(), 0, "the sticky bar stays once React is there");
    await close();
    console.log(`/ex-saga-driver: the bar stays while the page scrolls (${engine})`);
  }

  for (const action of ["wait", "scroll", "hide and return"]) {
    const { page, release, close } = await open("/riders/saga", PHONE);
    const tab = page.locator("#dossier-orbit-tab-dossier-index");
    assert.equal(await tab.getAttribute("aria-selected"), "false");
    await page.evaluate(() => {
      window.__presses = [];
      addEventListener("click", (event) => {
        if (event.target.closest('[role="tab"]')) window.__presses.push(event.isTrusted);
      });
    });
    await tab.tap();
    assert.deepEqual(await page.evaluate(() => window.__presses), [true]);
    if (action === "scroll") await page.mouse.wheel(0, 60);
    if (action === "hide and return") {
      await page.evaluate(() => {
        // Deliver both visibility events before a readiness poll can run.
        Object.defineProperty(document, "hidden", { configurable: true, value: true });
        try {
          document.dispatchEvent(new Event("visibilitychange"));
        } finally {
          Reflect.deleteProperty(document, "hidden");
        }
        document.dispatchEvent(new Event("visibilitychange"));
      });
    }
    await page.waitForTimeout(200);
    await release();
    const answered = action === "wait";
    assert.equal(await tab.getAttribute("aria-selected"), String(answered), action);
    assert.deepEqual(await page.evaluate(() => window.__presses), answered ? [true, false] : [true], action);
    await close();
    console.log(`/riders/saga: ${action} after an early press (${engine})`);
  }
  console.log(`hydration hand-over: ok (${engine})`);
} finally {
  await browser.close();
}
