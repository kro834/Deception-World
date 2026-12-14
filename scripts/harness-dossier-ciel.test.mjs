import assert from "node:assert/strict";
import test from "node:test";
import { assertZeusAnchorReading, dossierCielViewports } from "./dossier-ciel-viewports.mjs";
import { planChecks } from "./harness/selection.mjs";

const id = "verify-dossier-ciel-reading";
const verifier = "scripts/verify-dossier-ciel-reading.mjs";
const revealStyles = [
  "src/styles-ring-dossier.css",
  "src/styles-fx-motion.css",
  "src/styles-dynamic-gui.css",
  "src/styles-sovereign-file.css",
];
const checksFor = (files) => planChecks({ files }).checks.filter((c) => c.id.startsWith(id));

test("Ciel reading checks run once per engine and motion preference, even for combined changes", () => {
  const checks = checksFor([...revealStyles, verifier, "src/components/world/dossier-orbit.tsx"]);
  const channel = process.env.PW_BROWSER_CHANNEL === "chromium" ? "chromium" : "chrome";
  assert.deepEqual(
    checks.map(({ id, env, browsers }) => [
      id,
      env.PW_BROWSER,
      env.PW_DOSSIER_MOTION,
      env.PW_BROWSER_CHANNEL,
      browsers,
    ]),
    [
      [id, "chromium", undefined, channel, [channel]],
      [id + "-motion", "chromium", "normal", channel, [channel]],
      [id + "-webkit", "webkit", undefined, undefined, ["webkit"]],
      [id + "-webkit-motion", "webkit", "normal", undefined, ["webkit"]],
    ],
  );
  for (const check of checks) {
    assert.equal(check.kind, "browser");
    assert.deepEqual(check.args, [verifier]);
    assert.equal(check.baseUrlEnv, "BASE_URL");
    assert.equal(check.localOnly, true);
    assert.equal(check.requiresProductionBuild, true);
    assert.equal(check.timeoutMs, 180_000);
  }
});

test("each Ciel reveal stylesheet, placement source or verifier alone selects all four variants", () => {
  for (const path of [
    ...revealStyles,
    "src/styles-chrome-elevation.css",
    "src/styles-stage-dossier.css",
    "src/styles-dossier-reading.css",
    "scripts/dossier-ciel-viewports.mjs",
    "src/components/zeus-button.tsx",
    "src/components/world/dossier-orbit.tsx",
    "src/components/world/manager-stub.tsx",
    "src/lib/zeus-surface.ts",
    verifier,
  ]) {
    assert.deepEqual(
      checksFor([path]).map((c) => c.id),
      [id, id + "-motion", id + "-webkit", id + "-webkit-motion"],
      path,
    );
  }
});

test("Ciel reading variants do not follow unrelated shared, dossier or lookalike files", () => {
  for (const path of [
    "src/styles-ring-chrome.css",
    "src/styles-person-reading.css",
    "src/styles-fx-motion.css.bak",
    "src/styles-dynamic-gui-legacy.css",
    "src/styles-sovereign-file-preview.css",
    "src/styles-sovereign-file.css.bak",
    "src/components/world/world-chrome.tsx",
    "scripts/verify-dossier-ciel-reading.test.mjs",
    "scripts/dossier-ciel-viewports.test.mjs",
  ]) {
    assert.deepEqual(checksFor([path]), [], path);
  }
});

test("only Zeus in WebKit normal motion gains the extra 320px touch anchor probe", () => {
  const widths = (slug, useWebkit, normalMotion) =>
    dossierCielViewports({ slug, useWebkit, normalMotion }).map(
      ({ width, height, anchorProbe }) => [width, height, anchorProbe],
    );
  const phone = [390, 844, false];
  const reduced = [[320, 844, false], phone, [667, 375, false]];
  for (const useWebkit of [false, true]) {
    for (const slug of ["rex-loi", "zeus"]) {
      assert.deepEqual(widths(slug, useWebkit, false), reduced);
      const expected = useWebkit && slug === "zeus" ? [phone, [320, 844, true]] : [phone];
      assert.deepEqual(widths(slug, useWebkit, true), expected);
    }
  }
});

test("Zeus accepts the original two-pixel tolerance but rejects 475→478 and missing text", () => {
  const sample = (scrollY, visible = 5) => assertZeusAnchorReading(475, { scrollY, visible });
  for (const offset of [473, 475, 477]) sample(offset);
  assert.throws(() => sample(478), /expected 475px, got 478px/);
  assert.throws(() => sample(472), /expected 475px, got 472px/);
  assert.throws(() => sample(475, 0), /text missing/);
});
