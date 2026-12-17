import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("World mode leaves the document the only scroller, so sticky bars stay", () => {
  // `hidden` on <body> under a scrolling <html> makes <body> a scroll container
  // that never scrolls; whatever sticks inside it leaves with the page.
  const css = read("src/styles-world-addon.css");
  const [, body] = /\nhtml\[data-mode="world"\] body \{([^}]*)\}/.exec(css);
  assert.match(body, /overflow-x: hidden;[\s\S]*overflow-x: clip;\s*overflow-y: visible;/);
});
