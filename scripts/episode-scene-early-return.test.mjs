import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";
import {
  EARLY_EPISODE_SCENE_LINK_SCRIPT,
  EPISODE_SCENE_NATIVE_KEY,
  releaseEpisodeSceneEarlyLink,
  restoreEpisodeSceneEarlyOpen,
  takeEpisodeSceneEarlyOpen,
} from "../src/lib/episode-scene-early-link.js";
import {
  claimEpisodeSceneDocumentVisit,
  readEpisodeSceneDocumentVisit,
} from "../src/lib/episode-scene-early-return.ts";

const origin = "https://deception.invalid/world/ep/06";
const dossier = "https://deception.invalid/characters/dante#character-section-04";
const hash = "ep-scene-09";
const now = 1000;
const pending = (patch = {}) =>
  JSON.stringify({
    source: `${origin}#${hash}`,
    destination: dossier,
    hash,
    created: now,
    ...patch,
  });

test("the shipped head-independent script records only plain native scene links", () => {
  const callbacks = new Map();
  const storage = new Map();
  class NativeHistory {
    state = null;
    replaceState(state) {
      this.state = state;
    }
  }
  const environment = {
    history: new NativeHistory(),
    scrollY: 3151,
    History: NativeHistory,
    performance: { getEntriesByType: () => [{ type: "navigate" }] },
    location: { href: `${origin}#${hash}` },
    document: { hidden: false },
    Date: { now: () => now },
    sessionStorage: { setItem: (key, value) => storage.set(key, value) },
    addEventListener: (type, listener) => callbacks.set(type, listener),
    removeEventListener: (type, listener) => {
      assert.equal(callbacks.get(type), listener);
      callbacks.delete(type);
    },
  };
  const references = {
    open: true,
    previousElementSibling: { id: hash },
    getAttribute: () => hash,
    closest: () => ({}),
  };
  const link = {
    href: dossier,
    target: "",
    closest: () => references,
    hasAttribute: () => false,
  };
  const click = (patch = {}) =>
    callbacks.get("click")({
      isTrusted: true,
      button: 0,
      target: { closest: () => link },
      preventDefault: () => assert.fail("plain navigation belongs to the browser"),
      ...patch,
    });
  runInNewContext(EARLY_EPISODE_SCENE_LINK_SCRIPT, { window: environment, URL });
  for (const patch of [
    { defaultPrevented: true },
    { isTrusted: false },
    { button: 1 },
    { ctrlKey: true },
    { metaKey: true },
    { shiftKey: true },
    { altKey: true },
  ])
    click(patch);
  link.target = "_blank";
  click();
  link.target = "";
  link.href = "https://other.invalid/characters/dante#character-section-04";
  click();
  link.href = dossier;
  assert.equal(storage.size, 0);
  assert.equal(environment.history.state, null);
  click();
  assert.equal(storage.get(EPISODE_SCENE_NATIVE_KEY), pending());
  assert.equal(environment.history.state.episodeSceneEarlyOpen.hash, hash);
  assert.equal(environment.history.state.episodeSceneEarlyOpen.scrollY, 3151);
  releaseEpisodeSceneEarlyLink(environment);
  assert.equal(callbacks.size, 0);

  // An unhydrated entry can be restored by a new document and then assigned
  // a fresh router key. The in-document copy still carries only its own panel.
  environment.performance.getEntriesByType = () => [{ type: "back_forward" }];
  runInNewContext(EARLY_EPISODE_SCENE_LINK_SCRIPT, { window: environment, URL });
  environment.history.state = { __TSR_key: "new-router-key" };
  assert.equal(takeEpisodeSceneEarlyOpen(environment), hash);
  assert.equal(takeEpisodeSceneEarlyOpen(environment), undefined);
  releaseEpisodeSceneEarlyLink(environment);
});

test("cold Back to an unfragmented episode opens the story before its panel and restores the offset", () => {
  const writes = [];
  const fold = {
    get open() { return writes.includes("story"); },
    set open(value) { if (value) writes.push("story"); },
  };
  class Details {
    isConnected = true;
    dataset = { episodeSceneReferences: hash };
    get open() { return writes.includes("panel"); }
    set open(value) { if (value) writes.push("panel"); }
    closest(selector) {
      return selector === "details.ep-story-more" || !fold.open ? fold : null;
    }
    getBoundingClientRect() { return { top: 3501, bottom: 3763 }; }
    scrollIntoView(options) { writes.push(options); }
    focus() { assert.fail("native Back must not steal focus"); }
  }
  const panel = new Details();
  const story = {
    ownerDocument: {
      defaultView: { HTMLDetailsElement: Details },
      getElementById: (id) => id === hash ? { nextElementSibling: panel } : null,
    },
    contains: (node) => node === fold || node === panel,
  };
  let frame;
  const schedule = (fn) => { frame = fn; };
  const environment = {
    location: new URL(origin),
    history: { state: { __TSR_key: "returned" } },
    scrollY: 0,
    innerHeight: 844,
    scrollTo: (options) => writes.push(options),
  };
  const restore = (patch = {}) => {
    writes.length = 0;
    frame = undefined;
    environment.__dwEpisodeSceneEarlyOpen = { href: origin, hash, scrollY: 3151, ...patch };
    restoreEpisodeSceneEarlyOpen(story, environment, schedule);
  };

  restore();
  assert.deepEqual(writes, ["story", "panel"]);
  frame();
  assert.deepEqual(writes, ["story", "panel", { top: 3151, behavior: "instant" }]);
  // A second mount without a matching snapshot must do nothing.
  writes.length = 0;
  restoreEpisodeSceneEarlyOpen(story, environment, schedule);
  assert.deepEqual(writes, []);

  restore({ scrollY: undefined }); // old entry or an offset invalid after resizing
  frame();
  assert.deepEqual(writes.at(-1), { block: "center", behavior: "instant" });
  restore();
  environment.history.state.__TSR_key = "elsewhere";
  frame();
  assert.deepEqual(writes, ["story", "panel"]);

  restore({ href: origin.replace("06", "05") });
  assert.deepEqual(writes, []);
  environment.location.hash = hash;
  restore({ href: environment.location.href });
  assert.deepEqual(writes, ["story", "panel"]);
  assert.equal(frame, undefined, "the existing fragment handler owns alignment");
});

test("only LEDDIC can claim a partner-card visit before hydration", () => {
  const visit = (path) => {
    const destination = `https://deception.invalid${path}#partner-record`;
    return readEpisodeSceneDocumentVisit(pending({ destination }), destination, origin, "entry-a", now);
  };
  assert.equal(visit("/riders/leddic")?.destination.hash, "partner-record");
  assert.equal(visit("/riders/cipher"), undefined);
  assert.equal(visit("/riders/leddic?other=1"), undefined);
});

test("only the two linked Dream dossiers can claim a native scene visit", () => {
  const visit = (path) => {
    const destination = `https://deception.invalid${path}`;
    return readEpisodeSceneDocumentVisit(pending({ destination }), destination, origin, "entry-a", now);
  };
  for (const id of ["keiya", "ciel"]) {
    const target = `dream-character-${id}`;
    const result = visit(`/dream-chapter#${target}`);
    assert.deepEqual(result?.origin, { pathname: "/world/ep/06", hash });
    assert.equal(result?.destination.hash, target);
  }
  assert.equal(visit("/dream-chapter#dream-character-kaisaku"), undefined);
  assert.equal(visit("/dream-chapter?other=1#dream-character-ciel"), undefined);
  assert.equal(visit("/riders/saga#dream-character-ciel"), undefined);
});

test("only a recent exact file and episode referrer can claim the scene", () => {
  const visit = readEpisodeSceneDocumentVisit(pending(), dossier, origin, "entry-a", now);
  assert.deepEqual(visit?.origin, { pathname: "/world/ep/06", hash });
  assert.equal(visit?.sourceHasSceneHash, true);
  const seventh = origin.replace("06", "07");
  assert.equal(readEpisodeSceneDocumentVisit(pending({ source: seventh }), dossier, seventh, "entry-a", now)?.origin.pathname, "/world/ep/07");
  assert.equal(
    readEpisodeSceneDocumentVisit(pending({ source: origin }), dossier, origin, "entry-a", now)
      ?.sourceHasSceneHash,
    false,
  );
  for (const [raw, href, referrer, time] of [
    [pending(), dossier, "", now],
    [pending(), dossier, "https://deception.invalid/world/ep/05", now],
    [pending(), dossier.replace("04", "01"), origin, now],
    [pending(), dossier, origin, now - 1],
    [pending(), dossier, origin, now + 120_000],
    [pending({ hash: "archive" }), dossier, origin, now],
    [pending({ source: origin.replace("06", "08") }), dossier, origin.replace("06", "08"), now],
  ])
    assert.equal(readEpisodeSceneDocumentVisit(raw, href, referrer, "entry-a", time), undefined);

  assert.ok(readEpisodeSceneDocumentVisit(pending(), dossier, origin, "entry-a", now + 119_999));

  const map = "https://deception.invalid/world-map?node=event%3A06%3A8#wm-selected-record";
  const other = map.replace("%3A8", "%3A9");
  assert.equal(
    readEpisodeSceneDocumentVisit(pending({ destination: map }), map, origin, "map", now)
      ?.destination.node,
    "event:06:8",
  );
  assert.equal(
    readEpisodeSceneDocumentVisit(pending({ destination: other }), other, origin, "map", now),
    undefined,
  );
});

test("split episode map returns preserve the entire part number and scene", () => {
  const source = origin.replace("/06", "/08-1");
  const visit = (no) => {
    const destination = `https://deception.invalid/world-map?node=event%3A${no}%3A8#wm-selected-record`;
    return readEpisodeSceneDocumentVisit(
      pending({ source: source + "#" + hash, destination }), destination, source, "map", now,
    );
  };
  assert.deepEqual(visit("08-1")?.origin, { pathname: "/world/ep/08-1", hash });
  for (const wrong of ["08", "08-2", "-1", "01"]) assert.equal(visit(wrong), undefined);
});

test("a native scene visit carries just the guide candidate from its exact referrer", () => {
  const source = "https://deception.invalid/world/ep/05?guide=chronology&extra=omit";
  const scene = "ep-scene-04";
  const destination =
    "https://deception.invalid/world-map?node=event%3A05%3A3#wm-selected-record";
  const visit = (from, referrer = from, to = destination) =>
    readEpisodeSceneDocumentVisit(
      pending({ source: from, destination: to, hash: scene }), to, referrer, "entry-a", now,
    );
  const plain = visit(source);
  assert.deepEqual(plain?.origin, {
    pathname: "/world/ep/05", hash: scene, guide: "chronology",
  });
  assert.equal(plain.sourceHasSceneHash, false);
  assert.deepEqual(visit(source.replace("chronology", "%22chronology%22"))?.origin, plain.origin);
  assert.equal(visit(`${source}#${scene}`, source).sourceHasSceneHash, true);
  const duplicate = `${source}&guide=chronology`;
  assert.deepEqual(visit(duplicate)?.origin, { pathname: "/world/ep/05", hash: scene });
  assert.equal(visit(source, source.replace("&extra=omit", "")), undefined);
  assert.equal(visit(source, source, destination.replace("#", "&guide=chronology#")), undefined);
});

test("the departing episode leaves the transfer intact, then the destination attaches it to its own history entry", () => {
  const storage = new Map([[EPISODE_SCENE_NATIVE_KEY, pending({ created: Date.now() })]]);
  class NativeHistory {
    state = { __TSR_key: "source" };
    replaceState(state) {
      this.state = state;
    }
  }
  const history = new NativeHistory();
  const environment = {
    location: { href: origin },
    document: { referrer: "https://deception.invalid/search" },
    History: NativeHistory,
    history,
    sessionStorage: {
      getItem: (key) => storage.get(key) ?? null,
      removeItem: (key) => storage.delete(key),
    },
  };
  assert.equal(claimEpisodeSceneDocumentVisit(environment), undefined);
  assert.equal(storage.size, 1);
  environment.location.href = dossier;
  environment.document.referrer = origin;
  history.state = { __TSR_key: "destination" };
  const visit = claimEpisodeSceneDocumentVisit(environment);
  assert.equal(visit?.entry, "destination");
  assert.equal(storage.size, 0);
  assert.equal(claimEpisodeSceneDocumentVisit(environment), visit);
  history.state = { ...history.state, __TSR_key: "unrelated" };
  assert.equal(claimEpisodeSceneDocumentVisit(environment), undefined);
});
