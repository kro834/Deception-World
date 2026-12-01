// A character file must follow the reader's scroll from the first moment, not
// only once its arrival has played out. Three cases per profile (the profiles
// of verify-route-transitions.mjs), on /characters/terra (or DOSSIER_ROUTE):
//
//  1. kept     the document's entry module is held back, the reader scrolls the
//              server-rendered page, and the page then hydrates. The scroll
//              must survive hydration and the 1.8 s of top resets the route
//              guard runs (a fresh document has nothing stale to pull back to),
//              and the scroll-linked values (the portrait's depth push, the
//              ring progress) must match scrollY in every frame after it.
//  2. early    a normal load, scrolled 200 ms after the first paint. What the
//              scroll brings into view from below the first screen must already
//              be settled: no arrival animation may hold it invisible while it
//              is on screen (the arrivals are clock-timed; a scroll is not).
//  3. dive     the same, reached by a link from the roster (a covered arrival).
//
//   BASE_URL=http://localhost:8860 PW_BROWSER_CHANNEL=chrome node scripts/verify-dossier-scroll-follow.mjs
//   DOSSIER_PROFILES=desktop,phone,android DOSSIER_CASES=kept,early,dive (optional filters)
//   DOSSIER_ROUTE=/riders/saga DOSSIER_INDEX=/riders (another file; the dive case clicks its link on the index)
import assert from "node:assert/strict";
import { chromium } from "playwright";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:8082";
// DOSSIER_ROUTE / DOSSIER_INDEX: another file and the index its link sits on (default Terra).
const ROUTE = process.env.DOSSIER_ROUTE ?? "/characters/terra";
const INDEX = process.env.DOSSIER_INDEX ?? "/characters";
const HOLD_MS = 1800;
const PIXEL_UA =
  "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";
const PROFILES = {
  desktop: { viewport: { width: 1440, height: 900 } },
  phone: {
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  },
  android: {
    viewport: { width: 412, height: 915 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
    userAgent: PIXEL_UA,
  },
};
const pick = (list, all) => (list ? list.split(",") : Object.keys(all));

// Runs in the page from the first byte: a per-frame recorder.
function installRecorder() {
  const log = (window.__follow = { frames: [], armed: null, readyAt: null, ready: false });
  const label = (el) =>
    `${el.tagName.toLowerCase()}.${String(el.className).split(/\s+/).slice(0, 2).join(".")}`;
  let targets = [];
  window.__arm = () => {
    const seen = new Set();
    targets = [];
    for (const animation of document.getAnimations()) {
      const effect = animation.effect;
      const el = effect?.target;
      if (!el || effect.pseudoElement || animation.timeline !== document.timeline) continue;
      if (animation.playState === "finished" || !el.closest?.("main.manager-page")) continue;
      if (effect.getComputedTiming().iterations === Infinity || seen.has(el)) continue;
      seen.add(el);
      const rect = el.getBoundingClientRect();
      // Only what the scroll brings up from below the first screen.
      if (rect.top >= innerHeight)
        targets.push({ el, name: `${label(el)} ${animation.animationName}` });
    }
    log.armed = { count: targets.length, at: performance.now() };
    return targets.length;
  };
  const frame = () => {
    const root = document.documentElement;
    const img = document.querySelector(".manager-portrait-frame > img");
    const ring = document.querySelector("[data-ring-scroll]");
    const ready = root.hasAttribute("data-ring-ready");
    if (ready && !log.ready) {
      log.ready = true;
      log.readyAt = performance.now();
    }
    const view = [];
    for (const target of targets) {
      const rect = target.el.getBoundingClientRect();
      const inView = rect.height > 0 && rect.bottom > 0 && rect.top < innerHeight;
      view.push([inView ? 1 : 0, +getComputedStyle(target.el).opacity]);
    }
    log.frames.push({
      t: performance.now(),
      y: scrollY,
      max: root.scrollHeight - innerHeight,
      vh: innerHeight,
      scale: img ? parseFloat(getComputedStyle(img).scale) || 1 : null,
      p: ring ? parseFloat(ring.style.getPropertyValue("--ring-p")) : null,
      ready,
      view,
    });
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  window.__targetNames = () => targets.map((t) => t.name);
}

async function scroll(ctx, page, options, distance) {
  const { width, height } = options.viewport;
  if (options.hasTouch) {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Input.synthesizeScrollGesture", {
      x: width / 2,
      y: height * 0.7,
      yDistance: -distance,
      speed: 900,
      gestureSourceType: "touch",
      preventFling: true,
    });
    await cdp.detach();
  } else {
    await page.mouse.move(width / 2, height * 0.6);
    for (let step = 0; step < Math.ceil(distance / 60); step += 1) {
      await page.mouse.wheel(0, 60);
      await page.waitForTimeout(16);
    }
  }
}

async function open(browser, options) {
  const ctx = await browser.newContext(options);
  const page = await ctx.newPage();
  await page.addInitScript(installRecorder);
  return { ctx, page };
}

const orbit = (page) =>
  page.waitForFunction(() => Boolean(document.querySelector(".dossier-orbit-ring")), null, {
    polling: 16,
    timeout: 20000,
  });

function scrollLinkedMismatches(frames) {
  const bad = [];
  for (const f of frames) {
    if (f.scale !== null) {
      const expected = 1 + 0.06 * Math.min(1, Math.max(0, f.y / f.vh));
      if (Math.abs(f.scale - expected) > 0.004)
        bad.push(`scale ${f.scale.toFixed(4)} != ${expected.toFixed(4)} at y=${Math.round(f.y)}`);
    }
    if (f.p !== null && !Number.isNaN(f.p) && f.max > 0) {
      const expected = Math.min(1, Math.max(0, f.y / f.max));
      if (Math.abs(f.p - expected) > 0.012)
        bad.push(`ring-p ${f.p.toFixed(4)} != ${expected.toFixed(4)} at y=${Math.round(f.y)}`);
    }
  }
  return bad;
}

async function kept(browser, profile, options) {
  const { ctx, page } = await open(browser, options);
  try {
    await page.route(/\/assets\/index-[\w-]+\.js(?:\?.*)?$/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, HOLD_MS));
      await route.continue();
    });
    await page.goto(`${BASE_URL}${ROUTE}?v=${Date.now()}`, { waitUntil: "commit" });
    await orbit(page);
    await page.waitForTimeout(150);
    await scroll(ctx, page, options, 500);
    await page.waitForFunction(() => window.__follow.ready, null, { polling: 16, timeout: 20000 });
    await page.waitForTimeout(HOLD_MS + 700);
    const { frames, readyAt } = await page.evaluate(() => window.__follow);
    const before = frames.filter((f) => f.t < readyAt);
    const after = frames.filter((f) => f.t >= readyAt);
    const kept = Math.max(...before.map((f) => f.y));
    assert.ok(kept >= 200, `${profile} kept: the scroll before hydration reached ${kept}px`);
    const lowest = Math.min(...after.map((f) => f.y));
    assert.ok(
      lowest >= kept - 2,
      `${profile} kept: scrolled to ${Math.round(kept)}px before hydration, pulled back to ${Math.round(lowest)}px after it`,
    );
    const bad = scrollLinkedMismatches(after);
    assert.deepEqual(
      bad.slice(0, 3),
      [],
      `${profile} kept: scroll-linked values off scrollY (${bad.length} frames)`,
    );
    return { kept: Math.round(kept), lowest: Math.round(lowest), frames: after.length };
  } finally {
    await ctx.close();
  }
}

async function early(browser, profile, options, how) {
  const { ctx, page } = await open(browser, options);
  try {
    if (how === "dive") {
      await page.goto(`${BASE_URL}${INDEX}?v=${Date.now()}`);
      await page.waitForTimeout(2500);
      await page.evaluate((route) => document.querySelector(`a[href="${route}"]`).click(), ROUTE);
      await page.waitForFunction(
        (route) =>
          location.pathname === route &&
          !document.documentElement.hasAttribute("data-loading") &&
          Boolean(document.querySelector(".dossier-orbit-ring")),
        ROUTE,
        { polling: 16, timeout: 20000 },
      );
    } else {
      await page.goto(`${BASE_URL}${ROUTE}?v=${Date.now()}`, { waitUntil: "commit" });
      await orbit(page);
    }
    await page.waitForTimeout(200);
    const armed = await page.evaluate(() => window.__arm());
    const startedAt = await page.evaluate(() => performance.now());
    await scroll(ctx, page, options, options.hasTouch ? 700 : 600);
    await page.waitForTimeout(2200);
    const { frames } = await page.evaluate(() => window.__follow);
    const names = await page.evaluate(() => window.__targetNames());
    const after = frames.filter((f) => f.t >= startedAt);
    const worst = names.map((name, i) => {
      let run = 0;
      let best = 0;
      for (const f of after) {
        const [inView, opacity] = f.view[i];
        run = inView && opacity < 0.9 ? run + 1 : 0;
        best = Math.max(best, run);
      }
      return { name, best };
    });
    const longest = worst.reduce((a, b) => (b.best > a.best ? b : a), { name: "-", best: 0 });
    if (process.env.DOSSIER_DEBUG) {
      const i = worst.indexOf(longest);
      console.log(
        names,
        worst.map((w) => w.best),
      );
      for (const f of after.slice(0, 80))
        console.log(Math.round(f.t - startedAt), Math.round(f.y), f.view[i]?.join(","));
    }
    assert.ok(
      longest.best <= 2,
      `${profile} ${how}: ${longest.name} stayed on screen below 0.9 opacity for ${longest.best} frames after the scroll`,
    );
    const bad = scrollLinkedMismatches(after);
    assert.deepEqual(
      bad.slice(0, 3),
      [],
      `${profile} ${how}: scroll-linked values off scrollY (${bad.length} frames)`,
    );
    return {
      armed,
      longest: longest.best,
      scrolled: Math.round(Math.max(...after.map((f) => f.y))),
    };
  } finally {
    await ctx.close();
  }
}

const browser = await chromium.launch({ channel: process.env.PW_BROWSER_CHANNEL || undefined });
const failures = [];
try {
  for (const profile of pick(process.env.DOSSIER_PROFILES, PROFILES)) {
    const options = PROFILES[profile];
    for (const name of pick(process.env.DOSSIER_CASES, { kept: 1, early: 1, dive: 1 })) {
      try {
        const result =
          name === "kept"
            ? await kept(browser, profile, options)
            : await early(browser, profile, options, name);
        console.log(
          JSON.stringify({ check: "dossier-scroll-follow", profile, case: name, ...result }),
        );
      } catch (error) {
        const message = error.message.split("\n")[0];
        failures.push(message);
        console.log(
          JSON.stringify({ check: "dossier-scroll-follow", profile, case: name, failed: message }),
        );
      }
    }
  }
  assert.deepEqual(failures, [], "dossier scroll follow");
  console.log("dossier scroll follow: ok");
} finally {
  await browser.close();
}
