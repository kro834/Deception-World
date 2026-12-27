import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { COLOUR_RANGE_KEY, getColourRange } from "../src/lib/colour-range.ts";
import { DEVICE_PROFILE_SCRIPT } from "../src/lib/device-profile-gate.js";

const CONDITION =
  "screen and (color-gamut: p3) and (forced-colors: none) and (prefers-contrast: no-preference)";
const sheet = (...texts) => ({ cssRules: texts.map((mediaText) => ({ media: { mediaText } })) });

function start(saved) {
  const attributes = {};
  const listeners = {};
  const document = {
    documentElement: { setAttribute: (name, value) => (attributes[name] = value) },
    addEventListener: (type, listener) => (listeners[type] = listener),
    styleSheets: [],
  };
  const window = {
    localStorage: { getItem: (key) => saved[key] ?? null },
    matchMedia: () => ({ matches: false }),
    history: {},
  };
  runInNewContext(DEVICE_PROFILE_SCRIPT, { window, document, navigator: { userAgent: "" } });
  return { attributes, listeners, document };
}

test("nothing is touched for a visitor who made no choice, or who runs the light renderer", () => {
  for (const saved of [
    {},
    { [COLOUR_RANGE_KEY]: "wide", "deception-world:render-quality:v1": "lightweight" },
  ]) {
    const { attributes, listeners } = start(saved);
    assert.equal(attributes["data-colour-range"], undefined);
    assert.deepEqual(listeners, {});
  }
});

test("the choice opens the wide rules of early and late sheets, and keeps the other conditions", () => {
  const { attributes, listeners, document } = start({ [COLOUR_RANGE_KEY]: "wide" });
  assert.equal(attributes["data-colour-range"], "wide");
  const early = sheet(CONDITION, "(max-width: 739px)");
  const late = sheet(CONDITION);
  const blocked = {
    get cssRules() {
      throw new Error("another origin");
    },
  };
  document.styleSheets.push(blocked, early);
  listeners.DOMContentLoaded();
  listeners.load({ target: { sheet: late } });
  listeners.load({ target: {} });
  const open = "screen and (forced-colors: none) and (prefers-contrast: no-preference)";
  assert.deepEqual(
    early.cssRules.map(({ media }) => media.mediaText),
    [open, "(max-width: 739px)"],
  );
  assert.equal(late.cssRules[0].media.mediaText, open);
});

test("every wide rule is a top-level block with the condition the script looks for", () => {
  // The release build receives the source tree without the Git index.
  const src = new URL("../src/", import.meta.url);
  let matches = 0;
  for (const entry of readdirSync(src, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".css")) continue;
    const file = join(entry.parentPath, entry.name);
    const source = readFileSync(file, "utf8");
    const lines = source.split("\n").filter((line) => line.includes("color-gamut"));
    for (const line of lines) assert.equal(line, `@media ${CONDITION} {`, file);
    matches += lines.length;
  }
  assert.ok(matches > 0, "Expected color-gamut rules in the source stylesheets");
});

test("the switch is offered on a monitor that does not report the wide colours", (t) => {
  const root = { dataset: {} };
  let matching = [];
  t.after(() => {
    delete globalThis.document;
    delete globalThis.window;
  });
  globalThis.document = { documentElement: root };
  globalThis.window = {
    matchMedia: (query) => ({ matches: matching.some((part) => query.includes(part)) }),
  };
  assert.equal(getColourRange(), "unavailable", "a phone");
  matching = ["pointer: fine", "color-gamut"];
  assert.equal(getColourRange(), "unavailable", "a P3 screen has them already");
  matching = ["pointer: fine"];
  assert.equal(getColourRange(), "off");
  root.dataset.colourRange = "wide";
  assert.equal(getColourRange(), "on");
  root.dataset.worldEffects = "economy";
  assert.equal(getColourRange(), "unavailable");
});
