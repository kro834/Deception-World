import assert from "node:assert/strict";
import test from "node:test";
import { SEARCH_CATEGORIES, isSearchCategory } from "../src/lib/search-categories.ts";
import { validateSearchState } from "../src/components/search/search-state.ts";
import {
  matchesRecordReturnSource,
  recordReturnSourceSearch,
} from "../src/lib/record-return-state.ts";

test("every displayed category survives a filtered search and reading-return journey", () => {
  for (const { id } of SEARCH_CATEGORIES) {
    const source = validateSearchState({ q: "サーガ", category: id, shown: 72 });
    const returned = recordReturnSourceSearch("/search", source);
    assert.ok(returned, id);
    const restored = validateSearchState(returned);
    assert.equal(restored.q, source.q, id);
    assert.equal(restored.category ?? "all", id);
    assert.equal(restored.shown, source.shown, id);
  }
});

test("blank search URLs and record returns share the same expanded index", () => {
  const browse = { category: "world", shown: 48 };
  const pathname = "/search";
  const cardId = "record-return-search-id-test";
  const search = recordReturnSourceSearch(pathname, browse);
  for (const q of [" \t　", "\u00a0", ""]) {
    const blank = { ...browse, q };
    assert.deepEqual(validateSearchState(blank), validateSearchState(browse));
    assert.deepEqual(recordReturnSourceSearch(pathname, blank), search);
    assert.ok(matchesRecordReturnSource({ pathname, search, cardId }, { pathname, search: blank }));
  }

  const q = " 毒牙　";
  assert.equal(validateSearchState({ ...browse, q }).q, q);
  assert.equal(recordReturnSourceSearch(pathname, { ...browse, q }).q, q);
});

test("unknown and non-string categories cannot enter a saved reading journey", () => {
  for (const value of ["obsolete", "__proto__", "constructor", ["people"], {}, null, 0]) {
    assert.equal(isSearchCategory(value), false);
    assert.equal(validateSearchState({ category: value }).category, undefined);
    assert.deepEqual(recordReturnSourceSearch("/search", { q: "人物", category: value }), {
      q: "人物",
    });
  }
});
