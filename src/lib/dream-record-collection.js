export const DREAM_RECORD_COLLECTION_KEY = "deception-world:dream-record-collection:v1";
const savedHere = "dream-record-collection-saved";
const reloadKey = `${DREAM_RECORD_COLLECTION_KEY}:pending`;
const waitingByDocument = new WeakMap();

// An ordinary reload drops the old document's lock requests. Transfer only
// unfinished edits, never its copy of the collection or any story text.
function documentChanges(environment) {
  let waiting = waitingByDocument.get(environment);
  if (waiting) return waiting;
  waiting = new Set();
  waitingByDocument.set(environment, waiting);
  environment.addEventListener?.("pagehide", (event) => {
    if (event.persisted || !waiting.size) return;
    try {
      const entry = environment.history?.state?.__TSR_key;
      if (typeof entry !== "string" || !entry) return;
      // A single document can have left Dream and mounted it again. Bind
      // all of its outstanding clicks to the entry that is being reloaded.
      const edits = new Map();
      for (const change of waiting) {
        edits.delete(change.id);
        edits.set(change.id, change.saved);
      }
      if (edits.size)
        environment.sessionStorage?.setItem(
          reloadKey,
          JSON.stringify({ entry, at: Date.now(), edits: [...edits] }),
        );
    } catch {
      // Never bypass the lock to compensate for blocked/full session storage.
    } finally {
      waiting.clear();
    }
  });
  return waiting;
}

function takeReloadChanges(environment, known) {
  try {
    const raw = environment.sessionStorage?.getItem(reloadKey);
    if (!raw) return [];
    // Consume before replay. A copied tab, history traversal or remount must
    // not get another chance to apply a previous visit's click.
    environment.sessionStorage.removeItem(reloadKey);
    const { entry, at, edits } = JSON.parse(raw);
    const navigation = environment.performance?.getEntriesByType("navigation")[0];
    if (
      navigation?.type !== "reload" ||
      typeof entry !== "string" ||
      !entry ||
      entry !== environment.history?.state?.__TSR_key ||
      !Number.isFinite(at) ||
      // Reload starts before pagehide. Allow for reduced clock precision.
      at + 1000 < environment.performance.timeOrigin ||
      !Array.isArray(edits) ||
      edits.length > known.size
    )
      return [];
    const changes = [];
    const seen = new Set();
    for (const pair of edits) {
      if (
        !Array.isArray(pair) ||
        pair.length !== 2 ||
        !known.has(pair[0]) ||
        seen.has(pair[0]) ||
        typeof pair[1] !== "boolean"
      )
        return [];
      seen.add(pair[0]);
      changes.push({ id: pair[0], saved: pair[1] });
    }
    return changes;
  } catch {
    return [];
  }
}

/** Only canonical numeric record ids are retained; story text never enters storage. */
export function validateDreamRecordCollection(value, canonicalIds) {
  if (value?.version !== 1 || !Array.isArray(value.ids)) return [];
  const known = new Set(canonicalIds);
  return [...new Set(value.ids.filter((id) => Number.isSafeInteger(id) && known.has(id)))];
}

/** Keep the next card in reach when a saved card disappears, then try the previous one. */
export function dreamRecordCollectionFocus(ids, removed) {
  const index = ids.indexOf(removed);
  return index < 0 ? null : (ids[index + 1] ?? ids[index - 1] ?? null);
}

/** Storage denial leaves a usable, explicitly temporary collection for this visit. */
export function createDreamRecordCollection(canonicalIds, environment = globalThis, onRecovered) {
  const known = new Set(canonicalIds);
  let storage = null;
  let ids = [];
  let available = true;
  const readLatest = () => {
    if (!available) return;
    try {
      storage ??= environment.localStorage;
      if (!storage) throw new Error("Storage unavailable");
      const raw = storage.getItem(DREAM_RECORD_COLLECTION_KEY);
      try {
        ids = validateDreamRecordCollection(JSON.parse(raw), canonicalIds);
      } catch {
        // A damaged entry can be replaced on the next deliberate save.
        ids = [];
      }
    } catch {
      storage = null;
      available = false;
    }
  };
  readLatest();
  // Reflect each click immediately (including the next keyboard focus target)
  // even while another tab holds the write lock or a storage event arrives.
  const pending = [];
  const waiting = documentChanges(environment);
  const withChanges = (changes) => {
    const next = new Set(ids);
    for (const { id, saved } of changes) {
      if (saved) next.add(id);
      else next.delete(id);
    }
    return [...next];
  };
  const snapshot = () => ({
    ids: withChanges(pending),
    available,
    ...(pending.length ? { pendingIds: [...new Set(pending.map((change) => change.id))] } : {}),
  });
  const persist = () => {
    try {
      if (storage)
        storage.setItem(DREAM_RECORD_COLLECTION_KEY, JSON.stringify({ version: 1, ids }));
    } catch {
      storage = null;
      available = false;
    }
  };
  const recovered = takeReloadChanges(environment, known);
  let recovering = recovered.length > 0;
  const submit = (changes, onSettled) => {
    for (const change of changes) {
      pending.push(change);
      waiting.add(change);
    }
    const last = changes.at(-1);
    const commit = () => {
      // A denied lock can settle out of order. Apply all older intentions
      // first, exactly once, and only announce the final state of a burst.
      if (!waiting.has(last)) return;
      recovering = false;
      readLatest();
      const applied = pending.splice(0, pending.indexOf(last) + 1);
      for (const change of applied) waiting.delete(change);
      ids = withChanges(applied);
      persist();
      // Storage events do not reach a new explorer mounted in this document
      // while the previous explorer's write was waiting on the lock.
      if (available) environment.dispatchEvent?.(new Event(savedHere));
      if (!pending.length) onSettled?.(snapshot());
    };
    const denied = () => {
      // An automatic replay must not bypass a refused lock, even when a
      // newer click settles first. Keep the edits in this page's copy.
      if (recovering && waiting.has(last)) {
        storage = null;
        available = false;
      }
      commit();
    };
    try {
      const locks = available && environment.navigator?.locks;
      if (locks) {
        void locks.request(DREAM_RECORD_COLLECTION_KEY, commit).catch(denied);
        return snapshot();
      }
    } catch {
      denied();
      return snapshot();
    }
    // Older engines without Web Locks keep their synchronous read-before-write.
    commit();
    return snapshot();
  };
  if (recovering) submit(recovered, onRecovered);
  return {
    snapshot,
    refresh() {
      readLatest();
      return snapshot();
    },
    setSaved(id, saved, onSettled) {
      if (!known.has(id)) return snapshot();
      return submit([{ id, saved }], onSettled);
    },
  };
}

/** Cross-tab updates do not write back, and the listener belongs to the mounted explorer. */
export function watchDreamRecordCollection(collection, onChange, environment = window) {
  const sync = () => {
    const previous = JSON.stringify(collection.snapshot());
    const next = collection.refresh();
    const key = JSON.stringify(next);
    if (key === previous) return;
    onChange(next);
  };
  const onStorage = (event) => {
    if (event.key !== DREAM_RECORD_COLLECTION_KEY && event.key !== null) return;
    sync();
  };
  // A page restored from the back/forward cache received no storage events.
  const onPageShow = (event) => {
    if (event.persisted) sync();
  };
  environment.addEventListener("storage", onStorage);
  environment.addEventListener(savedHere, sync);
  environment.addEventListener("pageshow", onPageShow);
  return () => {
    environment.removeEventListener("storage", onStorage);
    environment.removeEventListener(savedHere, sync);
    environment.removeEventListener("pageshow", onPageShow);
  };
}
