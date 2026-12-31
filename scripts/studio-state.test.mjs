import assert from "node:assert/strict";
import test from "node:test";
import { createStudioWatch, studioLine } from "./helpers/studio-state.mjs";

function fakePage({ answer = async () => ({ ready: "false" }), late = async () => {} } = {}) {
  const listeners = new Map();
  return {
    listeners,
    on: (name, listener) => listeners.set(name, listener),
    off: (name, listener) => listeners.get(name) === listener && listeners.delete(name),
    evaluate: answer,
    locator: () => ({ waitFor: late }),
  };
}
const request = (path, errorText) => ({
  url: () => `http://127.0.0.1${path}`,
  failure: () => ({ errorText }),
});
const quick = { answerMs: 20, lateMs: 20 };

test("a wait that succeeds prints nothing and hands its result on", async () => {
  const lines = [];
  const page = fakePage();
  const watch = createStudioWatch(page, { ...quick, print: (line) => lines.push(line) });
  assert.equal(await watch.explain("retry", Promise.resolve("done")), "done");
  assert.deepEqual(lines, []);
  watch.stop();
  assert.equal(page.listeners.size, 0);
});

test("a failed wait stays failed with its own error, even when the room comes late", async () => {
  const lines = [];
  const page = fakePage();
  const watch = createStudioWatch(page, { ...quick, print: (line) => lines.push(line) });
  const slow = request("/gallery/g01.webp");
  page.listeners.get("request")(slow);
  const done = request("/exhibition-studio/studio-light.hdr");
  page.listeners.get("request")(done);
  page.listeners.get("requestfinished")(done);
  const lost = request("/exhibition-metal/a.png", "net::ERR_FAILED");
  page.listeners.get("request")(lost);
  page.listeners.get("requestfailed")(lost);
  const error = new Error("Timeout 30000ms exceeded.");
  await assert.rejects(watch.explain("retry", Promise.reject(error)), (thrown) => thrown === error);
  assert.equal(lines.length, 2);
  assert.match(lines[0], /^exhibition studio, retry: \{"ready":"false"\} /);
  assert.match(lines[0], /"problems":\["\/exhibition-metal\/a\.png net::ERR_FAILED"\]/);
  assert.match(lines[0], /"open":\["\/gallery\/g01\.webp \d+ms"\]/);
  assert.match(lines[1], /ready \d+ ms after the wait had failed$/);
});

test("a page that no longer answers is named and does not hold the check", async () => {
  const lines = [];
  const page = fakePage({
    answer: () => new Promise(() => {}),
    late: async () => {
      throw new Error("still waiting");
    },
  });
  const watch = createStudioWatch(page, { ...quick, print: (line) => lines.push(line) });
  await assert.rejects(watch.explain("retry", Promise.reject(new Error("own error"))), /own error/);
  assert.match(lines[0], /the page gave no answer in 0\.02 s/);
  assert.match(lines[1], /still not ready 0\.02 s after the wait had failed$/);
});

test("a page that answers again afterwards tells what held it", async () => {
  const lines = [];
  let asked = 0;
  const { promise: held, resolve: release } = Promise.withResolvers();
  const page = fakePage({
    answer: () => (++asked === 1 ? held : Promise.resolve({ longTasks: [35000, 35000] })),
    // The first question is answered as well, but only once the page is free again.
    late: async () => {
      release({ ready: "false" });
      await held;
    },
  });
  const watch = createStudioWatch(page, { ...quick, print: (line) => lines.push(line) });
  await assert.rejects(watch.explain("retry", Promise.reject(new Error("own error"))), /own error/);
  assert.equal(asked, 2);
  assert.match(lines[1], /after the wait had failed \{"longTasks":\[35000,35000\]\}$/);
});

test("a page that does not answer neither delays the check nor fails it by the watch", () => {
  assert.equal(createStudioWatch(fakePage({ answer: () => new Promise(() => {}) }), quick).begin(), undefined);
  const broken = fakePage({ answer: () => Promise.reject(new Error("page closed")) });
  assert.equal(createStudioWatch(broken, quick).begin(), undefined);
});

test("a long report never pushes the check's own error out of the CI log", () => {
  const line = studioLine("retry", { ready: "false" }, { problems: ["x".repeat(5000)] });
  assert.equal(line.length, 1500);
  assert.match(line, /^exhibition studio, retry: \{"ready":"false"\}/);
});
