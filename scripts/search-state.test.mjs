import assert from "node:assert/strict";
import test from "node:test";
import { defaultParseSearch } from "@tanstack/react-router";
import { validateSearchState } from "../src/components/search/search-state.ts";

test("coerces primitive query values and rejects arrays and objects", () => {
  assert.equal(validateSearchState({ q: 42 }).q, "42");
  assert.equal(validateSearchState({ q: false }).q, "false");
  assert.equal(validateSearchState({ q: null }).q, "null");
  assert.equal(validateSearchState({ q: ["invalid"] }).q, undefined);
  assert.equal(validateSearchState({ q: { text: "invalid" } }).q, undefined);
  assert.equal(validateSearchState({ q: "x".repeat(130) }).q, "x".repeat(120));
  // The cut never leaves half of a surrogate pair (it would come back as U+FFFD).
  assert.equal(validateSearchState({ q: `${"x".repeat(119)}𠮷` }).q, "x".repeat(119));
  assert.equal(validateSearchState({ q: `${"x".repeat(118)}𠮷y` }).q, `${"x".repeat(118)}𠮷`);
});

test("JSON-quoted search URLs keep complete characters and repair unpaired surrogates", () => {
  const q = JSON.stringify("資料\ud800𠮷\udc00🔎");
  const parsed = defaultParseSearch("?" + new URLSearchParams({ q }));
  const { q: query } = validateSearchState(parsed);
  assert.equal(query, "資料\ufffd𠮷\ufffd🔎");
  assert.equal(decodeURIComponent(encodeURIComponent(query)), query);
});

test("keeps only recognized categories and lets the page default unknown values to all", () => {
  assert.deepEqual(validateSearchState({ category: "people" }), {
    q: undefined,
    category: "people",
    shown: undefined,
  });
  assert.equal(validateSearchState({ category: "all" }).category, "all");
  assert.equal(validateSearchState({ category: "unknown" }).category, undefined);
});

test("clamps visible-result count and rejects non-finite values", () => {
  assert.equal(validateSearchState({ shown: 10 }).shown, 24);
  assert.equal(validateSearchState({ shown: 24 }).shown, 24);
  assert.equal(validateSearchState({ shown: 47.9 }).shown, 47);
  assert.equal(validateSearchState({ shown: 144 }).shown, 144);
  assert.equal(validateSearchState({ shown: 900 }).shown, 144);
  assert.equal(validateSearchState({ shown: "Infinity" }).shown, undefined);
  assert.equal(validateSearchState({ shown: Number.POSITIVE_INFINITY }).shown, undefined);
  assert.equal(validateSearchState({ shown: "not-a-number" }).shown, undefined);
  assert.equal(validateSearchState({ shown: Symbol("invalid") }).shown, undefined);
});
