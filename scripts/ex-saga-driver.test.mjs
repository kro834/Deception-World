import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import {
  EX_SAGA_COMPATIBLE_CORES,
  EX_SAGA_CONTEXT_RETENTION,
  EX_SAGA_DRIVER_RELEASE,
  EX_SAGA_DRIVER_STATES,
  EX_SAGA_DRIVER_STATE_ORDER,
  EX_SAGA_EFFORT_TIERS,
  EX_SAGA_EVALUATIONS,
  EX_SAGA_RESEARCH_QUOTES,
  EX_SAGA_SYSTEM_CARD,
} from "../src/components/ex-saga-driver/ex-saga-driver-data.ts";
import { getMenuPageContext } from "../src/lib/menu-page-context.ts";
import { SITE_PAGE_ENTRIES } from "../src/lib/site-page-registry.ts";
import { discussionPageTarget } from "../src/lib/discussion/registry.ts";

const root = resolve(import.meta.dirname, "..");
const read = (path) => readFileSync(resolve(root, path), "utf8");

test("EX-SD11 data defines the three canonical hardware states, effort tiers, and self-resonance trace", () => {
  assert.deepEqual(EX_SAGA_DRIVER_STATE_ORDER, ["base", "dual-ex", "rexonance"]);
  assert.equal(EX_SAGA_DRIVER_RELEASE.modelId, "EX-SD11");
  assert.equal(EX_SAGA_DRIVER_STATES.base.tabTitle, "素の展開状態");
  assert.equal(EX_SAGA_DRIVER_STATES["dual-ex"].tabTitle, "デュアルエクスコア装填時");
  assert.equal(
    EX_SAGA_DRIVER_STATES.rexonance.tabTitle,
    "デュアルエクスコア＆レクソナンスコア装填時",
  );
  assert.match(EX_SAGA_DRIVER_STATES.rexonance.summary, /《自己共鳴》/);
  assert.match(EX_SAGA_DRIVER_STATES.rexonance.systemCall, /Ultra DEUS/);
  assert.match(EX_SAGA_DRIVER_STATES.rexonance.systemCall, /REXONANCE DEUS/);
  assert.equal(EX_SAGA_EVALUATIONS.length, 4);
  assert.deepEqual(
    EX_SAGA_EFFORT_TIERS.map((tier) => tier.level),
    ["low", "medium", "high", "xhigh", "max"],
  );
  assert.ok(EX_SAGA_RESEARCH_QUOTES.length >= 2);
  assert.match(EX_SAGA_CONTEXT_RETENTION.title, /Cross-Window Fixed-Point Notes/);
  assert.equal(EX_SAGA_COMPATIBLE_CORES.length, 8);
  assert.equal(EX_SAGA_SYSTEM_CARD.containmentHighlight.legacyValue, "48.0%");
  assert.equal(EX_SAGA_SYSTEM_CARD.containmentHighlight.flagshipValue, "0.0%");
  assert.ok(EX_SAGA_SYSTEM_CARD.preparednessRows.length >= 4);
});

test("/ex-saga-driver is wired into side menu, page registry, and discussion registry", () => {
  const chrome = read("src/components/world/world-chrome.tsx");
  const findSection = chrome.slice(
    chrome.indexOf("<p>FIND A RECORD</p>"),
    chrome.indexOf("<LibraryCurrentButton"),
  );
  assert.match(findSection, /to="\/ex-saga-driver"/);
  assert.ok(SITE_PAGE_ENTRIES.some((entry) => entry.path === "/ex-saga-driver"));
  assert.equal(discussionPageTarget("/ex-saga-driver"), "page:ex-saga-driver");

  const menuCtx = getMenuPageContext("/ex-saga-driver");
  assert.ok(menuCtx, "menu page context exists for /ex-saga-driver");
  const pageSource = read("src/components/ex-saga-driver/ex-saga-driver.tsx");
  for (const [id] of menuCtx.sections) {
    assert.ok(pageSource.includes(`id="${id}"`), `section #${id} exists in component`);
  }
});

test("styles-ex-saga-driver.css honors luxury monograph typography, motion, and performance budgets", () => {
  const css = read("src/styles-ex-saga-driver.css");
  assert.doesNotMatch(css, /\binfinite\b/);
  assert.doesNotMatch(css, /\bbackdrop-filter\b/);
  assert.doesNotMatch(css, /filter:\s*blur/i);
  assert.doesNotMatch(css, /\bwill-change\b/);
  assert.match(css, /--exd-font-serif:/);
  assert.match(css, /@media\s*\(forced-colors:\s*active\)/);
  for (const [, px] of css.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)) {
    assert.ok(Number(px) >= 12, `font-size ${px}px >= 12px`);
  }
});
