// Local production-preview only: BASE_URL=http://127.0.0.1:8082 node scripts/verify-skip-link-fallback.mjs
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { localUrl } from "./harness/runtime.mjs";
import { EPISODE_ROUTE_META } from "../src/lib/episode-route-meta.ts";

const base = localUrl(process.env.BASE_URL || "http://127.0.0.1:8082");
const targets = [
  ["/download", "export-heading"],
  ["/form-archive", "form-archive-main"],
  ["/login", "main-content"],
  ["/search", "search-title"],
  ["/staff-registration", "staff-registration-title"],
  ["/dream-chapter", "dream-title"],
  ["/ex-saga-driver", "main"],
  ["/rexonance-saga", "rxs-title"],
  ["/rexonance-saga-s-quasar", "main"],
  ["/extreme-saga", "exs-title"],
  ["/far-from-saga", "ffs-title"],
  ["/illusionculum-saga", "ics-title"],
  ["/meta-unitas-saga", "mus-title"],
  ["/final-stage", "fst-title"],
  ["/gallery", "gallery-title"],
  ["/gallery-tours", "main"],
  ["/exhibition", "main"],
  ["/saga-cinema", "main"],
  ["/library", "library-main"],
  ["/transformation-lab", "lab-title"],
  ["/world", "top"],
  ["/world-map", "world-map-title"],
  ["/World-Map", "world-map-title"],
  ["/World/EP/01", "episode-title"],
  ...EPISODE_ROUTE_META.map(({ no }) => [`/world/ep/${no}`, "episode-title"]),
];
for (const [path, id] of targets) {
  // /login without a destination is normalized by the router. Check that
  // single, local hop explicitly so no redirect can leave the preview.
  let response = await fetch(new URL(path, base), { redirect: path === "/login" ? "manual" : "error" });
  if (path === "/login" && response.status === 307) {
    const destination = "/login?returnTo=%2Fworld";
    assert.equal(response.headers.get("location"), destination, path);
    await response.body?.cancel();
    response = await fetch(new URL(destination, base), { redirect: "error" });
  }
  assert.equal(response.status, 200, path);
  const html = await response.text();
  if (path === "/login") assert.ok(html.includes('class="dw-account-back" href="/world"'), path);
  assert.ok(html.includes(`class="dw-skip-link" href="#${id}"`), path);
  const tag = html.match(new RegExp(`<(?:main|h1|section)\\b[^>]*\\bid="${id}"[^>]*>`))?.[0];
  assert.ok(tag?.includes('tabindex="-1"') && tag.includes("data-skip-native-target"), path);
}

const browser = await chromium.launch(
  process.env.CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.CHROMIUM_EXECUTABLE }
    : { channel: process.env.PW_BROWSER_CHANNEL || "chrome" },
);
try {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  let gate;
  let release;
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (new URL(request.url()).origin !== base || !["GET", "HEAD"].includes(request.method()))
      return route.abort();
    if (gate && request.resourceType() === "script") await gate;
    return route.continue();
  });

  // The command deck uses its own native skip link in both render phases.
  const deckSkip = page.locator(".command-deck-skip");
  const deckMain = page.locator("#command-deck-main");
  const deckHydrated = () =>
    Object.keys(document.querySelector(".command-deck-skip") ?? {}).some((key) =>
      key.startsWith("__reactProps$"),
    );
  const deckFocusVisible = () => deckMain.evaluate((element) => {
    const styles = getComputedStyle(element);
    return element === document.activeElement && element.matches(":target:focus-visible") &&
      styles.outlineStyle === "solid" && parseFloat(styles.outlineWidth) >= 2 &&
      parseFloat(styles.outlineOffset) <= -2;
  });
  await page.setViewportSize({ width: 390, height: 844 });
  gate = new Promise((resolve) => { release = resolve; });
  try {
    await page.goto(base, { waitUntil: "commit" });
    await deckMain.waitFor();
    assert.equal(await page.evaluate(deckHydrated), false);
    await page.keyboard.press("Tab");
    assert.ok(await deckSkip.evaluate((element) => element === document.activeElement));
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.activeElement?.id === "command-deck-main");
    assert.equal(page.url(), new URL("/#command-deck-main", base).href);
    assert.ok(await deckFocusVisible(), "command deck skip shows focus inside the main landmark");
  } finally {
    release();
    gate = undefined;
  }
  await page.waitForFunction(deckHydrated);
  assert.ok(await deckFocusVisible(), "command deck skip keeps its focus indicator after hydration");
  await page.keyboard.press("Tab");
  assert.ok(await deckMain.evaluate((element) =>
    element !== document.activeElement && element.contains(document.activeElement),
  ), "the next Tab starts inside the command deck's main content");
  console.log("390px /: native keyboard skip and visible focus through hydration passed");

  const skip = page.locator(".dw-skip-link");
  const title = page.locator("#world-map-title");
  const offsetFromHeader = () => title.evaluate((element) =>
    element.getBoundingClientRect().top - document.querySelector(".wm-header").getBoundingClientRect().bottom
  );
  const hasHydrated = () =>
    Object.keys(document.querySelector(".dw-skip-link")).some((key) => key.startsWith("__reactProps$"));
  const nativeSkipVisible = (attached) => {
    const target = document.querySelector("#main:target:focus-visible");
    if (!target || target !== document.activeElement) return false;
    if (attached && !Object.keys(target).some((key) => key.startsWith("__reactProps$"))) return false;
    const cinema = location.pathname === "/saga-cinema";
    const heading = target.matches("h1") ? target : target.querySelector(cinema ? ".hero .logo-crop" : "h1");
    const header = document.querySelector(".tb-nav-shell, .gallery-topbar, .saga-cinema .site-header");
    if (!heading || !header) return false;
    // The cinema focuses the whole main, but its visible ring is around the hero logo.
    const mark = cinema ? heading : target;
    const styles = getComputedStyle(mark);
    const width = parseFloat(styles.outlineWidth);
    const clearance = mark === heading ? parseFloat(styles.outlineOffset) + width : 0;
    const bounds = heading.getBoundingClientRect();
    return (
      styles.outlineStyle === "solid" && width >= 2 &&
      bounds.width > 0 && bounds.height > 0 &&
      bounds.top - clearance >= header.getBoundingClientRect().bottom &&
      bounds.bottom + clearance <= innerHeight &&
      (!header.matches(".tb-nav-shell") || target.closest(".tb-hero")?.scrollTop === 0)
    );
  };
  // Before hydration a fragment may scroll correctly yet leave focus on
  // <body>. Exercise the native keyboard path, including a selected work.
  const skipOffset = () => {
    const heading = document.querySelector("#main");
    const padding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    return padding + parseFloat(getComputedStyle(heading).scrollMarginBlockStart);
  };
  for (const [path, width, height] of [
    ["/exhibition?work=g113", 390, 844],
    ["/gallery-tours", 390, 844],
    ["/saga-cinema", 390, 844],
    ["/rexonance-saga-s-quasar", 390, 844],
    ["/rexonance-saga-s-quasar", 1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    let initialOffset;
    gate = new Promise((resolve) => { release = resolve; });
    try {
      await page.goto(new URL(path, base).href, { waitUntil: "commit" });
      await page.locator("#main").waitFor();
      assert.equal(await page.evaluate(hasHydrated), false, path);
      await page.keyboard.press("Tab");
      assert.ok(await skip.evaluate((element) => element === document.activeElement), path);
      await page.keyboard.press("Enter");
      await page.waitForFunction(nativeSkipVisible, false);
      initialOffset = await page.evaluate(skipOffset);
      assert.equal(page.url(), new URL(`${path}#main`, base).href);
    } finally {
      release();
      gate = undefined;
    }
    await page.waitForFunction(hasHydrated);
    if (path === "/rexonance-saga-s-quasar") {
      // The world sheet starts contributing scroll padding after React
      // attaches. A late fragment scroll must not add the header twice.
      await page.waitForFunction(() => document.documentElement.dataset.mode === "world");
      assert.equal(await page.evaluate(skipOffset), initialOffset, `${path} at ${width}px`);
    }
    await page.waitForFunction(nativeSkipVisible, true);
    assert.equal(page.url(), new URL(`${path}#main`, base).href);
    console.log(`${width}px ${path}: native keyboard skip and visible focus through hydration passed`);
  }
  const layout = () => title.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    const styles = getComputedStyle(element);
    return {
      focused: document.activeElement === element && element.matches(":focus-visible"),
      outline: styles.outlineStyle === "solid" && parseFloat(styles.outlineWidth) >= 2,
      marker: element.dataset.skipMark,
      visible: bounds.top >= 64 && bounds.bottom <= innerHeight,
    };
  });
  const deep = "/world-map?view=list#wm-selected-record";
  // The skip link has to lead back from further down the page. On a wide window
  // the record opens beside the list at the page's top, so nothing scrolls on
  // arrival there: go down by hand once the record stands under the header.
  const landOnRecord = () =>
    page.waitForFunction(() => {
      if (scrollY > 200) return true;
      const top = document.querySelector("#wm-selected-record")?.getBoundingClientRect().top;
      return top >= 0 && top <= 120;
    });
  // Once hydrated, the page aligns the record again for about a second and
  // takes back a scroll that no reader's gesture made. Scroll, measure and
  // focus in one step: a later look can find the page at its top again.
  const focusSkipFromBelow = async () => {
    const y = await skip.evaluate((element) => {
      if (scrollY <= 200) scrollTo({ top: 400, behavior: "instant" });
      const reached = scrollY;
      element.focus();
      return reached;
    });
    assert.ok(y > 200, `the page can be read from below its top: ${y}px`);
    assert.ok(await skip.evaluate((element) => element === document.activeElement));
  };
  for (const [width, height] of [[390, 844], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    for (const path of ["/world-map", deep]) {
      gate = new Promise((resolve) => { release = resolve; });
      await page.goto(new URL(path, base).href, { waitUntil: "commit" });
      await title.waitFor();
      assert.equal(await page.evaluate(hasHydrated), false);
      if (path === deep) {
        await landOnRecord();
        await focusSkipFromBelow();
      } else {
        await page.keyboard.press("Tab");
        assert.ok(await skip.evaluate((element) => document.activeElement === element));
      }
      await page.keyboard.press("Enter");
      // A Playwright navigation wait also waits for page load, which is held here.
      await page.waitForFunction(() => location.hash === "#world-map-title");
      assert.deepEqual(await layout(), { focused: true, outline: true, marker: undefined, visible: true });
      const position = await offsetFromHeader();
      release();
      gate = undefined;
      await page.waitForFunction(hasHydrated);
      // Responsive chrome can change height on attach; preserve focus and
      // the heading's visible offset relative to that chrome, not absolute y.
      await page.waitForTimeout(500);
      assert.deepEqual(await layout(), { focused: true, outline: true, marker: undefined, visible: true });
      assert.ok(Math.abs((await offsetFromHeader()) - position) <= 2);
    }

    await page.goto(new URL(deep, base).href, { waitUntil: "commit" });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(hasHydrated);
    await landOnRecord();
    await page.waitForTimeout(250);
    await focusSkipFromBelow();
    const historyBefore = await page.evaluate(() => history.length);
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.activeElement?.id === "world-map-title" && scrollY < 100);
    assert.equal(new URL(page.url()).hash, "#wm-selected-record");
    assert.equal(await page.evaluate(() => history.length), historyBefore);
    assert.deepEqual(await layout(), { focused: true, outline: true, marker: "true", visible: true });
    // The link keeps the fragment. Its last pending alignment must not
    // scroll the focused heading back out of view after the first frame.
    await page.waitForFunction(() => !document.documentElement.hasAttribute("data-route-scroll-settling"));
    assert.deepEqual(await layout(), { focused: true, outline: true, marker: "true", visible: true });
    assert.equal(new URL(page.url()).hash, "#wm-selected-record");
    assert.equal(await page.evaluate(() => history.length), historyBefore);
    console.log(`${width}px: normal/deep native skip, visible focus, hydrated hash and marker passed`);
  }
  console.log(`${targets.length} SSR skip targets verified`);
} finally {
  await browser.close();
}
