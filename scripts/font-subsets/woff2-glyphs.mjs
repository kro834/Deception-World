import assert from "node:assert/strict";
import { brotliDecompressSync } from "node:zlib";

/** The glyph ids a WOFF2 file's Windows Unicode cmap gives the code points. */
export function woff2Glyphs(bytes, codePoints) {
  const numTables = bytes.readUInt16BE(12);
  let at = 48;
  const base128 = () => {
    let value = 0;
    for (let i = 0; i < 5; i++) {
      const b = bytes[at++];
      value = value * 128 + (b & 0x7f);
      if (!(b & 0x80)) return value;
    }
    throw new Error("bad UIntBase128");
  };
  const tables = [];
  for (let i = 0; i < numTables; i++) {
    const flags = bytes[at++];
    const index = flags & 0x3f;
    if (index === 0x3f) at += 4;
    const version = flags >> 6;
    let length = base128();
    const transformed = index === 10 || index === 11 ? version === 0 : version !== 0;
    if (transformed) length = base128();
    tables.push({ index, length });
  }
  const data = brotliDecompressSync(bytes.subarray(at));
  let offset = 0;
  let cmap;
  for (const t of tables) {
    if (t.index === 0) cmap = data.subarray(offset, offset + t.length);
    offset += t.length;
  }
  for (let i = 0; i < cmap.readUInt16BE(2); i++) {
    const rec = 4 + i * 8;
    if (cmap.readUInt16BE(rec) !== 3 || cmap.readUInt16BE(rec + 2) !== 1) continue;
    const sub = cmap.subarray(cmap.readUInt32BE(rec + 4));
    assert.equal(sub.readUInt16BE(0), 4);
    const segs = sub.readUInt16BE(6) / 2;
    const ends = 14,
      starts = ends + segs * 2 + 2,
      deltas = starts + segs * 2,
      ranges = deltas + segs * 2;
    return codePoints.map((cp) => {
      for (let s = 0; s < segs; s++) {
        if (cp > sub.readUInt16BE(ends + s * 2)) continue;
        const start = sub.readUInt16BE(starts + s * 2);
        if (cp < start) return 0;
        const delta = sub.readInt16BE(deltas + s * 2);
        const range = sub.readUInt16BE(ranges + s * 2);
        if (!range) return (cp + delta) & 0xffff;
        const g = sub.readUInt16BE(ranges + s * 2 + range + (cp - start) * 2);
        return g ? (g + delta) & 0xffff : 0;
      }
      return 0;
    });
  }
  throw new Error("no Windows Unicode cmap");
}
