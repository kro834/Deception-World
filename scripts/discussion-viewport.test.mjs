import assert from "node:assert/strict";
import test from "node:test";
import { watchDiscussionViewport } from "../src/components/discussion/discussion-viewport.ts";

function fixture() {
  const values = new Map();
  const frames = new Map();
  let id = 0;
  const styles = {
    setProperty: (name, value) => values.set(name, value),
    removeProperty: (name) => values.delete(name),
  };
  const viewport = Object.assign(new EventTarget(), { height: 740, offsetTop: 0, scale: 1 });
  const view = Object.assign(new EventTarget(), {
    visualViewport: viewport,
    document: { documentElement: { clientHeight: 740 } },
    requestAnimationFrame(callback) {
      frames.set(++id, callback);
      return id;
    },
    cancelAnimationFrame(frame) {
      frames.delete(frame);
    },
  });
  const runFrame = () => {
    const [frame] = frames.keys();
    const callback = frames.get(frame);
    frames.delete(frame);
    callback();
  };
  return { dialog: { style: styles }, viewport, view, values, frames, runFrame };
}

test("the dialog follows the keyboard's visible viewport once per frame and recovers on rotation", () => {
  const { dialog, viewport, view, values, frames, runFrame } = fixture();
  const stop = watchDiscussionViewport(dialog, view);
  assert.equal(values.get("--discussion-viewport-height"), "740px");
  assert.equal(values.get("--discussion-viewport-bottom"), "0px");

  viewport.height = 300;
  viewport.offsetTop = 13;
  viewport.dispatchEvent(new Event("resize"));
  viewport.dispatchEvent(new Event("scroll"));
  assert.equal(frames.size, 1);
  runFrame();
  assert.equal(values.get("--discussion-viewport-height"), "300px");
  assert.equal(values.get("--discussion-viewport-top"), "13px");
  assert.equal(values.get("--discussion-viewport-bottom"), "427px");

  view.document.documentElement.clientHeight = 390;
  viewport.height = 390;
  viewport.offsetTop = 0;
  view.dispatchEvent(new Event("resize"));
  runFrame();
  assert.equal(values.get("--discussion-viewport-height"), "390px");
  assert.equal(values.get("--discussion-viewport-bottom"), "0px");
  stop();
});

test("pinch zoom and dialog close release the viewport overrides", () => {
  const { dialog, viewport, view, values, frames, runFrame } = fixture();
  const stop = watchDiscussionViewport(dialog, view);
  viewport.scale = 1.5;
  viewport.dispatchEvent(new Event("resize"));
  runFrame();
  assert.equal(values.size, 0);
  viewport.scale = 1;
  viewport.dispatchEvent(new Event("resize"));
  runFrame();
  assert.equal(values.size, 3);
  viewport.dispatchEvent(new Event("scroll"));
  assert.equal(frames.size, 1);
  stop();
  assert.equal(values.size, 0);
  assert.equal(frames.size, 0);
  viewport.dispatchEvent(new Event("resize"));
  view.dispatchEvent(new Event("resize"));
  assert.equal(frames.size, 0);
});

test("browsers without VisualViewport use the CSS fallback", () => {
  const { dialog, view, values } = fixture();
  view.visualViewport = null;
  watchDiscussionViewport(dialog, view)();
  assert.equal(values.size, 0);
});
