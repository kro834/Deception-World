// Intent-bound navigation must not move the route runtime into the first view.
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { CHUNK_RETRY_TIMEOUT_MS } from "../src/lib/chunk-retry.js";
import ts from "typescript";

const base = process.env.BASE_URL || "http://127.0.0.1:8301";
const origin = new URL(base).origin;
if (new URL(base).hostname !== "127.0.0.1") {
  throw new Error("Use a loopback preview: this verifier deliberately blocks external traffic.");
}
const engine = process.env.PW_ENGINE || "chromium";
// The idle menu imports load-gate.tsx (GuardedLink). Only the controller
// runs transitions. Confirm both it and the World route positively on entry,
// so a renamed or missing chunk cannot make the first-view checks pass.
const runtime = (url) =>
  /^\/assets\/load-gate-controller-[\w-]+\.js$/.test(new URL(url).pathname);
const worldRoute = (url) => /^\/assets\/world-[\w-]{8}\.js$/.test(new URL(url).pathname);
// The dashboard's idle menu imports GuardedLink. Its small link-only module
// shares the controller prefix. Only accept a proven link facade: don't let
// a renamed controller or new dependency through just because of its URL.
const linkFacade = (url) => /^\/assets\/load-gate-[\w-]{8}\.js$/.test(new URL(url).pathname);
const controller = (url) => /^\/assets\/load-gate-controller-[\w-]{8}\.js$/.test(new URL(url).pathname);
async function checkLinkFacade(request) {
  const response = await request.response();
  assert.ok(response?.ok(), "the menu's shared link component remains available");
  const module = await response.text();
  assert.ok(Buffer.byteLength(module) <= 3072, "the idle link facade has a 3 KiB ceiling");
  for (const binding of ["beforeNavigate", "onPointerEnter", "onTouchStart", "preloadRoute", "focusDestination"])
    assert.ok(module.includes(binding), "expected the lightweight link handler: " + binding);
  assert.doesNotMatch(module, /LoadGateProvider|prepareEntry|beginOpeningHandoff|\bimport\s*\(/);
  const tree = ts.createSourceFile("menu-link.js", module, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  assert.equal(tree.parseDiagnostics.length, 0);
  const imports = tree.statements.filter((node) =>
    ts.isImportDeclaration(node) || (ts.isExportDeclaration(node) && node.moduleSpecifier));
  const names = imports.map(({ moduleSpecifier }) => {
    assert.ok(ts.isStringLiteral(moduleSpecifier));
    const match = /^\.\/([\w-]+)-[\w-]{8}\.js$/.exec(moduleSpecifier.text);
    assert.ok(match, "unexpected link facade dependency");
    return match[1];
  });
  assert.deepEqual(
    [...names].sort(),
    ["asset-loader", "rolldown-runtime", "startup-shared"],
    "no transition dependency may enter through the idle link facade",
  );
}
const browser = await (engine === "webkit" ? webkit : chromium).launch({
  // Even a redirect or a subresource cannot send data to an external origin.
  proxy: { server: "http://127.0.0.1:9", bypass: "127.0.0.1" },
  ...(engine === "webkit" ? {} : { channel: process.env.PW_BROWSER_CHANNEL || "chrome" }),
});
const contextOptions = {
  viewport: { width: 390, height: 844 },
  reducedMotion: "reduce",
  serviceWorkers: "block",
};
const restrictRequests = (context) =>
  context.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
  );

async function withDelayedFont(width, height, inspect) {
  const context = await browser.newContext({ ...contextOptions, viewport: { width, height } });
  const gate = Promise.withResolvers();
  try {
    await restrictRequests(context);
    const page = await context.newPage();
    const coreFace = /\/fonts\/subsets\/noto-sans-jp\.0\.[\da-f]+\.woff2$/;
    await page.route(coreFace, async (route) => {
      await gate.promise;
      return new URL(route.request().url()).origin === origin ? route.continue() : route.abort();
    });
    await Promise.all([
      page.waitForRequest(coreFace),
      page.goto(base, { waitUntil: "domcontentloaded" }),
    ]);
    await inspect(page, gate.resolve);
  } finally {
    gate.resolve();
    await context.close();
  }
}

// On the first streamed response WebKit can defer React's reveal frame until
// the font arrives. Test that interim navigation rather than holding the
// request open until a link in the hidden branch becomes visible.
async function checkColdHome() {
  await withDelayedFont(320, 740, async (page, release) => {
    const chapters = page.locator(".command-deck-chapter-links > a:visible");
    const expectChapters = async () => {
      await chapters.first().waitFor();
      assert.deepEqual(
        await chapters.evaluateAll((links) => links.map((link) => link.getAttribute("href"))),
        ["/world#story", "/world#riders", "/world#manager-archive"],
      );
    };
    await page.locator(".home-works-fallback a:visible, .command-deck-chapter-links > a:visible").first().waitFor();
    const fallback = await page.locator(".home-works-fallback").evaluateAll(([nav]) => {
      if (!nav) return null;
      return [...nav.querySelectorAll("a")].filter((link) => {
        const rect = link.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 &&
          link.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
      }).map((link) => link.getAttribute("href"));
    });
    if (fallback) {
      assert.deepEqual(fallback, ["/world", "/dream-chapter", "/final-stage"]);
    } else {
      // A warm preview may already have rendered the full set of links.
      await expectChapters();
    }
    release();
    await expectChapters();
    console.log(`${engine}: held font, ${fallback ? "native fallback" : "direct deck"} → chapter links PASS`);
  });
}

// Keep the locally served Japanese face in flight while the other faces
// settle. The same button a reader aims for must still be there on release.
async function checkFontSwap(width, height) {
  await withDelayedFont(width, height, async (page, release) => {
    const links = page.locator(".command-deck-chapter-links > a");
    await links.first().waitFor();
    await page.waitForFunction(() =>
      [...document.fonts].every((face) => face.family.includes("Noto Sans JP") || face.status !== "loading"),
    );
    const positions = () => links.evaluateAll((buttons) => buttons.map((button) => {
      const { top, height } = button.getBoundingClientRect();
      return { href: button.getAttribute("href"), top, height };
    }));
    const before = await positions();
    assert.equal(before.length, 3);
    release();
    await page.evaluate(() => document.fonts.ready);
    const after = await positions();
    assert.equal(after.length, before.length);
    for (const [index, link] of after.entries()) {
      assert.equal(link.href, before[index].href);
      assert.ok(link.height >= 44 && before[index].height >= 44);
      assert.ok(Math.abs(link.top - before[index].top) <= 1,
        `${engine} ${width} ${link.href} moved from ${before[index].top} to ${link.top}`);
    }
    console.log(`${engine}: ${width}px delayed Japanese font, chapter links stayed in place PASS`);
  });
}

// A real horizontal touch changes the poster without moving focus. A vertical
// one scrolls the page and must leave the pending menu alone.
async function dragPoster(page, horizontal) {
  const session = await page.context().newCDPSession(page);
  try {
    const stage = page.locator(".command-deck-works .artwork-stage__aperture");
    await stage.scrollIntoViewIfNeeded();
    const box = await stage.boundingBox();
    const x = box.x + box.width * 0.72;
    const y = box.y + box.height * 0.72;
    const top = await page.evaluate(() => window.scrollY);
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (const step of [0.25, 0.5, 0.75, 1]) {
      await session.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: x + (horizontal ? -80 : 3) * step, y: y + (horizontal ? 4 : -75) * step }],
      });
    }
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    if (!horizontal) await page.waitForFunction((start) => window.scrollY > start, top);
  } finally {
    await session.detach();
  }
}

// Hold the menu stylesheet independently of the dashboard. The trigger is
// already live, but the menu has not installed its keyboard listeners yet.
async function checkDelayedMenu(action) {
  const cancel = action === "cancel";
  const retry = action === "retry";
  const transfer = action === "tab" || action === "search";
  const poster = action === "poster" || action === "swipe";
  const keyboard = cancel || retry;
  const context = await browser.newContext({ ...contextOptions, hasTouch: true });
  const sheet = Promise.withResolvers();
  const controller = Promise.withResolvers();
  try {
    await restrictRequests(context);
    const page = await context.newPage();
    if (action === "tap") await page.clock.install();
    const requests = [];
    page.on("request", (request) => {
      if (runtime(request.url())) requests.push(request.url());
    });
    const menuCss = (url) => url.origin === origin && /^\/assets\/styles-home-menu-[\w-]+\.css$/.test(url.pathname);
    const sheetUrls = [];
    let sheetRequests = 0;
    await page.route(menuCss, async (route) => {
      sheetUrls.push(new URL(route.request().url()));
      const first = ++sheetRequests === 1;
      await sheet.promise;
      if (first && retry) return route.fulfill({ status: 503, contentType: "text/css", body: "" });
      return route.fallback();
    });
    await page.route((url) => runtime(url), async (route) => {
      await controller.promise;
      return route.fallback();
    });
    await page.addInitScript(() => {
      window.menuInputs = [];
      window.addEventListener("deception-world:side-menu-open-input", ({ detail }) => {
        window.menuInputs.push(detail.keyboard ? "keyboard" : "pointer");
      });
    });
    const held = page.waitForRequest((request) => menuCss(new URL(request.url())));
    await page.goto(base, { waitUntil: "domcontentloaded" });
    const trigger = ".command-deck-menu .side-panel-trigger[data-ring-scroll]";
    const panel = "#site-side-panel";
    const opener = page.locator(trigger);
    const status = page.locator('.command-deck-menu [role="status"]');
    await opener.waitFor();
    assert.equal(await status.textContent(), "", "idle preloading does not announce anything");
    const before = action === "tap" ? await opener.boundingBox() : null;
    // The visible feedback belongs to this 48px control, not to a banner
    // over the artwork switcher underneath it. Pin geometry and label-in-name.
    const checkBadge = async (label) => {
      const badge = opener.getByText(label, { exact: true });
      await badge.waitFor();
      assert.ok((await opener.getAttribute("aria-label")).includes(label));
      const [button, text] = await Promise.all([opener.boundingBox(), badge.boundingBox()]);
      assert.ok(button && text);
      assert.ok(text.x >= button.x - 1 && text.y >= button.y - 1 &&
        text.x + text.width <= button.x + button.width + 1 &&
        text.y + text.height <= button.y + button.height + 1,
      "feedback must not cover an adjacent action");
      const dx = Math.abs(text.x + text.width / 2 - (button.x + button.width / 2));
      const dy = Math.abs(text.y + text.height / 2 - (button.y + button.height / 2));
      assert.ok(dx <= 1 && dy <= 1, "feedback is centered on the circular trigger");
      assert.ok(Math.hypot(dx + text.width / 2, dy + text.height / 2) <=
        Math.min(button.width, button.height) / 2 - 1,
      "every corner of the label fits within the button's circular mask");
    };
    assert.equal(await opener.getAttribute("aria-label"), "メニューを開く");
    const inputs = () => page.evaluate(() => window.menuInputs);
    const initial = Number(await page.getByRole("tabpanel").locator(".command-deck-art-controls b").textContent());
    assert.ok(initial >= 1 && initial <= 12);
    if (cancel || transfer) await opener.press("Enter");
    else await opener.tap();
    if (cancel) await page.keyboard.press("Escape");
    await held;
    assert.equal(await opener.getAttribute("aria-expanded"), "false");
    assert.deepEqual(await inputs(), []);
    assert.deepEqual(requests, [], "loading the menu alone does not start the controller");
    if (action === "contact") {
      await page.locator(".command-deck-works .artwork-stage__aperture").tap();
      if (engine !== "webkit") await dragPoster(page, false);
      assert.equal(Number(await page.locator(".command-deck-art-controls b").textContent()), initial);
    }
    if (transfer || poster) {
      if (action === "tab") await checkBadge("準備中");
      controller.resolve(); // A focused link can legitimately start a preload.
      if (poster) {
        if (action === "swipe") await dragPoster(page, true);
        else await page.getByRole("button", { name: "次のビジュアル" }).tap();
      } else {
        const tab = engine === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";
        await page.keyboard.press(action === "tab" ? "Shift+" + tab : "Control+k");
      }
      const target = page.locator(poster ? `.command-deck-art-strip button:nth-of-type(${initial % 12 + 1})[aria-pressed="true"]`
        : action === "tab" ? ".command-deck-replay:focus" : "dialog.quick-search[open] input:focus");
      await target.waitFor();
      sheet.resolve();
      await page.locator(panel).waitFor({ state: "attached" });
      await page.evaluate(() => new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done))));
      assert.deepEqual(await inputs(), [], "an old request never opens over a new action");
      assert.equal(await target.count(), 1, "the new focus or poster selection survives");
      assert.equal(await status.textContent(), "", "no stale notice after a focus or poster transfer");
      assert.equal(await opener.getAttribute("aria-expanded"), "false");
      console.log(`${engine}: delayed menu → ${action} retains control PASS`);
      return;
    }
    if (keyboard) {
      sheet.resolve();
      if (retry) {
        await page.locator('link[href*="/styles-home-menu-"]').waitFor({ state: "detached" });
        await status.filter({ hasText: "もう一度メニューボタンを押して" }).waitFor({ state: "attached" });
        await checkBadge("再試行");
      } else {
        await page.locator(panel).waitFor({ state: "attached" });
      }
      // Let the layer settle and deliver any input it still owns.
      await page.evaluate(() => new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done))));
      assert.deepEqual(await inputs(), [], "a cancelled or failed press cannot reopen the menu");
      assert.deepEqual(requests, [], "a cancelled or failed menu does not warm transitions");
      assert.equal(sheetRequests, 1, "no automatic retry after a stylesheet failure");
      assert.equal(await opener.getAttribute("aria-expanded"), "false");
      if (cancel) await page.locator(trigger + ":focus").waitFor();
    }
    if (action === "tap") {
      // Waiting past the retry deadline never loses the original tap.
      await page.clock.fastForward(CHUNK_RETRY_TIMEOUT_MS + 1000);
      await status.filter({ hasText: "読み込んでいます" }).waitFor({ state: "attached" });
      await checkBadge("準備中");
      const after = await opener.boundingBox();
      assert.ok(before && after);
      for (const key of ["x", "y", "width", "height"])
        assert.ok(Math.abs(after[key] - before[key]) < 1, "the notice does not displace the trigger: " + key);
      assert.equal(sheetRequests, 1);
      assert.deepEqual(await inputs(), []);
    }
    const focus = keyboard ? " .side-panel-close:focus" : ":focus";
    await Promise.all([
      page.waitForRequest((request) => runtime(request.url())),
      page.locator(panel + '[data-open="true"]' + focus).waitFor(),
      keyboard ? opener.press("Enter") : sheet.resolve(),
    ]);
    assert.equal(await status.textContent(), "", "opening the menu clears feedback");
    assert.equal(await opener.getAttribute("aria-label"), "メニューを開く");
    assert.equal(sheetRequests, retry ? 2 : 1);
    assert.equal(sheetUrls[0].search, "");
    if (retry) {
      assert.equal(sheetUrls[1].pathname, sheetUrls[0].pathname);
      assert.match(sheetUrls[1].search, /^\?retry=[a-z0-9]+$/);
    }
    assert.deepEqual(await inputs(), [keyboard ? "keyboard" : "pointer"]);
    assert.equal(requests.length, 1, "menu intent starts the controller without blocking open");
    controller.resolve();
    if (action === "contact") {
      console.log(`${engine}: touching the poster without changing it preserves the menu press PASS`);
      return;
    }
    if (retry) {
      await page.keyboard.press("Escape");
      await page.locator(trigger + ":focus").waitFor();
      console.log(`${engine}: menu stylesheet 503 → fresh keyboard activation PASS`);
      return;
    }
    if (cancel) {
      await page.keyboard.press("Escape");
      await page.locator(trigger + ":focus").waitFor();
      await page.keyboard.press("Control+k");
    } else {
      await page.locator(panel + " .side-panel-quick-search:visible").first().tap();
    }
    const search = page.locator("dialog.quick-search[open] input:focus");
    await search.waitFor();
    assert.equal(await opener.getAttribute("aria-expanded"), "false");
    await page.keyboard.press("Escape");
    await page.locator(trigger + ":focus").waitFor();
    if (cancel) {
      // The title uses the same pathname as the dashboard. Neither public
      // replay nor a frame-audit link should let search take the keyboard.
      for (const query of ["?opening=1", "?opening-audit"]) {
        await page.goto(new URL(query, base).href);
        await page.locator(".cine-stage").waitFor();
        await page.keyboard.press("/");
        await page.keyboard.press("Control+k");
        await page.evaluate(() => new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(done))));
        assert.equal(await page.locator("dialog.quick-search[open]").count(), 0, query);
      }
    }
    console.log(`${engine}: delayed menu ${cancel ? "Escape → Enter → keyboard search" : "tap → menu search"} PASS`);
  } finally {
    sheet.resolve();
    controller.resolve();
    await context.close();
  }
}

// Keep the first request pending even while its replacement succeeds. A
// second press after the deadline can recover just the missing menu asset.
async function checkStalledMenu(kind) {
  const context = await browser.newContext({ ...contextOptions, hasTouch: true });
  const original = Promise.withResolvers();
  const replacement = Promise.withResolvers();
  try {
    await restrictRequests(context);
    const page = await context.newPage();
    await page.clock.install();
    await page.addInitScript(() => {
      window.menuInputs = [];
      window.addEventListener("deception-world:side-menu-open-input", ({ detail }) => {
        window.menuInputs.push(detail.keyboard ? "keyboard" : "pointer");
      });
    });
    const assets = { sheet: [], module: [] };
    const controller = [];
    page.on("request", (request) => {
      if (runtime(request.url())) controller.push(request.url());
    });
    for (const [asset, path] of [
      ["sheet", /^\/assets\/styles-home-menu-[\w-]+\.css$/],
      ["module", /^\/assets\/world-chrome-[\w-]+\.js$/],
    ]) {
      await page.route((url) => url.origin === origin && path.test(url.pathname), async (route) => {
        const count = assets[asset].push(new URL(route.request().url()));
        if (asset === kind) await (count === 1 ? original : replacement).promise;
        return route.fallback();
      });
    }
    await page.goto(base, { waitUntil: "domcontentloaded" });
    const opener = page.locator(".command-deck-menu .side-panel-trigger[data-ring-scroll]");
    const inputs = () => page.evaluate(() => window.menuInputs);
    await opener.tap();
    await opener.tap();
    await page.clock.fastForward(CHUNK_RETRY_TIMEOUT_MS + 1000);
    assert.equal(assets.sheet.length, 1);
    assert.equal(assets.module.length, 1);
    assert.deepEqual(await inputs(), []);
    assert.deepEqual(controller, []);
    const first = assets[kind][0];
    await Promise.all([
      page.waitForRequest((request) => new URL(request.url()).pathname === first.pathname, { timeout: 5000 }),
      opener.press("Enter"),
    ]);
    await opener.press("Enter");
    replacement.resolve();
    await page.locator('#site-side-panel[data-open="true"] .side-panel-close:focus').waitFor();
    assert.notEqual(assets[kind][1].href, first.href);
    assert.deepEqual(await inputs(), ["keyboard"]);
    await page.keyboard.press("Escape");
    await page.locator(".command-deck-menu .side-panel-trigger:focus").waitFor();
    original.resolve();
    await page.waitForLoadState("load");
    await page.clock.fastForward(CHUNK_RETRY_TIMEOUT_MS + 1000);
    assert.equal(await opener.getAttribute("aria-expanded"), "false");
    assert.deepEqual(await inputs(), ["keyboard"], "late completion cannot open a second menu");
    assert.equal(assets.sheet.length, kind === "sheet" ? 2 : 1);
    assert.equal(assets.module.length, kind === "module" ? 2 : 1);
    assert.equal(await page.locator('link[rel="stylesheet"][href*="/styles-home-menu-"]').count(), 1);
    console.log(`${engine}: stalled menu ${kind} → explicit retry, late original PASS`);
  } finally {
    original.resolve();
    replacement.resolve();
    await context.close();
  }
}

try {
  await checkColdHome();
  for (const [width, height] of [[320, 740], [390, 844], [768, 1024]])
    await checkFontSwap(width, height);
  for (const blocked of [false, true]) {
    const context = await browser.newContext(contextOptions);
    await restrictRequests(context);
    const page = await context.newPage();
    const loads = [];
    const helpers = [];
    const world = [];
    const documents = [];
    try {
      if (blocked) {
        await page.route((url) => runtime(url), (route) => route.abort());
      }
      page.on("request", (request) => {
        if (linkFacade(request.url())) helpers.push(request);
        if (runtime(request.url())) loads.push(request.url());
        if (worldRoute(request.url())) world.push(request.url());
        if (request.isNavigationRequest() && request.frame() === page.mainFrame())
          documents.push(new URL(request.url()).pathname);
      });
      await page.goto(base, { waitUntil: "load" });
      const entry = page.getByRole("link", { name: "ディセプションワールドの世界に入る" });
      await entry.waitFor();
      // Two seconds catch both blocking preloads and the initial idle work.
      await page.waitForTimeout(2000);
      // Also cover a busy browser whose idle callback runs after two seconds.
      await page.locator('#site-side-panel[data-open="false"][inert]').waitFor({ state: "attached" });
      assert.ok(helpers.length <= 1, "idle preparation must not fetch duplicate link modules");
      await Promise.all(helpers.map(checkLinkFacade));
      assert.deepEqual(loads, [], "first view does not fetch the transition runtime");
      assert.deepEqual(world, [], "the idle menu does not load the World route");
      await Promise.all([
        page.waitForURL("**/world", { timeout: 15000 }),
        // A straight activation, without a preceding hover or focus preload.
        entry.evaluate((anchor) => anchor.click()),
      ]);
      assert.ok(loads.length > 0, "navigation intent requests the runtime");
      assert.ok(loads.some(controller), "the activation actually requests the transition controller");
      const worldHeading = page.locator('h1[data-opening-handoff-focus-target]');
      await worldHeading.waitFor({ state: "visible" });
      await page.waitForFunction(() => (
        !document.documentElement.hasAttribute("data-loading")
        && !document.documentElement.hasAttribute("data-opening-handoff-active")
      ));
      assert.deepEqual(documents, blocked ? ["/", "/world"] : ["/"],
        "only a blocked controller falls back to a new document");
      if (!blocked) assert.ok(world.length > 0, "the World route loads on entry");
      console.log(`${engine}: ${blocked ? "blocked module → native World" : "cold activation → World"} PASS`);
      if (!blocked) {
        await page.waitForFunction(() => localStorage.getItem("deception-world:world-entry:v1") === "1");
        await page.reload({ waitUntil: "domcontentloaded" });
        await worldHeading.waitFor({ state: "visible" });
        assert.equal(new URL(page.url()).pathname, "/world");
        await page.goto(new URL("/?view=works", base).href, { waitUntil: "domcontentloaded" });
        await entry.waitFor({ state: "visible" });
        // Navigate from a different document origin (no same-site Home click).
        await page.goto("about:blank");
        await page.goto(base, { waitUntil: "commit" }).catch((error) => {
          if (!/ERR_ABORTED|interrupted|cancelled/i.test(String(error))) throw error;
        });
        await page.waitForURL("**/world");
        await worldHeading.waitFor({ state: "visible" });
        console.log(`${engine}: reload and returning visit → World; explicit works stays accessible PASS`);
      }
    } finally {
      await context.close();
    }
  }
  for (const action of ["cancel", "tap", "retry", "tab", "search", "poster", "contact"])
    await checkDelayedMenu(action);
  if (engine !== "webkit") await checkDelayedMenu("swipe");
  for (const kind of ["sheet", "module"]) await checkStalledMenu(kind);
  const noScript = await browser.newContext({ ...contextOptions, javaScriptEnabled: false });
  try {
    await restrictRequests(noScript);
    const page = await noScript.newPage();
    await page.goto(base, { waitUntil: "load" });
    // A preloaded image that stays hidden until hydration does not count.
    const lead = page.locator(".command-deck-artwork-stage .artwork-stage__image--current:not([aria-hidden]) img");
    await lead.waitFor({ state: "visible" });
    assert.ok(await lead.evaluate((img) => img.complete && img.naturalWidth > 0 && img.currentSrc),
      "the initial responsive poster paints without the dashboard module");
    const nav = page.locator(".home-works-fallback:visible, .command-deck-scene-buttons:visible").first();
    for (const href of ["/world", "/dream-chapter", "/final-stage"]) {
      await nav.locator(`a[href="${href}"]`).first().waitFor();
    }
    assert.match(await nav.locator('a[href="/final-stage"]').first().textContent(), /スイートウォー/u);
    await Promise.all([
      page.waitForURL("**/world", { waitUntil: "domcontentloaded" }),
      nav.locator('a[href="/world"]').first().click(),
    ]);
    await page.locator("h1[data-opening-handoff-focus-target]").waitFor();
    console.log(`${engine}: no-JavaScript links and World arrival PASS`);
  } finally {
    await noScript.close();
  }
} finally {
  await browser.close();
}
