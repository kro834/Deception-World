import assert from "node:assert/strict";
import test from "node:test";
import { runBrowserEngines } from "./helpers/browser-engines.mjs";

const engines = ["chromium", "webkit"];

test("local runs stay serial and a selected engine runs alone", async () => {
  const events = [];
  const verify = async (name) => {
    events.push(name);
    await Promise.resolve();
    events.push(name + " closed");
  };
  await runBrowserEngines(engines, verify, false);
  assert.deepEqual(events, ["chromium", "chromium closed", "webkit", "webkit closed"]);
  events.length = 0;
  await runBrowserEngines(["webkit"], verify, true);
  assert.deepEqual(events, ["webkit", "webkit closed"]);
});

test("both engines start before either finishes and both failures survive cleanup", async () => {
  const first = new Error("chromium failed");
  const last = new Error("webkit failed");
  const started = [];
  const gate = Promise.withResolvers();
  const run = runBrowserEngines(engines, (name) => {
    started.push(name);
    if (name === "chromium") throw first;
    return gate.promise;
  }, true);
  assert.deepEqual(started, engines);
  const check = assert.rejects(run, (error) => {
    assert.ok(error instanceof AggregateError);
    assert.deepEqual(error.errors, [first, last]);
    return true;
  });
  gate.reject(last);
  await check;
});

test("a successful browser cannot mask its peer's rejection", async () => {
  await assert.rejects(runBrowserEngines(engines, async (name) => {
    if (name === "webkit") throw new Error(name);
  }, true), (error) => error.errors.length === 1 && error.errors[0].message === "webkit");
});
