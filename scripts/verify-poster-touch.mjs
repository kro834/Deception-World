// Real mouse presses and taps in both engines. Chromium also exposes a
// trusted touch-drag API through CDP. These are not physical display tests.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, webkit } from "playwright";
import { localUrl } from "./harness/runtime.mjs";
import { checkWorldPosterRetry } from "./world-poster-retry-browser.mjs";

const origin = localUrl(process.env.BASE_URL || "http://127.0.0.1:8082");
const routes = [
  {
    path: "/world",
    stage: "#poster-stage",
    picture: ".world-stage-image-current",
    key: ".poster-shuffle",
    lock: ".poster-lock",
    count: 32,
  },
  {
    path: "/dream-chapter#posters",
    stage: "#dream-poster-panel",
    picture: ".dream-poster-current > img",
    key: ".dream-poster-shuffle",
    lock: ".dream-poster-lock",
    count: 15,
  },
];

export async function verifyWorldPosterRetry(browser) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  const firstPrint = Promise.withResolvers();
  const firstSource = /^\/deception-world-poster-delivery(?:-\d+)?\.webp$/;
  const selectedSource = "/poster-card-03-delivery.webp";
  let allowRetry = false;
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.route(
      (url) =>
        url.origin !== origin ||
        url.pathname.startsWith("/api/") ||
        firstSource.test(url.pathname) ||
        url.pathname === selectedSource,
      async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin !== origin || request.method() !== "GET" || url.pathname.startsWith("/api/"))
          return route.abort();
        if (allowRetry) return route.continue();
        // Let the reader choose another print while the first is still loading.
        if (firstSource.test(url.pathname)) await firstPrint.promise;
        await route.abort().catch(() => undefined);
      },
    );
    await page.goto(new URL("/world", origin).href, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(
      () =>
        document.querySelector("#top")?.hasAttribute("data-viewport-active") &&
        !document.querySelector(".load-gate, html[data-loading], html[data-route-scroll-settling]"),
      undefined,
      { timeout: 60_000 },
    );

    const readout = page.getByLabel("表示中のポスター", { exact: true });
    const retry = page
      .locator(".world-poster-recovery")
      .getByRole("button", { name: "再試行", exact: true });
    await page.locator(".world-print-reel [aria-current]").press("ArrowRight");
    await retry.waitFor();
    assert.equal(await readout.textContent(), "01 / 32");

    // The retained first print fails after the new selection's error.
    const image = page.locator(".world-stage-image-current");
    assert.equal(await image.evaluate((print) => print.complete), false);
    firstPrint.resolve();
    await page.locator(".world-stage-image-current[data-failed]").waitFor({ state: "attached" });
    allowRetry = true;
    await retry.press("Enter");
    await page.waitForFunction(
      () => document.querySelector("#poster-stage")?.getAttribute("aria-busy") === "false",
    );
    assert.equal(
      await readout.textContent(),
      "02 / 32",
      "retry must load the latest selection after the old image fails",
    );
    assert.equal(
      await image.evaluate(
        (print, source) =>
          print.complete &&
          print.naturalWidth > 0 &&
          new URL(print.currentSrc).pathname === source,
        selectedSource,
      ),
      true,
    );
    assert.equal(await page.locator(".world-poster-recovery").count(), 0);
    assert.equal(
      await page.locator(".poster-shuffle").evaluate((button) => button === document.activeElement),
      true,
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS",
      browser.browserType().name(),
      "/world",
      "late first-image error preserves the latest retry",
    );
  } finally {
    firstPrint.resolve();
    await page.close();
  }
}

async function centre(locator) {
  const point = await locator.evaluate(async (el) => {
    await document.fonts.ready;
    el.scrollIntoView({ block: "center", behavior: "instant" });
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    return { x, y, clear: el.contains(document.elementFromPoint(x, y)) };
  });
  assert.ok(point.clear, "the actual centre must be reachable");
  return point;
}

async function drag(page, locator, dx, session) {
  const { x, y } = await centre(locator);
  if (session) {
    const touch = (type, offset) =>
      session.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: offset == null ? [] : [{ x: x + offset, y, id: 1 }],
      });
    await touch("touchStart", 0);
    if (dx) for (let i = 1; i <= 5; i++) await touch("touchMove", (dx * i) / 5);
    await touch("touchEnd");
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y, { steps: 5 });
    await page.mouse.up();
  }
}

async function checkWorldZoomPan(browser) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  try {
    await page.context().route("**/*", (route) => {
      const request = route.request();
      return new URL(request.url()).origin === origin && ["GET", "HEAD"].includes(request.method())
        ? route.continue()
        : route.abort();
    });
    const response = await page.goto(new URL("/world", origin).href, {
      waitUntil: "domcontentloaded",
    });
    assert.ok(response?.ok(), "World must load from the local preview");
    await page.waitForFunction(
      () =>
        !document.querySelector(".load-gate, html[data-loading], html[data-route-scroll-settling]"),
    );
    const session = await page.context().newCDPSession(page);
    const selected = page.locator(".world-print-reel [aria-current]");
    const print = await selected.textContent();
    const distance = 64;
    for (const selector of ["#poster-stage", ".world-print-reel", ".poster-shuffle"]) {
      const target = page.locator(selector);
      for (const axis of ["y", "x"]) {
        await session.send("Emulation.setPageScaleFactor", { pageScaleFactor: 1 });
        await target.evaluate(async (node) => {
          window.scrollTo({
            top: scrollY + node.getBoundingClientRect().top - 150,
            behavior: "instant",
          });
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        });
        // Set the visual viewport as it would be after zooming in.
        await session.send("Emulation.setPageScaleFactor", { pageScaleFactor: 2 });
        await page.waitForFunction(
          () =>
            visualViewport.scale === 2 && document.documentElement.hasAttribute("data-page-zoomed"),
        );
        const start = await target.evaluate((node, distance) => {
          const rect = node.getBoundingClientRect();
          const viewport = visualViewport;
          const left = Math.max(rect.left, viewport.offsetLeft + distance + 10);
          const right = Math.min(rect.right, viewport.offsetLeft + viewport.width - 8);
          const top = Math.max(rect.top, viewport.offsetTop + distance + 10);
          const bottom = Math.min(rect.bottom, viewport.offsetTop + viewport.height - 8);
          const x = (left + right) / 2;
          const y = (top + bottom) / 2;
          return {
            x,
            y,
            panX: viewport.offsetLeft,
            panY: viewport.pageTop,
            reachable:
              left < right && top < bottom && node.contains(document.elementFromPoint(x, y)),
          };
        }, distance);
        assert.ok(start.reachable, `${selector}: touch target must be visible at 2× zoom`);
        const touch = (type, offset) =>
          session.send("Input.dispatchTouchEvent", {
            type,
            touchPoints:
              offset == null
                ? []
                : [
                    {
                      x: start.x - (axis === "x" ? offset : 0),
                      y: start.y - (axis === "y" ? offset : 0),
                      id: 1,
                    },
                  ],
          });
        await touch("touchStart", 0);
        for (let step = 1; step <= 8; step++) {
          await touch("touchMove", (distance * step) / 8);
          await page.waitForTimeout(16);
        }
        await touch("touchEnd");
        const moved = await page
          .waitForFunction(
            ({ axis, start }) =>
              axis === "x"
                ? visualViewport.offsetLeft > start.panX + 20
                : visualViewport.pageTop > start.panY + 20,
            { axis, start },
            { timeout: 3000 },
          )
          .catch(() => null);
        assert.ok(moved, `${selector}: zoomed direct touch must pan on the ${axis} axis`);
        const other = await page.evaluate(
          (axis) => (axis === "x" ? visualViewport.pageTop : visualViewport.offsetLeft),
          axis,
        );
        assert.ok(
          Math.abs(other - (axis === "x" ? start.panY : start.panX)) <= 2,
          `${selector}: panning on the ${axis} axis moved the other axis`,
        );
        assert.equal(
          await selected.textContent(),
          print,
          `${selector}: panning changed the poster`,
        );
      }
    }
    console.log("PASS chromium /world poster surfaces pan on both axes at 2× zoom");
  } finally {
    await page.close();
  }
}

async function check(browser, engine, route) {
  const page = await browser.newPage({
    viewport: { width: 1512, height: 830 },
    deviceScaleFactor: 2,
    // On Chromium hasTouch would replace the primary trackpad. Send
    // touches separately while retaining a real fine pointer and hover.
    hasTouch: engine === webkit,
    isMobile: false,
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  try {
    const session = engine === chromium ? await page.context().newCDPSession(page) : null;
    await page.goto(new URL(route.path, origin).href, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(
      (world) =>
        !document.querySelector(
          ".load-gate, html[data-route-scroll-settling], html[data-loading]",
        ) &&
        (world
          ? document.querySelector("#top")?.hasAttribute("data-viewport-active")
          : document.documentElement.dataset.dreamChapter === "true"),
      route.path === "/world",
    );
    if (session) {
      assert.ok(
        await page.evaluate(
          () => matchMedia("(pointer: fine) and (hover: hover) and (any-pointer: coarse)").matches,
        ),
        "both pointer types must be available at once",
      );
    }
    const stage = page.locator(route.stage);
    const button = page.locator(route.key);
    const settled = async (expected, previous) => {
      const result = await page.waitForFunction(
        ({ route, expected, previous }) => {
          const frame = document.querySelector(route.stage);
          const image = document.querySelector(route.picture);
          const index =
            route.path === "/world"
              ? parseInt(document.querySelector(".world-stage-readout output").textContent, 10)
              : 1 + Number(frame.getAttribute("aria-labelledby").split("-").at(-1));
          if (
            !(index >= 1 && index <= route.count) ||
            index === previous ||
            (expected != null && expected !== index) ||
            !image.complete ||
            !image.naturalWidth ||
            frame.getAttribute("aria-busy") !== "false" ||
            document.querySelector("[data-poster-drag]")
          )
            return false;
          return index;
        },
        { route, expected, previous },
        { timeout: 10000 },
      );
      return result.jsonValue();
    };

    await centre(stage);
    await settled(1);
    // Focus transfer blurs the lock between pointerdown and the first move.
    // The very first drag must still work, without a second attempt.
    await page.locator(route.lock).evaluate((el) => el.focus({ preventScroll: true }));
    await drag(page, stage, -90);
    await settled(2);
    await drag(page, stage, 90, session);
    await settled(1);
    if (route.path === "/world") {
      const rail = page.locator(".world-print-reel");
      await drag(page, rail, -88, session);
      await settled(2);
      await rail.locator("[aria-current]").press("ArrowLeft");
      await settled(1);
    }

    const seen = new Set([1]);
    let last = 1;
    for (const input of session
      ? ["flick", "drag", "tap", "keyboard"]
      : ["drag", "tap", "keyboard"]) {
      if (input === "flick") await drag(page, button, -64, session);
      if (input === "drag") await drag(page, button, 64);
      if (input === "tap") {
        if (session) await drag(page, button, 0, session);
        else await button.tap();
      }
      if (input === "keyboard") await button.press("Enter");
      last = await settled(null, last);
      assert.ok(!seen.has(last), input + " repeated a result before completing the round");
      seen.add(last);
    }
    assert.deepEqual(errors, []);
    console.log("PASS", engine.name(), route.path, "first drag, reverse, tap and key", [...seen]);
  } finally {
    await page.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch(
      engine === chromium
        ? {
            channel: process.env.PW_BROWSER_CHANNEL || "chrome",
            args: [
              "--blink-settings=availablePointerTypes=6,primaryPointerType=4,availableHoverTypes=3,primaryHoverType=2",
            ],
          }
        : {},
    );
    try {
      if (engine === chromium) await checkWorldZoomPan(browser);
      await verifyWorldPosterRetry(browser);
      await checkWorldPosterRetry(browser, origin);
      for (const route of routes) await check(browser, engine, route);
    } finally {
      await browser.close();
    }
  }
}
