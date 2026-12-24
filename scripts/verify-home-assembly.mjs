// "/" below the first screen builds itself with the scroll (src/lib/command-deck-assembly.ts).
// The finished page must be what every reader without it gets, and what a
// reader with it gets wherever they stop. BASE_URL, ENGINES=chromium,webkit
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";

const base = process.env.BASE_URL || "http://127.0.0.1:8082";
const views = [
  [390, 664],
  [390, 844],
  [820, 1180],
  [1180, 820],
  [1440, 900],
];

const desk = views.at(-1);

const state = (page) =>
  page.evaluate(() => {
    const canvas = document.querySelector(".command-deck-assembly");
    const inWindow = (e) => {
      const { top, bottom } = e.getBoundingClientRect();
      return bottom > 1 && top < innerHeight - 1;
    };
    const prints = [...document.querySelectorAll("img[data-build]")];
    return {
      canvas: !!canvas,
      drawing: canvas ? getComputedStyle(canvas).visibility === "visible" : false,
      hidden: prints.filter((e) => getComputedStyle(e).opacity !== "1").length,
      hiddenInWindow: prints.filter((e) => inWindow(e) && getComputedStyle(e).opacity !== "1").length,
      prints: prints.length,
      height: document.documentElement.scrollHeight,
      width: document.documentElement.scrollWidth,
      clears: window.__clears ?? 0,
    };
  });
const settle = (page) =>
  page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
const scrollTo = async (page, top) => {
  await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), top);
  await settle(page);
};
// The comments' last row (62 px) comes in after the load, on a slow machine
// more than two seconds after: a page's height is read once it stands.
const comments = (page) => page.locator(".discussion-picture-index").waitFor();
const deck = (page) => page.locator('.command-deck-scene-buttons[role="tablist"]').waitFor();
// The layer takes its pictures one a frame, and a frame took 200ms and more
// on a busy runner: the work it starts with, or that a scroll leaves it, was
// still going on when a clock said that the page stood. So the layer is asked
// itself. It rests once it has done nothing for 700ms; one that goes on drawing
// never does, and that fails here.
const rest = async (page, message) => {
  const work = () => page.evaluate(() => window.__work);
  let before = await work();
  for (const limit = Date.now() + 20000; ; ) {
    await page.waitForTimeout(700);
    const now = await work();
    if (now === before) return;
    assert.ok(Date.now() < limit, `${message} (${now} calls and counting)`);
    before = now;
  }
};

async function open(browser, [width, height], options = {}, init) {
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: width < 1000,
    reducedMotion: "no-preference",
    ...options,
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    window.__clears = 0;
    // Work of this layer while a poster of the first screen is being swapped.
    window.__duringSwap = [];
    window.__work = 0;
    const layer = (gl) => gl.canvas.classList?.contains("command-deck-assembly");
    for (const name of ["clear", "drawArrays", "texImage2D", "generateMipmap", "linkProgram"]) {
      const own = WebGL2RenderingContext.prototype[name];
      WebGL2RenderingContext.prototype[name] = function (...args) {
        if (layer(this)) {
          if (name === "clear") window.__clears++;
          window.__work++;
          if (document.querySelector('.command-deck-artwork-stage[data-moving="true"]')) window.__duringSwap.push(name);
        }
        return own.apply(this, args);
      };
    }
  });
  if (init) await page.addInitScript(init);
  await page.goto(base, { waitUntil: "load" });
  await deck(page);
  return { context, page, errors };
}

for (const engine of (process.env.ENGINES || "chromium,webkit").split(",")) {
  const browser =
    engine === "webkit" ? await webkit.launch() : await chromium.launch({ channel: "chrome" });
  try {
    // The page without the layer: reduced motion never asks for it.
    const plain = await open(browser, desk, { reducedMotion: "reduce" });
    await comments(plain.page);
    await plain.page.waitForTimeout(1500);
    const finished = await state(plain.page);
    assert.equal(finished.canvas, false, "reduced motion keeps the finished page");
    assert.equal(finished.hidden, 0);
    await plain.context.close();

    const forced = await open(browser, desk, { forcedColors: "active" });
    await forced.page.waitForTimeout(1500);
    if (await forced.page.evaluate(() => matchMedia("(forced-colors: active)").matches)) {
      assert.equal((await state(forced.page)).canvas, false, "forced colours keep the finished page");
    }
    await forced.context.close();

    const economy = await open(browser, desk, {}, () => {
      new MutationObserver((_, own) => {
        if (!document.documentElement) return;
        document.documentElement.dataset.worldEffects = "economy";
        own.disconnect();
      }).observe(document, { childList: true });
    });
    await economy.page.waitForTimeout(1500);
    const light = await state(economy.page);
    assert.equal(light.canvas, false, "economy keeps the finished page");
    assert.equal(light.hidden, 0);
    await economy.context.close();

    for (const view of views) {
      const name = `${engine} ${view.join("x")}`;
      const { context, page, errors } = await open(browser, view);
      await comments(page);
      await page.waitForTimeout(2500);
      const top = await state(page);
      if (!top.canvas) {
        // No hardware WebGL2 here: the finished page stands.
        assert.equal(top.hidden, 0, `${name}: finished without WebGL`);
        console.log(name, "no WebGL2: finished page stands");
        await context.close();
        continue;
      }
      assert.equal(top.hiddenInWindow, 0, `${name}: the first screen is whole`);
      // The loose glass at the window's edge says that there is more to build. It
      // lies still, and what the first screen shows is never taken apart.
      assert.ok(top.drawing, `${name}: glass lies ready on the first screen`);
      await rest(page, `${name}: nothing is drawn at rest on the first screen`);
      assert.ok((await state(page)).drawing, `${name}: the glass lies there still`);
      if (view[0] === desk[0]) {
        assert.equal(top.height, finished.height, `${name}: the layer adds no height`);
      }
      assert.ok(top.width <= view[0], `${name}: no sideways scroll`);

      // Down the page: every picture is whole where it is read, and the layer
      // rests with the reader.
      const places = await page.evaluate(() =>
        [...document.querySelectorAll("img[data-build]")].map((e) => {
          const { top, bottom } = e.getBoundingClientRect();
          return { top: top + scrollY, bottom: bottom + scrollY };
        }),
      );
      let building = 0;
      const end = top.height - view[1];
      for (let y = 0; y < end; y += view[1] * 0.2) {
        await scrollTo(page, y);
        await page.waitForTimeout(60);
        building = Math.max(building, (await state(page)).hiddenInWindow);
      }
      assert.ok(building > 0, `${name}: pictures build on the way down`);
      for (const [index, { bottom }] of places.entries()) {
        const y = Math.min(end, Math.max(0, bottom - view[1] * 0.65));
        assert.ok(Number.isFinite(y));
        await scrollTo(page, y);
        const whole = await page.locator("img[data-build]").nth(index).evaluate((e) => ({
          opacity: getComputedStyle(e).opacity,
          foot: Math.round(e.getBoundingClientRect().bottom),
        }));
        assert.ok(whole.foot > 0 && whole.foot <= view[1], `${name}: picture ${index + 1} is in the window (foot ${whole.foot})`);
        assert.equal(whole.opacity, "1", `${name}: picture ${index + 1} is whole at the reading position (foot ${whole.foot}, y ${y})`);
      }
      await rest(page, `${name}: nothing is drawn at rest`);

      await scrollTo(page, end);
      assert.equal((await state(page)).drawing, false, `${name}: the layer goes when the last picture is whole`);
      await scrollTo(page, 0);
      await page.waitForTimeout(500);
      assert.equal((await state(page)).hiddenInWindow, 0, `${name}: the first screen is whole again on the way back`);

      // Back up: it comes apart again, continuously.
      // The third picture, or the first one after it that the first screen does
      // not show: what it shows is never taken apart.
      const first = places.slice(2).find((place) => place.top >= view[1]);
      await scrollTo(page, first.bottom - view[1] * 0.6);
      await page.waitForTimeout(500);
      await scrollTo(page, first.top + (first.bottom - first.top) * 0.5 - view[1]);
      assert.ok((await state(page)).hiddenInWindow > 0, `${name}: scrolling back takes a picture apart`);

      // A poster is swapped above a half-built picture while the page scrolls:
      // the layer stands still for as long as the two posters turn, then goes on
      // from where the reader is. Two swaps, the second as the first one ends.
      // A swap says something only if a scroll reached the page while it lasted,
      // and a machine too busy to show one frame of a turn brings none: then
      // the next swap is asked too. No swap may draw, whichever it is.
      const midway = first.top + (first.bottom - first.top) * 0.5 - view[1];
      for (let swap = 0, scrolled = 0; scrolled < 2; swap++) {
        assert.ok(swap < 12, `${name}: the page scrolled while the posters turned (${scrolled} of ${swap} swaps)`);
        const swapped = await page.evaluate(async (y) => {
          const stage = document.querySelector(".command-deck-artwork-stage");
          const frame = () => new Promise((done) => requestAnimationFrame(done));
          const before = window.__work;
          // The turn is read off the stage, and the scrolls that reach the page
          // while it lasts are counted. The frames of those 560ms say how fast
          // the machine is, not whether the poster was swapped: a runner's
          // WebKit had two or three of them (CI, 2026-12-23 and 12-24).
          const turn = { from: 0, to: 0, scrolls: 0 };
          const watch = new MutationObserver(() => {
            if (stage.dataset.moving === "true") turn.from ||= performance.now();
            else if (turn.from) turn.to ||= performance.now();
          });
          watch.observe(stage, { attributes: true, attributeFilter: ["data-moving"] });
          const count = () => {
            if (stage.dataset.moving === "true") turn.scrolls++;
          };
          window.addEventListener("scroll", count);
          document.querySelector('.command-deck-art-controls button[aria-label="次のビジュアル"]').click();
          let step = 0;
          const limit = performance.now() + 8000;
          while (!turn.to && performance.now() < limit) {
            await frame();
            window.scrollTo({ top: y + (step++ % 40), behavior: "instant" });
          }
          watch.disconnect();
          window.removeEventListener("scroll", count);
          window.scrollTo({ top: y, behavior: "instant" });
          for (let i = 0; i < 4; i++) await frame();
          return {
            turned: turn.to ? Math.round(turn.to - turn.from) : 0,
            scrolls: turn.scrolls,
            during: window.__duringSwap,
            worked: window.__work - before,
          };
        }, midway);
        assert.ok(swapped.turned > 0, `${name}: the poster was swapped`);
        if (swapped.scrolls) scrolled++;
        assert.deepEqual(swapped.during, [], `${name}: nothing is drawn or uploaded during a swap`);
        assert.ok(swapped.worked > 0, `${name}: the layer goes on after the swap`);
        assert.ok((await state(page)).hiddenInWindow > 0, `${name}: from the same offset`);
      }

      // A keyboard reader's picture is whole.
      await page.keyboard.press("Tab");
      const link = page.locator(".command-deck-chrono-card").nth(2);
      await link.focus();
      await settle(page);
      if (await link.evaluate((e) => e.matches(":focus-visible"))) {
        assert.equal(await link.locator("img").evaluate((e) => getComputedStyle(e).opacity), "1", `${name}: focus shows the picture whole`);
      }

      // Reload in the middle of the page: what is in the window stays whole.
      await scrollTo(page, first.top + (first.bottom - first.top) * 0.5 - view[1]);
      await page.reload({ waitUntil: "load" });
      await deck(page);
      for (let i = 0; i < 12; i++) {
        assert.equal((await state(page)).hiddenInWindow, 0, `${name}: a reload never breaks up what is read`);
        await page.waitForTimeout(200);
      }

      // Back from a dossier opened out of a half-built wall: the same place,
      // and whole, however long the engine takes to return.
      await scrollTo(page, 0);
      await page.waitForTimeout(900);
      const wall = await page.locator(".command-deck-rider-wall").evaluate((e) => {
        const { top, height } = e.getBoundingClientRect();
        return { top: top + scrollY, height };
      });
      const half = Math.round(wall.top + wall.height * 0.45 - view[1]);
      for (let y = 0; y < half; y += view[1] * 0.4) {
        await scrollTo(page, y);
        await page.waitForTimeout(80);
      }
      await scrollTo(page, half);
      assert.ok((await state(page)).hiddenInWindow > 0, `${name}: the wall is half built`);
      await page.locator('.command-deck-rider[href="/riders/realm"]').dispatchEvent("click", { detail: 1 });
      await page.waitForURL("**/riders/realm");
      await page.locator("html:not([data-loading])").waitFor();
      assert.equal(await page.locator(".command-deck-assembly").count(), 0, `${name}: the layer leaves with the page`);
      await page.goBack();
      await deck(page);
      for (let i = 0; i < 12; i++) {
        assert.equal((await state(page)).hiddenInWindow, 0, `${name}: Back lands on whole pictures`);
        await page.waitForTimeout(200);
      }
      const landed = await page.evaluate(() => scrollY);
      assert.ok(Math.abs(landed - half) <= 2, `${name}: Back keeps the place (${half} → ${landed})`);

      // The context goes: the finished page is there at once.
      await scrollTo(page, 0);
      await page.waitForTimeout(600);
      await scrollTo(page, first.top + (first.bottom - first.top) * 0.5 - view[1]);
      await page.evaluate(() => {
        const canvas = document.querySelector(".command-deck-assembly");
        canvas.getContext("webgl2").getExtension("WEBGL_lose_context").loseContext();
      });
      await page.waitForTimeout(300);
      const gone = await state(page);
      assert.equal(gone.canvas, false, `${name}: a lost context removes the layer`);
      assert.equal(gone.hidden, 0, `${name}: and leaves every picture`);

      // Reduced motion chosen on the way.
      await page.reload({ waitUntil: "load" });
      await deck(page);
      await page.waitForTimeout(1800);
      // The page hears of it with its next frame, and on a busy runner that frame
      // alone took longer than the 200ms this check used to give it. So the page
      // answers itself: the layer is gone in the frame that brings the change.
      await page.evaluate(() => {
        window.__layerEnded = new Promise((done) => {
          window.setTimeout(() => done("the change never came"), 15000);
          window.matchMedia("(prefers-reduced-motion: reduce)").addEventListener(
            "change",
            () => window.requestAnimationFrame(() => done(!document.querySelector(".command-deck-assembly"))),
            { once: true },
          );
        });
      });
      await page.emulateMedia({ reducedMotion: "reduce" });
      assert.equal(await page.evaluate(() => window.__layerEnded), true, `${name}: reduced motion ends the layer at once`);
      const still = await state(page);
      assert.equal(still.canvas, false, `${name}: reduced motion ends the layer`);
      assert.equal(still.hidden, 0);
      assert.deepEqual(errors, [], name);
      console.log(name, "builds, rests, returns and falls back");
      await context.close();
    }
  } finally {
    await browser.close();
  }
}
