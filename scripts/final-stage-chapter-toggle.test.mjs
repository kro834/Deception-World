import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// The empty current-chapter chip must never hide the expanded chapter list.
test("Final Stage hides an empty chapter chip only while the list is closed", () => {
  const css = readFileSync(new URL("../src/styles-final-stage-elevation.css", import.meta.url), "utf8");
  const hideRule = css.match(/([^{}]*nav:not\(:has\(a:is\(\[aria-current="location"\],\s*:focus-visible\)\)\))\s*\{\s*display:\s*none\s*;/);
  assert.ok(hideRule, "missing empty-chip hide rule");
  assert.match(hideRule[1], /header\.rxs-local-nav:not\(\[data-chapters-open="true"\]\)/);
  assert.match(css, /header\.rxs-local-nav\[data-chapters-open="true"\]\s+nav\s*\{[^}]*display:\s*grid/s);
});
