#!/usr/bin/env node
// 言葉の覗き穴 (word portal), batch 1: the browser check.
//   A  text identity of every touched surface against a baseline record
//      (RECORD=<file> writes that record from BASE_URL; BASE_RECORD=<file>
//      compares), plus the hairline's computed look and the hit area.
// Prints "word portal: ok" or exits 1.
//   BASE_URL=http://127.0.0.1:8941 [BASE_RECORD=<json>] [RECORD=<json>] [PHASES=A]
//   [CAPTURE_DIR=<dir>] PW_BROWSER_CHANNEL=chrome node scripts/verify-word-portal.mjs
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";

const base = process.env.BASE_URL || "http://127.0.0.1:8941";
const phases = (process.env.PHASES || "A").split(",");
const captureDir = process.env.CAPTURE_DIR || "";
if (captureDir) mkdirSync(captureDir, { recursive: true });
const browser = await chromium.launch({ channel: process.env.PW_BROWSER_CHANNEL || "chrome" });
const failures = [];
const check = async (label, work) => {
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
  const summary = {};
  for (const [key, paragraphs] of Object.entries(record)) {
    await check(`A ${key}`, async () => {
      assert.ok(paragraphs.length > 0, "no paragraphs");
      for (const p of paragraphs)
        assert.equal(p.text.replace(/\s+/g, ""), p.inner.replace(/\s+/g, ""));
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
    }
    await context.close();
  }
}

if (phases.includes("A")) await phaseA();
await browser.close();
if (failures.length) {
  console.error(`word portal: ${failures.length} failure(s)`);
  process.exit(1);
}
console.log("word portal: ok");
