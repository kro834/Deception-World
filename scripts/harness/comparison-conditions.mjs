// Passed directly to page.evaluate: observe application state without overrides.
export function observeBrowserConditions() {
  const choice = (value) => {
    if (value === "high" || value === "lightweight") return { quality: value, revision: 0 };
    if (typeof value === "string") {
      try {
        return choice(JSON.parse(value));
      } catch {
        return null;
      }
    }
    if (
      value &&
      typeof value === "object" &&
      (value.quality === "high" || value.quality === "lightweight") &&
      Number.isFinite(value.revision)
    ) {
      return { quality: value.quality, revision: value.revision };
    }
    return null;
  };
  let storageChoice = null,
    historyChoice = null;
  let storageReadable = true,
    historyReadable = true;
  try {
    storageChoice = choice(localStorage.getItem("deception-world:render-quality:v1"));
  } catch {
    storageReadable = false;
  }
  try {
    historyChoice = choice(history.state?.deceptionWorldRenderQualityV1);
  } catch {
    historyReadable = false;
  }
  const saved =
    historyChoice && (!storageChoice || historyChoice.revision > storageChoice.revision)
      ? historyChoice
      : storageChoice;
  return {
    worldEffects: document.documentElement.getAttribute("data-world-effects"),
    storageChoice,
    historyChoice,
    savedRenderQuality: saved?.quality ?? null,
    storageReadable,
    historyReadable,
    devicePixelRatio: window.devicePixelRatio,
    reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
  };
}

const fields = ["worldEffects", "savedRenderQuality", "devicePixelRatio", "reducedMotion"];
function valid(value) {
  return (
    value &&
    value.storageReadable === true &&
    value.historyReadable === true &&
    fields.every((field) => Object.hasOwn(value, field)) &&
    Number.isFinite(value.devicePixelRatio) &&
    value.devicePixelRatio > 0 &&
    typeof value.reducedMotion === "boolean"
  );
}

// Equal observations do not prove equal rendering implementation or GPU quality.
export function compareConditions(baseline, candidate) {
  if (!baseline || !candidate)
    return { status: "not-comparable", reason: "A comparison side is missing" };
  const a = baseline.conditions,
    b = candidate.conditions;
  const ae = baseline.conditionsAfter,
    be = candidate.conditionsAfter;
  if (![a, b, ae, be].every(valid))
    return {
      status: "not-comparable",
      reason: "Observed rendering conditions are missing or unreadable",
    };
  const unstable = fields.filter((field) => a[field] !== ae[field] || b[field] !== be[field]);
  if (unstable.length)
    return {
      status: "not-comparable",
      reason: `Rendering conditions changed during observation: ${unstable.join(", ")}`,
    };
  const differences = fields.filter((field) => a[field] !== b[field]);
  if (differences.length)
    return {
      status: "not-comparable",
      reason: `Observed rendering conditions differ: ${differences.join(", ")}`,
    };
  return {
    status: "matched",
    reason: "Observed conditions match; rendering quality equivalence is not established",
  };
}

export const transformationProgress = [0.06, 0.12, 0.5, 1];

// Preserve partial probe evidence for diagnosis, but only embed records the
// HTML report can render. Leave any malformed raw file in the probe directory.
export function parseProbe(json) {
  const probe = JSON.parse(json);
  const record = (row) => row !== null && typeof row === "object" && !Array.isArray(row);
  if (!Array.isArray(probe?.runs) || !probe.runs.every(record))
    throw new Error("Invalid browser observations");
  for (const { sceneScreenshots, metrics } of probe.runs) {
    if (sceneScreenshots != null && (!Array.isArray(sceneScreenshots) || !sceneScreenshots.every(record)))
      throw new Error("Invalid scene observations");
    const tasks = metrics?.longTasks;
    if (tasks?.supported && (!Array.isArray(tasks.entries) || !tasks.entries.every((task) => Number.isFinite(task?.duration))))
      throw new Error("Invalid long task observations");
  }
  return probe;
}

// The requested matrix defines the evidence required for success. An entirely
// missing pair would otherwise leave no row to check.
export function assertCompleteProbe(probe, { engines, profiles, routes, samples, baseline, scene }) {
  if (probe?.status !== "passed" || !Array.isArray(probe.runs) || probe.failures?.length)
    throw new Error("Missing or unsuccessful browser probe evidence");
  const expected = new Set();
  for (const engine of engines)
    for (const profile of profiles)
      for (const route of routes)
        for (let sample = 1; sample <= samples; sample++)
          for (const side of baseline ? ["baseline", "candidate"] : ["candidate"])
            expected.add(JSON.stringify([engine, profile, route, sample, side]));
  const screenshots = new Set();
  function recordImage(file, key) {
    if (typeof file !== "string" || !/^[\w-]+(?:\.\d+)?\.png$/.test(file) || screenshots.has(file))
      throw new Error(`Missing or reused screenshot: ${key}`);
    screenshots.add(file);
  }
  for (const run of probe.runs) {
    const key = JSON.stringify([run.engine, run.profile, run.route, run.sample, run.side]);
    if (!expected.delete(key)) throw new Error(`Duplicate or unexpected browser observation: ${key}`);
    if (run.status !== "passed") throw new Error(`Unsuccessful browser observation: ${key}`);
    if (!Number.isFinite(run.metrics?.frame?.p95Ms))
      throw new Error(`Missing frame timing: ${key}`);
    recordImage(run.screenshot, key);
    if (scene === "transformation") {
      if (run.sceneScreenshots?.length !== transformationProgress.length)
        throw new Error(`Missing or extra transformation captures: ${key}`);
      for (const progress of transformationProgress) {
        const shot = run.sceneScreenshots.find((s) => s.progress === progress);
        if (!Number.isFinite(shot?.actual) || Math.abs(shot.actual - progress) >= 0.002)
          throw new Error(`Progress ${progress} not reached: ${key}`);
        recordImage(shot.screenshot, key);
      }
    }
  }
  if (expected.size) throw new Error(`Missing browser observation: ${expected.values().next().value}`);
  return screenshots;
}

export function groupProbeRuns(probe) {
  const groups = new Map();
  for (const run of probe?.runs ?? []) {
    const key = JSON.stringify([run.engine, run.profile, run.route, run.sample]);
    if (!groups.has(key))
      groups.set(key, {
        engine: run.engine,
        profile: run.profile,
        route: run.route,
        sample: run.sample,
      });
    const group = groups.get(key);
    if (!["baseline", "candidate"].includes(run.side) || group[run.side])
      group.problem = "Duplicate or invalid comparison side";
    else if (run.status !== "passed") group.problem = "A browser observation failed";
    else group[run.side] = run;
  }
  return [...groups.values()].map(({ baseline, candidate, problem, ...identity }) => ({
    ...identity,
    baseline,
    candidate,
    conditions: problem
      ? { status: "not-comparable", reason: problem }
      : compareConditions(baseline, candidate),
  }));
}

export function assessProbeConditions(probe) {
  const pairs = groupProbeRuns(probe).map(({ engine, profile, route, sample, conditions }) => ({
    engine, profile, route, sample, ...conditions,
  }));
  const reasons = [
    ...new Set(pairs.filter((pair) => pair.status !== "matched").map((pair) => pair.reason)),
  ];
  if (!pairs.length) reasons.push("No paired browser observations were recorded");
  return { status: reasons.length ? "not-comparable" : "matched", reasons, pairs };
}

export function assertRequiredComparison(options, assessment) {
  if (options.mode !== "compare" || options["no-browser"] || options["reuse-build"]) return;
  if (assessment?.status !== "matched")
    throw new Error(
      `Required comparison conditions were not verified: ${(assessment?.reasons ?? ["Comparison evidence is missing"]).join("; ")}`,
    );
}
