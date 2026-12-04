// A compound name's own joints, for a heading that must wrap on a phone.
// WebKit has no word-break: auto-phrase, and its keep-all finds no break
// inside a run of kanji and kana: a long name is cut at the column's edge,
// one character alone on the next line (…ハイブリッド装 / 甲). A <wbr> at each
// joint gives it a break between words; the text itself is as written
// (joined, the pieces are the input).
//
// A joint stands between a kanji word (two characters or more) and a
// katakana word (three or more) after it, and between a katakana word and a
// kanji word of three or more: マスターピース / 固形金属 / ハイブリッド装甲.
// A two-kanji word after katakana is that word's own ending
// (ハイブリッド装甲, サイファー系統) and a single kanji before it its prefix
// (旧サイファー, 他ライダー): both stay on their word.
//
// A name written with hiragana is a phrase, not a compound: it wraps between
// its phrases (PhrasedText) and keeps its words together. Chrome's balanced
// wrapping otherwise takes the earlier joint and parts a noun from the
// rest of its phrase (2. 他ライダー / 最強形態群を凌駕する基礎諸元).
const COMPOUND_SEAM =
  /[\u30a1-\u30fa\u30fc]{3}(?=[\u4e00-\u9fff]{3})|[\u4e00-\u9fff]{2}(?=[\u30a1-\u30fa]{3})/gu;
const HIRAGANA = /[\u3041-\u3096]/u;
const MARK = "\ue001";

/** A name that reads as a phrase: it has a particle or an ending in hiragana. */
export const isPhrase = (text: string): boolean => HIRAGANA.test(text);

/** A compound name's words, in order; a phrase is one piece. */
export const compoundSeams = (text: string): string[] =>
  isPhrase(text) ? [text] : text.replace(COMPOUND_SEAM, `$&${MARK}`).split(MARK);
