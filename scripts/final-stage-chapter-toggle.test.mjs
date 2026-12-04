import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// The empty current-chapter chip must never hide the expanded chapter list.
for (const cssFile of ["styles-final-stage-elevation.css", "styles-extreme-saga.css", "styles-far-from-exhibit.css"]) {
  test(cssFile + " hides an empty chapter chip only while the list is closed", () => {
    const css = readFileSync(new URL("../src/" + cssFile, import.meta.url), "utf8");
    const hideRule = css.match(/([^{}]*nav:not\(:has\(a:is\(\[aria-current="location"\],\s*:focus-visible\)\)\))\s*\{\s*display:\s*none\s*;/);
    assert.ok(hideRule, "missing empty-chip hide rule");
    assert.match(hideRule[1], /header\.rxs-local-nav:not\(\[data-chapters-open="true"\]\)/);
    assert.match(css, /header\.rxs-local-nav\[data-chapters-open="true"\]\s+nav\s*\{[^}]*display:\s*grid/s);
  });
}
