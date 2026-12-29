// Run against a production preview to exercise both the streamed document and
// the hydrated, scroll-driven canvas. All samples come through public controls.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { TELOBOROS_RX_FIGURE, TELOBOROS_RX_UNDERSUIT } from "../src/lib/teloboros-rx-suit.ts";
import { checkedUrl } from "./browser-guard.mjs";
import { runBrowserEngines } from "./helpers/browser-engines.mjs";
import { selectTeloborosAssemblyProfiles } from "./browser-case-groups.mjs";

const url = new URL("/rexonance-saga-s-quasar", checkedUrl(process.env.BASE_URL || "http://127.0.0.1:4273")).href;
const preview = new URL(url);
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(preview.hostname), "this QA runs only on a loopback preview");
async function previewPage(browser, options) {
  const page = await browser.newPage({ ...options, serviceWorkers: "block" });
  // Before navigation, limit every context (including the static rendition)
  // to reading the one preview. Nothing needs a socket or a write.
  const context = page.context();
  await context.routeWebSocket("**/*", socket => socket.close());
  await context.route("**/*", route => {
    const request = route.request();
    return new URL(request.url()).origin === preview.origin && ["GET", "HEAD"].includes(request.method())
      ? route.continue() : route.abort("blockedbyclient");
  });
  return page;
}

async function checkPortraitHandoff(page, hero, name) {
  const probe = await page.evaluateHandle(() => {
    const original = CanvasRenderingContext2D.prototype.putImageData;
    const samples = {};
    CanvasRenderingContext2D.prototype.putImageData = function (image, ...args) {
      const target = document.querySelector(".tb-hero-art .tb-portrait-armor")?.dataset.target;
      // The portrait painter sends its 114 × 152 alpha mask through this call.
      if (target && image.width === 114 && image.height === 152) {
        const stats = samples[target] ??= { overlap: false, splitVisor: false, edgeStep: 0 };
        const alpha = (x, y) => image.data[(y * image.width + x) * 4 + 3];
        const visor = alpha(59, 20);
        stats.overlap ||= visor < 128 && alpha(59, 51) > 128;
        stats.splitVisor ||= [alpha(48, 15), alpha(70, 22), alpha(59, 34)].some(value => value !== visor);
        // Adjacent cells across the left, right and lower edges of the held visor.
        stats.edgeStep = Math.max(stats.edgeStep,
          Math.abs(alpha(45, 19) - alpha(46, 19)),
          Math.abs(alpha(72, 19) - alpha(73, 19)),
          Math.abs(alpha(59, 35) - alpha(59, 36)));
      }
      return original.call(this, image, ...args);
    };
    return { samples, restore: () => { CanvasRenderingContext2D.prototype.putImageData = original; } };
  });
  try {
    for (const [form, label] of [["ultra", "ウルトラ"], ["max", "マックス"]]) {
      await hero.getByRole("button", { name: label, exact: true }).press("Enter");
      await page.locator(`.tb-hero[data-form="${form}"] img[data-visible="true"]`).waitFor();
      const stats = await probe.evaluate(({ samples }, target) => samples[target], form);
      assert.ok(stats?.overlap, `${name} ${form}: visor and armor hand off at distinct beats`);
      assert.equal(stats.splitVisor, false, `${name} ${form}: the visor changes together`);
      assert.ok(stats.edgeStep < 128, `${name} ${form}: the visor boundary blends (largest alpha step was ${stats.edgeStep})`);
    }
  } finally {
    await probe.evaluate(value => value.restore());
    await probe.dispose();
  }
}

async function checkPartialSkinAllocation(browser, profile, name) {
  const page = await previewPage(browser, profile);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    const createTexture = WebGLRenderingContext.prototype.createTexture;
    let allocations = 0;
    WebGLRenderingContext.prototype.createTexture = function () {
      const canvas = this.canvas;
      if (canvas instanceof HTMLCanvasElement && canvas.matches("canvas.tbs-skin") && ++allocations === 3) {
        canvas.dataset.testSkinAllocationFailed = "true";
        return null;
      }
      return createTexture.call(this);
    };
  });
  try {
    await page.goto(url, { waitUntil: "commit" });
    const stage = page.locator("#assembly[data-enhanced=true]");
    await stage.evaluate((section) => {
      scrollTo({ top: scrollY + section.getBoundingClientRect().top + 260, behavior: "instant" });
    });
    await page.waitForSelector("#assembly[data-render=canvas]");
    const engine = stage.locator(".tb-assembly__engine");
    const skin = engine.locator("canvas.tbs-skin");
    await engine.locator("canvas[data-test-skin-allocation-failed]").waitFor({ state: "attached" });
    await stage.locator('.tb-assembly__engine[data-tbs-surge="ready"]').waitFor({ state: "attached" });
    const slider = stage.getByRole("slider");
    const seekMiddle = () => slider.evaluate((input) => {
      input.value = "490";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await seekMiddle();
    assert.equal(await engine.getAttribute("data-tbs-skin"), null);
    assert.equal(await engine.locator("canvas.rzn-canvas").evaluate((canvas) => canvas.style.opacity), "");
    const remaining = await skin.evaluate((canvas) => {
      const gl = canvas.getContext("webgl");
      const active = gl.getParameter(gl.ACTIVE_TEXTURE);
      const textures = [gl.TEXTURE0, gl.TEXTURE1].map((unit) => {
        gl.activeTexture(unit);
        return Boolean(gl.getParameter(gl.TEXTURE_BINDING_2D));
      });
      gl.activeTexture(active);
      return {
        program: Boolean(gl.getParameter(gl.CURRENT_PROGRAM)),
        buffer: Boolean(gl.getParameter(gl.ARRAY_BUFFER_BINDING)),
        textures,
      };
    });
    assert.deepEqual(remaining, { program: false, buffer: false, textures: [false, false] },
      name + " partial skin allocation releases its WebGL objects");

    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.waitForSelector('#assembly[data-reduced="true"]');
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await stage.locator('.tb-assembly__engine[data-tbs-skin="live"]').waitFor({ state: "attached" });
    await seekMiddle();
    await page.waitForFunction(() => document.querySelector("#assembly canvas.rzn-canvas").style.opacity === "0");
    assert.equal(await skin.getAttribute("data-test-skin-allocation-failed"), "true");
    assert.equal(await slider.inputValue(), "490");
    assert.deepEqual(errors, []);
    console.log(name + " released a partial skin allocation and rendered again on the same canvas");
  } finally {
    await page.close();
  }
}

async function checkPortraitRecovery(browser, profile, name) {
  const page = await previewPage(browser, profile);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  let release;
  const network = new Promise((resolve) => { release = resolve; });
  await page.route(/\/teloboros-saga\/ultra-portrait[^/]*\.webp/, async (route) => {
    await network;
    await route.continue();
  });
  try {
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.locator('#assembly[data-enhanced="true"]').waitFor({ state: "attached" });
    const hero = page.locator(".tb-hero");
    const ultra = hero.getByRole("button", { name: "ウルトラ", exact: true });
    // The page's blocks lag behind a scroll and settle after it. On a busy
    // machine the tap was aimed at the button on its way and landed on the link
    // beside it (CI 2026-12-24; 2 of 28 on a processor slowed six times, before
    // the redesign too). Bring it into view and aim once it rests.
    await ultra.evaluate(async (button) => {
      button.scrollIntoView({ block: "center", behavior: "instant" });
      let top = NaN;
      for (let frames = 0, since = 0; frames < 6 || performance.now() - since < 400; frames++) {
        await new Promise(requestAnimationFrame);
        const now = button.getBoundingClientRect().top;
        if (Math.abs(now - top) <= 0.5) continue;
        [top, since, frames] = [now, performance.now(), 0];
      }
    });
    await ultra.tap();
    await hero.getByRole("button", { name: "原画を再読み込み" }).waitFor({ timeout: 12000 });
    assert.equal(await hero.getAttribute("data-form"), "max", name + " a stalled portrait leaves the painted Max visible");
    release();
    await page.waitForSelector('.tb-hero[data-form="ultra"] img[data-visible="true"]');
    assert.equal(await hero.locator(".tb-portrait-armor").count(), 0, name + " a late request settles without restarting the effect");
    await hero.getByRole("button", { name: "マックス", exact: true }).tap();
    const surface = hero.locator(".tb-portrait-armor[data-ready] canvas");
    await surface.waitFor();
    await surface.dispatchEvent("contextlost");
    await page.waitForSelector('.tb-hero[data-form="max"] img[data-visible="true"]');
    await surface.waitFor({ state: "detached" });
    await checkPortraitHandoff(page, hero, name);
    assert.deepEqual(errors, [], name + " portrait graphics fallback raises no uncaught errors");
    console.log(name + " recovered from a stalled portrait and a lost portrait canvas and verified both visor handoffs");
  } finally {
    release();
    await page.close();
  }
}

async function checkPortraitContinuity(browser, profile, name) {
  const page = await previewPage(browser, { ...profile, viewport: { width: 390, height: 844 } });
  let release;
  let requests = 0;
  const network = new Promise(resolve => { release = resolve; });
  await page.route(/\/assets\/teloboros-ultra-stars-[\w-]+\.js$/, async route => {
    requests++;
    await network;
    await route.fallback();
  });
  try {
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.locator('#assembly[data-enhanced="true"]').waitFor({ state: "attached" });
    await page.waitForFunction(() => !document.documentElement.matches("[data-loading], [data-route-cover]"));
    const hero = page.locator(".tb-hero");
    await hero.locator('img[data-visible="true"]').evaluate(image => image.decode());
    const ultra = hero.getByRole("button", { name: "ウルトラ", exact: true });
    await ultra.scrollIntoViewIfNeeded();
    // Step the browser clock so the asset delay and both playheads see the same frames.
    const time = Date.now() + 5000;
    await page.clock.install({ time: time - 1000 });
    await page.clock.pauseAt(time);
    await page.evaluate(() => {
      window.sQuasarStarFades = [];
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (keyframes, options) {
        const animation = animate.call(this, keyframes, options);
        if (this.matches(".tb-ultra-stars")) {
          window.sQuasarStarFades.push(animation.effect.getKeyframes().map(frame => Number(frame.opacity)));
        }
        return animation;
      };
    });
    await ultra.press("Enter");
    const portrait = hero.locator(".tb-portrait-armor[data-ready]");
    for (let attempt = 0; attempt < 40 && !await portrait.count(); attempt++) {
      await page.waitForTimeout(60); // The browser decodes images outside the test clock.
      await page.clock.runFor(32);
    }
    assert.equal(await portrait.count(), 1, name + " Max is still painted when the stars are delayed");
    assert.equal(await ultra.getAttribute("aria-pressed"), "true");
    await page.clock.runFor(490);
    assert.equal(requests, 1, name + " delayed the first star field module");
    release();
    const stars = page.locator(".tb-ultra-stars");
    await stars.waitFor({ state: "attached" });
    await page.clock.runFor(823);
    assert.ok(await stars.evaluate(canvas => {
      const { width, height } = canvas;
      const pixels = canvas.getContext("2d").getImageData(0, 0, width, height).data;
      return pixels.some((value, index) => index % 4 === 3 && value > 24);
    }), name + " the late star field is still lit near the portrait handoff");
    await page.clock.runFor(122);
    await page.clock.resume();
    await stars.waitFor({ state: "detached" });
    await hero.locator('img[data-visible="true"][src$="ultra-portrait.webp"]').waitFor({ state: "visible" });
    assert.equal(await hero.getAttribute("data-form"), "ultra");
    const fades = await page.evaluate(() => window.sQuasarStarFades);
    assert.deepEqual(fades, [[0.54, 0]], name + " the lit field fades from its painted opacity to zero");
    assert.equal(await portrait.count(), 0, name + " the finished portrait releases its canvas");
    console.log(name + " kept the delayed Ultra star field continuous through the portrait handoff");
  } finally {
    release();
    await page.close();
  }
}

async function checkVisitObservers(page, assembly) {
  await page.waitForFunction(() =>
    !document.documentElement.matches("[data-loading], [data-route-cover], [data-route-scroll-settling]"),
  );
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  await page.locator(".tb-hero[data-sq-live] [data-tb-live]").first().waitFor({ state: "attached" });
  await assembly.evaluate((section) =>
    scrollTo({ top: scrollY + section.getBoundingClientRect().top + 320, behavior: "instant" }));
  const current = page.locator('#tb-chapters a[href="#assembly"][aria-current="location"]');
  await current.waitFor({ state: "visible" });
  assert.equal(await page.locator("#tb-chapters [aria-current]").count(), 1);
  await page.locator(".tb-hero[data-sq-live]").waitFor({ state: "detached" });
}

// A short landscape screen leaves no room to scroll a clipped control
// into view: the entire instrument is pinned to the viewport.
async function checkLandscapeRetry(browser, profile, name) {
  const page = await previewPage(browser, { ...profile, viewport: { width: 568, height: 320 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  let refused = 0;
  let reconnect = false;
  await page.route(/\/assets\/teloboros-rx-engine-[\w-]+\.js(?:\?|$)/, (route) => {
    if (reconnect) return route.fallback();
    refused++;
    return route.abort("failed");
  });
  const checkPanel = () => page.evaluate(() => {
    const panel = document.querySelector("#assembly .tb-assembly__sticky");
    const clipped = [];
    for (const element of panel.querySelectorAll(
      "button, input, [data-assembly-description], [data-assembly-status], .tb-assembly__percent, .tb-assembly__figure",
    )) {
      const box = element.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      const control = element.matches("button, input");
      if (box.top < 0 || box.left < 0 || box.bottom > innerHeight || box.right > innerWidth ||
          (control && (box.width < 44 || box.height < 44))) {
        clipped.push({ label: element.textContent || element.className, box: box.toJSON() });
      }
    }
    return clipped;
  });
  const tap = async (button) => {
    const point = await button.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
      return node.contains(document.elementFromPoint(x, y)) ? { x, y } : null;
    });
    assert.ok(point, name + " the next tap must reach the button without scrolling");
    await page.touchscreen.tap(point.x, point.y);
  };
  try {
    await page.goto(url, { waitUntil: "domcontentloaded" });
    const stage = page.locator('#assembly[data-enhanced="true"]');
    await stage.waitFor({ state: "attached" });
    await page.waitForFunction(() =>
      !document.documentElement.matches("[data-loading], [data-route-cover], [data-route-scroll-settling]"));
    await stage.evaluate((section) => scrollTo({
      top: scrollY + section.getBoundingClientRect().top + 320, behavior: "instant",
    }));
    const notice = stage.getByRole("status").filter({ hasText: /形態.*再試行/ });
    await notice.waitFor();
    assert.equal(refused, 2, "one automatic retry before asking for a new choice");
    assert.deepEqual(await checkPanel(), [], name + " retry notice and whole figure fit");
    reconnect = true;
    await tap(stage.locator('[data-assembly-form="max"]'));
    await notice.waitFor({ state: "hidden" });
    await page.locator('#assembly[data-render="canvas"]').waitFor();
    const zoom = stage.locator("[data-assembly-zoom]");
    await tap(zoom);
    await page.locator('#assembly[data-view="detail"]').waitFor();
    await tap(zoom);
    await page.locator('#assembly[data-view="full"]').waitFor();
    await tap(stage.locator('[data-assembly-phase="4"]'));
    await page.locator('#assembly[data-phase="4"]').waitFor();
    assert.deepEqual(await checkPanel(), [], name + " last description and controls fit");
    const play = stage.locator("[data-assembly-play]");
    await tap(play);
    await page.locator('#assembly[data-mode="play"]').waitFor();
    await tap(play);
    await page.locator('#assembly[data-mode="manual"]').waitFor();
    assert.deepEqual(await checkPanel(), [], name + " paused controls fit");
    assert.deepEqual(errors, []);
    console.log(name + " 568x320: engine recovery, phase, play and pause with direct taps");
  } finally {
    await page.close();
  }
}

async function checkTouchReturns(browser, profile, name) {
  const page = await previewPage(browser, profile);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.goto(url, { waitUntil: "domcontentloaded" });
    const assembly = page.locator('#assembly[data-enhanced="true"]');
    await assembly.waitFor({ state: "attached" });
    await checkVisitObservers(page, assembly);
    await page.waitForSelector('#assembly[data-render="canvas"]');
    const max = assembly.locator('[data-assembly-form="max"]');
    const ultra = assembly.locator('[data-assembly-form="ultra"]');
    const setPosition = (value) => assembly.locator('input[type="range"]').evaluate((range, target) => {
      range.value = String(target);
      range.dispatchEvent(new Event("input", { bubbles: true }));
    }, value);
    const expectPause = async (form, position) => {
      await page.waitForFunction(({ form, position }) => {
        const stage = document.querySelector('#assembly[data-mode="manual"]');
        return stage?.dataset.form === form && stage.querySelector('input[type="range"]').value === position;
      }, { form, position });
      assert.equal(await page.locator('.tb-portrait-armor, .tb-ultra-stars, .tb-assembly__morph, .tbe-cover, #assembly[data-leaving]').count(), 0, name + " no stale effect after return");
    };
    const traverse = async (direction, pathname) => {
      await page[direction]({ waitUntil: "commit" });
      await page.waitForURL((location) => location.pathname === pathname);
      if (pathname === "/world") await assembly.waitFor({ state: "detached" });
    };
    await ultra.tap();
    await page.waitForFunction(() => Number(document.querySelector('#assembly input[type="range"]').value) >= 80);
    for (let i = 0; i < 5; i++) await ultra.tap();
    assert.ok(Number(await assembly.locator('input[type="range"]').inputValue()) >= 80, name + " repeated taps don't restart Ultra animation");
    for (const button of [max, ultra, max, ultra, ultra]) await button.tap();
    assert.equal(await ultra.getAttribute("aria-pressed"), "true", name + " the last touch selects Ultra");
    await setPosition(613);
    const firstKey = await page.evaluate(() => {
      document.documentElement.dataset.qaDocument = "touch-history";
      return history.state?.__TSR_key;
    });
    assert.ok(firstKey, name + " first history entry has an identity");

    await page.locator(".tb-world-back").tap();
    await page.waitForURL((location) => location.pathname === "/world");
    await assembly.waitFor({ state: "detached" });
    for (let visit = 0; visit < 2; visit++) {
      await traverse("goBack", preview.pathname);
      await expectPause("ultra", "613");
      await traverse("goForward", "/world");
    }

    await page.waitForFunction(() => {
      const root = document.documentElement;
      return root.dataset.scrollMotionReady === "true" &&
        !root.matches("[data-loading], [data-route-cover], [data-route-scroll-settling]");
    });
    const entrance = page.locator('.ws-doors a[href^="/rexonance-saga-s-quasar"]');
    // The long World page can grow while its archive rows approach the viewport.
    // Scroll and wait for a hittable target before delivering the actual touch.
    await entrance.scrollIntoViewIfNeeded();
    await entrance.tap({ trial: true });
    await entrance.tap();
    await page.waitForURL((location) => location.pathname === preview.pathname, { waitUntil: "commit" });
    await assembly.waitFor({ state: "attached" });
    const secondKey = await page.evaluate(() => history.state?.__TSR_key);
    assert.ok(secondKey && secondKey !== firstKey, name + " re-entry gets a separate history entry");
    assert.equal(await ultra.getAttribute("aria-pressed"), "true", name + " a new visit inherits Ultra");
    await assembly.evaluate((section) => scrollTo({ top: scrollY + section.getBoundingClientRect().top + 320, behavior: "instant" }));
    await max.tap();
    await setPosition(371);
    await expectPause("max", "371");

    await traverse("goBack", "/world");
    await traverse("goBack", preview.pathname);
    assert.equal(await page.evaluate(() => history.state?.__TSR_key), firstKey);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.qaDocument), "touch-history", name + " Back stays in the same document");
    await expectPause("ultra", "613");

    await traverse("goForward", "/world");
    await traverse("goForward", preview.pathname);
    assert.equal(await page.evaluate(() => history.state?.__TSR_key), secondKey);
    await expectPause("max", "371");

    // The browser's history menu can jump over World without removing the
    // route component while it changes which history entry is being shown.
    const jump = async (delta, key, form, position) => {
      await page.evaluate((delta) => history.go(delta), delta);
      await page.waitForFunction((key) => history.state?.__TSR_key === key, key);
      await expectPause(form, position);
      assert.equal(await page.evaluate(() => document.documentElement.dataset.qaDocument), "touch-history");
    };
    for (let cycle = 0; cycle < 2; cycle++) {
      await jump(-2, firstKey, "ultra", "613");
      await jump(2, secondKey, "max", "371");
    }
    await checkVisitObservers(page, assembly);
    assert.deepEqual(errors, [], name + " no uncaught error during touch stress and history traversal");
    console.log(name + " kept separate Ultra 61.3% and Max 37.1% pauses across rapid touch input, Back/Forward and direct history jumps");
  } finally {
    await page.close();
  }
}

async function checkDocumentReturn(browser, profile, name) {
  const page = await previewPage(browser, profile);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const assembly = page.locator('#assembly[data-enhanced="true"]');
  try {
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await assembly.waitFor({ state: "attached" });
    await assembly.evaluate((section) => scrollTo(0, scrollY + section.getBoundingClientRect().top + 320));
    await assembly.locator('[data-assembly-form="ultra"]').tap();
    await assembly.locator('input[type="range"]').evaluate((range) => {
      range.value = "613";
      range.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const key = await page.evaluate(() => {
      document.documentElement.dataset.qaDocument = "before";
      return history.state?.__TSR_key;
    });
    assert.ok(key, name + " has a history entry to restore");

    await page.goto(new URL("/world", url).href, { waitUntil: "domcontentloaded" });
    await page.goBack({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => {
      const restored = document.querySelector('#assembly[data-enhanced="true"][data-mode="manual"][data-form="ultra"]');
      return restored?.querySelector('input[type="range"]').value === "613";
    });
    await page.locator('.tb-hero[data-form="ultra"]').waitFor({ state: "attached" });
    const returned = await page.evaluate(() => ({
      key: history.state?.__TSR_key,
      restoredDocument: document.documentElement.dataset.qaDocument === "before",
      navigation: performance.getEntriesByType("navigation")[0]?.type,
    }));
    assert.equal(returned.key, key, name + " restored the same entry");
    if (name === "chrome") assert.equal(returned.restoredDocument, false, "Chrome recreated the document with BFCache disabled");
    if (!returned.restoredDocument) assert.equal(returned.navigation, "back_forward");

    await page.reload({ waitUntil: "domcontentloaded" });
    await assembly.waitFor({ state: "attached" });
    assert.equal(await assembly.getAttribute("data-form"), "max", name + " explicit reload starts at Max");
    assert.deepEqual(errors, [], name + " no uncaught errors during document restoration and reload");
    console.log(name + " restored 61.3% through document history (" + (returned.restoredDocument ? "BFCache" : "recreated") + ") and reset on reload");
  } finally {
    await page.close();
  }
}

async function checkChapterHash(browser, profile, name) {
  const page = await previewPage(browser, profile);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  try {
    await page.goto(url, { waitUntil: "domcontentloaded" });
    const assembly = page.locator('#assembly[data-enhanced="true"]');
    await assembly.waitFor({ state: "attached" });
    assert.deepEqual(await page.evaluate(() => ({
      hash: location.hash,
      navigation: performance.getEntriesByType("navigation")[0]?.type,
      marker: document.documentElement.hasAttribute("data-qa-document"),
    })), { hash: "", navigation: "navigate", marker: false }, name + " a new, unmarked direct document starts the chapter scenario");
    assert.equal(await assembly.getAttribute("data-form"), "max", name + " chapter visit starts at Max");
    assert.equal(await assembly.locator('[data-assembly-form="max"]').getAttribute("aria-pressed"), "true");
    const original = await page.evaluate(() => history.state?.__TSR_key);
    assert.ok(original, name + " initial visit owns a history key");
    // On a 320×568 phone this link starts below the fold. Scrolling it
    // into view starts the control row's 30px lift. A locator tap can
    // otherwise send the first down to the neighbouring comparison link.
    const entry = page.locator(".tb-hero-link");
    await entry.scrollIntoViewIfNeeded();
    const point = await entry.evaluate(async (link) => {
      const deadline = performance.now() + 3000;
      let previous;
      let still = 0;
      do {
        await new Promise(requestAnimationFrame);
        const box = link.getBoundingClientRect();
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        const exposed = box.height >= 44 && box.width >= 44 &&
          link.contains(document.elementFromPoint(x, y)) &&
          !link.closest("[data-ring-link]") && document.fonts.status === "loaded";
        still = exposed && x === previous?.x && y === previous?.y ? still + 1 : 0;
        previous = { x, y };
        if (still >= 3) return previous;
      } while (performance.now() < deadline);
      throw new Error("The assembly link did not settle under the tap");
    });
    // Use the observed screen coordinates exactly once, with no locator
    // retry, programmatic click or replacement navigation.
    await page.touchscreen.tap(point.x, point.y);
    await page.waitForURL((location) => location.hash === "#assembly");
    const chapter = await page.evaluate(() => history.state?.__TSR_key);
    assert.ok(chapter && chapter !== original, name + " hash navigation creates a separate key on the same page");
    await assembly.evaluate((section) => scrollTo({ top: scrollY + section.getBoundingClientRect().top + 320, behavior: "instant" }));
    const ultra = assembly.locator('[data-assembly-form="ultra"]');
    assert.equal(await ultra.getAttribute("aria-pressed"), "false", name + " chapter navigation keeps the fresh Max before tapping Ultra");
    await ultra.tap();
    assert.equal(await ultra.getAttribute("aria-pressed"), "true");
    await page.goBack({ waitUntil: "commit" });
    await page.waitForURL((location) => location.pathname === preview.pathname && !location.hash);
    // Wait for the chapter's React update before reading the selection.
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await page.evaluate(() => history.state?.__TSR_key), original);
    assert.equal(await ultra.getAttribute("aria-pressed"), "true", name + " chapter Back retains the active form within this visit");
    assert.deepEqual(errors, [], name + " no uncaught errors during chapter history");
    console.log(name + " kept Ultra across chapter hash Back within the same visit");
  } finally {
    await page.close();
  }
}

async function verifyAssembly([name, engine, width, height]) {
  const browser = await engine.launch(name === "chrome" ? { channel: "chrome", args: ["--disable-back-forward-cache"] } : {});
  try {
    const profile = { viewport: { width, height }, hasTouch: true, isMobile: true };
    const page = await previewPage(browser, profile);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    // The suit-up is Rexonance's suit-up engine with S-Quasar's suit (owner,
    // 2026-12-03): its suit is fetched, the 12-02 particle cell sheet never is.
    const cells = [];
    const suit = [];
    page.on("request", request => {
      if (/astra18-cells/.test(request.url())) cells.push(request.url());
      if (/\/teloboros-rx-suit-20261203\//.test(request.url())) suit.push(request.url());
    });
    await page.goto(url, { waitUntil: "commit" });
    const stage = page.locator("#assembly[data-enhanced=true]");
    await stage.waitFor({ state: "attached" });
    await stage.evaluate(section => {
      scrollTo({ top: scrollY + section.getBoundingClientRect().top + 260, behavior: "instant" });
    });
    await page.waitForSelector("#assembly[data-render=canvas]");
    // S-Quasar's surge and crescendo layer (its own copy of Rexonance's):
    // everything of it is in (the crescendo, the armour's lines, the
    // silhouette) before a frame is compared.
    await page.waitForSelector('.tb-assembly__engine[data-tbs-surge="ready"]');
    const bar = await page.locator(".tb-nav-shell").boundingBox();
    const pin = await stage.locator(".tb-assembly__sticky").boundingBox();
    assert.ok(Math.abs(bar.y) <= 1 && Math.abs(pin.y - bar.height) <= 2, name + " sticky viewport");
    const phases = stage.locator("[data-assembly-phase]");
    assert.equal(await phases.count(), 5);
    for (const button of await phases.all()) {
      const box = await button.boundingBox();
      assert.ok(box && box.x >= 0 && box.x + box.width <= width + 1 && box.height >= 40, name + " visible controls");
    }
    const slider = stage.getByRole("slider");
    const figure = stage.locator(".tb-assembly__figure");
    async function visibleFrame() {
      // Sample the visible suit. The sibling zoom button and its keyboard
      // focus ring overlap the bottom of the figure on narrow screens, and
      // the site's floating emblem (its own animated glow) reaches over the
      // figure's right edge at 320 px: the sample stops short of it. The
      // canvas is compared exactly (frameAt); this is the composited screen,
      // where Chrome can sample the same canvas a level or two apart from
      // one capture to the next, so it is compared within two levels.
      const { x, y, width, height } = await figure.boundingBox();
      const crop = {
        left: Math.ceil(x + width * 0.2), top: Math.ceil(y + height * 0.15),
        width: Math.floor(width * 0.5), height: Math.floor(height * 0.4),
      };
      // Capture the painted viewport, then crop on its CSS-pixel grid. A
      // browser-native sub-rectangle can use a separate rasterization origin.
      return sharp(await page.screenshot({ scale: "css" })).extract(crop).raw().toBuffer();
    }
    // The same view: every channel within 2 levels (a different pose or
    // camera moves channels by tens of levels).
    const sameView = (a, b) => {
      if (a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 2) return false;
      return true;
    };
    // The engine draws the exact moment of the playhead; a long seek may
    // spend a few frames re-laying its budgeted work. The frame is read once
    // it has settled (the same pixels two frames running); a frame that has
    // not settled within 40 frames fails, and the settled frame must match
    // exactly.
    async function frameAt(value) {
      const pixels = await slider.evaluate(async (input, target) => {
        input.value = String(target);
        input.dispatchEvent(new Event("input", { bubbles: true }));
        const canvas = input.closest("#assembly").querySelector("canvas.rzn-canvas");
        const next = () => new Promise(resolve => requestAnimationFrame(() => resolve()));
        await next();
        await next();
        let last = canvas.toDataURL();
        for (let i = 0; i < 40; i++) {
          await next();
          const now = canvas.toDataURL();
          if (now === last) return now;
          last = now;
        }
        return null;
      }, value);
      assert.ok(pixels, name + " the engine's frame at " + value + " settles within 40 frames");
      return createHash("sha256").update(pixels).digest("hex");
    }
    // The layer's two canvases at a playhead: their pixels, and whether
    // each is blank.
    async function layerAt(value) {
      return slider.evaluate(async (input, target) => {
        input.value = String(target);
        input.dispatchEvent(new Event("input", { bubbles: true }));
        const next = () => new Promise(resolve => requestAnimationFrame(() => resolve()));
        await next();
        await next();
        await next();
        return [...input.closest("#assembly").querySelectorAll("canvas.tbs-surge")].map(canvas => {
          const blank = document.createElement("canvas");
          blank.width = canvas.width;
          blank.height = canvas.height;
          const pixels = canvas.toDataURL();
          return { pixels, blank: pixels === blank.toDataURL(), width: canvas.width };
        });
      }, value);
    }
    const completed = [];
    const middleFrames = [];
    const skinLive = new Set();
    for (const form of ["max", "ultra"]) {
      await stage.locator('[data-assembly-form="' + form + '"]').click();
      await page.waitForSelector('#assembly[data-form="' + form + '"][data-render=canvas]');
      if (form === "ultra") await page.waitForSelector('.tb-assembly__engine[data-rzn-form-load="ready"]');
      const middle = await frameAt(490);
      middleFrames.push(middle);
      const middleBounds = await figure.boundingBox();
      let end = await frameAt(1000);
      // The chain's ウルトラ joins once its sheet is in: the end is drawn again then.
      if (form === "ultra") {
        await page.waitForSelector('.tb-assembly__engine[data-rzn-form-load="ready"]');
        end = await frameAt(1000);
      }
      // The art-exact end: at rest at 100 % the owner's own picture is what shows.
      // (It takes over once it is decoded, and the scene's own last frame
      // goes out over 120 ms above it: the figure is never absent.)
      await page.waitForFunction(() => {
        const section = document.querySelector("#assembly");
        return section.dataset.end === "true" && getComputedStyle(section.querySelector(".tb-assembly__engine")).opacity === "0";
      }, null, { timeout: 5000 });
      const still = await stage.locator(".tb-assembly__still").evaluate(img => ({
        src: (() => { const url = new URL(img.currentSrc || img.src); return url.pathname + url.search; })(), width: img.naturalWidth, height: img.naturalHeight,
        opacity: getComputedStyle(img).opacity, ended: img.closest("#assembly").dataset.end,
        engine: getComputedStyle(img.closest("#assembly").querySelector(".tb-assembly__engine")).opacity,
      }));
      assert.deepEqual(still, {
        src: form === "max" ? "/teloboros-saga/armor.webp?v=20261205" : "/teloboros-saga/ultra-armor.webp",
        width: 1024, height: 1536, opacity: "1", ended: "true", engine: "0",
      }, name + " the owner's art at the end");
      assert.deepEqual(await figure.boundingBox(), middleBounds, name + " captions keep the suit framed");
      assert.notEqual(middle, end, name + " distinct armor phases");
      if (form === "ultra") {
        const checkpoints = [150, 320, 490, 640, 790];
        const forward = [];
        for (const point of checkpoints) forward.push(await frameAt(point));
        assert.equal(new Set(forward).size, checkpoints.length, name + " the Ultra plates have distinct stages from the core through the helmet");
        for (let i = checkpoints.length - 2; i >= 0; i--)
          assert.equal(await frameAt(checkpoints[i]), forward[i], name + " rewinding restores the Ultra plate stage at " + checkpoints[i]);
      }
      assert.equal(await frameAt(490), middle, name + " reversible suit-up (rewound from the end)");
      const earlier = await frameAt(300);
      assert.notEqual(earlier, middle, name + " the skin has run between two phases");
      assert.equal(await frameAt(490), middle, name + " reversible suit-up (advanced again)");
      // The layer is closed-form in the playhead too: the fire at the start
      // (S-Quasar's own, behind and in front of the body), the surge in the
      // build, nothing at the art-exact end; the same playhead is the same
      // pixels after any detour.
      const fire = await layerAt(60);
      assert.equal(fire.length, 2, name + " the layer's two canvases");
      if (form === "max") assert.ok(fire.every(canvas => canvas.width > 0 && !canvas.blank), name + " Max fire burns on both canvases");
      else assert.ok(fire.every(canvas => canvas.blank), name + " no Max fire over the Ultra stars");
      const surge = await layerAt(490);
      assert.equal(surge[1].blank, form === "ultra", name + " only Max draws the Max surge over its build");
      // The skin (S-Quasar's copy of Rexonance's WebGL skin, round 2): where
      // it is live it grows the armour on its own canvas and the engine's
      // canvas stands down under it; it is gone, and the engine's canvas
      // whole again, before the light.
      const skinState = () => stage.locator(".tb-assembly__engine").evaluate(host => ({
        live: host.dataset.tbsSkin ?? "",
        classic: host.querySelector(".rzn-canvas").style.opacity,
        backing: host.querySelector("canvas.tbs-skin")?.width ?? -1,
      }));
      const growing = await skinState();
      assert.notEqual(growing.backing, -1, name + " the skin's canvas is in the frame");
      skinLive.add(growing.live);
      if (form === "max" && growing.live) {
        assert.equal(growing.classic, "0", name + " the engine's canvas stands down under the skin");
        assert.ok(growing.backing > 0, name + " the skin's canvas is drawn");
      } else assert.equal(growing.classic, "", name + " without the skin the engine's own suit-up shows");
      const ended = await layerAt(1000);
      assert.ok(ended.every(canvas => canvas.blank), name + " nothing of the layer on the owner's art");
      assert.equal((await skinState()).classic, "", name + " the engine's canvas is whole again at the end");
      await layerAt(880);
      assert.equal((await skinState()).classic, "", name + " the skin has handed back before the light");
      await layerAt(905);
      await layerAt(300);
      assert.deepEqual((await layerAt(490)).map(canvas => canvas.pixels), surge.map(canvas => canvas.pixels), name + " reversible surge");
      assert.deepEqual((await layerAt(60)).map(canvas => canvas.pixels), fire.map(canvas => canvas.pixels), name + " reversible fire");
      assert.equal(await frameAt(490), middle, name + " the engine's frame after the layer's detour");
      const fullView = await visibleFrame();
      const magnifier = stage.getByRole("button", { name: "接合を拡大" });
      // The form's change eases the edition's frame for a moment: measure the
      // control once its box holds still (two reads 120 ms apart, up to 3 s).
      let rect = await magnifier.boundingBox();
      for (let i = 0; i < 25; i++) {
        await page.waitForTimeout(120);
        const next = await magnifier.boundingBox();
        const still = rect && next && ["x", "y", "width", "height"].every(k => Math.abs(rect[k] - next[k]) < 0.01);
        rect = next;
        if (still) break;
      }
      assert.ok(rect && rect.height >= 44 && rect.x >= 0 && rect.x + rect.width <= width);
      await magnifier.click();
      assert.equal(await slider.inputValue(), "490");
      assert.equal(await frameAt(490), middle, name + " same armor under the inspection camera");
      const camera = async () => {
        const detail = await figure.evaluate((el) => ({
          box: el.getBoundingClientRect().toJSON(),
          stage: el.querySelector(".tb-assembly__stage")?.getBoundingClientRect().toJSON(),
          transform: el.querySelector(".tb-assembly__stage")?.style.transform,
          animations: el.getAnimations({ subtree: true }).map((a) => a.playState),
          scroll: { x: scrollX, y: scrollY },
          dpr: devicePixelRatio,
          skin: el.querySelector(".tb-assembly__engine")?.dataset.tbsSkin ?? "",
          layers: [...el.querySelectorAll("canvas")].map((canvas) => ({
            name: canvas.className,
            width: canvas.width,
            height: canvas.height,
            opacity: getComputedStyle(canvas).opacity,
            pixels: canvas.toDataURL(),
          })),
        }));
        for (const layer of detail.layers) {
          if (layer.pixels) layer.pixels = createHash("sha256").update(layer.pixels).digest("hex");
        }
        return detail;
      };
      const firstCamera = await camera();
      if (form === "max" && firstCamera.skin === "live") {
        const retained = await figure.locator("canvas.tbs-skin").evaluate((canvas) => {
          const blank = document.createElement("canvas");
          blank.width = canvas.width;
          blank.height = canvas.height;
          return canvas.toDataURL() !== blank.toDataURL();
        });
        assert.ok(retained, name + " the paused WebGL skin survives composition");
      }
      const closeup = await visibleFrame();
      assert.ok(!sameView(closeup, fullView), name + " magnified seating in the viewport");
      await frameAt(810);
      assert.ok(!sameView(await visibleFrame(), closeup), name + " inspection follows the forming part");
      assert.equal(await frameAt(490), middle, name + " same armor after the close-up visits another phase");
      const returnedCamera = await camera();
      const returned = await visibleFrame();
      assert.deepEqual(returnedCamera.layers, firstCamera.layers, name + " same layers after magnified rewind");
      if (!sameView(returned, closeup)) {
        let changed = 0, peak = 0;
        for (let i = 0; i < returned.length; i++) {
          const diff = Math.abs(returned[i] - closeup[i]);
          if (diff > 2) changed++;
          peak = Math.max(peak, diff);
        }
        console.error(JSON.stringify({ name, form, firstCamera, after: returnedCamera, changed, peak }));
      }
      assert.ok(sameView(returned, closeup), name + " reversible magnification");
      const full = stage.getByRole("button", { name: "全身に戻す" });
      await full.focus();
      await full.press("Enter");
      assert.equal(await slider.inputValue(), "490");
      assert.equal(await frameAt(490), middle, name + " exact full view restored");
      assert.ok(sameView(await visibleFrame(), fullView), name + " visible full framing restored");
      completed.push(end);
    }
    assert.notEqual(middleFrames[0], middleFrames[1], name + " the armour is already distinct halfway through assembly");
    assert.notEqual(completed[0], completed[1], name + " distinct approved forms");
    await frameAt(1000);
    const changeCanvas = stage.locator(".tb-assembly__morph");
    const maxButton = stage.locator('[data-assembly-form="max"]');
    const ultraButton = stage.locator('[data-assembly-form="ultra"]');
    await maxButton.press("Enter");
    await changeCanvas.waitFor({ state: "visible" });
    const maxMorph = await changeCanvas.elementHandle();
    const firstMaxFrame = await maxMorph.evaluate(canvas => canvas.toDataURL());
    await page.waitForFunction(({ canvas, first }) => canvas.toDataURL() !== first, { canvas: maxMorph, first: firstMaxFrame });
    await maxButton.press("Enter");
    assert.ok(await maxMorph.evaluate(canvas => canvas.isConnected), name + " selecting Max again preserves its animation");
    await ultraButton.press("Enter");
    await changeCanvas.waitFor({ state: "detached" });
    assert.ok(await maxMorph.evaluate(canvas => !canvas.isConnected), name + " the retired Max overlay cannot obscure Ultra");
    await maxMorph.dispose();
    await page.waitForSelector('#assembly[data-form="ultra"][data-mode="play"]');
    assert.ok(Number(await slider.inputValue()) < 400, name + " switching to Ultra starts its own assembly from the wearer");
    await ultraButton.press("Enter");
    await page.waitForFunction(input => Number(input.value) > 120, await slider.elementHandle());
    assert.equal(await stage.getAttribute("data-mode"), "play", name + " selecting the active Ultra continues the same play");
    await stage.locator("[data-assembly-play]").click();
    assert.equal(await stage.getAttribute("data-mode"), "manual");
    await frameAt(1000);
    await maxButton.press("Enter");
    await changeCanvas.waitFor({ state: "visible" });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.waitForSelector('#assembly[data-reduced="true"][data-form="max"]');
    await changeCanvas.waitFor({ state: "detached" });
    assert.equal(await stage.locator(".tb-assembly__still").getAttribute("src"), "/teloboros-saga/armor.webp?v=20261205", name + " changing the motion preference settles on the intended artwork");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.waitForSelector('#assembly[data-reduced="false"]');
    const formTabs = page.locator(".tb-forms__tabs");
    const maxTab = formTabs.getByRole("tab", { name: "マックス", exact: true });
    const ultraTab = formTabs.getByRole("tab", { name: "ウルトラ", exact: true });
    await maxTab.click();
    // The previous assembly and the form gallery share selection. Require a
    // settled Max portrait before testing an interruption in the other direction.
    await page.waitForFunction(() => {
      const stage = document.querySelector('.tb-forms__stage[data-form="max"]');
      const max = stage?.querySelector('img[data-visible="true"]');
      return max?.complete && max.naturalWidth > 0 && !stage.querySelector(".tb-portrait-armor");
    });
    for (const key of ["Control+End", "Shift+ArrowRight"]) {
      await maxTab.press(key);
      assert.equal(await maxTab.getAttribute("aria-selected"), "true", name + " leaves " + key + " to the reader");
    }
    // Control+End belongs to the browser. Its native scroll may continue
    // after keyup and otherwise carry the portrait offscreen during End.
    let stable = 0;
    let lastY = await page.evaluate(() => scrollY);
    for (let sample = 0; sample < 30 && stable < 3; sample++) {
      await page.waitForTimeout(120);
      const y = await page.evaluate(() => scrollY);
      stable = Math.abs(y - lastY) < 0.5 ? stable + 1 : 0;
      lastY = y;
    }
    assert.equal(stable, 3, name + " native modifier scroll settles before plain End");
    await maxTab.press("End");
    assert.equal(await ultraTab.getAttribute("aria-selected"), "true", name + " plain End selects Ultra");
    // Interrupt the portrait as soon as its painted surface has taken over.
    const portrait = page.locator(".tb-forms__lens .tb-portrait-armor[data-ready] canvas");
    await portrait.waitFor({ state: "visible" });
    const activePortrait = await portrait.elementHandle();
    assert.ok(await activePortrait.evaluate(canvas => {
      const image = canvas.closest(".tb-forms__lens").querySelector('img[data-visible="true"]');
      return canvas.width > 0 && canvas.height > 0 && getComputedStyle(image).opacity === "0";
    }), name + " the painted portrait replaces the original without a second silhouette");
    await ultraTab.press("Home");
    assert.equal(await maxTab.getAttribute("aria-selected"), "true", name + " plain Home selects Max");
    await portrait.waitFor({ state: "detached" });
    assert.deepEqual(await activePortrait.evaluate(canvas => [canvas.isConnected, canvas.width, canvas.height]),
      [false, 0, 0], name + " the interrupted portrait releases its drawing surface");
    assert.equal(await page.locator(".tb-forms__stage").getAttribute("data-form"), "max");
    await activePortrait.dispose();
    assert.deepEqual(errors, []);
    assert.deepEqual(cells, [], name + " no 12-02 nanite cell atlas");
    for (const asset of [TELOBOROS_RX_UNDERSUIT, TELOBOROS_RX_FIGURE]) {
      assert.ok(suit.includes(new URL(asset, preview).href), name + " requested " + asset);
    }
    await page.setViewportSize({ width: 1024, height: 768 });
    await stage.evaluate(section => scrollTo({
      top: scrollY + section.getBoundingClientRect().top + 320,
      behavior: "instant",
    }));
    await page.waitForFunction(() => {
      const bounds = selector => document.querySelector("#assembly " + selector).getBoundingClientRect();
      const frame = bounds(".tb-assembly__figure");
      const copy = bounds(".tb-assembly__copy");
      const consoleBox = bounds(".tb-assembly__console");
      return frame.height > 0 && frame.top >= 0 && frame.bottom <= innerHeight + 1
        && copy.bottom <= consoleBox.top + 1 && consoleBox.bottom <= innerHeight + 1;
    });
    await frameAt(490);
    if (skinLive.has("live")) {
      await page.waitForFunction(() => {
        const engine = document.querySelector(".tb-assembly__engine");
        return engine.dataset.tbsSkin === "live" && engine.querySelector(".rzn-canvas").style.opacity === "0";
      });
    }
    const lossInjected = await stage.locator(".tb-assembly__engine").evaluate(engine => {
      const classic = engine.querySelector(".rzn-canvas");
      if (engine.dataset.tbsSkin !== "live" || classic.style.opacity !== "0") return false;
      const loseContext = engine.querySelector(".tbs-skin").getContext("webgl")?.getExtension("WEBGL_lose_context");
      if (!loseContext) return false;
      loseContext.loseContext();
      return true;
    });
    if (lossInjected) {
      await page.waitForFunction(() => {
        const engine = document.querySelector(".tb-assembly__engine");
        return !engine.hasAttribute("data-tbs-skin") && engine.querySelector(".rzn-canvas").style.opacity === "";
      });
      assert.equal(await slider.inputValue(), "490", name + " a paused scene recovers from WebGL loss at the same progress");
      assert.deepEqual(errors, [], name + " WebGL context loss has no uncaught error");
      console.log(name + " restored the paused 2D assembly after WebGL context loss");
    } else console.log(name + " skipped WebGL loss injection (live skin or extension unavailable)");
    await page.close();
    if (skinLive.has("live")) await checkPartialSkinAllocation(browser, profile, name);
    else console.log(name + " skipped partial skin allocation (live skin unavailable)");
    await checkTouchReturns(browser, profile, name);
    await checkDocumentReturn(browser, profile, name);
    await checkChapterHash(browser, profile, name);
    await checkPortraitRecovery(browser, profile, name);
    await checkPortraitContinuity(browser, profile, name);
    await checkLandscapeRetry(browser, profile, name);

    const staticPage = await previewPage(browser, { ...profile, javaScriptEnabled: false });
    // "load", not "domcontentloaded": without scripts the stylesheets can still be
    // arriving at DOMContentLoaded on a busy machine, and the heading was read
    // before layout (2 of ~30 runs failed under load, 16/16 passed alone, 12-03).
    await staticPage.goto(url, { waitUntil: "load" });
    assert.ok(await staticPage.getByRole("heading", { level: 1 }).isVisible(), name + " readable without scripts");
    assert.equal(await staticPage.locator("a.dw-skip-link").getAttribute("href"), "#" + await staticPage.getByRole("heading", { level: 1 }).getAttribute("id"));
    await staticPage.getByRole("navigation", { name: "レクソナンスサーガ\u3000エスクエーサーの章" }).getByRole("link", { name: "装着", exact: true }).click();
    const alternate = staticPage.locator(".tb-assembly__static details").last();
    const summary = alternate.locator("summary");
    // Land below the sticky chapter bar before sending a real pointer event.
    // This also avoids a smooth fragment jump racing a second automated scroll.
    await summary.evaluate(el => window.scrollBy({ top: el.getBoundingClientRect().top - 150, behavior: "instant" }));
    await staticPage.waitForFunction(() => {
      const el = document.querySelector(".tb-assembly__static details:last-child summary");
      const box = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
    });
    const target = await summary.boundingBox();
    assert.ok(target);
    await staticPage.mouse.click(target.x + target.width / 2, target.y + target.height / 2);
    assert.ok(await alternate.locator("img").isVisible(), name + " static alternate form");
    await staticPage.close();
    console.log(name + " passed: pinned controls, distinct Max and Ultra assembly, reversible Ultra scrubbing, live reduced motion, art-exact end, close-up return, scroll pixel reversal, no cell atlas and static document; skin " + ([...skinLive].join("/") || "not live"));
  } finally {
    await browser.close();
  }
}

await runBrowserEngines(selectTeloborosAssemblyProfiles(process.env.TELOBOROS_ENGINE), verifyAssembly);
