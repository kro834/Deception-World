// Exercise a mouse and a direct touch in the same Chromium context on `/`.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = new URL(process.env.BASE_URL || "http://127.0.0.1:8317");
assert.ok(
  base.hostname === "127.0.0.1" && ["http:", "https:"].includes(base.protocol),
  "Use a loopback preview",
);

async function paint(control) {
  return control.evaluate(async (node) => {
    await new Promise(requestAnimationFrame);
    await Promise.allSettled(node.getAnimations({ subtree: true })
      .filter((animation) => animation instanceof CSSTransition)
      .map((animation) => animation.finished));
    const style = getComputedStyle(node);
    const glyph = node.querySelector(".side-panel-trigger-glyph");
    return {
      background: style.backgroundImage,
      backgroundColor: style.backgroundColor,
      borderColor: style.borderColor,
      color: style.color,
      shadow: style.boxShadow,
      ...(glyph && {
        cell: getComputedStyle(glyph.querySelector("i")).boxShadow,
        outline: getComputedStyle(glyph, "::after").boxShadow,
        fill: getComputedStyle(glyph, "::after").backgroundColor,
      }),
    };
  });
}

const browser = await chromium.launch({
  ...(process.env.PW_EXECUTABLE_PATH
    ? { executablePath: process.env.PW_EXECUTABLE_PATH }
    : { channel: process.env.PW_BROWSER_CHANNEL || "chrome" }),
  args: ["--blink-settings=availablePointerTypes=6,primaryPointerType=4,availableHoverTypes=3,primaryHoverType=2"],
  proxy: { server: "http://127.0.0.1:9", bypass: "127.0.0.1" },
});
try {
  const page = await browser.newPage({
    viewport: { width: 1512, height: 993 },
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  await page.route("**/*", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== base.origin || !["GET", "HEAD"].includes(request.method())) return route.abort();
    if (url.pathname.startsWith("/api/auth/")) return route.fulfill({ json: null });
    return route.continue();
  });
  await page.goto(new URL("/", base).href, { waitUntil: "domcontentloaded" });
  await page.locator("html[data-press-ready]").waitFor();
  await page.getByRole("tablist", { name: "作品を切り替える" }).waitFor();
  assert.ok(await page.evaluate(() =>
    matchMedia("(pointer: fine) and (hover: hover) and (any-pointer: coarse)").matches,
  ), "Chromium must expose both mouse hover and direct touch");

  const input = await page.context().newCDPSession(page);
  const touchStart = (point) => input.send("Input.dispatchTouchEvent", {
    type: "touchStart", touchPoints: [point],
  });
  const touchFinish = (type) => input.send("Input.dispatchTouchEvent", { type, touchPoints: [] });
  const direct = page.locator("html[data-touch-input]");
  const opener = page.getByRole("button", { name: "メニューを開く", exact: true });
  const failures = [];
  for (const [label, control] of [
    ["menu launcher", opener],
    ["featured episode", page.locator(".command-deck-featured-jump > a")],
    ["chapter", page.locator(".command-deck-chapter-links > a").first()],
    ["unselected work", page.getByRole("tab", { selected: false }).first()],
  ]) {
    await control.scrollIntoViewIfNeeded();
    const gap = await page.evaluate(() => {
      const point = { x: innerWidth - 8, y: 31 };
      const target = document.elementFromPoint(point.x, point.y);
      if (!target || target.closest("a, button, input, select, summary, [role=button]"))
        throw new Error("The touch must land on the empty header gutter");
      return point;
    });
    await page.mouse.move(gap.x, gap.y);
    const resting = await paint(control);
    await control.hover();
    const hovered = await paint(control);
    assert.notDeepEqual(hovered, resting, `${label}: the mouse must produce visible hover`);

    // Keep the mouse parked on the control while a finger starts a separate
    // gesture in the gutter. Cancel the gesture without a compatibility click.
    await touchStart(gap);
    await direct.waitFor();
    await touchFinish("touchCancel");
    assert.ok(await control.evaluate((node) => node.matches(":hover")), `${label}: mouse is still parked`);
    const touched = await paint(control);
    const changed = Object.keys(resting).filter((property) => touched[property] !== resting[property]);
    if (changed.length) failures.push(`${label}: ${changed.join(", ")}`);

    await page.mouse.move(gap.x, gap.y);
    await control.hover();
    await direct.waitFor({ state: "detached" });
    assert.deepEqual(await paint(control), hovered, `${label}: actual mouse movement restores hover`);
  }

  const box = await opener.boundingBox();
  assert.ok(box, "menu launcher is visible");
  await touchStart({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  await touchFinish("touchEnd");
  const close = page.getByRole("button", { name: "メニューを閉じる", exact: true });
  await close.waitFor();
  await page.keyboard.press("Escape");
  await close.waitFor({ state: "hidden" });
  await page.locator('.side-panel-trigger[aria-expanded="false"]:focus-visible').waitFor();
  assert.deepEqual(failures, [], "Direct touch must release mouse-only paint on the home page");
  console.log("PASS home launcher, featured episode, chapter and work tab: mouse, touch and mouse again");
  console.log("PASS touch opens the home menu and Escape restores visible keyboard focus");
} finally {
  await browser.close();
}
