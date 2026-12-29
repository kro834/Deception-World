import assert from "node:assert/strict";
import test from "node:test";
import { applyResearchEdit, commitResearchEdit } from "../src/lib/dream-research-mutation.ts";
import { DREAM_RESEARCH_KEY } from "../src/lib/dream-research-store.js";
const quotes = ["a", "b"].map((id) => ({ id, caseNo: "0", paragraph: 1, text: id }));
const thought = (id, text) => ({ id, quoteIds: ["a", "b"], thought: text });
const original = thought("original", "old");
const data = () => ({ version: 1, quotes: [...quotes], notes: [original] });
const save = (note, prior = null) => ({ kind: "saveNote", note, original: prior });

test("denied access to the Web Locks getter leaves the draft and storage alone", async () => {
  let requested = false;
  let checked = false;
  const reply = await commitResearchEdit(
    save(thought("draft", "pending")),
    () => { requested = true; throw new Error("should not read"); },
    () => { checked = true; throw new DOMException("Denied", "SecurityError"); },
  );
  assert.equal(checked, true);
  assert.equal(requested, false);
  assert.match(reply.error, /入力内容を残しています/);
  assert.equal(reply.data, undefined);
});

test("stale tab additions merge with latest, even on engines without Web Locks", async () => {
  let serialized = JSON.stringify(data());
  const storage = () => ({
    getItem: (k) => (assert.equal(k, DREAM_RESEARCH_KEY), serialized),
    setItem: (_k, v) => {
      serialized = v;
    },
  });
  for (const id of ["tab1", "tab2"])
    assert.equal((await commitResearchEdit(save(thought(id, id)), storage)).error, undefined);
  assert.deepEqual(
    JSON.parse(serialized).notes.map((n) => n.id),
    ["original", "tab1", "tab2"],
  );
});
test("reread and write both run inside the shared origin lock", async () => {
  let locked = false;
  const locks = {
    async request(name, fn) {
      assert.equal(name, DREAM_RESEARCH_KEY);
      locked = true;
      try {
        return fn();
      } finally {
        locked = false;
      }
    },
  };
  const read = () => ({
    getItem() {
      assert.equal(locked, true);
      return JSON.stringify(data());
    },
    setItem() {
      assert.equal(locked, true);
    },
  });
  assert.equal(
    (await commitResearchEdit(save(thought("new", "new")), read, locks)).error,
    undefined,
  );
});
test("stale updates and deletes cannot overwrite another tab's revised thought", () => {
  const newer = thought("original", "updated by the other tab");
  const current = { ...data(), notes: [newer] };
  const result = applyResearchEdit(current, save(thought("original", "from this tab"), original));
  assert.equal(result.data, current);
  assert.ok(result.error);
  assert.equal(result.preserveAsNew, true);
  assert.equal(applyResearchEdit(current, { kind: "deleteNote", original }).data, current);
  assert.ok(applyResearchEdit(current, { kind: "deleteNote", original }).error);
});
test("deleting a quote cannot cascade to a new or revised note unseen before the lock", async () => {
  for (const notes of [
    [original, thought("added", "new in the other tab")],
    [thought("original", "revised in the other tab")],
    [{ ...original, quoteIds: ["b", "a"] }],
  ]) {
    const displayed = data();
    const latest = { ...displayed, notes };
    let serialized = JSON.stringify(displayed);
    let writes = 0;
    const storage = () => ({
      getItem: () => serialized,
      setItem: (_key, value) => {
        writes++;
        serialized = value;
      },
    });
    const result = await commitResearchEdit(
      { kind: "deleteQuote", id: "a", originalNotes: displayed.notes },
      storage,
      {
        async request(_name, remove) {
          serialized = JSON.stringify(latest);
          return remove();
        },
      },
    );
    assert.equal(writes, 0);
    assert.ok(result.error);
    assert.deepEqual(result.data, latest);
    assert.deepEqual(JSON.parse(serialized), latest);
    const retry = await commitResearchEdit(
      { kind: "deleteQuote", id: "a", originalNotes: result.data.notes },
      storage,
    );
    assert.equal(retry.error, undefined);
    assert.equal(writes, 1);
    assert.deepEqual(JSON.parse(serialized), { version: 1, quotes: [quotes[1]], notes: [] });
  }
});
test("deleting a quote still preserves unrelated edits and allows already removed notes", () => {
  const unrelated = { id: "other", quoteIds: ["b", "c"], thought: "edited elsewhere" };
  const current = { ...data(), quotes: [...quotes, { ...quotes[0], id: "c" }], notes: [unrelated] };
  const result = applyResearchEdit(current, {
    kind: "deleteQuote",
    id: "a",
    originalNotes: [original],
  });
  assert.equal(result.error, undefined);
  assert.deepEqual(result.data.notes, [unrelated]);
  assert.deepEqual(result.data.quotes, current.quotes.slice(1));
});
test("deleted notes and references are not resurrected", () => {
  const deleted = { ...data(), notes: [] };
  assert.equal(
    applyResearchEdit(deleted, save(thought("original", "edit"), original)).preserveAsNew,
    true,
  );
  const noQuote = { ...deleted, quotes: [quotes[0]] };
  assert.equal(applyResearchEdit(noQuote, save(thought("new", "orphan"))).data, noQuote);
  assert.ok(applyResearchEdit(noQuote, save(thought("new", "orphan"))).error);
});
test("deduplicate simultaneous quote additions and apply limits to current storage", () => {
  assert.ok(
    applyResearchEdit(data(), { kind: "addQuote", quote: { ...quotes[1], id: "copy" } }).error,
  );
  const full = { ...data(), notes: Array.from({ length: 100 }, (_, i) => thought(String(i), "x")) };
  assert.ok(applyResearchEdit(full, save(thought("new", "too many"))).error);
  const remove = applyResearchEdit(data(), {
    kind: "deleteQuote",
    id: "a",
    originalNotes: [original],
  }).data;
  assert.deepEqual(remove.notes, []);
  assert.deepEqual(remove.quotes, [quotes[1]]);
});
test("do not discard malformed data or falsely report success when writes fail", async () => {
  const edit = save(thought("new", "draft"));
  let writes = 0;
  const corrupt = await commitResearchEdit(edit, () => ({
    getItem: () => "{",
    setItem() {
      writes++;
    },
  }));
  assert.ok(corrupt.error);
  assert.equal(writes, 0);
  const denied = await commitResearchEdit(edit, () => ({
    getItem: () => JSON.stringify(data()),
    setItem() {
      throw Error("denied");
    },
  }));
  assert.ok(denied.error);
  assert.deepEqual(denied.data, data());
});
test("one unreadable entry neither blocks later edits nor is discarded by them", async () => {
  const bad = { id: "bad", caseNo: "0", paragraph: 0, text: "kept as stored" };
  const orphan = { id: "orphan", quoteIds: ["bad", "a"], thought: "kept too" };
  let serialized = JSON.stringify({
    version: 1,
    quotes: [bad, ...quotes],
    notes: [orphan, original],
  });
  const storage = () => ({
    getItem: () => serialized,
    setItem: (_k, v) => {
      serialized = v;
    },
  });
  const saved = await commitResearchEdit(save(thought("new", "new")), storage);
  assert.equal(saved.error, undefined);
  assert.deepEqual(
    saved.data.notes.map((n) => n.id),
    ["original", "new"],
  );
  const removed = await commitResearchEdit(
    { kind: "deleteQuote", id: "b", originalNotes: saved.data.notes },
    storage,
  );
  assert.equal(removed.error, undefined);
  assert.deepEqual(removed.data, { version: 1, quotes: [quotes[0]], notes: [] });
  const stored = JSON.parse(serialized);
  assert.deepEqual(stored.quotes, [quotes[0], bad]);
  assert.deepEqual(stored.notes, [orphan]);
  // A value of another shape is still never rewritten.
  serialized = JSON.stringify({ version: 2, quotes: [], notes: [] });
  const before = serialized;
  assert.ok((await commitResearchEdit(save(thought("x", "x")), storage)).error);
  assert.equal(serialized, before);
});
