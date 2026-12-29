import assert from "node:assert/strict";
import test from "node:test";
import {
  DREAM_RECORD_COLLECTION_KEY,
  createDreamRecordCollection,
  dreamRecordCollectionFocus,
  validateDreamRecordCollection,
  watchDreamRecordCollection,
} from "../src/lib/dream-record-collection.js";

test("collections discard stale, duplicated, nonnumeric and unsupported entries", () => {
  const known = [1, 2, 49];
  assert.deepEqual(
    validateDreamRecordCollection({ version: 1, ids: [49, 1, 49, "2", 3, null] }, known),
    [49, 1],
  );
  for (const value of [null, [], { version: 2, ids: [1] }, { version: 1, ids: {} }]) {
    assert.deepEqual(validateDreamRecordCollection(value, known), []);
  }
});

test("multiple saves and removals survive a fresh visit without storing source text", () => {
  const values = new Map();
  const environment = {
    localStorage: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
    },
  };
  const collection = createDreamRecordCollection([1, 2, 3], environment);
  assert.deepEqual(collection.setSaved(2, true), { ids: [2], available: true });
  assert.deepEqual(collection.setSaved(1, true).ids, [2, 1]);
  assert.deepEqual(createDreamRecordCollection([1, 2, 3], environment).snapshot().ids, [2, 1]);
  assert.deepEqual(collection.setSaved(2, false).ids, [1]);
  assert.deepEqual(collection.setSaved(999, true).ids, [1]);
  assert.deepEqual(JSON.parse(values.get(DREAM_RECORD_COLLECTION_KEY)), { version: 1, ids: [1] });
  const snapshot = collection.snapshot();
  snapshot.ids.push(3);
  assert.deepEqual(collection.snapshot().ids, [1]);
});

test("corrupted storage recovers on the next deliberate save", () => {
  let value = "{broken";
  const collection = createDreamRecordCollection([1], {
    localStorage: {
      getItem: () => value,
      setItem: (_key, next) => {
        value = next;
      },
    },
  });
  assert.deepEqual(collection.snapshot(), { ids: [], available: true });
  assert.deepEqual(collection.setSaved(1, true), { ids: [1], available: true });
  assert.deepEqual(JSON.parse(value), { version: 1, ids: [1] });
});

test("denied storage access, reads and writes retain a temporary usable collection", () => {
  const denied = {
    get localStorage() {
      throw new Error("denied");
    },
  };
  const readDenied = {
    localStorage: {
      getItem() {
        throw new Error("denied");
      },
      setItem() {},
    },
  };
  const writeDenied = {
    localStorage: {
      getItem: () => null,
      setItem() {
        throw new Error("quota");
      },
    },
  };
  for (const environment of [denied, readDenied, writeDenied, {}]) {
    const collection = createDreamRecordCollection([1, 2], environment);
    assert.deepEqual(collection.setSaved(1, true), { ids: [1], available: false });
    assert.deepEqual(collection.setSaved(2, true), { ids: [1, 2], available: false });
    assert.deepEqual(collection.setSaved(1, false), { ids: [2], available: false });
  }
});

test("stale tabs preserve other saves and apply the visible add/remove intent idempotently", () => {
  let stored = null;
  const environment = {
    localStorage: {
      getItem: () => stored,
      setItem: (_key, next) => {
        stored = next;
      },
    },
  };
  const first = createDreamRecordCollection([1, 2, 3], environment);
  const second = createDreamRecordCollection([1, 2, 3], environment);
  first.setSaved(1, true);
  assert.deepEqual(second.setSaved(2, true).ids, [1, 2]);
  assert.deepEqual(first.setSaved(2, true).ids, [1, 2], "stale add must not become removal");
  second.setSaved(1, false);
  assert.deepEqual(first.setSaved(1, false).ids, [2], "stale remove must not become add");
  assert.deepEqual(JSON.parse(stored), { version: 1, ids: [2] });
});

function heldCollectionLocks() {
  const queue = [];
  return {
    request(name, commit) {
      assert.equal(name, DREAM_RECORD_COLLECTION_KEY);
      return new Promise((resolve) => queue.push(() => resolve(commit())));
    },
    releaseAll() {
      while (queue.length) queue.shift()();
    },
  };
}

test("a remounted explorer sees an earlier visit's deferred save in the same document", () => {
  const locks = heldCollectionLocks();
  const env = new EventTarget();
  let value = null;
  env.navigator = { locks };
  env.localStorage = {
    getItem: () => value,
    setItem: (_key, next) => { value = next; },
  };
  const old = createDreamRecordCollection([1, 2], env);
  const leave = watchDreamRecordCollection(old, () => assert.fail("left the page"), env);
  old.setSaved(1, true);
  leave();
  const current = createDreamRecordCollection([1, 2], env);
  const received = [];
  const stop = watchDreamRecordCollection(current, (data) => received.push(data.ids), env);
  assert.deepEqual(current.snapshot().ids, []);
  locks.releaseAll();
  assert.deepEqual(current.snapshot().ids, [1]);
  assert.deepEqual(received, [[1]]);
  stop();
  old.setSaved(2, true);
  locks.releaseAll();
  assert.deepEqual(received, [[1]]);
});

test("a second tab saving between read and write cannot lose its record", () => {
  let stored = null;
  let betweenReadAndWrite;
  const locks = heldCollectionLocks();
  const environment = {
    navigator: { locks },
    localStorage: {
      getItem() {
        const value = stored;
        const interleave = betweenReadAndWrite;
        betweenReadAndWrite = null;
        interleave?.();
        return value;
      },
      setItem(_key, next) {
        stored = next;
      },
    },
  };
  const first = createDreamRecordCollection([1, 2], environment);
  const second = createDreamRecordCollection([1, 2], environment);
  betweenReadAndWrite = () => second.setSaved(2, true);
  first.setSaved(1, true);
  locks.releaseAll();
  assert.deepEqual(JSON.parse(stored), { version: 1, ids: [1, 2] });
  assert.deepEqual(first.refresh(), second.snapshot());
});

test("queued removals keep the next card available and survive reversals and a cached-page refresh", () => {
  const locks = heldCollectionLocks();
  const environment = new EventTarget();
  environment.navigator = { locks };
  let stored = JSON.stringify({ version: 1, ids: [1, 2] });
  environment.localStorage = {
    getItem: () => stored,
    setItem: (_key, value) => {
      stored = value;
    },
  };
  const collection = createDreamRecordCollection([1, 2, 3], environment);
  const synced = [];
  const stop = watchDreamRecordCollection(collection, (state) => synced.push(state.ids), environment);
  const settled = [];
  const save = (id, saved) => collection.setSaved(id, saved, (state) => settled.push(state.ids));
  const focus = dreamRecordCollectionFocus(collection.snapshot().ids, 1);
  assert.deepEqual(save(1, false).ids, [2]);
  assert.equal(focus, 2);
  assert.deepEqual(JSON.parse(stored).ids, [1, 2]);
  stored = JSON.stringify({ version: 1, ids: [1, 2, 3] });
  environment.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
  assert.deepEqual(synced, [[2, 3]]);
  assert.deepEqual(save(1, true).ids, [2, 3, 1]);
  assert.deepEqual(save(2, false).ids, [3, 1]);
  locks.releaseAll();
  assert.deepEqual(settled, [[3, 1]]);
  assert.deepEqual(JSON.parse(stored).ids, [3, 1]);
  assert.deepEqual(collection.snapshot().ids, [3, 1]);
  stop();
});

test("an earlier delayed lock cannot undo a later removal after lock rejection", async () => {
  const locks = heldCollectionLocks();
  let stored = null;
  let writes = 0;
  const collection = createDreamRecordCollection([1, 2], {
    navigator: { locks },
    localStorage: {
      getItem: () => stored,
      setItem: (_key, value) => {
        stored = value;
        writes++;
      },
    },
  });
  collection.setSaved(1, true);
  locks.request = () => Promise.reject(Error("denied"));
  collection.setSaved(1, false);
  await Promise.resolve();
  assert.deepEqual(JSON.parse(stored).ids, []);
  stored = JSON.stringify({ version: 1, ids: [2] });
  locks.releaseAll();
  assert.equal(writes, 1);
  assert.deepEqual(collection.refresh().ids, [2]);
});

test("denied locks still re-read before saving and preserve a temporary copy on quota errors", async () => {
  for (const navigator of [
    {
      get locks() {
        throw Error("security");
      },
    },
    {
      locks: {
        request() {
          throw Error("unavailable");
        },
      },
    },
    { locks: { request: () => Promise.reject(Error("denied")) } },
  ]) {
    let stored = null;
    let denied = false;
    const collection = createDreamRecordCollection([1, 2], {
      navigator,
      localStorage: {
        getItem: () => stored,
        setItem: (_key, value) => {
          if (denied) throw Error("quota");
          stored = value;
        },
      },
    });
    stored = JSON.stringify({ version: 1, ids: [1] });
    const settled = [];
    collection.setSaved(2, true, (state) => settled.push(state));
    await Promise.resolve();
    assert.deepEqual(settled, [{ ids: [1, 2], available: true }]);
    denied = true;
    collection.setSaved(1, false, (state) => settled.push(state));
    await Promise.resolve();
    assert.deepEqual(settled.at(-1), { ids: [2], available: false });
    assert.deepEqual(collection.refresh(), settled.at(-1));
    assert.deepEqual(JSON.parse(stored).ids, [1, 2]);
  }
});

test("cross-tab saves and clear sync once without writes; unrelated events and cleanup do nothing", () => {
  let stored = null;
  let reads = 0;
  let writes = 0;
  const environment = new EventTarget();
  environment.localStorage = {
    getItem: () => {
      reads += 1;
      return stored;
    },
    setItem: (_key, next) => {
      writes += 1;
      stored = next;
    },
  };
  const collection = createDreamRecordCollection([1, 2], environment);
  const seen = [];
  const stop = watchDreamRecordCollection(collection, (next) => seen.push(next), environment);
  const dispatch = (key) => environment.dispatchEvent(Object.assign(new Event("storage"), { key }));
  stored = JSON.stringify({ version: 1, ids: [2] });
  const before = reads;
  dispatch("unrelated");
  assert.equal(reads, before);
  dispatch(DREAM_RECORD_COLLECTION_KEY);
  dispatch(DREAM_RECORD_COLLECTION_KEY);
  assert.deepEqual(seen, [{ ids: [2], available: true }]);
  assert.equal(writes, 0);
  collection.setSaved(1, true);
  stored = null;
  dispatch(null);
  assert.deepEqual(seen.at(-1), { ids: [], available: true });
  stop();
  const finalReads = reads;
  stored = JSON.stringify({ version: 1, ids: [1] });
  dispatch(DREAM_RECORD_COLLECTION_KEY);
  assert.equal(reads, finalReads);
  assert.equal(seen.length, 2);
});

test("a later read denial retains the latest in-memory ids while applying an explicit save", () => {
  let denied = false;
  let writes = 0;
  const collection = createDreamRecordCollection([1, 2], {
    localStorage: {
      getItem() {
        if (denied) throw new Error("denied");
        return JSON.stringify({ version: 1, ids: [1] });
      },
      setItem() {
        writes += 1;
        throw new Error("write denied");
      },
    },
  });
  denied = true;
  assert.deepEqual(collection.setSaved(2, true), { ids: [1, 2], available: false });
  assert.deepEqual(collection.refresh(), { ids: [1, 2], available: false });
  assert.equal(writes, 0, "no writes after denied reads");
});

test("removing a focused saved card prefers its next neighbor, previous, then collection control", () => {
  assert.equal(dreamRecordCollectionFocus([2, 4, 6], 4), 6);
  assert.equal(dreamRecordCollectionFocus([2, 4, 6], 6), 4);
  assert.equal(dreamRecordCollectionFocus([2], 2), null);
  assert.equal(dreamRecordCollectionFocus([], 2), null);
});

function reloadFixture(initial) {
  let value = JSON.stringify({ version: 1, ids: initial });
  const session = new Map();
  let writes = 0;
  const localStorage = {
    getItem: () => value,
    setItem: (_key, next) => {
      writes++;
      value = next;
    },
  };
  const open = (type = "navigate", key = "current", tab = session) =>
    Object.assign(new EventTarget(), {
      history: { state: { __TSR_key: key } },
      performance: { getEntriesByType: () => [{ type }] },
      navigator: { locks: heldCollectionLocks() },
      localStorage,
      sessionStorage: {
        getItem: (name) => tab.get(name) ?? null,
        setItem: (name, raw) => tab.set(name, raw),
        removeItem: (name) => tab.delete(name),
      },
    });
  return {
    open,
    session,
    hide: (env, persisted = false) =>
      env.dispatchEvent(Object.assign(new Event("pagehide"), { persisted })),
    stored: () => JSON.parse(value).ids,
    otherTab: (ids) => { value = JSON.stringify({ version: 1, ids }); },
    writes: () => writes,
  };
}

test("a reload carries only pending additions and removals through the same lock, once", () => {
  for (const saved of [true, false]) {
    const initial = saved ? [2] : [1, 2];
    const f = reloadFixture(initial);
    const old = f.open();
    const displayed = createDreamRecordCollection([1, 2, 3], old).setSaved(1, saved);
    assert.deepEqual(displayed.pendingIds, [1]);
    f.hide(old);
    assert.equal(f.session.size, 1);
    const reloaded = f.open("reload");
    const settled = [];
    const collection = createDreamRecordCollection([1, 2, 3], reloaded, (s) => settled.push(s));
    assert.deepEqual(collection.snapshot(), displayed);
    assert.equal(f.session.size, 0);
    f.otherTab([...initial, 3]);
    old.navigator.locks.releaseAll();
    assert.equal(f.writes(), 0, "the departed document no longer owns the write");
    reloaded.navigator.locks.releaseAll();
    const ids = saved ? [2, 3, 1] : [2, 3];
    assert.deepEqual(f.stored(), ids);
    assert.deepEqual(settled, [{ ids, available: true }]);
    assert.deepEqual(collection.snapshot(), settled[0]);
    f.hide(reloaded);
    const again = f.open("reload");
    createDreamRecordCollection([1, 2, 3], again);
    again.navigator.locks.releaseAll();
    assert.equal(f.writes(), 1);
  }
});

test("a previous visit, changed entry, or copied session cannot replay a pending save", () => {
  for (const [type, key] of [["back_forward", "current"], ["reload", "different"], ["navigate", "current"]]) {
    const f = reloadFixture([2]);
    const old = f.open();
    createDreamRecordCollection([1, 2], old).setSaved(1, true);
    f.hide(old);
    const next = f.open(type, key);
    createDreamRecordCollection([1, 2], next);
    assert.equal(f.session.size, 0);
    next.navigator.locks.releaseAll();
    assert.equal(f.writes(), 0);
    assert.deepEqual(f.stored(), [2]);
  }
});

test("a cached or repeated departure keeps just the latest pending intention per record", () => {
  const f = reloadFixture([2]);
  const old = f.open();
  const items = createDreamRecordCollection([1, 2, 3], old);
  items.setSaved(1, true);
  f.hide(old, true);
  assert.equal(f.session.size, 0);
  items.setSaved(1, false);
  items.setSaved(3, true);
  f.hide(old);
  f.hide(old);
  const next = f.open("reload");
  const current = createDreamRecordCollection([1, 2, 3], next);
  assert.deepEqual(current.snapshot().ids, [2, 3]);
  assert.deepEqual(current.snapshot().pendingIds, [1, 3]);
  current.setSaved(3, false);
  next.navigator.locks.releaseAll();
  assert.deepEqual(f.stored(), [2]);
  assert.equal(f.writes(), 2, "one recovered batch, one newer click");
});

test("a full or blocked session store never forces an unlocked write on departure", () => {
  for (const denied of [true, false]) {
    const f = reloadFixture([2]);
    const old = f.open();
    if (denied) Object.defineProperty(old, "sessionStorage", { get() { throw Error("denied"); } });
    else old.sessionStorage.setItem = () => { throw Error("quota"); };
    const current = createDreamRecordCollection([1, 2], old);
    assert.deepEqual(current.setSaved(1, true).pendingIds, [1]);
    f.hide(old);
    old.navigator.locks.releaseAll();
    assert.equal(f.writes(), 0);
    assert.deepEqual(f.stored(), [2]);
    assert.equal(f.session.size, 0);
  }
});

test("re-entering Dream before reload combines pending clicks from both mounted explorers", () => {
  const f = reloadFixture([2]);
  const old = f.open();
  const first = createDreamRecordCollection([1, 2, 3], old);
  first.setSaved(1, true);
  first.setSaved(2, false);
  old.history.state.__TSR_key = "world";
  old.history.state.__TSR_key = "dream-again";
  const second = createDreamRecordCollection([1, 2, 3], old);
  second.setSaved(3, true);
  second.setSaved(2, true);
  f.hide(old);
  const next = f.open("reload", "dream-again");
  const restored = createDreamRecordCollection([1, 2, 3], next);
  assert.deepEqual(restored.snapshot().ids, [2, 1, 3]);
  old.navigator.locks.releaseAll();
  next.navigator.locks.releaseAll();
  assert.equal(f.writes(), 1);
  assert.deepEqual(f.stored(), [2, 1, 3]);
});

test("recovery stays temporary on lock denial or quota failure, unlike an unsupported lock API", async () => {
  for (const mode of ["getter", "throw", "reject", "quota", "unsupported"]) {
    const f = reloadFixture([2]);
    const old = f.open();
    createDreamRecordCollection([1, 2], old).setSaved(1, true);
    f.hide(old);
    const next = f.open("reload");
    const locks = next.navigator.locks;
    if (mode === "unsupported") delete next.navigator.locks;
    if (mode === "getter")
      Object.defineProperty(next.navigator, "locks", { get() { throw Error("denied"); } });
    if (mode === "throw") locks.request = () => { throw Error("denied"); };
    if (mode === "reject") locks.request = () => Promise.reject(Error("denied"));
    if (mode === "quota") next.localStorage.setItem = () => { throw Error("quota"); };
    const settled = [];
    const current = createDreamRecordCollection([1, 2], next, (state) => settled.push(state));
    locks.releaseAll();
    await Promise.resolve();
    const available = mode === "unsupported";
    assert.deepEqual(current.snapshot(), { ids: [2, 1], available }, mode);
    assert.deepEqual(settled, [current.snapshot()], mode);
    assert.deepEqual(f.stored(), available ? [2, 1] : [2], mode);
    assert.equal(f.writes(), Number(available), mode);
    assert.equal(f.session.size, 0, mode);
  }
});
