import assert from "node:assert/strict";
import { once } from "node:events";
import { WriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { launch, waitForPreview } from "./harness/runtime.mjs";

const sha = "a".repeat(40);
const url = "http://127.0.0.1:8082";
const skipWithoutProcessGroups =
  process.platform === "win32" ? "Requires POSIX process-group signaling" : false;

test(
  "stop escalates only within the owned POSIX group when a grandchild has independent pipes",
  { skip: skipWithoutProcessGroups, timeout: 15_000 },
  async (t) => {
    const grandchild = `
      process.on("SIGTERM", () => {});
      setTimeout(() => {}, 8000);
      process.send("ready", () => process.disconnect());
    `;
    const leader = `
      const child = require("node:child_process").spawn(
        process.execPath, ["-e", ${JSON.stringify(grandchild)}],
        { stdio: ["ignore", "ignore", "ignore", "ipc"] },
      );
      child.once("message", () => process.stdout.write("ready"));
    `;
    const kill = t.mock.method(process, "kill");
    const handle = launch(process.execPath, ["-e", leader], { timeoutMs: 0 });
    t.after(handle.stop);
    await once(handle.child.stdout, "data", { signal: t.signal });
    handle.stop();
    await handle.done;
    const sent = kill.mock.calls.map((call) => call.arguments).filter(([, signal]) => signal);
    assert.deepEqual(sent, [
      [-handle.child.pid, "SIGTERM"],
      [-handle.child.pid, "SIGKILL"],
    ]);
  },
);

test("an unavailable log directory prevents command startup", async (t) => {
  const temp = await mkdtemp(join(tmpdir(), "dw-log-"));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const log = join(temp, "missing", "child.log");
  assert.throws(() => launch(process.execPath, ["-e", ""], { log }), { code: "ENOENT" });
});

test("a log write error stops the child and fails the check", { timeout: 15_000 }, async (t) => {
  const temp = await mkdtemp(join(tmpdir(), "dw-log-"));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const write = WriteStream.prototype._write;
  t.mock.method(WriteStream.prototype, "_write", function (chunk, encoding, done) {
    if (chunk.toString() === "simulate disk full") done(new Error("disk full"));
    else write.call(this, chunk, encoding, done);
  });
  const handle = launch(
    process.execPath,
    ["-e", "process.stdout.write('simulate disk full');setTimeout(()=>{},8000)"],
    { log: join(temp, "child.log") },
  );
  t.after(handle.stop);
  const result = await handle.done;
  assert.equal(result.error, "Log write failed: disk full");
  assert.notEqual(result.code, 0);
});

test(
  "stop signals a grandchild holding the output pipe after its group leader exits",
  {
    skip: skipWithoutProcessGroups,
    timeout: 10_000,
  },
  async (t) => {
    const grandchildScript = `
    process.on("SIGTERM", () => {
      clearTimeout(fallback);
      process.stdout.write("grandchild stopped\\n");
    });
    const fallback = setTimeout(() => process.stdout.write("grandchild completed naturally\\n"), 5000);
    process.stdout.write("grandchild ready\\n");
  `;
    const leaderScript = `
    const { spawn } = require("node:child_process");
    spawn(process.execPath, ["-e", ${JSON.stringify(grandchildScript)}], { stdio: "inherit" }).unref();
  `;
    const handle = launch(process.execPath, ["-e", leaderScript], { timeoutMs: 0 });
    t.after(handle.stop);
    let output = "";
    const ready = new Promise((resolve) => {
      handle.child.stdout.on("data", (chunk) => {
        output += chunk;
        if (output.includes("grandchild ready")) resolve();
      });
    });
    await Promise.all([once(handle.child, "exit"), ready]);
    assert.equal(handle.child.exitCode, 0);
    handle.stop();
    await handle.done;
    assert.match(output, /grandchild stopped/);
    assert.doesNotMatch(output, /completed naturally/);
  },
);

test("preview readiness returns the validated identity and rejects a different SHA", async (t) => {
  const identity = { sha, artworks: 113 };
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    return new Response(JSON.stringify(identity));
  });
  assert.deepEqual(await waitForPreview(url, undefined, 1000, sha), identity);
  await assert.rejects(
    waitForPreview(url, undefined, 1000, "b".repeat(40)),
    /Preview SHA mismatch/,
  );
  assert.deepEqual(
    fetch.mock.calls.map(({ arguments: [request] }) => request.href),
    [`${url}/release-identity.json`, `${url}/release-identity.json`],
  );
});

test("a successful HTTP status with missing SHA cannot satisfy preview readiness", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response('{"artworks":113}'));
  await assert.rejects(waitForPreview(url, undefined, 1000), /does not contain a full commit SHA/);
});

test("preview readiness requests use fetch's redirect error mode", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    throw new TypeError("redirect rejected");
  });
  await assert.rejects(waitForPreview(url, undefined, 50, sha), /readiness timed out/);
  assert.ok(fetch.mock.callCount() > 0);
  for (const {
    arguments: [, options],
  } of fetch.mock.calls) {
    assert.equal(options.redirect, "error");
  }
});

test(
  "preview readiness times out while a response body is still streaming",
  { timeout: 3000 },
  async (t) => {
    t.mock.method(globalThis, "fetch", async (_request, { signal }) => ({
      ok: true,
      json: () =>
        new Promise((resolve, reject) => {
          const fallback = setTimeout(() => resolve({ sha }), 2000);
          signal.addEventListener(
            "abort",
            () => {
              clearTimeout(fallback);
              reject(signal.reason);
            },
            { once: true },
          );
        }),
    }));
    await assert.rejects(waitForPreview(url, undefined, 200, sha), /readiness timed out/);
  },
);
