// Start this against a fresh local production preview to cover cold and warm SSR.
// BASE_URL=http://127.0.0.1:8082 CHROMIUM=/usr/bin/chromium node scripts/verify-startup-reading.mjs
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";
import { analyzeStartupBundle } from "./verify-startup-bundle.mjs";

const base = new URL(checkedUrl(process.env.BASE_URL || "http://127.0.0.1:8082"));
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(base.hostname), "Loopback preview only");
const url = (path) => new URL(path, base).href;
const browser = await chromium.launch(
  process.env.CHROMIUM
    ? { executablePath: process.env.CHROMIUM }
    : { channel: process.env.PW_BROWSER_CHANNEL || "chrome" },
);
const results = [];
const enter = 'a.command-deck-enter[href="/world"]';
const worldLink = `${enter}:visible, .home-works-fallback a[href="/world"]:visible`;
const worksLink = 'a.cine-work-index[href="/?view=works"]:visible';
const episode = "/world/ep/01";
const worldEntryKey = "deception-world:world-entry:v1";
const libraryHeading = /世界を辿る、資料を見つける。/;

// With scripting disabled the page may never run a requestAnimationFrame callback.
async function until(read, description) {
  const deadline = Date.now() + 15000;
  do {
    const result = await read();
    if (result) return result;
    await delay(60);
  } while (Date.now() < deadline);
  assert.fail(description);
}

const center = (locator) =>
  locator.evaluate((el) =>
    el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" }),
  );

async function visit(page, path) {
  const response = await page.goto(url(path), { waitUntil: "domcontentloaded" });
  assert.equal(response?.status(), 200, path);
  assert.ok(
    await page.locator('script[type="module"][src^="/assets/"]').count(),
    "Expected a production build",
  );
  const landed = new URL(page.url());
  assert.equal(landed.origin, base.origin);
  if (path === "/?opening=1") {
    assert.equal(landed.pathname, "/");
    assert.match(landed.search, /^\?opening=(1|true)$/);
  } else assert.equal(landed.href, url(path));
}

async function follow(page, selector, path) {
  const link = page.locator(selector);
  if (await page.evaluate(() => matchMedia("(scripting: none)").matches)) {
    await center(link);
    const point = await until(
      () =>
        link.evaluate((el) => {
          const box = el.getBoundingClientRect();
          const x = box.left + box.width / 2,
            y = box.top + box.height / 2;
          return el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
            el.contains(document.elementFromPoint(x, y))
            ? { x, y }
            : null;
        }),
      `Unreachable link to ${path}`,
    );
    await page.mouse.click(point.x, point.y);
  } else await link.click();
  await page.waitForURL(url(path), { waitUntil: "domcontentloaded" });
}

async function readable(page, selector, expected) {
  const element = page.locator(selector);
  await element.waitFor({ state: "visible" });
  // A streamed S: segment can contain all the right text inside a hidden wrapper.
  await center(element);
  assert.match((await element.innerText()).replace(/\s/g, ""), expected, page.url());
  await until(
    () =>
      page.evaluate((query) => {
        const node = document.querySelector(query);
        const rect = node?.getBoundingClientRect();
        return (
          rect?.bottom > 0 &&
          rect.top < innerHeight &&
          node.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
          !document.documentElement.hasAttribute("data-loading")
        );
      }, selector),
    `Unreadable ${selector} at ${page.url()}`,
  );
}

async function scroll(page) {
  const before = await page.evaluate(() => scrollY);
  await page.mouse.move(192, 520);
  await page.mouse.wheel(0, 420);
  await until(
    () => page.evaluate((y) => scrollY > y + 60, before),
    `Scroll locked at ${page.url()}`,
  );
}

async function back(page, path, selector) {
  await page.goBack({ waitUntil: "domcontentloaded" });
  await page.waitForURL(url(path), { waitUntil: "domcontentloaded" });
  await page.locator(selector).waitFor({ state: "visible" });
}

async function enterWithoutScripts(page) {
  // The same replay URL can stream direct links on first load, then return
  // the completed title with its native 作品を選ぶ link on Back.
  const viaWorks =
    new URL(page.url()).searchParams.has("opening") && (await page.locator(worksLink).isVisible());
  if (viaWorks) await follow(page, worksLink, "/?view=works");
  const previous = page.url();
  await follow(page, worldLink, "/world");
  await readable(page, ".hero#top h1", /世界は、欺瞞でできている。/);
  return { previous, viaWorks };
}

async function readEpisode(page) {
  await follow(page, `a.episode-page-link[href="${episode}"]`, episode);
  await readable(page, "#episode-title", /EP\.01HIDE-AND-SEEK/);
  await scroll(page);
  await readable(page, "#ep-story .ep-prose .ep-lead", /碧栄/);
  await back(page, "/world", ".hero#top h1");
}

async function waitForLibraryHeading(page) {
  // During the handoff React can retain a hidden copy of the previous
  // subtree for a frame. Fail on duplicate visible headings, and require
  // the old tree to be gone before interacting with the new document.
  await page.waitForFunction(() => {
    const headings = [...document.querySelectorAll("#library-main h1")];
    const visible = headings.filter((node) => node.checkVisibility({ visibilityProperty: true }));
    if (visible.length > 1) throw new Error("Duplicate visible Library headings");
    return (
      document.documentElement.dataset.worldPageVisible === "true" &&
      document.querySelectorAll("#library-main").length === 1 &&
      headings.length === 1 &&
      visible.length === 1
    );
  });
  await page.locator('html[data-world-page-visible="true"] #library-main h1').waitFor();
  await readable(page, "#library-main h1", libraryHeading);
}

// Choose an actual static dependency, not a speculative preload or a lazy route.
// The file names and chunk boundaries can change on every production build.
async function sharedStartupModule(page, entry) {
  const { criticalModules } = await analyzeStartupBundle({
    html: await page.content(),
    pageUrl: page.url(),
    readAsset: async (key) => {
      const asset = new URL(key, base);
      assert.equal(asset.origin, base.origin);
      const response = await fetch(asset, { redirect: "error", signal: AbortSignal.timeout(15000) });
      assert.ok(response.ok, `Failed to read ${key}`);
      return Buffer.from(await response.arrayBuffer());
    },
  });
  const main = criticalModules.find((item) => url(item.module) === entry);
  const shared = criticalModules.find((item) => main?.dependencies.includes(item.module));
  assert.ok(shared, "Expect a separate static import of the application entry");
  return url(shared.module);
}

async function checkStartupRecovery(page, documents, target, kind) {
  const notice = page.locator("#startup-recovery");
  const archive = notice.locator("a[data-archive]");
  const inactive = async () => {
    await notice.waitFor({ state: "hidden" });
    assert.equal(await archive.getAttribute("href"), null);
  };
  let blocked = 0;
  const denyScript = (route) => {
    blocked++;
    return route.abort("failed");
  };
  const start = documents.length;
  // Reject just one script. Inline SSR and the recovery controls must still run.
  await page.route(target, denyScript);
  for (const path of ["/", "/library"]) {
    const before = blocked;
    await visit(page, path);
    // A refused script should not have to wait for the 12 s stall fallback.
    await notice.waitFor({ state: "visible", timeout: 5000 });
    await page.waitForFunction(
      () => performance.getEntriesByName("entry-failure-handled").length > 0,
      undefined,
      { timeout: 2000 },
    );
    assert.ok(blocked > before, `Expected the ${kind} request to fail at ${path}`);
    assert.equal(await archive.getAttribute("href"), "/world");
    assert.ok(await archive.isVisible());
    if (path === "/") {
      await notice.locator("button[data-dismiss]").click();
      await inactive();
      await page.locator(worldLink).waitFor();
    }
  }
  await readable(page, "#library-main h1", libraryHeading);
  await scroll(page);
  assert.deepEqual(
    documents.slice(start),
    [url("/"), url("/library")],
    "Unexpected automatic reload",
  );

  await page.unroute(target, denyScript);
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.url() === url("/library") && r.request().isNavigationRequest()),
    notice.locator("button[data-reload]").click(),
  ]);
  assert.equal(response.status(), 200);
  await waitForLibraryHeading(page);
  await inactive();
  await readable(page, "#library-main h1", libraryHeading);
  const navigation = await page.evaluate(() => performance.getEntriesByType("navigation")[0].type);
  assert.equal(navigation, "reload");
  assert.deepEqual(documents.slice(start + 2), [url("/library")]);
  results.push({
    javaScriptEnabled: true,
    flow: `${kind} failure → dismiss → library ${kind} failure → manual reload`,
    [kind]: new URL(target).pathname,
    blocked,
    navigation,
    status: response.status(),
    recovered: page.url(),
  });
}

async function checkStalePublicDocument() {
  const path = "/world";
  const target = url(`${path}#poster-stage`);
  const response = await fetch(url(path), {
    headers: { accept: "text/html" },
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("vercel-cdn-cache-control") ?? "", /stale-while-revalidate/);
  const html = await response.text();
  const entry = html.match(
    /<script type="module" async="" src="(\/assets\/index-[\w-]{8}\.js)"/,
  )?.[1];
  assert.ok(entry, "Expected the production startup module");
  const retiredEntry = "/assets/index-dwOld206.js";
  const retiredDependency = "/assets/startup-shared-dwOld206.js";
  const staleHtml = html.replaceAll(entry, retiredEntry);

  for (const missing of [retiredEntry, retiredDependency]) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    try {
      await context.addInitScript(() => {
        document.addEventListener("deception-world:startup-ready", () =>
          performance.mark("startup-ready"),
        );
      });
      const documents = [];
      let misses = 0;
      // The shared cache keeps serving the old shell for the bare URL. It
      // leaves requests with a query to the current production preview.
      await context.route("**/*", (route) => {
        const request = route.request();
        const location = new URL(request.url());
        if (location.origin !== base.origin || request.method() !== "GET") return route.abort();
        if (request.isNavigationRequest() && location.pathname === path) {
          documents.push(location.search);
          if (documents.length > 2) return route.abort();
          if (!location.search) return route.fulfill({ contentType: "text/html", body: staleHtml });
        }
        if (location.pathname === missing) {
          misses++;
          return route.fulfill({ status: 404, body: "retired chunk" });
        }
        if (location.pathname === retiredEntry) {
          // A browser can still have the old entry, while an import from it
          // has been retired. The native entry script then fails as a unit.
          return route.fulfill({
            contentType: "text/javascript",
            body: `import ${JSON.stringify(retiredDependency)};`,
          });
        }
        return route.continue();
      });
      const page = await context.newPage();
      const shell = await page.goto(target, { waitUntil: "commit" });
      assert.equal(shell?.status(), 200);
      const notice = page.locator("#startup-recovery");
      await notice.waitFor({ state: "visible" });
      assert.ok(misses > 0);
      assert.deepEqual(documents, [""], "A missing startup module must not navigate on its own");
      await page.locator(".hero#top h1").waitFor();
      const historyLength = await page.evaluate(() => {
        // A formerly hydrated entry already has the router's history key.
        const key = "world-before-release";
        history.replaceState({ __TSR_index: 0, __TSR_key: key, key, reader: "kept" }, "", location.href);
        return history.length;
      });

      const [fresh] = await Promise.all([
        page.waitForResponse((result) =>
          result.request().isNavigationRequest() && new URL(result.url()).pathname === path,
        ),
        notice.getByRole("button", { name: "ページを再読み込み" }).press("Enter"),
      ]);
      assert.match(new URL(fresh.url()).search, /^\?__dw_startup_reload=[a-z0-9]+$/);
      assert.equal(fresh.status(), 200);
      assert.equal(await fresh.headerValue("vercel-cdn-cache-control"), null);
      await page.waitForFunction(() => performance.getEntriesByName("startup-ready").length === 1);
      await notice.waitFor({ state: "hidden" });
      assert.equal(await page.locator('body > script[type="module"]').getAttribute("src"), entry);
      assert.equal(page.url(), target);
      assert.deepEqual(
        await page.evaluate(() => [
          history.length,
          history.state.__TSR_key,
          history.state.reader,
          performance.getEntriesByType("navigation")[0].type,
        ]),
        [historyLength, "world-before-release", "kept", "reload"],
      );
      assert.equal(documents.length, 2);
      results.push({
        flow: "stale public HTML → reader reload → current startup",
        missing,
        recovered: page.url(),
      });
    } finally {
      await context.close();
    }
  }
}

// A modulepreload can stall before React starts. Inspect the document's live
// capture listeners without patching the page or reading React's private keys.
async function documentCapture(page) {
  const session = await page.context().newCDPSession(page);
  try {
    const { result } = await session.send("Runtime.evaluate", { expression: "document" });
    const { listeners } = await session.send("DOMDebugger.getEventListeners", {
      objectId: result.objectId,
    });
    return ["click", "keydown"].filter((type) =>
      listeners.some((listener) => listener.type === type && listener.useCapture),
    );
  } finally {
    await session.detach();
  }
}

async function checkPendingHydration(page, documents, action) {
  const reload = action === "reload";
  // Distinct queries force real document loads. Network requests omit the fragment.
  const query = reload ? "saga" : "world";
  const requestUrl = url(`/library?q=${query}`);
  const target = `${requestUrl}#library-main`;
  const routeModule = /\/assets\/library-route-page-[\w-]{8}\.js$/;
  const gate = Promise.withResolvers();
  let capture;
  let held = false;
  const defer = async (route) => {
    held = true;
    await gate.promise;
    await route.continue().catch(() => {});
  };
  const count = documents.length;
  await page.route(routeModule, defer);
  try {
    await visit(page, target);
    const notice = page.locator("#startup-recovery");
    await notice.waitFor({ state: "visible", timeout: 25000 });
    // TanStack's StartClient sets its options inside hydrateRoot(document)
    // before awaiting the route module and mounting RootDocument.
    await page.waitForFunction(() => Boolean(window.__TSS_START_OPTIONS__));
    capture = await documentCapture(page);
    assert.deepEqual(capture, ["click", "keydown"]);
    assert.ok(held, "The Library module did not stall");
    assert.equal(
      await page.evaluate(() => performance.getEntriesByName("startup-ready").length),
      0,
    );
    assert.deepEqual(documents.slice(count), [requestUrl]);
    const button = notice.locator(`button[data-${action}]`);
    if (reload) {
      // The keyboard activation must request a new document before release.
      const [request] = await Promise.all([
        page.waitForRequest((r) => r.isNavigationRequest() && r.frame() === page.mainFrame(), {
          timeout: 5000,
        }),
        button.press("Enter", { noWaitAfter: true }),
      ]);
      assert.equal(request.url(), requestUrl);
    } else {
      await button.press("Enter");
      await notice.waitFor({ state: "hidden", timeout: 3000 });
      await readable(page, "#library-main h1", libraryHeading);
    }
  } finally {
    gate.resolve();
    await page.unroute(routeModule, defer);
  }
  const navigation = reload ? "reload" : "navigate";
  await page.waitForFunction(
    (type) =>
      performance.getEntriesByType("navigation")[0]?.type === type &&
      performance.getEntriesByName("startup-ready").length > 0,
    navigation,
  );
  await waitForLibraryHeading(page);
  assert.equal(await page.locator("#startup-recovery").isVisible(), false);
  assert.equal(await page.locator("#library-search").inputValue(), query);
  assert.equal(page.url(), target);
  assert.deepEqual(documents.slice(count), reload ? [requestUrl, requestUrl] : [requestUrl]);
  results.push({
    javaScriptEnabled: true,
    flow: `stalled hydration → Enter (${action}) → startup`,
    capture,
    navigation,
    recovered: page.url(),
  });
}

async function checkReading(javaScriptEnabled) {
  const context = await browser.newContext({
    javaScriptEnabled,
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  try {
    // Keep requests local. The repeated reads exercise the server's module cache.
    await context.route("**/*", (route) =>
      new URL(route.request().url()).origin === base.origin ? route.continue() : route.abort(),
    );
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    if (javaScriptEnabled) {
      await page.addInitScript(() => {
        document.addEventListener("deception-world:startup-ready", () =>
          performance.mark("startup-ready"),
        );
        window.addEventListener(
          "error",
          (event) => {
            if (!event.target?.matches?.('body > script[type="module"][src]')) return;
            const notice = document.getElementById("startup-recovery");
            if (notice?.hidden)
              setTimeout(() => {
                if (!notice.hidden) performance.mark("entry-failure-handled");
              }, 0);
          },
          { capture: true },
        );
      });
      const documents = [];
      page.on("request", (request) => {
        if (request.isNavigationRequest() && request.frame() === page.mainFrame())
          documents.push(request.url());
      });
      await visit(page, "/");
      // This role is added only once the dashboard is interactive.
      await page.locator('.command-deck[data-scene="world"] [role="tablist"]').waitFor();
      await page.waitForFunction(() => performance.getEntriesByName("startup-ready").length > 0);
      const entry = await page
        .locator('body > script[type="module"][src^="/assets/"]')
        .evaluate((el) => el.src);
      const shared = await sharedStartupModule(page, entry);
      assert.equal(await page.locator("#startup-recovery").isVisible(), false);
      assert.equal(await page.locator("#startup-recovery a[data-archive][href]").count(), 0);
      // Both tabs start at bare / before World has been entered. Only the
      // original tab clicks the entrance; the other must resume on reload.
      const oldEntrance = await context.newPage();
      oldEntrance.setDefaultTimeout(15000);
      await visit(oldEntrance, "/");
      await oldEntrance.locator(worldLink).waitFor();
      await page.bringToFront();
      await follow(page, enter, "/world");
      await page.locator('html[data-world-page-visible="true"]:not([data-loading])').waitFor();
      await readable(page, ".hero#top h1", /世界は、欺瞞でできている。/);
      await readEpisode(page);
      assert.deepEqual(documents, [url("/")], "Expected in-app navigation after hydration");
      results.push({ javaScriptEnabled, flow: "dashboard → world → episode → Back" });
      await page.waitForFunction((key) => localStorage.getItem(key) === "1", worldEntryKey);
      assert.equal(oldEntrance.url(), url("/"));
      await oldEntrance.bringToFront();
      await oldEntrance.reload({ waitUntil: "commit" }).catch((error) => {
        if (!/ERR_ABORTED|interrupted|cancelled/i.test(String(error))) throw error;
      });
      await oldEntrance.waitForURL(url("/world"));
      await readable(oldEntrance, ".hero#top h1", /世界は、欺瞞でできている。/);
      await oldEntrance.close();
      await page.bringToFront();
      results.push({ javaScriptEnabled, flow: "another tab enters World → bare root reload resumes in World" });

      // The following fault injection intentionally targets the first-visit
      // document. Reset only its preference, preserving the warm server/cache
      // and all of the original recovery assertions.
      await page.evaluate((key) => localStorage.removeItem(key), worldEntryKey);
      await checkStartupRecovery(page, documents, entry, "entry");
      await checkStartupRecovery(page, documents, shared, "shared");
      await checkPendingHydration(page, documents, "dismiss");
      await checkPendingHydration(page, documents, "reload");
    } else {
      let currentCase;
      page.on("framenavigated", (frame) => {
        if (frame === page.mainFrame()) console.error(`[no-js ${currentCase}] ${frame.url()}`);
      });
      for (const pass of ["first", "repeat"]) {
        for (const path of ["/", "/?opening=1"]) {
          currentCase = `${pass} ${path}`;
          await visit(page, path);
          const { previous, viaWorks } = await enterWithoutScripts(page);
          await scroll(page);
          if (path === "/") await readEpisode(page);
          currentCase += " Back";
          await back(page, previous, `${worldLink}, ${worksLink}`);
          const { viaWorks: backViaWorks } = await enterWithoutScripts(page);
          results.push({ javaScriptEnabled, pass, path, viaWorks, backViaWorks });
        }
        currentCase = `${pass} /library`;
        await visit(page, "/library");
        await readable(page, "#library-main h1", libraryHeading);
        await scroll(page);
        await follow(page, '.library-fulltext-link[href="/search"]', "/search");
        await readable(page, "#search-title", /記録の先へ。/);
        await scroll(page);
        await back(page, "/library", "#library-main h1");
        results.push({ javaScriptEnabled, pass, flow: "library → search → Back" });
      }
    }
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

try {
  await checkStalePublicDocument();
  await checkReading(false);
  await checkReading(true);
  console.log(JSON.stringify({ target: base.origin, results }, null, 2));
} finally {
  await browser.close();
}
