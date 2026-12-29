// BASE_URL=http://127.0.0.1:18932 PW_BROWSER_EXECUTABLE=/path/to/chromium node scripts/verify-world-theme-video.mjs
// Runs against a local production preview. The external player is stubbed;
// no YouTube account, playback, or external requests are involved.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = new URL(process.env.BASE_URL || "http://127.0.0.1:18932");
assert.ok(["http:", "https:"].includes(base.protocol));
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(base.hostname));
const edUrl = "https://www.youtube.com/embed/fglwAtunAj4?playsinline=1";
const opUrl = "https://www.youtube-nocookie.com/embed/4Qh2xfLqa0g?playsinline=1&autoplay=1";
const dreamOpUrl = "https://www.youtube-nocookie.com/embed/9qevjbq4ELM?playsinline=1&autoplay=1";
const watchUrl = "https://www.youtube.com/watch?v=fglwAtunAj4";
const playerHosts = new Set([new URL(edUrl).hostname, new URL(opUrl).hostname]);
const openingPaths = new Set([new URL(opUrl).pathname, new URL(dreamOpUrl).pathname]);
const edPath = new URL(edUrl).pathname;
const frameSelector = `#ed iframe[src="${edUrl}"]`;
const watchLink = (page) => page.locator("#ed").getByRole("link", { name: /YouTubeで見る/ });
const browser = await chromium.launch({
  ...(process.env.PW_BROWSER_EXECUTABLE
    ? { executablePath: process.env.PW_BROWSER_EXECUTABLE }
    : { channel: process.env.PW_BROWSER_CHANNEL || "chrome" }),
  args: ["--disable-gpu", "--renderer-process-limit=2"],
});

const waitForWorld = (page) =>
  page.waitForFunction(
    () =>
      document.querySelector(".site-shell")?.getAttribute("data-mirage-boot") === "done" &&
      document.querySelector("#ed.theme-video") &&
      !document.querySelector("[data-opening-handoff-root]") &&
      !document.documentElement.hasAttribute("data-loading") &&
      !document.documentElement.hasAttribute("data-route-scroll-settling"),
  );

// Apply the same network boundary to the top page, child frames and new tabs.
async function worldSession(
  width,
  { height = 844, reducedMotion = "reduce", javaScriptEnabled = true, holdED } = {},
) {
  const phone = Math.min(width, height) < 600;
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: phone,
    isMobile: phone,
    serviceWorkers: "block",
    reducedMotion,
    javaScriptEnabled,
  });
  const requests = [];
  const openingRequests = [];
  const errors = [];
  context.on("weberror", (event) => errors.push(event.error().message));
  await context.routeWebSocket("**/*", (socket) => socket.close());
  await context.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    // Count unexpected preloads and alternate query strings even when blocked.
    if (playerHosts.has(url.hostname) && openingPaths.has(url.pathname)) openingRequests.push(url.href);
    if (playerHosts.has(url.hostname) && url.pathname === edPath) requests.push(url.href);
    if (!["GET", "HEAD"].includes(request.method())) return route.abort();
    if (url.origin === base.origin) return route.continue();
    if (url.href === watchUrl && request.resourceType() === "document") {
      return route.fulfill({ contentType: "text/html", body: "<title>Watch stub</title>" });
    }
    if (![edUrl, opUrl, dreamOpUrl].includes(url.href) || request.resourceType() !== "document")
      return route.abort();
    if (url.href === edUrl) {
      const outcome = await holdED;
      if (outcome === "abort") return route.abort("failed");
      if (outcome === "unavailable")
        return route.fulfill({ contentType: "text/html", body: "<p>Video unavailable</p>" });
    }
    return route.fulfill({
      contentType: "text/html",
      body: `<style>body{margin:0;display:grid;place-items:center;height:100vh}
        button{width:80px;height:48px}</style>
        <button aria-pressed="false" onclick="this.setAttribute('aria-pressed','true')">Play</button>`,
    });
  });
  return { context, page: await context.newPage(), requests, errors, phone, openingRequests };
}

// Other sections keep their native observations. For the ED, model either
// delayed delivery across a jump or no notification at all.
function controlEdObserver(page, mode) {
  return page.addInitScript((mode) => {
    window.IntersectionObserver = class extends IntersectionObserver {
      constructor(callback, options) {
        let outside;
        super((entries, observer) => {
          if (entries[0]?.target.id !== "ed") return callback(entries, observer);
          for (const entry of entries) {
            if (!entry.isIntersecting) {
              outside = entry;
              window.edObservedOutside = true;
            } else if (mode === "batch" && outside) {
              window.edBatchSent = true;
              callback([outside, entry], observer);
            }
          }
        }, options);
      }
    };
  }, mode);
}

// Locator clicks scroll off-screen controls into view, hiding landing errors.
async function hitPoint(locator) {
  const { x, y, hit } = await locator.evaluate((target) => {
    const box = target.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    return { x, y, hit: target.contains(document.elementFromPoint(x, y)) };
  });
  assert.ok(hit, `${locator} must be reachable without scrolling`);
  return { x, y };
}

async function openWatch(page, input) {
  const watch = watchLink(page);
  assert.equal(await watch.getAttribute("href"), watchUrl);
  const { x, y } = await hitPoint(watch);
  const [popup] = await Promise.all([
    page.waitForEvent("popup", { timeout: 5000 }),
    input === "keyboard"
      ? watch.press("Enter")
      : input === "tap"
        ? page.touchscreen.tap(x, y)
        : page.mouse.click(x, y),
  ]);
  await popup.waitForURL(watchUrl, { waitUntil: "domcontentloaded" });
  assert.equal(await popup.title(), "Watch stub");
  await popup.close();
  await page.bringToFront();
  assert.equal(page.url(), new URL("/world#ed", base).href);
}

async function playStub(page, input) {
  const frame = page.frameLocator(frameSelector);
  const play = frame.getByRole("button", { name: "Play" });
  await play.waitFor();
  if (input === "tap") {
    // The frame alone can receive the tap. Check the child's actual hit
    // area too, then require the single viewport tap to activate Play.
    await play.evaluate((button) => {
      if (!button.contains(document.elementFromPoint(innerWidth / 2, innerHeight / 2)))
        throw new Error("The player does not expose Play at the frame center");
    });
    const { x, y } = await hitPoint(page.locator(frameSelector));
    const viewport = page.viewportSize();
    if (viewport.width > viewport.height) {
      const frameBox = await page.locator(frameSelector).boundingBox();
      assert.ok(frameBox && frameBox.height >= 200 && frameBox.y + frameBox.height <= viewport.height + 3,
        "the landscape ED and its controls fit below the heading");
    }
    const box = await play.boundingBox();
    assert.ok(box && x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height,
      "the original viewport tap must land on Play without scrolling");
    await page.touchscreen.tap(x, y);
  } else {
    await watchLink(page).focus();
    await page.keyboard.press("Tab");
    await frame.locator("button:focus").waitFor({ timeout: 3000 });
    await page.keyboard.press("Enter");
  }
  await frame.getByRole("button", { name: "Play", pressed: true }).waitFor({ timeout: 3000 });
}

async function checkLanding(page, { noScript = false } = {}) {
  const landing = await page.locator("#ed").evaluate((section) => ({
    hash: location.hash,
    top: section.getBoundingClientRect().top,
    margin: parseFloat(getComputedStyle(section).scrollMarginTop),
    bar: document.querySelector(".topbar").getBoundingClientRect().bottom,
    linkTop: section.querySelector("header a").getBoundingClientRect().top,
    belowHeader:
      section.getBoundingClientRect().bottom -
      section.querySelector("header").getBoundingClientRect().bottom,
  }));
  assert.equal(decodeURIComponent(landing.hash), "#ed");
  assert.ok(
    Math.abs(landing.top - landing.margin) <= 3 &&
      landing.top >= landing.bar &&
      landing.linkTop - 5 >= landing.bar,
    `#ed aligns below the header: ${JSON.stringify(landing)}`,
  );
  if (noScript) {
    assert.equal(await page.locator("#ed iframe").count(), 0);
    assert.ok(Math.abs(landing.belowHeader) < 1, "no empty player slot without JavaScript");
  } else {
    assert.ok(
      (await page.locator(frameSelector).boundingBox()).height >= 200,
      "#ed keeps the 200px floor",
    );
  }
}

// A first in-app visit renders the annex headings alone. Its deferred chapters
// expand immediately above the ED, well after the initial hash scroll can finish.
async function checkDeferredAnnex(action) {
  const { context, page, requests, errors } = await worldSession(390);
  const gate = Promise.withResolvers();
  const isAnnex = (url) =>
    url.origin === base.origin && /\/assets\/world-annex-[\w-]+\.js$/.test(url.pathname);
  const isAnnexRequest = (request) => isAnnex(new URL(request.url()));
  const visibleFocus = (selector) => {
    const focus = document.activeElement;
    if (location.hash !== "#ed" || !focus?.matches(selector)) return false;
    const rect = focus.getBoundingClientRect();
    return (
      rect.top >= document.querySelector(".topbar").getBoundingClientRect().bottom &&
      rect.bottom <= innerHeight &&
      focus.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
    );
  };
  let requested = false;
  try {
    page.on("request", (request) => {
      requested ||= isAnnexRequest(request);
    });
    await page.route(isAnnex, async (route) => {
      if (await gate.promise) await route.fallback();
      else await route.abort();
    });
    await page.goto(new URL("/", base).href);
    await page.waitForFunction(
      () =>
        !document.documentElement.hasAttribute("data-loading") &&
        document.querySelector('.command-deck-scene-buttons[role="tablist"]') &&
        document
          .querySelector('.command-deck[data-scene="world"] .command-deck-enter')
          ?.getAnimations().length === 0,
    );
    const entry = await page.evaluateHandle(() => document);
    await page.locator('.command-deck-enter[href="/world"]').tap();
    await page.waitForURL((url) => url.pathname === "/world");
    await waitForWorld(page);
    assert.ok(await entry.evaluate((original) => original === document), "in-app entry");
    assert.deepEqual(requests, []);
    await page.evaluate(() => {
      location.hash = "ed";
    });
    await page.frameLocator(frameSelector).getByRole("button").waitFor();
    const player = await page.locator(frameSelector).elementHandle();
    if (!requested) await page.waitForRequest(isAnnexRequest);
    const roster = page.locator("#cast-roster .wa-roster > li").first();
    assert.equal(await roster.count(), 0, "chapters must still be pending");
    await checkLanding(page);
    const before = await page.evaluate(() => document.documentElement.scrollHeight);
    let destination;
    if (action === "skip") {
      await page.locator(".dw-skip-link").focus();
      await page.keyboard.press("Enter");
      destination = "main h1";
    } else if (action === "tab" || action === "return") {
      await playStub(page, "keyboard");
      await page.keyboard.press("Tab");
      destination = '.finale-section a[href="#top"]';
    } else if (action === "home") {
      await watchLink(page).focus();
      // Use the platform shortcut for the start of the document.
      await page.keyboard.press(process.platform === "darwin" ? "Meta+ArrowUp" : "Control+Home");
      await page.waitForFunction(() => location.hash === "#ed" && scrollY === 0);
    }
    if (destination) await page.waitForFunction(visibleFocus, destination);
    if (action === "return") {
      await page.keyboard.press("Shift+Tab");
      destination = frameSelector;
      await page.waitForFunction(visibleFocus, destination);
    }
    gate.resolve(true);
    await roster.waitFor({ state: "attached" });
    const after = await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return document.documentElement.scrollHeight;
    });
    assert.ok(after > before + 844, "the deferred chapters expanded");
    if (destination)
      assert.ok(await page.evaluate(visibleFocus, destination), "keep the new focus in view");
    if (action === "home") {
      assert.equal(await page.evaluate(() => scrollY), 0, "keep the reader at the top");
      assert.equal(new URL(page.url()).hash, "#ed");
    }
    if (action === "stay" || action === "return") await checkLanding(page);
    if (action === "return")
      assert.equal(
        await page.frameLocator(frameSelector).locator('button:focus[aria-pressed="true"]').count(),
        1,
        "keep focus and the player state on return",
      );
    assert.ok(
      await player.evaluate((original) => original === document.querySelector("#ed iframe")),
      "chapter expansion keeps the same player",
    );
    assert.deepEqual(requests, [edUrl]);
    assert.deepEqual(errors, []);
    console.log(`PASS: / to /world, #ed through deferred chapters (${action})`);
  } finally {
    gate.resolve(false);
    await context.close();
  }
}

// Keyboard users can leave ED while the server document is waiting for JS.
// Releasing the entry must preserve both the scroll and the focused DOM node.
async function checkEarlyQuoteFocus() {
  const { page, context, errors } = await worldSession(390);
  const gate = Promise.withResolvers();
  const held = new Set();
  try {
    await page.route(
      (url) => url.origin === base.origin && /\/assets\/index-[\w-]+\.js$/.test(url.pathname),
      async (route) => {
        held.add(route.request().url());
        await gate.promise;
        return route.continue();
      },
    );
    const url = new URL("/world#ed", base).href;
    await page.goto(url, { waitUntil: "domcontentloaded" });
    const entry = await page.locator('body > script[type="module"][src^="/assets/"]').evaluate((el) => el.src);
    assert.ok(held.has(entry), "the actual application entry is delayed");
    await page.waitForFunction(() => {
      const box = document.querySelector("#ed header a")?.getBoundingClientRect();
      return scrollY > 0 && box?.top >= 0 && box.top < innerHeight;
    });
    await page.keyboard.press("Tab");
    await page.locator("#ed header a:focus").waitFor();
    const rail = page.locator("#world-quotes-rail:focus");
    for (let i = 0; i < 6 && !(await rail.count()); i++) await page.keyboard.press("Shift+Tab");
    const current = await rail.elementHandle();
    const visible = (node) => {
      const r = node.getBoundingClientRect();
      return node === document.activeElement && node.isConnected &&
        r.top >= document.querySelector(".topbar").getBoundingClientRect().bottom && r.bottom <= innerHeight;
    };
    await page.waitForFunction(visible, current);
    gate.resolve();
    await waitForWorld(page);
    await page.locator(frameSelector).waitFor({ state: "attached" });
    await page.waitForTimeout(1500);
    assert.ok(await current.evaluate(visible), "hydration keeps the original focused rail in view");
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction(() => document.querySelector("#quotes output")?.textContent.startsWith("02 /"));
    assert.ok(await current.evaluate(visible), "the hydrated rail still handles arrow keys");
    assert.equal(page.url(), url);
    assert.deepEqual(errors, []);
    console.log("PASS delayed #ed entry keeps the reader on the previous quote");
  } finally {
    gate.resolve();
    await context.close();
  }
}

async function checkEarlyOpening(path, expectedUrl, { keyboard = false, repeat = false } = {}) {
  const { context, page, openingRequests, errors } = await worldSession(390);
  const gate = Promise.withResolvers();
  const isEntry = (url) => url.origin === base.origin && /\/assets\/index-[\w-]+\.js$/.test(url.pathname);
  try {
    await page.route(isEntry, async (route) => {
      await gate.promise;
      return route.continue().catch(() => {});
    });
    const entry = page.waitForRequest((request) => isEntry(new URL(request.url())));
    await page.goto(new URL(`${path}#op`, base).href, { waitUntil: "commit" });
    const app = page.locator('body > script[type="module"][src^="/assets/"]');
    assert.equal(await app.evaluate((script) => script.src), (await entry).url());
    const play = page.locator("#op .theme-video-play");
    await play.waitFor();
    const { x, y } = await hitPoint(play);
    const activate = () => keyboard ? play.press("Enter") : page.touchscreen.tap(x, y);
    await activate();
    assert.equal(await page.locator("#op details[open]").count(), 1, "early activation is preserved");
    if (repeat) {
      await activate();
      assert.equal(await page.locator("#op details[open]").count(), 1, "a second Play keeps the pending request");
    }
    assert.equal(await page.locator("#op iframe").count(), 0);
    assert.deepEqual(openingRequests, []);

    // A reader can move to the existing watch link while the application is still loading.
    const watch = page.locator("#op header a");
    if (keyboard) await watch.focus();
    gate.resolve();
    const frame = page.locator(`#op iframe[src="${expectedUrl}"]`);
    await frame.waitFor();
    await page.frameLocator(`#op iframe[src="${expectedUrl}"]`).getByRole("button", { name: "Play" }).waitFor();
    assert.deepEqual(openingRequests, [expectedUrl]);
    if (keyboard) assert.equal(await watch.evaluate((node) => document.activeElement === node), true);
    assert.deepEqual(errors, []);
    console.log(`PASS ${path}: early OP ${repeat ? "double " : ""}${keyboard ? "keyboard activation" : "tap"} starts one player after hydration`);
  } finally {
    gate.resolve();
    await context.close();
  }
}

try {
  await checkEarlyQuoteFocus();
  await checkEarlyOpening("/world", opUrl);
  await checkEarlyOpening("/dream-chapter", dreamOpUrl, { keyboard: true });
  await checkEarlyOpening("/world", opUrl, { repeat: true });
  await checkEarlyOpening("/world", opUrl, { repeat: true, keyboard: true });
  for (const width of [320, 390, 1280]) {
    const { context, page, requests, errors, openingRequests } = await worldSession(width);
    try {
      if (width === 390) await controlEdObserver(page, "batch");
      await page.goto(new URL("/world", base).href, { waitUntil: "domcontentloaded" });
      const ed = page.locator("#ed.theme-video");
      const placeholder = ed.locator(".theme-video-placeholder");
      await placeholder.waitFor({ state: "visible" });
      // Wait for the hydrated World route and release of its scroll lock,
      // not just for server HTML to appear under an active route transition.
      await waitForWorld(page);
      if (width === 390) await page.waitForFunction(() => window.edObservedOutside);
      await page.waitForTimeout(700);
      assert.equal(await page.evaluate(() => window.scrollY), 0, "starts at the top");
      assert.equal(await ed.locator("iframe").count(), 0, "no ED iframe on the initial visit");
      assert.deepEqual(requests, [], "no ED request before scrolling");
      const dimensions = await placeholder.boundingBox();
      assert.ok(
        dimensions && dimensions.width > 0 && dimensions.height >= 200,
        "the space is reserved",
      );
      const play = page.locator("#op .theme-video-play");
      assert.equal(await page.locator("#op iframe").count(), 0);
      assert.deepEqual(openingRequests, []);
      const before = await play.boundingBox();
      const request = page.waitForRequest(opUrl);
      if (width === 1280) await play.press("Enter");
      else await play.tap();
      await request;
      assert.deepEqual(openingRequests, [opUrl]);
      const opening = page.locator("#op iframe");
      assert.equal(await opening.getAttribute("src"), opUrl);
      await page.waitForFunction(() => document.activeElement === document.querySelector("#op iframe"));
      const after = await opening.boundingBox();
      assert.ok(before && after && Math.abs(before.height - after.height) < 1 && Math.abs(before.width - after.width) < 1);
      assert.ok(after.height >= 200 && after.y + after.height <= (await page.locator("#story h2").first().boundingBox()).y);
      const watch = watchLink(page);
      assert.equal(await watch.getAttribute("href"), watchUrl);
      assert.equal(
        await watch.getAttribute("aria-label"),
        "なとり「ヘルプミーテイクミー」をYouTubeで見る（別タブ）",
      );
      assert.equal((await watch.innerText()).trim().replace(/\s+/g, " "), "YouTubeで見る ↗");

      // Test scrolling separately from hash navigation, so a scroll-jump
      // problem is distinguishable from a player-mount problem.
      const iframe = page.locator(frameSelector);
      await Promise.all([
        page.waitForResponse((response) => response.url() === edUrl),
        ed.evaluate((section) => {
          section.scrollIntoView({ block: "start", behavior: "instant" });
        }),
        iframe.waitFor({ state: "visible" }),
      ]);
      assert.equal(await page.evaluate(() => location.hash), "", "normal scroll needs no hash");
      assert.deepEqual(requests, [edUrl], "the ED is requested once");
      if (width === 390) assert.equal(await page.evaluate(() => window.edBatchSent), true);
      const frame = await iframe.boundingBox();
      assert.ok(Math.abs(frame.width - dimensions.width) < 1);
      assert.ok(Math.abs(frame.height - dimensions.height) < 1, "player does not shift the layout");
      await watch.focus();
      assert.equal(await watch.evaluate((node) => document.activeElement === node), true);
      if (width === 1280) await playStub(page, "keyboard");
      if (width < 600) {
        const sameDocument = await context.newPage();
        await controlEdObserver(sameDocument, "silent");
        await sameDocument.goto(new URL("/world", base).href, {
          waitUntil: "domcontentloaded",
        });
        await waitForWorld(sameDocument);
        await sameDocument.waitForFunction(() => window.edObservedOutside);
        assert.equal(await sameDocument.locator("#ed iframe").count(), 0);
        await Promise.all([
          sameDocument.waitForResponse((response) => response.url() === edUrl),
          sameDocument.evaluate(
            (hash) => {
              location.hash = hash;
            },
            width === 320 ? "ed" : "%65d",
          ),
        ]);
        await sameDocument.locator(frameSelector).waitFor();
        await checkLanding(sameDocument);
        await sameDocument.close();
        assert.deepEqual(requests, [edUrl, edUrl], "one player per document");
      }
      assert.deepEqual(errors, []);
      console.log(`PASS ${width}: no initial ED, reserved footprint, scroll and fallback`);
    } finally {
      await context.close();
    }
  }

  // A fresh context must land correctly even before the player responds.
  for (const [width, height, outcome, reducedMotion] of [
    [320, 844, "abort"],
    [390, 844, "success"],
    [667, 320, "success"],
    [812, 375, "success", "no-preference"],
    [1280, 844, "unavailable"],
  ]) {
    const gate = Promise.withResolvers();
    const { context, page, requests, errors, phone } = await worldSession(width, {
      height,
      reducedMotion,
      holdED: gate.promise,
    });
    try {
      if (width === 390) await controlEdObserver(page, "silent");
      const [request] = await Promise.all([
        page.waitForRequest((request) => request.url() === edUrl),
        page.goto(new URL("/world#ed", base).href, { waitUntil: "domcontentloaded" }),
      ]);
      await waitForWorld(page);
      await checkLanding(page);
      await page.waitForTimeout(900);
      await checkLanding(page);
      const watch = watchLink(page);
      if (phone && width > height) {
        await page.keyboard.press("Tab");
        assert.ok(await watch.evaluate((node) => document.activeElement === node), "Tab to watch");
        await checkLanding(page);
      }
      await openWatch(page, "keyboard");
      if (phone) await openWatch(page, "tap");
      await watch.focus();
      await checkLanding(page);
      const settled = page.waitForEvent(outcome === "abort" ? "requestfailed" : "requestfinished", {
        predicate: (candidate) => candidate === request,
        timeout: 10000,
      });
      gate.resolve(outcome);
      await settled;
      if (outcome !== "abort")
        await page
          .frameLocator(frameSelector)
          .getByText(outcome === "success" ? "Play" : "Video unavailable")
          .waitFor();
      await checkLanding(page);
      assert.equal(await watch.evaluate((node) => document.activeElement === node), true);
      if (outcome === "success") {
        await playStub(page, "tap");
      } else {
        await openWatch(page, "keyboard");
        if (phone) await openWatch(page, "tap");
      }
      assert.deepEqual(requests, [edUrl], "a slow or failed player must not retry on its own");
      assert.deepEqual(errors, []);
      console.log(`PASS ${width}: cold #ed, delayed ${outcome}, persistent watch link`);
    } finally {
      gate.resolve("abort");
      await context.close();
    }
  }

  for (const action of ["stay", "skip", "tab", "return", "home"]) await checkDeferredAnnex(action);

  for (const [width, height, reducedMotion] of [
    [320, 844, "reduce"],
    [1280, 800, "no-preference"],
  ]) {
    const { page, context, requests } = await worldSession(width, {
      height,
      reducedMotion,
      javaScriptEnabled: false,
    });
    try {
      const html = await page.goto(new URL("/world#ed", base).href);
      assert.equal(html.status(), 200);
      assert.ok((await html.text()).includes(watchUrl));
      await checkLanding(page, { noScript: true });
      await openWatch(page, width < 600 ? "tap" : "click");
      assert.deepEqual(requests, [], "no ED iframe is needed without JavaScript");
    } finally {
      await context.close();
    }
  }

  for (const missing of ["deleted", "undefined"]) {
    const { page, context, requests, errors } = await worldSession(1280);
    try {
      await page.addInitScript((missing) => {
        if (missing === "deleted") delete window.IntersectionObserver;
        else window.IntersectionObserver = undefined;
      }, missing);
      await page.goto(new URL("/world", base).href, { waitUntil: "domcontentloaded" });
      await waitForWorld(page);
      await page.locator(frameSelector).waitFor({ state: "attached" });
      await page.evaluate(() => {
        location.hash = "ed";
      });
      await checkLanding(page);
      await playStub(page, "keyboard");
      assert.deepEqual(requests, [edUrl]);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
  console.log("PASS: server fallback link without JavaScript and missing IntersectionObserver");
} finally {
  await browser.close();
}
