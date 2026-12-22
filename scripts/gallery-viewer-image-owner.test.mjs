import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { attachGalleryViewerImage } from "../src/components/gallery/gallery-viewer-image-owner.ts";

function picture({ connected = true, complete = false } = {}) {
  const load = () => {};
  const error = () => {};
  const writes = [];
  const node = {
    isConnected: connected,
    complete,
    onload: load,
    onerror: error,
    removeAttribute(name) {
      assert.equal(this.onload, null);
      assert.equal(this.onerror, null);
      writes.push(`remove ${name}`);
    },
    set src(path) {
      assert.equal(this.onload, null);
      assert.equal(this.onerror, null);
      writes.push(`src=${path}`);
    },
  };
  return { node, load, error, writes };
}

test("ref cleanup waits through the commit before ending the retired request", async () => {
  const { node, writes } = picture();
  const ref = { current: null };
  const detach = attachGalleryViewerImage(node, ref);
  assert.equal(ref.current, node);
  detach();
  assert.equal(ref.current, null);
  assert.deepEqual(writes, []);
  node.isConnected = false;
  await Promise.resolve();
  assert.deepEqual(writes, ["src=", "remove srcset"]);
});

test("a StrictMode ref rehearsal and a node moved during a commit preserve the live request", async () => {
  const { node, load, error, writes } = picture();
  const ref = { current: null };
  const rehearse = attachGalleryViewerImage(node, ref);
  rehearse();
  node.isConnected = false;
  attachGalleryViewerImage(node, ref);
  node.isConnected = true;
  await Promise.resolve();
  assert.equal(ref.current, node);
  assert.equal(node.onload, load);
  assert.equal(node.onerror, error);
  assert.deepEqual(writes, []);
});

test("revisiting the same source cancels only the old node and preserves the new owner's callbacks", async () => {
  const old = picture();
  const latest = picture();
  const ref = { current: null };
  const detach = attachGalleryViewerImage(old.node, ref);
  attachGalleryViewerImage(latest.node, ref);
  old.node.isConnected = false;
  detach();
  await Promise.resolve();
  assert.deepEqual(old.writes, ["src=", "remove srcset"]);
  assert.deepEqual(latest.writes, []);
  assert.equal(ref.current, latest.node);
  assert.equal(latest.node.onload, latest.load);
  assert.equal(latest.node.onerror, latest.error);
});

test("decoding or errors completed before detach leave the finished image alone", async () => {
  for (const naturalWidth of [0, 900]) {
    const { node, load, error, writes } = picture({ complete: true });
    node.naturalWidth = naturalWidth;
    const detach = attachGalleryViewerImage(node);
    node.isConnected = false;
    detach();
    await Promise.resolve();
    assert.deepEqual(writes, []);
    assert.equal(node.onload, load);
    assert.equal(node.onerror, error);
  }
});

test("every viewer image and detail tile owns its detach, with stale events excluded", () => {
  const source = (name) => readFileSync(new URL(`../src/components/gallery/${name}`, import.meta.url), "utf8");
  const viewer = source("gallery-viewer-image.tsx");
  const tags = viewer.match(/<img\b[\s\S]*?\/>/g) ?? [];
  assert.equal(tags.length, 4);
  assert(tags.every((tag) => /ref=\{(?:attachGalleryViewerImage|ownImage|ownMedium)\}/.test(tag)));
  assert.equal((viewer.match(/event\.currentTarget !== imageRef\.current/g) ?? []).length, 2);
  assert.equal((viewer.match(/event\.currentTarget !== mediumRef\.current/g) ?? []).length, 2);
  const tiles = source("gallery-detail-tiles.tsx");
  assert.match(tiles, /<img[\s\S]*?ref=\{attachGalleryViewerImage\}/);
  assert.match(tiles, /if \(event\.currentTarget\.isConnected\) onFallback\(\)/);
});
