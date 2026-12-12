import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const css = readFileSync(new URL("../src/styles-quick-search.css", import.meta.url), "utf8");
const dialog = css.match(/dialog\.quick-search\s*\{([^}]+)\}/)[1];
const panel = css.match(/\.quick-search-panel\s*\{([^}]+)\}/)[1];
const top = dialog.match(/--qs-top:\s*([^;]+);/)[1];
const maximum = panel.match(/max-height:\s*([^;]+);/)[1];

// Evaluate these authored CSS lengths against a short landscape/split viewport.
// This catches a sheet whose scroll area fits its own max-height but whose
// top margin pushes its footer below the locked document's viewport.
function length(
  value,
  height,
  { topInset = 0, bottomInset = 0, topOffset = top, bottomOffset = "0px", keyboard } = {},
) {
  const expression = value
    .replaceAll("var(--qs-keyboard-space)", keyboard?.space)
    .replaceAll("var(--qs-visible-height)", `${keyboard?.height}px`)
    .replaceAll("var(--qs-visible-top)", `${keyboard?.top}px`)
    .replaceAll("var(--qs-top)", topOffset)
    .replaceAll("var(--qs-bottom)", bottomOffset)
    .replaceAll("env(safe-area-inset-top, 0px)", `${topInset}px`)
    .replaceAll("env(safe-area-inset-bottom, 0px)", `${bottomInset}px`)
    .replace(/([0-9.]+)d?vh/g, (_, n) => String((Number(n) * height) / 100))
    .replace(/([0-9.]+)px/g, "$1")
    .replace(/\b(min|max)\(/g, "Math.$1(")
    .replace(/\bcalc\(/g, "(");
  assert.match(expression.replace(/Math\.(min|max)/g, ""), /^[0-9.\s()+,*\-/]+$/);
  return Function(`return (${expression})`)();
}

const landscape = css.match(
  /@media \(orientation: landscape\) and \(max-height: 500px\) and \(max-width: 980px\) and \(pointer: coarse\) \{([\s\S]*?)\n\}/,
)[1];

test("short landscape geometry yields to the keyboard on both sheet and panel", () => {
  // The iPad exclusion used to add a class of specificity, beating the later
  // keyboard selectors even though both sets of lengths were correct alone.
  const geometry = [...landscape.matchAll(/([^{}]+)\{[^{}]*max-height:[^{}]*\}/g)];
  assert.deepEqual(
    geometry.map(([, selector]) => selector.trim()),
    [
      'html:where(:not([data-ipad-viewport="contained"])) dialog.quick-search',
      'html:where(:not([data-ipad-viewport="contained"])) dialog.quick-search .quick-search-panel',
    ],
  );
  const [, sheet, panel] = css.match(
    /dialog\.quick-search\[data-keyboard-viewport="true"\] \{([^}]+)\}\s*dialog\.quick-search\[data-keyboard-viewport="true"\] \.quick-search-panel \{([^}]+)\}/,
  );
  const keyboard = {
    height: 200,
    top: 24,
    space: sheet.match(/--qs-keyboard-space:\s*([^;]+);/)[1],
  };
  const topOffset = sheet.match(/--qs-top:\s*([^;]+);/)[1];
  for (const topInset of [0, 32]) {
    const dimensions = { keyboard, topOffset, topInset };
    const y = length(sheet.match(/margin-top:\s*([^;]+);/)[1], 390, dimensions);
    assert.equal(y, keyboard.top + Math.max(8, topInset));
    for (const box of [sheet, panel]) {
      const available = length(box.match(/max-height:\s*([^;]+);/)[1], 390, dimensions);
      assert.equal(y + available, keyboard.top + keyboard.height - 8);
    }
  }
});

test("short panels use one scroller with both overlaid and layout-resizing keyboards", () => {
  assert.match(
    css,
    /dialog\.quick-search:is\(\[data-keyboard-viewport="true"\], \[data-short-viewport\]\) \.quick-search-panel \{[^}]*overflow: auto;[^}]*overscroll-behavior: contain;/,
  );
  assert.match(
    css,
    /\[data-short-viewport\]\s+\.quick-search-list \{[^}]*flex: none;[^}]*overflow: visible;/,
  );
  assert.match(
    css,
    /:is\(\[data-keyboard-viewport="true"\], \[data-short-viewport\]\) \.quick-search-field \{[^}]*flex-shrink: 0;/,
  );
});

for (const height of [320, 600, 700, 834, 1194]) {
  test(`quick-search results and footer fit a ${height}px landscape/split viewport`, () => {
    const offset = length(top, height);
    const available = length(maximum, height);
    assert.ok(available > 0);
    assert.ok(
      offset + available <= height - 24,
      `${offset} + ${available} exceeds the bottom escape margin`,
    );
  });
}

test("phone sheet and scroll panel fit above the home indicator and below the top inset", () => {
  const [, phone, phonePanel] = css.match(
    /@media \(max-width: 640px\) \{\s*dialog\.quick-search \{([^}]+)\}\s*\.quick-search-panel \{([^}]+)\}/,
  );
  const topOffset = phone.match(/--qs-top:\s*([^;]+);/)[1];
  const bottomOffset = phone.match(/--qs-bottom:\s*([^;]+);/)[1];
  for (const [topInset, bottomInset] of [
    [0, 0],
    [59, 34],
  ]) {
    const height = 667;
    const dimensions = { topInset, bottomInset, topOffset, bottomOffset };
    const y = length(phone.match(/margin-top:\s*([^;]+);/)[1], height, dimensions);
    assert.equal(y, Math.max(12, topInset));
    for (const sheet of [phone, phonePanel]) {
      const available = length(sheet.match(/max-height:\s*([^;]+);/)[1], height, dimensions);
      assert.equal(y + available, height - Math.max(12, bottomInset));
    }
  }
});
