import assert from "node:assert/strict";
import test from "node:test";
import {
  FAR_FROM_ENTRY_ASSEMBLY_CLOCK,
  farFromEntryAssemblyProgress,
  farFromEntryFallbackArt,
  farFromEntryForm,
} from "../src/lib/far-from-entry-stage.ts";

test("entry playhead is monotone through the authored Far From beats and clamps at the selected-form finish", () => {
  const samples = [-1, ...FAR_FROM_ENTRY_ASSEMBLY_CLOCK.map(([time]) => time), 4000];
  const progress = samples.map(farFromEntryAssemblyProgress);
  assert.equal(progress[0], 0);
  assert.equal(progress.at(-1), 0.975);
  for (let index = 1; index < progress.length; index += 1)
    assert.ok(progress[index] >= progress[index - 1]);
  assert.equal(farFromEntryAssemblyProgress(640), 0.07);
  assert.equal(farFromEntryAssemblyProgress(1020), 0.16);
  assert.equal(farFromEntryAssemblyProgress(1700), 0.62);
  assert.equal(farFromEntryAssemblyProgress(2420), 0.82);
  assert.equal(farFromEntryAssemblyProgress(2700), 0.915);
});

test("each selected form uses its own assembled stage key and delivered fallback painting", () => {
  assert.equal(farFromEntryForm("middle"), "standard");
  for (const stage of ["high", "xhigh", "max", "ultra"]) assert.equal(farFromEntryForm(stage), stage);
  assert.equal(farFromEntryFallbackArt("middle"), "/far-from-suit-20261023/figure.webp");
  assert.equal(farFromEntryFallbackArt("high"), "/far-from-suit-20261023/high.webp");
  assert.equal(farFromEntryFallbackArt("xhigh"), "/far-from-suit-20261023/xhigh.webp");
  assert.equal(farFromEntryFallbackArt("max"), "/far-from-suit-20261023/max.webp");
  assert.equal(farFromEntryFallbackArt("ultra"), "/far-from-ultra-20261022/ultra-interface-768.webp");
});
