import assert from "node:assert/strict";
import test from "node:test";
import {
  CHUNK_RETRY_ATTEMPTS,
  CHUNK_RETRY_DELAYS,
  failedChunkUrl,
  importWithRetry,
  keepRetriedImport,
  loaderChunkExport,
  loaderChunkUrl,
} from "../src/lib/chunk-retry.js";
import { mountFarFromAssembly } from "../src/lib/far-from-assembly.ts";

/* A lazy chunk's import that does not give up on the first failure (owner,
   2026-10-23: 「自動変身再生が必ず読み込まれ、正常に動作する様にして。」): the
   movie's controller (rexonance-assembly-movie.tsx), FAR FROM's engine
   (far-from-assembly.ts) and the swarm's chunk (rexonance-resonance.js). */

/** Manual timers: run(ms) fires what is due. */
function clock() {
  let now = 0;
  let id = 0;
  const timers = new Map();
  return {
    setTimer: (callback, ms) => (timers.set(++id, { at: now + ms, callback }), id),
    clearTimer: (key) => timers.delete(key),
    pending: () => timers.size,
    async run(ms) {
      const until = now + ms;
      for (;;) {
        const due = [...timers].filter(([, timer]) => timer.at <= until).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]);
        now = due[1].at;
        due[1].callback();
        await flush();
      }
      now = until;
      await flush();
    },
  };
}
const flush = () => new Promise((resolve) => setImmediate(resolve));

const URL_ = "http://127.0.0.1:8591/assets/assembly-movie-DowOyPFG.js";
const chromiumError = () => new TypeError(`Failed to fetch dynamically imported module: ${URL_}`);

test("the failed chunk's URL is read from Chromium's and Firefox's messages; Safari's names none", () => {
  assert.equal(failedChunkUrl(chromiumError()), URL_);
  assert.equal(failedChunkUrl(new TypeError(`error loading dynamically imported module: ${URL_}`)), URL_);
  assert.equal(failedChunkUrl(new TypeError(`Failed to fetch dynamically imported module: ${URL_}?retry=1-x`)), URL_);
  assert.equal(failedChunkUrl(new TypeError("Importing a module script failed.")), null);
  assert.equal(failedChunkUrl(undefined), null);
});

test("a failed import is retried after a backoff, under a fresh URL (a failed module fetch stays failed in the module map)", async () => {
  const time = clock();
  const errors = [];
  let loads = 0;
  const imported = [];
  const result = importWithRetry(
    () => {
      loads += 1;
      return Promise.reject(chromiumError());
    },
    {
      ...time,
      importUrl: (url) => {
        imported.push(url);
        return imported.length < 2 ? Promise.reject(chromiumError()) : Promise.resolve({ ok: true });
      },
      onError: (error, attempt) => errors.push(attempt),
    },
  );
  await flush();
  assert.equal(loads, 1);
  assert.deepEqual(errors, [1], "every failure is reported");
  await time.run(CHUNK_RETRY_DELAYS[0] - 1);
  assert.equal(imported.length, 0, "not before the backoff");
  await time.run(1);
  assert.equal(imported.length, 1);
  assert.match(imported[0], /^http:\/\/127\.0\.0\.1:8591\/assets\/assembly-movie-DowOyPFG\.js\?retry=1-/);
  await time.run(CHUNK_RETRY_DELAYS[1]);
  assert.equal(imported.length, 2);
  assert.notEqual(imported[0], imported[1], "each try a fresh URL");
  assert.deepEqual(await result, { ok: true });
  assert.deepEqual(errors, [1, 2]);
  assert.equal(time.pending(), 0, "no timer left behind");
});

test("the chunk a bundled loader imports is read from its own source (Safari's message names none), resolved beside the bundle's chunks", () => {
  const base = "http://127.0.0.1:8591/assets/rexonance-assembly-movie-4uDA5pXC.js";
  // (Never called: only their source is read.)
  const preload = (load) => load;
  const bundled = () => preload(() => import(`./assembly-movie-DowOyPFG.js`), []);
  const quoted = () => import("./far-from-assembly-engine-BNWOKdnw.js");
  const absolute = () => import("/src/lib/assembly-movie.ts");
  assert.equal(loaderChunkUrl(bundled, base), URL_);
  assert.equal(loaderChunkUrl(quoted, base), "http://127.0.0.1:8591/assets/far-from-assembly-engine-BNWOKdnw.js");
  assert.equal(loaderChunkUrl(absolute, base), "http://127.0.0.1:8591/src/lib/assembly-movie.ts");
  // Two chunks, or none, or a computed name: not guessed.
  const two = () => Promise.all([import("./a.js"), import("./b.js")]);
  const name = "x";
  const computed = () => import(`./${name}.js`);
  assert.equal(loaderChunkUrl(two, base), null);
  assert.equal(loaderChunkUrl(() => Promise.reject(new Error("x")), base), null);
  assert.equal(loaderChunkUrl(computed, base), null);
  // By default, beside this module (as a bundle's chunks stand).
  assert.match(loaderChunkUrl(quoted), /\/src\/lib\/far-from-assembly-engine-BNWOKdnw\.js$/);
});

test("a failure that names no URL (Safari) is retried under a fresh URL read from the loader; a try that only timed out is joined, never downloaded twice", async () => {
  const time = clock();
  const base = "http://127.0.0.1:8591/assets/rexonance-assembly-movie-4uDA5pXC.js";
  const imported = [];
  let loads = 0;
  // (Vite's preload helper, failing as Safari does: no URL in the message.)
  const preload = (_load) => {
    loads += 1;
    return Promise.reject(new TypeError("Importing a module script failed."));
  };
  const result = importWithRetry(() => preload(() => import(`./assembly-movie-DowOyPFG.js`)), {
    ...time,
    base,
    timeoutMs: 1000,
    delays: [10],
    importUrl: (url) => {
      imported.push(url);
      // The first fresh try hangs (a slow network); the next one joins it.
      return imported.length === 1 ? new Promise(() => {}) : Promise.resolve({ ok: imported.length });
    },
  });
  await flush();
  assert.equal(loads, 1);
  await time.run(10);
  assert.equal(imported.length, 1);
  assert.match(imported[0], /^http:\/\/127\.0\.0\.1:8591\/assets\/assembly-movie-DowOyPFG\.js\?retry=1-/);
  await time.run(1010);
  assert.equal(imported.length, 2);
  assert.equal(imported[1], imported[0], "a timed-out try is joined under its own URL (no second download)");
  assert.deepEqual(await result, { ok: 2 });
  assert.equal(loads, 1, "the failed loader is not called again");
});

test("without a URL in the message the loader itself is retried; after the last try the failure rejects", async () => {
  const time = clock();
  let loads = 0;
  const errors = [];
  const result = importWithRetry(
    () => {
      loads += 1;
      return Promise.reject(new TypeError("Importing a module script failed."));
    },
    { ...time, onError: (error, attempt) => errors.push(attempt) },
  );
  let rejected = null;
  result.catch((error) => {
    rejected = error;
  });
  await time.run(60000);
  assert.equal(loads, CHUNK_RETRY_ATTEMPTS);
  assert.deepEqual(errors, [1, 2, 3, 4, 5]);
  assert.ok(rejected instanceof TypeError, "the last failure rejects (never silent)");
});

test("a try that does not settle in time starts the next; the slow one is still taken if it lands first", async () => {
  const time = clock();
  let release;
  let loads = 0;
  const result = importWithRetry(
    () => {
      loads += 1;
      // The first hangs (a stalled request), the rest hang too.
      return new Promise((resolve) => {
        if (loads === 1) release = resolve;
      });
    },
    { ...time, timeoutMs: 1000, delays: [500] },
  );
  await time.run(1000);
  assert.equal(loads, 1);
  await time.run(500);
  assert.equal(loads, 2, "timed out: the next try started");
  release({ late: true });
  assert.deepEqual(await result, { late: true });
});

test("a timed-out chunk that fails during backoff uses a fresh URL on the next try", async () => {
  const time = clock();
  const original = Promise.withResolvers();
  const imported = [];
  const errors = [];
  let loads = 0;
  const result = importWithRetry(
    () => {
      loads += 1;
      return original.promise;
    },
    {
      ...time,
      attempts: 2,
      timeoutMs: 1800,
      importUrl: (url) => {
        imported.push(url);
        return Promise.resolve({ ok: true });
      },
      onError: (error, attempt) => errors.push([error.message, attempt]),
    },
  ).catch((error) => error);

  await time.run(1800);
  original.reject(chromiumError());
  await time.run(CHUNK_RETRY_DELAYS[0] - 1);
  assert.deepEqual(imported, [], "the original backoff still applies");
  await time.run(1);

  assert.equal(loads, 1, "the failed original must not use the last attempt");
  assert.equal(imported.length, 1);
  assert.match(imported[0], /assembly-movie-DowOyPFG\.js\?retry=1-/);
  assert.deepEqual(await result, { ok: true });
  assert.deepEqual(errors, [["chunk import timed out after 1800 ms", 1]]);
  assert.equal(time.pending(), 0);
});

test("a cancelled import (the component unmounted) stops retrying", async () => {
  const time = clock();
  let cancelled = false;
  let loads = 0;
  const result = importWithRetry(
    () => {
      loads += 1;
      return Promise.reject(new Error("offline"));
    },
    { ...time, isCancelled: () => cancelled },
  );
  result.catch(() => {});
  await flush();
  cancelled = true;
  await time.run(60000);
  assert.equal(loads, 1);
  await assert.rejects(result, /cancelled/);
});

test("FAR FROM's engine chunk: retried; when the retries run out the runway reads error, and the guide's or the movie's retry (or the network) imports it again", async () => {
  const listeners = new Map();
  const windowListeners = new Map();
  const html = { dataset: {} };
  const host = {
    dataset: {},
    ownerDocument: { documentElement: html },
    addEventListener: (type, callback) => listeners.set(type, callback),
    removeEventListener: (type) => listeners.delete(type),
    dispatchEvent: (event) => listeners.get(event.type)?.(event),
  };
  const idle = [];
  const environment = {
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    navigator: { connection: { saveData: false, effectiveType: "4g" } },
    requestIdleCallback: (callback) => idle.push(callback) && idle.length,
    cancelIdleCallback: () => {},
    setTimeout: () => 0,
    clearTimeout: () => {},
    addEventListener: (type, callback) => windowListeners.set(type, callback),
    removeEventListener: (type) => windowListeners.delete(type),
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
  };
  const warn = console.warn;
  const error = console.error;
  const reported = [];
  console.warn = (...args) => reported.push(String(args[0]));
  console.error = (...args) => reported.push(String(args[0]));
  try {
    let loads = 0;
    let fail = true;
    let mounted = 0;
    let woken = 0;
    const dispose = mountFarFromAssembly(host, {
      environment,
      retryDelays: [5],
      load: () => {
        loads += 1;
        if (fail) return Promise.reject(new TypeError("Importing a module script failed."));
        return Promise.resolve({
          mountFarFromAssemblyEngine: (runway) => {
            mounted += 1;
            runway.addEventListener("rexonance:assembly-wake", () => {
              woken += 1;
            });
            return () => {};
          },
        });
      },
    });
    assert.equal(host.dataset.rznLoad, "waiting");
    // The movie's 再生 before the chunk: imported at once, not at idle.
    host.dispatchEvent(new Event("rexonance:assembly-wake"));
    assert.equal(loads, 1);
    // (The real backoff: run it out.)
    for (let k = 0; k < 40 && host.dataset.rznLoad !== "error"; k += 1)
      await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(host.dataset.rznLoad, "error", "the retries ran out: the runway reads error");
    assert.equal(loads, CHUNK_RETRY_ATTEMPTS);
    assert.ok(reported.some((line) => line.includes("could not be loaded")), "reported, never silent");
    // 素材を再読み込み (or the movie's retry): imported again, and mounted.
    fail = false;
    host.dispatchEvent(new Event("rexonance:assembly-retry"));
    assert.equal(host.dataset.rznLoad, "waiting");
    await flush();
    assert.equal(mounted, 1);
    assert.equal(woken, 1, "the waiting 再生 is handed to the engine");
    // The engine owns the events now; the seam's listeners are gone.
    assert.equal(windowListeners.has("online"), false);
    dispose();
  } finally {
    console.warn = warn;
    console.error = error;
  }
});

test("FAR FROM's engine that throws as it mounts is no silent dead end: the runway reads error and a retry mounts it again", async () => {
  const listeners = new Map();
  const host = {
    dataset: {},
    ownerDocument: { documentElement: { dataset: {} } },
    addEventListener: (type, callback) => listeners.set(type, callback),
    removeEventListener: (type) => listeners.delete(type),
    dispatchEvent: (event) => listeners.get(event.type)?.(event),
  };
  const environment = {
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    navigator: { connection: { saveData: false, effectiveType: "4g" } },
    requestIdleCallback: () => 1,
    cancelIdleCallback: () => {},
    setTimeout: () => 0,
    clearTimeout: () => {},
    addEventListener() {},
    removeEventListener() {},
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
  };
  const error = console.error;
  const reported = [];
  console.error = (...args) => reported.push(String(args[0]));
  try {
    let mounts = 0;
    const dispose = mountFarFromAssembly(host, {
      environment,
      load: () =>
        Promise.resolve({
          mountFarFromAssemblyEngine: () => {
            mounts += 1;
            if (mounts === 1) throw new Error("a bug in the engine's mount");
            return () => {};
          },
        }),
    });
    host.dispatchEvent(new Event("rexonance:assembly-wake"));
    await flush();
    assert.equal(mounts, 1);
    assert.equal(host.dataset.rznLoad, "error", "the runway says so (the movie and the guide offer a retry)");
    assert.ok(reported.some((line) => line.includes("could not be mounted")), "reported");
    assert.ok(listeners.has("rexonance:assembly-retry"), "the retry is listened for again");
    host.dispatchEvent(new Event("rexonance:assembly-retry"));
    await flush();
    assert.equal(mounts, 2, "mounted again");
    dispose();
  } finally {
    console.error = error;
  }
});

test("a kept loader reuses the module a retry brought: later calls meet no failed URL, no backoff, no further download", async () => {
  const time = clock();
  let loads = 0;
  const imported = [];
  const module = { ok: true };
  const load = keepRetriedImport(() => {
    loads += 1;
    return Promise.reject(chromiumError());
  });
  const options = {
    ...time,
    importUrl: (url) => {
      imported.push(url);
      return Promise.resolve(module);
    },
  };
  const first = load(options);
  await flush();
  await time.run(CHUNK_RETRY_DELAYS[0]);
  assert.equal(await first, module);
  assert.deepEqual([loads, imported.length], [1, 1]);
  // The next run (a rider switch): the kept module, at once.
  assert.equal(await load(options), module);
  assert.equal(await load({ ...options, isCancelled: () => true }), module);
  assert.deepEqual([loads, imported.length], [1, 1]);
  assert.equal(time.pending(), 0);
});

test("a kept loader that never failed keeps nothing: each call is the plain import; a failure that ran out is tried again", async () => {
  let loads = 0;
  const load = keepRetriedImport(() => {
    loads += 1;
    return Promise.resolve({ n: loads });
  });
  assert.deepEqual(await load(), { n: 1 });
  assert.deepEqual(await load(), { n: 2 });
  const time = clock();
  let tries = 0;
  const errors = [];
  const broken = keepRetriedImport(() => {
    tries += 1;
    return Promise.reject(new TypeError("Importing a module script failed."));
  });
  const options = { ...time, attempts: 1, base: "", onError: (error, attempt) => errors.push(attempt) };
  await assert.rejects(broken(options));
  await assert.rejects(broken(options));
  assert.equal(tries, 2);
  assert.deepEqual(errors, [1, 1], "the caller's onError still hears every failure");
});

test("a loader that takes one export of a shared chunk gets the same export from the fresh URL, never the chunk's namespace", async () => {
  const base = "http://127.0.0.1:8591/assets/transformation-lab-DqclWkre.js";
  const chunk = "http://127.0.0.1:8591/assets/rexonance-resonance-COVF3jFh.js";
  const module = { mountRexonanceAssembly() {} };
  // The bundler's shape (rolldown): the module is the chunk's export `a`.
  const bundled = new Function(
    "o",
    "return ()=>o(()=>import(`./rexonance-resonance-COVF3jFh.js`).then(e=>e.a),[])",
  )((inner) => inner());
  assert.equal(loaderChunkExport(bundled), "a");
  assert.equal(loaderChunkExport(() => import("./chunk-A.js")), null);
  assert.equal(loaderChunkExport(() => import("./chunk-A.js").then((n) => n.default.x)), null);
  assert.equal(
    loaderChunkExport(() => Promise.all([import("./a.js").then((n) => n.a), import("./b.js")])),
    null,
  );
  const run = async (load, error, exports) => {
    const time = clock();
    const imported = [];
    const result = importWithRetry(load, {
      ...time,
      base,
      importUrl: (url) => {
        imported.push(url);
        return Promise.resolve(exports);
      },
    });
    await flush();
    await time.run(CHUNK_RETRY_DELAYS[0]);
    return [await result, imported];
  };
  // Safari names no URL: the loader's own chunk, and its export.
  const loader = new Function(
    "reject",
    "return ()=>reject(import(`./rexonance-resonance-COVF3jFh.js`).then(e=>e.a))",
  )((pending) => {
    pending.catch(() => undefined);
    return Promise.reject(new TypeError("Importing a module script failed."));
  });
  {
    const [value, imported] = await run(loader, null, { a: module, b: {} });
    assert.equal(value, module);
    assert.ok(imported[0].startsWith(`${chunk}?retry=1-`));
  }
  // A chunk without that export (not the shape expected): handed over as it is.
  {
    const other = { b: 1 };
    const [value] = await run(loader, null, other);
    assert.equal(value, other);
  }
  // A failure that names another URL (not the loader's chunk): no export is taken.
  {
    const elsewhere = new Function(
      "reject",
      "return ()=>reject(import(`./rexonance-resonance-COVF3jFh.js`).then(e=>e.a))",
    )((pending) => {
      pending.catch(() => undefined);
      return Promise.reject(chromiumError());
    });
    const whole = { a: module };
    const [value, imported] = await run(elsewhere, null, whole);
    assert.equal(value, whole);
    assert.ok(imported[0].startsWith(`${URL_}?retry=1-`));
  }
});
