import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { labSearch, parseLabState } from "../src/lib/transformation-lab-state.js";

const filename = new URL(
  "../src/components/transformation-lab/transformation-lab.tsx",
  import.meta.url,
);
const source = ts.createSourceFile(
  filename.pathname,
  readFileSync(filename, "utf8"),
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);

function findBody(node, find) {
  return find(node) ?? ts.forEachChild(node, (child) => findBody(child, find));
}
const copy = findBody(source, (node) =>
  ts.isVariableDeclaration(node) && node.name.getText(source) === "copy" ? node.initializer : null,
);
const clock = findBody(source, (node) => {
  if (!ts.isCallExpression(node) || node.expression.getText(source) !== "useEffect") return null;
  const effect = node.arguments[0];
  return effect?.getText(source).includes("advanceLab(") ? effect : null;
});

const evaluate = (fn, scope) =>
  runInNewContext(
    ts.transpileModule("(" + fn.getText(source) + ")", {
      compilerOptions: { target: ts.ScriptTarget.ESNext },
    }).outputText,
    scope,
  );

test("copying live freezes the pending rendered moment, link and confirmation together", async () => {
  assert.ok(clock && copy, "use the lab's real scheduler and copy handler");
  const previous = parseLabState(
    "?rider=far-from&form=ultra&compare=meta-unitas&compareForm=ultra&side=b&at=0.62&zoom=head&speed=1.5&loop=1",
  );
  const current = { current: previous };
  const stopPlayback = { current: null };
  const frames = new Map();
  let frameId = 0;
  const runFrame = (time) => {
    const [id, callback] = frames.entries().next().value;
    frames.delete(id);
    callback(time);
  };
  const committed = [];
  const playing = [];
  const copies = [];
  const messages = [];
  let cancelledLeaves = 0;
  const scope = {
    ready: true,
    playing: true,
    direction: 1,
    state: previous, // React is still serving the previous committed event handler.
    current,
    opening: { current: false },
    copyRequest: { current: 0 },
    stopPlayback,
    leave: { cancel: () => (cancelledLeaves += 1) },
    leaveThen: () => false,
    setState: (state) => committed.push(state),
    setPlaying: (value) => playing.push(value),
    setCopyResult: (result) => messages.push(result),
    advanceLab: (progress, milliseconds) => progress + milliseconds / 12000,
    requestAnimationFrame: (callback) => {
      frames.set(++frameId, callback);
      return frameId;
    },
    cancelAnimationFrame: (id) => frames.delete(id),
    URL,
    labSearch,
    location: { href: "http://127.0.0.1:8157/transformation-lab?at=0.62" },
    navigator: { clipboard: { writeText: async (url) => copies.push(url) } },
  };
  const stop = evaluate(clock, scope)();
  runFrame(100);
  runFrame(133);
  const latest = current.current;
  assert.notEqual(latest.progress, previous.progress);
  assert.equal(frames.size, 1, "another playback frame is queued");

  await evaluate(copy, scope)();
  assert.equal(frames.size, 0, "share stops the playback callback synchronously");
  assert.deepEqual(playing, [false]);
  assert.equal(cancelledLeaves, 1);
  assert.equal(committed.at(-1), latest);
  const shared = parseLabState(new URL(copies[0]).search);
  assert.deepEqual(shared, { ...latest });
  assert.equal(messages.at(-1).state, latest);
  assert.equal(messages.at(-1).ok, true);

  stop();
  assert.equal(stopPlayback.current, null);
});
