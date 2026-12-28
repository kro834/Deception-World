// Real mouse presses and taps in both engines. Chromium also exposes a
// trusted touch-drag API through CDP. These are not physical display tests.
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { localUrl } from "./harness/runtime.mjs";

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
    for (const route of routes) await check(browser, engine, route);
  } finally {
    await browser.close();
  }
}
