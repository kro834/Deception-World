import { readdirSync, readFileSync } from "node:fs"; import { join } from "node:path";
const root = process.argv[2], rows = [];
for (const d of readdirSync(root)) for (const f of readdirSync(join(root, d))) if (f.endsWith(".jsonl")) for (const l of readFileSync(join(root, d, f), "utf8").trim().split("\n")) rows.push({ from: f, ...JSON.parse(l) });
const q = (a) => { a.sort((x, y) => x - y); return a.length ? `${a[a.length >> 1]} / ${a[Math.floor(a.length * .99)]} / ${a.at(-1)}` : "-"; };
console.log("| shard | taps | tap ms median / p99 / max | stalls | failed taps | whole checks (failed) | broken |\n|---|---|---|---|---|---|---|");
for (const f of [...new Set(rows.map((r) => r.from))].sort()) { const r = rows.filter((x) => x.from === f), k = (n) => r.filter((x) => x.kind === n); console.log(`| ${f} | ${k("round").length} | ${q(k("round").map((x) => x.ms))} | ${k("stall").length} | ${k("failed").length} | ${k("check").length + k("check failed").length} (${k("check failed").length}) | ${k("broken").length} |`); }
for (const r of rows.filter((x) => ["stall", "failed", "broken", "diagnosis-error"].includes(x.kind)).slice(0, 20)) console.log("\n```\n" + JSON.stringify(r, null, 1).slice(0, 4000) + "\n```");
