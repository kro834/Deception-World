import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PHRASE_STEMS } from "../src/lib/phrase-terms.generated.js";
import { LABEL_CAP, PROSE_CAP, splitPhraseUnits } from "../src/lib/phrase-units.js";

const css = readFileSync(new URL("../src/styles-world-map.css", import.meta.url), "utf8");
const units = (text, cap) => splitPhraseUnits(text, cap)?.filter((_, index) => index % 2);

// 2026-12-04 polish. At 320 the back pill (128px), 変身ラボ (90.5px) and the
// menu (48px) with 12px gaps needed 290.5px of a 288px row, so the actions
// dropped under the back pill and jumped there when the menu mounted.
test("the world map header keeps one row at 320", () => {
  const narrow = css.match(/@media \(max-width: 359px\) \{\s*\.wm-header,\s*\.wm-header-actions \{\s*column-gap: (\d+)px;/);
  assert.ok(narrow, "the 359px header gaps");
  const gap = Number(narrow[1]);
  assert.ok(128 + gap + 90.5 + gap + 48 <= 288);
});

// In the 270-300px detail column (651-1100px, sideways phones) the names ran
// under 出典: イリュージョンクルムサーガ by 80px at 820 and 57px at 1180.
test("long connection names in the narrow detail column stay clear of 出典", () => {
  assert.match(css, /\.wm-page \.wm-detail li > button \{\s*container-type: inline-size;\s*\}/);
  assert.match(css, /\.wm-page \.wm-detail li > button > span \{\s*word-break: normal;\s*\}/);
  const narrow = css.match(/@container \(max-width: (\d+)px\) \{([\s\S]*?)\n\}/);
  assert.ok(narrow, "the narrow-button container rule");
  assert.ok(Number(narrow[1]) >= 145, "it covers the 144px buttons of the 276px column");
  assert.match(narrow[2], /> span \{\s*flex-wrap: wrap;\s*\}/);
  assert.match(narrow[2], /> span > b \{\s*margin-left: auto;\s*padding-left: 10px;\s*\}/);
});

test("ラストヴィンクルム breaks at its own joint in a label, never inside a word", () => {
  assert.ok(PHRASE_STEMS.includes("ラスト"));
  assert.deepEqual(units("ラストヴィンクルム", LABEL_CAP), ["ラスト", "ヴィンクルム"]);
  assert.deepEqual(units("ラストヴィンクルムサーガ", LABEL_CAP), ["ラスト", "ヴィンクルム", "サーガ"]);
  // Prose keeps the name whole, and the shorter names stay as they were.
  assert.deepEqual(units("ラストヴィンクルム", PROSE_CAP), ["ラストヴィンクルム"]);
  assert.deepEqual(units("ラストマルチ", LABEL_CAP), ["ラストマルチ"]);
  assert.deepEqual(units("ブラストフォーム", LABEL_CAP), ["ブラスト", "フォーム"]);
});
