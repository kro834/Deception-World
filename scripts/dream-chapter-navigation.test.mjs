import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { mountDreamChapterNavigation } from "../src/lib/dream-chapter-navigation.js";

function setup(hash = "#cases", router, beforeMount) {
  const rootListeners = new Map();
  const historyListeners = new Map();
  const frames = new Map();
  let frameId = 0;
  let focus = 0;
  const landings = [];
  const chapters = Array.from({ length: 7 }, (_, no) => ({
    id: `dream-case-${no}`,
    dataset: { caseNo: String(no) },
    open: false,
    getBoundingClientRect: () => ({ top: 1100, bottom: 1400 }),
    closest() {
      return this;
    },
    matches: (selector) => selector === "details",
    querySelector: () => ({
      focus: (options) => {
        assert.deepEqual(options, { preventScroll: true });
        focus++;
      },
    }),
  }));
  const chronicle = { ...chapters[3], id: "dream-chronicle-case-3", dataset: {}, open: false };
  const note = { closest: () => null, matches: () => false, focus: () => focus++ };
  const targets = Object.fromEntries(chapters.map((chapter, no) => [`dream-case-${no}`, chapter]));
  targets["dream-case-0-paragraph-1"] = {
    matches: (selector) => selector === "[data-dream-reading-paragraph]",
    closest: () => chapters[0],
  };
  targets["dream-case-2-paragraph-3"] = {
    matches: (selector) => selector === "[data-dream-reading-paragraph]",
    closest: () => chapters[2],
  };
  targets["dream-chronicle-case-3"] = chronicle;
  targets["dream-case-note-3"] = note;
  targets["dream-case-note-5"] = { ...note };
  targets["dream-chronicle-case-5"] = { ...chronicle, id: "dream-chronicle-case-5" };
  targets["dream-chapter-index"] = note;
  targets["dream-chronicle-event-25"] = {
    closest: () => chronicle,
    matches: (selector) => selector === ".dream-chronicle-item",
    focus: () => focus++,
  };
  for (const [id, target] of Object.entries(targets)) {
    target.id = id;
    target.scrollIntoView = (options) => {
      assert.deepEqual(options, { block: "start", behavior: "instant" });
      assert.ok(target.closest("details")?.open, "open before aligning the destination");
      landings.push(id);
    };
  }
  const root = {
    ownerDocument: { getElementById: () => ({ hidden: true }) },
    querySelector: (selector) => targets[selector.slice(1)],
    contains: (target) => Object.values(targets).includes(target) || target?.isLink,
    querySelectorAll: (selector) => {
      const folds = selector.includes("dream-chronicle") ? [...chapters, chronicle] : chapters;
      return folds.filter((chapter) => chapter.open);
    },
    addEventListener: (name, listener, capture) => {
      assert.equal(capture, true);
      rootListeners.set(name, listener);
    },
    removeEventListener: (name) => rootListeners.delete(name),
  };
  const environment = {
    location: { hash },
    innerHeight: 740,
    addEventListener: (name, listener) => historyListeners.set(name, listener),
    removeEventListener: (name) => historyListeners.delete(name),
    requestAnimationFrame: (callback) => {
      frames.set(++frameId, callback);
      return frameId;
    },
    cancelAnimationFrame: (id) => frames.delete(id),
  };
  let latest;
  const visits = [];
  beforeMount?.(environment);
  const cleanup = mountDreamChapterNavigation(
    root,
    (value, landed) => {
      latest = value;
      if (landed) visits.push(value.current);
    },
    environment,
    router,
  );
  const click = (href, options = {}) =>
    rootListeners.get("click")({
      button: 0,
      detail: 1,
      target: {
        closest: () => ({
          isLink: true,
          target: options.target ?? "",
          hasAttribute: () => false,
          getAttribute: () => href,
          closest: () => null,
        }),
      },
      preventDefault: () => assert.fail("native navigation must retain history and scroll"),
      ...options,
    });
  return {
    root,
    chapters,
    visits,
    targets,
    landings,
    chronicle,
    environment,
    rootListeners,
    historyListeners,
    cleanup,
    click,
    state: () => latest,
    focus: () => focus,
    flush: () => {
      [...frames.values()].forEach((callback) => callback());
      frames.clear();
    },
    frames,
  };
}

test("the initial chronicle link yields to a reader who scrolled before hydration", () => {
  const event = "#dream-chronicle-event-25";
  const h = setup(event, undefined, (environment) => {
    environment.history = { state: { __TSR_key: "reading-before-hydration" } };
    environment.location.href = "/dream-chapter" + event;
    environment.__dwTakeInitialHashScroll = () => environment.location.href;
  });
  h.flush();
  assert.equal(h.chronicle.open, true);
  assert.equal(h.focus(), 0, "the page must not take keyboard focus");
  assert.deepEqual(h.landings, [], "the page must not jump back to the initial hash");
  visit(h, "#chronicle", "other");
  visit(h, event, "reading-before-hydration");
  h.flush();
  assert.equal(h.focus(), 1, "only the first render is suppressed");
  assert.deepEqual(h.landings, [event.slice(1)]);
  h.cleanup();
});

test("reselecting the current chapter is a visit but toggling another fold is not", () => {
  const h = setup("#dream-case-6");
  assert.deepEqual(h.visits, ["6"]);
  h.chapters[2].open = true;
  h.rootListeners.get("toggle")({ target: { matches: () => true } });
  assert.deepEqual(h.visits, ["6"]);
  h.click("#dream-case-6");
  assert.deepEqual(h.visits, ["6", "6"]);
  h.click("#dream-case-0");
  assert.deepEqual(h.visits, ["6", "6", "0"]);
  h.cleanup();
});

function routedReader({ lateNative = false, restoreScroll } = {}) {
  let history;
  const listeners = new Map();
  const router = {
    history: {
      subscribe(listener) {
        history = listener;
        return () => { history = undefined; };
      },
    },
    subscribe(name, listener) {
      listeners.set(name, listener);
      return () => listeners.delete(name);
    },
  };
  const h = setup("#dream-case-2", router);
  visit(h, "#dream-case-2", "start");
  const route = (hash, key, action = "PUSH", pathname = "/dream-chapter", index = 0, state = {}) => {
    const location = (hash, key) => ({
      pathname, hash: decodeURI(hash.slice(1)), href: pathname + hash, state: { __TSR_key: key },
    });
    const fromLocation = location(h.environment.location.hash, h.environment.navigation.currentEntry.key);
    const toLocation = location(hash, key);
    Object.assign(toLocation.state, state);
    h.environment.history = { state: toLocation.state };
    if (action) history?.({ action: { type: action, index }, location: { ...toLocation, hash } });
    listeners.get("onBeforeNavigate")?.({ fromLocation, toLocation });
    const traversal = action === "BACK" || action === "FORWARD" || action === "GO";
    if (traversal) restoreScroll?.(hash);
    // Reading window.location.href and .hash in popstate must describe the same entry.
    h.environment.location.href = toLocation.href;
    if (traversal && !lateNative) visit(h, hash, key);
    else {
      h.environment.location.hash = hash;
      h.environment.navigation.currentEntry.key = key;
    }
    listeners.get("onResolved")?.({ fromLocation, toLocation });
    if (traversal && lateNative) visit(h, hash, key);
  };
  return {
    ...h,
    route,
    cleanup() {
      h.cleanup();
      assert.equal(history, undefined);
      assert.equal(listeners.size, 0);
    },
  };
}

const scene = "#dream-case-0-paragraph-1";

test("a paragraph lands on full-size paper even after closing and reselecting its own hash", () => {
  const h = routedReader();
  const target = h.targets[scene.slice(1)];
  const fold = h.chapters[0];
  const finished = [];
  const paper = {
    getAnimations() {
      assert.equal(fold.open, true);
      return ["ring-expand-child", "dream-case-open", "ring-dream-rise"].map((animationName) => ({
        animationName,
        playState: "running",
        finish: () => finished.push(animationName),
      }));
    },
  };
  target.closest = (selector) => selector === ".dream-story-case-body" ? paper : fold;
  h.route(scene, "hit");
  assert.deepEqual(finished, ["ring-expand-child", "dream-case-open"]);
  fold.open = false;
  h.rootListeners.get("toggle")({ target: { matches: () => true } });
  assert.equal(fold.open, false);
  h.route(scene, "hit", null);
  assert.deepEqual(finished, ["ring-expand-child", "dream-case-open", "ring-expand-child", "dream-case-open"]);
  fold.open = false;
  h.route("#dream-case-0", "title");
  assert.equal(finished.length, 4, "a chapter title keeps its own opening motion");
  h.cleanup();
});

test("only actual Dream chapter and paragraph hits reveal a case, even on a same-URL revisit", () => {
  const h = routedReader();
  h.route(scene, "wrong-page", "PUSH", "/world");
  h.route("#dream-case-0-paragraph-2", "absent");
  h.route("#dream-case-note-3", "note");
  assert.equal(h.chapters[0].open, false);
  h.route(scene, "hit");
  assert.equal(h.chapters[0].open, true);
  assert.equal(h.chapters[2].open, true);
  h.chapters[0].open = false;
  h.rootListeners.get("toggle")({ target: { matches: () => true } });
  assert.equal(h.chapters[0].open, false, "manual close is respected");
  h.route(scene, "hit", "GO");
  assert.equal(h.chapters[0].open, false, "a history notification is not a repeated search");
  h.route(scene, "hit", null);
  assert.equal(h.chapters[0].open, true);
  h.chapters[0].open = false;
  h.route("#dream-case-0", "title");
  assert.equal(h.chapters[0].open, true, "a chapter title hit opens the actual case");
  assert.equal(h.frames.size, 0, "focus and scrolling remain with the existing arrival");
  h.cleanup();
});

test("removing the guide does not reopen a manually closed search hit", () => {
  const h = routedReader();
  h.route(scene, "hit");
  h.chapters[0].open = false;
  h.rootListeners.get("toggle")({ target: { matches: () => true } });
  h.route(scene, "replaced", "REPLACE");
  h.historyListeners.get("hashchange")();
  assert.equal(h.chapters[0].open, false);
  assert.equal(h.frames.size, 0);
  h.route("#dream-case-1", "changed", "REPLACE");
  assert.equal(h.chapters[1].open, true);
  h.cleanup();
});

test("a result in an already open case updates the index even without a toggle", () => {
  const h = routedReader();
  h.chapters[0].open = true;
  h.rootListeners.get("toggle")({ target: { matches: () => true } });
  assert.equal(h.state().current, "2");
  h.route(scene, "hit");
  assert.deepEqual(h.state(), { current: "0", open: ["0", "2"] });
  h.cleanup();
});

test("a native keyboard link after a search retains its own Back opener and Forward target", () => {
  const h = routedReader();
  h.route(scene, "hit");
  const next = followCrossLink(h, "#dream-case-1", "next", ".dream-reader-pagination");
  h.route(scene, "hit", "BACK");
  h.flush();
  assert.equal(next.focused, 1);
  h.chapters[0].open = false;
  h.rootListeners.get("toggle")({ target: { matches: () => true } });
  h.historyListeners.get("hashchange")();
  assert.equal(h.chapters[0].open, false, "a late hashchange is not an explicit selection");
  h.route("#dream-case-1", "next", "FORWARD");
  h.flush();
  assert.deepEqual(h.landings, ["dream-case-1"]);
  h.cleanup();
});

function readingReturn(first = scene, options) {
  const h = routedReader(options);
  const chapter = h.chapters[2];
  const paragraph = h.targets["dream-case-2-paragraph-3"];
  h.chapters[0].getBoundingClientRect = () => ({ top: -1300, bottom: -100 });
  const moves = [];
  let top = 332;
  chapter.getBoundingClientRect = () => ({ top: top - 500, bottom: top + 550 });
  chapter.querySelectorAll = () => [paragraph];
  paragraph.getBoundingClientRect = () => ({ top, bottom: top + 145 });
  h.environment.scrollBy = ({ top: dy, behavior }) => {
    assert.equal(behavior, "instant");
    moves.push(dy);
    top -= dy;
  };
  h.route(first, "hit");
  return { ...h, moves, place: (y) => { top = y; }, top: () => top };
}

test("Back keeps the visible paragraph after an earlier search case expands, including repeat traversal", () => {
  const h = readingReturn();
  h.route("#dream-case-2", "start", "BACK");
  h.place(1773);
  h.flush();
  assert.equal(h.top(), 332);
  assert.deepEqual(h.state().open, ["0", "2"]);
  h.place(212);
  h.route(scene, "hit", "FORWARD");
  h.route("#dream-case-2", "start", "BACK");
  h.place(1773);
  h.flush();
  assert.equal(h.top(), 212, "a later Forward records the new reading position");
  assert.deepEqual(h.moves, [1441, 1561]);
  assert.equal(h.focus(), 0);
  h.cleanup();
});

// Back can put the right paragraph on screen while the old chapter still owns
// the Tab starting point. Rehome only that offscreen hit, never another control.
for (const [label, top, bottom, kind, shouldMove] of [
  ["above the sticky reader", -140, -10, "other-paragraph", true],
  ["below the viewport", 780, 910, "other-paragraph", true],
  ["still visible", 70, 140, "other-paragraph", false],
  ["a user-selected link", 780, 910, "other-link", false],
  ["in the same chapter", 780, 910, "same-paragraph", false],
]) {
  test(`Back to a passage with the previous focus ${label}`, () => {
    const h = readingReturn();
    const passage = h.targets["dream-case-2-paragraph-3"];
    let focused = false;
    passage.focus = (options) => {
      assert.deepEqual(options, { preventScroll: true });
      focused = true;
    };
    h.root.ownerDocument.activeElement = {
      closest: (selector) => selector === ".dream-story-case" ? h.chapters[kind === "same-paragraph" ? 2 : 0] : null,
      matches: (selector) => selector === "[data-dream-reading-paragraph]" && kind !== "other-link",
      getBoundingClientRect: () => ({ top, bottom }),
    };
    h.route("#dream-case-2", "start", "BACK");
    h.place(1773);
    h.flush();
    assert.equal(h.top(), 332);
    assert.equal(focused, shouldMove);
    h.cleanup();
  });
}

test("Forward also restores the search hit when Back changes the height of the chapter preview", () => {
  const h = readingReturn("#dream-case-0");
  const hit = h.chapters[0];
  let title = 126;
  hit.getBoundingClientRect = () => ({ top: title, bottom: title + 1500 });
  hit.querySelectorAll = () => [];
  h.place(2100);
  h.route("#dream-case-2", "start", "BACK");
  title = -2000;
  h.flush();
  assert.equal(h.top(), 332);
  h.root.ownerDocument.activeElement = {
    matches: (selector) => selector.includes(".dream-chronicle-item"),
  };
  h.route("#dream-case-0", "hit", "FORWARD");
  title = 157;
  h.environment.scrollBy = ({ top }) => { title -= top; };
  h.flush();
  assert.equal(title, 126);
  assert.equal(h.focus(), 1, "keyboard focus must not stay in the distant archive");
  h.cleanup();
});

function searchFromChronicle(origin, lateNative) {
  const h = routedReader({ lateNative });
  visit(h, origin, "chronicle");
  h.flush();
  h.landings.length = 0;
  h.chronicle.open = true;
  const current = h.targets["dream-chronicle-event-25"];
  let y = 144;
  const previous = {
    ...current,
    id: "dream-chronicle-event-24",
    closest: (selector) => selector === "details" ? h.chronicle : null,
    getBoundingClientRect: () => ({ top: y, bottom: y + 682 }),
  };
  h.targets[previous.id] = previous;
  h.chronicle.getBoundingClientRect = () => ({ top: y - 3100, bottom: y + 1400 });
  h.chronicle.querySelectorAll = (selector) => selector.includes(".dream-chronicle-item")
    ? [previous, current]
    : [];
  current.getBoundingClientRect = () => ({ top: y + 727, bottom: y + 1200 });
  for (const chapter of h.chapters)
    chapter.getBoundingClientRect = () => ({ top: -8700, bottom: -6000 });
  h.environment.scrollBy = ({ top, behavior }) => {
    assert.equal(behavior, "instant");
    y -= top;
  };
  h.route(scene, "hit");
  y = 1944; // Opening CASE 0 above the chronicle changed its document position.
  h.route(origin, "chronicle", "BACK");
  return { ...h, top: () => y, move: (top) => { y = top; } };
}

test("a new link focused between search Back and paint keeps the reader's place", () => {
  for (const lateNative of [false, true]) {
    const h = searchFromChronicle("#dream-chronicle-event-25", lateNative);
    const before = h.focus();
    const link = {
      tagName: "A",
      closest: (selector) => selector === ".dream-story-case" ? h.chapters[0] : null,
    };
    h.root.ownerDocument.activeElement = link;
    h.rootListeners.get("focusin")({ target: link });
    h.flush();
    assert.equal(h.focus(), before, "the article must not take focus away from the link");
    assert.equal(h.top(), 1944);
    assert.deepEqual(h.landings, []);
    h.cleanup();
  }
});

test("search Back restores the chronicle item being read, even after scrolling past the URL target", () => {
  for (const origin of ["#dream-chronicle-event-25", "#dream-chronicle-case-3", "#chronicle", ""]) {
    for (const lateNative of [false, true]) {
      const h = searchFromChronicle(origin, lateNative);
      h.flush();
      assert.equal(h.top(), 144, `return to the visible article from ${origin}`);
      assert.deepEqual(h.landings, [], "the URL fragment must not override the reading position");
      h.move(210);
      h.route(scene, "hit", "FORWARD");
      h.move(-583);
      h.route(origin, "chronicle", "BACK");
      h.flush();
      assert.equal(h.top(), 210, "Forward stores the new offset for the next Back");
      h.cleanup();
    }
  }
});

test("when two chronicle entries fit, restore the picked article or the one most in view", () => {
  for (const picked of [null, 24, 25, "link"]) {
    const h = routedReader();
    const origin = "#dream-chronicle-event-25";
    visit(h, origin, "archive");
    h.flush();
    h.environment.innerHeight = 900;
    const query = h.root.querySelector;
    h.root.querySelector = (selector) => selector === ".dream-chapter-nav"
      ? { getBoundingClientRect: () => ({ bottom: 106 }) }
      : query(selector);
    let offset = 0;
    let focused;
    const items = [24, 25].map((no, i) => {
      const item = {
        ...h.targets["dream-chronicle-event-25"],
        id: `dream-chronicle-event-${no}`,
        closest: (selector) => selector === ".dream-chronicle-item" ? item : h.chronicle,
        getBoundingClientRect: () => ({
          top: (i ? 495 : 142) + offset,
          bottom: (i ? 630 : 454) + offset,
        }),
        focus: () => { focused = no; },
      };
      h.targets[item.id] = item;
      return item;
    });
    h.chronicle.getBoundingClientRect = () => ({ top: offset - 5000, bottom: offset + 690 });
    h.chronicle.querySelectorAll = () => items;
    for (const chapter of h.chapters)
      chapter.getBoundingClientRect = () => ({ top: -9000, bottom: -5000 });
    h.root.ownerDocument.activeElement = picked === "link"
      ? { closest: () => items[1] }
      : items[(picked ?? 25) - 24];
    if (typeof picked === "number") h.click(origin, {
      target: { closest: (selector) => selector === ".dream-chronicle-item" ? items[picked - 24] : null },
    });
    h.route("#dream-case-0", "search");
    offset = 1417;
    h.root.ownerDocument.activeElement = h.chapters[0];
    h.environment.scrollBy = ({ top }) => { offset -= top; };
    h.route(origin, "archive", "BACK");
    h.flush();
    assert.equal(offset, 0);
    assert.equal(focused, picked === "link" ? 25 : picked ?? 24);
    h.cleanup();
  }
});

test("a pending chronicle return yields to input, folding, a new entry and unmount", () => {
  for (const interrupt of [
    (h) => h.historyListeners.get("wheel")(),
    (h) => h.rootListeners.get("keydown")(),
    (h) => h.rootListeners.get("pointerdown")(),
    (h) => { h.chronicle.open = false; },
    (h) => { h.environment.navigation.currentEntry.key = "unrelated"; },
    (h) => h.cleanup(),
  ]) {
    const h = searchFromChronicle("#dream-chronicle-event-25", true);
    interrupt(h);
    h.flush();
    assert.equal(h.top(), 1944);
    assert.deepEqual(h.landings, []);
    h.cleanup();
  }
});

test("Back returns to the filtered record, never a removed result or an offscreen chapter", () => {
  for (const replaced of [false, true]) {
    const h = routedReader();
    const origin = "#dream-record-explorer";
    visit(h, origin, "explorer");
    let y = 142;
    let focused = false;
    const result = {
      getAttribute: () => "#dream-chronicle-event-25",
      getBoundingClientRect: () => ({ top: y, bottom: y + 54 }),
      focus: (options) => {
        assert.deepEqual(options, { preventScroll: true });
        focused = true;
      },
    };
    const explorer = {
      id: origin.slice(1),
      getBoundingClientRect: () => ({ top: y - 900, bottom: y + 2100 }),
      // Two links share a row on wider screens. Return to the one in use.
      querySelectorAll: () => [
        { ...result, getAttribute: () => "#dream-chronicle-event-23", focus: () => assert.fail("wrong card") },
        result,
      ],
    };
    h.targets[explorer.id] = explorer;
    const queryAll = h.root.querySelectorAll;
    h.root.querySelectorAll = (selector) => selector.includes(origin) ? [explorer] : queryAll(selector);
    h.environment.scrollBy = ({ top }) => { y -= top; };
    h.root.ownerDocument.activeElement = result;
    h.route("#dream-case-0", "result");
    h.root.ownerDocument.activeElement = h.chapters[0];
    y += 1417;
    h.route(origin, "explorer", "BACK");
    if (replaced) result.getAttribute = () => "#dream-chronicle-event-26";
    h.flush();
    assert.equal(y, replaced ? 1559 : 142);
    assert.equal(focused, !replaced);
    h.cleanup();
  }
});

test("native notifications after router resolution preserve only the same pending Back correction", () => {
  for (const interrupt of ["none", "wheel", "new-entry"]) {
    const h = readingReturn(scene, { lateNative: true });
    h.route("#dream-case-2", "start", "BACK");
    h.place(1773);
    if (interrupt === "wheel") h.historyListeners.get("wheel")();
    if (interrupt === "new-entry") visit(h, "#dream-case-2", "unrelated");
    h.flush();
    assert.equal(h.top(), interrupt === "none" ? 332 : 1773, interrupt);
    h.cleanup();
  }
});

test("reading positions survive a later chapter, an earlier chapter and two Back steps", () => {
  const h = readingReturn("#dream-case-4");
  h.place(-3000);
  let headingTop = 126;
  const fourth = h.chapters[4];
  fourth.getBoundingClientRect = () => ({ top: headingTop, bottom: headingTop + 960 });
  fourth.querySelectorAll = () => [];
  h.route("#dream-case-0", "earlier");
  h.route("#dream-case-4", "hit", "BACK");
  headingTop += 1000;
  h.flush();
  assert.deepEqual(h.moves, [1000], "a visible heading is the fallback when no paragraph is visible");
  h.route("#dream-case-2", "start", "BACK");
  h.place(1332);
  h.flush();
  assert.equal(h.top(), 332);
  assert.deepEqual(h.state().open, ["0", "2", "4"]);
  h.cleanup();
});

test("a history jump restores only its exact source entry and route, even after a guide replace", () => {
  for (const [hash, key, expected] of [
    ["#dream-case-2", "start", 332],
    ["#dream-case-2", "other", 1332],
    ["#dream-case-1", "start", 1332],
  ]) {
    const h = readingReturn();
    h.place(-2000);
    h.route(scene, "guide-removed", "REPLACE");
    h.route("#dream-case-4", "later");
    h.route(hash, key, "GO", "/dream-chapter", -2);
    h.place(1332);
    h.flush();
    assert.equal(h.top(), expected);
    if (expected === 332) {
      h.place(215);
      h.route("#dream-case-4", "later", "GO", "/dream-chapter", 2);
      h.route(hash, key, "GO", "/dream-chapter", -2);
      h.place(1332);
      h.flush();
      assert.equal(h.top(), 215, "jumping forward remembers the latest reading position");
    }
    h.cleanup();
  }
});

test("closing the earlier case before Back retains its closed state and avoids a redundant scroll", () => {
  const h = readingReturn();
  h.chapters[0].open = false;
  h.rootListeners.get("toggle")({ target: { matches: () => true } });
  h.route("#dream-case-2", "start", "BACK");
  h.flush();
  assert.equal(h.chapters[0].open, false);
  assert.deepEqual(h.moves, []);
  h.cleanup();
});

test("paragraph correction yields to input, a closed fold, a different entry and unmount", () => {
  for (const cancel of [
    (h) => h.historyListeners.get("wheel")(),
    (h) => h.rootListeners.get("pointerdown")(),
    (h) => h.rootListeners.get("keydown")(),
    (h) => { h.chapters[2].open = false; },
    (h) => { h.environment.navigation.currentEntry.key = "another"; },
    (h) => { h.environment.location.href = "/dream-chapter?switched#dream-case-2"; },
    (h) => { delete h.targets["dream-case-2-paragraph-3"]; },
    (h) => h.cleanup(),
  ]) {
    const h = readingReturn();
    h.route("#dream-case-2", "start", "BACK");
    h.place(1773);
    cancel(h);
    h.flush();
    assert.deepEqual(h.moves, []);
    h.cleanup();
  }
});

test("initial, native click and history targets open one fold without closing others", () => {
  const h = setup("#dream-case-2");
  assert.deepEqual(h.state(), { current: "2", open: ["2"] });
  h.click("#dream-case-4");
  assert.equal(h.chapters[2].open, true);
  assert.equal(h.chapters[4].open, true);
  h.environment.location.hash = "#dream-chronicle-case-3";
  h.historyListeners.get("hashchange")();
  assert.equal(h.chronicle.open, true);
  assert.deepEqual(h.state(), { current: "3", open: ["2", "4"] });
  h.environment.location.hash = "#dream-case-note-3";
  h.historyListeners.get("popstate")();
  assert.equal(h.state().current, "3");
  h.environment.location.hash = "#cases";
  h.historyListeners.get("popstate")();
  assert.equal(h.state().current, null);
  h.cleanup();
});

test("an encoded chapter or paragraph resolves after traversing invalid fragments", () => {
  const chapter = "#dream-case-%32";
  const h = setup(chapter);
  assert.deepEqual(h.state(), { current: "2", open: ["2"] });

  h.chapters[2].open = false;
  for (const invalid of ["#dream-case-9", "#dream-case-%E0%A4%A", "#dream-case-%2532"]) {
    visit(h, invalid, invalid);
    assert.deepEqual(h.state(), { current: null, open: [] });
    assert.equal(h.frames.size, 0);
  }

  visit(h, chapter, "original-entry");
  assert.deepEqual(h.state(), { current: "2", open: ["2"] });
  assert.equal(h.environment.location.hash, chapter);

  h.chapters[2].open = false;
  visit(h, "#dream-case-2-paragraph-%33", "paragraph-entry");
  assert.deepEqual(h.state(), { current: "2", open: ["2"] });
  h.cleanup();
});

test("an encoded chronicle event opens and focuses the same target as its plain URL", () => {
  const h = setup("#dream%2Dchronicle-event-%32%35");
  h.flush();
  assert.equal(h.chronicle.open, true);
  assert.deepEqual(h.state(), { current: "3", open: [] });
  assert.deepEqual(h.landings, ["dream-chronicle-event-25"]);
  assert.equal(h.focus(), 1);
  h.cleanup();
});

test("a router navigation to an encoded chapter synchronizes the reader", () => {
  const h = routedReader();
  h.route("#dream-case-%33", "result");
  assert.deepEqual(h.state(), { current: "3", open: ["2", "3"] });
  h.cleanup();
});

test("a precise chronicle event opens its parent case and retains native fragment focus", () => {
  const h = setup("#dream-chronicle-event-25");
  assert.equal(h.chronicle.open, true);
  assert.deepEqual(h.state(), { current: "3", open: [] });
  h.click("#dream-chronicle-event-25", { detail: 0 });
  h.flush();
  assert.equal(h.focus(), 1);
  h.cleanup();
});

test("closing the URL chapter remains a native close and does not reopen it", () => {
  const h = setup("#dream-case-2");
  h.chapters[2].open = false;
  h.rootListeners.get("toggle")({ target: { matches: () => true } });
  assert.deepEqual(h.state(), { current: "2", open: [] });
  assert.equal(h.chapters[2].open, false);
  h.historyListeners.get("hashchange")();
  assert.equal(
    h.chapters[2].open,
    false,
    "late duplicate history events cannot undo a native close",
  );
  h.cleanup();
});

test("late native fragment focus is repaired without stealing the next keyboard action", () => {
  const h = setup();
  h.click("#dream-chronicle-case-3", { detail: 0 });
  h.environment.location.hash = "#dream-chronicle-case-3";
  h.flush();
  h.historyListeners.get("hashchange")();
  h.flush();
  assert.equal(h.focus(), 2, "the target receives focus after native fragment navigation settles");
  h.rootListeners.get("keydown")();
  h.historyListeners.get("hashchange")();
  h.flush();
  assert.equal(h.focus(), 2, "Tab/Space/Enter belongs to the reader, not a delayed focus callback");
  h.cleanup();
});

test("focusing the next link cancels the previous frame before Enter can be stolen", () => {
  const h = setup();
  h.click("#dream-case-note-3", { detail: 0 });
  h.environment.location.hash = "#dream-case-note-3";
  h.rootListeners.get("focusin")({ target: { tagName: "A" } });
  h.flush();
  h.historyListeners.get("hashchange")();
  h.flush();
  assert.equal(h.focus(), 0, "the new link keeps focus through the old hashchange");
  h.click("#dream-chronicle-case-3", { detail: 0 });
  assert.equal(h.chronicle.open, true);
  h.cleanup();
});

test("a delayed hashchange after a keyboard return does not undo the next native close", () => {
  const h = setup("#dream-chronicle-case-3");
  h.click("#dream-case-3", { detail: 0 });
  h.environment.location.hash = "#dream-case-3";
  h.flush();
  h.chapters[3].open = false;
  h.rootListeners.get("toggle")({ target: { matches: () => true } });
  h.historyListeners.get("popstate")();
  h.historyListeners.get("hashchange")();
  assert.equal(h.chapters[3].open, false);
  assert.deepEqual(h.state(), { current: "3", open: [] });
  h.environment.location.hash = "#dream-case-2";
  h.historyListeners.get("popstate")();
  assert.equal(h.chapters[2].open, true, "a genuinely new history target still opens");
  h.click("#dream-case-3", { detail: 0 });
  assert.equal(h.chapters[3].open, true, "an explicit revisit still opens the chapter");
  h.cleanup();
});

test("modified and new-tab clicks leave the current reader alone", () => {
  const h = setup();
  for (const options of [
    { ctrlKey: true },
    { metaKey: true },
    { altKey: true },
    { shiftKey: true },
    { button: 1 },
    { defaultPrevented: true },
    { target: "_blank" },
  ])
    h.click("#dream-case-4", options);
  h.click("#dream-case-9");
  h.click("#dream-case-%E0");
  assert.deepEqual(h.state(), { current: null, open: [] });
  assert.equal(h.chapters[4].open, false);
  h.cleanup();
});

test("keyboard links move focus without scrolling; cleanup cancels pending focus", () => {
  const h = setup();
  h.click("#dream-case-4", { detail: 0 });
  h.environment.location.hash = "#dream-case-4";
  h.historyListeners.get("hashchange")();
  h.flush();
  assert.equal(h.focus(), 1);
  h.click("#dream-case-3", { detail: 0 });
  h.click("#dream-case-4");
  h.flush();
  assert.equal(h.focus(), 1, "a later pointer jump cancels the earlier keyboard focus");
  h.click("#dream-case-3", { detail: 0 });
  h.environment.location.hash = "#cases";
  h.historyListeners.get("popstate")();
  h.flush();
  assert.equal(h.focus(), 1, "history owns focus after traversal");
  h.click("#dream-case-3", { detail: 0 });
  h.cleanup();
  assert.equal(h.frames.size, 0);
  assert.equal(h.rootListeners.size, 0);
  assert.equal(h.historyListeners.size, 0);
});

test("the chapter index receives keyboard focus, clears current location and cleans up", () => {
  const h = setup("#dream-case-2");
  h.click("#dream-chapter-index", { detail: 0 });
  assert.deepEqual(h.state(), { current: null, open: ["2"] });
  h.environment.location.hash = "#dream-chapter-index";
  h.historyListeners.get("hashchange")();
  h.flush();
  assert.equal(h.focus(), 1, "index focus is explicit rather than browser-dependent");
  h.click("#dream-chapter-index", { detail: 0 });
  h.cleanup();
  assert.equal(h.frames.size, 0);
  assert.equal(h.rootListeners.size, 0);
  assert.equal(h.historyListeners.size, 0);
});

test("cold event links and history restore a closed case before aligning and focusing it", () => {
  const event = "#dream-chronicle-event-25";
  const fold = "#dream-chronicle-case-3";
  const h = setup(event);
  h.flush();
  assert.deepEqual(h.landings, [event.slice(1)]);
  assert.equal(h.focus(), 1);
  for (const hash of [fold, event]) {
    h.chronicle.open = false;
    h.environment.location.hash = hash;
    h.historyListeners.get("popstate")();
    h.historyListeners.get("hashchange")();
    h.flush();
    assert.equal(h.landings.at(-1), hash.slice(1));
    assert.ok(h.chronicle.open);
  }
  assert.equal(h.landings.length, 3);
  assert.equal(h.focus(), 3);
  h.environment.location.hash = fold;
  h.historyListeners.get("popstate")();
  h.historyListeners.get("wheel")();
  h.flush();
  assert.equal(h.landings.length, 3, "a new reading gesture cancels a pending history landing");
  h.cleanup();
});

test("Back from a record returns focus to the search result, Forward to its case", () => {
  const origin = "#dream-record-explorer";
  const hash = "#dream-chronicle-event-25";
  const h = setup(origin);
  let returnedFocus = 0;
  let returnedScroll = 0;
  let resultTop = 1000;
  const link = {
    isLink: true,
    closest: (selector) => (selector === "details" ? null : link),
    matches: () => false,
    hasAttribute: () => false,
    getAttribute: () => hash,
    focus: () => returnedFocus++,
    getBoundingClientRect: () => ({ top: resultTop, bottom: resultTop + 44 }),
    scrollIntoView: () => returnedScroll++,
  };
  h.click(hash, { target: { closest: () => link }, detail: 0 });
  h.environment.location.hash = hash;
  h.historyListeners.get("hashchange")();
  h.flush();
  h.environment.location.hash = origin;
  h.historyListeners.get("popstate")();
  h.flush();
  assert.equal(returnedFocus, 1);
  assert.equal(returnedScroll, 1);
  h.chronicle.open = false;
  h.environment.location.hash = hash;
  h.historyListeners.get("popstate")();
  h.flush();
  assert.deepEqual(h.landings, [hash.slice(1)]);
  resultTop = 340;
  h.environment.location.hash = origin;
  h.historyListeners.get("popstate")();
  h.flush();
  assert.equal(returnedFocus, 2);
  assert.equal(returnedScroll, 1, "a visible result keeps its restored viewport position");
  h.cleanup();
});

const note5 = "#dream-case-note-5";
const chronicle5 = "#dream-chronicle-case-5";

function visit(h, hash, key) {
  h.environment.location.hash = hash;
  h.environment.navigation = { currentEntry: { key } };
  h.historyListeners.get("popstate")();
  h.historyListeners.get("hashchange")();
}

function followCrossLink(h, href, key, sourceClass = ".dream-reader-backlinks", detail = 0, startTop = 347) {
  const link = {
    isLink: true,
    focused: 0,
    top: startTop,
    closest: (selector) => (selector.split(", ").includes(sourceClass) ? link : null),
    matches: () => false,
    hasAttribute: () => false,
    getAttribute: () => href,
    getBoundingClientRect: () => ({ top: link.top, bottom: link.top + 44, height: 44 }),
    focus: (options) => {
      assert.deepEqual(options, { preventScroll: true });
      link.focused++;
    },
    scrollIntoView: () => assert.fail("Back must keep the restored reading position"),
  };
  h.click(href, { target: { closest: () => link }, detail });
  visit(h, href, key);
  h.flush();
  return link;
}

test("the programme opens the first case without the room and restores the reading link on Back", () => {
  const launcher = readFileSync(
    new URL("../src/components/dream-chapter/dream-reading-launcher.tsx", import.meta.url),
    "utf8",
  );
  const start = launcher.match(/<a className="([^"]*dream-reading-start[^"]*)" href="([^"]+)"/);
  assert.ok(start);
  assert.ok(start[1].split(" ").includes("dream-reader-related"));
  assert.equal(start[2], "#dream-case-0");

  const h = setup("#cases");
  visit(h, "#cases", "programme");
  const link = followCrossLink(h, start[2], "first", ".dream-reader-related");
  assert.equal(h.chapters[0].open, true);
  assert.equal(h.focus(), 1);
  visit(h, "#cases", "programme");
  h.flush();
  assert.equal(link.focused, 1);
  h.chapters[0].open = false;
  visit(h, start[2], "first");
  h.flush();
  assert.equal(h.chapters[0].open, true);
  assert.equal(h.focus(), 2);
  h.cleanup();
});

function mixedReturn({ lateNative, searches = 1, skip = false }) {
  const h = routedReader({ lateNative });
  const opener = followCrossLink(h, "#dream-case-3", "next", ".dream-reader-pagination");
  const before = h.focus();
  h.environment.scrollBy = ({ top, behavior }) => {
    assert.equal(behavior, "instant");
    opener.top -= top;
  };
  if (searches) {
    h.rootListeners.get("keydown")({ key: "k", ctrlKey: true });
    // CASE 3 is visible when search opens. A jump over the search leaves
    // its position queued for the next Forward to this same chapter.
    h.chapters[2].getBoundingClientRect = () => ({ top: -1000, bottom: 40 });
    h.chapters[2].querySelectorAll = () => [];
    h.chapters[3].getBoundingClientRect = () => ({ top: 126, bottom: 1000 });
    h.chapters[3].querySelectorAll = () => [];
    h.route("#dream-case-0", "earlier");
    opener.top += 1468;
    if (searches === 2) {
      h.route("#dream-case-4", "later");
      h.route("#dream-case-0", "earlier", "BACK");
      h.flush();
    }
    if (!skip) {
      h.route("#dream-case-3", "next", "BACK");
      h.flush();
    }
    assert.equal(h.focus(), before, "search traversal does not assign chapter-link focus");
    assert.equal(opener.focused, 0);
  }
  h.route("#dream-case-2", "start", skip ? "GO" : "BACK", "/dream-chapter", skip ? -2 : -1);
  return { h, opener, before };
}

function checkReturnAndForward(options) {
  const { h, opener, before } = mixedReturn(options);
  h.flush();
  assert.equal(opener.top, 347);
  assert.equal(opener.focused, 1);
  h.route("#dream-case-3", "next", "FORWARD");
  h.flush();
  assert.equal(h.focus(), before + 1);
  assert.deepEqual(h.landings, ["dream-case-3"]);
  h.cleanup();
}

test("keyboard opener and Forward destination survive zero, one or two searches", () => {
  for (const lateNative of [false, true]) {
    for (const searches of [0, 1, 2]) checkReturnAndForward({ lateNative, searches });
  }
});

test("Forward after skipping a search aligns the new chapter even with a pending reading position", () => {
  for (const lateNative of [false, true]) checkReturnAndForward({ lateNative, skip: true });
});

test("new reading input cancels an opener return after an intervening search", () => {
  for (const input of ["wheel", "pointerdown", "keydown"]) {
    const { h, opener } = mixedReturn({ lateNative: true });
    assert.equal(h.frames.size, 1);
    (h.historyListeners.get(input) ?? h.rootListeners.get(input))();
    h.flush();
    assert.equal(opener.top, 1815);
    assert.equal(opener.focused, 0);
    h.cleanup();
  }
});

test("keyboard chapter history returns to the index and pagination openers", () => {
  const index = "#dream-chapter-index";
  const case4 = "#dream-case-4";
  const case5 = "#dream-case-5";
  const h = setup(index);
  visit(h, index, "index");
  const indexLink = followCrossLink(h, case4, "case4", ".dream-reader-index");
  const nextLink = followCrossLink(h, case5, "case5", ".dream-reader-pagination");

  visit(h, case4, "case4");
  h.flush();
  assert.equal(nextLink.focused, 1);
  visit(h, index, "index");
  h.flush();
  assert.equal(indexLink.focused, 1);

  const beforeForward = h.focus();
  visit(h, case4, "case4");
  h.flush();
  visit(h, case5, "case5");
  h.flush();
  assert.equal(h.focus(), beforeForward + 2);
  assert.deepEqual(h.landings, [case4.slice(1), case5.slice(1)]);
  h.cleanup();
});

test("a chapter opened from the stage or timeline returns to the same keyboard control", () => {
  for (const [hash, source] of [
    ["#dream-chapter-stage", ".dream-chapter-stage-enter"],
    ["#dream-chrono-bridge", ".dream-chrono-bridge-primary"],
  ]) {
    const h = setup(hash);
    visit(h, hash, "preview");
    const link = followCrossLink(h, "#dream-case-5", "chapter", source);
    visit(h, hash, "preview");
    h.flush();
    assert.equal(link.focused, 1, source);
    visit(h, "#dream-case-5", "chapter");
    h.flush();
    assert.deepEqual(h.landings, ["dream-case-5"]);
    h.cleanup();
  }
});

test("touch chapter history does not assign keyboard-only focus", () => {
  const index = "#dream-chapter-index";
  const case4 = "#dream-case-4";
  const h = setup(index);
  visit(h, index, "index");
  const indexLink = followCrossLink(h, case4, "case4", ".dream-reader-index", 1);
  visit(h, index, "index");
  h.flush();
  visit(h, case4, "case4");
  h.flush();
  assert.equal(indexLink.focused, 0);
  assert.equal(h.focus(), 0);
  assert.deepEqual(h.landings, []);
  h.cleanup();
});

test("a tapped previous chapter keeps the opener on Back and the last reading position on Forward", () => {
  for (const [readFurther, lateNative] of [[false, false], [false, true], [true, false], [true, true]]) {
    const initial = readFurther ? 214 : 126;
    let top = initial;
    const h = routedReader({
      lateNative,
      // The router can restore the other chapter even before our capturing
      // window listener. Both native entries can have the same router index.
      restoreScroll(hash) {
        if (hash === "#dream-case-3") {
          top = -23132;
          link.top -= 140;
        } else top = initial - 140;
      },
    });
    visit(h, "#dream-case-3", "first");
    const link = followCrossLink(h, "#dream-case-2", "second", ".dream-reader-pagination", 1);
    const chapter = h.chapters[2];
    const paragraph = h.targets["dream-case-2-paragraph-3"];
    chapter.getBoundingClientRect = () => ({ top: readFurther ? top - 1500 : top, bottom: top + 900 });
    chapter.querySelectorAll = () => readFurther ? [paragraph] : [];
    paragraph.getBoundingClientRect = () => ({ top, bottom: top + 420 });
    h.environment.scrollBy = (options) => {
      assert.equal(options.behavior, "instant");
      if (h.environment.location.hash === "#dream-case-3") link.top -= options.top;
      else top -= options.top;
    };
    h.route("#dream-case-3", "first", "GO");
    h.flush();
    assert.equal(link.top, 347, "WebKit: Back should not move a visible tapped link");
    h.route("#dream-case-2", "second", "GO");
    h.flush();
    assert.equal(top, initial, "Chrome: Forward preserves the heading or paragraph");
    assert.equal(link.focused, 0);
    assert.equal(h.focus(), 0);
    h.cleanup();
  }
});

test("a chapter button's hover animation is not a change of reading position", () => {
  const h = setup("#dream-case-6");
  visit(h, "#dream-case-6", "six");
  const link = followCrossLink(h, "#dream-case-5", "five", ".dream-reader-pagination", 1);
  const row = { getBoundingClientRect: () => ({ top: link.top }) };
  link.closest = (selector) => selector === ".dream-reader-pagination" ? row : null;
  link.getBoundingClientRect = () => ({ top: link.top - 4, bottom: link.top + 40, height: 44 });
  link.top += 140;
  h.environment.scrollBy = ({ top }) => { link.top -= top; };
  visit(h, "#dream-case-6", "six");
  h.flush();
  assert.equal(link.top, 347, "retain the row's place while the button lifts on hover");
  h.cleanup();
});

test("Case 5 reciprocal links restore the exact opener on each Back and the destination on Forward", () => {
  const h = setup(note5);
  visit(h, note5, "first-note");
  const eventsLink = followCrossLink(h, chronicle5, "chronicle");
  const noteLink = followCrossLink(h, note5, "second-note");

  visit(h, chronicle5, "chronicle");
  h.flush();
  assert.equal(noteLink.focused, 1);
  visit(h, note5, "first-note");
  h.flush();
  assert.equal(eventsLink.focused, 1);
  assert.deepEqual(h.landings, []);

  visit(h, chronicle5, "chronicle");
  h.flush();
  assert.deepEqual(h.landings, [chronicle5.slice(1)]);
  const focusBeforeForward = h.focus();
  visit(h, note5, "second-note");
  h.flush();
  assert.equal(h.focus(), focusBeforeForward + 1, "Forward focuses the destination note");
  assert.equal(eventsLink.focused, 1, "a later visit to the same hash is a distinct entry");
  h.cleanup();
});

test("Back puts the synopsis link back at its reading position if native scrolling leaves it offscreen", () => {
  const h = setup(note5);
  visit(h, note5, "note");
  const link = followCrossLink(h, chronicle5, "chronicle");
  h.environment.scrollBy = (options) => {
    assert.deepEqual(options, { top: -13234, behavior: "instant" });
    link.top -= options.top;
  };
  link.top = -12887;
  visit(h, note5, "note");
  h.flush();
  assert.equal(link.top, 347);
  assert.equal(link.focused, 1);
  h.cleanup();
});

test("Back keeps the entire opener between the Dream navigation bar and the bottom edge", () => {
  for (const [departure, restored, expected] of [
    [347, 20, 347], // Entirely behind the fixed bar.
    [347, 98, 347],
    [347, 835, 347], // Nine pixels showing.
    [347, 203, 203], // The browser restored a different but fully usable position.
    [90, 90, 111], // Leave five pixels for the focus outline on either edge.
    [835, 850, 795],
  ]) {
    const h = setup(note5);
    h.environment.innerHeight = 844;
    const query = h.root.querySelector;
    h.root.querySelector = (selector) => selector === ".dream-chapter-nav"
      ? { getBoundingClientRect: () => ({ bottom: 106 }) }
      : query(selector);
    visit(h, note5, "note");
    const link = followCrossLink(h, chronicle5, "chronicle", ".dream-reader-backlinks", 0, departure);
    h.environment.scrollBy = ({ top, behavior }) => {
      assert.equal(behavior, "instant");
      link.top -= top;
    };
    link.top = restored;
    visit(h, note5, "note");
    h.flush();
    assert.equal(link.top, expected, `Back from ${departure} via ${restored}`);
    assert.equal(link.focused, 1);
    h.cleanup();
  }
});

test("jumping between two visits to the same synopsis keeps Back and Forward in history order", () => {
  const h = setup(note5);
  visit(h, note5, "first-note");
  const eventsLink = followCrossLink(h, chronicle5, "chronicle");
  const noteLink = followCrossLink(h, note5, "second-note");

  visit(h, note5, "first-note");
  h.flush();
  assert.equal(eventsLink.focused, 1);
  visit(h, chronicle5, "chronicle");
  h.flush();
  assert.deepEqual(h.landings, [chronicle5.slice(1)]);
  assert.equal(noteLink.focused, 0, "Forward to the chronicle cannot restore its outgoing link");

  visit(h, note5, "first-note");
  h.flush();
  assert.equal(eventsLink.focused, 2);
  const focusBeforeSkip = h.focus();
  visit(h, note5, "second-note");
  h.flush();
  assert.equal(h.focus(), focusBeforeSkip + 1, "Forward two entries focuses the second visit");
  assert.equal(eventsLink.focused, 2);
  h.cleanup();
});

test("a missing or repurposed opener never aligns the old chronicle on Back", () => {
  for (const changeLink of [
    (link) => {
      link.isLink = false;
    },
    (link) => {
      link.getAttribute = () => "#dream-case-1";
    },
  ]) {
    const h = setup(chronicle5);
    visit(h, chronicle5, "chronicle");
    const link = followCrossLink(h, note5, "note");
    visit(h, chronicle5, "chronicle");
    changeLink(link); // React can update the source after popstate and before the focus frame.
    h.flush();
    assert.equal(link.focused, 0);
    assert.deepEqual(h.landings, []);
    h.cleanup();
  }
});

test("a new reading gesture cancels the pending return to a synopsis cross-link", () => {
  for (const gesture of ["keydown", "pointerdown", "focusin", "wheel"]) {
    const h = setup("#dream-case-5");
    const link = followCrossLink(h, note5, "note", ".dream-reader-related");
    visit(h, "#dream-case-5", "chapter");
    const listener = h.rootListeners.get(gesture) ?? h.historyListeners.get(gesture);
    listener({ target: { tagName: "A" } });
    h.historyListeners.get("hashchange")();
    h.flush();
    assert.equal(link.focused, 0, gesture);
    assert.deepEqual(h.landings, []);
    h.cleanup();
  }
});

test("a Dream dialog's own history entry preserves the reader's manually closed case", () => {
  for (const lateNative of [false, true]) {
    const h = routedReader({ lateNative });
    const hash = "#dream-case-2";
    const dialog = { dreamDialogEntry: "room" };
    h.chapters[2].open = false;
    h.rootListeners.get("toggle")({ target: { matches: () => true } });
    for (const action of ["PUSH", "FORWARD"]) {
      h.route(hash, "copy", action, "/dream-chapter", 0, dialog);
      assert.equal(h.chapters[2].open, false, action);
      h.route(hash, "start", "BACK");
      assert.equal(h.chapters[2].open, false, "Back only closes the room");
    }
    h.route(hash, "result");
    assert.equal(h.chapters[2].open, true, "real search still opens the case");
    h.cleanup();
  }
});

test("an exact chronicle link measures the full list, including a repeated visit after closing", () => {
  const h = setup();
  const hash = "#dream-chronicle-event-25";
  const target = h.targets[hash.slice(1)];
  const finished = [];
  const list = {
    getAnimations() {
      assert.ok(h.chronicle.open, "the list must be open before we can measure it");
      return ["ring-expand-child", "ts-archive-spine"].map(animationName => ({
        animationName,
        playState: "running",
        finish: () => finished.push(animationName),
      }));
    },
  };
  target.closest = selector => selector === ".dream-chronicle-list" ? list : h.chronicle;
  h.click("#dream-chronicle-case-3");
  assert.deepEqual(finished, [], "a chapter heading still animates normally");
  for (const detail of [0, 1]) {
    h.chronicle.open = false;
    h.click(hash, { detail });
    assert.deepEqual(finished.splice(0), ["ring-expand-child"], "settle only the scale before native scroll");
    h.flush();
    h.environment.location.hash = hash;
  }
  h.cleanup();
});

test("keyboard Forward restores the paragraph past a percent-encoded chapter heading", () => {
  for (const hash of ["#dream-case-2", "#dream-case-%32"]) {
    const h = routedReader();
    visit(h, "#dream-case-3", "first");
    const chapter = h.chapters[2];
    const paragraph = h.targets["dream-case-2-paragraph-3"];
    let top = 214;
    let focused = 0;
    const summary = chapter.querySelector("summary");
    summary.getBoundingClientRect = () => ({ top: -300, bottom: -250 });
    chapter.querySelector = () => summary;
    chapter.getBoundingClientRect = () => ({ top: -1000, bottom: 1200 });
    chapter.querySelectorAll = () => [paragraph];
    paragraph.getBoundingClientRect = () => ({ top, bottom: top + 420 });
    paragraph.focus = (options) => {
      assert.deepEqual(options, { preventScroll: true });
      focused++;
    };
    h.environment.scrollBy = (options) => { top -= options.top; };
    const opener = followCrossLink(h, hash, "second", ".dream-reader-pagination", 0);
    h.route("#dream-case-3", "first", "BACK");
    h.flush();
    assert.equal(opener.focused, 1);
    top = 1200;
    h.route(hash, "second", "FORWARD");
    h.flush();
    assert.equal(top, 214, hash);
    assert.equal(focused, 1, hash);
    h.cleanup();
  }
});

test("a pagination opener restored by Back is not a new keyboard reading position", () => {
  for (const [lateNative, reading] of [
    [false, "none"], [true, "none"], [false, "wheel"], [true, "wheel"],
    [false, "offscreen"], [true, "offscreen"],
  ]) {
    const h = routedReader({ lateNative });
    const index = "#dream-chapter-index";
    const case4 = "#dream-case-4";
    const case5 = "#dream-case-5";
    h.chapters[2].open = false;
    visit(h, index, "index");
    const indexLink = followCrossLink(h, case4, "case4", ".dream-reader-index");
    const nextLink = followCrossLink(h, case5, "case5", ".dream-reader-pagination");
    const fourth = h.chapters[4];
    const fifth = h.chapters[5];
    let top = -1600;
    const summary = fourth.querySelector("summary");
    summary.getBoundingClientRect = () => ({ top: -250, bottom: -200 });
    fourth.querySelector = () => summary;
    fourth.getBoundingClientRect = () => ({ top: top - 500, bottom: top + 900 });
    fifth.getBoundingClientRect = () => ({ top: 110, bottom: 1000 });
    fifth.querySelectorAll = () => [];
    let paragraphFocus = 0;
    const paragraph = {
      id: "dream-case-4-paragraph-1",
      matches: (selector) => selector === "[data-dream-reading-paragraph]",
      closest: () => fourth,
      getBoundingClientRect: () => ({ top, bottom: top + 170 }),
      focus: () => paragraphFocus++,
    };
    h.targets[paragraph.id] = paragraph;
    fourth.querySelectorAll = () => [paragraph];
    h.environment.scrollBy = ({ top: dy }) => { top -= dy; };
    h.route(case4, "case4", "BACK");
    h.flush();
    assert.equal(nextLink.focused, 1);
    h.root.ownerDocument.activeElement = nextLink;
    top = 224;
    fifth.getBoundingClientRect = () => ({ top: 800, bottom: 2000 });
    if (reading === "wheel") h.historyListeners.get("wheel")();
    if (reading === "offscreen") nextLink.top = -100;
    h.route(index, "index", "BACK");
    h.flush();
    assert.equal(indexLink.focused, 1);
    h.root.ownerDocument.activeElement = indexLink;
    h.route(case4, "case4", "FORWARD");
    h.flush();
    assert.equal(paragraphFocus, reading === "none" ? 0 : 1,
      "only a new reading position receives paragraph focus");
    if (reading === "none") assert.equal(h.landings.at(-1), case4.slice(1),
      "Forward returns to the chapter heading after the restored opener");
    h.route(case5, "case5", "FORWARD");
    h.flush();
    assert.equal(h.landings.at(-1), case5.slice(1));
    h.cleanup();
  }
});
