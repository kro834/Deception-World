// WORLD_PROFILES=compact,desktop PW_ENGINE=chromium|webkit
// WORLD_CASES=same,document,rider,riderDocument,riderReturn,riderCast,riderEpisode,guide
import assert from "node:assert/strict";
import { base, engine, runReadingCases } from "./reading-history-browser.mjs";

const failures = [];

// A URL cannot distinguish two visits to #top. Wait for the entry itself,
// then require a stationary viewport and landmark after the route guards lift.
async function settled(page, id, label, { key, marker, path = `/world#${id}`, stableMs = 300 } = {}) {
  const url = new URL(path, base);
  await page.waitForURL(url.href, { waitUntil: "commit" });
  const value = await page.evaluate(
    async ({ id, key, marker, href, stableMs }) => {
      const sample = () => {
        const root = document.documentElement;
        const entry = history.state?.__TSR_key;
        const anchor = document.getElementById(id);
        const element = marker ? document.querySelector(marker) : anchor;
        if (
          !entry || (key && entry !== key) || !anchor || !element ||
          location.href !== href ||
          root.dataset.worldPageVisible !== "true" ||
          root.matches("[data-loading], [data-route-cover], [data-route-scroll-settling]") ||
          document.fonts.status !== "loaded"
        ) return null;
        // The viewport can be still for several samples before the compositor
        // starts a card's entrance. Measure the opener after that translation,
        // then require the full stationary interval and the same pixel tolerance.
        if (marker) {
          for (let node = element; node; node = node.parentElement) {
            if (node.getAnimations().some((animation) =>
              ["riderCopyIn", "managerCopyIn", "managerArchiveSwapIn"].includes(animation.animationName) &&
              (animation.pending || animation.playState === "running"),
            )) return null;
          }
        }
        const rect = element.getBoundingClientRect();
        const header = document.querySelector(".site-shell .topbar").getBoundingClientRect();
        return {
          key: entry,
          index: history.state.__TSR_index,
          length: history.length,
          y: scrollY,
          top: rect.top,
          visible: rect.bottom > header.bottom && rect.top < innerHeight,
          markerFocus: document.activeElement === element,
          riderFocus: document.activeElement?.matches(".rider-dossier-open"),
          riderId: history.state.worldRiderReturn?.value?.id,
          margin: parseFloat(getComputedStyle(anchor).scrollMarginTop),
          story: document.getElementById("story").getBoundingClientRect().top,
          nav: performance.getEntriesByType("navigation")[0]?.type,
          origin: performance.timeOrigin,
        };
      };
      // Playwright treats a Promise returned by a poll predicate as truthy,
      // even when it resolves to false. Poll the actual samples here instead.
      const deadline = performance.now() + 45_000;
      let first;
      let since;
      do {
        const now = sample();
        if (!first || !now || now.key !== first.key || now.y !== first.y ||
            Math.abs(now.story - first.story) >= 1 || Math.abs(now.top - first.top) >= 1) {
          first = now;
          since = performance.now();
        } else if (performance.now() - since >= stableMs) return now;
        await new Promise((done) => setTimeout(done, 100));
      } while (performance.now() < deadline);
      throw new Error(`Unstable reading position at ${location.href}: ${JSON.stringify(first)}`);
    },
    { id, key, marker, href: url.href, stableMs },
  );
  console.log(JSON.stringify({ engine, width: page.viewportSize().width, id, label, ...value }));
  return value;
}

async function landing(page, id, label, options) {
  const point = await settled(page, id, label, options);
  const expected = id === "top" ? 0 : point.margin;
  if (!point.visible || !(Math.abs(point.top - expected) <= 3) || (id === "top" && point.y > 1)) {
    failures.push({ label, expected, point });
  }
  return point;
}

function compare(label, saved, actual) {
  if (Math.abs(actual.y - saved.y) > 4 || Math.abs(actual.story - saved.story) > 4) {
    failures.push({ label, saved, actual });
  }
}

async function read(page, id, distance) {
  // Prepare the departure only. All arrivals are measured as the browser left them.
  await page.evaluate((top) => window.scrollBy({ top, behavior: "instant" }), distance);
  return settled(page, id, "reading");
}

async function same(page) {
  await page.goto(new URL("/world#top", base).href, { waitUntil: "domcontentloaded" });
  await landing(page, "top", "initial");
  const first = await read(page, "top", 729);
  const brand = page.locator('.topbar a.brand[href="#top"]');
  await page.locator('.topbar nav a[href="#riders"]').click();
  const riders = await landing(page, "riders", "riders");
  await brand.click();
  await landing(page, "top", "new top entry");
  const second = await read(page, "top", 1310);
  assert.equal(new Set([first.key, riders.key, second.key]).size, 3);
  assert.ok(first.y > 300 && second.y > first.y + 300, "distinct reading positions");
  for (const [delta, saved] of [[-2, first], [2, second]]) {
    await page.evaluate((delta) => history.go(delta), delta);
    const label = `history.go(${delta})`;
    compare(label, saved, await settled(page, "top", label, { key: saved.key }));
  }
  const before = await read(page, "top", 420);
  assert.ok(before.y > 300);
  const length = await page.evaluate(() => history.length);
  await brand.press("Enter");
  await landing(page, "top", "repeat top");
  assert.equal(await page.evaluate(() => history.length), length);
}

async function backFromSearch(page, id, saved, marker) {
  await page.goto(new URL("/search", base).href, { waitUntil: "domcontentloaded" });
  await page.locator("#record-query").waitFor();
  await page.goBack({ waitUntil: "commit" });
  // A stale rider return can overwrite the router's correct first frame
  // until restoreReadingControl stops adjusting the opener at 1.8 seconds.
  const back = await settled(page, id, "Back from /search", {
    key: saved.key, marker, stableMs: id === "riders" || id === "riders-return" ? 1900 : 300,
  });
  if (back.origin === saved.origin) {
    console.warn("BFCache restored the document. Back without BFCache remains unverified.");
  } else {
    assert.equal(back.nav, "back_forward");
  }
  compare(`Back to #${id}`, saved, back);
  return back;
}

async function crossDocument(page) {
  await page.goto(new URL("/world#story", base).href, { waitUntil: "domcontentloaded" });
  await landing(page, "story", "direct story");
  const saved = await read(page, "story", 793);
  assert.ok(saved.story < -300, "read well past the story anchor");
  await backFromSearch(page, "story", saved);
  await page.reload({ waitUntil: "domcontentloaded" });
  const reload = await landing(page, "story", "reload");
  assert.equal(reload.nav, "reload");
}

async function riderTrip(page, scenario = "rider") {
  const direct = scenario === "riderReturn";
  const viaSearch = direct || scenario === "riderDocument";
  const id = direct ? "riders-return" : "riders";
  const start = direct ? "/riders/realm" : "/world#riders";
  await page.goto(new URL(start, base).href, { waitUntil: "domcontentloaded" });
  if (direct) {
    await page.waitForFunction(() => history.state?.__TSR_key &&
      document.documentElement.dataset.scrollMotionReady === "true" &&
      !document.documentElement.matches("[data-loading], [data-route-cover], [data-route-scroll-settling]"));
    await page.locator('.dossier-index-return[href="/world#riders-return"]').click();
  }
  const { key, riderId } = await landing(page, id, start);
  if (direct) assert.equal(riderId, "realm", "the explicit list link carries Realm");
  else await page.locator("#rider-tab-realm").click();
  const selected = page.locator('#rider-tab-realm[aria-selected="true"]');
  await selected.waitFor();
  const rider = ".rider-dossier-open";
  const manager = '#manager-panel-0 a.signal[href="/managers/rex-loi"]';
  const alternate = {
    riderCast: ['[aria-labelledby="wa-person-bell"] .wa-open', "/riders/realm?from=cast-roster"],
    riderEpisode: ['.episode-pickup-plus[aria-label^="EP.02"]', "/riders/realm"],
  }[scenario];
  for (const [selector, path] of [[rider, "/riders/realm"], alternate ?? [manager, "/managers/rex-loi"]]) {
    const keyboard = selector === rider;
    const otherOpener = !keyboard && !!alternate;
    // The desktop manager card grows 8% about its centre while hovered.
    // Use the same resting bounds before departure and on Back.
    // The click that opened this page can have left the pointer over the card.
    const finePointer = !keyboard && !otherOpener &&
      await page.evaluate(() => matchMedia("(hover: hover) and (pointer: fine)").matches);
    const pointerManager = finePointer && !viaSearch;
    if (direct && keyboard) continue; // The direct visit already used the file's list link.
    const link = page.locator(selector);
    // A real reading gesture ends the rider's temporary alignment before
    // moving to a different opener without changing the World fragment.
    if (!keyboard) {
      const start = await page.evaluate(() => scrollY);
      const direction = otherOpener ? 1 : -1;
      await page.keyboard.press(otherOpener ? "PageDown" : "PageUp");
      await page.waitForFunction(([y, sign]) => (scrollY - y) * sign > 0, [start, direction]);
      await settled(page, id, "read away from rider", { key });
    }
    await link.evaluate((node, inline) => node.scrollIntoView({
      block: "center", inline, behavior: "instant",
    }), otherOpener ? "center" : "nearest");
    if (keyboard || otherOpener) await link.focus();
    if (finePointer) await page.mouse.move(1, 1);
    const destination = !keyboard && viaSearch ? "/search" : path;
    const before = await settled(page, id, `depart ${destination}`, {
      key, marker: selector, stableMs: alternate ? 650 : 300,
    });
    assert.ok(before.visible, `${path} opener must be on screen`);
    if (otherOpener) {
      assert.ok(before.markerFocus, `${scenario} starts from the focused control`);
      assert.ok(await page.locator(rider).evaluate((node) => node.getBoundingClientRect().top < 0));
    }
    if (!keyboard && viaSearch) {
      assert.ok(await page.locator(rider).evaluate((node) => node.getBoundingClientRect().top >= innerHeight),
        "move past the rider control before leaving World");
      const after = await backFromSearch(page, id, before, manager);
      assert.equal(after.index, before.index, "restore the original World entry");
      assert.equal(after.riderId, "realm", "keep the selection in the restored entry");
      assert.ok(after.visible && Math.abs(after.top - before.top) <= 4, "keep the manager in view");
      assert.equal(await selected.count(), 1, "keep the reader's rider selection");
      if (direct || after.origin !== before.origin) assert.equal(after.riderFocus, false, "no stale rider focus");
      return;
    }
    if (keyboard || otherOpener) await link.press("Enter");
    else await link.click();
    if (otherOpener && scenario === "riderEpisode") {
      await page.locator('.episode-pickup-item[href="/riders/realm"]').first().press("Enter");
    }
    // A real Forward to the same rider must still restore its opener on the next Back.
    for (let visit = 0; visit < (viaSearch ? 2 : 1); visit++) {
      if (visit) await page.goForward({ waitUntil: "commit" });
      await page.waitForURL(new URL(path, base).href, { waitUntil: "commit" });
      await page.waitForFunction(() =>
        document.querySelector(".manager-page .dossier-orbit") &&
        !document.documentElement.matches("[data-loading], [data-route-cover], [data-route-scroll-settling]"),
      );
      if (pointerManager) await page.mouse.move(1, 1);
      await page.goBack({ waitUntil: "commit" });
      const after = await settled(page, "riders", `Back from ${path}`, {
        key, marker: selector, stableMs: otherOpener ? 1900 : 300,
      });
      if (pointerManager) compare("Back to the manager list", before, after);
      if (otherOpener) {
        compare(`Back via ${scenario}`, before, after);
        assert.equal(after.origin, before.origin);
        assert.equal(after.riderId, "realm");
        if (scenario === "riderCast") assert.ok(after.markerFocus, "restore Bell's roster link");
      }
      if (!after.visible || after.riderFocus !== keyboard ||
          Math.abs(after.top - before.top) > 4 || !(await selected.count())) {
        failures.push({ path, before, after, keyboard, visit });
      }
    }
  }
}

async function leaveGuide(page) {
  for (const hash of ["", "#top", "#story", "#manager-archive"]) {
    const path = `/world?guide=keepers${hash}`;
    await page.goto(new URL(path, base).href, { waitUntil: "domcontentloaded" });
    const start = await landing(page, hash.slice(1) || "top", `start ${path}`, { path });
    const section = hash === "#manager-archive" ? "manager-archive" : "story";
    const distance = hash === "" || hash === "#top" ? 1228 : 425;
    await page.evaluate((top) => window.scrollBy({ top, behavior: "instant" }), distance);
    await page.locator(".inquiry-navigation > summary").click();
    const exit = page.getByRole("button", { name: "探索案内を終了", exact: true });
    await exit.waitFor();
    const reading = await settled(page, section, `reading ${path}`, { path });
    assert.ok(reading.visible && reading.y > start.y + 300, "read past the initial guide landing");
    assert.equal(reading.key, start.key, "opening the guide keeps the original entry");
    await exit.click();
    await page.locator(".inquiry-navigation").waitFor({ state: "detached" });
    const after = await settled(page, section, `end ${path}`, { path: `/world${hash}` });
    compare(`end ${path}`, reading, after);
    assert.ok(after.visible && Math.abs(after.top - reading.top) <= 4);
    assert.equal(after.origin, reading.origin, "ending the guide keeps the document");
    // TanStack replace assigns a fresh key at the same history index.
    assert.ok(Number.isInteger(reading.index));
    assert.equal(after.index, reading.index, "replace the guide at the same index");
    assert.notEqual(after.key, reading.key, "replace assigns a new key");
    assert.equal(after.length, reading.length, "replace the guide entry");
  }
}

const cases = {
  same,
  document: crossDocument,
  rider: riderTrip,
  riderDocument: (page) => riderTrip(page, "riderDocument"),
  riderReturn: (page) => riderTrip(page, "riderReturn"),
  riderCast: (page) => riderTrip(page, "riderCast"),
  riderEpisode: (page) => riderTrip(page, "riderEpisode"),
  guide: leaveGuide,
};
await runReadingCases({
  prefix: "WORLD",
  cases: Object.keys(cases),
  check: (page, _profile, scenario) => cases[scenario](page),
  failures,
});
