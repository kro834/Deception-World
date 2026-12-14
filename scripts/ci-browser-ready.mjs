// Synchronize only preparation. The existing deadline still measures the
// full span from the first browser check to the last one in each suite.
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";

export function waitingFor(jobs, shard) {
  if (!Number.isInteger(shard) || shard < 0 || shard >= 12) throw new Error("Unknown browser shard");
  const size = shard < 8 ? 8 : 2;
  const first = shard - shard % size;
  const waiting = [];
  for (let i = first; i < first + size; i++) {
    const name = `browser-matrix (${i})`;
    const job = jobs.find((item) => item.name === name);
    if (job?.status === "completed" && job.conclusion !== "success")
      throw new Error(`${name} failed before the suite could start`);
    if (!job?.steps?.some((step) => step.name === "Prepare browser build" && step.conclusion === "success"))
      waiting.push(i);
  }
  return waiting;
}

async function waitForPeers() {
  const { GITHUB_API_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID, GITHUB_RUN_ATTEMPT, GH_TOKEN } = process.env;
  const url = `${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}/attempts/${GITHUB_RUN_ATTEMPT}/jobs?per_page=100`;
  let previous;
  let polls = 0;
  for (;;) {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${GH_TOKEN}`, Accept: "application/vnd.github+json" },
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(`Cannot read suite readiness: HTTP ${response.status}`);
    const pending = waitingFor((await response.json()).jobs, Number(process.argv[2]));
    if (!pending.length) return;
    const key = pending.join(",");
    if (previous !== key) console.log("Waiting for browser builds", key);
    previous = key;
    // Bound API traffic even when all twelve hosted runners start apart.
    polls++;
    await delay(polls <= 4 ? 5000 : polls <= 10 ? 15000 : 45000);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await waitForPeers();
