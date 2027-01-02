import assert from "node:assert/strict";
import test from "node:test";
import { mountDreamChapterNavigation } from "../src/lib/dream-chapter-navigation.js";
import { mountDreamSectionFolds } from "../src/lib/dream-section-folds.js";

const sectionIds = [
  "cast-roster", "factions", "case-notes", "chronicle", "atlas", "relations", "arsenal", "glossary", "quotes",
];
const selector = "details[data-dream-section-fold]";

function fixture(key, hash, sessionStorage) {
  const environment = new EventTarget();
  environment.location = new URL("/dream-chapter" + hash, "https://test.invalid");
  environment.history = { state: { __TSR_key: key } };
  environment.sessionStorage = sessionStorage;
  const frames = new Map();
  let frame = 0;
  environment.requestAnimationFrame = (callback) => { frames.set(++frame, callback); return frame; };
  environment.cancelAnimationFrame = (id) => frames.delete(id);
  const root = new EventTarget();
  const sections = new Map();
  const targets = new Map();
  const focused = [];
  function add(id, parentElement, details = false) {
    const item = {
      id, parentElement, dataset: {}, open: false,
      matches: (s) => details && (s === "details" || (s === "details:not([open])" && !item.open)),
      closest(s) {
        if (s === selector && item.dataset.dreamSectionFold) return item;
        return item.matches(s) ? item : parentElement?.closest(s);
      },
      querySelector: (s) => s === "summary" && {
        focus(options) {
          assert.deepEqual(options, { preventScroll: true });
          focused.push(id);
        },
      },
    };
    targets.set(id, item);
    return item;
  }
  for (const id of sectionIds) {
    const fold = add("fold-" + id, add(id), true);
    fold.dataset.dreamSectionFold = id;
    fold.querySelectorAll = () => [...targets.values()].filter((item) =>
      item !== fold && item.matches("details") && item.closest(selector) === fold);
    sections.set(id, fold);
  }
  const chronicle = add("dream-chronicle-case-5", sections.get("chronicle"), true);
  add("dream-chronicle-event-25", chronicle);
  const leaf = add("leaf", sections.get("glossary"), true);
  leaf.id = "";
  add("dream-index-term-4", leaf);
  add("dream-roster-ciel", sections.get("cast-roster"));
  add("dream-faction-dolminence", sections.get("factions"));
  add("dream-case-note-5", sections.get("case-notes"));
  add("dream-atlas-1", sections.get("atlas"));
  add("dream-term-1", sections.get("glossary"));
  add("dream-arsenal-group-1", sections.get("arsenal"), true);
  add("dream-relations-circle-1", sections.get("relations"), true);
  root.querySelectorAll = (s) => {
    if (s === selector) return sections.values();
    return [];
  };
  root.querySelector = (s) => targets.get(s.slice(1));
  root.contains = (target) => targets.has(target.id) || target.isLink;
  const listeners = new Map();
  const router = {
    history: { subscribe: () => () => {} },
    subscribe(type, callback) {
      listeners.set(type, callback);
      return () => listeners.delete(type);
    },
  };
  const navigate = (nextKey, href, state) => {
    const destination = new URL(href, environment.location);
    const location = ({ pathname, href, hash }, state) => ({ pathname, href, hash: hash.slice(1), state });
    const fromLocation = location(environment.location, environment.history.state);
    const toLocation = location(destination, { __TSR_key: nextKey, ...state });
    listeners.get("onBeforeNavigate")({ fromLocation, toLocation });
    environment.history.state = toLocation.state;
    environment.location = destination;
  };
  const opened = () => [...sections.keys()].filter((id) => sections.get(id).open);
  const click = (href, data = {}) => {
    const link = {
      isLink: true, hasAttribute: () => false, closest: () => null, getAttribute: () => href,
    };
    const event = new Event("click", { cancelable: true });
    Object.defineProperties(event, {
      button: { value: 0 }, detail: { value: 0 }, target: { value: { closest: () => link } },
    });
    Object.assign(event, data);
    assert.ok(root.dispatchEvent(event), "native anchors keep default history and scrolling");
  };
  const flush = () => {
    for (const callback of frames.values()) callback();
    frames.clear();
  };
  const mount = (start = mountDreamSectionFolds) => start(root, router, environment);
  return { root, router, environment, opened, mount, sections, targets, navigate, click, flush, focused, listeners };
}

test("each direct section or deep link opens only its own ancestors in the live Dream root", () => {
  const destinations = {
    "dream-chronicle-event-25": "chronicle", "dream-roster-ciel": "cast-roster",
    "dream-faction-dolminence": "factions", "dream-case-note-5": "case-notes",
    "dream-atlas-1": "atlas", "dream-relations-circle-1": "relations",
    "dream-arsenal-group-1": "arsenal", "dream-index-term-4": "glossary", "dream-term-1": "glossary",
  };
  for (const id of [...sectionIds, ...Object.keys(destinations)]) {
    const h = fixture("direct-" + id, "#" + id);
    h.mount().dispose();
    assert.deepEqual(h.opened(), [destinations[id] ?? id], id);
    if (id === "dream-chronicle-event-25") assert.ok(h.targets.get("dream-chronicle-case-5").open);
    if (id === "dream-index-term-4") assert.ok(h.targets.get("leaf").open);
    if (id === "dream-arsenal-group-1") assert.ok(h.targets.get(id).open);
  }
  for (const hash of ["#not-an-annex", "#%FF", "#quotes,%20details", "#dream-chronicle-event-999"]) {
    const h = fixture("invalid", hash);
    h.mount().dispose();
    assert.deepEqual(h.opened(), []);
  }
});

test("native links prepare the layout before default scrolling and Back/Forward restore different folds", () => {
  const h = fixture("note", "#dream-case-note-5");
  const controls = h.mount();
  h.sections.get("atlas").open = true;
  controls.prepare("#dream-chronicle-event-25");
  assert.deepEqual(h.opened(), ["case-notes", "chronicle", "atlas"]);
  h.navigate("event", "#dream-chronicle-event-25");
  h.sections.get("atlas").open = false;
  h.navigate("note", "#dream-case-note-5");
  assert.deepEqual(h.opened(), ["case-notes", "atlas"]);
  assert.equal(h.targets.get("dream-chronicle-case-5").open, false);
  h.navigate("event", "#dream-chronicle-event-25");
  assert.deepEqual(h.opened(), ["case-notes", "chronicle"]);
  assert.ok(h.targets.get("dream-chronicle-case-5").open);
  controls.dispose();
});

test("search and exact repeats reopen an annex, modal history and delayed hashchange respect a manual close", () => {
  const h = fixture("source", "#cases");
  const controls = h.mount();
  const hash = "#dream-roster-ciel";
  h.navigate("result", hash);
  assert.deepEqual(h.opened(), ["cast-roster"]);
  h.sections.get("cast-roster").open = false;
  h.environment.dispatchEvent(new Event("hashchange"));
  h.navigate("dialog", hash, { dreamDialogEntry: "reading-room" });
  h.navigate("result", hash);
  h.navigate("result", "?guide=1" + hash);
  assert.deepEqual(h.opened(), []);
  h.navigate("result", hash);
  h.navigate("result", hash);
  assert.deepEqual(h.opened(), ["cast-roster"]);
  h.sections.get("cast-roster").open = false;
  controls.prepare(hash);
  assert.deepEqual(h.opened(), ["cast-roster"]);
  controls.dispose();
});

test("pagehide, reload, and a cold return from another route restore even an explicitly closed fragment", async () => {
  const values = new Map();
  const storage = { getItem: (key) => values.get(key), setItem: (key, value) => values.set(key, value) };
  const h = fixture("reload", "#atlas", storage);
  const first = h.mount();
  h.sections.get("atlas").open = false;
  h.sections.get("quotes").open = true;
  h.environment.dispatchEvent(new Event("pagehide"));
  first.dispose();
  const fresh = async (key, suffix) => {
    const module = await import("../src/lib/dream-section-folds.js?document=" + suffix);
    const tab = fixture(key, "#atlas", storage);
    const controls = tab.mount(module.mountDreamSectionFolds);
    return { ...tab, ...controls };
  };
  const second = await fresh("reload", "reload");
  assert.deepEqual(second.opened(), ["quotes"]);
  second.sections.get("quotes").open = false;
  second.navigate("library", "/library");
  second.dispose();
  const back = await fresh("reload", "back");
  assert.deepEqual(back.opened(), []);
  back.dispose();
  const direct = await fresh("fresh", "unrelated");
  assert.deepEqual(direct.opened(), ["atlas"]);
  direct.dispose();
});

test("a glossary term remains reachable inside its anonymous inner fold after reload", () => {
  const first = fixture("glossary", "#dream-index-term-4");
  const controls = first.mount();
  first.environment.dispatchEvent(new Event("pagehide"));
  controls.dispose();
  const reloaded = fixture("glossary", "#dream-index-term-4");
  reloaded.mount().dispose();
  assert.deepEqual(reloaded.opened(), ["glossary"]);
  assert.ok(reloaded.targets.get("leaf").open);
});

test("denied storage leaves SPA return intact and an unrelated entry starts closed", () => {
  const h = fixture("private", "#cases");
  Object.defineProperty(h.environment, "sessionStorage", { get() { throw new Error("blocked"); } });
  const controls = h.mount();
  h.sections.get("quotes").open = true;
  h.navigate("other", "/search");
  controls.dispose();
  const back = fixture("private", "#cases");
  back.mount().dispose();
  assert.deepEqual(back.opened(), ["quotes"]);
  const direct = fixture("different", "#cases");
  direct.mount().dispose();
  assert.deepEqual(direct.opened(), []);
});

test("a chronicle case manually closed before reload stays closed without taking focus", () => {
  const h = fixture("closed-event", "#dream-chronicle-case-5");
  const first = mountDreamChapterNavigation(h.root, () => {}, h.environment, h.router);
  h.targets.get("dream-chronicle-case-5").open = false;
  h.environment.dispatchEvent(new Event("pagehide"));
  first();
  const second = fixture("closed-event", "#dream-chronicle-case-5");
  const dispose = mountDreamChapterNavigation(second.root, () => {}, second.environment, second.router);
  assert.equal(second.targets.get("dream-chronicle-case-5").open, false);
  second.flush();
  assert.deepEqual(second.focused, []);
  dispose();
});

test("keyboard revisits focus the summary, and new user input cancels queued focus", () => {
  const h = fixture("keyboard", "#quotes");
  const dispose = mountDreamChapterNavigation(h.root, () => {}, h.environment, h.router);
  const fold = h.sections.get("quotes");
  fold.open = false;
  h.click("#quotes", { metaKey: true });
  assert.equal(fold.open, false);
  h.click("#quotes");
  assert.ok(fold.open);
  h.flush();
  assert.deepEqual(h.focused, ["fold-quotes"]);
  h.click("#quotes");
  h.root.dispatchEvent(new Event("keydown"));
  h.flush();
  assert.deepEqual(h.focused, ["fold-quotes"]);
  dispose();
  assert.equal(h.listeners.size, 0);
});
