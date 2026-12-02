// Writes src/components/teloboros-saga/teloboros-record-text.ts from the owner's
// verbatim paste (design/teloboros-saga/owner-text-20261202.txt). The text is
// never retyped: each line is copied with JSON.stringify.
//   node scripts/build-teloboros-record-text.mjs          (write)
//   node scripts/build-teloboros-record-text.mjs --check  (exit 1 if stale)
import { readFileSync, writeFileSync } from "node:fs";

export const TELOBOROS_OWNER_SOURCE = new URL("../design/teloboros-saga/owner-text-20261202.txt", import.meta.url);
const target = new URL("../src/components/teloboros-saga/teloboros-record-text.ts", import.meta.url);

const source = readFileSync(TELOBOROS_OWNER_SOURCE, "utf8");
if (source.startsWith("\uFEFF") || source.includes("\r")) throw new Error("owner text must be LF without BOM");
const lines = source.endsWith("\n") ? source.slice(0, -1).split("\n") : source.split("\n");
const output =
  "// 生成ファイル: node scripts/build-teloboros-record-text.mjs\n" +
  "// 正本 design/teloboros-saga/owner-text-20261202.txt（オーナー原文 2026-12-02）を一字も変えずに行単位で写す。\n" +
  "// 表示用データは teloboros-record.ts でこの原文から抽出する。\n" +
  "export const TELOBOROS_OWNER_TEXT_LINES = [\n" +
  lines.map((line) => `  ${JSON.stringify(line)},`).join("\n") +
  "\n] as const;\n\nexport const TELOBOROS_OWNER_TEXT = TELOBOROS_OWNER_TEXT_LINES.join(\"\\n\");\n";

if (process.argv.includes("--check")) {
  if (readFileSync(target, "utf8") !== output) {
    console.error("teloboros-record-text.ts is stale; run node scripts/build-teloboros-record-text.mjs");
    process.exit(1);
  }
  console.log("teloboros-record-text.ts: ok");
} else {
  writeFileSync(target, output);
  console.log(`teloboros-record-text.ts: ${lines.length} lines`);
}
