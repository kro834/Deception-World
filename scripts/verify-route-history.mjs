import assert from "node:assert/strict";
import { chromium } from "playwright";
// 2026-11-23: the menu is an orbital dial; a row is shown once its region is chosen.
import { showMenuRow } from "./verify-menu-region.mjs";

const base = process.env.BASE_URL || "http://127.0.0.1:8082";
const browser = await chromium.launch({ channel: process.env.PW_BROWSER_CHANNEL || "chrome" });
const results = [];

async function openMenu(page) {
  await page.locator(".side-panel-trigger").click();
  await page.waitForFunction(() => document.querySelector(".side-panel")?.dataset.open === "true");
  await page.waitForFunction(() =>
    document.querySelector(".side-panel")?.contains(document.activeElement),
  );
}

const world = new URL("/world#manager-archive-dogs", base).href;

async function chooseSaga(page) {
  await openMenu(page);
  const link = '.side-panel-links a[href="/riders/saga"]';
  await showMenuRow(page, link);
  await page.locator(link).click();
}

async function backBeforeCommit(page) {
  // data-loading also spans the new history entry. Hold only the rider module
  // so Back is unambiguously issued from World, even on a busy renderer.
  const chunk = /\/(?:assets\/_id-[\w-]{8}\.js|src\/routes\/riders\/(?:\$|%24)id\.tsx)(?:\?.*)?$/;
  const gate = Promise.withResolvers();
  let held;
  const hold = async (route) => {
    held = route.request();
    await gate.promise;
    await route.continue();
  };
  await page.route(chunk, hold);
  try {
    await Promise.all([page.waitForRequest(chunk), chooseSaga(page)]);
    await page.waitForFunction(() => document.documentElement.dataset.loading === "true");
    assert.ok(held, "Saga route preload must be held");
    assert.equal(page.url(), world, "Back must precede the Saga history entry");
    await page.goBack({ waitUntil: "domcontentloaded" });
    await page.waitForURL("**/characters/dante");
  } finally {
    gate.resolve();
  }
  // Removing the final interception before continue() finishes can release
  // the request a second time. Wait for the actual late response first.
  const response = await held.response();
  assert.ok(response?.ok(), "late Saga preload must actually return");
  assert.equal(await response.finished(), null, "late Saga preload must finish");
  await page.unroute(chunk, hold);
}

async function backAfterCommit(page) {
  // A separate, unrestricted visit exercises the opposite side of the commit.
  await page.goto(world, { waitUntil: "domcontentloaded" });
  const ready = () =>
    page.waitForFunction(
      () =>
        history.state?.__TSR_key &&
        document.querySelector('#manager-tab-3[aria-selected="true"]') &&
        !document.querySelector("html[data-loading], .load-gate"),
    );
  await ready();
  const key = await page.evaluate(() => history.state.__TSR_key);
  await chooseSaga(page);
  await page.waitForURL("**/riders/saga");
  const sagaKey = await page.evaluate(() => history.state?.__TSR_key);
  assert.ok(sagaKey && sagaKey !== key, "Saga must have a distinct history entry");
  await page.goBack({ waitUntil: "domcontentloaded" });
  await page.waitForURL(world);
  await ready();
  assert.equal(await page.evaluate(() => history.state.__TSR_key), key);
}

const quiet = (page) =>
  page.waitForFunction(
    () =>
      history.state?.__TSR_key &&
      !document.querySelector(
        "html[data-loading], html[data-route-cover], html[data-route-scroll-settling], .load-gate",
      ),
  );

// A place is only comparable once its text stands in its own fonts. Read before
// they were in, it was a line or two from where the page was really left: the
// browser keeps the reader's text still, so the offset moves instead.
const typeset = (page) => page.waitForFunction(() => document.fonts.status === "loaded");

async function follow(page, href, keyboard = false) {
  await openMenu(page);
  await showMenuRow(page, `a[href="${href}"]`);
  // The menu's own text asks for faces the page had no need of yet.
  await typeset(page);
  const row = page.locator(`#site-side-panel a[href="${href}"]:visible`).first();
  if (keyboard) await row.press("Enter");
  else await row.click();
}

// What the reader has in front of them: the line of text nearest the middle of
// the screen, known by its words and which of its kind it is. The offset alone
// changes with every line that a late font adds above, while the browser keeps
// the text itself still.
const LINES = "main :is(h1, h2, h3, h4, p, li, dt, dd, figcaption, blockquote)";
const lineInView = (page) =>
  page.evaluate((selector) => {
    const all = [...document.querySelectorAll(selector)].filter((node) => node.textContent.trim().length > 7);
    let best;
    for (const node of all) {
      const { top, height } = node.getBoundingClientRect();
      const off = Math.abs(top - innerHeight / 2);
      if (height && (!best || off < best.off)) best = { node, top, off };
    }
    const text = best.node.textContent;
    const nth = all.filter((node) => node.textContent === text).indexOf(best.node);
    return { text, nth, top: best.top };
  }, LINES);
const lineTop = (page, { text, nth }) =>
  page.evaluate(
    ([selector, words, index]) =>
      [...document.querySelectorAll(selector)].filter((node) => node.textContent === words)[index]
        ?.getBoundingClientRect().top ?? null,
    [LINES, text, nth],
  );

/** A face can still come in between a reading at rest and the way out (the menu
 * in between takes a second), and a line of the page then wraps anew. What the
 * reader leaves is what counts: the line and the offset in the page's last frame. */
const watchLeave = (page, { text, nth }) =>
  page.evaluate(
    ([selector, words, index]) => {
      const { pathname } = location;
      const find = () => [...document.querySelectorAll(selector)].filter((node) => node.textContent === words)[index];
      let node = find();
      const watch = () => {
        if (location.pathname !== pathname) return;
        if (!node?.isConnected) node = find();
        // The router can hide the outgoing tree a frame before removing it.
        // Its zero rectangle is not a reading position. Retain the last
        // laid-out sample, using the same rule as lineInView.
        const rect = node?.getBoundingClientRect();
        if (rect?.height) {
          const now = {
            y: Math.round(scrollY),
            height: document.documentElement.scrollHeight,
            top: rect.top,
          };
          const was = window.__leave;
          // Only a change of the page itself may move it under the reader.
          if (was && was.height === now.height && Math.abs(now.y - was.y) > 4)
            now.strayed = `${was.y} to ${now.y}`;
          window.__leave = { strayed: was?.strayed, ...now };
        }
        requestAnimationFrame(watch);
      };
      window.__leave = undefined;
      watch();
    },
    [LINES, text, nth],
  );

/** 2026-12-17: reload another page, then go Back. This document has loaded none
 * of the returned page: the episode opened at its top, and the World at its
 * footer, carried there by scroll anchoring as 27,000 px mounted above it. */
async function backToColdPage(page, path, y, openEpisodes = []) {
  await page.goto(new URL(path, base).href, { waitUntil: "domcontentloaded" });
  await quiet(page);
  const openCards = () => page.locator(".wa-episode-disclosure[open]").evaluateAll((cards) =>
    cards.map((card) => card.id.replace("wa-episode-disclosure-", "")),
  );
  if (path === "/world") {
    assert.deepEqual(await openCards(), [], "a new World entry starts with a compact index");
    for (const no of openEpisodes) {
      const card = page.locator(`#wa-episode-disclosure-${no}`);
      await card.locator("summary").press("Enter");
      await card.locator(".wa-episode-body").waitFor({ state: "visible" });
    }
    assert.deepEqual(await openCards(), openEpisodes);
  }
  const read = () =>
    page.evaluate(() => ({
      y: Math.round(scrollY),
      height: document.documentElement.scrollHeight,
      loading:
        document.fonts.status !== "loaded" || !!document.querySelector("[data-annex-pending]"),
    }));
  const rest = async () => {
    let last = await read();
    for (let still = 0, left = 120; still < 4 && left > 0; left -= 1) {
      await page.waitForTimeout(150);
      const now = await read();
      still = !now.loading && now.y === last.y && now.height === last.height ? still + 1 : 0;
      last = now;
    }
    return last;
  };
  // Opening long stories requests fonts and reflows text above the target.
  // Establish the same layout on each runner before setting the deep offset.
  if (openEpisodes.length) await rest();
  // (The page can still be held at its opening screen: until it takes.)
  await page.waitForFunction((top) => {
    scrollTo({ top, behavior: "instant" });
    return Math.abs(scrollY - top) < 2;
  }, y);
  const left = await rest();
  assert.ok(left.y > 1000, `${path} was read away from its top (${left.y})`);
  const line = await lineInView(page);
  await watchLeave(page, line);
  await follow(page, "/library");
  await page.waitForURL("**/library");
  const away = await page.evaluate(() => window.__leave);
  assert.ok(away, `${path}: the way out was read`);
  assert.equal(away.strayed, undefined, `${path}: the page stays where the reader is until it goes`);
  await page.reload({ waitUntil: "domcontentloaded" });
  await quiet(page);
  await page.goBack({ waitUntil: "commit" });
  await page.waitForURL(new URL(path, base).href);
  const back = await rest();
  if (path === "/world")
    assert.deepEqual(await openCards(), openEpisodes, "Back recreates the same reading layout");
  // The same offset, or the same text in the same place where a line that came
  // in late above it has moved the offset.
  const top = await lineTop(page, line);
  assert.notEqual(top, null, `${path}: the original text must still exist on return`);
  assert.ok(
    Math.abs(back.y - away.y) <= 4 || (top !== null && Math.abs(top - away.top) <= 4),
    `${path}: read to ${left.y}, left at ${away.y}, returned to ${back.y}; "${line.text.slice(0, 20)}" stood at ${line.top}, then ${away.top}, now at ${top}`,
  );
  return { path, read: left.y, left: away.y, returned: back.y, line: away.top, now: top };
}

/** A native restore can finish before the app arrives. A real scroll made
 * afterwards is the place to keep, not a second request for the old offset. */
async function readDuringReload(page) {
  const path = "/world";
  await page.goto(new URL(path, base).href, { waitUntil: "domcontentloaded" });
  await quiet(page);
  await typeset(page);
  await page.waitForFunction(() => document.documentElement.dataset.scrollMotionReady === "true");
  await page.evaluate(() => window.scrollTo({ top: 3200, behavior: "instant" }));
  await page.waitForTimeout(400);
  const left = await page.evaluate(() => ({ key: history.state.__TSR_key, y: scrollY }));
  assert.ok(left.key && left.y > 2000);
  const app = Promise.withResolvers();
  const entry = /\/assets\/index-[\w-]+\.js$/;
  const pending = [];
  const delayEntry = (route) => {
    const transfer = app.promise.then(() => route.continue());
    pending.push(transfer);
    return transfer;
  };
  const location = () => page.evaluate(() => ({
    y: scrollY, key: history.state?.__TSR_key, ready: document.documentElement.dataset.scrollMotionReady,
  }));
  await page.route(entry, delayEntry);
  let reading;
  try {
    await page.reload({ waitUntil: "commit" });
    await page.waitForFunction(
      (y) => Math.abs(window.scrollY - y) <= 4 && document.fonts.status === "loaded",
      left.y,
    );
    await page.mouse.move(184, 487);
    await page.mouse.wheel(0, -660);
    await page.waitForFunction((y) => window.scrollY < y - 300, left.y);
    await page.waitForTimeout(300);
    reading = await location();
    assert.ok(pending.length && reading.ready !== "true", "read the new document before hydration");
    assert.equal(reading.key, left.key);
  } finally {
    app.resolve();
    // Unrouting a still-intercepted module would continue the request twice.
    await Promise.all(pending);
    await page.unroute(entry, delayEntry);
  }
  await page.waitForLoadState("domcontentloaded");
  await page.waitForFunction(() => document.documentElement.dataset.scrollMotionReady === "true");
  await quiet(page);
  await typeset(page);
  await page.waitForTimeout(600);
  const after = await location();
  assert.equal(after.key, left.key);
  assert.ok(Math.abs(after.y - reading.y) <= 4, `saved ${left.y}, now reading ${reading.y}, hydrated ${after.y}`);
  return { path, saved: left.y, reading: reading.y, hydrated: after.y };
}

/** 2026-12-17: the router files an offset only for a page that scrolled after its
 * own first render. Scrolled while the app was still loading, the first page of a
 * visit on a phone, it came back to its top, on Back and on a reload alike. */
async function readBeforeTheApp(page, path, how) {
  const app = Promise.withResolvers();
  const hold = async (route) => {
    if (route.request().resourceType() === "script") await app.promise;
    await route.continue();
  };
  await page.route("**/*", hold);
  await page.goto(new URL(path, base).href, { waitUntil: "commit" });
  await page.waitForFunction(
    () =>
      document.querySelector("main")?.getClientRects().length &&
      document.documentElement.scrollHeight > innerHeight + 1500,
  );
  const y = () => page.evaluate(() => Math.round(scrollY));
  await page.mouse.move(200, 400);
  // A face that arrives after the last turn of the wheel can draw the text above
  // together and take the page back by a few pixels: look again once it is there.
  for (let left = 60; left > 0; left -= 1) {
    if ((await y()) >= 600) {
      await typeset(page);
      if ((await y()) >= 600) break;
    }
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(60);
  }
  const read = await y();
  assert.ok(read >= 600, `${path} scrolls before the app is there (${read})`);
  app.resolve();
  await quiet(page);
  await page.locator(".site-discussion").waitFor({ state: "attached" });
  await page.unroute("**/*", hold);
  assert.equal(await y(), read, `${path} stays where it was read to as the app takes over`);
  // The app's own faces can still move the text by a few pixels: compare with
  // where the page is left, which is still the place it was read to.
  await typeset(page);
  await page.waitForTimeout(600);
  const left = await y();
  assert.ok(Math.abs(left - read) <= 48, `${path}: read to ${read}, left at ${left}`);
  if (how === "reload") await page.reload({ waitUntil: "domcontentloaded" });
  else {
    // The header's own link, pressed raw: nothing here may scroll the page.
    const link = await page.getByRole("link", { name: "エピソード一覧へ戻る" }).first().boundingBox();
    await page.mouse.click(link.x + link.width / 2, link.y + link.height / 2);
    await page.waitForURL("**/world#*");
    await quiet(page);
    await page.goBack({ waitUntil: "commit" });
    await page.waitForURL(new URL(path, base).href);
  }
  await quiet(page);
  await page.locator(".site-discussion").waitFor({ state: "attached" });
  await typeset(page);
  await page.waitForTimeout(600);
  assert.ok(Math.abs((await y()) - left) <= 4, `${path}: left at ${left}, ${how} gives ${await y()}`);
  return { path, how, read, left, returned: await y() };
}

/** 2026-12-17: the comments below a page mount once it has arrived. A reader who
 * followed the link at its foot came back 335 px short on a phone, with that link
 * off the screen, and stayed there. `end` is where the page's own content ends on
 * the screen, by layout: an entrance still moves its box on the first frames. */
async function returnToTheFoot(page, path, next) {
  await page.goto(new URL(path, base).href, { waitUntil: "domcontentloaded" });
  await quiet(page);
  await page.locator(".site-discussion").waitFor({ state: "attached" });
  const install = () =>
    page.evaluate(() => {
      window.__foot = () => {
        const main = [...document.querySelectorAll("main")].find((node) => node.getClientRects().length);
        if (!main) return null;
        let end = main.offsetHeight - scrollY;
        for (let box = main; box; box = box.offsetParent) end += box.offsetTop;
        const now = { end: Math.round(end), title: main.querySelector("h1")?.textContent };
        // What stands where, so that a miss on another machine names its cause.
        now.state = {
          y: scrollY,
          main: main.offsetHeight,
          held: document.documentElement.style.minHeight,
          faces: [...document.fonts].filter((face) => face.status === "loaded").length,
        };
        now.parts = [...main.querySelectorAll("*")].map((node) =>
          [`${node.localName}.${String(node.getAttribute("class")).slice(0, 40)}`, node.offsetHeight ?? 0]);
        return now;
      };
    });
  await install();
  const rest = async (toEnd) => {
    for (let last = "", still = 0, left = 120; still < 5 && left > 0; left -= 1) {
      const now = await page.evaluate((down) => {
        if (down) scrollTo({ top: 1e7, behavior: "instant" });
        return `${Math.round(scrollY)} ${document.documentElement.scrollHeight} ${document.fonts.status}`;
      }, toEnd);
      still = now === last && now.endsWith("loaded") ? still + 1 : 0;
      last = now;
      await page.waitForTimeout(150);
    }
    return page.evaluate(() => window.__foot());
  };
  // A face can come in between the reading at rest and the way out, and the page
  // is then left a line taller. What the reader leaves is what counts: read at
  // the press, and in every frame until the address changes.
  const leaving = () =>
    page.evaluate((path) => {
      window.__left = {};
      addEventListener("click", () => (window.__left.press = window.__left.away = window.__foot()), { capture: true, once: true });
      const watch = () => {
        if (location.pathname !== path) return;
        if (window.__left.press) window.__left.away = window.__foot() ?? window.__left.away;
        requestAnimationFrame(watch);
      };
      requestAnimationFrame(watch);
    }, path);
  const rested = await rest(true);
  let left = rested;
  await leaving();
  const near = (now, how) => {
    const moved = now.parts.flatMap(([name, height], i) =>
      left.parts[i]?.[0] === name && left.parts[i][1] !== height ? [`${name} ${left.parts[i][1]}>${height}`] : []);
    assert.ok(Math.abs(now.end - left.end) <= 4,
      `${path}: left with its end at ${left.end}, ${how} at ${now.end} ` +
      JSON.stringify({ rested: [rested.end, rested.state], left: left.state, now: now.state, parts: [left.parts.length, now.parts.length], moved: moved.slice(0, 24) }));
  };
  // A raw press on the part of the card that shows: locator.click() would scroll the page first.
  const card = await page.locator(`main a[href="${next}"]:visible`).last().boundingBox();
  await page.mouse.click(card.x + card.width / 2, card.y + card.height - 40);
  await page.waitForURL(`**${next}`);
  await quiet(page);
  await page.waitForFunction((title) => window.__foot()?.title !== title, left.title);
  const { press, away } = await page.evaluate(() => window.__left);
  assert.ok(press && away, `${path}: the way out was read`);
  // Only what the page itself grew by may move it under the reader.
  for (const now of [press, away])
    assert.ok(Math.abs(now.state.y - rested.state.y) <= Math.abs(now.state.main - rested.state.main) + 4,
      `${path}: the page stays where the reader is until it goes: ${JSON.stringify([rested.state, now.state])}`);
  left = away;
  await page.evaluate((title) => {
    // As the first two frames painted it: read inside the frame, after the
    // page's own correction (an observer made later reports later). A frame
    // callback runs before that correction, and a task after the frame can
    // already count a face that came in since: 532 for 509, never on the screen.
    window.__frames = [];
    const look = () => {
      if (!window.__frames.length && window.__foot()?.title !== title) return requestAnimationFrame(look);
      const observer = new ResizeObserver(() => {
        observer.disconnect();
        window.__frames.push(window.__foot());
        if (window.__frames.length < 2) requestAnimationFrame(look);
      });
      observer.observe(document.documentElement);
    };
    requestAnimationFrame(look);
  }, left.title);
  await page.goBack({ waitUntil: "commit" });
  await page.waitForURL(new URL(path, base).href);
  const back = await rest();
  const frames = await page.evaluate(() => window.__frames);
  assert.equal(frames.length, 2, `${path}: both frames were read`);
  near(frames[0], "shown again first");
  near(frames[1], "in the next frame");
  near(back, "returned to");
  await page.reload({ waitUntil: "domcontentloaded" });
  await quiet(page);
  await install();
  const reloaded = await rest();
  near(reloaded, "reloaded to");
  return { path, left: left.end, back: back.end, reloaded: reloaded.end };
}

/** A World entry whose chapter mounts after the page still takes the keyboard. */
async function keyboardToLateEntry(page) {
  const href = "/world#wa-person-azato";
  await page.goto(new URL("/library", base).href, { waitUntil: "domcontentloaded" });
  await quiet(page);
  await follow(page, href, true);
  await page.waitForURL(`**${href}`);
  await page.waitForFunction(() => {
    const entry = document.getElementById("wa-person-azato");
    return entry && entry === document.activeElement;
  });
  const top = await page.evaluate(() => document.activeElement.getBoundingClientRect().top);
  assert.ok(top >= 0 && top < page.viewportSize().height, `the focused entry is on screen (${top})`);
  return { href, top: Math.round(top) };
}

try {
  for (const viewport of [
    { name: "desktop", width: 1280, height: 800 },
    { name: "iphone", width: 390, height: 844 },
  ]) {
    const context = await browser.newContext({ viewport, hasTouch: viewport.name === "iphone" });
    const page = await context.newPage();
    await page.goto(new URL("/characters/dante", base).href, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1500);

    await openMenu(page);
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => document.activeElement?.matches(".side-panel-trigger"));
    assert.equal(await page.locator(".side-panel").getAttribute("data-open"), "false");
    results.push({
      viewport: viewport.name,
      check: "pointer menu then Escape restores its trigger",
    });

    await page.locator(".manager-back").click();
    await page.waitForURL("**/world*");
    await page.waitForTimeout(1800);
    await backBeforeCommit(page);
    await page.waitForTimeout(2000);
    assert.equal(
      new URL(page.url()).pathname,
      "/characters/dante",
      "an old cover must not navigate after Back",
    );
    assert.equal(await page.locator(".load-gate").count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.loading), undefined);
    results.push({
      viewport: viewport.name,
      check: "Back during a cover stays on restored history",
    });

    await chooseSaga(page);
    await page.waitForURL("**/riders/saga");
    await page.waitForFunction(
      () => !document.documentElement.dataset.loading && !document.querySelector(".load-gate"),
    );
    results.push({
      viewport: viewport.name,
      check: "the next route still works after cancellation",
    });

    await backAfterCommit(page);
    results.push({
      viewport: viewport.name,
      check: "Back after Saga commits restores the same World entry and archive tab",
    });

    await page.goto(new URL("/rexonance-saga", base).href, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1500);
    await openMenu(page);
    await showMenuRow(page, '.side-panel-links a[href="/rexonance-saga#performance"]');
    await page.locator('.side-panel-links a[href="/rexonance-saga#performance"]').click();
    assert.equal(
      await page.locator(".load-gate").count(),
      0,
      "a same-page menu link must not replay the route cover",
    );
    await page.waitForURL("**/rexonance-saga#performance");
    await page.waitForTimeout(1400);
    const landing = await page
      .locator("#performance")
      .evaluate((element) => element.getBoundingClientRect().top);
    assert.ok(
      landing >= -4 && landing < 160,
      `performance section must land under the header (${landing})`,
    );
    results.push({
      viewport: viewport.name,
      check: "same-page menu aligns the section without a cover",
      top: landing,
    });

    for (const [path, y, openEpisodes] of [
      ["/world/ep/07", 2500],
      ["/world", 11_000],
      // The compact index is shorter than this. Exercise the original deep
      // reading distance with the two long stories actually unfolded.
      ["/world", 30_000, ["05", "07"]],
    ]) {
      results.push({
        viewport: viewport.name,
        check: "Back after a reload returns to the reading place",
        ...(await backToColdPage(page, path, y, openEpisodes)),
      });
    }
    results.push({
      viewport: viewport.name,
      check: "a new scroll during a reload supersedes the saved position",
      ...(await readDuringReload(page)),
    });
    for (const how of ["Back", "reload"]) {
      results.push({
        viewport: viewport.name,
        check: "a page scrolled before the app was there keeps its place",
        ...(await readBeforeTheApp(page, "/world/ep/07", how)),
      });
    }
    results.push({
      viewport: viewport.name,
      check: "Back and a reload return to the foot of a page before its comments are there",
      ...(await returnToTheFoot(page, "/riders/saga", "/riders/realm")),
    });
    results.push({
      viewport: viewport.name,
      check: "keyboard focus reaches a World entry that mounts after the page",
      ...(await keyboardToLateEntry(page)),
    });
    await context.close();
  }
  console.log(JSON.stringify(results, null, 2));
} finally {
  await browser.close();
}
