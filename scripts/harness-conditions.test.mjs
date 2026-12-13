import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { createProbeWriter, probeActionTimeoutMs, probeTimeoutMs } from "./harness/probe-runtime.mjs";
import {
  assertCompleteProbe,
  observeBrowserConditions,
  compareConditions,
} from "./harness/comparison-conditions.mjs";

const observed = {
  worldEffects: null,
  savedRenderQuality: null,
  storageReadable: true,
  historyReadable: true,
  devicePixelRatio: 1,
  reducedMotion: false,
};
const run = (conditions = observed, conditionsAfter = conditions) => ({
  conditions,
  conditionsAfter,
});

test("probe timeouts budget for sequential sides and stay in Node's timer range", () => {
  const matrix = {
    engines: ["chromium", "webkit"], profiles: ["phone", "desktop"],
    routes: Array.from({ length: 14 }, (_, i) => `/page-${i}`), samples: 3, baseline: true,
  };
  assert.equal(probeActionTimeoutMs, 15_000);
  assert.equal(probeTimeoutMs(matrix), 336 * 15_000);
  assert.equal(probeTimeoutMs({ ...matrix, baseline: false }), 168 * 15_000);
  assert.equal(probeTimeoutMs({ ...matrix, routes: ["/world"] }), 30 * 60_000);
  assert.equal(probeTimeoutMs({ ...matrix, routes: Array(10_000) }), 2 ** 31 - 1);
});

test("completed probe samples survive interruption without counting as a full result", async (t) => {
  const output = await mkdtemp(join(tmpdir(), "dw-probe-samples-"));
  t.after(() => rm(output, { recursive: true, force: true }));
  const writer = await createProbeWriter(output);
  const [dir] = await readdir(output);
  const runs = [{ side: "baseline", sample: 1 }, { side: "candidate", sample: 1 }];
  await writer.checkpoint(runs);
  runs.push({ side: "candidate", sample: 2 }, { side: "baseline", sample: 2 });
  await writer.checkpoint(runs);
  const files = (await readdir(join(output, dir))).sort();
  assert.equal(files.length, 2);
  for (const [i, file] of files.entries()) {
    const partial = JSON.parse(await readFile(join(output, dir, file), "utf8"));
    assert.deepEqual(partial, { status: "partial", runs: runs.slice(i * 2, i * 2 + 2) });
    assert.throws(() => assertCompleteProbe(partial, {}), /unsuccessful/);
  }
  assert.deepEqual(await readdir(output), [dir]);
  const report = { status: "passed", runs };
  await writer.finish(report);
  assert.deepEqual(await readdir(output), ["probe.json"]);
  assert.deepEqual(JSON.parse(await readFile(join(output, "probe.json"), "utf8")), report);
});

test("a failed final write leaves the completed single-side sample intact", async (t) => {
  const output = await mkdtemp(join(tmpdir(), "dw-probe-final-"));
  t.after(() => rm(output, { recursive: true, force: true }));
  const writer = await createProbeWriter(output);
  const [dir] = await readdir(output);
  const runs = [{ side: "candidate", status: "failed" }];
  await writer.checkpoint(runs);
  const [file] = await readdir(join(output, dir));
  await mkdir(join(output, "probe.json"));
  await assert.rejects(writer.finish({ status: "failed", runs }));
  const partial = JSON.parse(await readFile(join(output, dir, file), "utf8"));
  assert.deepEqual(partial, { status: "partial", runs });
});

test("transformation samples need four distinct captures at the requested progress", () => {
  const request = {
    engines: ["chromium"],
    profiles: ["phone"],
    routes: ["/rexonance-saga"],
    samples: 1,
    scene: "transformation",
  };
  const shots = [0.06, 0.12, 0.5, 1].map((progress, index) => ({
    progress, actual: progress - 0.001, screenshot: `step-${index}.png`,
  }));
  function check(sceneScreenshots) {
    const row = {
      engine: "chromium", profile: "phone", route: "/rexonance-saga",
      sample: 1, side: "candidate", status: "passed",
      screenshot: "hero.png", metrics: { frame: { p95Ms: 16 } }, sceneScreenshots,
    };
    assertCompleteProbe({ status: "passed", runs: [row] }, request);
  }
  assert.doesNotThrow(() => check(shots));
  for (const actual of [NaN, null, 0.1, undefined, "0.06"])
    assert.throws(() => check([{ ...shots[0], actual }, ...shots.slice(1)]));
  assert.throws(() => check(shots.slice(1)));
  assert.throws(() => check([...shots, { ...shots[0], screenshot: "extra.png" }]));
  assert.throws(() => check([{ ...shots[0], screenshot: "hero.png" }, ...shots.slice(1)]));
});

test("condition comparison rejects missing, unreadable, changed and unequal observations", () => {
  assert.equal(compareConditions(run(), run()).status, "matched");
  for (const candidate of [
    {},
    run({ ...observed, storageReadable: false }),
    run({ ...observed, historyReadable: false }),
    run({ ...observed, devicePixelRatio: 2 }),
    run({ ...observed, reducedMotion: true }),
    run({ ...observed, savedRenderQuality: "lightweight" }),
    run(observed, { ...observed, worldEffects: "economy" }),
  ]) {
    assert.equal(compareConditions(run(), candidate).status, "not-comparable");
  }
});

test("observer reads the known storage and newer history choice without changing either", () => {
  const requests = [];
  const value = runInNewContext(`(${observeBrowserConditions.toString()})()`, {
    localStorage: {
      getItem(key) {
        requests.push(key);
        return '{"quality":"high","revision":1}';
      },
    },
    history: { state: { deceptionWorldRenderQualityV1: { quality: "lightweight", revision: 2 } } },
    document: {
      documentElement: {
        getAttribute(key) {
          requests.push(key);
          return "economy";
        },
      },
    },
    window: { devicePixelRatio: 2 },
    matchMedia(query) {
      requests.push(query);
      return { matches: true };
    },
  });
  assert.equal(value.savedRenderQuality, "lightweight");
  assert.equal(value.storageChoice.quality, "high");
  assert.equal(value.historyChoice.quality, "lightweight");
  assert.equal(value.worldEffects, "economy");
  assert.equal(value.devicePixelRatio, 2);
  assert.equal(value.reducedMotion, true);
  assert.deepEqual(requests, [
    "deception-world:render-quality:v1",
    "data-world-effects",
    "(prefers-reduced-motion: reduce)",
  ]);
});

test("unsaved quality stays unknown instead of inventing a default quality guarantee", () => {
  const value = runInNewContext(`(${observeBrowserConditions.toString()})()`, {
    localStorage: {
      getItem() {
        return null;
      },
    },
    history: { state: null },
    document: {
      documentElement: {
        getAttribute() {
          return null;
        },
      },
    },
    window: { devicePixelRatio: 1 },
    matchMedia: () => ({ matches: false }),
  });
  assert.equal(value.savedRenderQuality, null);
  assert.equal(value.storageReadable, true);
  assert.equal(value.historyReadable, true);
});
