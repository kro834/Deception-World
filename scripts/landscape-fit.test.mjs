import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// 2026-12-04 polish. On a sideways iPhone (844x390, 59px side safe areas)
// the comments under every page began 16px in, under the island, while the
// page above them kept clear.
test("the comments clear a sideways iPhone's side safe areas", () => {
  const rule = read("src/styles-discussion.css").match(/\.site-discussion \{[^}]*\}/)?.[0];
  assert.ok(rule, "the comments block rule");
  assert.match(
    rule,
    /calc\(100% - 2 \* max\(1rem, env\(safe-area-inset-left, 0px\), env\(safe-area-inset-right, 0px\)\)\)/,
  );
});

// The works screen's 展示・資料 tiles once had a ratio and a 150px floor; as
// grid items they took 240px whatever their column, so from about 800px down
// they ran into each other (8px at the iPad mini's 744px, 32px on a sideways
// iPhone SE, whose last tile ran 15px off the screen). Since 2026-12-23 they
// are one justified wall: the column sizes each tile and no floor widens it.
test("the works destination tiles keep to their columns", () => {
  const sheet = read("src/styles-home-directory.css");
  const rules = [...sheet.matchAll(/[^{}]*\.command-deck-destinations a(?::nth-child\(\d\))? \{[^}]*\}/g)]
    .map(([rule]) => rule);
  const tile = rules.find((rule) => /justify-self/.test(rule));
  assert.ok(tile, "the destination tile rule");
  assert.match(tile, /justify-self: stretch;/);
  assert.match(tile, /min-width: 0;/);
  for (const rule of rules) assert.doesNotMatch(rule, /min-(?:height|block-size|width): (?!0;)/);
});
