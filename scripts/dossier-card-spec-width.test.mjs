import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import postcss from "postcss";

const readSheet = (path) => postcss.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const sheet = readSheet("../src/styles-dossier-zenith.css");
const card = ".form-pickup-record .form-pickup-spec";

test("the archive links wrap instead of widening the grid shared with the form cards", () => {
  const links = readSheet("../src/styles-ring-dossier.css");
  const archive = 'html[data-family="dossier"] main.manager-page .dossier-form-archive';
  const rule = links.nodes.find((node) => node.selector === archive);
  assert.ok(rule);
  const declarations = Object.fromEntries(rule.nodes.map(({ prop, value }) => [prop, value]));
  assert.equal(declarations["flex-wrap"], "wrap");
  assert.equal(declarations["min-width"], "0");
});

test("form card specs stay two columns through 421–520px and return to three at 521px", () => {
  const columns = [];
  sheet.walkDecls("grid-template-columns", ({ parent, value }) => {
    if (parent.selector.replace(/\s+/g, " ").endsWith(card)) {
      columns.push([parent.parent.params ?? null, value]);
    }
  });
  assert.deepEqual(columns, [
    [null, "repeat(3, minmax(0, 1fr))"],
    ["(max-width: 520px)", "repeat(2, minmax(0, 1fr))"],
  ]);
});

test("the two-column card resets three-column spans before filling an odd last row", () => {
  const spans = [];
  sheet.walkAtRules("media", (media) => {
    if (media.params !== "(max-width: 520px)") return;
    media.walkDecls("grid-column", ({ parent, value }) => {
      const selector = parent.selector.replace(/\s+/g, " ");
      if (selector.includes(card)) spans.push([selector.split(card).at(-1).trim(), value]);
    });
  });
  assert.deepEqual(spans, [
    ["> div:last-child:nth-child(n)", "auto"],
    ["> div:last-child:nth-child(odd)", "1 / -1"],
  ]);
});
