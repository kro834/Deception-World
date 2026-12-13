// DOSSIER_PROFILES=compact,split DOSSIER_CASES=chapter,route PW_ENGINE=chromium|webkit
import assert from "node:assert/strict";
import { base, engine, runReadingCases } from "./reading-history-browser.mjs";

const dossier = "/characters/dante";
const world = "/world#manager-archive-dogs";
const opener = '#character-section-04 .varg-portrait a[href="#character-section-18"]';
const failures = [];

async function ready(page, path) {
  await page.waitForURL(new URL(path, base).href, { waitUntil: "commit" });
  await page.waitForFunction(
    (dogs) => {
      const root = document.documentElement;
      if (
        !history.state?.__TSR_key ||
        root.matches("[data-loading], [data-route-cover], [data-route-scroll-settling], [data-route-restoring]")
      ) return false;
      if (dogs) return document.querySelector('#manager-tab-3[aria-selected="true"]');
      return (
        document.querySelector('.dante-page .dossier-orbit[data-part="dossier-index"]') &&
        (location.hash === "#dossier-index" ||
          document.querySelector(`.dossier-contents a[href="${location.hash}"][aria-current="location"]`))
      );
    },
    path === world,
    { timeout: 45_000 },
  );
}

async function position(page, selector) {
  return page.locator(selector).evaluate(async (node) => {
    // Wait for the release of the full layout and any late font/anchor movement.
    // The expected position is never used to decide whether a sample is stable.
    const deadline = performance.now() + 8_000;
    let start;
    let since;
    do {
      const { top, bottom } = node.getBoundingClientRect();
      const inset = Math.max(0, ...Array.from(
        document.querySelectorAll(".manager-topbar, .dossier-reader, .site-shell .topbar"),
        (bar) => bar.getBoundingClientRect().bottom,
      ));
      const key = history.state?.__TSR_key;
      if (
        !start || start.key !== key || start.y !== scrollY || Math.abs(start.top - top) >= 1 ||
        document.fonts.status !== "loaded" ||
        document.documentElement.matches("[data-route-scroll-settling], [data-route-restoring]")
      ) {
        start = { key, y: scrollY, top };
        since = performance.now();
      } else if (performance.now() - since >= 300) {
        return { key, y: scrollY, top, bottom, inset, height: innerHeight };
      }
      await new Promise((done) => setTimeout(done, 100));
    } while (performance.now() < deadline);
    throw new Error(`Unstable dossier position at ${location.href}`);
  });
}

async function check(page, label, selector, saved) {
  const actual = await position(page, selector);
  const { y, top, bottom, inset, height } = actual;
  const visible = bottom > top && top >= inset - 1 && bottom <= height + 1;
  const restored = !saved ||
    (actual.key === saved.key && Math.abs(y - saved.y) <= 4 && Math.abs(top - saved.top) <= 4);
  const result = { label, actual, saved, visible, restored };
  console.log(JSON.stringify(result));
  // Collect both directions even when a fresh landing or Back was wrong.
  if (!visible || !restored) failures.push(result);
  return actual;
}

async function verify(page, profile, scenario) {
  const label = `${engine} ${profile} ${scenario}`;
  const chapter = scenario === "chapter";
  const source = dossier + (chapter ? "#dossier-index" : "#character-section-04");
  const destination = chapter ? dossier + "#character-section-18" : world;
  const heading = chapter ? "#character-section-18 h2" : "#manager-archive .threat-copy > h3";
  await page.goto(new URL(source, base).href, { waitUntil: "domcontentloaded" });
  await ready(page, source);
  if (!chapter) await check(page, `${label} direct`, "#character-section-04 h2");

  // Only set up the reader's position. Never scroll to correct any arrival.
  await page.locator(opener).evaluate((link) =>
    link.scrollIntoView({ block: "center", behavior: "instant" }),
  );
  const departure = await check(page, `${label} departure`, opener);
  assert.ok(departure.y > page.viewportSize().height, "start well below the dossier top");
  await page.locator(chapter ? opener : ".manager-back").click();
  await ready(page, destination);
  const landing = await check(page, `${label} fresh`, heading);
  assert.notEqual(landing.key, departure.key, "the link created a distinct visit");
  let reading = landing;
  const marker = chapter ? "#character-section-18 .varg-portrait figcaption" : heading;
  if (chapter) {
    // Forward must return to the new place, not simply replay the fresh jump.
    await page.locator(marker).evaluate((node) =>
      node.scrollIntoView({ block: "center", behavior: "instant" }),
    );
    reading = await check(page, `${label} reading`, marker);
    assert.ok(reading.y > landing.y + 100, "read beyond the chapter heading");
  }

  await page.goBack({ waitUntil: "commit" });
  await ready(page, source);
  await check(page, `${label} Back`, opener, departure);
  await page.goForward({ waitUntil: "commit" });
  await ready(page, destination);
  await check(page, `${label} Forward`, marker, reading);
}

await runReadingCases({
  prefix: "DOSSIER",
  wide: "split",
  cases: ["chapter", "route"],
  check: verify,
  failures,
});
