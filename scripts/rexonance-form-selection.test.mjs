import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import {
  getRexonanceStage,
  selectRexonanceStage,
} from "../src/lib/rexonance-form-selection.ts";
import {
  requestAssemblyRestart,
  REXONANCE_CHAPTER_EVENT,
  REXONANCE_RESTART_EVENT,
} from "../src/lib/rexonance-assembly-replay.ts";

test("only a committed change from the stage rail or comparison supersedes a queued movie", () => {
  const page = readFileSync(
    new URL("../src/components/rexonance-saga/rexonance-saga.tsx", import.meta.url),
    "utf8",
  );
  const start = page.indexOf("const selectStage = useCallback(");
  const end = page.indexOf("  useEffect(", start);
  assert.ok(start >= 0 && end > start);
  const { outputText } = ts.transpileModule(
    page.slice(start, end) + "\n({ selectStage, selectAssemblyStage });",
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } },
  );
  const movie = new EventTarget();
  let releases = 0;
  movie.addEventListener(REXONANCE_CHAPTER_EVENT, () => releases++);
  const { selectStage, selectAssemblyStage } = runInNewContext(outputText, {
    useCallback: (callback) => callback,
    pageRef: { current: { querySelector: (selector) => (selector === ".rzn-movie" ? movie : null) } },
    latestStageRef: { current: "standard" },
    selectRexonanceStage,
    Event,
    REXONANCE_CHAPTER_EVENT,
    performance,
    document: { hidden: false, documentElement: { dataset: {} } },
    window: { matchMedia: () => ({ matches: false }) },
    planStageCall: () => ({ action: "skip" }),
    stageCallTimer: { current: 0 },
    stageCallStartedAt: { current: 0 },
    stageCallExitedAt: { current: 0 },
    setStage() {},
    setStageEntrance() {},
    cancelStageCall() {},
  });
  try {
    selectAssemblyStage("max");
    selectStage("max");
    assert.equal(releases, 0, "the assembly picker and its matching rail update keep playback");
    selectStage("ultra");
    selectStage("ultra");
    assert.equal(releases, 1, "railselect and React click report a single change");
    selectStage("max");
    assert.equal(releases, 2, "returning to the old form cannot revive its pending movie");
    selectAssemblyStage("ultra");
    assert.equal(releases, 2, "a new assembly request remains valid");
    assert.equal(getRexonanceStage(), "ultra");
  } finally {
    selectRexonanceStage("standard");
  }
});

test("Back from a chapter to the plain URL releases the movie before hashchange", () => {
  const source = readFileSync(
    new URL("../src/components/rexonance-saga/rexonance-assembly-movie.tsx", import.meta.url),
    "utf8",
  );
  const start = source.indexOf("const router = useRouter()");
  const end = source.indexOf("  useEffect(", source.indexOf("router.subscribe(", start));
  assert.ok(start >= 0 && end > start);
  const movie = new EventTarget();
  let releases = 0;
  movie.addEventListener(REXONANCE_CHAPTER_EVENT, () => releases++);
  let navigate;
  const router = {
    subscribe(name, callback) {
      assert.equal(name, "onBeforeNavigate");
      navigate = callback;
      return () => (navigate = undefined);
    },
  };
  const dispose = runInNewContext(source.slice(start, end), {
    site: "rexonance",
    useRouter: () => router,
    useEffect: (setup) => setup(),
    ref: { current: movie },
    Event,
    REXONANCE_CHAPTER_EVENT,
  });
  const root = { pathname: "/rexonance-saga", hash: "" };
  const assembly = { ...root, hash: "assembly" };
  const elsewhere = { pathname: "/world", hash: "top" };
  navigate({ toLocation: root });
  navigate({ fromLocation: root, toLocation: root });
  navigate({ fromLocation: elsewhere, toLocation: root });
  navigate({ fromLocation: assembly, toLocation: elsewhere });
  assert.equal(releases, 0);
  navigate({ fromLocation: assembly, toLocation: root });
  assert.equal(releases, 1);
  navigate({ fromLocation: root, toLocation: assembly });
  navigate({ fromLocation: assembly, toLocation: assembly });
  assert.equal(releases, 3);
  dispose();
  assert.equal(navigate, undefined);
});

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
