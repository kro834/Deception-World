import assert from "node:assert/strict";
import test from "node:test";
import {
  getRexonanceStage,
  selectRexonanceStage,
} from "../src/lib/rexonance-form-selection.ts";
import {
  requestAssemblyRestart,
  REXONANCE_RESTART_EVENT,
} from "../src/lib/rexonance-assembly-replay.ts";

test("a navigation retains its form snapshot while later selections can update the tab", () => {
  assert.equal(getRexonanceStage(), "standard");
  try {
    selectRexonanceStage("max");
    const snapshot = getRexonanceStage();
    selectRexonanceStage("ultra");
    assert.equal(snapshot, "max");
    assert.equal(getRexonanceStage(), "ultra");
  } finally {
    selectRexonanceStage("standard");
  }
});

test("assembly replay falls through to its link unless the movie controller accepts it", () => {
  const runway = new EventTarget();
  assert.equal(requestAssemblyRestart(null), false);
  assert.equal(requestAssemblyRestart(runway), false);
  runway.addEventListener(REXONANCE_RESTART_EVENT, (event) => event.preventDefault(), { once: true });
  assert.equal(requestAssemblyRestart(runway), true);
  assert.equal(requestAssemblyRestart(runway), false);
});

test("direct assembly waits for its own paintings even when other stages are unavailable", async () => {
  const { loadDirectFormSheets } = await import("../src/lib/rexonance-direct-assembly.js");
  const sources = { max: "/missing", ultra: "/finished", body: "/middle-frame" };
  const requested = [];
  const picture = async (url, priority) => {
    requested.push([url, priority]);
    if (url === "/missing") throw new Error("missing art");
    return url;
  };
  assert.deepEqual(await loadDirectFormSheets(sources, "ultra", "body", picture), {
    ultra: "/finished", body: "/middle-frame",
  });
  assert.deepEqual(requested, [["/finished", "high"], ["/middle-frame", "high"]]);
  requested.length = 0;
  await loadDirectFormSheets(sources, "ultra", undefined, picture);
  assert.deepEqual(requested, [["/finished", "high"]]);
  await assert.rejects(loadDirectFormSheets(sources, "ultra", "max", picture), /missing art/);
});
