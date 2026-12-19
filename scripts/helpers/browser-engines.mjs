// Each engine owns its browser and contexts. CI runs them inside one
// harness process, so startup, all scenarios and cleanup share one deadline.
export async function runBrowserEngines(engines, verify, parallel = process.env.CI === "true") {
  if (!parallel) {
    for (const engine of engines) await verify(engine);
    return;
  }
  const results = await Promise.allSettled(engines.map(async (engine) => verify(engine)));
  const failures = results.filter((result) => result.status === "rejected");
  if (failures.length) {
    throw new AggregateError(failures.map((result) => result.reason), "Browser verification failed");
  }
}
