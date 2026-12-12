import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const css = readFileSync(new URL("../src/styles-episode-page.css", import.meta.url), "utf8");

// 2026-12-04 polish. The EP story is justified; with the baseline's phrase
// breaking (word-break: auto-phrase) whole phrases left the line end and
// justification spread the gap: 76 of 139 lines on EP.06 at 375 opened 1.5em
// and wider. Like the site's other long-form prose, it breaks flush.
test("episode prose is justified and set flush", () => {
  const prose = css.match(/\.episode-page \.ep-prose p,\n\.episode-page \.ep-next-teaser \{[^}]*\}/)?.[0];
  assert.ok(prose, "the episode prose rule");
  assert.match(prose, /text-align: justify;/);
  assert.match(prose, /word-break: normal;/);
  assert.match(prose, /overflow-wrap: anywhere;/);
});

test("episode story tracks shrink and keep the disclosure before its content", () => {
  for (const name of ["ep-story-layout", "ep-prose", "ep-story-more"]) {
    const rule = css.match(new RegExp(String.raw`\.episode-page \.${name} \{[^}]*\}`))?.[0];
    assert.ok(rule, `the ${name} rule`);
    assert.match(rule, /grid-template-columns: minmax\(0, 1fr\);/);
  }
  const summaries = [...css.matchAll(/\.ep-story-more[^\n{]*> summary[^\n{]*\{([^}]*)\}/g)];
  assert.ok(summaries.length > 0, "the disclosure rules");
  for (const [, declarations] of summaries) {
    assert.doesNotMatch(declarations, /\border:/);
  }
});

// The episode index pills were 40px tall, under the 44px touch target.
test("the episode index links are 44px touch targets", () => {
  const index = css.match(/\.episode-page \.ep-index a \{[^}]*\}/)?.[0];
  assert.ok(index, "the episode index link rule");
  assert.ok(Number(index.match(/min-height: (\d+)px;/)?.[1]) >= 44);
  assert.ok(Number(index.match(/min-width: (\d+)px;/)?.[1]) >= 44);
});
