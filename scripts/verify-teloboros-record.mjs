// The owner's Teloboros record on the served page: every non-empty line of
// design/teloboros-saga/owner-text-20261203.txt in the server-rendered HTML of
// /rexonance-saga-s-quasar (or, for the lines teloboros-fidelity.mjs names, in the
// extracted data). --html-only ignores the data, to measure an older build.
//   BASE_URL=http://localhost:8863 node scripts/verify-teloboros-record.mjs
import { TELOBOROS_NAMES, TELOBOROS_RULE, TELOBOROS_SPEC_COLUMNS, TRANSFORMATION_CALL_LINES } from "../src/components/teloboros-saga/teloboros-record.ts";
import { checkTeloborosFidelity } from "./teloboros-fidelity.mjs";

const base = process.env.BASE_URL ?? "http://localhost:8082";
const response = await fetch(new URL(`/rexonance-saga-s-quasar?v=${Date.now()}`, base), { headers: { accept: "text/html" } });
if (!response.ok) throw new Error(`/rexonance-saga-s-quasar: ${response.status}`);
const html = await response.text();
const htmlOnly = process.argv.includes("--html-only");
const result = checkTeloborosFidelity({
  html,
  data: htmlOnly
    ? undefined
    : { rule: TELOBOROS_RULE, names: TELOBOROS_NAMES, callLines: TRANSFORMATION_CALL_LINES, specColumns: TELOBOROS_SPEC_COLUMNS },
});
console.log(`teloboros record: ${result.compared} lines compared, ${result.missing.length} missing${htmlOnly ? " (HTML only)" : ""}`);
for (const line of result.missing) console.log(`  missing: ${line.slice(0, 60)}${line.length > 60 ? "…" : ""}`);
if (result.missing.length) process.exitCode = 1;
else console.log("teloboros record: ok");
