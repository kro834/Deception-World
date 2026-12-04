#!/usr/bin/env node
/**
 * The cast turn (手首で裏返す), owner 2026-12-03: 「案３と案５を実装して」 (案５).
 * Drives a production build:
 *
 *   BASE_URL=http://127.0.0.1:8943 PW_BROWSER_CHANNEL=chrome node scripts/verify-cast-turn.mjs
 *   BASE_URL=… PW_ENGINE=webkit node scripts/verify-cast-turn.mjs
 *   CAST_TURN_SECTIONS=drag,geometry CAPTURE_DIR=/abs/dir … (optional)
 *
 * Checks: edge drag (angles rise in time, II ahead of VI, commit past 0.28,
 * back below it), a vertical swipe on an edge scrolls the page, tap / click
 * / Enter / Space and the once-a-second limit, the 3D layer equal to the
 * rest face at 0° and 180° (every card, IV included), no flash and no red
 * during a stepped turn, the side kept across a route change and a reload
 * with no turn played, the side painted before hydration (scripts blocked),
 * the off side never fetched, the route cover lifting the face shown, the
 * phone ring's geometry at 320 and 390 on both sides, the desktop ring's
 * shape, reduced motion and economy, the wrist detector with synthetic
 * devicemotion events (iOS permission refused and granted), WebKit's round
 * crop mid-turn, and the site's picture-comment marks on the ring (every
 * person's picture marked beside its edge, none on the phone ring), and
 * the 六詠 ring's lit track ("arc": the six arcs on the track's own line,
 * lit on the rider side only, painted under the portraits, seals and name
 * plates, lighting from I as each portrait stands up, opacity only; two
 * neighbouring arcs end on one line through their joint, so no pixel of the
 * track is lit twice and none is left out). Fails on any console error and
 * on horizontal overflow. The wrist is not verified on a real phone here.
 *
 *   BASE_REF_URL=http://127.0.0.1:8971 … also compares the ring with another
 *   build's (main's): the person side must be the same picture, and the
 *   rider side may differ along the track only ("arc" section). Chrome
 *   draws a face in one of two ways from load to load of one build; a
 *   difference of that kind alone asks for another pair of loads.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium, webkit } from "playwright";
import sharp from "sharp";

const base = (process.env.BASE_URL || "http://127.0.0.1:8943").replace(/\/$/, "");
const refBase = (process.env.BASE_REF_URL || "").replace(/\/$/, "");
const engine = process.env.PW_ENGINE === "webkit" ? "webkit" : "chromium";
const captureDir = process.env.CAPTURE_DIR || "";
const only = (process.env.CAST_TURN_SECTIONS || "").split(",").filter(Boolean);
const want = (name) => (only.length ? only.includes(name) : true);
if (captureDir) mkdirSync(captureDir, { recursive: true });

const SIDE_KEY = "deception-world:cast-side:v1";
const PROFILES = {
  p320: { width: 320, height: 640, phone: true },
  p340: { width: 340, height: 720, phone: true },
  p360: { width: 360, height: 740, phone: true },
  p375: { width: 375, height: 812, phone: true },
  p390: { width: 390, height: 844, phone: true },
  p430: { width: 430, height: 932, phone: true },
  t768: { width: 768, height: 1024, phone: false },
  d1440: { width: 1440, height: 900, phone: false },
};

let failures = 0;
let checks = 0;
const pass = (label) => {
  checks += 1;
  console.log(`ok   ${label}`);
};
const fail = (label, detail = "") => {
  checks += 1;
  failures += 1;
  console.log(`FAIL ${label}${detail ? `: ${detail}` : ""}`);
};
const expect = (condition, label, detail) => (condition ? pass(label) : fail(label, detail));

const browser =
  engine === "webkit"
    ? await webkit.launch()
    : await chromium.launch({ channel: process.env.PW_BROWSER_CHANNEL || "chrome" });

/* Runs before every document of a context: seeds the side once per tab,
   counts the turn's animate() calls, records the route cover's lifted art,
   and stands in for iOS's motion permission when asked. */
function INIT({ side, economy, permission }) {
  try {
    if (!sessionStorage.getItem("__castTurnSeeded")) {
      sessionStorage.setItem("__castTurnSeeded", "1");
      if (side === "rider") localStorage.setItem("deception-world:cast-side:v1", "rider");
      else localStorage.removeItem("deception-world:cast-side:v1");
    }
    if (economy)
      localStorage.setItem(
        "deception-world:render-quality:v1",
        JSON.stringify({ quality: "lightweight", revision: Date.now() }),
      );
  } catch {
    /* storage blocked */
  }
  const TURN = "[data-turn-card], .turn-3d, .turn-lit, .turn-name, [data-turn-part], [data-turn-rest], .turn-track-seg";
  window.__turnAnimates = 0;
  const animate = Element.prototype.animate;
  Element.prototype.animate = function (frames, options) {
    try {
      if (
        this.closest?.(TURN) ||
        this.matches?.(".signal-array > .signal > img, .signal-array > .signal > b")
      )
        window.__turnAnimates += 1;
    } catch {
      /* detached */
    }
    return animate.call(this, frames, options);
  };
  window.__liftedArt = [];
  const note = (el) => {
    if (!(el instanceof HTMLElement)) return;
    for (const node of [el, ...el.querySelectorAll('[style*="--art"]')]) {
      const art = node.style.getPropertyValue("--art");
      if (art && !window.__liftedArt.includes(art)) window.__liftedArt.push(art);
    }
  };
  new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "attributes") note(record.target);
      else record.addedNodes.forEach(note);
    }
  }).observe(document, { attributes: true, attributeFilter: ["style"], childList: true, subtree: true });
  if (permission) {
    window.__permissionAsked = 0;
    const Motion = window.DeviceMotionEvent;
    if (Motion)
      Motion.requestPermission = () => {
        window.__permissionAsked += 1;
        return Promise.resolve(permission);
      };
  }
}

async function context(profileName, options = {}) {
  const profile = PROFILES[profileName];
  const touch = profile.phone && engine === "chromium";
  const ctx = await browser.newContext({
    viewport: { width: profile.width, height: profile.height },
    ...(profile.phone ? { deviceScaleFactor: 2, hasTouch: touch, isMobile: touch } : {}),
    reducedMotion: options.reduce ? "reduce" : "no-preference",
  });
  await ctx.addInitScript(INIT, {
    side: options.side ?? "human",
    economy: Boolean(options.economy),
    permission: options.permission ?? null,
  });
  return ctx;
}

async function open(ctx, route, label, { blockScripts = false, origin = base } = {}) {
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const text = message.text();
    if (blockScripts && /Failed to load resource|ERR_FAILED|net::/.test(text)) return;
    // WebKit's notice about the site's viewport meta (not this feature's).
    if (/Viewport argument key "interactive-widget" not recognized/.test(text)) return;
    errors.push(text);
  });
  page.on("pageerror", (error) => errors.push(String(error)));
  page.__errors = errors;
  page.__label = label;
  if (blockScripts) await page.route(/\/assets\/.*\.js(\?.*)?$/, (r) => r.abort());
  await page.goto(origin + route, { waitUntil: "load" });
  if (!blockScripts) await hydrated(page);
  return page;
}

async function hydrated(page) {
  await page
    .waitForFunction(
      () =>
        document.documentElement.dataset.scrollMotionReady === "true" &&
        !document.documentElement.hasAttribute("data-loading"),
      null,
      { timeout: 12000 },
    )
    .catch(() => {});
  await page.waitForTimeout(700);
}

async function close(page) {
  const errors = page.__errors ?? [];
  expect(!errors.length, `${page.__label}: no console error`, errors.slice(0, 3).join(" | "));
  await page.close();
}

async function noOverflow(page, label) {
  const { scroll, inner } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    inner: window.innerWidth,
  }));
  expect(scroll <= inner, `${label}: no horizontal overflow`, `${scroll} > ${inner}`);
}

async function toRing(page) {
  await page.evaluate(() => document.querySelector("#manager-archive")?.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(1600);
}

async function toCast(page) {
  await page.evaluate(() => document.querySelector(".ep-cast")?.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(900);
}

const sideOf = (page) =>
  page.evaluate((key) => ({
    attr: document.documentElement.getAttribute("data-side"),
    stored: localStorage.getItem(key),
  }), SIDE_KEY);

/** Animations on the turn's elements (finished ones included). */
const turnAnimations = (page) =>
  page.evaluate(
    () =>
      document.getAnimations().filter((animation) => {
        const target = animation.effect?.target;
        if (animation instanceof CSSAnimation || animation instanceof CSSTransition) return false;
        return (
          target instanceof Element &&
          (target.closest(".turn-3d, .turn-lit, [data-turn-part], [data-turn-rest], .turn-name, .turn-track-seg") ||
            target.matches(".signal-array > .signal > img, .signal-array > .signal > b"))
        );
      }).length,
  );

async function waitSide(page, side, timeout = 3000) {
  await page
    .waitForFunction((s) => document.documentElement.getAttribute("data-side") === s && !document.querySelector("[data-turn-live]"), side, { timeout })
    .catch(() => {});
  await page.waitForTimeout(120);
  return (await sideOf(page)).attr;
}

const edgeBox = (page, index = 0) =>
  page.evaluate((i) => {
    const edge = document.querySelectorAll("[data-turn-edge]")[i];
    if (!edge) return null;
    const box = edge.getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2, w: box.width, h: box.height, left: box.left };
  }, index);

const leafAngles = (page, scope) =>
  page.evaluate((sel) =>
    [...document.querySelectorAll(`${sel} .turn-leaf`)].map((leaf) => {
      const t = getComputedStyle(leaf).transform;
      if (!t || t === "none") return 0;
      const m = new DOMMatrix(t);
      return Math.round(Math.abs((Math.atan2(m.m13, m.m11) * 180) / Math.PI));
    }), scope);

/** Start a turn by clicking the first edge, then hold every turn animation
    paused at `time` ms. */
async function holdTurn(page, time) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    // A real edge is always on screen when it is used.
    await page.evaluate(() => {
      const group = document.querySelector("#manager-archive .signal-array, .ep-cast");
      const box = group?.getBoundingClientRect();
      // An element screenshot taller than the screen can leave the page
      // scrolled elsewhere (seen at 320 px): bring the group back, at once.
      if (box && (box.top < -box.height / 2 || box.top > innerHeight - 40))
        group.scrollIntoView({ block: "center", behavior: "instant" });
    });
    await page.waitForTimeout(900);
    await page.evaluate(() => document.querySelector("[data-turn-edge]")?.click());
    const live = await page
      .waitForFunction(() => document.querySelector("[data-turn-live]"), null, { timeout: 2500 })
      .then(() => true, () => false);
    if (live) return seek(page, time);
    const state = await page.evaluate(() => ({
      side: document.documentElement.getAttribute("data-side"),
      effects: document.documentElement.dataset.worldEffects ?? null,
      y: Math.round(window.scrollY),
      ring: Math.round(document.querySelector("#manager-archive, .ep-cast")?.getBoundingClientRect().top ?? -1),
    }));
    console.log(`note holdTurn ${page.__label}: no live card (${JSON.stringify(state)}), retrying`);
    await page.evaluate(() => document.querySelector("#manager-archive, .ep-cast")?.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(1200);
  }
  throw new Error(`holdTurn ${page.__label}: no turn started`);
}

// The engine's WAAPI animations (not the page's CSS animations, some of
// which are scroll-driven): a live card's parts and the ring's lit track.
const seek = (page, time) =>
  page.evaluate((t) => {
    const isTurn = (a, el) =>
      el instanceof Element && el.closest("[data-turn-live], .turn-track-seg") && !(a instanceof CSSAnimation) && !(a instanceof CSSTransition);
    for (const animation of document.getAnimations()) {
      const target = animation.effect?.target;
      if (isTurn(animation, target)) {
        animation.pause();
        animation.currentTime = t;
      }
    }
  }, time);

const resume = (page) =>
  page.evaluate(() => {
    const isTurn = (a, el) =>
      el instanceof Element && el.closest("[data-turn-live], .turn-track-seg") && !(a instanceof CSSAnimation) && !(a instanceof CSSTransition);
    for (const animation of document.getAnimations()) {
      const target = animation.effect?.target;
      if (isTurn(animation, target)) animation.play();
    }
  });

/** Find the time at which card `index` stands at `angle` (binary search on
    the paused turn). `rising` is the direction of the angle in time. */
async function seekAngle(page, scope, index, angle, rising) {
  let lo = 0;
  let hi = 2000;
  for (let i = 0; i < 18; i += 1) {
    const mid = (lo + hi) / 2;
    await seek(page, mid);
    const a = (await leafAngles(page, scope))[index] ?? 0;
    if ((a < angle) === rising) lo = mid;
    else hi = mid;
  }
  await seek(page, (lo + hi) / 2);
  return (await leafAngles(page, scope))[index];
}

async function shot(page, selector, name) {
  if (!captureDir) return;
  const el = await page.$(selector);
  await (el ?? page).screenshot({ path: join(captureDir, `${name}.png`), animations: "allow" });
}

async function stats(buffer, region) {
  const { data, info } = await sharp(buffer).extract(region).raw().toBuffer({ resolveWithObject: true });
  let luma = 0;
  let red = 0;
  const n = info.width * info.height;
  for (let i = 0; i < data.length; i += info.channels) {
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;
    luma += 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (r > 0.55 && g < 0.25 && b < 0.3) red += 1;
  }
  return { luma: luma / n, red: red / n };
}

/** Same picture, same crop: compared at a quarter of the size, so the
    compositor's resampling of a turned layer (sub-pixel) is left out while a
    wrong crop, zoom or picture is not. */
async function diff(a, b) {
  const small = async (buffer) => {
    const { width } = await sharp(buffer).metadata();
    return sharp(buffer).resize(Math.max(8, Math.round(width / 4))).removeAlpha().raw().toBuffer();
  };
  const [x, y] = await Promise.all([small(a), small(b)]);
  let sum = 0;
  let big = 0;
  for (let i = 0; i < x.length; i += 1) {
    const d = Math.abs(x[i] - y[i]) / 255;
    sum += d;
    if (d > 0.16) big += 1;
  }
  return { mean: sum / x.length, big: big / x.length };
}

/** The face boxes of the turning cards (inset so the round edge's
    antialiasing is left out). */
const faceBoxes = (page, scope) =>
  page.evaluate((sel) =>
    [...document.querySelectorAll(`${sel} [data-turn-card]`)].map((card) => {
      const box = card.getBoundingClientRect();
      const inset = Math.round(box.width * 0.16);
      return {
        key: card.getAttribute("data-turn-card"),
        x: Math.round(box.x + inset),
        y: Math.round(box.y + inset),
        width: Math.round(box.width - inset * 2),
        height: Math.round(box.height - inset * 2),
      };
    }), scope);

async function clip(page, box) {
  return page.screenshot({ clip: box, animations: "allow" });
}

/* ---------------------------------------------------------------- sections */

async function sectionDrag(profileName) {
  const ctx = await context(profileName);
  const page = await open(ctx, "/world", `drag ${profileName}`);
  await toRing(page);
  // The engine's reach: two cards wide, a third of the screen at most.
  const reach = await page.evaluate(() => {
    const card = document.querySelector(".signal-array [data-turn-card]")?.closest(".signal");
    const width = card ? card.getBoundingClientRect().width : 0;
    const most = window.innerWidth * 0.34;
    return Math.max(120, width > 0 ? Math.min(2 * width, most) : most);
  });
  const edge = await edgeBox(page, 0);
  if (!edge) {
    fail(`drag ${profileName}: the ring has edges`);
    await ctx.close();
    return;
  }
  const touch = PROFILES[profileName].phone && engine === "chromium";
  const cdp = touch ? await ctx.newCDPSession(page) : null;
  const down = async (x, y) =>
    touch
      ? cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] })
      : (await page.mouse.move(x, y), await page.mouse.down());
  const move = async (x, y) =>
    touch
      ? cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y }] })
      : page.mouse.move(x, y);
  const up = async () =>
    touch ? cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }) : page.mouse.up();

  // Past the commit point: II leads, every angle grows with the drag.
  const series = [];
  await down(edge.x, edge.y);
  for (let step = 1; step <= 10; step += 1) {
    await move(edge.x - (reach * 0.55 * step) / 10, edge.y + step * 0.3);
    await page.waitForTimeout(40);
    series.push(await leafAngles(page, ".signal-array"));
  }
  const live = await page.evaluate(() => document.querySelectorAll("[data-turn-live]").length);
  expect(live >= 1, `drag ${profileName}: the drag turns the on-screen cards`, `live ${live}`);
  const rising = series.every((angles, i) => i === 0 || angles.every((a, k) => a >= series[i - 1][k] - 1));
  expect(rising, `drag ${profileName}: each leaf's angle grows with the drag`, JSON.stringify(series));
  const wave = series.every((angles) => angles.every((a, k) => k === 0 || a <= angles[k - 1] + 1));
  expect(wave, `drag ${profileName}: II leads and VI follows (a wave)`, JSON.stringify(series.at(-1)));
  await up();
  const side = await waitSide(page, "rider");
  const stored = (await sideOf(page)).stored;
  expect(side === "rider" && stored === "rider", `drag ${profileName}: released past 0.28 turns to the rider side`, `${side}/${stored}`);
  expect((await turnAnimations(page)) === 0, `drag ${profileName}: no animation left after the turn`);
  await noOverflow(page, `drag ${profileName} rider`);
  await page.waitForTimeout(1100);

  // Below the commit point: back to the rider side, nothing written.
  const back = await edgeBox(page, 0);
  await down(back.x, back.y);
  for (let step = 1; step <= 5; step += 1) {
    await move(back.x + (reach * 0.2 * step) / 5, back.y);
    await page.waitForTimeout(40);
  }
  const partial = (await leafAngles(page, ".signal-array"))[0];
  await up();
  await page.waitForTimeout(1200);
  const after = await sideOf(page);
  expect(partial < 175 && partial > 100, `drag ${profileName}: a short drag lifts II partway`, `angle ${partial}`);
  expect(after.attr === "rider" && after.stored === "rider", `drag ${profileName}: released below 0.28 falls back`, JSON.stringify(after));
  expect((await turnAnimations(page)) === 0, `drag ${profileName}: no animation left after falling back`);

  // Carried all the way over by hand: the release has nothing left to play
  // (play() on an animation resting at its end would start the turn over).
  await page.waitForTimeout(300);
  const whole = await edgeBox(page, 0);
  await down(whole.x, whole.y);
  for (let step = 1; step <= 8; step += 1) {
    await move(whole.x + (reach * 1.15 * step) / 8, whole.y);
    await page.waitForTimeout(40);
  }
  const carried = (await leafAngles(page, ".signal-array")).at(-1);
  await up();
  await page.waitForTimeout(120);
  const done = await page.evaluate(() => ({
    side: document.documentElement.getAttribute("data-side"),
    live: document.querySelectorAll("[data-turn-live]").length,
  }));
  expect(carried <= 1, `drag ${profileName}: a drag over the whole reach lays every leaf flat`, `VI at ${carried}`);
  expect(
    done.side !== "rider" && done.live === 0 && (await turnAnimations(page)) === 0,
    `drag ${profileName}: released after a whole turn by hand, nothing plays again`,
    JSON.stringify(done),
  );
  await close(page);
  await ctx.close();
}

async function sectionScroll() {
  const ctx = await context("p390");
  const page = await open(ctx, "/world", "scroll p390");
  await toRing(page);
  const cdp = await ctx.newCDPSession(page);
  const edge = await edgeBox(page, 1);
  const before = await page.evaluate(() => window.scrollY);
  await cdp.send("Input.synthesizeScrollGesture", {
    x: Math.round(edge.x),
    y: Math.round(edge.y),
    yDistance: -260,
    speed: 900,
    gestureSourceType: "touch",
  });
  await page.waitForTimeout(700);
  const after = await page.evaluate(() => window.scrollY);
  const side = await sideOf(page);
  expect(after > before + 100, "scroll p390: a vertical swipe on an edge scrolls the page", `${before} → ${after}`);
  expect(side.attr === "human" && (await page.evaluate(() => window.__turnAnimates)) === 0, "scroll p390: and turns nothing");
  await close(page);
  await ctx.close();
}

async function sectionActivate(profileName) {
  const ctx = await context(profileName);
  const page = await open(ctx, "/world", `activate ${profileName}`);
  await toRing(page);
  const phone = PROFILES[profileName].phone && engine === "chromium";
  let expected = "human";
  const flip = () => (expected = expected === "rider" ? "human" : "rider");
  // Tap (phone) or click (desktop).
  const edge = await edgeBox(page, 2);
  if (phone) await page.touchscreen.tap(edge.x, edge.y);
  else await page.mouse.click(edge.x, edge.y);
  flip();
  expect((await waitSide(page, expected)) === expected, `activate ${profileName}: ${phone ? "tap" : "click"} turns the cast`);
  await page.waitForTimeout(1050);
  // Enter and Space on the focused edge.
  for (const key of ["Enter", "Space"]) {
    await page.evaluate(() => document.querySelectorAll("[data-turn-edge]")[2]?.focus());
    await page.keyboard.press(key);
    flip();
    expect((await waitSide(page, expected)) === expected, `activate ${profileName}: ${key} turns the cast`);
    await page.waitForTimeout(1050);
  }
  // Twice within a second: one turn.
  const start = await page.evaluate(() => window.__turnAnimates);
  await page.evaluate(() => document.querySelector("[data-turn-edge]")?.click());
  await page.waitForTimeout(350);
  await page.evaluate(() => document.querySelector("[data-turn-edge]")?.click());
  flip();
  await page.waitForTimeout(1700);
  const side = (await sideOf(page)).attr;
  const made = (await page.evaluate(() => window.__turnAnimates)) - start;
  // Eleven per card at most, and one per stretch of the ring's lit track.
  const perTurn = await page.evaluate(() => document.querySelectorAll(".signal-array [data-turn-card]").length * 11 + document.querySelectorAll(".signal-array .turn-track-seg").length);
  expect(side === expected, `activate ${profileName}: a second press within a second does nothing`, `side ${side}`);
  expect(made > 0 && made <= perTurn, `activate ${profileName}: one turn's animations only`, `made ${made}`);
  const pressed = await page.evaluate(() => [...document.querySelectorAll("[data-turn-edge]")].map((e) => e.getAttribute("aria-pressed")));
  expect(pressed.every((p) => p === String(expected === "rider")), `activate ${profileName}: the edges report the side`, pressed.join(","));
  const names = await page.evaluate(() =>
    [...document.querySelectorAll("[data-turn-edge]")].map((e) => {
      const id = e.getAttribute("aria-labelledby");
      return id && document.getElementById(id)?.textContent;
    }),
  );
  expect(names.every(Boolean), `activate ${profileName}: each edge is named by its card's own name`, names.join(","));
  await close(page);
  await ctx.close();
}

async function sectionPixel(profileName, scope, route, name) {
  // The layer at 0° equals the person's rest face; at 180° the rider's.
  const ctx = await context(profileName);
  const page = await open(ctx, route, `pixel ${name} ${profileName}`);
  // The site's picture-comment marks (main, 2026-12-03) sit in their own
  // layer over large pictures; this check compares the turn's own pixels.
  await page.addStyleTag({ content: ".discussion-mark-layer { visibility: hidden !important; }" });
  if (scope === ".signal-array") await toRing(page);
  else await toCast(page);
  const boxes = await faceBoxes(page, scope);
  if (!boxes.length) {
    fail(`pixel ${name} ${profileName}: turning cards present`);
    await ctx.close();
    return;
  }
  await page.evaluate(() => document.querySelector("[data-turn-edge]")?.dispatchEvent(new PointerEvent("pointerover", { bubbles: true })));
  await page.waitForTimeout(900);
  const restHuman = await Promise.all(boxes.map((box) => clip(page, box)));
  await holdTurn(page, 0);
  await page.waitForTimeout(250);
  const atZero = await Promise.all(boxes.map((box) => clip(page, box)));
  const total = await page.evaluate(() => Math.max(...document.getAnimations().filter((a) => !(a instanceof CSSAnimation) && !(a instanceof CSSTransition) && a.effect?.target?.closest?.("[data-turn-live], .turn-track-seg")).map((a) => a.effect.getComputedTiming().endTime)));
  await seek(page, total);
  await page.waitForTimeout(250);
  const atEnd = await Promise.all(boxes.map((box) => clip(page, box)));
  await resume(page);
  await waitSide(page, "rider");
  await page.waitForTimeout(500);
  const restRider = await Promise.all(boxes.map((box) => clip(page, box)));
  for (let i = 0; i < boxes.length; i += 1) {
    const zero = await diff(restHuman[i], atZero[i]);
    const end = await diff(restRider[i], atEnd[i]);
    // A wrong picture, crop or zoom measures 0.14-0.29; the compositor's
    // sub-pixel placement of a turned layer stays under 0.04 (calibrated
    // 2026-12-04 on all five medallions and both EP.01 cards).
    const bigLimit = engine === "webkit" ? 0.03 : 0.02;
    expect(zero.mean < 0.04 && zero.big < bigLimit, `pixel ${name} ${profileName} ${boxes[i].key}: the layer at 0° is the person's face`, JSON.stringify(zero));
    expect(end.mean < 0.04 && end.big < bigLimit, `pixel ${name} ${profileName} ${boxes[i].key}: the layer at 180° is the rider's face`, JSON.stringify(end));
  }
  await close(page);
  await ctx.close();
}

async function sectionCapture(profileName) {
  const tag = engine === "webkit" ? "-webkit" : "";
  const width = PROFILES[profileName].width;
  for (const side of ["human", "rider"]) {
    const ctx = await context(profileName, { side });
    const page = await open(ctx, "/world", `capture ring ${side} ${profileName}`);
    await toRing(page);
    await shot(page, "#manager-archive", `ring-${side}-${width}${tag}`);
    await noOverflow(page, `capture ring ${side} ${profileName}`);
    if (side === "human") {
      await holdTurn(page, 0);
      const angle = await seekAngle(page, ".signal-array", 2, 95, true);
      await page.waitForTimeout(200);
      await shot(page, "#manager-archive", `ring-mid-${width}${tag}`);
      expect(Math.abs(angle - 95) <= 3, `capture ${profileName}: IV held at 95°`, `angle ${angle}`);
      await noOverflow(page, `capture ring mid ${profileName}`);
      await resume(page);
      await waitSide(page, "rider");
    }
    await close(page);
    const cast = await open(ctx, "/world/ep/01", `capture cast ${side} ${profileName}`);
    await toCast(cast);
    await shot(cast, ".ep-cast", `ep01-cast-${side}-${width}${tag}`);
    await noOverflow(cast, `capture cast ${side} ${profileName}`);
    await close(cast);
    await ctx.close();
  }
  // EP.01 on the way back: 紅城真守 at 106°.
  const ctx = await context(profileName, { side: "rider" });
  const cast = await open(ctx, "/world/ep/01", `capture cast mid ${profileName}`);
  await toCast(cast);
  await holdTurn(cast, 0);
  const angle = await seekAngle(cast, ".ep-cast", 1, 106, false);
  await cast.waitForTimeout(200);
  await shot(cast, ".ep-cast", `ep01-cast-mid-${width}${tag}`);
  expect(Math.abs(angle - 106) <= 3, `capture ${profileName}: 紅城真守 held at 106° on the way back`, `angle ${angle}`);
  await resume(cast);
  await waitSide(cast, "human");
  await close(cast);
  await ctx.close();
}

async function sectionFlash(profileName) {
  const ctx = await context(profileName);
  const page = await open(ctx, "/world", `flash ${profileName}`);
  await toRing(page);
  const box = await page.evaluate(() => {
    const b = document.querySelector("#manager-archive .signal-array").getBoundingClientRect();
    const top = Math.max(0, b.y);
    return { x: Math.round(b.x), y: Math.round(top), width: Math.round(b.width), height: Math.round(Math.min(b.bottom, innerHeight) - top) };
  });
  await holdTurn(page, 0);
  const total = await page.evaluate(() => Math.max(...document.getAnimations().filter((a) => !(a instanceof CSSAnimation) && !(a instanceof CSSTransition) && a.effect?.target?.closest?.("[data-turn-live], .turn-track-seg")).map((a) => a.effect.getComputedTiming().endTime)));
  const frames = [];
  for (let t = 0; t <= total; t += 1000 / 30) {
    await seek(page, t);
    frames.push(await stats(await page.screenshot({ animations: "allow" }), { left: box.x * (PROFILES[profileName].phone ? 2 : 1), top: box.y * (PROFILES[profileName].phone ? 2 : 1), width: box.width * (PROFILES[profileName].phone ? 2 : 1), height: box.height * (PROFILES[profileName].phone ? 2 : 1) }));
  }
  await resume(page);
  await waitSide(page, "rider");
  const steps = frames.slice(1).map((f, i) => Math.abs(f.luma - frames[i].luma));
  const reds = frames.slice(1).map((f, i) => f.red - frames[i].red);
  const lumas = frames.map((f) => f.luma);
  expect(Math.max(...steps) < 0.05, `flash ${profileName}: no frame-to-frame jump in light`, `max step ${Math.max(...steps).toFixed(3)}`);
  expect(Math.max(...lumas) - Math.min(...lumas) < 0.1, `flash ${profileName}: the light stays within 0.1 over the turn`, `${Math.min(...lumas).toFixed(3)}–${Math.max(...lumas).toFixed(3)}`);
  expect(Math.max(...reds) < 0.03, `flash ${profileName}: no red flash`, `max red rise ${Math.max(...reds).toFixed(3)}`);
  await close(page);
  await ctx.close();
}

async function sectionPersist() {
  const ctx = await context("p390", { side: "rider" });
  const page = await open(ctx, "/world", "persist p390");
  await toRing(page);
  const shown = () =>
    page.evaluate(() => ({
      rider: [...document.querySelectorAll('[data-turn-rest="rider"]')].map((img) => getComputedStyle(img).display !== "none" && getComputedStyle(img).visibility !== "hidden"),
      human: [...document.querySelectorAll('.signal:has(> .turn-face) > img, [data-turn-rest="human"]')].map((img) => getComputedStyle(img).display !== "none"),
    }));
  let faces = await shown();
  expect(faces.rider.length > 0 && faces.rider.every(Boolean) && faces.human.every((v) => !v), "persist: /world opens on the rider side", JSON.stringify(faces));
  // Into VI's file (the medallion, not its edge).
  const vi = await page.evaluate(() => {
    const box = document.querySelector('.signal-array a.signal[href="/managers/reemu"]').getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  });
  await page.touchscreen.tap(vi.x, vi.y);
  await page.waitForURL(/\/managers\/reemu/, { timeout: 10000 });
  await hydrated(page);
  await page.waitForTimeout(800);
  const dossier = await page.evaluate(() => ({
    part: document.querySelector(".dossier-orbit")?.getAttribute("data-part"),
    selected: document.querySelector('.dossier-orbit [aria-selected="true"]')?.id,
    art: document.querySelector(".dossier-orbit-art")?.getAttribute("src"),
    spin: document
      .getAnimations()
      .filter((a) => a instanceof CSSTransition && a.effect?.target?.closest?.(".dossier-orbit-ring") && a.transitionProperty === "transform").length,
  }));
  expect(dossier.part === "form-records" && dossier.selected === "dossier-orbit-tab-form-records", "persist: the 六詠 file opens on 変身記録", JSON.stringify(dossier));
  expect(/manager-reemu-rider/.test(dossier.art ?? ""), "persist: its figure is the rider record", dossier.art);
  expect(dossier.spin === 0, "persist: the orbit does not spin on open");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
  if (captureDir) await page.screenshot({ path: join(captureDir, `dossier-reemu-from-rider-390${engine === "webkit" ? "-webkit" : ""}.png`) });
  // The visitor can still go to 人物紹介 from its tab.
  await page.evaluate(() => document.getElementById("dossier-orbit-tab-dossier-profile")?.click());
  await page.waitForTimeout(600);
  expect((await page.evaluate(() => document.querySelector(".dossier-orbit")?.getAttribute("data-part"))) === "dossier-profile", "persist: 人物紹介 opens from its tab");
  await noOverflow(page, "persist dossier");
  // The 人物紹介 tab added its anchor to the history: back past it.
  for (let i = 0; i < 3 && (await page.evaluate(() => location.pathname)) !== "/world"; i += 1) {
    await page.goBack({ waitUntil: "commit" }).catch(() => {});
    await page.waitForTimeout(900);
  }
  await page.waitForFunction(() => location.pathname === "/world", null, { timeout: 10000 }).catch(async () =>
    fail("persist: back to /world", await page.evaluate(() => location.href)),
  );
  await hydrated(page);
  await toRing(page);
  faces = await shown();
  expect(faces.rider.every(Boolean) && faces.human.every((v) => !v), "persist: back on /world, still the rider side", JSON.stringify(faces));
  expect((await page.evaluate(() => window.__turnAnimates)) === 0, "persist: no turn played on the way back");
  await page.evaluate(() => window.__TSR_ROUTER__?.navigate({ to: "/world/ep/$no", params: { no: "01" } }));
  await page.waitForURL(/\/world\/ep\/01/, { timeout: 8000 });
  await hydrated(page);
  await toCast(page);
  faces = await shown();
  expect(faces.rider.length === 2 && faces.rider.every(Boolean) && faces.human.every((v) => !v), "persist: EP.01's cast on the rider side", JSON.stringify(faces));
  expect((await page.evaluate(() => window.__turnAnimates)) === 0, "persist: no turn played on the route change");
  await page.reload({ waitUntil: "load" });
  await hydrated(page);
  await toCast(page);
  faces = await shown();
  expect(faces.rider.every(Boolean) && (await page.evaluate(() => window.__turnAnimates)) === 0, "persist: after a reload, still the rider side and no turn");
  await close(page);
  await ctx.close();
}

async function sectionPrehydrate() {
  for (const side of ["rider", "human"]) {
    const ctx = await context("p390", { side });
    // Every request of the three pages, from the first one: a listener added
    // once a page had loaded missed what its markup asked for (2026-12-04).
    const requested = [];
    let asking = "";
    ctx.on("request", (r) => requested.push({ route: asking, url: r.url() }));
    for (const route of ["/world", "/world/ep/01", "/managers/reemu"]) {
      asking = route;
      const page = await open(ctx, route, `prehydrate ${side} ${route}`, { blockScripts: true });
      await page.waitForTimeout(600);
      if (route === "/world") await toRing(page);
      if (route === "/world/ep/01") await toCast(page);
      const state = await page.evaluate(() => {
        const css = (el) => getComputedStyle(el);
        return {
          attr: document.documentElement.getAttribute("data-side"),
          rider: [...document.querySelectorAll('[data-turn-rest="rider"]')].map((img) => css(img).display),
          human: [...document.querySelectorAll('.signal:has(> .turn-face) > img, [data-turn-rest="human"]')].map((img) => css(img).display),
          riderNames: [...document.querySelectorAll(".turn-name")].map((b) => css(b).visibility),
          part: document.querySelector(".dossier-orbit")?.getAttribute("data-part") ?? null,
          art: Boolean(document.querySelector(".dossier-orbit-art")),
        };
      });
      const rider = side === "rider";
      expect(state.attr === side, `prehydrate ${side} ${route}: html[data-side] before hydration`, state.attr);
      if (route !== "/managers/reemu") {
        expect(state.rider.length > 0 && state.rider.every((d) => (d !== "none") === rider), `prehydrate ${side} ${route}: rider faces ${rider ? "shown" : "display: none"}`, state.rider.join(","));
        expect(state.human.every((d) => (d !== "none") === !rider), `prehydrate ${side} ${route}: person faces ${rider ? "display: none" : "shown"}`, state.human.join(","));
        if (route === "/world")
          expect(state.riderNames.every((v) => (v === "visible") === rider), `prehydrate ${side} ${route}: names follow the side`, state.riderNames.join(","));
      } else {
        expect(state.part === (rider ? "form-records" : "dossier-profile"), `prehydrate ${side} ${route}: the file's first part`, state.part);
        expect(state.art === rider || state.art, `prehydrate ${side} ${route}: the figure's rider art is in the markup`);
      }
      await page.close();
    }
    asking = "";
    const riderFaces = requested.filter(({ url }) => /rider-delivery|rider-vandal-thumbnail|manager-[a-z-]+-rider/.test(url) && !/rider-profile/.test(url));
    if (side === "human") {
      // The cards' rider faces are display: none on the person side.
      const offSide = riderFaces.filter((r) => r.route === "/world" || r.route === "/world/ep/01");
      expect(offSide.length === 0, "prehydrate human: the cards' rider faces are never fetched on the person side", offSide.slice(0, 3).map((r) => r.url).join(" "));
    }
    if (side === "rider") {
      // The EP cast's rider faces ask for their lighter copy, as the other
      // cast cards do (EP.01: フリート and アルゲノム, both with a copy).
      const cast = requested.filter((r) => r.route === "/world/ep/01").map((r) => new URL(r.url).pathname);
      const full = cast.filter((path) => /^\/(manager-reemu-rider|rider-profile-argenome)\.jpeg$/.test(path));
      const light = cast.filter((path) => /^\/(manager-reemu-rider|rider-profile-argenome)-delivery\.webp$/.test(path));
      expect(full.length === 0 && light.length === 2, "prehydrate rider /world/ep/01: the cast's rider faces ask for the lighter files only", [...full, ...light].join(" "));
    }
    // The file's figure is the orbit's own art, which a file loads for 変身記録
    // on either side: it asks for the record card's lighter file, not the JPEG.
    const figure = riderFaces.filter((r) => r.route === "/managers/reemu").map((r) => new URL(r.url).pathname);
    expect(figure.every((path) => path === "/manager-reemu-rider-delivery.webp"), `prehydrate ${side} /managers/reemu: the figure asks for the lighter file only`, figure.join(" "));
    // A normal reload: no turn plays.
    const page = await open(ctx, "/world", `prehydrate ${side} reload`);
    await toRing(page);
    await page.reload({ waitUntil: "load" });
    await hydrated(page);
    await page.waitForTimeout(1200);
    expect((await page.evaluate(() => window.__turnAnimates)) === 0, `prehydrate ${side}: a normal reload plays no turn`);
    await close(page);
    const dossier = await open(ctx, "/managers/reemu", `prehydrate ${side} dossier hydrated`);
    const after = await dossier.evaluate(() => ({
      part: document.querySelector(".dossier-orbit")?.getAttribute("data-part"),
      selected: document.querySelector('.dossier-orbit [aria-selected="true"]')?.id ?? null,
      spin: document.getAnimations().filter((a) => a instanceof CSSTransition && a.effect?.target?.closest?.(".dossier-orbit-ring")).length,
      scrollY: window.scrollY,
    }));
    const want = side === "rider" ? "form-records" : "dossier-profile";
    expect(after.part === want && after.selected === `dossier-orbit-tab-${want}`, `prehydrate ${side}: after hydration the file and its tabs agree`, JSON.stringify(after));
    expect(after.spin === 0, `prehydrate ${side}: the orbit holds still`);
    await close(dossier);
    await ctx.close();
  }
}

async function sectionCover(profileName = "p390") {
  for (const side of ["rider", "human"]) {
    const ctx = await context(profileName, { side });
    const page = await open(ctx, "/world", `cover ${side} ${profileName}`);
    await toRing(page);
    const point = await page.evaluate(() => {
      const box = document.querySelector('.signal-array a.signal[href="/managers/reemu"]').getBoundingClientRect();
      return { x: box.x + box.width * 0.4, y: box.y + box.height * 0.5, w: box.width };
    });
    // The lift starts from the medallion: record the cover's first frame box.
    await page.evaluate(() => {
      window.__liftFrames = [];
      new MutationObserver(() => {
        const el = document.querySelector('[style*="--art:"]');
        const fw = el ? parseFloat(el.style.getPropertyValue("--ow") || el.style.getPropertyValue("--fw")) : NaN;
        if (el && window.__liftFrames.length < 4) window.__liftFrames.push({ ow: parseFloat(el.style.getPropertyValue("--ow")), fw });
      }).observe(document.body, { attributes: true, childList: true, subtree: true, attributeFilter: ["style"] });
    });
    if (PROFILES[profileName].phone && engine === "chromium") await page.touchscreen.tap(point.x, point.y);
    else await page.mouse.click(point.x, point.y);
    if (captureDir) {
      for (let i = 0; i < 6; i += 1) {
        await page.waitForTimeout(110);
        await page.screenshot({ path: join(captureDir, `cover-${side}-${PROFILES[profileName].width}-${i}.png`) }).catch(() => {});
      }
    }
    await page.waitForURL(/\/managers\/reemu/, { timeout: 8000 }).catch(() => {});
    const lifted = await page.evaluate(() => window.__liftedArt ?? []);
    const frames = await page.evaluate(() => window.__liftFrames ?? []);
    const start = frames.find((f) => Number.isFinite(f.ow))?.ow;
    if (start !== undefined)
      // (the person's picture carries the ring's 1.025 and, under a mouse,
      // the 1.05 hover: the lift starts from the picture as drawn, as before)
      expect(start >= point.w - 2 && start <= point.w * 1.08 + 1, `cover ${side} ${profileName}: the lift starts at the medallion's size`, `${start} vs ${point.w}`);
    await page.waitForTimeout(1500);
    const wanted = side === "rider" ? /manager-reemu-rider/ : /manager-reemu-thumb/;
    expect(lifted.some((art) => wanted.test(art)), `cover ${side} ${profileName}: the route cover lifts the face shown`, lifted.slice(0, 2).join(" "));
    expect(!lifted.some((art) => (side === "rider" ? /manager-reemu-thumb/ : /manager-reemu-rider/).test(art)), `cover ${side} ${profileName}: never the hidden face`);
    await close(page);
    await ctx.close();
  }
}

async function sectionGeometry(profileName) {
  for (const side of ["human", "rider"]) {
    const ctx = await context(profileName, { side });
    const page = await open(ctx, "/world", `geometry ${side} ${profileName}`);
    await toRing(page);
    const g = await page.evaluate(() => {
      const rect = (el) => {
        const b = el.getBoundingClientRect();
        return { l: b.left, t: b.top, r: b.right, b: b.bottom };
      };
      const grow = (b, n) => ({ l: b.l - n, t: b.t - n, r: b.r + n, b: b.b + n });
      const archive = rect(document.querySelector("#manager-archive"));
      const array = document.querySelector("#manager-panel-0 .signal-array");
      const signals = [...array.querySelectorAll(":scope > .signal")];
      const frames = signals.map((s) => grow(rect(s), 7));
      const seals = signals.map((s) => rect(s.querySelector(":scope > span")));
      const names = signals.map((s) => {
        const shown = [...s.querySelectorAll(":scope > b")].find((b) => getComputedStyle(b).visibility !== "hidden" && getComputedStyle(b).opacity !== "0");
        if (!shown) return null;
        const bg = getComputedStyle(shown).backgroundColor;
        const alpha = /rgba?\(([^)]+)\)/.exec(bg)?.[1].split(/[ ,/]+/).filter(Boolean)[3];
        return { box: rect(shown), alpha: alpha === undefined ? (bg === "transparent" ? 0 : 1) : Number(alpha), text: shown.textContent };
      });
      const apex = document.querySelector(".signal-array .signal-apex");
      const before = getComputedStyle(array, "::before");
      const a = rect(array);
      const track = {
        cx: a.l + parseFloat(before.left) + parseFloat(before.width) / 2,
        cy: a.t + parseFloat(before.top) + parseFloat(before.height) / 2,
        rx: parseFloat(before.width) / 2,
        ry: parseFloat(before.height) / 2,
      };
      const edges = [...document.querySelectorAll("[data-turn-edge]")].map(rect);
      // The copy's painted lines (its boxes may run wider than a line).
      const copy = [...document.querySelectorAll("#manager-archive > .threat-copy > h3, #manager-archive > .threat-copy > p")].flatMap((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return [...range.getClientRects()].filter((b) => b.width > 1).map((b) => ({ l: b.left, t: b.top, r: b.right, b: b.bottom }));
      });
      return { archive, frames, seals, names, apex: apex ? rect(apex) : null, track, edges, copy, inner: innerWidth };
    });
    const hit = (p, q) => p && q && p.l < q.r && q.l < p.r && p.t < q.b && q.t < p.b;
    const inside = (p, q, m) => p.l >= q.l + m && p.r <= q.r - m && p.t >= q.t + m && p.b <= q.b - m;
    const label = `geometry ${side} ${profileName}`;
    expect(g.frames.every((f) => inside(f, g.archive, 2)), `${label}: every portrait and its frame inside the panel`);
    expect(g.edges.length === 5 && g.edges.every((e) => inside(e, g.archive, 0)), `${label}: every edge inside the panel`, JSON.stringify(g.edges.map((e) => Math.round(e.l))));
    expect(g.edges.every((e) => e.r - e.l >= 44 && e.b - e.t >= 44), `${label}: edges are at least 44 px`);
    expect(g.edges.every((e) => e.l >= 19.5), `${label}: edges stay 20 px clear of the screen's left edge`, g.edges.map((e) => Math.round(e.l)).join(","));
    const collisions = [];
    g.names.forEach((name, i) => {
      if (!name) return collisions.push(`name ${i} missing`);
      g.frames.forEach((f, j) => hit(name.box, f) && collisions.push(`${name.text}×frame${j}`));
      g.seals.forEach((s, j) => j !== i && hit(name.box, s) && collisions.push(`${name.text}×seal${j}`));
      if (hit(name.box, g.seals[i])) collisions.push(`${name.text}×own seal`);
      if (g.apex && hit(name.box, g.apex)) collisions.push(`${name.text}×apex`);
      g.names.forEach((other, j) => j > i && other && hit(name.box, other.box) && collisions.push(`${name.text}×${other.text}`));
      const crosses = Array.from({ length: 720 }, (_, k) => (k / 720) * Math.PI * 2).some((t) => {
        const x = g.track.cx + g.track.rx * Math.cos(t);
        const y = g.track.cy + g.track.ry * Math.sin(t);
        return x > name.box.l && x < name.box.r && y > name.box.t && y < name.box.b;
      });
      if (crosses && name.alpha < 0.9) collisions.push(`${name.text}×track (plate ${name.alpha})`);
    });
    g.copy.forEach((c, i) => {
      g.frames.forEach((f, j) => hit(c, f) && collisions.push(`copy${i}×frame${j}`));
      g.names.forEach((n) => n && hit(c, n.box) && collisions.push(`copy${i}×${n.text}`));
      g.seals.forEach((s, j) => hit(c, s) && collisions.push(`copy${i}×seal${j}`));
    });
    expect(!collisions.length, `${label}: names, seals, badge, copy and track stay clear`, collisions.join(", "));
    await noOverflow(page, label);
    await close(page);
    await ctx.close();
  }
}

async function sectionDesktop() {
  const ctx = await context("d1440");
  const page = await open(ctx, "/world", "desktop 1440");
  await toRing(page);
  const g = await page.evaluate(() => {
    const array = document.querySelector("#manager-panel-0 .signal-array").getBoundingClientRect();
    const sizes = [...document.querySelectorAll("#manager-panel-0 .signal-array > .signal")].map((s) => s.getBoundingClientRect().width);
    return { w: array.width, h: array.height, sizes };
  });
  expect(Math.round(g.w) === 660 && Math.round(g.h) === 660, "desktop 1440: the ring keeps its 660 px circle", `${g.w}×${g.h}`);
  expect(g.sizes.every((s) => Math.abs(s - 148.5) <= 1.5), "desktop 1440: portraits keep their size", g.sizes.join(","));
  await close(page);
  await ctx.close();
}

async function sectionReduce() {
  const ctx = await context("p390", { reduce: true });
  const page = await open(ctx, "/world", "reduced motion");
  await toRing(page);
  await page.evaluate(() => document.querySelector("[data-turn-edge]")?.click());
  await page.waitForFunction(() => document.querySelector("[data-turn-live]"), null, { timeout: 3000 }).catch(() => {});
  const animations = await page.evaluate(() =>
    document.getAnimations().filter((a) => !(a instanceof CSSAnimation) && !(a instanceof CSSTransition) && a.effect?.target?.closest?.("[data-turn-live], .turn-track-seg")).map((a) => ({
      props: [...new Set(a.effect.getKeyframes().flatMap((k) => Object.keys(k).filter((p) => !["offset", "easing", "composite", "computedOffset"].includes(p))))],
      duration: a.effect.getComputedTiming().duration,
    })),
  );
  expect(animations.length > 0 && animations.every((a) => a.props.every((p) => p === "opacity") && a.duration <= 200), "reduced motion: the faces cross-fade (opacity only, ≤ 200 ms)", JSON.stringify(animations.slice(0, 2)));
  expect((await waitSide(page, "rider")) === "rider", "reduced motion: the side changes");
  await shot(page, "#manager-archive", "ring-rider-390-reduce");
  await close(page);
  await ctx.close();
  const economy = await context("p390", { economy: true });
  const plain = await open(economy, "/world", "economy");
  await toRing(plain);
  const before = await plain.evaluate(() => [document.documentElement.dataset.worldEffects, window.__turnAnimates]);
  await plain.evaluate(() => document.querySelector("[data-turn-edge]")?.click());
  await plain.waitForTimeout(150);
  const after = await plain.evaluate(() => [document.documentElement.getAttribute("data-side"), window.__turnAnimates]);
  expect(before[0] === "economy", "economy: the economy tier is on", String(before[0]));
  expect(after[0] === "rider" && after[1] === before[1], "economy: a plain swap, no animation", JSON.stringify(after));
  await plain.waitForTimeout(300);
  await shot(plain, "#manager-archive", "ring-rider-390-economy");
  await close(plain);
  await economy.close();
}

async function roll(page, sequence) {
  await page.evaluate(async (samples) => {
    for (const [alpha, beta, gamma] of samples) {
      window.dispatchEvent(new DeviceMotionEvent("devicemotion", { rotationRate: { alpha, beta, gamma }, interval: 16 }));
      await new Promise((resolve) => setTimeout(resolve, 16));
    }
  }, sequence);
}
// A wrist turned over and back (each swing about 38° in 96 ms), then the
// quiet the detector waits for (no third swing: not an arm swinging).
const QUIET = Array.from({ length: 25 }, () => [0, 0, 0]);
const TURN_ROLL = [
  ...[260, 420, 520, 520, 420, 260].map((g) => [0, 0, g]),
  ...[-260, -420, -520, -520, -420, -260].map((g) => [0, 0, g]),
  ...QUIET,
];
const WALKING = Array.from({ length: 60 }, (_, i) => [80 * Math.sin(i / 3), 70 * Math.cos(i / 4), 80 * Math.sin(i / 2)]);
const TILT = Array.from({ length: 40 }, () => [0, 0, 150]);
// The behaviour review's jolt (a bump) and arm swing (2 Hz, 260°/s peaks).
const JOLT = [[0, 0, 250], [0, 0, 250], [0, 0, -250], [0, 0, -250], ...QUIET];
const ARM_SWING = [
  ...Array.from({ length: 90 }, (_, i) => [30, 60 * Math.sin(i / 4), 260 * Math.sin((2 * Math.PI * i * 16) / 500)]),
  ...QUIET,
];

async function sectionWrist() {
  // Android / Chrome: no permission call.
  {
    const ctx = await context("p390");
    const page = await open(ctx, "/world", "wrist android");
    await toRing(page);
    await roll(page, TURN_ROLL);
    await page.waitForTimeout(1200);
    expect((await sideOf(page)).attr === "human", "wrist: nothing before the first edge use");
    await page.evaluate(() => document.querySelector("[data-turn-edge]")?.click());
    await waitSide(page, "rider");
    await page.waitForTimeout(1100);
    await roll(page, WALKING);
    await roll(page, TILT);
    await page.waitForTimeout(1200);
    expect((await sideOf(page)).attr === "rider", "wrist: walking and a slow tilt turn nothing");
    await roll(page, JOLT);
    await roll(page, ARM_SWING);
    await page.waitForTimeout(1200);
    expect((await sideOf(page)).attr === "rider", "wrist: a jolt and an arm swinging at 2 Hz turn nothing");
    await roll(page, TURN_ROLL);
    expect((await waitSide(page, "human")) === "human", "wrist: a quick roll that reverses turns the cast (synthetic events)");
    // Off screen: the listener rests.
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(1200);
    await roll(page, TURN_ROLL);
    await page.waitForTimeout(1200);
    expect((await sideOf(page)).attr === "human", "wrist: no turn while the ring is off screen");
    await close(page);
    await ctx.close();
  }
  // iOS refused: asked once, nothing shown, the edge still works.
  {
    const ctx = await context("p390", { permission: "denied" });
    const page = await open(ctx, "/world", "wrist ios denied");
    await toRing(page);
    await page.evaluate(() => document.querySelector("[data-turn-edge]")?.click());
    await waitSide(page, "rider");
    await page.waitForTimeout(1100);
    await roll(page, TURN_ROLL);
    await page.waitForTimeout(1200);
    expect((await sideOf(page)).attr === "rider", "wrist ios denied: a roll does nothing");
    await page.evaluate(() => document.querySelector("[data-turn-edge]")?.click());
    expect((await waitSide(page, "human")) === "human", "wrist ios denied: the edge still turns");
    const asked = await page.evaluate(() => [window.__permissionAsked, localStorage.getItem("deception-world:cast-side-motion:v1")]);
    expect(asked[0] === 1 && asked[1] === "denied", "wrist ios denied: asked once and remembered", JSON.stringify(asked));
    await close(page);
    const again = await open(ctx, "/world", "wrist ios denied, next page");
    await toRing(again);
    await again.evaluate(() => document.querySelector("[data-turn-edge]")?.click());
    await waitSide(again, "rider");
    expect((await again.evaluate(() => window.__permissionAsked)) === 0, "wrist ios denied: never asked again");
    await close(again);
    await ctx.close();
  }
  // iOS granted.
  {
    const ctx = await context("p390", { permission: "granted" });
    const page = await open(ctx, "/world", "wrist ios granted");
    await toRing(page);
    await page.evaluate(() => document.querySelector("[data-turn-edge]")?.click());
    await waitSide(page, "rider");
    await page.waitForTimeout(1100);
    await roll(page, TURN_ROLL);
    expect((await waitSide(page, "human")) === "human", "wrist ios granted: a roll turns the cast");
    await close(page);
    await ctx.close();
  }
}

async function sectionDossierHuman() {
  const ctx = await context("p390");
  const page = await open(ctx, "/world", "dossier from the person side");
  await toRing(page);
  const vi = await page.evaluate(() => {
    const box = document.querySelector('.signal-array a.signal[href="/managers/reemu"]').getBoundingClientRect();
    return { x: box.x + box.width * 0.4, y: box.y + box.height / 2 };
  });
  await page.touchscreen.tap(vi.x, vi.y);
  await page.waitForFunction(() => location.pathname === "/managers/reemu", null, { timeout: 10000 });
  await hydrated(page);
  const part = await page.evaluate(() => document.querySelector(".dossier-orbit")?.getAttribute("data-part"));
  expect(part === "dossier-profile", "dossier from the person side: opens on 人物紹介 as before", part);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
  if (captureDir) await page.screenshot({ path: join(captureDir, "dossier-reemu-from-human-390.png") });
  await close(page);
  await ctx.close();
}

async function sectionRiderStart(route, scope) {
  // Opened on the rider side, the person faces were never laid out: on the
  // first turn back their halves must still carry the face's own crop and
  // grade (IV's 1.06, the ring's 1.025 and saturate/contrast).
  const ctx = await context("p390", { side: "rider" });
  const page = await open(ctx, route, `rider start ${route}`);
  if (scope === ".signal-array") await toRing(page);
  else await toCast(page);
  await holdTurn(page, 0);
  await page.waitForTimeout(150);
  const rows = await page.evaluate((sel) =>
    [...document.querySelectorAll(`${sel} [data-turn-card]`)].map((card) => {
      const holder = card.closest("li, .signal");
      const rest = holder.querySelector('[data-turn-rest="human"]') ?? holder.querySelector(":scope > img");
      const c = getComputedStyle(rest);
      const halves = [...holder.querySelectorAll(".is-base-l > .turn-art, .is-face-f > .turn-art")];
      const norm = (v) => (!v || v === "none" ? "" : v);
      return {
        key: card.getAttribute("data-turn-card"),
        ok: halves.length === 2 && halves.every((h) =>
          norm(h.style.transform) === norm(c.transform) &&
          norm(h.style.filter) === norm(c.filter) &&
          h.style.backgroundPosition === c.objectPosition &&
          h.style.backgroundImage.includes(rest.currentSrc)),
        want: [norm(c.transform), norm(c.filter), c.objectPosition],
        got: halves.map((h) => [h.style.transform, h.style.filter, h.style.backgroundPosition]),
      };
    }), scope);
  for (const row of rows) expect(row.ok, `rider start ${route} ${row.key}: the person halves carry the face's crop`, JSON.stringify(row));
  await resume(page);
  await waitSide(page, "human");
  await close(page);
  await ctx.close();
}

async function sectionDossier(profileName, side, key) {
  const ctx = await context(profileName, { side });
  const page = await open(ctx, "/world", `dossier ${key} ${side} ${profileName}`);
  await toRing(page);
  const point = await page.evaluate((k) => {
    const box = document.querySelector(`.signal-array a.signal[href="/managers/${k}"]`).getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }, key);
  if (PROFILES[profileName].phone && engine === "chromium") await page.touchscreen.tap(point.x, point.y);
  else await page.mouse.click(point.x, point.y);
  await page.waitForFunction((k) => location.pathname === `/managers/${k}`, key, { timeout: 10000 });
  await hydrated(page);
  await page.waitForTimeout(600);
  const state = await page.evaluate(() => ({
    part: document.querySelector(".dossier-orbit")?.getAttribute("data-part"),
    selected: document.querySelector('.dossier-orbit [aria-selected="true"]')?.id ?? null,
    art: document.querySelector(".dossier-orbit-art")?.getAttribute("src") ?? null,
  }));
  const want = side === "rider" ? "form-records" : "dossier-profile";
  expect(state.part === want && state.selected === `dossier-orbit-tab-${want}`, `dossier ${key} ${side} ${profileName}: opens on ${want}`, JSON.stringify(state));
  await noOverflow(page, `dossier ${key} ${side} ${profileName}`);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(500);
  if (captureDir) await page.screenshot({ path: join(captureDir, `dossier-${key}-from-${side}-${PROFILES[profileName].width}${engine === "webkit" ? "-webkit" : ""}.png`) });
  await close(page);
  await ctx.close();
}

/* ------------------------------------------------ review fixes (12-04) */

/** Behaviour review F1: a portrait tapped mid-turn opens its file on the side
    the cast lands on, and the stored side agrees (before and after reload). */
async function sectionMidTurn(profileName) {
  const ctx = await context(profileName);
  const page = await open(ctx, "/world", `mid-turn tap ${profileName}`);
  await toRing(page);
  await page.evaluate(() => document.querySelector("[data-turn-edge]")?.click());
  await page.waitForTimeout(350);
  const live = await page.evaluate(() => Boolean(document.querySelector("[data-turn-live]")));
  const point = await page.evaluate(() => {
    const box = document.querySelector('.signal-array a.signal[href="/managers/opus"]').getBoundingClientRect();
    return { x: box.x + box.width * 0.4, y: box.y + box.height * 0.45 };
  });
  if (PROFILES[profileName].phone && engine === "chromium") await page.touchscreen.tap(point.x, point.y);
  else await page.mouse.click(point.x, point.y);
  await page.waitForFunction(() => location.pathname === "/managers/opus", null, { timeout: 10000 }).catch(() => {});
  await hydrated(page);
  await page.waitForTimeout(800);
  const read = () =>
    page.evaluate((key) => ({
      path: location.pathname,
      part: document.querySelector(".dossier-orbit")?.getAttribute("data-part") ?? null,
      side: document.documentElement.getAttribute("data-side"),
      stored: localStorage.getItem(key),
    }), SIDE_KEY);
  const first = await read();
  const agrees = (state) =>
    state.path === "/managers/opus" &&
    (state.stored === "rider" ? state.side === "rider" && state.part === "form-records" : state.side === "human" && state.part === "dossier-profile");
  expect(live, `mid-turn tap ${profileName}: the tap came mid-turn`);
  expect(agrees(first), `mid-turn tap ${profileName}: the file opens on the stored side's part`, JSON.stringify(first));
  await page.reload({ waitUntil: "load" });
  await hydrated(page);
  await page.waitForTimeout(600);
  const again = await read();
  expect(agrees(again) && again.part === first.part, `mid-turn tap ${profileName}: a reload opens the same part`, JSON.stringify(again));
  await close(page);
  await ctx.close();
}

/** F1 on the EP cast (its group unregisters through a callback ref, not
    the ring's layout effect): リームー's card tapped mid-turn opens her file
    on the stored side's part. */
async function sectionMidTurnCast(profileName) {
  const ctx = await context(profileName);
  const page = await open(ctx, "/world/ep/01", `mid-turn cast tap ${profileName}`);
  await toCast(page);
  await page.evaluate(() => document.querySelector(".ep-cast [data-turn-edge]")?.click());
  await page.waitForTimeout(350);
  const live = await page.evaluate(() => Boolean(document.querySelector("[data-turn-live]")));
  const point = await page.evaluate(() => {
    const box = document.querySelector('.ep-cast a[href="/managers/reemu"]').getBoundingClientRect();
    return { x: box.x + box.width * 0.4, y: box.y + box.height * 0.4 };
  });
  if (PROFILES[profileName].phone && engine === "chromium") await page.touchscreen.tap(point.x, point.y);
  else await page.mouse.click(point.x, point.y);
  await page.waitForFunction(() => location.pathname === "/managers/reemu", null, { timeout: 10000 }).catch(() => {});
  await hydrated(page);
  await page.waitForTimeout(800);
  const state = await page.evaluate((key) => ({
    path: location.pathname,
    part: document.querySelector(".dossier-orbit")?.getAttribute("data-part") ?? null,
    side: document.documentElement.getAttribute("data-side"),
    stored: localStorage.getItem(key),
  }), SIDE_KEY);
  const agrees =
    state.path === "/managers/reemu" &&
    (state.stored === "rider" ? state.side === "rider" && state.part === "form-records" : state.side === "human" && state.part === "dossier-profile");
  expect(live, `mid-turn cast tap ${profileName}: the tap came mid-turn`);
  expect(agrees, `mid-turn cast tap ${profileName}: the file opens on the stored side's part`, JSON.stringify(state));
  await close(page);
  await ctx.close();
}

/** Behaviour review F4: on the economy tier a sideways drag on an edge swaps
    the cast (a plain swap, nothing animates). */
async function sectionEconomyDrag() {
  const ctx = await context("p390", { economy: true });
  const page = await open(ctx, "/world", "economy drag p390");
  await toRing(page);
  const edge = await edgeBox(page, 0);
  const before = await page.evaluate(() => window.__turnAnimates);
  const cdp = engine === "chromium" ? await ctx.newCDPSession(page) : null;
  if (cdp) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: edge.x, y: edge.y }] });
    for (let step = 1; step <= 8; step += 1) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: edge.x - step * 18, y: edge.y + step * 0.4 }] });
      await page.waitForTimeout(30);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }
  await page.waitForTimeout(400);
  const after = await page.evaluate(() => [document.documentElement.getAttribute("data-side"), window.__turnAnimates, Boolean(document.querySelector("[data-turn-live]"))]);
  expect(after[0] === "rider" && after[1] === before && !after[2], "economy drag p390: a sideways drag swaps the cast, nothing animates", JSON.stringify(after));
  await close(page);
  await ctx.close();
}

/** Code review 1: a press on an edge whose release falls outside the group
    leaves nothing behind; a pointer moving over the cast with no button
    turns nothing, and the next press works. Behaviour review F5: on a
    desktop the drag follows the pointer at the card's own scale. */
async function sectionDesktopPointer() {
  const ctx = await context("d1440");
  const page = await open(ctx, "/world/ep/01", "desktop pointer d1440");
  await toCast(page);
  const edge = await page.evaluate(() => {
    const box = document.querySelector(".ep-cast [data-turn-edge]").getBoundingClientRect();
    const card = document.querySelector(".ep-cast li").getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2, cardLeft: card.left, cardWidth: card.width };
  });
  await page.mouse.move(edge.x, edge.y);
  await page.mouse.down();
  await page.mouse.move(1430, edge.y - 300, { steps: 1 });
  await page.mouse.up();
  await page.mouse.move(edge.cardLeft + 10, edge.y, { steps: 1 });
  for (let step = 1; step <= 6; step += 1) {
    await page.mouse.move(edge.cardLeft + 10 + step * 30, edge.y, { steps: 1 });
    await page.waitForTimeout(30);
  }
  await page.waitForTimeout(300);
  const stale = await page.evaluate(() => [document.documentElement.getAttribute("data-side"), Boolean(document.querySelector("[data-turn-live]"))]);
  expect(stale[0] === "human" && !stale[1], "desktop pointer d1440: a release outside the cast leaves no drag behind", JSON.stringify(stale));
  // The next drag: one card's width leftwards lifts the first card past
  // upright (the reach is two cards, not a third of the screen).
  await page.mouse.move(edge.x, edge.y);
  await page.mouse.down();
  for (let step = 1; step <= 8; step += 1) {
    await page.mouse.move(edge.x - (edge.cardWidth * step) / 8, edge.y, { steps: 1 });
    await page.waitForTimeout(30);
  }
  const angle = (await leafAngles(page, ".ep-cast"))[0];
  await page.mouse.up();
  const side = await waitSide(page, "rider");
  expect(angle >= 90, `desktop pointer d1440: a drag of one card's width lifts the page past upright (card ${Math.round(edge.cardWidth)} px)`, `angle ${angle}`);
  expect(side === "rider", "desktop pointer d1440: and released there it turns the cast", String(side));
  await close(page);
  await ctx.close();
}

/** Code review 2: on the rider side Back to the file's first entry returns
    to 変身記録, the part it opened on. */
async function sectionDossierBack() {
  const ctx = await context("p390", { side: "rider" });
  const page = await open(ctx, "/managers/reemu", "dossier back p390 rider");
  await page.waitForTimeout(500);
  const part = () => page.evaluate(() => document.querySelector(".dossier-orbit")?.getAttribute("data-part") ?? null);
  const opened = await part();
  const other = await page.evaluate(() =>
    [...document.querySelectorAll('.dossier-orbit [role="tab"]')]
      .map((tab) => tab.id.replace("dossier-orbit-tab-", ""))
      .find((id) => id !== "form-records" && id !== "dossier-profile" && document.getElementById(id)),
  );
  await page.evaluate((id) => (location.hash = `#${id}`), other);
  await page.waitForTimeout(700);
  const moved = await part();
  await page.evaluate(() => history.back());
  await page.waitForTimeout(900);
  const back = await part();
  expect(opened === "form-records" && moved === other && back === "form-records", "dossier back p390 rider: Back to the first entry shows 変身記録 again", JSON.stringify({ opened, other, moved, back }));
  await close(page);
  await ctx.close();
}

/** Behaviour review F6: the two names never show over each other. */
async function sectionNames() {
  const ctx = await context("p390");
  const page = await open(ctx, "/world", "names p390");
  await toRing(page);
  const worst = await page.evaluate(async () => {
    const cards = [...document.querySelectorAll(".signal-array > .signal:has(> .turn-face)")].map((signal) => [
      signal.querySelector(":scope > b:not(.turn-name)"),
      signal.querySelector(":scope > b.turn-name"),
    ]);
    document.querySelector("[data-turn-edge]")?.click();
    let max = 0;
    let frames = 0;
    const end = performance.now() + 1600;
    await new Promise((resolve) => {
      const tick = () => {
        frames += 1;
        for (const [a, b] of cards) {
          const both = Math.min(Number(getComputedStyle(a).opacity), Number(getComputedStyle(b).opacity));
          if (getComputedStyle(a).visibility !== "hidden" && getComputedStyle(b).visibility !== "hidden" && both > max) max = both;
        }
        if (performance.now() < end) requestAnimationFrame(tick);
        else resolve();
      };
      requestAnimationFrame(tick);
    });
    return { max, frames };
  });
  expect(worst.max <= 0.02 && worst.frames > 20, "names p390: the person's and the rider's names never show together mid-turn", JSON.stringify(worst));
  await waitSide(page, "rider");
  await close(page);
  await ctx.close();
}

/** Behaviour review F2: the rider side's gold rim on II to VI, none at rest
    on the person side, none on ゼウス. */
async function sectionRim() {
  for (const side of ["human", "rider"]) {
    const ctx = await context("p390", { side });
    const page = await open(ctx, "/world", `rim ${side} p390`);
    await toRing(page);
    const rims = await page.evaluate(() => ({
      zeus: document.querySelector('.signal-array > .signal[href="/managers/zeus"] .turn-rim, .signal-array > .signal:first-child .turn-rim') !== null,
      opacity: [...document.querySelectorAll(".signal-array > .signal > .turn-rim")].map((rim) => getComputedStyle(rim).opacity),
    }));
    const want = side === "rider" ? "1" : "0";
    expect(!rims.zeus && rims.opacity.length === 5 && rims.opacity.every((o) => o === want), `rim ${side} p390: II to VI ${side === "rider" ? "gold" : "glass"}, ゼウス glass`, JSON.stringify(rims));
    await close(page);
    await ctx.close();
  }
}

/** Behaviour review F3 and F3b: the phone copy keeps the approved picture's
    phrase lines in both engines, and at 320-360 px II's name sits between
    the copy's first two lines, not on either's line. */
async function sectionCopy(profileName) {
  const ctx = await context(profileName);
  const page = await open(ctx, "/world", `copy ${profileName}`);
  await toRing(page);
  const state = await page.evaluate(() => {
    const p = document.querySelector("#manager-archive > .threat-copy > p");
    const range = document.createRange();
    const lines = [];
    let top = null;
    const walk = (node) => {
      for (const child of node.childNodes) {
        if (child.nodeType !== 3) {
          walk(child);
          continue;
        }
        for (let i = 0; i < child.length; i += 1) {
          range.setStart(child, i);
          range.setEnd(child, i + 1);
          const box = range.getBoundingClientRect();
          if (top === null || Math.abs(box.top - top) > 3) lines.push({ text: "", centre: (box.top + box.bottom) / 2 });
          top = box.top;
          lines.at(-1).text += child.data[i];
        }
      }
    };
    walk(p);
    const name = document.querySelectorAll(".signal-array > .signal")[1].querySelector(":scope > b:not(.turn-name)");
    range.selectNodeContents(name);
    const box = range.getBoundingClientRect();
    return { lines, nameCentre: (box.top + box.bottom) / 2, overflow: p.scrollWidth > p.clientWidth };
  });
  const width = PROFILES[profileName].width;
  const expected =
    width <= 360
      ? ["最上位管理人、", "六詠。六つの", "個体記録を", "照合できます。"]
      : ["最上位管理人、六詠。", "六つの個体記録を", "照合できます。"];
  const lines = state.lines.map((line) => line.text);
  expect(JSON.stringify(lines) === JSON.stringify(expected) && !state.overflow, `copy ${profileName}: the approved phrase lines`, lines.join(" / "));
  if (width <= 360) {
    const nearest = Math.min(...state.lines.map((line) => Math.abs(line.centre - state.nameCentre)));
    expect(nearest >= 5, `copy ${profileName}: II's name sits between two lines of the copy`, `nearest ${nearest.toFixed(1)} px`);
  }
  await close(page);
  await ctx.close();
}

async function sectionPerf() {
  // A turn under a 4x slower CPU: no long task over 50 ms. Any click on the
  // site wakes phrase-fit's full re-measure 180 ms later (a long task of its
  // own, at baseline too), so the measured turn is started by the wrist
  // (synthetic devicemotion) once an edge has armed it.
  const ctx = await context("p390");
  const page = await open(ctx, "/world", "perf p390 (4x CPU)");
  await toRing(page);
  await page.evaluate(() => document.querySelector("[data-turn-edge]")?.click());
  await waitSide(page, "rider");
  await page.waitForTimeout(2000);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.evaluate(() => {
    window.__longTasks = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) window.__longTasks.push(Math.round(entry.duration));
    }).observe({ type: "longtask" });
  });
  await page.waitForTimeout(600);
  await page.evaluate(() => (window.__longTasks = []));
  await roll(page, TURN_ROLL);
  await waitSide(page, "human", 6000);
  await page.waitForTimeout(300);
  const tasks = await page.evaluate(() => window.__longTasks);
  const side = (await sideOf(page)).attr;
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  expect(side === "human", "perf p390: the turn ran (wrist, 4x CPU)");
  expect(tasks.every((t) => t <= 50), "perf p390: no long task over 50 ms during a turn at 4x CPU", tasks.join(","));
  await close(page);
  await ctx.close();
}

async function sectionCrop(profileName) {
  // The halves keep their round crop mid-turn (WebKit flattens preserve-3d
  // under clipping; the layer uses none).
  const ctx = await context(profileName);
  const page = await open(ctx, "/world", `crop ${profileName}`);
  await toRing(page);
  const boxes = await page.evaluate(() =>
    [...document.querySelectorAll(".signal-array .turn-face")].map((face) => {
      const b = face.getBoundingClientRect();
      return { x: b.x, y: b.y, w: b.width };
    }),
  );
  const points = (b) => {
    const r = b.w / 2;
    const cx = b.x + r;
    const cy = b.y + r;
    // Square corners outside the disc, and just above the lifted leaf.
    return [
      [cx + r * 0.9, cy - r * 0.9],
      [cx + r * 0.9, cy + r * 0.9],
      [cx - r * 0.9, cy - r * 0.9],
      [cx - r * 0.9, cy + r * 0.9],
      [cx + r * 0.45, cy - r * 1.12],
    ];
  };
  const dpr = PROFILES[profileName].phone ? 2 : 1;
  const sample = async (buffer, [x, y]) => stats(buffer, { left: Math.round(x * dpr) - 2, top: Math.round(y * dpr) - 2, width: 4, height: 4 });
  const rest = await page.screenshot({ animations: "allow" });
  await holdTurn(page, 0);
  await seekAngle(page, ".signal-array", 2, 60, true);
  await page.waitForTimeout(200);
  const mid = await page.screenshot({ animations: "allow" });
  if (captureDir) await shot(page, "#manager-archive", `ring-mid60-${PROFILES[profileName].width}${engine === "webkit" ? "-webkit" : ""}`);
  let worst = 0;
  for (const b of boxes.slice(0, 5)) {
    for (const p of points(b)) {
      const [a, c] = await Promise.all([sample(rest, p), sample(mid, p)]);
      worst = Math.max(worst, Math.abs(a.luma - c.luma));
    }
  }
  expect(worst < 0.08, `crop ${profileName} (${engine}): the halves keep their round crop mid-turn`, `worst ${worst.toFixed(3)}`);
  await resume(page);
  await waitSide(page, "rider");
  await close(page);
  await ctx.close();
}

/* ---------------------------------------------------------------- run */

/**
 * The site's picture-comment marks (main, 2026-12-03) on the ring. A turn
 * edge is the picture's own rim: every person's picture keeps its mark, as on
 * main (found at integration: at 1440 the edge of IV reached the centre of
 * レジャス's mark, which never showed), a tap on the mark lands on the mark,
 * and the rim above it still turns. The rider side shows no turned person's
 * mark, and turned back they return. The phone ring's pictures sit at the
 * size where marks begin (レジャス alone crossed it at 390): `marked` false
 * expects none there, on either side.
 */
async function sectionMarks(profileName, marked) {
  const ctx = await context(profileName);
  const page = await open(ctx, "/world", `marks ${profileName}`);
  await toRing(page);
  const CARDS = "#manager-archive .signal-array > .signal";
  // One card at a time, brought to the middle of the screen: the marks sit
  // only on pictures that are on screen.
  const read = async () => {
    const count = await page.evaluate((sel) => document.querySelectorAll(sel).length, CARDS);
    const rows = [];
    for (let index = 0; index < count; index += 1) {
      await page.evaluate(
        ([sel, i]) =>
          document
            .querySelectorAll(sel)
            [i].scrollIntoView({ block: "center", behavior: "instant" }),
        [CARDS, index],
      );
      await page.waitForTimeout(650);
      rows.push(
        await page.evaluate(
          ([sel, i]) => {
            const card = document.querySelectorAll(sel)[i];
            const picture = card.querySelector(":scope > img");
            const name = picture?.alt.slice(0, 5) ?? "";
            const mark = [...document.querySelectorAll(".discussion-floating-mark")].find(
              (button) => button.getAttribute("aria-label") === `${picture?.alt}のコメントを開く`,
            );
            if (!mark || mark.hidden) return { name, shown: false, known: Boolean(mark) };
            const m = mark.getBoundingClientRect();
            const on = (x, y) => {
              const top = document.elementFromPoint(x, y);
              return mark.contains(top)
                ? "mark"
                : top?.closest("[data-turn-edge]")
                  ? "edge"
                  : "other";
            };
            const taps = [
              on(m.left + 22, m.top + 22),
              on(m.left + 5, m.top + 22),
              on(m.right - 5, m.top + 22),
              on(m.left + 22, m.top + 5),
              on(m.left + 22, m.bottom - 5),
            ];
            // This card's edge: the strip beside its picture, read a quarter
            // of the way down, clear of the mark at the picture's foot.
            const box = picture.getBoundingClientRect();
            const edge = [...document.querySelectorAll("#manager-archive [data-turn-edge]")]
              .map((strip) => strip.getBoundingClientRect())
              .find(
                (strip) =>
                  strip.top < box.bottom &&
                  strip.bottom > box.top &&
                  strip.left < box.right + 30 &&
                  strip.right > box.left - 30,
              );
            return {
              name,
              shown: true,
              known: true,
              taps: taps.every((hit) => hit === "mark") ? "mark" : taps.join(","),
              rim: edge ? on(edge.left + edge.width / 2, edge.top + edge.height / 4) : null,
            };
          },
          [CARDS, index],
        ),
      );
    }
    return rows;
  };
  const names = (rows) => rows.map((row) => `${row.name}${row.shown ? "+" : "-"}`).join(" ");
  const turn = async (side) => {
    await toRing(page);
    await page.evaluate(() => document.querySelector("#manager-archive [data-turn-edge]")?.click());
    return waitSide(page, side, 8000);
  };
  const label = `marks ${profileName}`;
  const human = await read();
  expect(
    human.length === 6 && human.every((row) => row.known),
    `${label}: six ring pictures, each with a thread`,
    names(human),
  );
  if (marked) {
    expect(
      human.every((row) => row.shown),
      `${label}: every person's picture carries its mark, as on main`,
      names(human),
    );
    expect(
      human.every((row) => !row.shown || row.taps === "mark"),
      `${label}: a tap on a mark lands on the mark`,
      human.map((row) => `${row.name}:${row.taps}`).join(" "),
    );
    const rims = human.filter((row) => row.shown && row.rim !== null);
    expect(
      rims.length === 5 && rims.every((row) => row.rim === "edge"),
      `${label}: the rim above a mark still turns (II to VI)`,
      human.map((row) => `${row.name}:${row.rim}`).join(" "),
    );
  } else {
    expect(
      human.every((row) => !row.shown),
      `${label}: no mark on the phone ring`,
      names(human),
    );
  }
  expect((await turn("rider")) === "rider", `${label}: turned to the rider side`);
  const rider = await read();
  expect(
    rider.slice(1).every((row) => !row.shown) && rider[0]?.shown === Boolean(marked),
    `${label}: rider side, no turned person's mark${marked ? " (ゼウス keeps his)" : ""}`,
    names(rider),
  );
  expect((await turn("human")) === "human", `${label}: turned back`);
  const again = await read();
  expect(
    names(again) === names(human),
    `${label}: turned back, the marks as before`,
    `${names(again)} vs ${names(human)}`,
  );
  await noOverflow(page, label);
  await close(page);
  await ctx.close();
}

/* ------------------------------------------------ the ring's lit track */
/* Owner (2026-12-03): 「案３と案５を実装して」 (案５; the approved picture is the
   prototype's ring-rider.png): on the rider side the 六詠 ring's own track
   is lit, and a turn lights it from I as each portrait stands up. */
const RING = "#manager-archive .manager-archive-panel.is-managers .signal-array";

/** The lit track as laid out (page px): the ring's own track box, each
    stretch's box, opacity, ellipse and gradient ends, and where the
    portraits, their seals and their name plates are. */
const trackLayout = (page) =>
  page.evaluate((sel) => {
    const array = document.querySelector(sel);
    const rect = (el) => {
      const b = el.getBoundingClientRect();
      return { x: b.x, y: b.y, w: b.width, h: b.height };
    };
    const a = rect(array);
    const before = getComputedStyle(array, "::before");
    const holder = array.querySelector(":scope > .turn-track");
    const part = (el, name) => parseFloat(el.getAttribute(name)) / 100;
    const shown = (el) => getComputedStyle(el).visibility !== "hidden" && Number(getComputedStyle(el).opacity) > 0;
    return {
      array: a,
      isolation: getComputedStyle(array).isolation,
      track: {
        x: a.x + parseFloat(before.left),
        y: a.y + parseFloat(before.top),
        w: parseFloat(before.width),
        h: parseFloat(before.height),
        line: parseFloat(before.borderTopWidth),
        z: before.zIndex,
      },
      order: [...array.children].map((child) => child.className.split(" ")[0]),
      holder: holder
        ? { z: getComputedStyle(holder).zIndex, hidden: holder.getAttribute("aria-hidden"), text: holder.textContent, events: getComputedStyle(holder).pointerEvents }
        : null,
      segments: [...(holder?.children ?? [])].map((seg) => {
        const svg = seg.querySelector("svg");
        const s = rect(svg);
        const ellipses = [...svg.querySelectorAll("ellipse")];
        const gradient = svg.querySelector("linearGradient");
        return {
          card: seg.getAttribute("data-turn-seg"),
          opacity: getComputedStyle(seg).opacity,
          filter: getComputedStyle(seg).filter,
          box: rect(seg),
          cx: s.x + part(ellipses[0], "cx") * s.w,
          cy: s.y + part(ellipses[0], "cy") * s.h,
          rx: part(ellipses[0], "rx") * s.w,
          ry: part(ellipses[0], "ry") * s.h,
          x1: s.x + part(gradient, "x1") * s.w,
          y1: s.y + part(gradient, "y1") * s.h,
          x2: s.x + part(gradient, "x2") * s.w,
          y2: s.y + part(gradient, "y2") * s.h,
          painted: ellipses.length === 4 && ellipses.every((e) => getComputedStyle(e).stroke.includes(`#${gradient.id}`) && getComputedStyle(e).fill === "none"),
          widest: Math.max(...ellipses.map((e) => parseFloat(getComputedStyle(e).strokeWidth))),
          // The room round the arc on each side of the stretch's box
          // (top, right, bottom, left).
          pads: [s.y - rect(seg).y, rect(seg).x + rect(seg).w - s.x - s.w, rect(seg).y + rect(seg).h - s.y - s.h, s.x - rect(seg).x].map((v) => Math.round(v * 100) / 100),
        };
      }),
      ids: [...array.querySelectorAll(".turn-track linearGradient")].map((g) => g.id),
      portraits: [...array.querySelectorAll(":scope > .signal")].map(rect),
      seals: [...array.querySelectorAll(":scope > .signal > span")].filter(shown).map(rect),
      plates: [...array.querySelectorAll(":scope > .signal > b")].filter(shown).map(rect),
    };
  }, RING);

/** A capture as raw pixels. */
async function raw(buffer) {
  const { data, info } = await sharp(buffer).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

/** The pixels of two captures of one region that differ (any channel by
    more than `limit` of 255), as [x, y, by how much] triples; null if the
    sizes differ. */
async function changedPixels(a, b, limit = 8) {
  const [p, q] = await Promise.all([raw(a), raw(b)]);
  if (p.width !== q.width || p.height !== q.height) return null;
  const out = [];
  for (let i = 0, n = 0; i < p.data.length; i += 3, n += 1) {
    const by = Math.max(Math.abs(p.data[i] - q.data[i]), Math.abs(p.data[i + 1] - q.data[i + 1]), Math.abs(p.data[i + 2] - q.data[i + 2]));
    if (by > limit) out.push([n % p.width, Math.floor(n / p.width), by]);
  }
  return out;
}

const still = (page, selector) => page.locator(selector).screenshot({ animations: "disabled" });

async function sectionArcRest(profileName, side) {
  const label = `arc rest ${side} ${profileName}`;
  const ctx = await context(profileName, { side });
  const page = await open(ctx, "/world", label);
  await toRing(page);
  const layout = await trackLayout(page);
  const { track, segments } = layout;
  expect(layout.order.join() === "signal,signal,signal,signal,signal,signal,turn-track,turn-edges", `${label}: the track comes after the six portraits, before the edges`, layout.order.join());
  expect(layout.holder?.hidden === "true" && layout.holder.text === "" && layout.holder.events === "none", `${label}: no text, hidden from assistive technology, takes no pointer`, JSON.stringify(layout.holder));
  expect(layout.isolation === "isolate" && track.z === "-2" && layout.holder?.z === "-1", `${label}: the ring keeps the line (-2) and the arcs (-1) below its portraits`, `${layout.isolation} ${track.z} ${layout.holder?.z}`);
  expect(segments.length === 6 && new Set(layout.ids).size === 6, `${label}: six stretches, each with a gradient of its own`, `${segments.length} / ${layout.ids.join(" ")}`);
  expect(segments.map((seg) => seg.card).join() === "rex-loi,shuza,lejas,opus,reemu,reemu", `${label}: each stretch follows the portrait at its far end`, segments.map((seg) => seg.card).join());
  const wanted = side === "rider" ? "1" : "0";
  expect(segments.every((seg) => seg.opacity === wanted), `${label}: ${side === "rider" ? "all six lit" : "none lit"}`, segments.map((seg) => seg.opacity).join());
  expect(segments.every((seg) => seg.painted && seg.filter === "none"), `${label}: four strokes in the gradient, no fill, no filter`);
  // On the track's own line: the ring's ellipse, half the line inside its
  // box (the line is 1 to 1.5 px wide by the screen's density).
  const centre = { x: track.x + track.w / 2, y: track.y + track.h / 2 };
  const off = segments.map((seg) =>
    Math.max(
      Math.abs(seg.cx - centre.x),
      Math.abs(seg.cy - centre.y),
      Math.abs(seg.rx - (track.w / 2 - 0.75)),
      Math.abs(seg.ry - (track.h / 2 - 0.75)),
    ),
  );
  expect(Math.max(...off) < 0.3, `${label}: every arc lies on the track's line`, off.map((v) => v.toFixed(2)).join(" "));
  expect(track.line >= 1 && track.line <= 1.5, `${label}: the track's line is as it was`, `${track.line}px`);
  // One gradient: every stretch's runs between the track's corners.
  const ends = segments.map((seg) =>
    Math.max(Math.abs(seg.x1 - track.x), Math.abs(seg.y1 - track.y), Math.abs(seg.x2 - (track.x + track.w)), Math.abs(seg.y2 - (track.y + track.h))),
  );
  expect(Math.max(...ends) < 1.2, `${label}: the six arcs share one gradient`, ends.map((v) => v.toFixed(2)).join(" "));
  // A stretch's box is the size of its own arc and glow, not of the ring:
  // while the six fade they hold about a tenth of six ring-sized layers.
  const ringArea = track.w * track.h;
  const areas = segments.map((seg) => (seg.box.w * seg.box.h) / ringArea);
  expect(Math.max(...areas) < 0.2 && areas.reduce((sum, v) => sum + v, 0) < 0.85, `${label}: the stretches' boxes are their arcs' size`, areas.map((v) => v.toFixed(3)).join(" "));
  // Room for the glow on the two sides the arc runs along; none on the two
  // where the stretch meets a neighbour.
  expect(
    segments.every((seg) => seg.pads.filter((pad) => pad === 0).length === 2 && seg.pads.every((pad) => pad === 0 || seg.widest / 2 + 1 <= pad)),
    `${label}: the glow fits inside its stretch's box, which ends at its two joints`,
    segments.map((seg) => `${seg.widest}/${seg.pads.join(",")}`).join(" "),
  );

  // Painted under the portraits, their seals and their name plates: hiding
  // the track changes no pixel of a portrait, and inside a seal or a plate
  // nothing by more than a plate lets through (a name's plate is the
  // panel's ground at 0.94, so the line under it shows at 6%, as the plain
  // track does; an arc painted over one would change it by 100 and more).
  // On the rider side it changes the picture along the track.
  const scale = PROFILES[profileName].phone ? 2 : 1;
  const withTrack = await still(page, RING);
  const hide = await page.addStyleTag({ content: ".turn-track { visibility: hidden !important; }" });
  const without = await still(page, RING);
  await hide.evaluate((node) => node.remove());
  const changed = await changedPixels(withTrack, without);
  const strong = await changedPixels(withTrack, without, 40);
  if (!changed || !strong) {
    fail(`${label}: two captures of the ring have one size`);
  } else {
    const at = (rect) => ({ x: (rect.x - layout.array.x) * scale, y: (rect.y - layout.array.y) * scale, w: rect.w * scale, h: rect.h * scale });
    const disc = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2, r: b.w / 2 - 2 });
    const within = (list, discs) => list.filter(([x, y]) => discs.some((d) => (x - d.x) ** 2 + (y - d.y) ** 2 < d.r ** 2)).length;
    // A plate's ends are round (14 px): its middle, clear of them.
    const plates = layout.plates.map(at).map((b) => ({ x0: b.x + 14 * scale, x1: b.x + b.w - 14 * scale, y0: b.y + 2, y1: b.y + b.h - 2 }));
    const onPortrait = within(changed, layout.portraits.map(at).map(disc));
    const onSeal = within(strong, layout.seals.map(at).map(disc));
    const onPlate = strong.filter(([x, y]) => plates.some((b) => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1)).length;
    expect(onPortrait === 0 && onSeal === 0 && onPlate === 0, `${label}: the track never paints over a portrait, a seal or a name plate`, `${onPortrait} / ${onSeal} / ${onPlate} px`);
    if (side === "rider") expect(changed.length > 300 * scale, `${label}: the lit track shows between the portraits`, `${changed.length} px`);
    else expect(changed.length === 0, `${label}: on the person side the track paints nothing`, `${changed.length} px`);
  }
  await noOverflow(page, label);
  if (side === "rider") await shot(page, "#manager-archive", `arc-rider-${profileName}`);
  await close(page);
  await ctx.close();
}

/** One step of a held turn: the five leaves' angles and the six stretches'
    opacity. */
const arcSample = async (page, time) => {
  await seek(page, time);
  const angles = await leafAngles(page, ".signal-array");
  const lit = await page.evaluate(() => [...document.querySelectorAll(".turn-track-seg")].map((seg) => Number(getComputedStyle(seg).opacity)));
  return { time, angles, lit };
};

async function sectionArcTurn(profileName) {
  const label = `arc turn ${profileName}`;
  const ctx = await context(profileName);
  const page = await open(ctx, "/world", label);
  await toRing(page);
  for (const to of ["rider", "human"]) {
    await holdTurn(page, 0);
    const timing = await page.evaluate(() => {
      const own = (el) => document.getAnimations().find((a) => !(a instanceof CSSAnimation) && !(a instanceof CSSTransition) && a.effect?.target === el);
      const read = (a) => {
        const t = a.effect.getTiming();
        return [t.delay, t.endDelay, t.duration, t.easing, t.direction, t.fill].join("|");
      };
      return {
        total: Math.max(...document.getAnimations().filter((a) => !(a instanceof CSSAnimation) && !(a instanceof CSSTransition) && a.effect?.target?.closest?.("[data-turn-live], .turn-track-seg")).map((a) => a.effect.getComputedTiming().endTime)),
        segments: [...document.querySelectorAll(".turn-track-seg")].map((seg) => {
          const a = own(seg);
          const leaf = document.querySelector(`.signal-array [data-turn-card="${seg.dataset.turnSeg}"]`)?.closest(".signal")?.querySelector(".turn-leaf");
          const b = leaf ? own(leaf) : null;
          return {
            props: a ? [...new Set(a.effect.getKeyframes().flatMap((k) => Object.keys(k).filter((p) => !["offset", "easing", "composite", "computedOffset"].includes(p))))].join() : "none",
            same: Boolean(a && b && read(a) === read(b)),
          };
        }),
      };
    });
    expect(timing.segments.length === 6 && timing.segments.every((seg) => seg.props === "opacity"), `${label} → ${to}: the six stretches animate opacity only`, timing.segments.map((seg) => seg.props).join(" "));
    expect(timing.segments.every((seg) => seg.same), `${label} → ${to}: each stretch keeps its portrait's time`);
    const samples = [];
    for (let time = 0; time <= timing.total + 1; time += 20) samples.push(await arcSample(page, time));
    const first = samples[0];
    const last = samples.at(-1);
    const from = to === "rider" ? 0 : 1;
    expect(first.lit.every((v) => v === from) && last.lit.every((v) => v === 1 - from), `${label} → ${to}: from ${from ? "all lit" : "none lit"} to ${from ? "none" : "all"}`, `${first.lit.join()} → ${last.lit.join()}`);
    // A stretch is dark whenever its portrait stands short of upright (the
    // person's side of 90°), on the way there and on the way back.
    const early = samples.filter((sample) => sample.lit.some((v, k) => v > 0 && sample.angles[Math.min(k, 4)] < 90));
    expect(early.length === 0, `${label} → ${to}: no stretch is lit while its portrait is short of upright`, JSON.stringify(early[0] ?? null));
    const steady = samples.every((sample, i) => i === 0 || sample.lit.every((v, k) => (to === "rider" ? v >= samples[i - 1].lit[k] : v <= samples[i - 1].lit[k])));
    expect(steady, `${label} → ${to}: each stretch changes once, one way`);
    // From I round the ring: I → II first, V → VI and VI → I together last.
    const half = [0, 1, 2, 3, 4, 5].map((k) => samples.find((sample) => (to === "rider" ? sample.lit[k] >= 0.5 : sample.lit[k] < 0.5))?.time ?? -1);
    expect(half.every((time) => time >= 0) && half[0] < half[1] && half[1] < half[2] && half[2] < half[3] && half[3] < half[4] && half[4] === half[5], `${label} → ${to}: the stretches change in order from I`, half.join(" "));
    if (to === "rider") {
      await seek(page, half[2] + 10);
      await page.waitForTimeout(150);
      await shot(page, "#manager-archive", `arc-turn-${profileName}`);
    }
    await resume(page);
    expect((await waitSide(page, to)) === to, `${label} → ${to}: the side changes`);
    const rest = await page.evaluate(() => [...document.querySelectorAll(".turn-track-seg")].map((seg) => getComputedStyle(seg).opacity));
    expect(rest.every((v) => v === (to === "rider" ? "1" : "0")) && (await turnAnimations(page)) === 0, `${label} → ${to}: at rest the side's track, no animation left`, rest.join());
    await page.waitForTimeout(1100);
  }
  await close(page);
  await ctx.close();
}

/** A ring half off the screen: a stretch whose portrait is not in the turn
    is not animated, and shows the side's state at the end like the rest. */
async function sectionArcPartial() {
  const label = "arc partial d1440";
  const ctx = await context("d1440");
  const page = await open(ctx, "/world", label);
  await toRing(page);
  await page.evaluate((sel) => {
    const array = document.querySelector(sel);
    const third = array.querySelectorAll(":scope > .signal")[2].getBoundingClientRect();
    // III, IV and V below the screen's bottom edge; I, II and VI on screen.
    window.scrollBy({ top: third.top - innerHeight - 12, behavior: "instant" });
  }, RING);
  await page.waitForTimeout(700);
  await page.evaluate(() => document.querySelector("[data-turn-edge]")?.click());
  const live = await page.waitForFunction(() => document.querySelector("[data-turn-live]"), null, { timeout: 2500 }).then(() => true, () => false);
  const state = await page.evaluate(() => ({
    cards: document.querySelectorAll(".signal-array > .signal[data-turn-live]").length,
    moving: [...document.querySelectorAll(".turn-track-seg")].map((seg) => document.getAnimations().some((a) => a.effect?.target === seg)),
  }));
  expect(live && state.cards === 2 && state.moving.join() === "true,false,false,false,true,true", `${label}: only the stretches of the portraits on screen (II, VI) move`, JSON.stringify(state));
  expect((await waitSide(page, "rider")) === "rider", `${label}: the side changes`);
  const rest = await page.evaluate(() => [...document.querySelectorAll(".turn-track-seg")].map((seg) => getComputedStyle(seg).opacity));
  expect(rest.every((v) => v === "1") && (await turnAnimations(page)) === 0, `${label}: all six lit at the end, no animation left`, rest.join());
  await close(page);
  await ctx.close();
}

/** The track bare (no portrait, no words over it). Two neighbours end on
    one line through their joint; lit one at a time, no pixel is lit by two
    stretches and none of the whole track is left out; each reaches both of
    its joints; and with all six lit a joint is no brighter than the track on
    either side of it (two stretches showing at once would be: the glow
    doubles). */
async function sectionArcJoints(profileName) {
  const label = `arc joints ${profileName}`;
  const ctx = await context(profileName, { side: "rider" });
  const page = await open(ctx, "/world", label);
  await toRing(page);
  await page.addStyleTag({ content: `${RING} > .signal, ${RING} > .signal *, #manager-archive .threat-copy { visibility: hidden !important; }` });
  const layout = await trackLayout(page);
  const scale = PROFILES[profileName].phone ? 2 : 1;
  const centre = { x: (layout.track.x + layout.track.w / 2 - layout.array.x) * scale, y: (layout.track.y + layout.track.h / 2 - layout.array.y) * scale };
  const radius = { x: (layout.track.w / 2) * scale, y: (layout.track.h / 2) * scale };
  const joint = (k) => ({ x: centre.x + radius.x * Math.sin((k * Math.PI) / 3), y: centre.y - radius.y * Math.cos((k * Math.PI) / 3) });

  // Layout: where each stretch's box ends on the side it shares, in page px.
  const { edges, holder } = await page.evaluate((sel) => {
    const own = document.querySelector(`${sel} > .turn-track`).getBoundingClientRect();
    return {
      holder: { x: own.x, y: own.y, w: own.width, h: own.height },
      edges: [...document.querySelectorAll(`${sel} .turn-track-seg`)].map((seg) => {
        const box = seg.getBoundingClientRect();
        return {
          at: { top: box.top, right: box.right, bottom: box.bottom, left: box.left },
          meets: ["top", "right", "bottom", "left"].filter((side) => seg.style.getPropertyValue(`--turn-track-pad-${side}`) === "0px"),
        };
      }),
    };
  }, RING);
  expect(edges.map((edge) => [...edge.meets].sort().join("+")).join() === "bottom+left,bottom+top,left+top,right+top,bottom+top,bottom+right", `${label}: each stretch has no pad on the two sides where it meets a neighbour`, edges.map((edge) => edge.meets.join("+")).join());
  // Joint k lies between stretch k - 1 and stretch k: I and IV part them left
  // and right of the track's middle, the other four above and below.
  const parted = Array.from({ length: 6 }, (_, k) => {
    const before = edges[(k + 5) % 6].at;
    const after = edges[k].at;
    const place = { x: holder.x + holder.w / 2 + (holder.w / 2) * Math.sin((k * Math.PI) / 3), y: holder.y + holder.h / 2 - (holder.h / 2) * Math.cos((k * Math.PI) / 3) };
    if (k === 0) return [before.right, after.left, place.x];
    if (k === 3) return [before.left, after.right, place.x];
    return k < 3 ? [before.bottom, after.top, place.y] : [before.top, after.bottom, place.y];
  });
  expect(parted.every(([a, b, at]) => Math.abs(a - b) < 0.04 && Math.abs(a - at) < 0.08), `${label}: two neighbours end on one line through their joint`, parted.map((row) => row.map((v) => v.toFixed(2)).join("/")).join(" "));

  const show = (only) =>
    page.evaluate(
      ([sel, which]) => {
        document.querySelectorAll(`${sel} .turn-track-seg`).forEach((seg, index) => {
          seg.style.visibility = which === "all" || which === index ? "" : "hidden";
        });
      },
      [RING, only],
    );
  // The first capture may scroll the ring into place: take one before the
  // ones that are compared.
  await show(-1);
  await still(page, RING);
  const none = await still(page, RING);
  const width = (await raw(none)).width;
  const lit = [];
  for (let k = 0; k < 6; k += 1) {
    await show(k);
    const pixels = await changedPixels(none, await still(page, RING), 3);
    lit.push(new Set((pixels ?? []).map(([x, y]) => y * width + x)));
    const near = (place) => Math.min(...(pixels ?? []).map(([x, y]) => Math.hypot(x + 0.5 - place.x, y + 0.5 - place.y)), Infinity);
    const reach = [near(joint(k)), near(joint(k + 1))];
    expect(lit[k].size > 100 * scale && reach.every((d) => d <= 2 * scale), `${label}: stretch ${k + 1} reaches both of its joints`, `${lit[k].size} px lit, ${reach.map((d) => d.toFixed(1)).join(" / ")} px from the joints`);
  }
  // A device pixel of edge where two boxes meet, across the 11 px glow.
  const edge = 14 * scale;
  const shared = Array.from({ length: 6 }, (_, k) => Array.from({ length: 6 }, (_, other) => (other > k ? [...lit[k]].filter((n) => lit[other].has(n)).length : 0)));
  const neighbours = shared.flatMap((row, k) => row.filter((_, other) => other > k && (other === k + 1 || (k === 0 && other === 5))));
  const strangers = shared.flatMap((row, k) => row.filter((_, other) => other > k + 1 && !(k === 0 && other === 5)));
  expect(neighbours.every((count) => count <= edge) && strangers.every((count) => count === 0), `${label}: no pixel of the track is lit by two stretches`, `neighbours ${neighbours.join(" ")}, others ${strangers.join(" ")}`);
  await show("all");
  const all = await changedPixels(none, await still(page, RING), 3);
  const missing = (all ?? []).filter(([x, y]) => !lit.some((set) => set.has(y * width + x))).length;
  expect(all?.length > 600 * scale && missing <= edge * 6, `${label}: the six stretches leave out nothing of the whole track`, `${missing} of ${all?.length} px`);
  // How much light lies within 6 px of the track's point at an angle.
  const whole = await changedPixels(none, await still(page, RING), 0);
  const light = (degree) => {
    const angle = (degree * Math.PI) / 180;
    const px = centre.x + radius.x * Math.sin(angle);
    const py = centre.y - radius.y * Math.cos(angle);
    const reach = (6 * scale) ** 2;
    return whole.reduce((sum, [x, y, by]) => ((x + 0.5 - px) ** 2 + (y + 0.5 - py) ** 2 <= reach ? sum + by : sum), 0);
  };
  const joints = Array.from({ length: 6 }, (_, k) => {
    const at = light(k * 60);
    const beside = (light(k * 60 - 5) + light(k * 60 + 5)) / 2;
    return beside ? at / beside : 0;
  });
  expect(joints.every((ratio) => ratio > 0.93 && ratio < 1.07), `${label}: no joint is brighter or dimmer than the track beside it`, joints.map((ratio) => ratio.toFixed(3)).join(" "));
  console.log(`note ${label}: pixels lit by two neighbours ${neighbours.join(" ")}; left out ${missing}; light at the six joints against the track 5° to either side: ${joints.map((ratio) => ratio.toFixed(3)).join(" ")}`);
  await close(page);
  await ctx.close();
}

/** The ring's panel as a still, with where its track and its six faces are
    (capture px). */
async function ringStill(origin, profileName, options) {
  const ctx = await context(profileName, options);
  const page = await open(ctx, "/world", `arc compare ${profileName}`, { origin });
  await toRing(page);
  const scale = PROFILES[profileName].phone ? 2 : 1;
  const place = await page.evaluate((sel) => {
    const panel = document.querySelector("#manager-archive").getBoundingClientRect();
    const array = document.querySelector(sel);
    const a = array.getBoundingClientRect();
    const before = getComputedStyle(array, "::before");
    return {
      x: a.x + parseFloat(before.left) - panel.x,
      y: a.y + parseFloat(before.top) - panel.y,
      w: parseFloat(before.width),
      h: parseFloat(before.height),
      faces: [...array.querySelectorAll(":scope > .signal")].map((signal) => {
        const r = (signal.querySelector(".turn-face.is-disc") ?? signal.querySelector("img")).getBoundingClientRect();
        return { x: r.x + r.width / 2 - panel.x, y: r.y + r.height / 2 - panel.y, r: Math.max(r.width, r.height) / 2 };
      }),
    };
  }, RING);
  const buffer = await still(page, "#manager-archive");
  const errors = page.__errors.length;
  await page.close();
  await ctx.close();
  return {
    buffer,
    errors,
    scale,
    track: { x: place.x * scale, y: place.y * scale, w: place.w * scale, h: place.h * scale },
    faces: place.faces.map((face) => ({ x: face.x * scale, y: face.y * scale, r: face.r * scale })),
  };
}

/* Chrome draws a ring face in one of two ways from one load to the next, in
   one and the same build (measured on main's own build at 1440: over half of
   a face's pixels by 1 or 2 of 255, a few hundred by more, none by more than
   17; which faces, and whether any, changes with the load; the face's rim
   and glow are drawn with it, and a few of their pixels change by up to 5).
   A difference of that kind, small and inside a face or its rim's glow (a
   quarter of its radius further out), says nothing about the builds: the
   comparison asks for another pair of loads. Any other difference fails at
   once. */
const FACE_NOISE_LIMIT = 24;
const FACE_NOISE_REACH = 1.25;
const FACE_NOISE_ROUNDS = 3;
const inFace = ([x, y], faces) => faces.some((face) => (x - face.x) ** 2 + (y - face.y) ** 2 <= (face.r * FACE_NOISE_REACH) ** 2);
const faceNoise = (pixels, faces) => pixels.every((pixel) => pixel[2] <= FACE_NOISE_LIMIT && inFace(pixel, faces));
/** What counts against a pair, in words: how many pixels, the largest
    difference, and how many lie outside every face. */
const against = (pixels, faces) =>
  pixels.length ? `${pixels.length} px, by ${Math.max(...pixels.map((pixel) => pixel[2]))} of 255 at most, ${pixels.filter((pixel) => !inFace(pixel, faces)).length} outside the faces` : "0 px";

/** Looks for a load of each build whose stills agree: `judge(ref, mine)`
    gives the pixels that count against the pair. Returns the last verdict
    with how many pairs it took; more loads are taken only while what counts
    against every pair so far is a face's own noise. */
async function agreeingPair(takeRef, takeMine, judge) {
  const refs = [await takeRef()];
  const mines = [await takeMine()];
  let pairs = 0;
  let verdict = null;
  const tried = new Set();
  for (let round = 0; round < FACE_NOISE_ROUNDS; round += 1) {
    if (round) {
      refs.push(await takeRef());
      mines.push(await takeMine());
    }
    for (let r = 0; r < refs.length; r += 1) {
      for (let m = 0; m < mines.length; m += 1) {
        if (tried.has(`${r}:${m}`)) continue;
        tried.add(`${r}:${m}`);
        pairs += 1;
        verdict = { ...(await judge(refs[r], mines[m])), ref: refs[r], mine: mines[m] };
        const noise = verdict.against && verdict.against.length > 0 && faceNoise(verdict.against, mines[m].faces);
        if (!noise) return { ...verdict, pairs, errors: [...refs, ...mines].reduce((sum, shot) => sum + shot.errors, 0) };
      }
    }
  }
  return { ...verdict, pairs, errors: [...refs, ...mines].reduce((sum, shot) => sum + shot.errors, 0) };
}

/** With BASE_REF_URL (main's build): the person side is the same picture,
    and the rider side differs along the track only. */
async function sectionArcCompare(profileName, options = {}) {
  const mode = options.reduce ? " reduce" : options.economy ? " economy" : "";
  const label = `arc compare ${profileName}${mode}`;
  const tag = `arc-compare-${profileName}${mode.trim() ? `-${mode.trim()}` : ""}`;
  const take = (origin, side) => () => ringStill(origin, profileName, { ...options, side });
  const loads = (count) => (count > 1 ? `, at pair ${count} of loads (a face's own raster differed between loads before that)` : "");

  const human = await agreeingPair(take(refBase, "human"), take(base, "human"), async (ref, mine) => ({ against: await changedPixels(ref.buffer, mine.buffer, 2) }));
  if (!human.against) fail(`${label}: the two builds' rings have one size`);
  else expect(human.against.length === 0, `${label}: the person side is the other build's picture`, against(human.against, human.mine.faces));
  console.log(`note ${label}: person side ${human.against?.length ?? "?"} px differ from the other build${loads(human.pairs)}`);

  const rider = await agreeingPair(take(refBase, "rider"), take(base, "rider"), async (ref, mine) => {
    const changed = await changedPixels(ref.buffer, mine.buffer, 2);
    if (!changed) return { against: null, changed };
    // Within 9 px of the track's line (the glow's pad and a pixel of edge).
    const { track, scale } = mine;
    const points = Array.from({ length: 1440 }, (_, i) => {
      const angle = (i * Math.PI) / 720;
      return [track.x + track.w / 2 + (track.w / 2) * Math.sin(angle), track.y + track.h / 2 - (track.h / 2) * Math.cos(angle)];
    });
    const reach = (9 * scale) ** 2;
    return { changed, against: changed.filter(([x, y]) => !points.some(([px, py]) => (x - px) ** 2 + (y - py) ** 2 < reach)) };
  });
  if (!rider.against) {
    fail(`${label}: the two builds' rider rings have one size`);
  } else {
    const stray = rider.against.length;
    if (stray && captureDir) {
      // Where: the stray pixels in white on the darkened capture.
      const { width, height } = await sharp(rider.mine.buffer).metadata();
      const mask = Buffer.alloc(width * height * 4);
      for (const [x, y] of rider.against) mask.fill(255, (y * width + x) * 4, (y * width + x) * 4 + 4);
      await sharp(rider.mine.buffer).modulate({ brightness: 0.45 }).composite([{ input: mask, raw: { width, height, channels: 4 } }]).toFile(join(captureDir, `${tag}-stray.png`));
      await sharp(rider.ref.buffer).toFile(join(captureDir, `${tag}-ref.png`));
      await sharp(rider.mine.buffer).toFile(join(captureDir, `${tag}-mine.png`));
    }
    expect(rider.changed.length > 300 * rider.mine.scale && stray === 0, `${label}: the rider side differs along the track only`, `${rider.changed.length} px differ; away from the track: ${against(rider.against, rider.mine.faces)}`);
    console.log(`note ${label}: rider side ${rider.changed.length} px differ, ${stray} of them away from the track${loads(rider.pairs)}`);
  }
  expect(human.errors + rider.errors === 0, `${label}: no console error`);
}

const run = async (name, fn) => {
  if (!want(name)) return;
  try {
    await fn();
  } catch (error) {
    fail(`${name}: threw`, error instanceof Error ? error.stack?.split("\n").slice(0, 3).join(" ") : String(error));
  }
};

try {
  if (engine === "chromium") {
    await run("drag", async () => {
      await sectionDrag("p390");
      await sectionDrag("d1440");
    });
    await run("scroll", sectionScroll);
    await run("activate", async () => {
      await sectionActivate("p390");
      await sectionActivate("d1440");
    });
    await run("pixel", async () => {
      await sectionPixel("p390", ".signal-array", "/world", "ring");
      await sectionPixel("d1440", ".signal-array", "/world", "ring");
      await sectionPixel("p390", ".ep-cast", "/world/ep/01", "cast");
    });
    await run("capture", async () => {
      for (const profile of ["p320", "p390", "d1440"]) await sectionCapture(profile);
    });
    await run("flash", async () => {
      await sectionFlash("p390");
    });
    await run("persist", sectionPersist);
    await run("prehydrate", sectionPrehydrate);
    await run("cover", async () => {
      await sectionCover("p390");
      await sectionCover("d1440");
    });
    await run("geometry", async () => {
      for (const profile of ["p320", "p340", "p360", "p375", "p390", "p430"]) await sectionGeometry(profile);
    });
    await run("desktop", sectionDesktop);
    await run("reduce", sectionReduce);
    await run("wrist", sectionWrist);
    await run("crop", async () => {
      await sectionCrop("p390");
    });
    await run("dossier", async () => {
      await sectionDossierHuman();
      for (const profile of ["p320", "d1440"]) for (const side of ["human", "rider"]) await sectionDossier(profile, side, "reemu");
      await sectionDossier("p390", "rider", "lejas");
    });
    await run("riderstart", async () => {
      await sectionRiderStart("/world", ".signal-array");
      await sectionRiderStart("/world/ep/01", ".ep-cast");
    });
    await run("perf", sectionPerf);
    await run("marks", async () => {
      await sectionMarks("d1440", true);
      await sectionMarks("t768", true);
      await sectionMarks("p390", false);
      await sectionMarks("p430", false);
    });
    await run("fixes", async () => {
      await sectionMidTurn("p390");
      await sectionMidTurn("d1440");
      await sectionMidTurnCast("p390");
      await sectionMidTurnCast("d1440");
      await sectionEconomyDrag();
      await sectionDesktopPointer();
      await sectionDossierBack();
      await sectionNames();
      await sectionRim();
      for (const profile of ["p320", "p340", "p360", "p390", "p430"]) await sectionCopy(profile);
    });
    await run("arc", async () => {
      for (const profile of ["p320", "p390", "t768", "d1440"]) for (const side of ["human", "rider"]) await sectionArcRest(profile, side);
      for (const profile of ["p320", "p390", "d1440"]) await sectionArcJoints(profile);
      for (const profile of ["p320", "p390", "d1440"]) await sectionArcTurn(profile);
      await sectionArcPartial();
      if (refBase) {
        for (const profile of ["p320", "p390", "t768", "d1440"]) await sectionArcCompare(profile);
        for (const profile of ["p390", "d1440"]) {
          await sectionArcCompare(profile, { reduce: true });
          await sectionArcCompare(profile, { economy: true });
        }
      }
    });
  } else {
    await run("drag", async () => {
      await sectionDrag("d1440");
      await sectionDrag("p390");
    });
    await run("pixel", async () => {
      await sectionPixel("p390", ".signal-array", "/world", "ring");
      await sectionPixel("p390", ".ep-cast", "/world/ep/01", "cast");
    });
    await run("capture", async () => {
      await sectionCapture("p390");
    });
    await run("prehydrate", sectionPrehydrate);
    await run("geometry", async () => {
      await sectionGeometry("p320");
      await sectionGeometry("p390");
    });
    await run("crop", async () => {
      await sectionCrop("p390");
      await sectionCrop("d1440");
    });
    await run("marks", async () => {
      await sectionMarks("d1440", true);
      await sectionMarks("p390", false);
    });
    await run("fixes", async () => {
      await sectionMidTurn("d1440");
      await sectionMidTurnCast("d1440");
      await sectionDossierBack();
      await sectionRim();
      for (const profile of ["p320", "p340", "p360", "p390", "p430"]) await sectionCopy(profile);
    });
    await run("arc", async () => {
      for (const profile of ["p320", "p390", "d1440"]) for (const side of ["human", "rider"]) await sectionArcRest(profile, side);
      for (const profile of ["p390", "d1440"]) await sectionArcJoints(profile);
      for (const profile of ["p320", "p390", "d1440"]) await sectionArcTurn(profile);
      if (refBase) {
        for (const profile of ["p320", "p390", "d1440"]) await sectionArcCompare(profile);
        await sectionArcCompare("p390", { reduce: true });
      }
    });
  }
} finally {
  await browser.close();
}

console.log(`${checks - failures}/${checks} cast turn checks passed (${engine})`);
if (failures) {
  console.log(`cast turn: ${failures} failed`);
  process.exitCode = 1;
} else {
  console.log("cast turn: ok");
}
