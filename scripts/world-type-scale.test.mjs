import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import postcss from "postcss";

function declarations(sheet, property, selector) {
  const rules = [];
  const css = readFileSync(new URL(`../src/styles-${sheet}.css`, import.meta.url), "utf8");
  postcss.parse(css).walkDecls(property, ({ parent, value }) => {
    if (selector.test(parent.selector.replace(/\s+/g, " "))) {
      rules.push(value.replace(/\s/g, ""));
    }
  });
  return rules;
}

test("World prose keeps its 12px floor in the fallback, fluid and phone rules", () => {
  assert.deepEqual(declarations("world-astra", "font-size", /\.story-copy > p$/), [
    "max(12px,clamp(0.9375rem,1.22vw,1.0625rem))",
    "max(12px,clamp(0.9375rem,calc(1.22vw*(1rem/16px)),1.0625rem))",
    "max(12px,0.9375rem)",
  ]);
  assert.deepEqual(declarations("world-astra", "font-size", /\.story-lead-sequel$/), [
    "max(12px,0.8125rem)",
  ]);
});

test("dossier chapter titles preserve the original minimum and scale the fluid term", () => {
  assert.deepEqual(declarations("dossier-zenith", "--dossier-chapter-title-size", /main\.manager-page$/), [
    "calc(clamp(22px,2.3vw,32px)+max(0px,1.375rem-22px))",
    "max(clamp(22px,2.3vw,32px),clamp(1.375rem,calc(2.3vw*(1rem/16px)),2rem))",
  ]);
});
