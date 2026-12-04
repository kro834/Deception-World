/* The 六詠 ring's copy, as written, with <wbr> at its phrase seams (owner
   2026-12-03: 「案３と案５を実装して」; the approved picture's lines,
   最上位管理人、六詠。/ 六つの個体記録を / 照合できます。). Chrome finds the
   seams itself (word-break: auto-phrase); WebKit has no auto-phrase, so
   the phone ring's copy keeps its words whole there with keep-all, breaking
   at 、 and 。 and at these seams. The seam rule is the dossier headings'
   (PhrasedText, dossier-reader.tsx): after a particle or an ending, where
   the next word starts in kanji or katakana. */
const PHRASE_SEAM =
  /(より|から|まで|ので|[のをにへとがはでもやてたずなく])(?=(?![ァィゥェォッャュョヮヵヶ])[ァ-ヺ一-鿿])/gu;
const PHRASE_MARK = "";

export function RingCopy({ text }: { text: string }) {
  return text
    .replace(PHRASE_SEAM, `$1${PHRASE_MARK}`)
    .split(PHRASE_MARK)
    .flatMap((phrase, index) => (index ? [<wbr key={`seam-${index}`} />, phrase] : [phrase]));
}
