// CI partitions the same cases that run together in each standalone check.
import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";

export const dreamStageProfiles = [
  ["chrome-desktop", chromium, 1440, 1000, false],
  ["webkit-desktop", webkit, 1440, 1000, false],
  ["webkit-phone", webkit, 390, 844, true],
  ["webkit-small", webkit, 320, 740, true],
  ["webkit-ipad", webkit, 1024, 768, true],
  ["webkit-portrait", webkit, 768, 1024, true],
  ["webkit-landscape", webkit, 667, 375, true],
];

export const metaEntryCases = [
  "slow",
  "chunk",
  "card",
  "skip",
  "back",
  "failure",
  "reduced",
  "preference",
  "warm",
];


// The default standalone verifier stays identical: both native browser engines
// and their original touch viewports. Only CI's dedicated paired runners
// select one engine, with a strict selector (never an empty/unknown selection).
export const teloborosAssemblyProfiles = [
  ["chrome", chromium, 320, 568],
  ["webkit", webkit, 390, 844],
];
export function selectTeloborosAssemblyProfiles(engine) {
  if (engine === undefined) return teloborosAssemblyProfiles;
  const selected = teloborosAssemblyProfiles.filter(([name]) => name === engine);
  assert.equal(selected.length, 1, "TELOBOROS_ENGINE must be chrome or webkit");
  return selected;
}
export function assertTeloborosEnginePass(log, engine) {
  const completed = [...log.matchAll(/^(chrome|webkit) passed: pinned controls, distinct Max and Ultra assembly, reversible Ultra scrubbing, live reduced motion, art-exact end, close-up return, scroll pixel reversal, no cell atlas and static document; skin .+$/gm)].map(match => match[1]);
  assert.deepEqual(completed, [engine], "The selected Teloboros engine must complete its full original verifier");
}

export const rexonanceCiProfiles = ["desktop", "laptop-breakpoint", "tablet-breakpoint", "fold-cover",
  "phone-390", "tablet-portrait", "reduced-motion", "forced-colors"];

export const splitBrowserSuites = [
  { id: "verify-dream-chapter-stage", key: "dream", filter: "CASES", count: 7,
    names: dreamStageProfiles.map(([name]) => name) },
  { id: "verify-meta-unitas-entry", key: "meta", filter: "ENTRY_CASE", count: 9,
    names: metaEntryCases },
  { id: "verify-teloboros-assembly", key: "teloboros", filter: "TELOBOROS_ENGINE", count: 2,
    names: teloborosAssemblyProfiles.map(([name]) => name) },
];
export const browserShardCount = rexonanceCiProfiles.length + splitBrowserSuites.length * 2;

// Keep one shared plan. Independent paired runners consume the same selected
// suite, while every other browser check belongs to exactly one runner.
export function partitionBrowserChecks(checks, shard, total) {
  assert.equal(total, browserShardCount);
  assert.ok(Number.isInteger(shard) && shard >= 0 && shard < total);
  const rx = checks.find(check => check.id === "verify-rexonance-operability");
  assert.ok(rx && rx.timeoutMs === 180000);
  for (const suite of splitBrowserSuites) {
    const check = checks.find(check => check.id === suite.id);
    assert.ok(check && check.timeoutMs === 180000, suite.id);
    assert.equal(suite.names.length, suite.count);
    assert.equal(new Set(suite.names).size, suite.count);
  }
  const selected = checks.filter((check, i) =>
    check !== rx && !splitBrowserSuites.some(suite => suite.id === check.id) && i % total === shard);
  const slot = shard - rexonanceCiProfiles.length;
  const suite = splitBrowserSuites[Math.floor(slot / 2)];
  let partition;
  if (suite) {
    const check = checks.find(check => check.id === suite.id);
    partition = suite.names.filter((_, i) => i % 2 === slot % 2);
    selected.unshift(check);
  }
  if (rexonanceCiProfiles[shard]) selected.unshift(rx);
  return { rx, selected, slot, suite, partition };
}
