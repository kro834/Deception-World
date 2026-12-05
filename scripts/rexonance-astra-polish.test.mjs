import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (rel) =>
  readFileSync(new URL(`../${rel}`, import.meta.url), "utf8").replace(
    /\/\*[\s\S]*?\*\//g,
    "",
  );

test("Rexonance special site apex layer establishes Astra Obsidian × Champagne Bullion × Pale Ice monograph tokens and restores heading datum rules", () => {
  const apex = read("src/styles-rexonance-apex.css");
  assert.match(apex, /--rxa-astra-obsidian-0:\s*#03060c/);
  assert.match(apex, /--rxa-astra-bullion:\s*#e8d3a3/);
  assert.match(apex, /--rxa-astra-ice:\s*#9adcf5/);
  assert.match(
    apex,
    /> \.rxs-section\s*> \.rxs-section-heading\s*\{[\s\S]*?border-bottom:\s*1px solid/,
    "chapter headings keep their horizontal Vernier datum rule",
  );
  // Hero h1 and chapter h2 must not be made transparent via background-clip:text in apex.css
  // so type-20261021.css renders crisp solid Alabaster Platinum glyphs.
  assert.doesNotMatch(
    apex,
    /> \.rxs-hero\s+h1\s*\{[^}]*-webkit-text-fill-color:\s*transparent/,
  );
  assert.doesNotMatch(
    apex,
    /> \.rxs-section\s*> \.rxs-section-heading\s*> h2[\s\S]*?-webkit-text-fill-color:\s*transparent/,
  );
});

test("Rexonance typography layer removes CJK stroke counter bleed and neon magenta shadow bloom", () => {
  const typeCss = read("src/styles-rexonance-type-20261021.css");
  assert.match(typeCss, /--rxt-astra-platinum:\s*#f5f7fb/);
  assert.match(typeCss, /--rxt-astra-bullion:\s*#ebd5a7/);
  assert.match(typeCss, /\.rxs-hero h1\s*\{[^}]*-webkit-text-stroke:\s*0;/);
  assert.match(typeCss, /\.rxs-section-heading h2[\s\S]*?-webkit-text-stroke:\s*0;/);
  assert.doesNotMatch(typeCss, /--rxt-w13-magenta/);
  assert.doesNotMatch(typeCss, /-webkit-text-stroke:\s*0\.(?:25|35)px/);
});

test("Rexonance motion layer removes flat #091423 chapter-map override and uniform 136deg neon border-box", () => {
  const motionCss = read("src/styles-rexonance-motion-20261021.css");
  assert.doesNotMatch(motionCss, /#091423/);
  assert.doesNotMatch(motionCss, /#rxw13/);
  assert.doesNotMatch(motionCss, /#ff74d4/);
  assert.match(
    motionCss,
    /> \.rxk-rail\s*> \.rxk-rail-track\s*> \.rxk-rail-fill\s*\{[\s\S]*?#e8d3a3/,
  );
});

test("Rexonance World pickup & dossier dialog adopt architectural radii, readable metadata floors, and tabular telemetry", () => {
  const pickupCss = read("src/styles-world/rexonance-pickup.css");
  assert.doesNotMatch(pickupCss, /18px 62px 30px 18px/);
  assert.doesNotMatch(pickupCss, /18px 54px 24px 18px/);
  assert.doesNotMatch(pickupCss, /72px 72px/);
  assert.doesNotMatch(pickupCss, /font-size:\s*[789]px/);
  assert.match(pickupCss, /\.is-rexonance-pickup \.form-pickup-card\s*\{[^}]*border-radius:\s*24px;/);
  assert.match(pickupCss, /\.form-pickup-dialog\.is-rexonance-dialog\s*\{[^}]*border-radius:\s*24px;/);
  assert.match(pickupCss, /\.is-rexonance-dialog \.form-pickup-stats\s*\{[^}]*font-variant-numeric:\s*tabular-nums lining-nums;/);
});
