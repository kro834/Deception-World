import assert from "node:assert/strict";
import test from "node:test";
import {
  mountWorldEpisodeDisclosures,
  repeatWorldEpisodeIndex,
  revealWorldEpisode,
} from "../src/components/world/world-episode-disclosure.ts";

function fixture(entryKey, hash = "", notes = ["06", "07", "08-1"], mountFolds = mountWorldEpisodeDisclosures) {
  const environment = new EventTarget();
  environment.location = new URL(`/world${hash}`, "https://test.invalid");
  environment.history = { state: { __TSR_key: entryKey } };
  const disclosures = new Map(notes.map((no) => [no, {
    id: `wa-episode-disclosure-${no}`,
    open: false,
  }]));
  const targets = new Map();
  const scrolled = [];
  for (const [no, details] of disclosures) {
    for (const id of [`wa-episode-${no}`, `wa-event-${no}-11`]) {
      targets.set(id, {
        id,
        closest: () => details,
        scrollIntoView() { scrolled.push(id); },
      });
    }
  }
  const root = new EventTarget();
  root.querySelectorAll = () => disclosures.values();
  root.ownerDocument = { getElementById: (id) => targets.get(id) };
  let routeListener;
  const router = {
    subscribe(type, listener) {
      assert.equal(type, "onBeforeNavigate");
      routeListener = listener;
      return () => { routeListener = undefined; };
    },
  };
  const navigate = (nextKey, href) => {
    const current = environment.location;
    const destination = new URL(href, current);
    routeListener({
      fromLocation: {
        pathname: current.pathname,
        state: environment.history.state,
      },
      toLocation: {
        pathname: destination.pathname,
        hash: destination.hash.slice(1),
        state: { __TSR_key: nextKey },
      },
    });
    environment.location = destination;
    environment.history.state = { __TSR_key: nextKey };
  };
  const opened = () => [...disclosures].filter(([, details]) => details.open).map(([no]) => no);
  const mount = () => mountFolds(root, router, environment);
  return { root, environment, disclosures, scrolled, navigate, opened, mount };
}

test("a cold Back after reloading the next page restores only that entry's open episodes", async () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
  const fresh = async (key, document) => {
    const { mountWorldEpisodeDisclosures } = await import(
      `../src/components/world/world-episode-disclosure.ts?document=${document}`
    );
    const instance = fixture(key, "", undefined, mountWorldEpisodeDisclosures);
    instance.environment.sessionStorage = storage;
    return instance;
  };
  const first = await fresh("before-library", "first");
  const stop = first.mount();
  first.disclosures.get("07").open = first.disclosures.get("08-1").open = true;
  first.navigate("library", "/library");
  stop();
  const back = await fresh("before-library", "back");
  const end = back.mount();
  assert.deepEqual(back.opened(), ["07", "08-1"]);
  back.disclosures.get("07").open = false;
  back.environment.dispatchEvent(new Event("pagehide"));
  end();
  const reload = await fresh("before-library", "reload");
  reload.mount();
  assert.deepEqual(reload.opened(), ["08-1"]);
  const newVisit = await fresh("new-entry", "other");
  newVisit.mount();
  assert.deepEqual(newVisit.opened(), []);
});

test("damaged or disabled session storage never prevents reading or a same-tab return", async () => {
  for (const failure of ["malformed", "blocked"]) {
    const { mountWorldEpisodeDisclosures } = await import(
      `../src/components/world/world-episode-disclosure.ts?document=${failure}`
    );
    const visited = fixture("article", "#wa-event-08-1-11", undefined, mountWorldEpisodeDisclosures);
    Object.defineProperty(visited.environment, "sessionStorage", {
      get() {
        if (failure === "blocked") throw new Error("unavailable");
        return { getItem: () => "{", setItem() { throw new Error("quota"); } };
      },
    });
    const stop = visited.mount();
    assert.deepEqual(visited.opened(), ["08-1"]);
    visited.disclosures.get("07").open = true;
    visited.navigate("library", "/library");
    stop();
    const back = fixture("article", "#wa-event-08-1-11", undefined, mountWorldEpisodeDisclosures);
    back.mount();
    assert.deepEqual(back.opened(), ["07", "08-1"]);
  }
});

test("chapter and event fragments, including 08-1, reveal only their owning fold", () => {
  const { root, opened } = fixture("fragments");
  const doc = root.ownerDocument;
  assert.equal(revealWorldEpisode("wa-episode-06", doc).id, "wa-episode-06");
  assert.equal(revealWorldEpisode("#wa-event-08-1-11", doc).id, "wa-event-08-1-11");
  assert.equal(revealWorldEpisode("#wa-episode-08-1", doc), undefined, "already visible");
  for (const hash of ["#wa-episode-title-07", "#wa-event-09-11", "#wa-event-%FF"]) {
    assert.equal(revealWorldEpisode(hash, doc), undefined, hash);
  }
  assert.deepEqual(opened(), ["06", "08-1"]);
});

test("an inline word departure and return preserve the open cards of the same history entry", () => {
  const original = fixture("inline-word", "#episode-notes");
  const stop = original.mount();
  original.disclosures.get("07").open = true;
  original.navigate("word-destination", "/managers/rex-loi");
  stop();

  const returned = fixture("inline-word", "#episode-notes");
  returned.mount();
  assert.deepEqual(returned.opened(), ["07"], "Back restores text opened without a chapter hash");
  returned.navigate("fresh-episode-index", "/world#episode-notes");
  const fresh = fixture("fresh-direct", "#episode-notes");
  fresh.mount();
  assert.deepEqual(fresh.opened(), [], "a fresh document visit starts folded");
});

test("Back from a prepared index link restores the previous layout before the new fold opened", () => {
  const { environment, mount, navigate, opened } = fixture("from-index", "#episode-notes");
  mount();
  const link = new URL("/world#wa-episode-08-1", environment.location);
  const click = new Event("click");
  Object.defineProperties(click, {
    button: { value: 0 },
    target: { value: { closest: () => link } },
  });
  environment.dispatchEvent(click);
  assert.deepEqual(opened(), ["08-1"], "the browser can resolve the native destination before it scrolls");
  navigate("to-episode", link.href);
  navigate("from-index", "/world#episode-notes");
  assert.deepEqual(opened(), []);
  navigate("to-episode", link.href);
  assert.deepEqual(opened(), ["08-1"]);
});

test("a native hash change corrects scroll only when the browser left its target folded", () => {
  const { environment, mount, opened, scrolled } = fixture("native-hash");
  mount();
  environment.location.hash = "wa-event-08-1-11";
  environment.dispatchEvent(new Event("hashchange"));
  assert.deepEqual(opened(), ["08-1"]);
  assert.deepEqual(scrolled, ["wa-event-08-1-11"]);
  environment.dispatchEvent(new Event("hashchange"));
  assert.deepEqual(scrolled, ["wa-event-08-1-11"], "an already visible target uses native scroll");
});

test("the index link repeats its current fragment without pushing history or touching disclosure state", () => {
  const calls = [];
  const link = {
    hash: "#episode-notes",
    ownerDocument: {
      defaultView: { location: { hash: "#wa-event-08-1-11" } },
      getElementById(id) {
        assert.equal(id, "episode-notes");
        return {
          scrollIntoView: (options) => calls.push(["scroll", options]),
          focus: (options) => calls.push(["focus", options]),
        };
      },
    },
  };
  const event = { button: 0, currentTarget: link, preventDefault: () => calls.push(["prevent"]) };
  repeatWorldEpisodeIndex(event);
  assert.deepEqual(calls, [], "a different fragment follows the native link");
  link.ownerDocument.defaultView.location.hash = link.hash;
  repeatWorldEpisodeIndex({ ...event, ctrlKey: true });
  assert.deepEqual(calls, [], "modified clicks keep their own native behavior");
  repeatWorldEpisodeIndex(event);
  assert.deepEqual(calls, [
    ["prevent"],
    ["scroll", { block: "start", behavior: "instant" }],
    ["focus", { preventScroll: true }],
  ]);
});
