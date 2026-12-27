import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { rangeCodepoints } from "./build-font-subsets.mjs";
import { woff2Glyphs } from "./font-subsets/woff2-glyphs.mjs";
import { planChecks } from "./harness/selection.mjs";

const asset = "public/fonts/dw-parallax.woff2";
const file = (path) => readFileSync(new URL("../" + path, import.meta.url));
const range = (first, last) => Array.from({ length: last - first + 1 }, (_, i) => first + i);
const points = (text) => Array.from(text, (c) => c.codePointAt(0));
const display = new Set([...range(0x20, 0x7e), ...points("ĀĒĪŌŪāēīōū"), ...range(0x30a1, 0x30fc)]);

test("DW Parallax has a distinct glyph for every display character in its small local file", () => {
  const bytes = file(asset);
  assert.equal(bytes.toString("ascii", 0, 4), "wOF2");
  assert.equal(bytes.readUInt32BE(8), bytes.length);
  assert.ok(bytes.length < 12 * 1024);
  const required = new Set([
    ...display,
    ...points("世界は、欺瞞でできている。記録の先へ。世界を辿る、資料を見つける。"),
  ]);
  const glyphs = woff2Glyphs(bytes, [...required]);
  assert.ok(glyphs.every(Boolean), "no .notdef in the supported set");
  assert.equal(new Set(glyphs).size, required.size);
});

test("the Japanese masthead characters cannot intrude into the general display stack", () => {
  const css = file("src/styles.css").toString();
  const faces = [...css.matchAll(/@font-face\s*{([^}]+)}/g)]
    .map(([, block]) => block)
    .filter((block) => block.includes('url("/fonts/dw-parallax.woff2")'));
  assert.equal(faces.length, 2);
  for (const face of faces) assert.match(face, /font-display:\s*swap;/);
  const general = faces.find((block) => block.includes('"DW Parallax"'));
  const title = faces.find((block) => block.includes('"DW Parallax Title"'));
  const range = general.match(/unicode-range:\s*([^;]+);/)[1];
  assert.deepEqual(new Set(rangeCodepoints(range)), display);
  assert.doesNotMatch(title, /unicode-range:/);
  assert.doesNotMatch(file("src/styles-opening-fonts.css").toString(), /DW Parallax/);
});

const displayProfiles = [
  ["chromium", "phone"],
  ["webkit", "phone"],
  ["chromium", "wide"],
  ["webkit", "wide"],
];

function profiles(checks) {
  return checks
    .filter(({ id }) => id.startsWith("verify-display-typography"))
    .map(({ env }) => [env.PW_ENGINE, env.TYPE_PROFILES]);
}

test("a display font change exercises normal delivery and fallback in both engines", () => {
  const { checks } = planChecks({ files: [asset] });
  const suites = checks.filter(({ id }) => id.startsWith("verify-display-typography"));
  assert.deepEqual(profiles(suites), displayProfiles);
  assert.ok(suites.every((s) => s.requiresProductionBuild && s.localOnly));
});

test("a reading column or heading change checks typography independently of the font files", () => {
  for (const file of [
    "src/components/world/world-special.tsx",
    "src/components/world/world-poster-reel.css",
    "src/components/zeus-button.tsx",
    "src/components/world/world-exploration.tsx",
    "src/components/world/use-reading-fit.ts",
    "src/components/dream-chapter/dream-reading-room.tsx",
    "src/lib/name-break-rules.js",
    "src/styles-reading-astra.css",
    "src/styles-world-wall.css",
    "src/styles-world-horizon.css",
    "src/styles-stage-world.css",
    "src/styles-people-plate.css",
    "src/styles-dossier-zenith.css",
    "src/components/search/search-ui.tsx",
  ]) {
    const { checks } = planChecks({ files: [file] });
    assert.deepEqual(profiles(checks), displayProfiles, file);
  }
});

test("font tooling keeps the full gates and runs every display profile", () => {
  for (const file of [
    "scripts/build_dw_parallax.py",
    "scripts/build-font-subsets.mjs",
    "scripts/verify-display-typography.mjs",
    "scripts/font-subsets/kanji.py",
    "scripts/font-subsets/woff2-glyphs.mjs",
  ]) {
    const { checks, unknownFiles } = planChecks({ files: [file] });
    assert.deepEqual(unknownFiles, [], file);
    const selected = new Set(checks.map((check) => check.id));
    for (const id of [
      "lint",
      "typecheck",
      "test",
      "build",
      "verify-display-typography",
      "verify-display-typography-webkit",
      "verify-display-typography-wide",
      "verify-display-typography-wide-webkit",
    ])
      assert.ok(selected.has(id), file + " needs " + id);
  }
});
