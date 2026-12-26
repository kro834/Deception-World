// The release check itself, unchanged but for the watch on this tap: whole.mjs <seconds>
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { record } from "./watch.mjs";
const end = Date.now() + process.argv[2] * 1000, copy = "scripts/menu-stall-copy.mjs"; let s = readFileSync("scripts/verify-side-menu-input.mjs", "utf8");
const tap = "await page.locator(trigger).tap();", n = s.split(tap).length - 1; if (n < 2) throw new Error("tap not found");
s = `import { prepare, watched } from "../.github/menu-stall/watch.mjs";\n` + s.replaceAll(tap, `await watched(page, "whole", () => page.locator(trigger).tap());`);
const visit = 'const opener = await visit("/world");'; if (!s.includes(visit)) throw new Error("visit not found");
writeFileSync(copy, s.replace(visit, visit + " await prepare(page);")); let runs = 0, failed = 0;
while (Date.now() < end) { const t = Date.now(), r = spawnSync(process.execPath, [copy], { encoding: "utf8", timeout: 180000, env: { ...process.env, MENU_ENGINES: "chrome" } }); runs++;
  if (r.status !== 0) { failed++; record({ kind: "check failed", output: (r.stdout + r.stderr).slice(-3000) }); } else record({ kind: "check", seconds: (Date.now() - t) / 1000 }); }
rmSync(copy); record({ kind: "end", runs, failed });
