import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// 2026-12-04 polish. /download has its own comments (page:download), which
// the site appends after the page. The page was a 100dvh scroller under the
// site's body lock, so the comments sat below the locked screen: no wheel or
// swipe reached them at any size. The document scrolls there now.
test("the download page's comments can be scrolled to", () => {
  assert.match(read("src/lib/discussion/registry.ts"), /"\/download": "page:download"/);
  const css = read("src/styles-download.css");
  const page = css.match(/\n\.export-page \{([^}]*)\}/)?.[1];
  assert.ok(page, "the page rule");
  assert.match(page, /min-height: 100svh;/);
  assert.doesNotMatch(page, /\n\s*height: 100dvh;/);
  assert.doesNotMatch(page, /overflow-y: auto;/);
  // Outside the loading and rail locks (styles.css), which keep the page still.
  const body = css.match(
    /\nhtml:not\(\[data-loading\]\):not\(\[data-rail-lock\]\) body:has\(main\.export-page\) \{([^}]*)\}/,
  )?.[1];
  assert.ok(body, "the document scroll rule");
  assert.match(body, /height: auto;/);
  assert.match(body, /overflow-y: auto;/);
  // The comments paint over the poster's fixed ground (an isolated main's
  // ::before), not under it.
  assert.match(css, /body:has\(main\.export-page\) > \.site-discussion \{\s*isolation: isolate;\s*\}/);
});
