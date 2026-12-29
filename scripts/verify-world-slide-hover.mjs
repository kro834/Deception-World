import assert from "node:assert/strict";
import { chromium } from "playwright";
import { checkedUrl } from "./browser-guard.mjs";

const origin = new URL(checkedUrl(process.env.BASE_URL ?? "http://127.0.0.1:8082")).origin;
const browser = await chromium.launch({
  ...(process.env.PW_BROWSER_EXECUTABLE
    ? { executablePath: process.env.PW_BROWSER_EXECUTABLE }
    : { channel: process.env.PW_BROWSER_CHANNEL ?? "chrome" }),
  args: ["--blink-settings=availablePointerTypes=6,primaryPointerType=4,availableHoverTypes=3,primaryHoverType=2"],
});

const paint = (button) =>
  button.evaluate(async (node) => {
    const arrows = node.querySelector(".ios-slide-open-arrows");
    const properties = ["background-color", "border-top-color", "box-shadow", "translate"];
    const transitions = [node, arrows].flatMap((part) =>
      part.getAnimations().filter((animation) => properties.includes(animation.transitionProperty)),
    );
    await Promise.allSettled(transitions.map((animation) => animation.finished));
    const { backgroundColor, borderTopColor, boxShadow } = getComputedStyle(node);
    return { backgroundColor, borderTopColor, boxShadow, arrows: getComputedStyle(arrows).translate };
  });

try {
  const context = await browser.newContext({
    viewport: { width: 1512, height: 993 },
    serviceWorkers: "block",
  });
  await context.route("**/*", (route) => {
    const request = route.request();
    return new URL(request.url()).origin === origin && ["GET", "HEAD"].includes(request.method())
      ? route.continue()
      : route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(new URL("/world", origin).href, { waitUntil: "domcontentloaded" });
  await page.locator("html[data-press-ready]:not([data-loading], [data-route-scroll-settling])").waitFor();
  assert.ok(await page.evaluate(() =>
    matchMedia("(pointer: fine) and (hover: hover) and (any-pointer: coarse)").matches,
  ), "expected hybrid input");
  const input = await context.newCDPSession(page);

  for (const selector of [".rider-dossier-open", ".world-column-slide-open"]) {
    const button = page.locator(selector);
    await button.hover();
    await page.mouse.move(1, 1);
    const resting = await paint(button);
    await button.hover();
    const hovered = await paint(button);
    assert.notDeepEqual(hovered, resting, `${selector} responds to mouse hover`);

    // A cancelled touch leaves Chromium's :hover on the stationary mouse.
    const { x, y, width, height } = await button.boundingBox();
    await input.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: x + width / 2, y: y + height / 2 }],
    });
    await input.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
    await page.locator("html[data-touch-input]").waitFor();
    assert.ok(await button.evaluate((node) => node.matches(":hover")), `${selector} still matches :hover`);
    assert.deepEqual(await paint(button), resting, `${selector} clears hover paint on direct touch`);

    await page.mouse.move(1, 1);
    await button.hover();
    assert.deepEqual(await paint(button), hovered, `${selector} resumes mouse hover`);
    console.log(`PASS ${selector} at rest, after touch cancellation, and after mouse takeover`);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
