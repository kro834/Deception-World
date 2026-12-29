#!/usr/bin/env node
// 言葉の覗き穴 (word portal), batches 1 and 2: the browser check.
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
//   Batch 2 (PLAN-B2): A also covers the /world registers, the episode teasers
//   and the dossiers' sections, counts marks per kind, checks the spoiler gate
//   on the served pages and the short names' 44 px targets.
//   A (both engines) also: a name the page scrolls under a resting pointer
//   opens nothing, and the reader's own move then opens it.
//   E  a place's or a term's window: its plate and its own text only, each
//      sentence whole inside the hole at 12 px or more, in reading order.
//   F  go and return for the new destinations (same page on /world, across
//      pages from /world/ep/NN; forms to the archive).
//   G  density: the most marks in one screen of each surface.
//   H  the discussion UI: no mark, no window and no restyle inside it
//      (comments stubbed, never posted).
//   Every step checks for horizontal overflow; any console error fails.
// Prints "word portal: ok" or exits 1.
//   BASE_URL=http://127.0.0.1:8941 [BASE_RECORD=<json>] [RECORD=<json>]
//   [BASE_H=<json>] [RECORD_H=<json>] [PHASES=A,B,C,D,E,F,G,H]
//   [CAPTURE_DIR=<dir>] [CAST_SIDE=rider] PW_BROWSER_CHANNEL=chrome node scripts/verify-word-portal.mjs
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, webkit } from "playwright";
import {
  WORLD_BRIEF,
  WORLD_CAST_ROSTER,
  WORLD_EPISODE_NOTES,
  WORLD_GLOSSARY,
  WORLD_LOCATIONS,
} from "../src/components/world/world-annex-data.ts";
import { EPISODE_ROUTE_META } from "../src/lib/episode-route-meta.ts";
import { worldEpisodeSceneId } from "../src/lib/episode-scene-paths.ts";
import {
  commitSize,
  DWELL_MS,
  PLATE_AIR,
  PLATE_INSET,
  plateRoom,
  TEXT_INSET,
} from "../src/lib/word-portal-geometry.ts";
import { WORD_PORTAL_PROSE_SELECTOR } from "../src/lib/word-portal-return.ts";

const base = process.env.BASE_URL || "http://127.0.0.1:8941";
const phases = (process.env.PHASES || "A,B,C,D,E,F,G,H").split(",");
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

const isReady = () =>
  document.documentElement.dataset.scrollMotionReady === "true" &&
  !document.documentElement.hasAttribute("data-loading") &&
  !document.documentElement.hasAttribute("data-route-scroll-settling");

async function ready(page) {
  if (engine === "webkit") await readyInWebKit(page);
  else await page.waitForFunction(isReady, null, { timeout: 30000 });
  await page.waitForTimeout(250);
}

// Playwright's WebKit can stop drawing a visible page for seconds. A direct
// link's alignment counts frames, so the page then stays "settling" and a wait
// by the clock alone would not end either. A mouse's move (no button: not a
// reader's gesture to the page) gets it drawn again. Move only when no frame
// came at all, so a page that never settles still fails. Same conditions, 30 s.
async function readyInWebKit(page) {
  const started = Date.now();
  const deadline = started + 30000;
  const stops = [];
  for (let look = started + 3000; ; look = Date.now() + 1000) {
    const until = Math.min(look, deadline);
    try {
      await page.waitForFunction(isReady, null, {
        timeout: Math.max(1, until - Date.now()),
        polling: 100,
      });
      if (stops.length)
        console.log(`webkit: frames had stopped on ${page.url()} (looked at ${stops.join(", ")} ms)`);
      return;
    } catch (error) {
      if (error.name !== "TimeoutError") throw error;
    }
    const state = await page.evaluate(async () => {
      const root = document.documentElement;
      const drawn = await new Promise((resolve) => {
        requestAnimationFrame(() => resolve(true));
        setTimeout(() => resolve(false), 500);
      });
      return {
        drawn,
        motionReady: root.dataset.scrollMotionReady === "true",
        loading: root.hasAttribute("data-loading"),
        settling: root.hasAttribute("data-route-scroll-settling"),
      };
    });
    if (Date.now() >= deadline)
      throw new Error(
        `not ready in 30 s: ${JSON.stringify(state)}, frames stopped at [${stops.join(", ")}] ms`,
      );
    if (!state.drawn) {
      stops.push(Date.now() - started);
      await page.mouse.move(0, 0);
      await page.mouse.move(1, 1);
    }
  }
}

const episodeNumbers = EPISODE_ROUTE_META.map(({ no }) => no);
const teaserNumbers = episodeNumbers.slice(0, -1);
const SURFACES = [
  { name: "world", path: "/world#episode-notes", selector: ".wa-episode-synopsis > p" },
  ...episodeNumbers.map((no) => ({
    name: `ep${no}`,
    path: `/world/ep/${no}`,
    // The monograph aside repeats the title and setting in its own two
    // paragraphs. Read the actual story, including the folded continuation.
    selector: "#ep-story .ep-prose > p",
  })),
  // Batch 2: the /world annex registers, the episode teasers and the dossiers'
  // sections (ids and the surfaces' own classes only: never .ep-section or main p).
  { name: "glossary", path: "/world#glossary", selector: ".wa-glossary dd > p.wa-prose" },
  { name: "brief", path: "/world#world-brief", selector: ".wa-brief .wa-prose" },
  { name: "locations", path: "/world#world-brief", selector: ".wa-locations li > p" },
  { name: "death", path: "/world#cast-roster", selector: ".wa-person-death > p" },
  { name: "profile", path: "/world#cast-roster", selector: ".wa-profile-body > p.wa-prose" },
  ...teaserNumbers.map((no) => ({
    name: `teaser${no}`,
    path: `/world/ep/${no}`,
    selector: "#ep-next .ep-next-teaser",
  })),
  ...[
    "/managers/rex-loi",
    "/managers/shuza",
    "/managers/reemu",
    "/managers/opus",
    "/managers/zeus",
    "/characters/yoake-mamori",
    "/characters/dante",
  ].map((path) => ({
    name: `dossier-${path.split("/")[2]}`,
    path,
    selector: ".manager-copy-body > p",
  })),
];

/** Per paragraph: its text, its markup without the name links, and where each unit sits. */
async function readSurface(page, selector) {
  // Opening the folded records reflows the page and plays their opening
  // (a fold's text is scaled for a moment, its fonts and phrases settle), and
  // WebKit's scroll anchoring moves the scroll under a read made in the same
  // task (rects read a moment apart then differ by a pixel). So open first,
  // and read once what is read has stopped changing.
  await page.evaluate(async (selector) => {
    for (const details of document.querySelectorAll("#ep-story details, details.wa-profile"))
      details.open = true;
    // A glossary card the reader has seen skips its paint once it is off
    // screen (styles-world-common.css: content-visibility: auto while the
    // page has no :target), and innerText of a skipped card is "" in both
    // engines. The read wants every card's words wherever the page stands,
    // so the cards take the sheet's own switch (2026-12-04: a WebKit record
    // at 320 read the two cards seen on arrival as empty).
    for (const card of document.querySelectorAll(".wa-glossary > div")) card.dataset.cv = "off";
    await document.fonts.ready;
    await new Promise((resolve) => {
      let last = "";
      let same = 0;
      let frames = 0;
      const tick = () => {
        const now = [
          document.documentElement.scrollHeight,
          window.scrollY,
          ...[...document.querySelectorAll(selector)].map((p) => {
            const box = p.getBoundingClientRect();
            return `${box.width.toFixed(2)}x${box.height.toFixed(2)}`;
          }),
        ].join("|");
        same = now === last ? same + 1 : 0;
        last = now;
        frames += 1;
        if (same >= 20 || frames > 300) resolve();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }, selector);
  return page.evaluate((selector) => {
    return [...document.querySelectorAll(selector)].map((p) => {
      const clone = p.cloneNode(true);
      for (const a of clone.querySelectorAll("a.wp-term")) a.replaceWith(...a.childNodes);
      const box = p.getBoundingClientRect();
      return {
        id: p.id,
        text: p.textContent,
        inner: p.innerText,
        html: clone.innerHTML,
        height: Math.round(box.height * 2) / 2,
        units: [...p.querySelectorAll("dw-u")].map((u) => {
          const r = u.getBoundingClientRect();
          return [Math.round((r.left - box.left) * 2) / 2, Math.round((r.top - box.top) * 2) / 2];
        }),
        terms: p.querySelectorAll("a.wp-term").length,
        kinds: [...p.querySelectorAll("a.wp-term")].map((a) =>
          a.dataset.wpTerm.includes(":") ? a.dataset.wpTerm.split(":")[0] : "person",
        ),
        keys: [...p.querySelectorAll("a.wp-term")].map((a) => a.dataset.wpTerm),
      };
    });
  }, selector);
}

/** Independently pinned in word-portal.test.mjs, including EP.07. */
const SYNOPSIS_MARKS = { person: 29, place: 12, term: 15, form: 1 };
const kindCount = (paragraphs) => {
  const out = { person: 0, place: 0, term: 0, form: 0 };
  for (const p of paragraphs) for (const kind of p.kinds) out[kind] += 1;
  return out;
};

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
    if (name === "glossary") return WORLD_GLOSSARY.flatMap((entry) => entry.body);
    if (name === "brief") return WORLD_BRIEF.flatMap((entry) => entry.body);
    if (name === "locations") return WORLD_LOCATIONS.map((place) => place.text);
    if (name === "death")
      return WORLD_CAST_ROSTER.flatMap((entry) =>
        entry.death ? [entry.death.incident, entry.death.later].filter(Boolean) : [],
      );
    if (name === "profile")
      return WORLD_CAST_ROSTER.flatMap((entry) =>
        entry.profile.filter((item) => !item.by).map((item) => item.text),
      );
    if (name.startsWith("teaser")) {
      const index = WORLD_EPISODE_NOTES.findIndex((episode) => `teaser${episode.no}` === name);
      return [WORLD_EPISODE_NOTES[index + 1].synopsis[0]];
    }
    // The dossiers' sections are compared with the baseline record only.
    if (name.startsWith("dossier-")) return null;
    return WORLD_EPISODE_NOTES.find((episode) => `ep${episode.no}` === name)?.synopsis ?? [];
  };
  const summary = {};
  for (const [key, paragraphs] of Object.entries(record)) {
    await check(`A ${key}`, async () => {
      assert.ok(paragraphs.length > 0, "no paragraphs");
      for (const p of paragraphs)
        assert.equal(p.text.replace(/\s+/g, ""), p.inner.replace(/\s+/g, ""));
      const words = expected(key);
      if (words) assert.deepEqual(paragraphs.map((p) => p.text), words, "the words are the records' own");
      if (/^ep\d{2}@/.test(key)) {
        assert.deepEqual(
          paragraphs.map((p) => p.id),
          words.map((_, index) => worldEpisodeSceneId(index)),
          "all story paragraphs appear in scene order",
        );
      }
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
        kinds: kindCount(paragraphs),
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
  await check("A marks", async () => {
    assert.deepEqual(episodeNumbers, WORLD_EPISODE_NOTES.map(({ no }) => no), "all public stories");
    for (const width of widths) {
      const world = record[`world@${width}`];
      const stories = episodeNumbers.flatMap((no) => record[`ep${no}@${width}`]);
      assert.deepEqual(kindCount(world), SYNOPSIS_MARKS, `world@${width}`);
      assert.deepEqual(kindCount(stories), SYNOPSIS_MARKS, `all episode pages @${width}`);
      assert.deepEqual(
        stories.map((p) => p.keys),
        world.map((p) => p.keys),
        `the same names in each paragraph @${width}`,
      );
    }
  });
  // The /world registers (B3): 用語集 5, 世界と組織 3, 舞台 5, 人物一覧 12 (death 3 + profiles 9).
  await check("A marks (registers)", async () => {
    const marks = Object.fromEntries(
      ["glossary", "brief", "locations", "death", "profile"].map((name) => [
        name,
        summary[`${name}@390`]?.terms,
      ]),
    );
    assert.deepEqual(marks, { glossary: 5, brief: 3, locations: 5, death: 3, profile: 9 });
  });
  // The dossiers' sections (B6): rex-loi 3, shuza 3, reemu 1 (a form), opus 1,
  // zeus 0, yoake-mamori 1, dante 2 = 11.
  await check("A marks (dossiers)", async () => {
    const marks = Object.fromEntries(
      ["rex-loi", "shuza", "reemu", "opus", "zeus", "yoake-mamori", "dante"].map((id) => [
        id,
        summary[`dossier-${id}@390`]?.terms,
      ]),
    );
    assert.deepEqual(marks, {
      "rex-loi": 3,
      shuza: 3,
      reemu: 1,
      opus: 1,
      zeus: 0,
      "yoake-mamori": 1,
      dante: 2,
    });
  });
  // The teasers (B4): 12 marks, people 6, places 5, terms 1 — the one term is
  // ネクストピース on /world/ep/03, which prints EP.04 ¶1.
  await check("A marks (teasers)", async () => {
    const kinds = { person: 0, place: 0, term: 0, form: 0 };
    for (const [index, no] of teaserNumbers.entries()) {
      for (const kind of Object.keys(kinds)) kinds[kind] += summary[`teaser${no}@390`].kinds[kind];
      for (const width of widths)
        assert.deepEqual(
          record[`teaser${no}@${width}`].flatMap((p) => p.keys),
          record[`ep${episodeNumbers[index + 1]}@${width}`][0].keys,
          `teaser on EP.${no} and the next story's opening @${width}`,
        );
    }
    assert.deepEqual(kinds, { person: 6, place: 5, term: 1, form: 0 });
    const keys = record["teaser03@390"].flatMap((p) => p.keys);
    assert.deepEqual(
      keys.filter((key) => key === "term:ネクストピース"),
      ["term:ネクストピース"],
      "/world/ep/03's teaser",
    );
  });

  // Every mark on every surface is drawn as the batch 1 mark (hairline, the
  // prose's colour, no underline) and is what a press at its middle meets
  // (nothing lies over it: a card's own link, a floating control).
  // /managers/zeus is wrapped and holds no mark (R4).
  // A dossier opens on 人物紹介; its sections are the 人物資料 part (#dossier-index).
  const MARK_PAGES = [...new Set(SURFACES.map((surface) => surface.path.split("#")[0]))]
    .filter((path) => path !== "/managers/zeus")
    .map((path) => (/^\/(?:managers|characters)\//.test(path) ? `${path}#dossier-index` : path));
  for (const width of [320, 390, 1440]) {
    const context = await browser.newContext({
      viewport: { width, height: width === 1440 ? 900 : 844 },
      ...(width < 900 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
    });
    const page = await context.newPage();
    for (const path of MARK_PAGES) {
      await check(`A every mark drawn and hit ${path}@${width}`, async () => {
        await page.goto(`${base}${path}`);
        await ready(page);
        const bad = await page.evaluate(() => {
          for (const details of document.querySelectorAll("#ep-story details, details.wa-profile"))
            details.open = true;
          const out = [];
          let seen = 0;
          for (const node of document.querySelectorAll("a.wp-term")) {
            const words = node.querySelector("dw-u");
            if (!words?.getClientRects().length) continue;
            seen += 1;
            const style = getComputedStyle(node);
            const prose = getComputedStyle(node.closest("p"));
            const name = node.textContent;
            if (!/linear-gradient/.test(style.backgroundImage)) out.push(`${name}: no hairline`);
            if (style.color !== prose.color) out.push(`${name}: colour ${style.color} ≠ ${prose.color}`);
            if (style.textDecorationLine !== "none") out.push(`${name}: underlined`);
            words.scrollIntoView({ block: "center", behavior: "instant" });
            const r = words.getClientRects()[0];
            const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            if (hit?.closest("a.wp-term") !== node)
              out.push(`${name}: a press meets ${hit ? `${hit.tagName}.${String(hit.className).slice(0, 24)}` : "nothing"}`);
          }
          return { out, seen };
        });
        assert.ok(bad.seen > 0, "no marks");
        assert.deepEqual(bad.out, [], bad.out.join(" | "));
      });
    }
    await context.close();
  }

  // WebKit: the plate's text is set in the round (shape-outside with a
  // gradient), its first line right under the plate.
  if (engine === "webkit")
    await check("A WebKit: the plate's text is set in the round", async () => {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const page = await context.newPage();
      await page.goto(`${base}/world#episode-notes`);
      await ready(page);
      const term = page.locator('#wa-episode-01 a.wp-term[data-wp-term="place:碧栄"]').first();
      await term.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
      await page.waitForTimeout(400);
      await term.focus();
      await page.keyboard.press("Enter");
      await page.waitForTimeout(900);
      const view = await page.evaluate(() => {
        const head = document.querySelector(".wp-layer .wp-head");
        const k = head.getBoundingClientRect().width / head.offsetWidth;
        const card = head.querySelector(".wp-head-card").getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(head.querySelector(".wp-head-text [data-wp-block]"));
        const lines = [...range.getClientRects()];
        return {
          gap: (lines[0].top - card.bottom) / k,
          widths: lines.map((line) => Math.round(line.width / k)),
        };
      });
      assert.ok(view.gap >= 0 && view.gap <= 24, `the text starts ${view.gap.toFixed(1)} px under the plate`);
      await page.keyboard.press("Escape");
      await context.close();
    });

  // The spoiler gate on the served pages (PLAN-B2 §2.6): ネクストピース is not
  // marked in EP.03's record, before hydration and after.
  await check("A the spoiler gate on the pages", async () => {
    for (const javaScriptEnabled of [false, true]) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        javaScriptEnabled,
      });
      const page = await context.newPage();
      for (const [path, scope] of [
        ["/world#episode-notes", "#wa-episode-03"],
        ["/world/ep/03", "#ep-story"],
      ]) {
        await page.goto(`${base}${path}`, { waitUntil: "load" });
        if (javaScriptEnabled) await ready(page);
        const found = await page.evaluate(
          (scope) => ({
            gated: document.querySelectorAll(`${scope} a.wp-term[data-wp-term="term:ネクストピース"]`)
              .length,
            words: (document.querySelector(scope)?.textContent ?? "").includes("ネクストピース"),
          }),
          scope,
        );
        assert.ok(found.words, `${path}: the record names ネクストピース`);
        assert.equal(found.gated, 0, `${path} (js ${javaScriptEnabled}): ネクストピース is marked`);
      }
      await context.close();
    }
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
      // A page with no mark (/managers/zeus; /world/ep/05's teaser) has neither (R4).
      if (view.terms) {
        assert.ok(view.sheet, `${surface.name}: sheet in <head>`);
        assert.match(view.hairline, /linear-gradient/, `${surface.name}: hairline before hydration`);
      }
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
    for (const path of ["/world#wa-episode-01", "/world/ep/01", "/world/ep/03"]) {
      await page.goto(`${base}${path}`);
      await ready(page);
      await page.evaluate(() => {
        for (const details of document.querySelectorAll("#ep-story details")) details.open = true;
      });
      const term = page
        .locator(':is(#episode-notes, #ep-story) a.wp-term:is([data-wp-term="bell"], [data-wp-term="roa"])')
        .first();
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
            .map(([name, r]) => `${name} ${r.width}x${r.height}`),
        );
        assert.deepEqual(small, [], small.join(" | "));
      });
      // A name narrower than 44 px (碧栄, 脚本) widens its target about its
      // middle (PLAN-B2 §14 risk 3): inside its column's padding box, hit at
      // both edges, overlapping no other name's target, no overflow.
      await check(`A short names' targets ${path}@${width}`, async () => {
        const bad = await page.evaluate(() => {
          // The roster's profiles open (their names are targets too).
          for (const details of document.querySelectorAll("details.wa-profile")) details.open = true;
          const out = [];
          const targets = [...document.querySelectorAll("a.wp-term")].filter(
            (node) => node.getClientRects().length,
          );
          for (const node of targets.filter((n) => n.hasAttribute("data-wp-short"))) {
            const rects = [...node.getClientRects()];
            const r = rects[0];
            // The column's padding box: the record's section (its gutter is
            // the section's padding), and the screen.
            const column = node.closest("section, article").getBoundingClientRect();
            if (r.width < 44) out.push(`${node.textContent} ${r.width.toFixed(1)} wide`);
            if (
              r.left < Math.max(0, column.left) - 0.5 ||
              r.right > Math.min(innerWidth, column.right) + 0.5
            )
              out.push(`${node.textContent} leaves its column (${r.left.toFixed(1)}..${r.right.toFixed(1)})`);
            node.scrollIntoView({ block: "center", behavior: "instant" });
            const q = node.getClientRects()[0];
            const y = q.top + q.height / 2;
            for (const x of [q.left + 1, q.right - 1])
              if (document.elementFromPoint(x, y)?.closest("a.wp-term") !== node)
                out.push(`${node.textContent} not hit at x ${x.toFixed(0)}`);
            for (const other of targets) {
              if (other === node) continue;
              // On the same line (the lines' 44 px bands overlap by design;
              // the nearer line's name takes the press).
              for (const o of other.getClientRects())
                if (
                  Math.abs(o.top + o.height / 2 - y) < 4 &&
                  o.left < q.right - 0.5 &&
                  o.right > q.left + 0.5
                )
                  out.push(`${node.textContent} overlaps ${other.textContent}`);
            }
          }
          if (document.documentElement.scrollWidth > innerWidth) out.push("horizontal overflow");
          return out;
        });
        assert.deepEqual(bad, [], bad.join(" | "));
      });
      if (path === "/world#wa-episode-01") {
        await check(`A fallback face keeps the story targets at 44 px @${width}`, async () => {
          const style = await page.addStyleTag({ content: '#episode-notes { font-family: Arial, sans-serif !important }' });
          try {
            const { count, small, overflow } = await page.evaluate(async () => {
              await document.fonts.ready;
              const names = [...document.querySelectorAll("#episode-notes .wa-episode-synopsis a.wp-term")];
              const small = names.flatMap((name) => {
                const box = name.getBoundingClientRect();
                return box.width < 44 || box.height < 44
                  ? [`${name.textContent} ${box.width.toFixed(2)}×${box.height.toFixed(2)}`]
                  : [];
              });
              return { count: names.length, small, overflow: document.documentElement.scrollWidth - innerWidth };
            });
            assert.equal(count, Object.values(SYNOPSIS_MARKS).reduce((sum, n) => sum + n, 0));
            assert.deepEqual(small, [], small.join(" | "));
            assert.ok(overflow <= 0, `horizontal overflow ${overflow}`);
          } finally {
            await style.evaluate((node) => node.remove());
          }
        });
      }
    }
    await context.close();
  }

  // A name takes the press where it is drawn, in the state a reader meets
  // first (the roster's folds closed): nothing of the page lies over its
  // words. Final review 2026-12-04, S3: a roster card's press area for its
  // file (a 4:5 box over the face) reached onto 天守閣 on シュザ's card from
  // 1280 px on, and the name took no hover or press.
  for (const [width, height] of [
    [1440, 900],
    [1280, 800],
    [390, 844],
  ]) {
    const context = await browser.newContext(
      width < 900
        ? { viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
        : { viewport: { width, height } },
    );
    const page = await context.newPage();
    for (const path of ["/world", "/world/ep/01", "/world/ep/03"]) {
      await page.goto(`${base}${path}`);
      await ready(page);
      await page.waitForSelector("a.wp-term", { state: "attached", timeout: 30000 });
      await page.waitForTimeout(600);
      await check(`A every drawn name takes the press ${path}@${width}`, async () => {
        const result = await page.evaluate(async () => {
          const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
          const misses = (node) => {
            const out = [];
            const range = document.createRange();
            range.selectNodeContents(node);
            for (const r of range.getClientRects()) {
              if (r.width < 1) continue;
              for (const f of [0.15, 0.5, 0.85]) {
                const hit = document.elementFromPoint(r.left + r.width * f, r.top + r.height / 2);
                if (hit && node.contains(hit)) continue;
                out.push(
                  `${node.textContent} under ${hit ? `${hit.tagName.toLowerCase()}.${String(hit.className?.baseVal ?? hit.className).slice(0, 24)}` : "nothing"}`,
                );
              }
            }
            return out;
          };
          const under = [];
          let names = 0;
          for (const node of document.querySelectorAll("a.wp-term")) {
            // Drawn: not in a closed fold (its boxes exist there, unpainted).
            if (!node.getClientRects().length || node.closest("details:not([open])")) continue;
            if (node.checkVisibility && !node.checkVisibility({ checkVisibilityCSS: true }))
              continue;
            names += 1;
            node.scrollIntoView({ block: "center", behavior: "instant" });
            let bad = misses(node);
            // A reveal or the page's own chrome may still be moving after the
            // jump: a miss counts only if it stays for a second.
            for (let n = 0; bad.length && n < 10; n += 1) {
              await sleep(100);
              bad = misses(node);
            }
            under.push(...bad);
          }
          window.scrollTo({ top: 0, behavior: "instant" });
          return { names, under: [...new Set(under)] };
        });
        assert.ok(result.names > 0, "no drawn name");
        assert.deepEqual(result.under, []);
      });
    }
    await context.close();
  }

  // A name the page scrolls under a resting pointer opens nothing: the reader
  // did not point at it. WebKit sends a move of its own at the resting place
  // about 85 ms after a scroll ends, and the window opened by itself 0.6 s
  // later (2026-12-04; Chrome sends no move there). The reader's own move
  // onto the name still opens it. The windows' code arrives after the page
  // (the gate loads it once a page has a name): with `held`, the pointer
  // comes to rest before it does, and is as much at rest.
  const HOST = /\/assets\/word-portal-host-[^/]+\.js$/;
  const NAME = ':is(#episode-notes, #ep-story) a.wp-term[data-wp-term="bell"]';
  const restingPointer = async (label, held) => {
    // A context of its own: a host chunk the engine has cached is not held.
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    let release = () => {};
    try {
      const page = await context.newPage();
      if (held) {
        const gate = new Promise((resolve) => (release = resolve));
        await context.route(HOST, async (route) => {
          await gate;
          await route.continue();
        });
      }
      const bell = page.locator(NAME).first();
      const phase = async () => (await state(page)).phase;
      const centre = () =>
        bell.evaluate((node) => {
          const r = node.getBoundingClientRect();
          return r.top + r.height / 2;
        });
      await page.goto(`${base}/world#wa-episode-01`);
      await ready(page);
      if (!held) await page.waitForSelector(".wp-layer", { state: "attached", timeout: 30000 });
      // The pointer comes to rest above the name, off every name.
      const r = await place(page, bell, { fraction: 0.55 });
      const x = r.x + r.width / 2;
      const y = await page.evaluate(
        ([x, y]) =>
          [120, 96, 144, 168, 72]
            .map((up) => y - up)
            .find((at) => !document.elementFromPoint(x, at)?.closest("a.wp-term")),
        [x, r.y + r.height / 2],
      );
      assert.ok(y, `${label}: no place off the names above the name`);
      await page.mouse.move(x - 40, y - 8);
      await page.mouse.move(x, y, { steps: 3 });
      if (held) {
        assert.equal(
          await page.locator(".wp-layer").count(),
          0,
          `${label}: the windows' code is held back`,
        );
        release();
        await page.waitForSelector(".wp-layer", { state: "attached", timeout: 30000 });
      }
      await page.waitForTimeout(400);
      // The name comes under it: the wheel, then what is left of the way.
      const from = await page.evaluate(() => scrollY);
      await page.mouse.wheel(0, Math.round((await centre()) - y));
      await page.waitForFunction((from) => scrollY !== from, from, { timeout: 5000 });
      await page.waitForTimeout(400);
      const left = (await centre()) - y;
      if (Math.abs(left) > 2)
        await page.evaluate((top) => window.scrollBy({ top, behavior: "instant" }), left);
      await page.waitForTimeout(DWELL_MS + 900);
      assert.equal(await phase(), "closed", `${label}: the window opened by itself`);
      assert.ok(
        await page.evaluate(
          ([x, y, name]) => document.elementFromPoint(x, y)?.closest("a.wp-term")?.matches(name),
          [x, y, NAME],
        ),
        `${label}: the name is not under the pointer`,
      );
      await page.mouse.move(x + 3, y, { steps: 2 });
      await page.waitForTimeout(DWELL_MS + 700);
      assert.equal(await phase(), "open", `${label}: the reader's own move opens it`);
    } finally {
      release();
      await context.close();
    }
  };
  await check("A a name scrolled under a resting pointer stays closed", () =>
    restingPointer("scrolled under", false),
  );
  await check("A a pointer that last moved before the windows loaded opens nothing", () =>
    restingPointer("moved before the windows loaded", true),
  );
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
    const bell = page.locator(':is(#episode-notes, #ep-story) a.wp-term[data-wp-term="bell"]').first();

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
        const term = page.locator(`:is(#episode-notes, #ep-story) a.wp-term[data-wp-term="${key}"]`).first();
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
        const mamoru = page.locator(':is(#episode-notes, #ep-story) a.wp-term[data-wp-term="mamoru"]').first();
        const james = page.locator(':is(#episode-notes, #ep-story) a.wp-term[data-wp-term="james"]').first();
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
          const term = page.locator(`:is(#episode-notes, #ep-story) a.wp-term[data-wp-term="${key}"]`).first();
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
      const term = page.locator(`:is(#episode-notes, #ep-story) a.wp-term[data-wp-term="${key}"]`).first();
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
    const bell = page.locator(':is(#episode-notes, #ep-story) a.wp-term[data-wp-term="bell"]').first();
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
    const term = page.locator(':is(#episode-notes, #ep-story) a.wp-term[data-wp-term="reemu"]').first();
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
      const bell = page.locator(':is(#episode-notes, #ep-story) a.wp-term[data-wp-term="bell"]').first();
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
      if (label === "economy") {
        // A plate's and a form's card lose their drop shadow too (their own
        // rules outrank the economy one); the tone edge stays as an outline.
        await page.waitForTimeout(600);
        for (const key of ["place:碧栄", "form:saga-vinculum"]) {
          const mark = page.locator(`#episode-notes a.wp-term[data-wp-term="${key}"]`).first();
          const m = await place(page, mark, { fraction: 0.62 });
          await touch.start(m.x + m.width / 2, m.y + m.height / 2);
          await page.waitForTimeout(900);
          const card = await page.evaluate(() => {
            const cs = getComputedStyle(document.querySelector(".wp-layer .wp-head-card"));
            return { shadow: cs.boxShadow, outline: cs.outlineStyle };
          });
          assert.deepEqual(card, { shadow: "none", outline: "solid" }, `economy ${key} card`);
          await touch.end();
          await page.waitForTimeout(600);
        }
      }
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
      const bell = page.locator(':is(#episode-notes, #ep-story) a.wp-term[data-wp-term="bell"]').first();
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
  const bell = page.locator(':is(#episode-notes, #ep-story) a.wp-term[data-wp-term="bell"]').first();
  const phase = async () => (await state(page)).phase;
  /** The rim's opening (the glass frame's, at its top unturned) faces where
   * the thread meets the window, on either side of the line (REVIEW-behaviour 7). */
  const assertOpeningFacesThread = async (label) => {
    const facing = await page.evaluate(() => {
      const layer = document.querySelector(".wp-layer");
      const clip = layer.querySelector(".wp-clip").getBoundingClientRect();
      const thread = layer.querySelector(".wp-thread").getBoundingClientRect();
      const turn = new DOMMatrix(getComputedStyle(layer.querySelector(".wp-rim-glass")).transform);
      // The opening's direction after the turn: (sin θ, −cos θ) on screen.
      const [ox, oy] = [turn.b, -turn.a];
      const tx = (thread.left + thread.right) / 2 - (clip.left + clip.right) / 2;
      const ty = (thread.top + thread.bottom) / 2 - (clip.top + clip.bottom) / 2;
      return { place: layer.dataset.wpPlace, dot: (ox * tx + oy * ty) / Math.hypot(tx, ty) };
    });
    assert.ok(
      facing.dot > 0.9,
      `${label}: the rim's opening faces away from the thread (${JSON.stringify(facing)})`,
    );
    return facing.place;
  };

  await check("C 1440 the rim's opening faces the name on both sides of the line", async () => {
    const sides = [];
    for (const [path, key] of [
      ["/world/ep/01", "bell"],
      ["/world#episode-notes", "place:碧栄"],
    ]) {
      await page.goto(`${base}${path}`);
      await ready(page);
      const term = page
        .locator(`:is(#episode-notes, #ep-story) a.wp-term[data-wp-term="${key}"]`)
        .first();
      const r = await place(page, term, { fraction: 0.5 });
      await page.mouse.move(r.x + 4, r.y + r.height / 2);
      await page.mouse.move(r.x + Math.min(r.width / 2, 20), r.y + r.height / 2, { steps: 4 });
      await page.waitForTimeout(1300);
      assertWindow(await state(page), `${path} ${key}`);
      sides.push(await assertOpeningFacesThread(`${path} ${key}`));
      await shot(page, `1440-rim-${sides.at(-1)}`);
      await page.mouse.move(5, 450, { steps: 3 });
      await page.waitForTimeout(800);
    }
    assert.deepEqual(sides.sort(), ["left", "right"], "both sides of the line");
    await page.goto(`${base}/world#wa-episode-01`);
    await ready(page);
  });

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

  await check("C 1440 a trackpad pinch over the open window zooms the page", async () => {
    const open = await dwell();
    const url = page.url();
    const point = { x: Math.round(open.clip.cx), y: Math.round(open.clip.cy) };
    await page.mouse.move(point.x, point.y, { steps: 6 });
    assert.ok(
      await page.evaluate(
        ({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest(".wp-clip")),
        point,
      ),
      "the pinch starts over the portal window",
    );
    const cdp = await context.newCDPSession(page);
    try {
      await cdp.send("Input.synthesizePinchGesture", {
        ...point,
        scaleFactor: 1.45,
        relativeSpeed: 400,
        gestureSourceType: "mouse",
      });
      await page.waitForFunction(() => visualViewport.scale > 1.2, null, { timeout: 5000 });
      assert.equal(page.url(), url, "zoom stays on the paragraph's page");
      const after = await state(page);
      assert.notEqual(after.phase, "committing", "the pinch does not activate the record");
      if (after.phase === "open") {
        assert.ok(
          after.clip.d <= open.clip.d + 2,
          `the pinch widened the portal (${open.clip.d} → ${after.clip.d})`,
        );
      }
    } finally {
      await cdp.send("Emulation.resetPageScaleFactor");
      await cdp.detach();
      await page.keyboard.press("Escape");
      await page.mouse.move(5, 450);
      await page.waitForTimeout(500);
    }
  });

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
    const yuma = page.locator(':is(#episode-notes, #ep-story) a.wp-term[data-wp-term="yuma"]').first();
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
      const yuma = page.locator(':is(#episode-notes, #ep-story) a.wp-term[data-wp-term="yuma"]').first();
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
    // A dossier's own link ring (0,5,2) and the HUD scope's focus animation
    // must not box the name either, focused or lifted (REVIEW-code 2).
    await page.goto(`${base}/managers/rex-loi`);
    await ready(page);
    await page.evaluate(() => document.getElementById("dossier-orbit-tab-dossier-index").click());
    await page.waitForTimeout(1500);
    const roa = page.locator('a.wp-term[data-wp-term="roa"]').first();
    await roa.evaluate((node) => node.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(500);
    for (
      let i = 0;
      i < 80 && !(await roa.evaluate((node) => document.activeElement === node));
      i += 1
    )
      await page.keyboard.press("Tab");
    // Read after the HUD scope's focus animation would have ended.
    await page.waitForTimeout(1200);
    const words = () =>
      roa.evaluate((node) => ({
        focused: document.activeElement === node && node.matches(":focus-visible"),
        lifted: node.hasAttribute("data-wp-lifted"),
        name: getComputedStyle(node).outlineStyle,
        shadow: getComputedStyle(node).boxShadow,
        words: getComputedStyle(node.querySelector("dw-u")).outlineStyle,
      }));
    const focused = await words();
    assert.deepEqual(
      focused,
      { focused: true, lifted: false, name: "none", shadow: "none", words: "solid" },
      `rex-loi 人物資料: ${JSON.stringify(focused)}`,
    );
    await page.keyboard.press("Enter");
    await page.waitForTimeout(900);
    const lifted = await words();
    assert.deepEqual(
      lifted,
      { focused: true, lifted: true, name: "none", shadow: "none", words: "none" },
      `rex-loi 人物資料 lifted: ${JSON.stringify(lifted)}`,
    );
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
    await page.goto(`${base}/world#wa-episode-01`);
    await ready(page);
  });

  await check("C 1440 every marked name opens onto its own record's head", async () => {
    await page.goto(`${base}/world#wa-episode-01`);
    await ready(page);
    // People only (R7): a place's or a term's window is a plate (phase E).
    const keys = await page.evaluate(() => [
      ...new Set(
        [...document.querySelectorAll("#episode-notes a.wp-term")]
          .map((term) => term.dataset.wpTerm)
          .filter((key) => !key.includes(":")),
      ),
    ]);
    const missing = [];
    for (const key of keys.filter((key) => key !== "yoake").concat("yoake")) {
      if (key === "yoake") {
        await page.goto(`${base}/world#wa-episode-03`);
        await ready(page);
      }
      const term = page.locator(`:is(#episode-notes, #ep-story) a.wp-term[data-wp-term="${key}"]`).first();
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
    const chigiri = page.locator(':is(#episode-notes, #ep-story) a.wp-term[data-wp-term="chigiri"]').first();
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

  // A keyboard go to an entry on another page lands focus on that entry, as
  // a go within the page does, and the archive's switcher on a form's go
  // (behaviour review 2026-12-04, finding 2: /world's heading, off screen;
  // the archive's body). The way back by keyboard returns focus to the name.
  const KEY_GOES = [
    ["/world/ep/01", '#ep-story a.wp-term[data-wp-term="place:碧栄"]', "/world", "wa-location-碧栄"],
    ["/managers/shuza#dossier-index", 'a.wp-term[data-wp-term="term:《欲糸》"]', "/world", "wa-term-《欲糸》"],
    ["/world#episode-notes", '#wa-episode-03 a.wp-term[data-wp-term="form:saga-vinculum"]', "/form-archive", "archive-switcher"],
  ];
  for (const [w, h] of [
    [1440, 900],
    [390, 844],
  ]) {
    for (const [start, sel, to, entry] of KEY_GOES) {
      await check(`C ${w} a keyboard go from ${start} focuses #${entry}, and the way back the name`, async () => {
        const ctx = w > 900 ? await browser.newContext({ viewport: { width: w, height: h } }) : await phoneContext(w, h);
        try {
          const p = await ctx.newPage();
          watch(p, `C ${w} keys`);
          await p.goto(`${base}${start}`);
          await ready(p);
          await p.waitForTimeout(600);
          const mark = p.locator(sel).first();
          await place(p, mark, { fraction: 0.5 });
          // Keyboard modality: from the control before it, Tab.
          await mark.focus();
          await p.keyboard.press("Shift+Tab");
          await p.keyboard.press("Tab");
          // Let the page settle from the focus move (a hold waits for a still page).
          await p.waitForTimeout(400);
          await p.keyboard.press("Enter");
          // The window opens (and its head lands) before the second Enter goes.
          await p.waitForFunction(() => document.querySelector(".wp-layer")?.dataset.wpPhase === "open", null, {
            timeout: 5000,
          });
          await p.waitForTimeout(700);
          await p.keyboard.press("Enter");
          await p.waitForURL((url) => url.pathname === to, { timeout: 20000 });
          await ready(p);
          if (to === "/form-archive")
            await p.waitForFunction(
              () => document.querySelector("#archive-switcher")?.getAttribute("aria-busy") === "false",
              null,
              { timeout: 30000 },
            );
          await p.waitForTimeout(1500);
          const focus = await p.evaluate((id) => {
            const el = document.getElementById(id);
            const a = document.activeElement;
            const r = el?.getBoundingClientRect();
            return {
              onEntry: Boolean(el && a && el.contains(a)),
              active: a ? `${a.tagName}#${a.id}` : null,
              inView: Boolean(r && r.bottom > 0 && r.top < innerHeight),
            };
          }, entry);
          console.log(`C ${w} key go ${start} → #${entry}: focus ${focus.active}`);
          assert.ok(focus.onEntry, `focus is on ${focus.active}, not #${entry}`);
          assert.ok(focus.inView, `#${entry} is not in view`);
          // The way back by keyboard (the ring activated from the keyboard).
          await p.locator(".wp-return").focus();
          await p.keyboard.press("Enter");
          await p.waitForURL((url) => url.pathname === new URL(`${base}${start}`).pathname, { timeout: 15000 });
          await ready(p);
          await p.waitForTimeout(1500);
          assert.equal(
            await mark.evaluate((a) => document.activeElement === a),
            true,
            "the way back did not return focus to the name",
          );
        } finally {
          await ctx.close();
        }
      });
    }
  }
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
        const bell = page.locator(':is(#episode-notes, #ep-story) a.wp-term[data-wp-term="bell"]').first();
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
        // The episode records' first mark (R7: not a mark of another register).
        const term = page.locator(":is(#episode-notes, #ep-story) a.wp-term").first();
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

// ---------------------------------------------------------------- E: a plate's window
// Batch 2 (PLAN-B2 §8): a place's or a term's window prints only the entry's
// own name (its plate) and its own text; a sentence shows only whole inside
// the hole and at 12 px or more, in reading order.
const ENTRY_TEXT = new Map([
  ...WORLD_LOCATIONS.map((place) => [`place:${place.name}`, [place.name, place.text]]),
  ...WORLD_GLOSSARY.map((entry) => [`term:${entry.term}`, [entry.term, entry.body[0]]]),
]);
const plateView = (page) =>
  page.evaluate(() => {
    const layer = document.querySelector(".wp-layer");
    const head = layer.querySelector(".wp-head");
    const clip = layer.querySelector(".wp-clip").getBoundingClientRect();
    const cx = (clip.left + clip.right) / 2;
    const cy = (clip.top + clip.bottom) / 2;
    const k = head.getBoundingClientRect().width / head.offsetWidth;
    const range = document.createRange();
    const spans = [...head.querySelectorAll(".wp-head-text [data-wp-block]")].map((span) => {
      range.selectNodeContents(span);
      const far = Math.max(
        0,
        ...[...range.getClientRects()].flatMap((r) =>
          [
            [r.left, r.top],
            [r.right, r.top],
            [r.left, r.bottom],
            [r.right, r.bottom],
          ].map(([x, y]) => Math.hypot(x - cx, y - cy)),
        ),
      );
      return {
        text: span.textContent,
        shown: getComputedStyle(span).opacity === "1" && !span.classList.contains("is-held"),
        far,
        bottom: Math.max(-Infinity, ...[...range.getClientRects()].map((r) => r.bottom - cy)),
        px: parseFloat(getComputedStyle(span).fontSize) * k,
      };
    });
    const plate = head.querySelector(".wp-head-plate");
    const cardEl = head.querySelector(".wp-head-card");
    const card = cardEl.getBoundingClientRect();
    // The plate's farthest point from the hole's centre: on a corner's arc.
    const r = parseFloat(getComputedStyle(cardEl).borderTopLeftRadius) * k;
    const arcX = Math.max(Math.abs(card.left + r - cx), Math.abs(card.right - r - cx));
    const arcY = Math.max(Math.abs(card.top + r - cy), Math.abs(card.bottom - r - cy));
    return {
      // The plate's card about the hole's centre (screen px).
      card: {
        dx: (card.left + card.right) / 2 - cx,
        top: card.top - cy,
        bottom: card.bottom - cy,
        far: Math.hypot(arcX, arcY) + r,
        arcX,
        r,
      },
      scale: k,
      mode: layer.dataset.wpMode,
      W: innerWidth,
      H: innerHeight,
      phase: layer.dataset.wpPhase,
      plain: head.classList.contains("is-plate"),
      all: head.textContent,
      plate: plate?.textContent ?? null,
      platePx: plate ? parseFloat(getComputedStyle(plate).fontSize) * k : 0,
      text: head.querySelector(".wp-head-text")?.textContent ?? null,
      radius: clip.width / 2,
      spans,
    };
  });
function assertPlate(view, key, label) {
  const [name, text] = ENTRY_TEXT.get(key);
  assert.ok(view.plain, `${label}: not a plate head`);
  assert.equal(view.plate, name, `${label}: the plate`);
  assert.equal(view.text, text, `${label}: the entry's own text`);
  assert.equal(view.all, name + text, `${label}: nothing else is printed`);
  assert.ok(view.platePx >= 12, `${label}: plate type ${view.platePx.toFixed(1)} px`);
  let after = false;
  for (const span of view.spans) {
    if (!span.shown) after = true;
    else {
      assert.ok(!after, `${label}: a sentence shows after a held one`);
      assert.ok(span.far <= view.radius + 0.5, `${label}: "${span.text.slice(0, 8)}" passes the rim`);
      assert.ok(span.px >= 12 - 0.05, `${label}: "${span.text.slice(0, 8)}" at ${span.px.toFixed(1)} px`);
    }
  }
  const spans = view.spans.filter((span) => span.shown);
  const shown = spans.map((span) => span.text).join("");
  // While no sentence shows, the plate alone is the window's centre; with
  // sentences, the block (the plate's top to the last shown line's bottom) is.
  const bottom = Math.max(view.card.bottom, ...spans.map((span) => span.bottom));
  const lower = (view.card.top + bottom) / 2;
  assert.ok(
    Math.abs(view.card.dx) <= 1,
    `${label}: the block is ${view.card.dx.toFixed(1)} px off the window's centre across`,
  );
  // The one exception (plateFit): a centred block whose plate's corners would
  // be nearer the rim than PLATE_AIR at the size the window settles at sits
  // lower, by no more than that air needs, and never until its text is nearer
  // the rim than its plate. In head px, in the hole of that size: a finger's
  // window at its commit size (so the full pull is judged there too), a
  // keyboard's and a desktop's at their own.
  const head = (px) => px / view.scale;
  const room =
    view.mode === "desk"
      ? head(view.radius)
      : Math.min(plateRoom("touch", commitSize(view.W, view.H, "touch")), head(view.radius));
  const centredGap =
    room -
    head(
      Math.hypot(
        view.card.arcX,
        Math.max(
          Math.abs(view.card.top + view.card.r - lower),
          Math.abs(view.card.bottom - view.card.r - lower),
        ),
      ) + view.card.r,
    );
  if (!spans.length || centredGap >= PLATE_AIR - 0.5)
    assert.ok(
      Math.abs(lower) <= 1,
      `${label}: the block is ${Math.abs(lower).toFixed(1)} px off the window's centre`,
    );
  else {
    const plateGap = room - head(view.card.far);
    const textGap = room - head(Math.max(...spans.map((span) => span.far)));
    // Where the lowering stops short of the air: at the balance, or where the
    // text would need the room the centred plate had (at the 12 px floor's scale, 0.8).
    const stop = Math.max(plateGap, centredGap + (TEXT_INSET - PLATE_INSET) / 0.8);
    assert.ok(lower >= -1, `${label}: the block sits ${(-lower).toFixed(1)} px above the centre`);
    assert.ok(
      plateGap <= PLATE_AIR + 1,
      `${label}: lowered past the plate's air (${plateGap.toFixed(1)} of ${PLATE_AIR} head px)`,
    );
    assert.ok(
      textGap >= plateGap - 1,
      `${label}: lowered until its text (${textGap.toFixed(1)}) is nearer the rim than its plate (${plateGap.toFixed(1)})`,
    );
    assert.ok(
      plateGap >= PLATE_AIR - 1 || textGap <= stop + 1,
      `${label}: the plate's corners are ${plateGap.toFixed(1)} head px from the rim (centred ${centredGap.toFixed(1)}), with ${textGap.toFixed(1)} under the text`,
    );
  }
  // The plate never leaves the hole (centring can lift it to the rim).
  assert.ok(
    view.card.far <= view.radius - 1,
    `${label}: the plate reaches ${view.card.far.toFixed(1)} px of a ${view.radius.toFixed(1)} px hole`,
  );
  return { shown: shown.length, total: text.length };
}
async function phaseE() {
  const report = {};
  for (const [W, H] of [
    [390, 844],
    [320, 568],
  ]) {
    const context = await phoneContext(W, H);
    const page = await context.newPage();
    watch(page, `E ${W}`);
    await page.goto(`${base}/world#episode-notes`);
    await ready(page);
    const touch = await touchDriver(context, page);
    const keys = await page.evaluate(() => [
      ...new Set(
        [...document.querySelectorAll("#episode-notes a.wp-term")]
          .map((term) => term.dataset.wpTerm)
          .filter((key) => key.startsWith("place:") || key.startsWith("term:")),
      ),
    ]);
    await check(`E ${W} the plates on /world`, async () => {
      assert.equal(keys.length, 11, `places and terms marked on /world: ${keys.join(", ")}`);
      for (const key of keys) {
        const term = page.locator(`#episode-notes a.wp-term[data-wp-term="${key}"]`).first();
        const r = await place(page, term, { fraction: 0.62 });
        const x = r.x + r.width / 2;
        const y = r.y + r.height / 2;
        await touch.start(x, y);
        await page.waitForTimeout(900);
        const held = await plateView(page);
        assert.equal(held.phase, "open", `${key}: held`);
        // The name has stepped out of its sentence: its slot is empty.
        assert.equal(
          await term.evaluate((node) => node.hasAttribute("data-wp-lifted") && getComputedStyle(node).color),
          "rgba(0, 0, 0, 0)",
          `${key}: the lifted name still drawn in its sentence`,
        );
        assertPlate(held, key, `${W} ${key} held`);
        if (key === "place:碧栄" || key === "term:反管理権限") await shot(page, `${W}-plate-${key.replace(":", "-")}-held`);
        for (let i = 1; i <= 8; i += 1) {
          await touch.move(x, y - 18 * i);
          await page.waitForTimeout(30);
        }
        await page.waitForTimeout(600);
        const wide = await plateView(page);
        const shown = assertPlate(wide, key, `${W} ${key} wide`);
        assert.ok(shown.shown > 0, `${W} ${key}: no sentence shows at the commit size`);
        report[`${W} ${key}`] = `${shown.shown}/${shown.total}`;
        if (key === "place:碧栄" || key === "term:反管理権限") await shot(page, `${W}-plate-${key.replace(":", "-")}-wide`);
        // Back below the commit size, then let go: it closes and stays.
        await touch.move(x, y);
        await page.waitForTimeout(500);
        await touch.end();
        await page.waitForTimeout(600);
        assert.equal((await state(page)).phase, "closed", `${key}: closed`);
        assert.ok(page.url().includes("#episode-notes"), `${key}: went (${page.url()})`);
      }
    });
    // What shows only grows while the window widens, never shuttles with a
    // finger resting on the threshold, and drops only past where it grew.
    await check(`E ${W} a plate's sentences never shuttle`, async () => {
      for (const key of ["place:碧栄", "place:天守閣"]) {
        const term = page.locator(`#episode-notes a.wp-term[data-wp-term="${key}"]`).first();
        const r = await place(page, term, { fraction: 0.62 });
        const x = r.x + r.width / 2;
        const y = r.y + r.height / 2;
        await touch.start(x, y);
        await page.waitForTimeout(900);
        await page.evaluate(() => {
          const head = document.querySelector(".wp-layer .wp-head");
          const spans = [...head.querySelectorAll(".wp-head-text [data-wp-block]")];
          window.__wpSweep = { step: "held", log: [] };
          new MutationObserver(() =>
            window.__wpSweep.log.push([
              window.__wpSweep.step,
              spans.filter((span) => !span.classList.contains("is-held")).length,
            ]),
          ).observe(head, { subtree: true, attributes: true, attributeFilter: ["class"] });
        });
        const step = async (label, i, wait = 220) => {
          await page.evaluate((label) => (window.__wpSweep.step = label), label);
          await touch.move(x, y - 2 * i);
          await page.waitForTimeout(wait);
        };
        const log = () => page.evaluate(() => window.__wpSweep.log);
        const shownNow = async () => (await log()).at(-1)?.[1] ?? 0;
        let grew = 0;
        for (let i = 1; i <= 100 && !grew; i += 1) {
          await step("widen", i);
          if ((await shownNow()) > 0) grew = i;
        }
        assert.ok(grew, `${key}: no sentence showed`);
        const before = (await log()).length;
        for (let i = 0; i < 10; i += 1) await step("rest", grew - (i % 2), 100);
        const resting = (await log()).slice(before);
        assert.deepEqual(resting, [], `${key}: what shows changed at rest on the threshold`);
        let fell = null;
        for (let i = grew; i >= 0; i -= 1) {
          await step("narrow", i);
          if (fell === null && (await shownNow()) === 0) fell = i;
        }
        const all = await log();
        const series = (phase) => all.filter(([label]) => label === phase).map(([, n]) => n);
        const widen = series("widen");
        const narrow = series("narrow");
        assert.ok(
          widen.every((n, i) => !i || n >= widen[i - 1]),
          `${key}: fell while widening ${widen}`,
        );
        assert.ok(
          narrow.every((n, i) => !i || n <= narrow[i - 1]),
          `${key}: rose while narrowing ${narrow}`,
        );
        assert.ok(
          fell !== null && fell <= grew - 2,
          `${key}: grew at step ${grew}, fell at ${fell}`,
        );
        report[`${W} ${key} sweep`] = `grew at ${2 * grew} px, fell at ${2 * fell} px`;
        await touch.end();
        await page.waitForTimeout(700);
      }
    });
    // A dossier's term (shuza, 人物資料): its first line is set nearly full
    // width, and centring the block must not cost it its first sentence.
    await check(`E ${W} a dossier's plate keeps its first sentence`, async () => {
      await page.goto(`${base}/managers/shuza#dossier-index`);
      await ready(page);
      await page.waitForTimeout(800);
      const key = "term:《主座》";
      const term = page
        .locator(`a.wp-term[data-wp-term="${key}"]`)
        .filter({ visible: true })
        .first();
      const r = await place(page, term, { fraction: 0.62 });
      const x = r.x + r.width / 2;
      const y = r.y + r.height / 2;
      await touch.start(x, y);
      await page.waitForTimeout(900);
      for (let i = 1; i <= 8; i += 1) {
        await touch.move(x, y - 18 * i);
        await page.waitForTimeout(30);
      }
      await page.waitForTimeout(600);
      const shown = assertPlate(await plateView(page), key, `${W} ${key} wide`);
      assert.ok(shown.shown > 0, `${W} ${key}: no sentence shows at the commit size`);
      report[`${W} ${key}`] = `${shown.shown}/${shown.total}`;
      await touch.move(x, y);
      await page.waitForTimeout(500);
      await touch.end();
      await page.waitForTimeout(600);
    });
    await context.close();
  }
  // Desktop: the window opens beside the paragraph; its column is wide.
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  watch(page, "E 1440");
  await page.goto(`${base}/world#episode-notes`);
  await ready(page);
  await check("E 1440 the plates on /world (keyboard)", async () => {
    for (const key of ["place:碧栄", "term:反管理権限", "term:マキャベルゴアナイトメア"]) {
      const term = page.locator(`#episode-notes a.wp-term[data-wp-term="${key}"]`).first();
      await place(page, term, { fraction: 0.45 });
      await term.focus();
      await page.keyboard.press("Enter");
      await page.waitForTimeout(900);
      const view = await plateView(page);
      const shown = assertPlate(view, key, `1440 ${key}`);
      report[`1440 ${key}`] = `${shown.shown}/${shown.total}`;
      if (key === "term:反管理権限") await shot(page, "1440-plate-term-反管理権限");
      await page.keyboard.press("Escape");
      await page.waitForTimeout(500);
      assert.equal((await state(page)).phase, "closed");
    }
  });
  await check("E 1440 a form's window: a wide card, its caption, centred", async () => {
    const term = page
      .locator('#wa-episode-03 a.wp-term[data-wp-term="form:saga-vinculum"]')
      .first();
    await place(page, term, { fraction: 0.45 });
    await term.focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(900);
    const view = await page.evaluate(() => {
      const clip = document.querySelector(".wp-layer .wp-clip").getBoundingClientRect();
      const name = document.querySelector(".wp-layer .wp-head-form");
      const words = document.createRange();
      words.selectNodeContents(name);
      const n = words.getBoundingClientRect();
      const cx = (clip.left + clip.right) / 2;
      const cy = (clip.top + clip.bottom) / 2;
      const card = document.querySelector(".wp-layer .wp-head-card").getBoundingClientRect();
      return {
        // A person card's width (210 head px at 0.96); the block (the card
        // and the caption) on the hole's centre.
        wide: Math.abs(card.width - 201.6) <= 1,
        centred: Math.abs((card.top + n.bottom) / 2 - cy) <= 1.5,
        caption: getComputedStyle(name).display,
        text: name.textContent,
        inside:
          Math.max(
            ...[
              [n.left, n.top],
              [n.right, n.top],
              [n.left, n.bottom],
              [n.right, n.bottom],
            ].map(([px, py]) => Math.hypot(px - cx, py - cy)),
          ) <=
          clip.width / 2,
      };
    });
    assert.deepEqual(view, {
      wide: true,
      centred: true,
      caption: "block",
      text: "ヴィンクルムサーガ",
      inside: true,
    });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
  });
  await context.close();
  console.log(`E text shown at the commit size (characters): ${JSON.stringify(report)}`);

  // A form's window: the archive's own thumbnail and the form's name, nothing else.
  for (const [W, H] of [
    [390, 844],
    [320, 568],
  ]) {
    const phone = await phoneContext(W, H);
    const page2 = await phone.newPage();
    watch(page2, `E form ${W}`);
    await page2.goto(`${base}/world#episode-notes`);
    await ready(page2);
    const touch = await touchDriver(phone, page2);
    await check(`E ${W} a form's window`, async () => {
      const term = page2.locator('#wa-episode-03 a.wp-term[data-wp-term="form:saga-vinculum"]').first();
      const r = await place(page2, term, { fraction: 0.62 });
      const x = r.x + r.width / 2;
      const y = r.y + r.height / 2;
      await touch.start(x, y);
      await page2.waitForTimeout(900);
      // On a phone the chip carries the name: no caption, and the card (its
      // rounded box) is the window's centre, inside the hole, with the orbit.
      const read = () =>
        page2.evaluate(() => {
          const layer = document.querySelector(".wp-layer");
          const head = layer.querySelector(".wp-head");
          const img = head.querySelector(".wp-head-card img");
          const cardEl = head.querySelector(".wp-head-card");
          const card = cardEl.getBoundingClientRect();
          const clip = layer.querySelector(".wp-clip").getBoundingClientRect();
          const orbit = head.querySelector(".wp-head-orbit.is-inner").getBoundingClientRect();
          const k = head.getBoundingClientRect().width / head.offsetWidth;
          const cx = (clip.left + clip.right) / 2;
          const cy = (clip.top + clip.bottom) / 2;
          const r = parseFloat(getComputedStyle(cardEl).borderTopLeftRadius) * k;
          const arc = Math.hypot(
            card.width / 2 - r,
            Math.max(Math.abs(card.top + r - cy), Math.abs(card.bottom - r - cy)),
          );
          return {
            form: head.classList.contains("is-form"),
            src: img?.getAttribute("src"),
            loaded: Boolean(img?.complete && img.naturalWidth),
            all: head.textContent,
            caption: getComputedStyle(head.querySelector(".wp-head-form")).display,
            share: card.width / clip.width,
            off: Math.max(
              Math.abs((card.left + card.right) / 2 - cx),
              Math.abs((card.top + card.bottom) / 2 - cy),
            ),
            orbitOff: Math.max(
              Math.abs((orbit.left + orbit.right) / 2 - cx),
              Math.abs((orbit.top + orbit.bottom) / 2 - cy),
            ),
            room: clip.width / 2 - (arc + r),
          };
        });
      const assertForm = (view, label) => {
        assert.ok(view.form, `${label}: not a form head`);
        assert.equal(view.src, "/archive-media/thumbs/saga-vinculum.webp");
        assert.equal(
          view.all,
          "ヴィンクルムサーガ",
          `${label}: nothing but the form's name is in the head`,
        );
        assert.equal(view.caption, "none", `${label}: the caption shows beside the chip`);
        assert.ok(
          view.share <= 0.6,
          `${label}: the card fills ${view.share.toFixed(2)} of the window (≤ 0.6)`,
        );
        assert.ok(
          view.off <= 1,
          `${label}: the card is ${view.off.toFixed(1)} px off the window's centre`,
        );
        assert.ok(
          view.orbitOff <= 1,
          `${label}: the orbit is ${view.orbitOff.toFixed(1)} px off the window's centre`,
        );
        assert.ok(view.room >= 0, `${label}: the card passes the rim (${view.room.toFixed(1)} px)`);
      };
      const held = await read();
      assertForm(held, `${W} held`);
      await shot(page2, `${W}-form-held`);
      for (let i = 1; i <= 8; i += 1) {
        await touch.move(x, y - 18 * i);
        await page2.waitForTimeout(30);
      }
      await page2.waitForTimeout(600);
      const wide = await read();
      assert.ok(wide.loaded, "the thumbnail did not load");
      assertForm(wide, `${W} wide`);
      await shot(page2, `${W}-form-wide`);
      await touch.move(x, y);
      await page2.waitForTimeout(500);
      await touch.end();
      await page2.waitForTimeout(600);
      assert.equal((await state(page2)).phase, "closed");
    });
    await phone.close();
  }
}

// ---------------------------------------------------------------- F: go and return (batch 2)
/** Watch html[data-route-cover] from now on (a covered route change sets it). */
const watchCover = (page) =>
  page.evaluate(() => {
    window.__wpCover = false;
    new MutationObserver(() => {
      if (document.documentElement.hasAttribute("data-route-cover")) window.__wpCover = true;
    }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-route-cover"] });
  });
/** A full load (a hash-only goto would stay in the document, where the page's
 * own hash alignment holds the anchor against a scripted scroll). */
async function fresh(page, url) {
  await page.goto("about:blank");
  await page.goto(url);
}
/** The top document's history: its length and the router's index. */
const historyAt = (p) =>
  p.evaluate(() => ({ length: history.length, index: history.state?.__TSR_index ?? null }));
/** Tap the archive frame's own link to `href` (a fragment of the frame), at its
 * middle-left; scrolled into the frame's view first (a scroll adds no entry). */
async function tapFrameLink(p, tap, frameEl, href) {
  const frame = await (await frameEl.elementHandle()).contentFrame();
  const find = (href) => {
    const links = [...document.querySelectorAll(`a[href="${href}"]`)].filter((a) => a.getClientRects().length);
    const shown = (a) => {
      const q = a.getBoundingClientRect();
      return q.top > 4 && q.bottom < innerHeight - 4;
    };
    let el = links.find(shown);
    if (!el && links[0]) {
      links[0].scrollIntoView({ block: "center", behavior: "instant" });
      el = links[0];
    }
    if (!el) return null;
    const q = el.getBoundingClientRect();
    return [q.left, q.top, q.right, q.bottom];
  };
  assert.ok(await frame.evaluate(find, href), `no link to ${href} in the archive frame`);
  await p.waitForTimeout(300);
  const q = await frame.evaluate(find, href);
  const f = await frameEl.boundingBox();
  await tap(q[0] + f.x + Math.min(14, (q[2] - q[0]) / 2), (q[1] + q[3]) / 2 + f.y);
  await p.waitForTimeout(1500);
  assert.equal(decodeURIComponent(new URL(frame.url()).hash), href, `the frame did not go to ${href}`);
}
/** Go from the name to the archive by a tap; resolves once the ring is shown. */
async function goToArchive(p, tap, term) {
  const r = await term.boundingBox();
  await tap(r.x + r.width / 2, r.y + r.height / 2);
  await p.waitForURL((url) => url.pathname === "/form-archive", { timeout: 20000 });
  await p.waitForFunction(() => document.querySelector("iframe")?.dataset.archiveKind === "saga", null, {
    timeout: 30000,
  });
  const frameEl = p.locator('iframe[data-archive-kind="saga"]');
  const frame = await (await frameEl.elementHandle()).contentFrame();
  await frame.waitForFunction(() => document.querySelector('[data-controller-ready="true"], .v6s-ready'), null, {
    timeout: 30000,
  });
  await p.locator(".wp-return").waitFor({ state: "visible", timeout: 10000 });
  await p.waitForTimeout(2500);
  return { frameEl, y: r.y };
}
/**
 * Take the ring back from the archive to the sentence on /world: the source
 * path, the sentence where it was (|Δ| ≤ 4), no ring left. `byHistory`: the
 * step back through history (the source's own entry: its router index, and
 * the history's length as it was); otherwise the record's own way back (a new
 * entry; follow-up 2026-12-04: after a link inside the frame).
 */
async function ringBackFromArchive(p, tap, term, { recorded, sourceIndex, byHistory, label }) {
  const before = await historyAt(p);
  const ring = await p.locator(".wp-return").boundingBox();
  await tap(ring.x + ring.width / 2, ring.y + ring.height / 2);
  await p.waitForURL((url) => url.pathname === "/world", { timeout: 15000 });
  await ready(p);
  await p.waitForTimeout(1500);
  const now = await term.boundingBox();
  assert.ok(now && Math.abs(now.y - recorded) <= 4, `${label}: back on the sentence: ${now?.y} vs ${recorded}`);
  assert.equal(await p.locator(".wp-return").count(), 0, `${label}: a ring stayed on the source page`);
  const after = await historyAt(p);
  console.log(
    `${label}: history ${before.length}@${before.index} → ${after.length}@${after.index} (source ${sourceIndex})`,
  );
  if (byHistory) {
    assert.equal(after.index, sourceIndex, `${label}: not back on the source's own entry`);
    assert.equal(after.length, before.length, `${label}: the way back added an entry`);
  } else assert.ok(after.index > before.index, `${label}: not the record's own way back`);
  return now;
}
async function phaseF() {
  const W = 390;
  const H = 844;
  const context = await phoneContext(W, H);
  const page = await context.newPage();
  watch(page, "F");
  const touch = await touchDriver(context, page);
  /** Hold, pull past the commit size, let go: the name's top before, and the commit's time. */
  const goWide = async (term) => {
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
    const pulled = await state(page);
    assert.equal(
      pulled.ready,
      "true",
      `not at the commit size (${pulled.phase} ${pulled.place} d ${Math.round(pulled.clip?.d ?? 0)}, name at y ${Math.round(y)})`,
    );
    await page.evaluate(() => {
      const layer = document.querySelector(".wp-layer");
      const t0 = performance.now();
      window.__wpClosed = new Promise((resolve) => {
        const tick = () =>
          layer.dataset.wpPhase === "closed"
            ? resolve(performance.now() - t0)
            : requestAnimationFrame(tick);
        requestAnimationFrame(tick);
      });
    });
    await touch.end();
    return r.y;
  };
  const ringCheck = async (label) => {
    const ring = page.locator(".wp-return");
    await ring.waitFor({ state: "visible", timeout: 10000 });
    await page.waitForTimeout(600);
    const box = await ring.boundingBox();
    assert.ok(box.width >= 44 && box.height >= 44, `${label}: ring ${box.width}x${box.height}`);
    assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= W && box.y + box.height <= H, `${label}: ring off screen`);
    const covered = await page.evaluate((b) => {
      const hits = [];
      for (const el of document.querySelectorAll(".discussion-trigger, .discussion-floating-mark")) {
        const r = el.getBoundingClientRect();
        if (r.width && r.left < b.x + b.width && r.right > b.x && r.top < b.y + b.height && r.bottom > b.y)
          hits.push(el.className);
      }
      return hits;
    }, box);
    assert.deepEqual(covered, [], `${label}: the ring covers a discussion control`);
    return box;
  };
  const takeRing = async (box, term, recorded, hash) => {
    await touch.start(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(50);
    await touch.end();
    // R7: a same-page return changes only the hash.
    await page.waitForURL((url) => decodeURIComponent(url.hash) === hash, { timeout: 15000 });
    await ready(page);
    await page.waitForTimeout(1500);
    const now = await term.boundingBox();
    assert.ok(now && Math.abs(now.y - recorded) <= 4, `back on the sentence: ${now?.y} vs ${recorded}`);
    assert.equal(await page.locator(".wp-return").count(), 0, "the ring stays after the return");
  };

  await check("F1 /world: a place goes within the page, and the ring leads back", async () => {
    await fresh(page, `${base}/world#episode-notes`);
    await ready(page);
    const term = page.locator('#wa-episode-01 a.wp-term[data-wp-term="place:碧栄"]').first();
    const r = await place(page, term, { fraction: 0.62 });
    await touch.start(r.x + r.width / 2, r.y + r.height / 2);
    await page.waitForTimeout(900);
    const held = await plateView(page);
    assertPlate(held, "place:碧栄", "F1 held");
    await touch.end();
    await page.waitForTimeout(600);
    await watchCover(page);
    const recorded = await goWide(term);
    await page.waitForURL((url) => decodeURIComponent(url.hash) === "#wa-location-碧栄", { timeout: 15000 });
    const closedIn = await page.evaluate(() => window.__wpClosed);
    assert.ok(closedIn <= 1500, `the window closed ${Math.round(closedIn)} ms after the commit`);
    await ready(page);
    await page.waitForTimeout(400);
    const landed = await page.evaluate(() => ({
      cover: window.__wpCover,
      top: document.getElementById("wa-location-碧栄").getBoundingClientRect().top,
    }));
    assert.equal(landed.cover, false, "a route cover played for a jump within the page");
    assert.ok(landed.top >= 0 && landed.top < H / 2, `the entry is not in view (${landed.top})`);
    const box = await ringCheck("F1");
    await shot(page, "390-arrived-place");
    await takeRing(box, term, recorded, "#episode-notes");
    await shot(page, "390-returned-place");
    // Again, and the browser's Back instead of the ring: the ring is gone.
    await goWide(term);
    await page.waitForURL((url) => decodeURIComponent(url.hash) === "#wa-location-碧栄", { timeout: 15000 });
    await ringCheck("F1 again");
    await page.goBack();
    await page.waitForURL((url) => url.hash === "#episode-notes", { timeout: 15000 });
    await page.waitForTimeout(1200);
    assert.equal(await page.locator(".wp-return").count(), 0, "the ring outlived Back");
  });

  // A tab switch on /world puts a panel's words under the corner ring, or
  // takes them away, with no scroll (integration review 2026-12-04, finding 2):
  // the ring reads again. The manager archive's rail, its panel just under
  // the ring: 管理外, then back to the first tab.
  const tabSwitch = async (p, t, label) => {
    const tap = async (x, y) => {
      await t.start(x, y);
      await p.waitForTimeout(50);
      await t.end();
    };
    await fresh(p, `${base}/world#episode-notes`);
    await ready(p);
    const term = p.locator('#wa-episode-01 a.wp-term[data-wp-term="place:碧栄"]').first();
    const r = await place(p, term, { fraction: 0.5 });
    await tap(r.x + r.width / 2, r.y + r.height / 2);
    await p.waitForURL((url) => decodeURIComponent(url.hash) === "#wa-location-碧栄", { timeout: 15000 });
    await ready(p);
    await p.locator(".wp-return").waitFor({ state: "visible", timeout: 10000 });
    await p.waitForTimeout(1200);
    await p.evaluate(() => {
      const rail = document.querySelector('main [role="tablist"].manager-archive-tabs');
      const ring = document.querySelector(".wp-return").getBoundingClientRect();
      window.scrollBy({ top: rail.getBoundingClientRect().bottom - (ring.top - 40), behavior: "instant" });
    });
    await p.waitForTimeout(1000);
    const tabs = p.locator('main [role="tablist"].manager-archive-tabs [role="tab"]');
    const read = async (step) => {
      const where = await ringPlace(p);
      const scrollY = await p.evaluate(() => Math.round(scrollY));
      assert.equal(where.seated, false, `${label} ${step}: the ring took a seat on /world`);
      if (where.core.length)
        assert.equal(where.dimmed, true, `${label} ${step}: whole over 「${where.core.join("」「")}」`);
      if (!where.prose.length) assert.equal(where.dimmed, false, `${label} ${step}: dim over no words`);
      return { ...where, scrollY };
    };
    const before = await read("before");
    for (const [index, step] of [
      [1, "管理外"],
      [0, "back"],
    ]) {
      // 管理外 by a tap. Its panel moves the rail below the screen, so the way
      // back to the first tab is its activation (the same selection change).
      if (step === "back") await tabs.nth(index).evaluate((tab) => tab.click());
      else {
        const b = await tabs.nth(index).boundingBox();
        await tap(b.x + b.width / 2, b.y + b.height / 2);
      }
      await p.waitForTimeout(1500);
      assert.equal(await tabs.nth(index).getAttribute("aria-selected"), "true", `${label}: ${step} not selected`);
      const now = await read(step);
      console.log(
        `${label} ${step}: scrollY ${before.scrollY} → ${now.scrollY}, core [${now.core.join(", ")}], ${now.dimmed ? "dimmed" : "whole"}`,
      );
      // The cases under test: the panel's words arrive under the ring, then leave.
      if (step === "管理外")
        assert.ok(now.core.length > 0, `${label}: the panel's words did not come under the ring`);
      else assert.deepEqual(now.prose, [], `${label}: words stayed under the ring after the first tab came back`);
    }
  };
  await check("F7 /world at 390: a tab switch under the corner ring reads it again", async () => {
    await tabSwitch(page, touch, "F7 390");
  });
  await check("F7 /world at 320: a tab switch under the corner ring reads it again", async () => {
    const small = await phoneContext(320, 640);
    try {
      const p = await small.newPage();
      watch(p, "F7 320");
      await tabSwitch(p, await touchDriver(small, p), "F7 320");
    } finally {
      await small.close();
    }
  });

  await check("F2 /world/ep/03: a place goes to /world with the world shutter, and back", async () => {
    await fresh(page, `${base}/world/ep/03`);
    await ready(page);
    const term = page.locator('#ep-story a.wp-term[data-wp-term="place:天守閣"]').first();
    await watchCover(page);
    const recorded = await goWide(term);
    await page.waitForURL(
      (url) => url.pathname === "/world" && decodeURIComponent(url.hash) === "#wa-location-天守閣",
      { timeout: 15000 },
    );
    await ready(page);
    await page.waitForTimeout(600);
    const landed = await page.evaluate(() => ({
      top: document.getElementById("wa-location-天守閣")?.getBoundingClientRect().top ?? null,
    }));
    assert.ok(landed.top !== null && landed.top >= 0 && landed.top < H, `the entry is not in view (${landed.top})`);
    const box = await ringCheck("F2");
    await touch.start(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(50);
    await touch.end();
    await page.waitForURL((url) => url.pathname === "/world/ep/03", { timeout: 15000 });
    await ready(page);
    await page.waitForTimeout(1500);
    const now = await term.boundingBox();
    assert.ok(now && Math.abs(now.y - recorded) <= 4, `back on the sentence: ${now?.y} vs ${recorded}`);
  });
  await check("F4 用語集: a person in a glossary entry goes to the dossier, and back to that entry", async () => {
    await fresh(page, `${base}/world#glossary`);
    await ready(page);
    const term = page.locator('#wa-term-管理権限 a.wp-term[data-wp-term="roa"]').first();
    const recorded = await goWide(term);
    await page.waitForURL((url) => url.pathname === "/riders/lore", { timeout: 20000 });
    await ready(page);
    const box = await ringCheck("F4");
    await touch.start(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(50);
    await touch.end();
    await page.waitForURL((url) => url.pathname === "/world", { timeout: 15000 });
    await ready(page);
    await page.waitForTimeout(1500);
    const now = await term.boundingBox();
    assert.ok(now && Math.abs(now.y - recorded) <= 4, `back on the entry: ${now?.y} vs ${recorded}`);
  });

  await check("F4b 用語集: a place inside a card that may skip its content, there and back", async () => {
    await fresh(page, `${base}/world#glossary`);
    await ready(page);
    const card = page.locator('[id="wa-term-夢への扉"]');
    const term = card.locator('a.wp-term[data-wp-term="place:天守閣"]').first();
    await term.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
    await page.waitForTimeout(500);
    const visibility = await card.evaluate((node) => getComputedStyle(node).contentVisibility);
    console.log(`F4b the 夢への扉 card's content-visibility before the hold: ${visibility}`);
    const recorded = await goWide(term);
    await page.waitForURL((url) => decodeURIComponent(url.hash) === "#wa-location-天守閣", { timeout: 15000 });
    await ready(page);
    const box = await ringCheck("F4b");
    await takeRing(box, term, recorded, "#glossary");
  });

  await check("F the window closes with a roster profile folded under it", async () => {
    await fresh(page, `${base}/world#cast-roster`);
    await ready(page);
    const details = page.locator("details.wa-profile", {
      has: page.locator('a.wp-term[data-wp-term="term:脚本"]'),
    });
    await details.evaluate((node) => (node.open = true));
    await page.waitForTimeout(400);
    const term = details.locator('a.wp-term[data-wp-term="term:脚本"]');
    const r = await place(page, term, { fraction: 0.62 });
    await touch.start(r.x + r.width / 2, r.y + r.height / 2);
    await page.waitForTimeout(900);
    assert.equal((await state(page)).phase, "open", "the hold did not open");
    await details.evaluate((node) => (node.open = false));
    await page.waitForTimeout(300);
    await touch.end();
    await page.waitForTimeout(600);
    const after = await state(page);
    assert.equal(after.phase, "closed", "the window stayed open");
    assert.equal(await term.getAttribute("data-wp-lifted"), null, "the name stayed lifted");
    assert.equal(new URL(page.url()).pathname, "/world", "it went");
  });

  await check("F5 /world/ep/02's teaser: a place goes to /world, and back", async () => {
    await fresh(page, `${base}/world/ep/02`);
    await ready(page);
    const term = page.locator('#ep-next .ep-next-teaser a.wp-term[data-wp-term="place:神聖なる間"]');
    const recorded = await goWide(term);
    await page.waitForURL(
      (url) => url.pathname === "/world" && decodeURIComponent(url.hash) === "#wa-location-神聖なる間",
      { timeout: 20000 },
    );
    await ready(page);
    const box = await ringCheck("F5");
    await touch.start(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(50);
    await touch.end();
    await page.waitForURL((url) => url.pathname === "/world/ep/02", { timeout: 15000 });
    await ready(page);
    await page.waitForTimeout(1500);
    const now = await term.boundingBox();
    assert.ok(now && Math.abs(now.y - recorded) <= 4, `back on the teaser: ${now?.y} vs ${recorded}`);
  });

  await check("F6 a dossier's section: a person goes to their record, and back to the section", async () => {
    await fresh(page, `${base}/managers/rex-loi#dossier-index`);
    await ready(page);
    const term = page.locator('.manager-copy-body a.wp-term[data-wp-term="roa"]').first();
    await term.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "instant" }));
    await page.waitForTimeout(800);
    // Held on a dossier (whose own link rule keeps the prose's colour), the
    // name still leaves its slot.
    const at = await term.boundingBox();
    await touch.start(at.x + at.width / 2, at.y + at.height / 2);
    await page.waitForTimeout(900);
    assert.equal(
      await term.evaluate((node) => node.hasAttribute("data-wp-lifted") && getComputedStyle(node).color),
      "rgba(0, 0, 0, 0)",
      "the lifted name still drawn in the dossier's sentence",
    );
    await touch.end();
    await page.waitForTimeout(700);
    const recorded = await goWide(term);
    await page.waitForURL((url) => url.pathname === "/riders/lore", { timeout: 20000 });
    await ready(page);
    const box = await ringCheck("F6");
    await touch.start(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(50);
    await touch.end();
    await page.waitForURL(
      (url) => url.pathname === "/managers/rex-loi" && url.hash === "#dossier-index",
      { timeout: 15000 },
    );
    await ready(page);
    await page.waitForTimeout(1500);
    const now = await term.boundingBox();
    assert.ok(now && Math.abs(now.y - recorded) <= 4, `back on the section: ${now?.y} vs ${recorded}`);
  });

  await check("F3 a form goes to the archive opened on it, and the ring leads back", async () => {
    await fresh(page, `${base}/world#episode-notes`);
    await ready(page);
    const term = page.locator('#wa-episode-03 a.wp-term[data-wp-term="form:saga-vinculum"]').first();
    const source = await historyAt(page);
    const recorded = await goWide(term);
    // A cross-document go first warms the destination: time the close from the URL change.
    await page.evaluate(() => {
      const layer = document.querySelector(".wp-layer");
      window.__wpLeft = new Promise((resolve) => {
        let at = 0;
        const tick = () => {
          const now = performance.now();
          if (!at && location.pathname === "/form-archive") at = now;
          if (at && layer.dataset.wpPhase === "closed") return resolve(now - at);
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
    });
    await page.waitForURL(
      (url) =>
        url.pathname === "/form-archive" &&
        url.searchParams.get("form") === "vinculum" &&
        url.hash === "#archive-switcher",
      { timeout: 20000 },
    );
    const closedAfter = await page.evaluate(() => window.__wpLeft);
    assert.ok(closedAfter <= 500, `the window closed ${Math.round(closedAfter)} ms after the URL changed`);
    await page.waitForFunction(
      () =>
        document.querySelector("#archive-switcher")?.getAttribute("aria-busy") === "false" &&
        document.querySelector("iframe")?.dataset.archiveKind === "saga",
      null,
      { timeout: 30000 },
    );
    const frame = await (await page.locator('iframe[data-archive-kind="saga"]').elementHandle()).contentFrame();
    await frame.waitForFunction(() => document.querySelector('[data-controller-ready="true"], .v6s-ready'), null, {
      timeout: 30000,
    });
    const open = await frame.evaluate(
      () => document.querySelector('.form-chip[aria-checked="true"]')?.dataset.formId,
    );
    assert.equal(open, "vinculum", "the archive opened on another form");
    const box = await ringCheck("F3");
    await shot(page, "390-arrived-form");
    // The ring meets no archive control, inside the frame or on the page.
    const frameBox = await page.locator('iframe[data-archive-kind="saga"]').boundingBox();
    const inFrame = await frame.evaluate(
      ({ b, f }) => {
        const hits = [];
        for (const el of document.querySelectorAll(
          "button, a[href], input, select, [role='button'], [role='tab'], .archive-discussion-mark",
        )) {
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height) continue;
          const left = r.left + f.x;
          const top = r.top + f.y;
          if (left < b.x + b.width && left + r.width > b.x && top < b.y + b.height && top + r.height > b.y)
            hits.push(el.className || el.tagName);
        }
        return hits;
      },
      { b: box, f: frameBox },
    );
    assert.deepEqual(inFrame, [], `the ring covers an archive control in the frame: ${inFrame.join(", ")}`);
    const onPage = await page.evaluate((b) => {
      const hits = [];
      for (const el of document.querySelectorAll("#archive-switcher button, #archive-switcher a, main button")) {
        const r = el.getBoundingClientRect();
        if (r.width && r.left < b.x + b.width && r.right > b.x && r.top < b.y + b.height && r.bottom > b.y)
          hits.push(el.className || el.tagName);
      }
      return hits;
    }, box);
    assert.deepEqual(onPage, [], `the ring covers an archive control on the page: ${onPage.join(", ")}`);
    await shot(page, "390-arrived-form");
    // The seat holds through resizes (an Android keyboard opening and
    // closing): the pinned ring is not the bar's next control (code review
    // 2026-12-04, finding 1: every re-measure flipped it to the corner).
    for (const height of [620, 844, 620, 844]) {
      await page.setViewportSize({ width: W, height });
      await page.waitForTimeout(1200);
      const cls = await page.evaluate(() => document.querySelector(".wp-return")?.className ?? null);
      assert.equal(cls, "wp-return is-pinned", `F3 390: at 390×${height} the ring left the toolbar seat (${cls})`);
    }
    // Back by history, to the source's own entry.
    const tap = async (x, y) => {
      await touch.start(x, y);
      await page.waitForTimeout(50);
      await touch.end();
    };
    await ringBackFromArchive(page, tap, term, {
      recorded,
      sourceIndex: source.index,
      byHistory: true,
      label: "F3 390",
    });
  });
  // A link inside the archive's frame is a history entry the router does not
  // number (follow-up 2026-12-04): after one, or two, the ring still leads
  // back to the sentence, by the record's own way.
  for (const links of [["#form-selector"], ["#form-selector", "#saga-ratio-title-v5"]]) {
    await check(`F3 390: ${links.length === 1 ? "one link" : "two links"} inside the frame, then the ring leads back`, async () => {
      const tap = async (x, y) => {
        await touch.start(x, y);
        await page.waitForTimeout(50);
        await touch.end();
      };
      await fresh(page, `${base}/world#episode-notes`);
      await ready(page);
      const term = page.locator('#wa-episode-03 a.wp-term[data-wp-term="form:saga-vinculum"]').first();
      await place(page, term, { fraction: 0.5 });
      const source = await historyAt(page);
      const { frameEl, y } = await goToArchive(page, tap, term);
      for (const href of links) await tapFrameLink(page, tap, frameEl, href);
      await ringBackFromArchive(page, tap, term, {
        recorded: y,
        sourceIndex: source.index,
        byHistory: false,
        label: `F3 390 after ${links.join(", ")}`,
      });
    });
  }
  await context.close();
  // Below about 386 px the archive's toolbar has no room for the ring
  // (integration review 2026-12-04, finding 1): it keeps to the corner over the
  // frame, dimmed, and off what the frame reports (its titles and control
  // labels) and off the page's controls; the archive's own 「フォームを選択」
  // takes a tap at its left end, brought to the corner where the ring sat.
  for (const [w, h] of [
    [375, 812],
    [320, 640],
  ]) {
    await check(`F3 ${w}×${h}: the corner ring on the archive dims, keeps off its controls, and leads back`, async () => {
      const narrow = await phoneContext(w, h);
      await narrow.addInitScript(() => {
        window.__wpFrameReports = [];
        window.addEventListener("message", (event) => {
          if (event.data?.type === "deception-world:frame-avoid") window.__wpFrameReports.push(event.data);
        });
        // The ring's entrances (behaviour review 2026-12-04, finding 1).
        window.__wpEntrances = 0;
        document.addEventListener(
          "animationstart",
          (event) => {
            if (event.animationName === "ring-pop-in" && event.target.classList?.contains("wp-return"))
              window.__wpEntrances += 1;
          },
          true,
        );
      });
      try {
        const p = await narrow.newPage();
        watch(p, `F3 ${w}`);
        const t = await touchDriver(narrow, p);
        const tap = async (x, y) => {
          await t.start(x, y);
          await p.waitForTimeout(50);
          await t.end();
        };
        await p.goto(`${base}/world#episode-notes`);
        await ready(p);
        const term = p.locator('#wa-episode-03 a.wp-term[data-wp-term="form:saga-vinculum"]').first();
        const r = await place(p, term, { fraction: 0.5 });
        const source = await historyAt(p);
        await tap(r.x + r.width / 2, r.y + r.height / 2);
        await p.waitForURL((url) => url.pathname === "/form-archive" && url.searchParams.get("form") === "vinculum", {
          timeout: 20000,
        });
        await p.waitForFunction(
          () =>
            document.querySelector("#archive-switcher")?.getAttribute("aria-busy") === "false" &&
            document.querySelector("iframe")?.dataset.archiveKind === "saga",
          null,
          { timeout: 30000 },
        );
        const frameEl = p.locator('iframe[data-archive-kind="saga"]');
        const frame = await (await frameEl.elementHandle()).contentFrame();
        await frame.waitForFunction(() => document.querySelector('[data-controller-ready="true"], .v6s-ready'), null, {
          timeout: 30000,
        });
        await p.locator(".wp-return").waitFor({ state: "visible", timeout: 10000 });
        await p.waitForTimeout(2500);
        /** Where the ring rests against the frame's last report and the page's controls. */
        const rests = (label) =>
          p.evaluate((label) => {
            const ring = document.querySelector(".wp-return");
            const b = ring.getBoundingClientRect();
            const f = document.querySelector("main.form-archive-page > iframe");
            const fr = f.getBoundingClientRect();
            const fx = fr.left + f.clientLeft;
            const fy = fr.top + f.clientTop;
            const meets = (q) => q.left < b.right && q.right > b.left && q.top < b.bottom && q.bottom > b.top;
            const last = window.__wpFrameReports.at(-1);
            const reported = [...(last?.words ?? []), ...(last?.controls ?? [])]
              .map(([left, top, right, bottom]) => ({
                left: Math.max(fx, left + fx),
                top: Math.max(fy, top + fy),
                right: Math.min(fx + f.clientWidth, right + fx),
                bottom: Math.min(fy + f.clientHeight, bottom + fy),
              }))
              .filter((q) => q.right > q.left && q.bottom > q.top && meets(q))
              .map((q) => [q.left, q.top, q.right, q.bottom].map(Math.round).join(","));
            const controls = [];
            for (const el of document.querySelectorAll(
              "button, a[href], input, select, textarea, summary, [role='button'], [role='tab']",
            )) {
              if (el === ring || ring.contains(el)) continue;
              const q = el.getBoundingClientRect();
              if (!q.width || !q.height || !meets(q)) continue;
              const hit = document
                .elementsFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2)
                .find((e) => e !== ring && !ring.contains(e));
              if (hit && (hit === el || el.contains(hit))) controls.push(el.className || el.tagName);
            }
            return {
              label,
              cls: ring.className,
              box: [b.left, b.top, b.right, b.bottom].map(Math.round),
              reports: window.__wpFrameReports.length,
              reported,
              controls,
              over: ring.dataset.overText ?? null,
              opacity: Number(getComputedStyle(ring).opacity),
            };
          }, label);
        const assertRests = (where) => {
          assert.ok(where.reports > 0, `${where.label}: the frame never reported`);
          assert.equal(where.cls, "wp-return", `${where.label}: the ring left the corner (${where.cls})`);
          assert.deepEqual(where.reported, [], `${where.label}: the ring rests on the frame's reported boxes`);
          assert.deepEqual(where.controls, [], `${where.label}: the ring covers a page control`);
          assert.equal(where.over, "true", `${where.label}: over the frame the ring is not marked`);
          assert.ok(Math.abs(where.opacity - 0.58) < 0.02, `${where.label}: dimmed to ${where.opacity}`);
          assert.ok(where.box[1] >= 64 && where.box[3] <= h, `${where.label}: ring at ${where.box}`);
        };
        const arrived = await rests(`F3 ${w} arrived`);
        console.log(`F3 ${w}×${h} arrived: ring ${arrived.box} (${arrived.reports} reports)`);
        assertRests(arrived);
        // On arrival it meets no control drawn in the frame either.
        const box = await p.locator(".wp-return").boundingBox();
        const fb = await frameEl.boundingBox();
        const inFrame = await frame.evaluate(
          ({ b, f }) => {
            const hits = [];
            for (const el of document.querySelectorAll(
              "button, a[href], input, select, [role='button'], [role='tab'], .archive-discussion-mark",
            )) {
              const q = el.getBoundingClientRect();
              // Kept for screen readers only (a 1 px box): not a place to press.
              if (q.width < 2 || q.height < 2) continue;
              const left = q.left + f.x;
              const top = q.top + f.y;
              if (left < b.x + b.width && left + q.width > b.x && top < b.y + b.height && top + q.height > b.y)
                hits.push(el.className || el.tagName);
            }
            return hits;
          },
          { b: box, f: fb },
        );
        assert.deepEqual(inFrame, [], `F3 ${w}: the ring covers an archive control in the frame: ${inFrame.join(", ")}`);
        await shot(p, `${w}-arrived-form`);
        if (w === 375) {
          // A reader scrolls the archive with pauses: the ring's entrance
          // played once, on arrival; it moves only where a control came
          // under it, and at rest it is on no reported box.
          const frameNow = await (await frameEl.elementHandle()).contentFrame();
          const lifts = [];
          for (const dy of [250, 250, 250, -750]) {
            await frameNow.evaluate((dy) => window.scrollBy({ top: dy, behavior: "smooth" }), dy);
            await p.waitForTimeout(1600);
            lifts.push(await p.evaluate(() => document.querySelector(".wp-return").style.translate || "0"));
          }
          const entrances = await p.evaluate(() => window.__wpEntrances);
          console.log(`F3 ${w}×${h} reading: ${entrances} entrance(s); lifts ${lifts.join(" → ")}`);
          assert.equal(entrances, 1, `F3 ${w}: the ring's entrance played ${entrances} times`);
          assertRests(await rests(`F3 ${w} after a read with pauses`));
        }
        // 「フォームを選択」 brought to the corner's height, where the ring sat.
        const select = (f) =>
          f.evaluate(() => {
            const el = [...document.querySelectorAll("a.hero-action")].find((a) => /フォームを選択/.test(a.textContent));
            const q = el.getBoundingClientRect();
            return [q.left, q.top, q.right, q.bottom];
          });
        const toCorner = async (f, fe) => {
          const fbox = await fe.boundingBox();
          const before = await select(f);
          await f.evaluate((dy) => {
            document.scrollingElement.scrollTop = Math.max(0, document.scrollingElement.scrollTop + dy);
          }, (before[1] + before[3]) / 2 + fbox.y - (h - 44));
          await p.waitForTimeout(1500);
          const button = await select(f);
          return [button[0] + fbox.x + 14, (button[1] + button[3]) / 2 + fbox.y];
        };
        const leftEnd = await toCorner(frame, frameEl);
        const cornered = await rests(`F3 ${w} with 「フォームを選択」 at the corner`);
        console.log(`F3 ${w}×${h} 「フォームを選択」 at the corner: ring ${cornered.box}`);
        assertRests(cornered);
        const meets = await p.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id ?? null, leftEnd);
        assert.equal(meets, "form-archive-frame", `F3 ${w}: a tap at 「フォームを選択」's left end meets ${meets}`);
        await shot(p, `${w}-archive-select-at-corner`);
        // The ring leads back to the sentence, by history (no link was taken
        // inside the frame: a frame scroll adds no entry).
        const now = await ringBackFromArchive(p, tap, term, {
          recorded: r.y,
          sourceIndex: source.index,
          byHistory: true,
          label: `F3 ${w}`,
        });
        // Again, and a tap at 「フォームを選択」's left end opens the form selector.
        const again = await historyAt(p);
        await tap(now.x + now.width / 2, now.y + now.height / 2);
        await p.waitForURL((url) => url.pathname === "/form-archive", { timeout: 20000 });
        await p.waitForFunction(() => document.querySelector("iframe")?.dataset.archiveKind === "saga", null, {
          timeout: 30000,
        });
        const frameEl2 = p.locator('iframe[data-archive-kind="saga"]');
        const frame2 = await (await frameEl2.elementHandle()).contentFrame();
        await frame2.waitForFunction(() => document.querySelector('[data-controller-ready="true"], .v6s-ready'), null, {
          timeout: 30000,
        });
        await p.locator(".wp-return").waitFor({ state: "visible", timeout: 10000 });
        await p.waitForTimeout(2500);
        const leftEnd2 = await toCorner(frame2, frameEl2);
        assertRests(await rests(`F3 ${w} again, 「フォームを選択」 at the corner`));
        await tap(...leftEnd2);
        await p.waitForTimeout(1500);
        const opened = await frame2.evaluate(() => ({
          hash: location.hash,
          top: document.getElementById("form-selector")?.getBoundingClientRect().top ?? null,
        }));
        assert.equal(new URL(p.url()).pathname, "/form-archive", `F3 ${w}: the tap on 「フォームを選択」 left the archive`);
        assert.ok(
          opened.hash === "#form-selector" && opened.top !== null && opened.top < 160,
          `F3 ${w}: 「フォームを選択」 did not open the form selector (${JSON.stringify(opened)})`,
        );
        if (w === 375) {
          // That link is a history entry the router does not number: the ring
          // still leads back to the sentence, by the record's own way
          // (follow-up 2026-12-04).
          const back = await ringBackFromArchive(p, tap, term, {
            recorded: now.y,
            sourceIndex: again.index,
            byHistory: false,
            label: `F3 ${w} after #form-selector`,
          });
          await shot(p, `${w}-returned-after-frame-link`);
          // And a go from the same name with no link inside the frame returns
          // by history again.
          const third = await historyAt(p);
          await goToArchive(p, tap, term);
          await ringBackFromArchive(p, tap, term, {
            recorded: back.y,
            sourceIndex: third.index,
            byHistory: true,
            label: `F3 ${w} again, no link inside the frame`,
          });
        }
      } finally {
        await narrow.close();
      }
    });
  }
  // The archive's bottom dock (← 前のフォーム, the form-name pill, →) slides in
  // after a jump past the hero, after the frame has reported the jump (fix A,
  // 2026-12-04): once at rest the corner ring is on none of its buttons, and a
  // tap on the middle of ← stays on the archive. After 「フォームを選択」 at
  // three sizes, and after an instant 900 px frame scroll at 375×812. Other
  // controls under the ring (a form card, the search field: ruled, the frame
  // reports glyphs, not hit areas) are logged, not failed.
  for (const [w, h, how] of [
    [360, 740, "select"],
    [375, 812, "select"],
    [384, 832, "select"],
    [375, 812, "scroll900"],
  ]) {
    const what = how === "select" ? "「フォームを選択」" : "an instant 900 px frame scroll";
    await check(`F3 dock ${w}×${h}: after ${what} the ring rests off the archive's dock`, async () => {
      const ctx = await phoneContext(w, h);
      try {
        const p = await ctx.newPage();
        watch(p, `F3 dock ${w}`);
        const t = await touchDriver(ctx, p);
        const tap = async (x, y) => {
          await t.start(x, y);
          await p.waitForTimeout(50);
          await t.end();
        };
        await p.goto(`${base}/world#episode-notes`);
        await ready(p);
        const term = p.locator('#wa-episode-03 a.wp-term[data-wp-term="form:saga-vinculum"]').first();
        await place(p, term, { fraction: 0.5 });
        const { frameEl } = await goToArchive(p, tap, term);
        const frame = await (await frameEl.elementHandle()).contentFrame();
        const f = await frameEl.boundingBox();
        if (how === "select") {
          // Brought to the middle the way a reader scrolls to it, tapped right of the ring.
          await frame.evaluate(() =>
            [...document.querySelectorAll("a.hero-action")]
              .find((a) => /フォームを選択/.test(a.textContent))
              .scrollIntoView({ block: "center" }),
          );
          await p.waitForTimeout(1800);
          const q = await frame.evaluate(() => {
            const r = [...document.querySelectorAll("a.hero-action")]
              .find((a) => /フォームを選択/.test(a.textContent))
              .getBoundingClientRect();
            return [r.left + r.width * 0.6, r.top + r.height / 2];
          });
          await tap(q[0] + f.x, q[1] + f.y);
        } else
          await frame.evaluate(() => {
            document.scrollingElement.scrollTop += 900;
          });
        await p.waitForTimeout(2000);
        const ring = await p.locator(".wp-return").boundingBox();
        const at = await frame.evaluate(
          ({ b, f }) => {
            const overlap = (q) => {
              const w = Math.min(q.right + f.x, b.x + b.width) - Math.max(q.left + f.x, b.x);
              const h =
                Math.min(Math.min(q.bottom, innerHeight) + f.y, b.y + b.height) - Math.max(Math.max(q.top, 0) + f.y, b.y);
              return w > 0 && h > 0 ? Math.round(h) : 0;
            };
            const dock = [...document.querySelectorAll(".mobile-dock button")]
              .filter((n) => n.getClientRects().length)
              .map((n) => {
                const q = n.getBoundingClientRect();
                return {
                  label: (n.getAttribute("aria-label") || n.textContent || "").trim().replace(/\s+/g, " "),
                  middle: [(q.left + q.right) / 2 + f.x, (q.top + q.bottom) / 2 + f.y],
                  overlap: overlap(q),
                };
              });
            const others = [];
            for (const n of document.querySelectorAll("button, a[href], input, label, [role='button'], [role='radio']")) {
              if (n.closest(".mobile-dock")) continue;
              const q = n.getBoundingClientRect();
              if (q.width < 2 || q.height < 2 || q.bottom <= 0 || q.top >= innerHeight) continue;
              const o = overlap(q);
              if (o)
                others.push(
                  `${(n.getAttribute("aria-label") || n.textContent || n.getAttribute("placeholder") || n.tagName).trim().replace(/\s+/g, " ").slice(0, 16)} (${o} px)`,
                );
            }
            return { dock, others: [...new Set(others)] };
          },
          { b: ring, f },
        );
        console.log(
          `F3 dock ${w}×${h} ${how}: ring ${[ring.x, ring.y, ring.x + ring.width, ring.y + ring.height].map(Math.round)}; dock ${at.dock.map((d) => `${d.label} ${d.overlap} px`).join(" · ")}${at.others.length ? `; also under it (ruled): ${at.others.join(", ")}` : ""}`,
        );
        if (how === "select") await shot(p, `${w}-dock-after-select`);
        assert.equal(at.dock.length, 3, `F3 dock ${w}: the dock is not shown (${at.dock.length} buttons)`);
        for (const d of at.dock) assert.equal(d.overlap, 0, `F3 dock ${w}: the ring rests on 「${d.label}」 (${d.overlap} px)`);
        const previous = at.dock.find((d) => /前/.test(d.label)) ?? at.dock[0];
        await tap(...previous.middle);
        await p.waitForTimeout(1500);
        assert.equal(new URL(p.url()).pathname, "/form-archive", `F3 dock ${w}: a tap on ← left the archive`);
      } finally {
        await ctx.close();
      }
    });
  }
}

// ---------------------------------------------------------------- G: density
// PLAN-B2 §4.3: no screen of a synopsis column holds more than 10 marks at 390,
// 8 at 320 (the densest measured screens).
async function densest(page, selector, band) {
  return page.evaluate(
    ({ selector, band }) => {
      for (const details of document.querySelectorAll("#ep-story details, details.wa-profile"))
        details.open = true;
      const tops = [...document.querySelectorAll(`${selector} a.wp-term`)]
        .map((a) => a.getBoundingClientRect())
        .filter((r) => r.width)
        .map((r) => r.top + scrollY)
        .sort((a, b) => a - b);
      let most = 0;
      for (let i = 0, j = 0; i < tops.length; i += 1) {
        while (tops[i] - tops[j] > band) j += 1;
        most = Math.max(most, i - j + 1);
      }
      return { most, marks: tops.length };
    },
    { selector, band },
  );
}
const DENSITY = [
  { name: "world synopsis", path: "/world#episode-notes", selector: ".wa-episode-synopsis", limit: [10, 8] },
  // Batch 2, B3/B4/B6: measured at 390 and 320 (progress.md), then pinned.
  ...["rex-loi", "shuza", "reemu", "opus"].map((id) => ({
    name: `dossier ${id}`,
    path: `/managers/${id}#dossier-index`,
    selector: ".manager-sections",
    limit: [3, 3],
  })),
  ...["yoake-mamori", "dante"].map((id) => ({
    name: `dossier ${id}`,
    path: `/characters/${id}#dossier-index`,
    selector: ".manager-sections",
    limit: [3, 3],
  })),
  ...["01", "02", "03", "04"].map((no) => ({
    name: `teaser${no}`,
    path: `/world/ep/${no}`,
    selector: "#ep-next .ep-next-teaser",
    limit: [4, 4],
  })),
  { name: "glossary", path: "/world#glossary", selector: ".wa-glossary", limit: [2, 2] },
  { name: "brief", path: "/world#world-brief", selector: ".wa-brief-grid", limit: [2, 2] },
  { name: "locations", path: "/world#world-brief", selector: ".wa-locations", limit: [5, 4] },
  { name: "roster", path: "/world#cast-roster", selector: ".wa-roster", limit: [4, 3] },
  ...episodeNumbers.map((no) => ({
    name: `ep${no} synopsis`,
    path: `/world/ep/${no}`,
    selector: "#ep-story .ep-prose",
    limit: [10, 8],
  })),
];
async function phaseG() {
  const measured = {};
  for (const [W, H, i] of [
    [390, 844, 0],
    [320, 568, 1],
  ]) {
    const context = await phoneContext(W, H);
    const page = await context.newPage();
    watch(page, `G ${W}`);
    for (const surface of DENSITY) {
      await check(`G ${surface.name}@${W}`, async () => {
        await page.goto(`${base}${surface.path}`);
        await ready(page);
        const { most, marks } = await densest(page, surface.selector, H);
        measured[`${surface.name}@${W}`] = `${most} of ${marks}`;
        assert.ok(marks > 0, "no marks");
        assert.ok(most <= surface.limit[i], `${most} marks in one ${H} px screen (limit ${surface.limit[i]})`);
      });
    }
    await context.close();
  }
  console.log(`G densest screen: ${JSON.stringify(measured)}`);
}

// ---------------------------------------------------------------- H: the discussion UI
// Batch 2 (PLAN §5.4): no mark, window or restyle inside the comments, and a
// visitor's words are never a surface. The comments are stubbed (never posted):
// a comment whose author and body hold names the portal marks elsewhere.
const STUB_TEXT = "碧栄でローアが管理権限を使い、ヴィンクルムサーガが現れた";
async function stubDiscussion(context) {
  await context.route("**/api/discussion?**", (route) => {
    const request = route.request();
    if (request.method() !== "GET") return route.abort();
    const view = new URL(request.url()).searchParams.get("view");
    const body =
      view === "viewer"
        ? { signedIn: false, canModerate: false, liked: false, likedCommentIds: [], ownCommentIds: [] }
        : {
            commentCount: 1,
            likeCount: 0,
            nextCursor: null,
            comments: [
              {
                id: "wp-stub-1",
                authorName: "碧栄のローア",
                body: STUB_TEXT,
                createdAt: "2026-12-04T00:00:00.000Z",
                editedAt: null,
                likeCount: 0,
              },
            ],
          };
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });
}
const NEVER = "[data-discussion-page], .site-discussion, .discussion-dialog, .discussion-mark-layer";
const DISCUSSION_LOOK = [
  ".discussion-page h2",
  ".discussion-status",
  ".discussion-body",
  ".discussion-trigger",
  ".discussion-floating-mark",
];
async function discussionLook(page) {
  return page.evaluate((selectors) => {
    const out = {};
    for (const selector of selectors) {
      const el = document.querySelector(selector);
      if (!el) {
        out[selector] = null;
        continue;
      }
      const style = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      out[selector] = {
        font: style.font,
        color: style.color,
        decoration: style.textDecorationLine,
        wordBreak: style.wordBreak,
        lineHeight: style.lineHeight,
        box: [Math.round(r.width), Math.round(r.height)],
      };
    }
    return out;
  }, DISCUSSION_LOOK);
}
async function phaseH() {
  const { wordPortalRecord } = await import("../src/lib/word-portal-text.ts");
  const ep06 = WORLD_EPISODE_NOTES.find((episode) => episode.no === "06");
  const ep06Marks = wordPortalRecord(ep06.synopsis).reduce(
    (sum, parts) => sum + parts.marks.filter(Boolean).length,
    0,
  );
  const looks = {};
  for (const width of [390, 1440]) {
    const phone = width < 900;
    const context = phone
      ? await phoneContext(390, 844)
      : await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await stubDiscussion(context);
    const page = await context.newPage();
    watch(page, `H ${width}`);
    for (const path of ["/world/ep/06", "/world"]) {
      await check(`H ${path}@${width}`, async () => {
        await page.goto(`${base}${path}`);
        await ready(page);
        const section = page.locator(path === "/world" ? "footer.site-discussion" : "#discussion-world-ep-06");
        await section.scrollIntoViewIfNeeded();
        await page.locator(`${path === "/world" ? "footer.site-discussion" : "#discussion-world-ep-06"} .discussion-content`).waitFor({ timeout: 20000 });
        await page.locator(".discussion-body", { hasText: STUB_TEXT }).first().waitFor({ timeout: 20000 });
        await page.waitForTimeout(400);
        looks[`${path}@${width}`] = await discussionLook(page);
        if (process.env.RECORD_H) return;
        const view = await page.evaluate((never) => {
          const terms = [...document.querySelectorAll("a.wp-term")];
          return {
            inside: terms.filter((a) => a.closest(never)).length,
            outsideStory: terms.filter((a) => !a.closest("#ep-story")).length,
            total: terms.length,
          };
        }, NEVER);
        assert.equal(view.inside, 0, "a mark inside the discussion UI");
        if (path === "/world/ep/06") {
          assert.equal(view.outsideStory, 0, "a mark outside #ep-story on /world/ep/06");
          assert.equal(view.total, ep06Marks, "EP.06's marks");
        }
        // Presses and resting pointers on the discussion open nothing.
        const targets = [
          page.locator(".discussion-body", { hasText: STUB_TEXT }).first(),
          page.locator(`${path === "/world" ? "footer.site-discussion" : "#discussion-world-ep-06"} h2`).first(),
        ];
        const trigger = page
          .locator(".discussion-trigger:visible, .discussion-floating-mark:visible")
          .first();
        if (await trigger.count()) targets.push(trigger);
        const touch = phone ? await touchDriver(context, page) : null;
        for (const target of targets) {
          await target.scrollIntoViewIfNeeded({ timeout: 5000 });
          await page.waitForTimeout(300);
          const r = await target.boundingBox();
          if (!r) continue;
          const x = r.x + Math.min(r.width / 2, 40);
          const y = r.y + r.height / 2;
          if (touch) {
            await touch.start(x, y);
            await page.waitForTimeout(900);
            const phase = await page.evaluate(() => document.querySelector(".wp-layer")?.dataset.wpPhase ?? "none");
            await touch.end();
            // The page has marks, so the host is there: "none" would prove nothing.
            assert.equal(phase, "closed", `a hold on the discussion (${phase})`);
          } else {
            await page.mouse.move(x - 4, y);
            await page.mouse.move(x, y, { steps: 3 });
            await page.waitForTimeout(1000);
            const phase = await page.evaluate(() => document.querySelector(".wp-layer")?.dataset.wpPhase ?? "none");
            assert.equal(phase, "closed", `a resting pointer on the discussion (${phase})`);
          }
          // Close a dialog a trigger may have opened.
          await page.keyboard.press("Escape");
        }
        if (process.env.BASE_H) {
          const before = JSON.parse(readFileSync(process.env.BASE_H, "utf8"))[`${path}@${width}`];
          assert.deepEqual(looks[`${path}@${width}`], before, "the discussion's computed look");
        }
      });
    }
    await context.close();
  }
  if (process.env.RECORD_H) {
    writeFileSync(process.env.RECORD_H, JSON.stringify(looks, null, 1));
    console.log(`recorded the discussion's look → ${process.env.RECORD_H}`);
  }
}

if (phases.includes("A")) await phaseA();
if (engine === "chromium") {
  if (phases.includes("B")) await phaseB();
  if (phases.includes("C")) await phaseC();
  if (phases.includes("D")) await phaseD();
  if (phases.includes("E")) await phaseE();
  if (phases.includes("F")) await phaseF();
  if (phases.includes("G")) await phaseG();
  if (phases.includes("H")) await phaseH();
}
await check("console", async () =>
  assert.deepEqual(consoleErrors, [], `console errors: ${consoleErrors.join(" | ").slice(0, 800)}`),
);
await browser.close();
if (failures.length) {
  console.error(`word portal: ${failures.length} failure(s)`);
  process.exit(1);
}
console.log("word portal: ok");
