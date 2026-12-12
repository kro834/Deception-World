import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import postcss from "postcss";
import { specificity } from "./glass-selector-buckets.mjs";

function forcedRules(file) {
  const sheet = postcss.parse(readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8"));
  const rules = [];
  sheet.walkRules((rule) => {
    if (rule.parent.params !== "(forced-colors: active)") return;
    const selector = rule.selector.replace(/\s+/g, " ");
    const styles = {};
    rule.walkDecls(({ prop, value, important }) => {
      styles[prop] = important ? `${value} !important` : value;
    });
    rules.push({ selector, styles });
  });
  return rules;
}

const library = forcedRules("styles-library-atelier.css");
const pressed = library.find(({ selector }) =>
  selector.includes('.library-card-actions > button[aria-pressed="true"]'),
);

test("selected library controls paint the system pair without a Canvas text backplate", () => {
  assert.ok(pressed);
  assert.ok(pressed.selector.startsWith('html[data-family="library"]'));
  assert.doesNotMatch(pressed.selector, /data-button-style/);
  for (const group of ["scope-row", "filter-row", "card-actions"]) {
    assert.ok(pressed.selector.includes(`.library-${group} > button[aria-pressed="true"]`));
  }
  assert.equal(pressed.styles.background, "Highlight !important");
  assert.equal(pressed.styles.color, "HighlightText !important");
  assert.equal(pressed.styles["forced-color-adjust"], "none");
  assert.equal(pressed.styles["text-shadow"], "none");
});

test("both selected counts use the same system pair even in a dark scheme", () => {
  const count = library.find(
    ({ selector }) =>
      selector.includes(".library-scope-row") &&
      selector.endsWith('button[aria-pressed="true"] > span'),
  );
  assert.ok(count);
  assert.match(count.selector, /#library-main.*\.library-filter-row/);
  assert.equal(count.styles.background, "transparent");
  assert.equal(count.styles.color, "inherit");
  assert.equal(count.styles["border-color"], "currentColor");
  assert.equal(count.styles.opacity, "1");
});

test("the selection has a border and only keyboard focus adds the outer ring", () => {
  const glass = forcedRules("styles-liquid-glass-controls.css").find(({ selector }) =>
    selector.includes("[data-lg-seg-current]"),
  );
  // The library's normal outline must beat the glass pill but yield to :focus-visible.
  assert.doesNotMatch(glass.styles.outline, /!important/);
  const a = specificity(pressed.selector);
  const b = specificity(glass.selector);
  const first = a.findIndex((value, i) => value !== b[i]);
  assert.ok(a[first] > b[first]);
  assert.equal(pressed.styles.border, "2px solid Highlight !important");
  assert.equal(pressed.styles.outline, "none");
  assert.equal(pressed.styles["outline-offset"], "3px");
  const focus = library.findLast(
    ({ selector }) => selector.includes("button") && selector.endsWith(":focus-visible"),
  );
  assert.equal(focus.styles.outline, "2px solid Highlight !important");
});
