import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { keepOpenerPlace } from "../src/components/world/pickup-scroll-reset.ts";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const helper = read("../src/components/world/pickup-scroll-reset.ts");
const reconstructedHelper = read("../source-parts/src/components/world/pickup-scroll-reset.ts/01.part");
const forms = read("../src/components/world/manager-stub.tsx");
const riders = read("../src/components/world/rider-page.tsx");
const home = read("../src/components/world/world-home.tsx");

test("pickup scroll reset survives React commit and WebKit dialog focus restoration", () => {
  assert.match(helper, /target\.scrollTop = 0/);
  assert.match(helper, /target\.scrollLeft = 0/);
  assert.match(helper, /target\.style\.scrollBehavior = "auto"/);
  assert.match(helper, /behavior: "auto"/);
  assert.ok((helper.match(/window\.requestAnimationFrame/g) ?? []).length >= 3);
  assert.match(helper, /if \(cancelled \|\| !dialog\.open\) return/);
  assert.match(helper, /\[90, 240, 520, 900\]/);
  assert.match(helper, /new ResizeObserver\(requestLayoutReset\)/);
  assert.match(helper, /dialog\.addEventListener\("load", requestLayoutReset, true\)/);
  assert.match(helper, /dialog\.addEventListener\("touchstart", noteInteraction/);
  assert.match(helper, /userInteracted = true/);
  assert.match(helper, /window\.setTimeout\(stopWatching, 1200\)/);
  assert.match(helper, /window\.cancelAnimationFrame\(firstFrame\)/);
  assert.match(helper, /window\.cancelAnimationFrame\(finalFrame\)/);
  assert.equal(reconstructedHelper, helper);
});

test("every pickup family uses the shared settled reset and clears pending frames", () => {
  assert.match(forms, /settlePickupScroll\(\s*dialog,\s*\["\.form-pickup-panel"\]/);
  assert.match(forms, /onClose=\{resetScroll\}/);
  assert.match(forms, /cancelScrollReset\.current\?\.\(\)/);

  assert.match(riders, /settlePickupScroll\(\s*dlg,\s*\["\.rider-nightmare-dialog-panel"\]/);
  assert.match(riders, /onClose=\{resetNightmareScroll\}/);
  assert.match(riders, /cancelNightmareScrollReset\.current\?\.\(\)/);

  assert.match(home, /settlePickupScroll\(\s*dialog,\s*\["\.episode-pickup-panel"\]/);
  assert.match(home, /settlePickupScroll\(\s*dlg,\s*\["\.world-column-dialog-card"\]/);
  assert.match(home, /cancelEpisodePickupScrollReset\.current\?\.\(\)/);
  assert.match(home, /cancelColumnPickupScrollReset\.current\?\.\(\)/);
});

test("the column pickup suppresses WebKit's transient first-tab focus before settling", () => {
  assert.match(
    home,
    /dlg\.showModal\(\);[\s\S]*?dlg\.focus\(\{ preventScroll: true \}\);[\s\S]*?setPickupOpen\(true\);[\s\S]*?syncRail\(pickupRail\.current, columnTab\)/,
  );
});

test("closing a record after the tablet was turned returns its opener to its place", (t) => {
  const page = Object.assign(new EventTarget(), {
    innerWidth: 1024, innerHeight: 768, moved: [],
    scrollBy({ top, behavior }) { assert.equal(behavior, "instant"); this.moved.push(top); },
  });
  globalThis.window = page;
  t.after(() => delete globalThis.window);
  let top = 645;
  const opener = { isConnected: true, getBoundingClientRect: () => ({ top, height: 52 }) };
  const turn = (width, height) => { Object.assign(page, { innerWidth: width, innerHeight: height }); page.dispatchEvent(new Event("resize")); };

  let back = keepOpenerPlace(opener);
  top = 700;
  back();
  assert.deepEqual(page.moved, [], "without a turn the page is the browser's");

  top = 645;
  back = keepOpenerPlace(opener);
  turn(768, 1024);
  turn(1024, 768);
  top = 472;
  back();
  assert.deepEqual(page.moved.splice(0), [472 - 645]);

  top = 645;
  back = keepOpenerPlace(opener);
  page.dispatchEvent(new Event("resize"));
  top = 818;
  back();
  assert.deepEqual(page.moved.splice(0), [818 - 645], "a quick turn there and back reports itself once, at the old size");

  turn(768, 1024);
  top = 900;
  back = keepOpenerPlace(opener);
  turn(1024, 768);
  top = 2000;
  back();
  assert.deepEqual(page.moved, [2000 - 716], "a shorter window shows the whole control");
  assert.doesNotThrow(keepOpenerPlace(null));

  top = 645;
  back = keepOpenerPlace(opener);
  turn(768, 1024);
  top = 472;
  page.moved.length = 0;
  back(false);
  assert.deepEqual(page.moved, [], "Back and Forward keep the place they lead to");

  back = keepOpenerPlace(opener);
  Object.assign(page, { visualViewport: { scale: 2 }, innerWidth: 384, innerHeight: 512 });
  back();
  back = keepOpenerPlace(opener);
  Object.assign(page, { visualViewport: { scale: 1 }, innerWidth: 768, innerHeight: 1024 });
  back();
  assert.deepEqual(page.moved, [], "a pinch zoom, on closing or on opening, is no turn");

  const pinch = (scale, width, height) => { Object.assign(page, { visualViewport: { scale } }); turn(width, height); };
  top = 645;
  back = keepOpenerPlace(opener);
  pinch(2, 384, 512);
  pinch(1, 768, 1024);
  top = 472;
  back();
  assert.deepEqual(page.moved, [], "nor is a pinch zoom in and out again");

  top = 645;
  back = keepOpenerPlace(opener);
  pinch(2, 384, 512);
  pinch(1, 768, 1024);
  turn(1024, 768);
  top = 472;
  back();
  assert.deepEqual(page.moved, [472 - 645], "a turn after a pinch zoom still counts");
});

test("the pickups that open from a control keep its place", () => {
  const stage = read("../src/components/final-stage/final-stage.tsx");
  for (const source of [forms, stage]) {
    assert.match(source, /returnToPlace\.current \?\?= keepOpenerPlace\(opener\.current\);\s*try \{\s*dialog\.showModal\(\)/);
    assert.match(source, /useDialogHistoryDismiss\(dlg, \(\) => \{\s*pointerOpened\.current = true;\s*returnToPlace\.current\?\.\(false\);/);
    assert.match(source, /const resetScroll = \(\) => \{\s*returnToPlace\.current\?\.\(\);/);
  }
});
