// Comparison only. When a tap has had no answer for 2.5 s: is the page blocked, or do only its frames not come, and which thread is busy?
import { spawnSync } from "node:child_process";
import { appendFileSync, writeFileSync } from "node:fs";
const out = process.env.STALL_OUT, id = process.env.STALL_ID ?? "x", wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const record = (row) => { appendFileSync(`${out}/${id}.jsonl`, JSON.stringify(row) + "\n"); if (row.kind !== "round") console.log(JSON.stringify(row).slice(0, 6000)); };
const within = (work, ms) => Promise.race([Promise.resolve(work).then((v) => v ?? "answered", (e) => "error: " + String(e.message).split("\n")[0]), wait(ms).then(() => "no answer")]);
const threads = (pid) => process.platform === "linux"
  ? (spawnSync("ps", ["-L", "-p", String(pid), "-o", "tid,comm,stat,times,cputimes,wchan:24"], { encoding: "utf8" }).stdout ?? "").trim().split("\n") : [];
const stat = (pid) => { // utime+stime per thread, in ticks of 10 ms
  if (process.platform !== "linux") return {};
  const rows = (spawnSync("sh", ["-c", `for t in /proc/${pid}/task/*; do cat $t/stat; done`], { encoding: "utf8" }).stdout ?? "").trim().split("\n");
  return Object.fromEntries(rows.map((l) => { const m = l.match(/^(\d+) \((.*)\) (.*)$/); if (!m) return ["?", 0]; const f = m[3].split(" "); return [`${m[2]}#${m[1]}`, +f[11] + +f[12]]; }));
};
let traces = 0;
export async function startTrace(browser) {
  if (process.env.STALL_TRACE !== "1") return null;
  const cdp = await browser.newBrowserCDPSession();
  await cdp.send("Tracing.start", { transferMode: "ReturnAsStream", streamCompression: "gzip", traceConfig: { recordMode: "recordContinuously", traceBufferSizeInKb: 60000,
    includedCategories: ["devtools.timeline", "blink", "cc", "viz", "toplevel", "disabled-by-default-devtools.timeline", "disabled-by-default-devtools.timeline.stack"], excludedCategories: ["*"] } });
  return cdp;
}
async function saveTrace(cdp) {
  const done = new Promise((r) => cdp.once("Tracing.tracingComplete", r)); await cdp.send("Tracing.end"); const { stream } = await done; const parts = [];
  for (;;) { const { data, eof, base64Encoded } = await cdp.send("IO.read", { handle: stream, size: 1 << 20 }); parts.push(Buffer.from(data, base64Encoded ? "base64" : "utf8")); if (eof) break; }
  const file = `${out}/${id}-trace-${++traces}.json.gz`; writeFileSync(file, Buffer.concat(parts)); return file.split("/").pop();
}
const sessions = new WeakMap();
export async function prepare(page) { const s = await page.context().newCDPSession(page); await s.send("Runtime.enable").catch(() => {}); sessions.set(page, s); }
async function diagnose(page, label) {
  const session = sessions.get(page), browser = page.context().browser(), began = Date.now();
  const cdp = await browser.newBrowserCDPSession(); const info = await within(cdp.send("SystemInfo.getProcessInfo"), 3000);
  const pids = (info.processInfo ?? []).filter((p) => p.type === "renderer" || p.type === "GPU").map((p) => [p.type, p.id]);
  const before = pids.map(([, p]) => stat(p));
  const evaluate = (expression) => session.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }).then((r) => r.result?.value);
  const [script, timer, frame] = await Promise.all([within(evaluate("1"), 1500), within(evaluate("new Promise(r=>setTimeout(r,50,'runs'))"), 1500), within(evaluate("new Promise(r=>requestAnimationFrame(()=>r('runs')))"), 1500)]);
  const used = pids.map(([type, p], i) => { const now = stat(p); return { type, pid: p, busyMs: Object.fromEntries(Object.entries(now).map(([k, v]) => [k, (v - (before[i][k] ?? 0)) * 10]).filter(([, v]) => v > 0)) }; });
  const sleep = pids.map(([type, p]) => ({ type, threads: threads(p).filter((l) => /CrRendererMain|chrome|Compositor|VizComp|CrGpuMain|TID/.test(l)) }));
  const row = { kind: "stall", label, at: new Date().toISOString(), script, timer, frame, overMs: Date.now() - began, used, sleep };
  // When it comes back, and what the page says of itself.
  const back = await within(evaluate("new Promise(r=>requestAnimationFrame(()=>r({visible:document.visibilityState,w:innerWidth,open:document.documentElement.hasAttribute('data-side-menu-open')})))"), 40000);
  record({ ...row, back, backAfterMs: Date.now() - began + 2500, load: process.platform === "linux" ? spawnSync("cat", ["/proc/loadavg"], { encoding: "utf8" }).stdout.trim() : "" });
}
export async function watched(page, label, work) {
  let settled = false, looking; const started = Date.now();
  const timer = setTimeout(() => { if (!settled) looking = diagnose(page, label).catch((e) => record({ kind: "diagnosis-error", message: e.message })); }, 2500);
  try { await work(); record({ kind: "round", label, ms: Date.now() - started }); }
  catch (error) { await looking; record({ kind: "failed", label, message: error.message.slice(0, 700) }); throw error; }
  finally { settled = true; clearTimeout(timer); await looking; }
  return !looking;
}
export { saveTrace };
