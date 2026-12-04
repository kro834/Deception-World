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

// The works screen's 展示・資料 tiles are 16:10 with a 150px floor; as grid
// items with a ratio they took 240px whatever their column, so from about
// 800px down they ran into each other (8px at the iPad mini's 744px, 32px on
// a sideways iPhone SE, whose last tile ran 15px off the screen).
test("the works destination tiles keep to their columns", () => {
  const rule = read("src/styles-home-directory.css").match(
    /\.command-deck:not\(#d\) \.home-directory \.command-deck-destinations a \{[^}]*\}/,
  )?.[0];
  assert.ok(rule, "the destination tile rule");
  assert.match(rule, /aspect-ratio: 16 \/ 10;/);
  assert.match(rule, /min-height: 150px;/);
  assert.match(rule, /justify-self: stretch;/);
});
