import assert from "node:assert/strict";
import test from "node:test";
import { createGalleryEntryPrintOwner } from "../src/components/gallery/gallery-entry-print-owner.ts";

function setup() {
  const removed = [];
  const image = { parentElement: null, removeAttribute: (name) => removed.push(name) };
  const entry = { id: "g03", image };
  const host = { __galleryEntryPrint: entry };
  const owner = createGalleryEntryPrintOwner(entry);
  return { host, entry, image, owner, removed };
}

test("preloaded image survives Strict Mode and a synchronous move into the outgoing frame", async () => {
  const { host, entry, image, owner, removed } = setup();
  const cleanup = owner.mount(host);
  assert.equal(host.__galleryEntryPrint, undefined);
  cleanup();
  const leave = owner.mount(host);
  await Promise.resolve();
  assert.equal(owner.current, entry, "pending choice lost its parser image");
  image.parentElement = { id: "current" };
  image.parentElement = null;
  owner.detach();
  image.parentElement = { id: "outgoing" };
  await Promise.resolve();
  assert.deepEqual(removed, []);
  assert.equal(owner.current, entry);
  image.parentElement = null;
  owner.detach();
  await Promise.resolve();
  assert.equal(owner.current, undefined, "reselection must create a fresh image");
  assert.deepEqual(removed, ["src", "srcset", "sizes"]);
  leave();
  await Promise.resolve();
  assert.equal(removed.length, 3);
});

test("a never-adopted preload is released on restored selection or route exit", async () => {
  for (const restored of [true, false]) {
    const { host, entry, owner, removed } = setup();
    const other = { ...entry };
    host.__galleryEntryPrint = other;
    const leave = owner.mount(host);
    assert.equal(host.__galleryEntryPrint, other);
    if (restored) owner.detach();
    else leave();
    await Promise.resolve();
    assert.deepEqual(removed, ["src", "srcset", "sizes"]);
    assert.equal(owner.current, undefined);
    if (restored) leave();
  }
});

test("a failed adopted print releases once even when the page exits in the same commit", async () => {
  const { host, owner, removed } = setup();
  const leave = owner.mount(host);
  owner.detach();
  leave();
  await Promise.resolve();
  assert.deepEqual(removed, ["src", "srcset", "sizes"]);
  assert.equal(owner.current, undefined);
});

test("final removal releases viewport tracking without connecting a live source or a visible frame", async () => {
  const { host, entry, image, owner, removed } = setup();
  const events = [];
  const body = {
    isConnected: true,
    append(node) {
      assert.equal(node, image);
      assert.equal(node.hidden, true);
      assert.deepEqual(removed, ["src", "srcset", "sizes"]);
      events.push("append");
    },
  };
  image.ownerDocument = { body };
  image.remove = () => events.push("remove");
  const leave = owner.mount(host);
  owner.detach();
  image.parentElement = { id: "outgoing" };
  await Promise.resolve();
  assert.equal(owner.current, entry);
  assert.deepEqual(events, []);
  image.parentElement = null;
  owner.detach();
  leave();
  await Promise.resolve();
  assert.deepEqual(events, ["append", "remove"]);
  assert.equal(owner.current, undefined);
});
