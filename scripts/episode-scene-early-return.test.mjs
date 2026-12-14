import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";
import {
  EARLY_EPISODE_SCENE_LINK_SCRIPT,
  EPISODE_SCENE_NATIVE_KEY,
  releaseEpisodeSceneEarlyLink,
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
    [pending({ source: origin.replace("06", "07") }), dossier, origin.replace("06", "07"), now],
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
