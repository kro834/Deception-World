#!/usr/bin/env node
// 言葉の覗き穴 (word portal), batch 1: the browser check.
//   A  text identity of every touched surface against a baseline record
//      (RECORD=<file> writes that record from BASE_URL; BASE_RECORD=<file>
//      compares), plus the hairline's computed look and the hit area.
//   B  phone (CDP touch): a scroll that starts on a name still scrolls; hold
//      opens the window (above, or below near the top) with the page still;
//      a drag widens it; released early it closes; released wide it goes;
//      reduced motion and economy have no spring; tablets and a phone on its
//      side reach the commit size.
//   C  desktop: a resting pointer opens the window beside the line, the wheel
//      widens it, Escape closes it; keyboard Enter / Escape / Enter-Enter, focus
//      kept on the name; a shared dossier's partner lands on its own part.
//   D  idle: with no window open, nothing from the portal runs.
//   Fixes after review (REVIEW-code.md, REVIEW-behaviour.md): the glass rim
//   stays on screen (under the top bar where the room allows) past the commit
//   size and for the keyboard's window; the window frames the card with room
//   round it; the desktop thread stays out of the sentence and the numeral
//   shows; a window opened from the keyboard goes on a click; the focus ring is
//   on the words; every name is a 44 px target; the way back sits clear of the
//   record's words.
//   Lead fixes at integration: the partner's window holds its call back; the
//   way back, where it keeps to the screen's corner, dims over body text as
//   the zeus button does and is whole again under a pointer.
//   Every step checks for horizontal overflow; any console error fails.
// Prints "word portal: ok" or exits 1.
//   BASE_URL=http://127.0.0.1:8941 [BASE_RECORD=<json>] [RECORD=<json>] [PHASES=A,B,C,D]
//   [CAPTURE_DIR=<dir>] [CAST_SIDE=rider] PW_BROWSER_CHANNEL=chrome node scripts/verify-word-portal.mjs
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, webkit } from "playwright";
import { WORLD_EPISODE_NOTES } from "../src/components/world/world-annex-data.ts";
import { WORD_PORTAL_PROSE_SELECTOR } from "../src/lib/word-portal-return.ts";

const base = process.env.BASE_URL || "http://127.0.0.1:8941";
const phases = (process.env.PHASES || "A,B,C,D").split(",");
const captureDir = process.env.CAPTURE_DIR || "";
if (captureDir) mkdirSync(captureDir, { recursive: true });
// PW_ENGINE=webkit runs phase A only (B-D drive touch through Chrome's CDP).
const engine = process.env.PW_ENGINE === "webkit" ? "webkit" : "chromium";
const browser =
  engine === "webkit"
    ? await webkit.launch()
    : await chromium.launch({ channel: process.env.PW_BROWSER_CHANNEL || "chrome" });
if (engine === "webkit") console.log("engine: webkit (phase A only)");
// CAST_SIDE=rider runs every phase with the cast turned to the rider side (the
// cast turn's saved side, read by its head script before the first paint).
const CAST_SIDE_KEY = "deception-world:cast-side:v1";
if (process.env.CAST_SIDE === "rider") {
  const open = browser.newContext.bind(browser);
  browser.newContext = async (options) => {
    const context = await open(options);
    await context.addInitScript((key) => {
      try {
        localStorage.setItem(key, "rider");
      } catch {
        /* storage blocked */
      }
    }, CAST_SIDE_KEY);
    return context;
  };
  console.log("cast side: rider");
}
// The words that count under the way-back ring, as its own reader names them
// (body text; not headings, labels or controls).
const NOT_PROSE = /prose\.closest\("([^"]+)"\)/.exec(
  readFileSync(new URL("../src/lib/word-portal-return.ts", import.meta.url), "utf8"),
)?.[1];
assert.ok(NOT_PROSE, "the ring's reader names the words that do not count");
const failures = [];
// CHECKS=<regexp> runs only the checks whose label matches (for a check that
// starts from its own address).
const onlyChecks = process.env.CHECKS ? new RegExp(process.env.CHECKS) : null;
const check = async (label, work) => {
  if (onlyChecks && !onlyChecks.test(label)) return;
  try {
    await work();
  } catch (error) {
    failures.push(`${label}: ${error.message}`);
    console.error(`FAIL ${label}: ${error.message.split("\n")[0]}`);
  }
};

async function ready(page) {
  await page.waitForFunction(
    () =>
      document.documentElement.dataset.scrollMotionReady === "true" &&
      !document.documentElement.hasAttribute("data-loading") &&
      !document.documentElement.hasAttribute("data-route-scroll-settling"),
    null,
    { timeout: 30000 },
  );
  await page.waitForTimeout(250);
}

const SURFACES = [
  { name: "world", path: "/world#episode-notes", selector: ".wa-episode-synopsis > p" },
  ...["01", "02", "03", "04", "05", "06"].map((no) => ({
    name: `ep${no}`,
    path: `/world/ep/${no}`,
    selector: "#ep-story p",
  })),
];

/** Per paragraph: its text, its markup without the name links, and where each unit sits. */
async function readSurface(page, selector) {
  return page.evaluate((selector) => {
    for (const details of document.querySelectorAll("#ep-story details")) details.open = true;
    return [...document.querySelectorAll(selector)].map((p) => {
      const clone = p.cloneNode(true);
      for (const a of clone.querySelectorAll("a.wp-term")) a.replaceWith(...a.childNodes);
      const box = p.getBoundingClientRect();
      return {
        text: p.textContent,
        inner: p.innerText,
        html: clone.innerHTML,
        height: Math.round(box.height * 2) / 2,
        units: [...p.querySelectorAll("dw-u")].map((u) => {
          const r = u.getBoundingClientRect();
          return [Math.round((r.left - box.left) * 2) / 2, Math.round((r.top - box.top) * 2) / 2];
        }),
        terms: p.querySelectorAll("a.wp-term").length,
      };
    });
  }, selector);
}

async function phaseA() {
  const record = {};
  const widths = [390, 320, 1440];
  for (const width of widths) {
    const context = await browser.newContext({
      viewport: { width, height: width === 1440 ? 900 : 844 },
      ...(width < 900 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
    });
    const page = await context.newPage();
    for (const surface of SURFACES) {
      await page.goto(`${base}${surface.path}`);
      await ready(page);
      await page.waitForSelector(surface.selector, { state: "attached", timeout: 30000 });
      // Web fonts and the phrase-fit pass settle late in WebKit: read once settled.
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(700);
      record[`${surface.name}@${width}`] = await readSurface(page, surface.selector);
    }
    await context.close();
  }
  if (process.env.RECORD) {
    writeFileSync(process.env.RECORD, JSON.stringify(record));
    console.log(`recorded ${Object.keys(record).length} surface views → ${process.env.RECORD}`);
    return;
  }
  const baseline = process.env.BASE_RECORD
    ? JSON.parse(readFileSync(process.env.BASE_RECORD, "utf8"))
    : null;
  if (!baseline)
    console.log(
      "A: no BASE_RECORD, the baseline comparison is skipped; the words are compared with the episode records",
    );
  const expected = (key) => {
    const name = key.split("@")[0];
    if (name === "world") return WORLD_EPISODE_NOTES.flatMap((episode) => episode.synopsis);
    return WORLD_EPISODE_NOTES.find((episode) => `ep${episode.no}` === name)?.synopsis ?? [];
  };
  const summary = {};
  for (const [key, paragraphs] of Object.entries(record)) {
    await check(`A ${key}`, async () => {
      assert.ok(paragraphs.length > 0, "no paragraphs");
      for (const p of paragraphs)
        assert.equal(p.text.replace(/\s+/g, ""), p.inner.replace(/\s+/g, ""));
      assert.deepEqual(
        paragraphs.map((p) => p.text),
        expected(key),
        "the words are the episode records' own",
      );
      if (baseline) {
        const before = baseline[key];
        assert.ok(before, "no baseline view");
        assert.equal(paragraphs.length, before.length, "paragraph count");
        paragraphs.forEach((p, index) => {
          const b = before[index];
          assert.equal(p.text, b.text, `¶${index + 1} text`);
          assert.equal(p.inner, b.inner, `¶${index + 1} innerText`);
          assert.equal(p.html, b.html, `¶${index + 1} markup`);
          assert.equal(p.height, b.height, `¶${index + 1} height`);
          assert.equal(p.units.length, b.units.length, `¶${index + 1} units`);
          p.units.forEach(([x, y], u) => {
            assert.ok(
              Math.abs(x - b.units[u][0]) <= 0.5 && Math.abs(y - b.units[u][1]) <= 0.5,
              `¶${index + 1} unit ${u} moved: ${[x, y]} vs ${b.units[u]} (${p.text.slice(0, 12)})`,
            );
          });
        });
      }
      summary[key] = {
        paragraphs: paragraphs.length,
        terms: paragraphs.reduce((sum, p) => sum + p.terms, 0),
        identical: Boolean(baseline),
      };
    });
  }
  for (const [key, row] of Object.entries(summary))
    console.log(
      `A ${key}: ${row.paragraphs} paragraphs, ${row.terms} marked names, ${row.identical ? "identical to baseline" : "no baseline"}`,
    );
  if (captureDir)
    writeFileSync(join(captureDir, "text-identity.json"), JSON.stringify(summary, null, 1));
  const totals = Object.entries(summary).filter(([key]) => key.endsWith("@390"));
  await check("A marks", async () => {
    assert.equal(summary["world@390"]?.terms, 24);
    assert.equal(
      totals.filter(([key]) => key.startsWith("ep")).reduce((sum, [, row]) => sum + row.terms, 0),
      24,
    );
  });

  // Before hydration (no script at all): the marks are in the server's HTML,
  // the sheet is in <head>, and the words are the same.
  await check("A before hydration", async () => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      javaScriptEnabled: false,
    });
    const page = await context.newPage();
    for (const surface of SURFACES) {
      await page.goto(`${base}${surface.path}`, { waitUntil: "load" });
      const view = await page.evaluate((selector) => {
        for (const details of document.querySelectorAll("#ep-story details")) details.open = true;
        return {
          texts: [...document.querySelectorAll(selector)].map((p) => p.textContent),
          terms: document.querySelectorAll(`${selector} a.wp-term`).length,
          sheet: [...document.head.querySelectorAll('link[rel="stylesheet"]')].some((link) =>
            link.getAttribute("href")?.includes("styles-word-portal"),
          ),
          hairline: (() => {
            const term = document.querySelector("a.wp-term");
            return term ? getComputedStyle(term).backgroundImage : "";
          })(),
        };
      }, surface.selector);
      const hydrated = record[`${surface.name}@390`];
      assert.deepEqual(
        view.texts,
        hydrated.map((p) => p.text),
        `${surface.name}: words before hydration`,
      );
      assert.equal(
        view.terms,
        hydrated.reduce((sum, p) => sum + p.terms, 0),
        `${surface.name}: marks before hydration`,
      );
      assert.ok(view.sheet, `${surface.name}: sheet in <head>`);
      assert.match(view.hairline, /linear-gradient/, `${surface.name}: hairline before hydration`);
    }
    await context.close();
  });

  // The hairline's computed look, the press target and the sheet's place.
  for (const width of [390, 320]) {
    const context = await browser.newContext({
      viewport: { width, height: 844 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();
    for (const path of ["/world#wa-episode-01", "/world/ep/01"]) {
      await page.goto(`${base}${path}`);
      await ready(page);
      const term = page.locator('a.wp-term[data-wp-term="bell"]').first();
      await term.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
      await page.waitForTimeout(300);
      await check(`A look ${path}@${width}`, async () => {
        const look = await term.evaluate((node) => {
          const style = getComputedStyle(node);
          const parent = getComputedStyle(node.closest("p"));
          const r = node.getBoundingClientRect();
          const x = r.left + Math.min(8, r.width / 2);
          const mid = r.top + r.height / 2;
          const hit = (dy) => document.elementFromPoint(x, mid + dy)?.closest("a.wp-term") === node;
          return {
            image: style.backgroundImage,
            color: style.color,
            parentColor: parent.color,
            decoration: style.textDecorationLine,
            display: style.display,
            hits: [-20, -10, 0, 10, 20].map(hit),
            sheet: [...document.head.querySelectorAll('link[rel="stylesheet"]')].some((link) =>
              link.getAttribute("href")?.includes("styles-word-portal"),
            ),
            overflow: document.documentElement.scrollWidth - innerWidth,
          };
        });
        assert.match(look.image, /linear-gradient/, "hairline");
        assert.equal(look.color, look.parentColor, "the name keeps the prose colour");
        assert.equal(look.decoration, "none");
        assert.equal(look.display, "inline");
        assert.deepEqual(look.hits, [true, true, true, true, true], "44 px press target");
        assert.ok(look.sheet, "sheet in <head>");
        assert.ok(look.overflow <= 0, `horizontal overflow ${look.overflow}`);
      });
      await check(`A every name is a 44 px target ${path}@${width}`, async () => {
        const small = await page.evaluate(() =>
          [...document.querySelectorAll("a.wp-term")]
            .map((node) => [node.textContent, node.getBoundingClientRect()])
            .filter(([, r]) => r.width > 0 && (r.width < 44 || r.height < 44))
            .map(([name, r]) => `${name} ${r.width.toFixed(1)}x${r.height.toFixed(1)}`),
        );
        assert.deepEqual(small, []);
      });
    }
    await context.close();
  }
}

// ---------------------------------------------------------------- helpers
const atPath = (path) => (url) => url.pathname === path;
const consoleErrors = [];
function watch(page, label) {
  page.on("pageerror", (error) => consoleErrors.push(`${label}: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(`${label}: ${message.text()}`);
  });
}
const shot = (page, name) =>
  captureDir ? page.screenshot({ path: join(captureDir, `${name}.png`) }) : null;
const state = (page) =>
  page.evaluate(() => {
    const layer = document.querySelector(".wp-layer");
    const clip = layer?.querySelector(".wp-clip")?.getBoundingClientRect();
    const chip = layer?.querySelector(".wp-chip")?.getBoundingClientRect();
    const box = (selector) => {
      const r = layer?.querySelector(selector)?.getBoundingClientRect();
      return r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width } : null;
    };
    let bar = 0;
    for (const el of document.elementsFromPoint(innerWidth / 2, 1)) {
      const header = el.closest("header");
      const r = header?.getBoundingClientRect();
      if (r && r.top <= 1 && r.bottom < innerHeight / 4) {
        bar = r.bottom;
        break;
      }
    }
    const numeral = layer?.querySelector(".wp-head-numeral");
    return {
      rim: box(".wp-rim"),
      card: box(".wp-head-card"),
      thread: box(".wp-thread"),
      numeralShown: numeral ? !numeral.classList.contains("is-held") : null,
      bar,
      phase: layer?.dataset.wpPhase ?? "none",
      place: layer?.dataset.wpPlace,
      ready: layer?.dataset.wpReady,
      clip: clip
        ? { cx: (clip.left + clip.right) / 2, cy: (clip.top + clip.bottom) / 2, d: clip.width }
        : null,
      chip: chip
        ? { left: chip.left, right: chip.right, top: chip.top, bottom: chip.bottom }
        : null,
      scrollY,
      overflow: document.documentElement.scrollWidth - innerWidth,
      W: innerWidth,
      H: innerHeight,
    };
  });
/** The glass rim on screen, and under the top bar when asked. */
function assertRim(s, label, underBar) {
  const { left, top, right, bottom } = s.rim;
  assert.ok(
    left >= -0.5 && right <= s.W + 0.5,
    `${label}: rim x ${Math.round(left)}..${Math.round(right)} of ${s.W}`,
  );
  assert.ok(
    top >= -0.5 && bottom <= s.H + 0.5,
    `${label}: rim y ${Math.round(top)}..${Math.round(bottom)} of ${s.H}`,
  );
  if (underBar)
    assert.ok(top >= s.bar - 0.5, `${label}: rim over the top bar (${Math.round(top)} < ${s.bar})`);
}
/**
 * The way back: seated on the record, and clear of every word drawn there
 * (`words`). In the corner it dims over body text only: `prose` is the body
 * text under its box, by the rule its own reader uses, and `core` the part of
 * that under its middle half (text at the rim alone may or may not count).
 */
const ringPlace = (page) =>
  page.evaluate(
    ([PROSE, SKIPPED]) => {
      const ring = document.querySelector(".wp-return");
      const b = ring.getBoundingClientRect();
      const mid = {
        left: b.left + b.width / 4,
        right: b.right - b.width / 4,
        top: b.top + b.height / 4,
        bottom: b.bottom - b.height / 4,
      };
      const meets = (q, box) =>
        q.width &&
        q.left < box.right &&
        q.right > box.left &&
        q.top < box.bottom &&
        q.bottom > box.top;
      const words = [];
      const prose = [];
      const core = [];
      const range = document.createRange();
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (
          !node.nodeValue.trim() ||
          ring.contains(node) ||
          node.parentElement.closest(".wp-layer")
        )
          continue;
        if (getComputedStyle(node.parentElement).visibility === "hidden") continue;
        const body = node.parentElement.closest(PROSE);
        const counts = Boolean(body && !body.closest(SKIPPED) && body.checkVisibility());
        const text = node.nodeValue.trim().slice(0, 12);
        range.selectNodeContents(node);
        for (const q of range.getClientRects()) {
          if (!meets(q, b)) continue;
          words.push(text);
          if (counts) prose.push(text);
          if (counts && meets(q, mid)) core.push(text);
        }
      }
      return {
        seated: ring.classList.contains("is-seated"),
        words: [...new Set(words)],
        prose: [...new Set(prose)],
        core: [...new Set(core)],
        dimmed: ring.dataset.overText === "true",
      };
    },
    [WORD_PORTAL_PROSE_SELECTOR, NOT_PROSE],
  );
async function assertRingClear(page, label) {
  const where = await ringPlace(page);
  if (where.seated) {
    assert.deepEqual(where.words, [], `${label}: the ring covers words`);
    assert.equal(where.dimmed, false, `${label}: a seated ring never dims`);
  }
  else console.log(`note ${label}: no seat on this record, the ring is at the corner over [${where.words.join(", ")}]`);
  return where;
}
/**
 * The way back in the screen's corner (a record with no seat for it): resting
 * over body text it dims, as the zeus button does (owner 2026-11-26), it is
 * whole again under a pointer, and whole where no words lie under it. Read in
 * full motion, after its entrance.
 */
async function assertCornerRingDims(page, label, capture) {
  const look = () =>
    page.evaluate(() => {
      const ring = document.querySelector(".wp-return");
      return {
        seated: ring.classList.contains("is-seated"),
        over: ring.dataset.overText ?? null,
        opacity: Number(getComputedStyle(ring).opacity),
      };
    });
  // A paragraph that passes under the ring: its middle to the ring's centre.
  // Only one the page can scroll that far (a paragraph whose middle sits above
  // the ring at the top of the record never reaches it).
  const under = await page.evaluate(() => {
    const b = document.querySelector(".wp-return").getBoundingClientRect();
    const cy = (b.top + b.bottom) / 2;
    const limit = document.documentElement.scrollHeight - innerHeight;
    for (const p of document.querySelectorAll("main p")) {
      if (p.closest("header, nav, button, a[href], [role='tab']")) continue;
      if (!p.checkVisibility() || !p.textContent.trim()) continue;
      const r = p.getBoundingClientRect();
      if (r.height < 64 || r.left > b.right - 16 || r.right < b.right) continue;
      const to = scrollY + r.top + r.height / 2 - cy;
      if (to < 0 || to > limit) continue;
      window.scrollTo({ top: to, behavior: "instant" });
      return p.textContent.trim().slice(0, 12);
    }
    return null;
  });
  assert.ok(under, `${label}: no paragraph passes under the corner`);
  await page
    .waitForFunction(
      () => document.querySelector(".wp-return")?.dataset.overText === "true",
      null,
      {
        timeout: 4000,
      },
    )
    .catch(() => undefined);
  await page.waitForTimeout(400);
  const dimmed = await look();
  assert.equal(dimmed.seated, false, `${label}: the ring left the corner when the record scrolled`);
  assert.equal(dimmed.over, "true", `${label}: over 「${under}」 the ring is not marked`);
  assert.ok(Math.abs(dimmed.opacity - 0.58) < 0.02, `${label}: dimmed to ${dimmed.opacity}`);
  if (capture) await shot(page, capture);
  // Whole again under a pointer, dim again when it leaves.
  const box = await page.locator(".wp-return").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(400);
  assert.ok((await look()).opacity > 0.98, `${label}: hovered, it stays dim`);
  await page.mouse.move(box.x + box.width / 2, 2);
  await page.waitForTimeout(400);
  assert.ok(
    Math.abs((await look()).opacity - 0.58) < 0.02,
    `${label}: dim again after the pointer`,
  );
  // And whole over a spot with no words: the first stretch of the record with
  // nothing written under the corner.
  const clear = await page.evaluate(() => {
    const b = document.querySelector(".wp-return").getBoundingClientRect();
    const spans = [];
    const range = document.createRange();
    const walker = document.createTreeWalker(document.querySelector("main"), NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.nodeValue.trim()) continue;
      range.selectNodeContents(node);
      for (const q of range.getClientRects())
        if (q.width && q.left < b.right && q.right > b.left)
          spans.push([q.top + scrollY, q.bottom + scrollY]);
    }
    spans.sort((x, y) => x[0] - y[0]);
    const limit = document.documentElement.scrollHeight - innerHeight;
    let written = 0;
    for (const [top, bottom] of [...spans, [Infinity, Infinity]]) {
      const to = written + 12 - b.top;
      if (top - written >= b.height + 24 && to >= 0 && to <= limit) {
        window.scrollTo({ top: to, behavior: "instant" });
        return true;
      }
      written = Math.max(written, bottom);
    }
    return false;
  });
  assert.ok(clear, `${label}: no stretch of the record is free of words under the corner`);
  await page.waitForTimeout(700);
  const where = await ringPlace(page);
  assert.equal(where.seated, false, `${label}: the ring took a seat over the wordless stretch`);
  assert.deepEqual(where.prose, [], `${label}: body text still lies under the ring`);
  const whole = await look();
  assert.equal(whole.over, null, `${label}: marked with no words under it`);
  assert.ok(whole.opacity > 0.98, `${label}: dim (${whole.opacity}) with no words under it`);
}
/**
 * A part opened while the record is scrolled, the ring in the corner before
 * and after: the orbit scrolls to the top as it switches, and the part's words
 * land after that scroll has ended. The ring's read waits for them (review
 * 2026-12-04: the scroll's shorter wait replaced it, and the ring stayed whole
 * over the words until the next scroll). A stand-in paragraph lands under the
 * ring 200 ms after the switch, with no scroll of its own.
 */
async function assertLandingRead(page, label) {
  const start = await page.evaluate(() => {
    const ring = document.querySelector(".wp-return");
    // Another part of the file that is not its opening one (the person part
    // draws the orbit, where the ring has a seat).
    const tab = [...document.querySelectorAll('main nav.dossier-orbit [role="tab"]')].find(
      (item) =>
        item.getAttribute("aria-selected") !== "true" &&
        item.getAttribute("aria-controls") !== "dossier-profile",
    );
    if (!tab) return { tab: false };
    const b = ring.getBoundingClientRect();
    const state = {
      tab: tab.getAttribute("aria-controls"),
      seated: ring.classList.contains("is-seated"),
      scrollY: Math.round(scrollY),
    };
    tab.click();
    setTimeout(() => {
      const p = document.createElement("p");
      p.id = "wp-verify-landing";
      p.textContent = "・・・";
      p.style.cssText = `position:fixed;left:${b.left}px;top:${b.top}px;width:${b.width}px;height:${b.height}px;line-height:${b.height}px;margin:0;text-align:center;`;
      document.querySelector("main").append(p);
    }, 200);
    return state;
  });
  assert.ok(start.tab, `${label}: no other part to open from the orbit`);
  assert.equal(start.seated, false, `${label}: the ring is seated before the part opens`);
  assert.ok(start.scrollY > 0, `${label}: the record is not scrolled (the case under test)`);
  await page.waitForTimeout(1300);
  const end = await page.evaluate(() => {
    const ring = document.querySelector(".wp-return");
    const stand = document.getElementById("wp-verify-landing");
    const state = {
      stand: Boolean(stand),
      seated: ring.classList.contains("is-seated"),
      over: ring.dataset.overText ?? null,
      scrollY: Math.round(scrollY),
    };
    stand?.remove();
    return state;
  });
  assert.ok(end.stand, `${label}: the stand-in paragraph never landed`);
  assert.equal(end.seated, false, `${label}: the ring took a seat on ${start.tab}`);
  assert.equal(
    end.over,
    "true",
    `${label}: whole over words that landed after the part's scroll (scrolled ${start.scrollY} → ${end.scrollY})`,
  );
}
function assertWindow(s, label) {
  assert.equal(s.phase, "open", `${label}: phase ${s.phase}`);
  const { cx, cy, d } = s.clip;
  assert.ok(
    cy - d / 2 >= -1 && cy + d / 2 <= s.H + 1,
    `${label}: window y ${Math.round(cy - d / 2)}..${Math.round(cy + d / 2)} of ${s.H}`,
  );
  assert.ok(
    cx - d / 2 >= -1 && cx + d / 2 <= s.W + 1,
    `${label}: window x ${Math.round(cx - d / 2)}..${Math.round(cx + d / 2)} of ${s.W}`,
  );
  const chipX = (s.chip.left + s.chip.right) / 2;
  const chipY = (s.chip.top + s.chip.bottom) / 2;
  assert.ok(
    Math.hypot(chipX - cx, chipY - cy) >= d / 2 - 2,
    `${label}: the window covers the name`,
  );
  assert.ok(
    s.chip.left >= 0 && s.chip.right <= s.W && s.chip.top >= 0 && s.chip.bottom <= s.H,
    `${label}: name off screen`,
  );
  assert.ok(s.overflow <= 0, `${label}: horizontal overflow ${s.overflow}`);
}
async function phoneContext(width, height, extra = {}) {
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
    ...extra,
  });
  return context;
}
async function economy(context) {
  await context.addInitScript(() => {
    try {
      localStorage.setItem(
        "deception-world:render-quality:v1",
        JSON.stringify({ quality: "lightweight", revision: Date.now() }),
      );
    } catch {
      /* storage blocked */
    }
  });
}
/** Put the term's middle at `fraction` of the viewport height (or at `y` px). */
async function place(page, locator, { fraction, y }) {
  await locator.evaluate(
    (node, { fraction, y }) => {
      const r = node.getBoundingClientRect();
      window.scrollBy({
        top: r.top + r.height / 2 - (y ?? innerHeight * fraction),
        behavior: "instant",
      });
    },
    { fraction, y },
  );
  await page.waitForTimeout(700);
  return locator.boundingBox();
}
async function touchDriver(context, page) {
  const cdp = await context.newCDPSession(page);
  const send = (type, points) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: points.map(([x, y]) => ({ x, y, id: 1 })),
    });
  return {
    start: (x, y) => send("touchStart", [[x, y]]),
    move: (x, y) => send("touchMove", [[x, y]]),
    end: () => send("touchEnd", []),
  };
}
/** Clip widths on the first frames after the window opens, and later. */
const springProbe = () =>
  window.__wpProbe ??
  (window.__wpProbe = new Promise((resolve) => {
    const layer = document.querySelector(".wp-layer");
    const widths = [];
    const observer = new MutationObserver(() => {
      if (layer.dataset.wpPhase !== "open" || widths.length) return;
      observer.disconnect();
      const read = () => document.querySelector(".wp-clip").getBoundingClientRect().width;
      requestAnimationFrame(() => {
        widths.push(read());
        requestAnimationFrame(() => {
          widths.push(read());
          setTimeout(() => resolve([...widths, read()]), 700);
        });
      });
    });
    observer.observe(layer, { attributes: true, attributeFilter: ["data-wp-phase"] });
  }));

// ---------------------------------------------------------------- B: phone
async function phaseB() {
  for (const [W, H] of [
    [390, 844],
    [320, 568],
  ]) {
    const tag = `${W}`;
    const context = await phoneContext(W, H);
    const page = await context.newPage();
    watch(page, `B ${tag}`);
    await page.goto(`${base}/world#wa-episode-01`);
    await ready(page);
    const touch = await touchDriver(context, page);
    const bell = page.locator('a.wp-term[data-wp-term="bell"]').first();

    await check(`B ${tag} harness: a touch drag on plain text scrolls the page`, async () => {
      const text = page.locator("#wa-episode-01 .wa-episode-synopsis p").nth(1);
      const r = await place(page, text, { fraction: 0.5 });
      const x = r.x + 6;
      const y = r.y + r.height / 2;
      const before = await page.evaluate(() => scrollY);
      await touch.start(x, y);
      for (let i = 1; i <= 6; i += 1) await touch.move(x, y - 16 * i);
      await touch.end();
      await page.waitForTimeout(500);
      assert.ok(
        Math.abs((await page.evaluate(() => scrollY)) - before) >= 40,
        "CDP touch did not scroll",
      );
    });

    await check(`B ${tag} a scroll that starts on a name scrolls`, async () => {
      const r = await place(page, bell, { fraction: 0.62 });
      const x = r.x + r.width / 2;
      const y = r.y + r.height / 2;
      const before = await page.evaluate(() => scrollY);
      await touch.start(x, y);
      for (let i = 1; i <= 5; i += 1) {
        await touch.move(x, y - 16 * i);
        await page.waitForTimeout(16);
      }
      await touch.end();
      await page.waitForTimeout(700);
      const s = await state(page);
      assert.ok(Math.abs(s.scrollY - before) >= 40, `scrolled ${s.scrollY - before}`);
      assert.equal(s.phase, "closed");
    });

    await check(`B ${tag} closed, hold, widen, release early`, async () => {
      const r = await place(page, bell, { fraction: 0.62 });
      await shot(page, `${tag}-closed`);
      const x = r.x + r.width / 2;
      const y = r.y + r.height / 2;
      const before = await page.evaluate(() => scrollY);
      await touch.start(x, y);
      await page.waitForTimeout(900);
      const held = await state(page);
      assertWindow(held, "held");
      assert.equal(held.place, "up");
      assert.equal(held.scrollY, before, "the page moved under the hold");
      assert.ok(held.clip.cy < y, "the window opens above the name");
      assertRim(held, "held", W === 390);
      // The approved pictures: the card with its frame and the ground round it.
      const share = held.card.width / held.clip.d;
      assert.ok(share >= 0.7 && share <= 0.9, `the card fills ${share.toFixed(2)} of the hole`);
      await shot(page, `${tag}-held`);
      for (let i = 1; i <= 3; i += 1) {
        await touch.move(x, y - 14 * i);
        await page.waitForTimeout(40);
      }
      await page.waitForTimeout(700);
      const widened = await state(page);
      assertWindow(widened, "widened");
      assert.ok(widened.clip.d > held.clip.d + 20, `widened ${held.clip.d} → ${widened.clip.d}`);
      assert.equal(widened.ready, "false");
      assert.equal(widened.scrollY, before, "the page moved under the drag");
      assertRim(widened, "widened", W === 390);
      await shot(page, `${tag}-widened`);
      await touch.end();
      await page.waitForTimeout(600);
      const closed = await state(page);
      assert.equal(closed.phase, "closed");
      assert.equal(await bell.getAttribute("data-wp-lifted"), null);
      assert.ok(closed.overflow <= 0);
    });

    await check(`B ${tag} near the top the window opens below`, async () => {
      const r = await place(page, bell, { y: 96 });
      const x = r.x + r.width / 2;
      const y = r.y + r.height / 2;
      await touch.start(x, y);
      await page.waitForTimeout(900);
      const s = await state(page);
      assertWindow(s, "near top");
      assert.equal(s.place, "down");
      assert.ok(s.clip.cy > y, "the window opens below the name");
      await shot(page, `${tag}-near-top`);
      await touch.end();
      await page.waitForTimeout(600);
      assert.equal((await state(page)).phase, "closed");
    });

    await check(`B ${tag} pulled past the commit size, the rim stays on screen`, async () => {
      const r = await place(page, bell, { fraction: 0.62 });
      const x = r.x + r.width / 2;
      const y = r.y + r.height / 2;
      await touch.start(x, y);
      await page.waitForTimeout(900);
      for (let i = 1; i <= 12; i += 1) {
        await touch.move(x, y - 20 * i);
        await page.waitForTimeout(30);
      }
      await page.waitForTimeout(800);
      const far = await state(page);
      assertWindow(far, "far");
      assert.equal(far.ready, "true");
      assertRim(far, "far", W === 390);
      await shot(page, `${tag}-pulled-far`);
      for (let i = 11; i >= 0; i -= 1) {
        await touch.move(x, y - 20 * i);
        await page.waitForTimeout(30);
      }
      await page.waitForTimeout(700);
      assert.equal((await state(page)).ready, "false");
      await touch.end();
      await page.waitForTimeout(600);
      assert.equal((await state(page)).phase, "closed");
    });

    await check(`B ${tag} the keyboard's window opens with its rim on screen`, async () => {
      await place(page, bell, { fraction: 0.5 });
      await bell.focus();
      await page.keyboard.press("Enter");
      await page.waitForTimeout(900);
      const s = await state(page);
      assertWindow(s, "key");
      assertRim(s, "key", H >= 640);
      await shot(page, `${tag}-key-open`);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(500);
      assert.equal((await state(page)).phase, "closed");
    });

    /** Hold `term`, pull it past the commit size, release: returns the name's top before. */
    const goWide = async (term, path) => {
      const r = await place(page, term, { fraction: 0.62 });
      const x = r.x + r.width / 2;
      const y = r.y + r.height / 2;
      await touch.start(x, y);
      await page.waitForTimeout(900);
      for (let i = 1; i <= 8; i += 1) {
        await touch.move(x, y - 18 * i);
        await page.waitForTimeout(30);
      }
      await page.waitForTimeout(500);
      const wide = await state(page);
      assertWindow(wide, "wide");
      assert.equal(wide.ready, "true");
      assert.ok(wide.clip.d >= (W * 2) / 3 - 1, `commit at ⅔ of the width (${wide.clip.d})`);
      await touch.end();
      await page.waitForURL((url) => url.pathname === path, { timeout: 15000 });
      await ready(page);
      return r.y;
    };
    /** The ring is shown, ≥ 44 px, on screen and on top. */
    const ringShown = async () => {
      const ring = page.locator(".wp-return");
      await ring.waitFor({ state: "visible", timeout: 10000 });
      await page.waitForTimeout(800);
      const box = await ring.boundingBox();
      assert.ok(box.width >= 44 && box.height >= 44, `ring ${box.width}x${box.height}`);
      assert.ok(
        box.x >= 0 && box.y >= 0 && box.x + box.width <= W && box.y + box.height <= H,
        "ring off screen",
      );
      const top = await page.evaluate(
        ([x, y]) => Boolean(document.elementFromPoint(x, y)?.closest(".wp-return")),
        [box.x + box.width / 2, box.y + box.height / 2],
      );
      assert.ok(top, "another control covers the ring");
      assert.ok((await state(page)).overflow <= 0, "overflow on the record");
      return box;
    };
    const takeRing = async (box, term, recorded, path) => {
      await touch.start(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(50);
      await touch.end();
      await page.waitForURL((url) => url.pathname === path, { timeout: 15000 });
      await ready(page);
      await page.waitForTimeout(1500);
      const now = await term.boundingBox();
      assert.ok(
        now && Math.abs(now.y - recorded) <= 4,
        `back on the sentence: ${now?.y} vs ${recorded}`,
      );
    };

    await check(
      `B ${tag} released wide, it goes; the ring leads back to the sentence`,
      async () => {
        const recorded = await goWide(bell, "/riders/realm");
        const box = await ringShown();
        assert.ok((await assertRingClear(page, `${tag} realm`)).seated, "the ring sits on the orbit");
        await shot(page, `${tag}-arrived`);
        await takeRing(box, bell, recorded, "/world");
        await shot(page, `${tag}-returned`);
        assert.equal(await page.locator(".wp-return").count(), 0, "the ring stays behind");
      },
    );

    for (const [key, path, to] of [
      ["rex", "/world#wa-episode-01", "/managers/rex-loi"],
      ["yoake", "/world#wa-episode-03", "/characters/yoake-mamori"],
      ["chigiri", "/world#wa-episode-01", "/riders/leddic"],
    ]) {
      await check(`B ${tag} the way back sits clear of the words on ${to}`, async () => {
        await page.goto(`${base}${path}`);
        await ready(page);
        const term = page.locator(`a.wp-term[data-wp-term="${key}"]`).first();
        const r = await place(page, term, { fraction: 0.5 });
        await touch.start(r.x + r.width / 2, r.y + r.height / 2);
        await page.waitForTimeout(60);
        await touch.end();
        await page.waitForURL((url) => url.pathname === to, { timeout: 15000 });
        await ready(page);
        await ringShown();
        const where = await assertRingClear(page, `${tag} ${to}`);
        if (key !== "chigiri" || W >= 375) assert.ok(where.seated, "the ring has a seat");
        await shot(page, `${tag}-arrived-${key}`);
        if (!where.seated) {
          await assertCornerRingDims(page, `${tag} ${to}`, `${tag}-corner-ring-dimmed`);
          await assertLandingRead(page, `${tag} ${to}`);
        }
        if (key === "rex" && W < 375) {
          // 人物資料 opened from the orbit sends the ring to the corner with no
          // scroll, and that part's words arrive after it: they dim it too
          // (found at integration: it stayed whole over them).
          await page.evaluate(() =>
            document.getElementById("dossier-orbit-tab-dossier-index").click(),
          );
          await page.waitForTimeout(1200);
          const part = await ringPlace(page);
          const opacity = await page.evaluate(() =>
            Number(getComputedStyle(document.querySelector(".wp-return")).opacity),
          );
          assert.equal(part.seated, false, `${tag} ${to} 人物資料: the ring kept its seat`);
          if (part.core.length) {
            assert.equal(
              part.dimmed,
              true,
              `${tag} ${to} 人物資料: whole over [${part.core.slice(0, 3)}]`,
            );
            assert.ok(Math.abs(opacity - 0.58) < 0.02, `${tag} ${to} 人物資料: opacity ${opacity}`);
            await shot(page, `${tag}-corner-ring-dimmed-after-part`);
          } else if (!part.prose.length)
            assert.equal(
              part.dimmed,
              false,
              `${tag} ${to} 人物資料: dim with no body text under it`,
            );
          else
            console.log(
              `note ${tag} ${to} 人物資料: body text at the ring's rim only [${part.prose.slice(0, 3)}]`,
            );
        }
      });
    }
    await page.goto(`${base}/world#wa-episode-01`);
    await ready(page);

    if (W === 390) {
      await check(`B ${tag} the ring survives the record's own section jumps`, async () => {
        const recorded = await goWide(bell, "/riders/realm");
        await ringShown();
        await page.evaluate(() =>
          document.querySelector("#dossier-reader-link-identity-records")?.click(),
        );
        await page.waitForTimeout(1500);
        assert.match(page.url(), /#identity-records$/);
        const box = await ringShown();
        await assertRingClear(page, `${tag} realm#identity-records`);
        await takeRing(box, bell, recorded, "/world");
      });

      // Lead ruling (both features in one tree): on the rider side a 六詠 file
      // opens on 変身記録 by itself, but the window showed the person, so the
      // portal lands on the person part. Held and widened (the head has
      // arrived), and tapped in a fresh page with the record's chunk held back
      // (the head has not): both land on 人物紹介, and the ring leads back.
      await check(`B ${tag} on the rider side レックス・ロワ lands on the person`, async () => {
        const landed = async (on, label) => {
          await on.waitForTimeout(600);
          const at = await on.evaluate(() => {
            const nav = document.querySelector("main nav.dossier-orbit");
            return {
              side: document.documentElement.getAttribute("data-side"),
              hash: location.hash,
              part: nav?.getAttribute("data-part"),
              selected: nav?.querySelector('[role="tab"][aria-selected="true"]')?.id,
              profile: document.querySelector("#dossier-profile")?.checkVisibility() ?? false,
            };
          });
          assert.equal(at.side, "rider", `${label}: side`);
          assert.equal(at.hash, "#dossier-profile", `${label}: hash`);
          assert.equal(at.part, "dossier-profile", `${label}: the orbit's part`);
          assert.equal(at.selected, "dossier-orbit-tab-dossier-profile", `${label}: selected tab`);
          assert.ok(at.profile, `${label}: the person part is not shown`);
        };
        await page.evaluate((key) => localStorage.setItem(key, "rider"), CAST_SIDE_KEY);
        try {
          await page.goto(`${base}/world/ep/01`);
          await ready(page);
          const rex = page.locator('#ep-story a.wp-term[data-wp-term="rex"]').first();
          const recorded = await goWide(rex, "/managers/rex-loi");
          await landed(page, "held");
          await shot(page, `${tag}-rider-arrived-rex`);
          const box = await ringShown();
          assert.ok((await assertRingClear(page, `${tag} rider rex`)).seated, "the ring has a seat");
          await takeRing(box, rex, recorded, "/world/ep/01");
          await shot(page, `${tag}-rider-returned-rex`);

          const slow = await context.newPage();
          watch(slow, `B ${tag} rider slow head`);
          await slow.goto(`${base}/world/ep/01`);
          await ready(slow);
          // From here on, the record's module (its head) comes 1.5 s late.
          let held = 0;
          await slow.route(/manager-stub[^/]*\.(?:js|tsx)(?:$|\?)/, async (route) => {
            held += 1;
            await new Promise((resolve) => setTimeout(resolve, 1500));
            await route.continue();
          });
          const slowTouch = await touchDriver(context, slow);
          const term = slow.locator('#ep-story a.wp-term[data-wp-term="rex"]').first();
          const r = await place(slow, term, { fraction: 0.5 });
          await slowTouch.start(r.x + r.width / 2, r.y + r.height / 2);
          await slow.waitForTimeout(60);
          await slowTouch.end();
          await slow.waitForURL((url) => url.pathname === "/managers/rex-loi", { timeout: 15000 });
          await ready(slow);
          assert.ok(held > 0, "the record's chunk was not held back (the case under test)");
          await landed(slow, "tapped before the head");
          await slow.close();
        } finally {
          await page.evaluate((key) => localStorage.removeItem(key), CAST_SIDE_KEY);
        }
      });

      await check(`B ${tag} a name in a folded part comes back unfolded`, async () => {
        await page.goto(`${base}/world/ep/05`);
        await ready(page);
        await page.evaluate(() => {
          for (const details of document.querySelectorAll("#ep-story details")) details.open = true;
        });
        const yuma = page.locator('#ep-story details a.wp-term[data-wp-term="yuma"]').first();
        const recorded = await goWide(yuma, "/riders/saga");
        const box = await ringShown();
        await takeRing(box, yuma, recorded, "/world/ep/05");
        assert.equal(
          await page.evaluate(() => document.querySelector("#ep-story details")?.open),
          true,
        );
      });

      await check(`B ${tag} a press between two marked lines takes the nearer name`, async () => {
        await page.goto(`${base}/world#wa-episode-01`);
        await ready(page);
        const mamoru = page.locator('a.wp-term[data-wp-term="mamoru"]').first();
        const james = page.locator('a.wp-term[data-wp-term="james"]').first();
        const a = await place(page, mamoru, { fraction: 0.5 });
        const b = await james.boundingBox();
        const gap = b.y - a.y;
        assert.ok(gap > 10 && gap < 44, `the names sit on consecutive lines (${gap})`);
        const left = Math.max(a.x, b.x);
        const right = Math.min(a.x + a.width, b.x + b.width);
        assert.ok(right - left > 10, "the names overlap horizontally");
        const x = (left + right) / 2;
        const y = a.y + a.height / 2 + 10;
        const hit = await page.evaluate(
          ([x, y]) => document.elementFromPoint(x, y)?.closest("a.wp-term")?.dataset.wpTerm,
          [x, y],
        );
        assert.equal(hit, "james", "the later name's band is on top there (the case under test)");
        await touch.start(x, y);
        await page.waitForTimeout(60);
        await touch.end();
        await page.waitForURL("**/riders/argenome", { timeout: 15000 });
      });

      // The other kinds of record head, as the owner will see them.
      for (const [key, path] of [
        ["rex", "/world#wa-episode-01"],
        ["chigiri", "/world#wa-episode-01"],
        ["james", "/world#wa-episode-01"],
        ["yoake", "/world#wa-episode-03"],
      ]) {
        await check(`B ${tag} head ${key}`, async () => {
          await page.goto(`${base}${path}`);
          await ready(page);
          const term = page.locator(`a.wp-term[data-wp-term="${key}"]`).first();
          const r = await place(page, term, { fraction: 0.66 });
          const x = r.x + r.width / 2;
          const y = r.y + r.height / 2;
          await touch.start(x, y);
          await page.waitForTimeout(1200);
          assertWindow(await state(page), `${key} held`);
          if (key === "chigiri") {
            // The partner's own head has arrived (it alone carries a tag), and
            // it shows no call: that names レディック, which the records tell of
            // him only in EP.04. Held back until the owner rules.
            await page.waitForSelector(".wp-layer .wp-head-tag", {
              state: "attached",
              timeout: 5000,
            });
            assert.equal(
              await page.locator(".wp-layer .wp-head q").count(),
              0,
              "the partner's call is in the window",
            );
          }
          await shot(page, `${tag}-head-${key}-held`);
          for (let i = 1; i <= 4; i += 1) {
            await touch.move(x, y - 15 * i);
            await page.waitForTimeout(40);
          }
          await page.waitForTimeout(800);
          const wide = await state(page);
          assertWindow(wide, `${key} widened`);
          assert.equal(wide.ready, "false");
          await shot(page, `${tag}-head-${key}-widened`);
          await touch.end();
          await page.waitForTimeout(600);
        });
      }

      await check(`B ${tag} Back to the source drops the ring`, async () => {
        await page.goto(`${base}/world#wa-episode-01`);
        await ready(page);
        await goWide(bell, "/riders/realm");
        await ringShown();
        await page.goBack();
        await page.waitForURL(atPath("/world"), { timeout: 15000 });
        await ready(page);
        await page.goForward();
        await page.waitForURL("**/riders/realm", { timeout: 15000 });
        await ready(page);
        await page.waitForTimeout(800);
        assert.equal(await page.locator(".wp-return").count(), 0, "a stale ring came back");
      });
    }
    await context.close();
  }

  // A short phone (320x640, REVIEW-behaviour 5): the keyboard's window and a
  // hold pulled past commit keep the rim on screen.
  await check("B 320x640 keyboard and a long pull keep the rim on screen", async () => {
    const context = await phoneContext(320, 640);
    const page = await context.newPage();
    watch(page, "B 320x640");
    for (const path of ["/world#wa-episode-01", "/world/ep/01"]) {
      await page.goto(`${base}${path}`);
      await ready(page);
      const key = path.includes("/ep/") ? "yuma" : "bell";
      const term = page.locator(`a.wp-term[data-wp-term="${key}"]`).first();
      await place(page, term, { fraction: 0.5 });
      await term.focus();
      await page.keyboard.press("Enter");
      await page.waitForTimeout(900);
      const s = await state(page);
      assertWindow(s, `${path} key`);
      assertRim(s, `${path} key`, true);
      await shot(page, `320x640-key-${key}`);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(500);
    }
    const touch = await touchDriver(context, page);
    const bell = page.locator('a.wp-term[data-wp-term="bell"]').first();
    await page.goto(`${base}/world#wa-episode-01`);
    await ready(page);
    const r = await place(page, bell, { fraction: 0.5 });
    const x = r.x + r.width / 2;
    const y = r.y + r.height / 2;
    await touch.start(x, y);
    await page.waitForTimeout(900);
    for (let i = 1; i <= 12; i += 1) {
      await touch.move(x, y - 20 * i);
      await page.waitForTimeout(30);
    }
    await page.waitForTimeout(800);
    const far = await state(page);
    assertWindow(far, "320x640 far");
    assert.equal(far.ready, "true");
    assertRim(far, "320x640 far", false);
    for (let i = 11; i >= 0; i -= 1) {
      await touch.move(x, y - 20 * i);
      await page.waitForTimeout(30);
    }
    await page.waitForTimeout(700);
    await touch.end();
    await context.close();
  });

  // A tap goes (the link works like any link on the site).
  await check("B tap goes", async () => {
    const context = await phoneContext(390, 844);
    const page = await context.newPage();
    watch(page, "B tap");
    await page.goto(`${base}/world/ep/02`);
    await ready(page);
    const term = page.locator('a.wp-term[data-wp-term="reemu"]').first();
    const r = await place(page, term, { fraction: 0.5 });
    const touch = await touchDriver(context, page);
    await touch.start(r.x + r.width / 2, r.y + r.height / 2);
    await page.waitForTimeout(60);
    await touch.end();
    // A manager lands on its person part (lead ruling): the address carries #dossier-profile.
    await page.waitForURL("**/managers/reemu#dossier-profile", { timeout: 15000 });
    await context.close();
  });

  // Reduced motion and economy: the window is at full size on its first frame.
  for (const [label, extra, setup] of [
    ["reduced", { reducedMotion: "reduce" }, null],
    ["economy", {}, economy],
    ["full", {}, null],
  ]) {
    await check(`B 390 ${label} motion`, async () => {
      const context = await phoneContext(390, 844, extra);
      if (setup) await setup(context);
      const page = await context.newPage();
      watch(page, `B ${label}`);
      await page.goto(`${base}/world#wa-episode-01`);
      await ready(page);
      if (label === "economy")
        assert.equal(await page.locator("html").getAttribute("data-world-effects"), "economy");
      const bell = page.locator('a.wp-term[data-wp-term="bell"]').first();
      const r = await place(page, bell, { fraction: 0.62 });
      const touch = await touchDriver(context, page);
      const probe = page.evaluate(springProbe);
      await touch.start(r.x + r.width / 2, r.y + r.height / 2);
      const [first, second, settled] = await probe;
      if (label === "full")
        assert.ok(first < settled - 10, `the window springs open (${first} → ${settled})`);
      else
        assert.ok(
          Math.abs(first - settled) <= 1 && Math.abs(second - settled) <= 1,
          `no spring (${first}, ${second}, ${settled})`,
        );
      if (label === "economy") {
        const shadow = await page.evaluate(
          () => getComputedStyle(document.querySelector(".wp-chip")).boxShadow,
        );
        assert.equal(shadow, "none");
      }
      if (label !== "full") await shot(page, `390-held-${label}`);
      await touch.end();
      await context.close();
    });
  }

  // Tablets and a phone on its side: the commit size is reachable and on screen.
  for (const [W, H] of [
    [768, 1024],
    [844, 390],
  ]) {
    await check(`B ${W}x${H} wide touch reaches commit`, async () => {
      const context = await phoneContext(W, H);
      const page = await context.newPage();
      watch(page, `B ${W}x${H}`);
      await page.goto(`${base}/world#wa-episode-01`);
      await ready(page);
      const bell = page.locator('a.wp-term[data-wp-term="bell"]').first();
      const r = await place(page, bell, { fraction: 0.5 });
      const touch = await touchDriver(context, page);
      const x = r.x + r.width / 2;
      const y = r.y + r.height / 2;
      await touch.start(x, y);
      await page.waitForTimeout(900);
      const open = await state(page);
      assertWindow(open, `${W}x${H} open`);
      const [dx, dy] =
        open.place === "up"
          ? [0, -1]
          : open.place === "down"
            ? [0, 1]
            : open.place === "right"
              ? [1, 0]
              : [-1, 0];
      for (let i = 1; i <= 12; i += 1) {
        await touch.move(x + dx * 16 * i, y + dy * 16 * i);
        await page.waitForTimeout(30);
      }
      await page.waitForTimeout(600);
      const wide = await state(page);
      assertWindow(wide, `${W}x${H} wide`);
      assert.equal(wide.ready, "true", `${W}x${H}: commit not reached (${wide.clip.d})`);
      await shot(page, `${W}x${H}-wide`);
      await touch.end();
      await page.waitForURL("**/riders/realm", { timeout: 15000 });
      await context.close();
    });
  }
}

// ---------------------------------------------------------------- C: desktop
async function phaseC() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  watch(page, "C 1440");
  await page.goto(`${base}/world#wa-episode-01`);
  await ready(page);
  const bell = page.locator('a.wp-term[data-wp-term="bell"]').first();
  const phase = async () => (await state(page)).phase;

  await check("C 1440 dwell, wheel, Escape", async () => {
    const r = await place(page, bell, { fraction: 0.45 });
    await shot(page, "1440-closed");
    await page.mouse.move(r.x + 4, r.y + r.height / 2);
    await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2, { steps: 4 });
    await page.waitForTimeout(300);
    assert.equal(await phase(), "closed", "not before the dwell");
    await page.waitForTimeout(900);
    const open = await state(page);
    assertWindow(open, "dwell");
    assert.ok(["left", "right"].includes(open.place), `beside the line (${open.place})`);
    // The thread runs from the paragraph's edge, never through the sentence.
    const para = await bell.evaluate((node) => node.closest("p").getBoundingClientRect().toJSON());
    assert.ok(
      open.thread.right <= para.left + 1 || open.thread.left >= para.right - 1,
      `the thread crosses the paragraph (${Math.round(open.thread.left)}..${Math.round(open.thread.right)} vs ${Math.round(para.left)}..${Math.round(para.right)})`,
    );
    assert.equal(open.numeralShown, true, "the record's numeral shows at the opening size");
    await shot(page, "1440-held");
    await page.mouse.move(open.clip.cx, open.clip.cy, { steps: 6 });
    for (let i = 0; i < 2; i += 1) {
      await page.mouse.wheel(0, -100);
      await page.waitForTimeout(50);
    }
    await page.waitForTimeout(500);
    const wide = await state(page);
    assert.equal(wide.phase, "open");
    assert.ok(wide.clip.d > open.clip.d + 40, `wheel widens (${open.clip.d} → ${wide.clip.d})`);
    await shot(page, "1440-widened");
    const focusBefore = await page.evaluate(() => document.activeElement?.tagName);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
    assert.equal(await phase(), "closed");
    assert.equal(await page.evaluate(() => document.activeElement?.tagName), focusBefore);
    await page.mouse.move(5, 450);
    await page.waitForTimeout(200);
  });

  const dwell = async () => {
    const r = await place(page, bell, { fraction: 0.45 });
    await page.mouse.move(r.x + 4, r.y + r.height / 2);
    await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2, { steps: 4 });
    await page.waitForTimeout(1200);
    const s = await state(page);
    assertWindow(s, "dwell");
    return s;
  };

  await check("C 1440 the paragraph stays readable beside the window", async () => {
    const s = await dwell();
    const para = await bell.evaluate((node) => node.closest("p").getBoundingClientRect().toJSON());
    const { cx, cy, d } = s.clip;
    const nx = Math.max(para.left, Math.min(cx, para.right));
    const ny = Math.max(para.top, Math.min(cy, para.bottom));
    assert.ok(Math.hypot(cx - nx, cy - ny) >= d / 2 - 1, "the window covers the paragraph");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
    await page.mouse.move(5, 450);
  });

  await check("C 1440 a click on the window goes", async () => {
    const s = await dwell();
    await page.mouse.move(s.clip.cx, s.clip.cy, { steps: 6 });
    await page.mouse.click(s.clip.cx, s.clip.cy);
    await page.waitForURL("**/riders/realm", { timeout: 15000 });
    await ready(page);
    await page.goto(`${base}/world#wa-episode-01`);
    await ready(page);
  });

  await check("C 1440 the wheel widens it to the commit size and it goes", async () => {
    const s = await dwell();
    await page.mouse.move(s.clip.cx, s.clip.cy, { steps: 6 });
    for (let i = 0; i < 12 && !page.url().includes("/riders/"); i += 1) {
      await page.mouse.wheel(0, -120);
      await page.waitForTimeout(80);
    }
    await page.waitForURL("**/riders/realm", { timeout: 15000 });
    await ready(page);
    await page.goto(`${base}/world#wa-episode-01`);
    await ready(page);
  });

  await check("C 1440 a still pointer under scrolling text opens nothing", async () => {
    const r = await place(page, bell, { fraction: 0.45 });
    await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2 + 120);
    await page.waitForTimeout(100);
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(1200);
    assert.equal(await phase(), "closed");
  });

  await check("C 1440 keyboard Enter, Escape, Enter Enter", async () => {
    await place(page, bell, { fraction: 0.45 });
    await bell.focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(700);
    assertWindow(await state(page), "keyboard");
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.wpTerm), "bell");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
    assert.equal(await phase(), "closed");
    assert.equal(
      await page.evaluate(() => document.activeElement?.dataset.wpTerm),
      "bell",
      "focus returns to the name",
    );
    const recorded = (await bell.boundingBox()).y;
    await page.keyboard.press("Enter");
    await page.waitForTimeout(500);
    await page.keyboard.press("Enter");
    await page.waitForURL("**/riders/realm", { timeout: 15000 });
    await ready(page);
    const ring = page.locator(".wp-return");
    await ring.waitFor({ state: "visible", timeout: 10000 });
    await page.waitForTimeout(800);
    assert.ok((await assertRingClear(page, "1440 realm")).seated, "the ring sits on the orbit");
    await shot(page, "1440-arrived");
    await ring.focus();
    await page.keyboard.press("Enter");
    await page.waitForURL(atPath("/world"), { timeout: 15000 });
    await ready(page);
    await page.waitForTimeout(1500);
    const now = await bell.boundingBox();
    assert.ok(Math.abs(now.y - recorded) <= 4, `back on the sentence: ${now.y} vs ${recorded}`);
    assert.equal(
      await page.evaluate(() => document.activeElement?.dataset.wpTerm),
      "bell",
      "focus back on the name",
    );
    await shot(page, "1440-returned");
  });

  await check("C 1440 a window opened from the keyboard goes on a click", async () => {
    await page.goto(`${base}/world/ep/01`);
    await ready(page);
    const yuma = page.locator('a.wp-term[data-wp-term="yuma"]').first();
    await place(page, yuma, { fraction: 0.45 });
    await yuma.focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(800);
    const s = await state(page);
    assertWindow(s, "ep01 keyboard");
    const para = await yuma.evaluate((node) => node.closest("p").getBoundingClientRect().toJSON());
    assert.ok(
      s.thread.right <= para.left + 1 || s.thread.left >= para.right - 1,
      "the thread crosses the paragraph",
    );
    await shot(page, "1440-ep01-open");
    await page.mouse.move(s.clip.cx, s.clip.cy, { steps: 6 });
    await page.mouse.click(s.clip.cx, s.clip.cy);
    await page.waitForURL("**/riders/saga", { timeout: 15000 });
    await ready(page);
  });

  await check("C 1440 the focus ring is drawn on the words", async () => {
    for (const path of ["/world/ep/01", "/world#wa-episode-01"]) {
      await page.goto(`${base}${path}`);
      await ready(page);
      const yuma = page.locator('a.wp-term[data-wp-term="yuma"]').first();
      await place(page, yuma, { fraction: 0.45 });
      // Reach the name with Tab (a keyboard focus is :focus-visible).
      await yuma.evaluate((node) => {
        const all = [...document.querySelectorAll("a[href],button,[tabindex]")].filter(
          (el) => el.tabIndex >= 0 && el.getClientRects().length,
        );
        all[all.indexOf(node) - 1]?.focus();
      });
      await page.keyboard.press("Tab");
      await page.waitForTimeout(400);
      const ring = await yuma.evaluate((node) => ({
        focused: document.activeElement === node && node.matches(":focus-visible"),
        name: getComputedStyle(node).outlineStyle,
        shadow: getComputedStyle(node).boxShadow,
        words: getComputedStyle(node.querySelector("dw-u")).outlineStyle,
      }));
      assert.deepEqual(
        ring,
        { focused: true, name: "none", shadow: "none", words: "solid" },
        `${path}: ${JSON.stringify(ring)}`,
      );
    }
    await page.goto(`${base}/world#wa-episode-01`);
    await ready(page);
  });

  await check("C 1440 every marked name opens onto its own record's head", async () => {
    await page.goto(`${base}/world#wa-episode-01`);
    await ready(page);
    const keys = await page.evaluate(() => [
      ...new Set([...document.querySelectorAll("a.wp-term")].map((term) => term.dataset.wpTerm)),
    ]);
    const missing = [];
    for (const key of keys.filter((key) => key !== "yoake").concat("yoake")) {
      if (key === "yoake") {
        await page.goto(`${base}/world#wa-episode-03`);
        await ready(page);
      }
      const term = page.locator(`a.wp-term[data-wp-term="${key}"]`).first();
      await place(page, term, { fraction: 0.45 });
      await term.focus();
      await page.keyboard.press("Enter");
      await page.waitForFunction(
        () => {
          const head = document.querySelector(".wp-head");
          return (
            head &&
            !head.classList.contains("is-pending") &&
            head.querySelector(".wp-head-card img")?.complete
          );
        },
        null,
        { timeout: 10000 },
      );
      const head = await page.evaluate(() => ({
        numeral: document.querySelector(".wp-head-numeral")?.textContent ?? null,
        name: document.querySelector(".wp-head-name")?.textContent ?? "",
        title: document.querySelector(".wp-head-title")?.textContent ?? null,
        img: document.querySelector(".wp-head-card img")?.getAttribute("src") ?? "",
      }));
      const nameOk =
        head.name.replace(/\s+/g, "") === (await term.textContent()).replace(/\s+/g, "");
      // 夜明護尊's page exports no head (the light head: his picture and name).
      if (!nameOk || (key !== "yoake" && (!head.numeral || !head.title)) || !head.img)
        missing.push(`${key}: ${JSON.stringify(head)}`);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(400);
    }
    assert.deepEqual(missing, [], "a name fell back to the light head");
    // /world holds all six records: eleven of the thirteen names are marked
    // (ルナ・アレイン and テラ・アレイン never appear by their formal names).
    assert.equal(keys.length, 11, `marked names on /world (${keys.join(", ")})`);
  });

  await check("C 1440 a partner lands on its own part of the shared dossier", async () => {
    await page.goto(`${base}/world#wa-episode-01`);
    await ready(page);
    const chigiri = page.locator('a.wp-term[data-wp-term="chigiri"]').first();
    await place(page, chigiri, { fraction: 0.45 });
    await chigiri.focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(900);
    const name = await page.evaluate(() => document.querySelector(".wp-head-name")?.textContent);
    assert.equal(name, "無神 千桐");
    await page.keyboard.press("Enter");
    await page.waitForURL("**/riders/leddic#identity-records", { timeout: 15000 });
    await ready(page);
  });
  await context.close();
}

// ---------------------------------------------------------------- D: idle
async function phaseD() {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  await context.addInitScript(() => {
    const w = window;
    w.__wpIdle = [];
    const mine = () => /word-portal/.test(new Error().stack ?? "");
    for (const name of ["requestAnimationFrame", "setTimeout", "setInterval"]) {
      const original = w[name].bind(w);
      w[name] = (...args) => {
        if (w.__wpCount && mine()) w.__wpIdle.push(name);
        return original(...args);
      };
    }
    const add = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (type, listener, options) {
      if ((this === document || this === window) && mine())
        w.__wpIdle.push(`${this === window ? "window" : "document"}:${type}`);
      return add.call(this, type, listener, options);
    };
  });
  const page = await context.newPage();
  watch(page, "D idle");
  for (const path of ["/world#wa-episode-01", "/world/ep/01", "ring"]) {
    await check(`D idle ${path}`, async () => {
      if (path === "ring") {
        // A record with the way back shown, reached through a name.
        await page.goto(`${base}/world#wa-episode-01`);
        await ready(page);
        const bell = page.locator('a.wp-term[data-wp-term="bell"]').first();
        await place(page, bell, { fraction: 0.5 });
        await bell.evaluate((node) => node.click());
        await page.waitForURL("**/riders/realm", { timeout: 15000 });
        await ready(page);
        await page.locator(".wp-return").waitFor({ state: "visible", timeout: 10000 });
      } else {
        await page.goto(`${base}${path}`);
        await ready(page);
      }
      if (path.startsWith("/world")) {
        await page.waitForFunction(() => document.querySelector(".wp-layer"), null, {
          timeout: 15000,
        });
      }
      if (path.startsWith("/world")) {
        // Control: the instrumentation does see the portal's own frames.
        const term = page.locator("a.wp-term").first();
        await place(page, term, { fraction: 0.5 });
        await page.evaluate(() => {
          window.__wpIdle.length = 0;
          window.__wpCount = true;
        });
        await term.focus();
        await page.keyboard.press("Enter");
        await page.waitForTimeout(600);
        await page.keyboard.press("Escape");
        await page.waitForTimeout(900);
        const seen = await page.evaluate(() => window.__wpIdle.slice());
        assert.ok(
          seen.includes("requestAnimationFrame") &&
            seen.some((call) => call.startsWith("document:")),
          `control saw ${seen.join(", ")}`,
        );
        await page.evaluate(() => document.activeElement?.blur());
      }
      await page.evaluate(() => {
        window.__wpIdle.length = 0;
        window.__wpCount = true;
      });
      await page.waitForTimeout(5000);
      const calls = await page.evaluate(() => window.__wpIdle.slice());
      assert.deepEqual(calls, [], `portal work while idle: ${calls.join(", ")}`);
    });
  }
  await context.close();
}

if (phases.includes("A")) await phaseA();
if (engine === "chromium") {
  if (phases.includes("B")) await phaseB();
  if (phases.includes("C")) await phaseC();
  if (phases.includes("D")) await phaseD();
}
await check("console", async () => assert.deepEqual(consoleErrors, []));
await browser.close();
if (failures.length) {
  console.error(`word portal: ${failures.length} failure(s)`);
  process.exit(1);
}
console.log("word portal: ok");
