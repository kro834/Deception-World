import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

function mediaBlocks(css, query) {
  const blocks = [];
  for (let start = css.indexOf(`@media (${query}) {`); start !== -1; start = css.indexOf(`@media (${query}) {`, start + 1)) {
    let depth = 0;
    for (let index = css.indexOf("{", start); index < css.length; index += 1) {
      if (css[index] === "{") depth += 1;
      if (css[index] === "}" && (depth -= 1) === 0) {
        blocks.push({ start, text: css.slice(start, index + 1) });
        break;
      }
    }
  }
  return blocks;
}

test("Library: under 360px the wordmark breaks between its words instead of running under the 資料室 pill", () => {
  const css = read("src/styles-command-records.css");
  const selector =
    'html[data-family="library"] body .library-page.library-atelier:not(#p5l#p5l#p5l) > header.library-topbar > a {';
  // The phone rule that holds DECEPTION WORLD on one line, with the same selector.
  const oneLine = css.indexOf(`${selector}\n    white-space: nowrap;`);
  assert.notEqual(oneLine, -1, "the phone wordmark rule keeps one line from 360px up");
  const narrow = mediaBlocks(css, "max-width: 359px").find((block) => block.text.includes(selector));
  assert.ok(narrow, "a rule under 360px addresses the same wordmark");
  assert.match(narrow.text, /white-space: normal;/);
  assert.ok(narrow.start > oneLine, "it follows the one-line rule, so it wins at equal specificity");
});

test("Gallery: under 360px the favourite label stays inside its pill on narrow tiles", () => {
  const css = read("src/styles-ring-gallery.css");
  const selector =
    'html[data-family="gallery"] body .gallery-page[data-gallery-page] .gallery-favorite-toggle:not(#ring-x#ring-x) {';
  const base = css.indexOf(selector);
  assert.notEqual(base, -1);
  const baseRule = css.slice(base, css.indexOf("}", base));
  assert.match(baseRule, /min-height: 44px;/, "the pill keeps its 44px tap height");
  assert.match(baseRule, /white-space: nowrap;/);
  const narrow = mediaBlocks(css, "max-width: 359px").find((block) => block.text.includes(selector));
  assert.ok(narrow, "a rule under 360px addresses the same pill");
  assert.ok(narrow.start > base, "it follows the base rule, so it wins at equal specificity");
  assert.match(narrow.text, /padding-inline: 4px;/);
  assert.match(narrow.text, /letter-spacing: 0;/);
  // If a tile is narrower still, the heart wraps above the word; the word itself never splits.
  assert.match(narrow.text, /white-space: normal;/);
  assert.match(narrow.text, /word-break: keep-all;/);
  assert.doesNotMatch(narrow.text, /min-height|font-size/, "tap height and type size stay as approved");
});
