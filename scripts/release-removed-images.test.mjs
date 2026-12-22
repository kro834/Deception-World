import assert from "node:assert/strict";
import test from "node:test";
import { watchRemovedImages } from "../src/lib/release-pending-images.js";

function image(src, { connected = false, complete = false } = {}) {
  return {
    nodeType: 1,
    localName: "img",
    src,
    srcset: src,
    complete,
    isConnected: connected,
    onload() {},
    onerror() {},
    removeAttribute(name) {
      assert.equal(name, "srcset");
      assert.equal(this.src, "", "removing srcset must not expose a full-size fallback URL");
      this.srcset = "";
    },
  };
}

function tree(...images) {
  return {
    nodeType: 1,
    childElementCount: images.length,
    isConnected: false,
    getElementsByTagName(selector) {
      assert.equal(selector, "img");
      return images;
    },
  };
}

function watch(root) {
  const queue = [];
  let active = false;
  let deliver;
  class Observer {
    constructor(callback) {
      deliver = () => callback(this.takeRecords());
    }
    observe(target, options) {
      assert.equal(target, root);
      assert.deepEqual(options, { childList: true, subtree: true });
      active = true;
    }
    takeRecords() {
      return queue.splice(0);
    }
    disconnect() {
      active = false;
      queue.length = 0;
    }
  }
  root.ownerDocument = { defaultView: { MutationObserver: Observer } };
  const stop = watchRemovedImages(root);
  return {
    remove: (...removedNodes) => queue.push({ removedNodes }),
    deliver,
    dispose() {
      stop();
      assert.equal(active, false);
    },
  };
}

test("switching frames retires only detached, unfinished images, even for a repeated URL", () => {
  const current = image("/work.webp", { connected: true });
  const root = { ...tree(current), isConnected: true };
  const observer = watch(root);
  const former = image("/work.webp");
  const preview = image("/preview.webp");
  const finished = image("/done.webp", { complete: true });
  const failed = image("/failed.webp", { complete: true });
  observer.remove(former, tree(preview, finished, failed));
  observer.deliver();
  for (const old of [former, preview]) {
    assert.equal(old.src, "");
    assert.equal(old.srcset, "");
    assert.equal(old.onload, null);
    assert.equal(old.onerror, null);
  }
  assert.equal(finished.src, "/done.webp");
  assert.equal(failed.src, "/failed.webp");
  assert.equal(current.src, "/work.webp");
  assert.equal(typeof current.onload, "function");
  observer.dispose();
});

test("moves, effect rehearsal, and text or leaf mutations do not cancel a live picture or scan leaves", () => {
  const original = image("/original.webp");
  const root = { ...tree(original), isConnected: true };
  const observer = watch(root);
  const moved = tree(original);
  const noScan = () => assert.fail("unrelated mutation scanned");
  observer.remove(original, moved, { nodeType: 3, getElementsByTagName: noScan },
    { nodeType: 1, childElementCount: 0, getElementsByTagName: noScan });
  original.isConnected = true;
  moved.isConnected = true;
  observer.deliver();
  observer.dispose();
  assert.equal(original.src, "/original.webp");
  assert.equal(typeof original.onerror, "function");
  assert.equal(watchRemovedImages(null), undefined);
  assert.equal(watchRemovedImages({}), undefined);
});

test("unmount drains the final swap before disconnect and releases the detached dialog itself", () => {
  const retry = image("/work.webp?retry=1", { connected: true });
  const root = { ...tree(retry), isConnected: true };
  const observer = watch(root);
  const old = image("/work.webp");
  observer.remove(old);
  root.isConnected = retry.isConnected = false;
  observer.dispose();
  assert.equal(old.src, "");
  assert.equal(retry.src, "");
});
