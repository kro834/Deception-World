import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { createArchiveHistoryBudget } from "../src/lib/archive-history-budget.ts";
import { createRealmArchiveMotion } from "./build-realm-archive-motion.mjs";

/* The form archive keeps the reader's form and compared pair in the page URL
   (?form=…&compare=a.b). The sandboxed frame receives them in its #fragment
   (public/archive-state-bridge.js) and reports each later choice back. */

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const route = read("src/routes/form-archive.tsx");
const bridge = read("public/archive-state-bridge.js");
const saga = read("archives/saga-form-archive-standalone.html");
const build = read("scripts/build-embedded-archives.mjs");
const keepArchiveState = route.slice(
  route.indexOf("const keepArchiveState"),
  route.indexOf('window.addEventListener("message", keepArchiveState)'),
);
const archivedReport = ts.transpileModule(`{\n${keepArchiveState}\nkeepArchiveState(event);\n}`, {
  compilerOptions: { target: ts.ScriptTarget.ESNext },
}).outputText;

test("the route validates form and pair ids and keeps them in its own URL", () => {
  assert.match(route, /const ARCHIVE_FORM_ID = \/\^\[a-z0-9-\]\{1,40\}\$\/;/);
  assert.match(
    route,
    /const ARCHIVE_COMPARE_PAIR = \/\^\[a-z0-9-\]\{1,40\}\\\.\[a-z0-9-\]\{1,40\}\$\/;/,
  );
  assert.match(
    route,
    /form: archiveFormId\(search\.form\),\s*compare: archiveComparePair\(search\.compare\),/,
  );
  // The frame's src is fixed per frame: a later choice never reloads it.
  assert.match(route, /src=\{`\$\{archiveDocument\}\$\{archiveFrameHash\(frameState\)\}`\}/);
  assert.doesNotMatch(route, /src=\{`\$\{archiveDocument\}\$\{archiveFrameHash\(\{/);
  // Reports replace this entry, as the archive switch does (b770d11).
  const keep = keepArchiveState;
  assert.match(keep, /data\?\.type !== ARCHIVE_STATE_MESSAGE/);
  assert.match(keep, /event\.source === null \|\| event\.source !== frame\.contentWindow/);
  assert.match(keep, /data\.kind !== activeTransitionRef\.current\.archive/);
  assert.match(keep, /frame\.dataset\.archiveGeneration !== String\(generation\)/);
  assert.match(keep, /archiveHistoryBudget\.schedule/);
  assert.match(keep, /activeTransitionRef\.current\.generation !== generation/);
  assert.match(keep, /window\.history\.state\?\.__TSR_index !== entryIndex/);
  assert.match(keep, /replace: true,\s*resetScroll: false/);
  assert.match(route, /window\.removeEventListener\("message", keepArchiveState\)/);
  assert.match(route, /window\.removeEventListener\("message", keepArchiveState\);\s*archiveHistoryBudget\.cancel\(\);/);
  // The other archive's ids are not this one's.
  assert.match(
    route,
    /archive: next === "realm" \? next : undefined,\s*form: undefined,\s*compare: undefined,/,
  );
  // History traversal to another record reopens the frame; its own reports do not.
  // After the failure notice the traversal is applied too (no frame to wait for).
  assert.match(
    route,
    /if \(\(!loaded && !archiveLoadFailed\) \|\| reportsInFlight > 0\) return;/,
  );
  assert.match(
    route,
    /\}, \[archiveLoadFailed, entryIndex, loaded, reportsInFlight, requestedArchive, requestedForm, requestedCompare\]\);/,
  );
  // The pre-load watchdog ends at the frame's load: the ready handshake has its own timer.
  assert.match(
    route,
    /loadedFrameTransitionRef\.current = activeTransition;\s*if \(loadWatchdogRef\.current !== null\) window\.clearTimeout\(loadWatchdogRef\.current\);/,
  );
  assert.match(route, /requestedForm !== known\.form \|\| requestedCompare !== known\.compare/);
});

test("a loading frame cannot erase the record from a Back destination", async () => {
  const writes = [];
  const frame = { contentWindow: {}, dataset: { archiveGeneration: "1" } };
  const location = { pathname: "/form-archive", search: "?form=vertex&compare=rock.vertex" };
  const knownStateRef = { current: { form: "bogus", compare: "multi.nothing" } };
  let reportsInFlight = 0;
  const scope = {
    event: {
      source: frame.contentWindow,
      data: { type: "state", kind: "saga", form: null, compare: null },
    },
    ARCHIVE_STATE_MESSAGE: "state",
    frameRef: { current: frame },
    activeTransitionRef: { current: { archive: "saga", generation: 1 } },
    archiveFormId: (value) => value ?? undefined,
    archiveComparePair: (value) => value ?? undefined,
    archiveHistoryBudget: { schedule: (write) => write() },
    window: { history: { state: { __TSR_index: 0 } }, location },
    knownStateRef,
    frameEntryIndexRef: { current: 0 },
    pendingFrameStateRef: { current: null },
    setReportsInFlight: (change) => { reportsInFlight = change(reportsInFlight); },
    router: { options: { parseSearch: (search) => Object.fromEntries(new URLSearchParams(search)) } },
    navigate: ({ search }) => {
      writes.push(search({}));
      return Promise.resolve();
    },
  };

  vm.runInNewContext(archivedReport, scope);
  assert.deepEqual(writes, [], "the mounted frame is still answering for the page we left");
  assert.equal(knownStateRef.current.form, "bogus");

  location.search = "?form=bogus&compare=multi.nothing";
  vm.runInNewContext(archivedReport, scope);
  assert.equal(writes.length, 1, "the same frame can normalize its own entry");
  assert.equal(writes[0].form, undefined);
  assert.equal(writes[0].compare, undefined);
  assert.equal(reportsInFlight, 1);
  await Promise.resolve();
  assert.equal(reportsInFlight, 0, "settling the report allows another restoration pass");
});

test("Back restores a matching URL after the frame exhausts the real history budget", async () => {
  const restoreStart = route.indexOf("  useEffect(() => {", route.indexOf("  // A same-page history traversal"));
  const restoreEnd = route.indexOf("  // The current frame reports", restoreStart);
  const restore = route.slice(restoreStart, restoreEnd);
  const previous = { form: "vertex", compare: "rock.vertex" };
  const frame = { contentWindow: {}, dataset: { archiveGeneration: "1" } };
  const location = { pathname: "/form-archive", search: "?form=vertex&compare=rock.vertex", hash: "" };
  const history = { state: { __TSR_index: 1 } };
  const writes = [], reopened = [];
  let now = 0;
  let timer, previousDependencies;
  const budget = createArchiveHistoryBudget({
    now: () => now,
    setTimer(callback, delay) { timer = { callback, delay }; return 1; },
    clearTimer() { timer = undefined; },
  });
  const scope = {
    loaded: true, archiveLoadFailed: false, requestedArchive: "saga",
    requestedForm: previous.form, requestedCompare: previous.compare, entryIndex: 1,
    ARCHIVE_STATE_MESSAGE: "state",
    frameRef: { current: frame },
    activeTransitionRef: { current: { archive: "saga", generation: 1 } },
    archiveFormId: (value) => value ?? undefined,
    archiveComparePair: (value) => value ?? undefined,
    archiveHistoryBudget: budget,
    window: { history, location },
    knownStateRef: { current: previous },
    frameEntryIndexRef: { current: 1 }, pendingFrameStateRef: { current: null },
    reportsInFlight: 0,
    setReportsInFlight: (change) => { scope.reportsInFlight = change(scope.reportsInFlight); },
    router: { options: { parseSearch: (search) => Object.fromEntries(new URLSearchParams(search)) } },
    navigate: ({ search }) => {
      const next = search({});
      writes.push(next);
      location.search = `?${new URLSearchParams(next)}`;
      return Promise.resolve();
    },
    selectArchiveRef: { current(kind, selection, reopen) { reopened.push({ kind, selection, reopen }); } },
    useEffect(callback, dependencies) {
      if (dependencies.some((value, index) => value !== previousDependencies?.[index])) callback();
      previousDependencies = dependencies;
    },
  };
  const report = async ({ form, compare }) => {
    scope.event = { source: frame.contentWindow, data: { type: "state", kind: "saga", form, compare } };
    vm.runInNewContext(archivedReport, scope);
    await Promise.resolve();
  };

  vm.runInNewContext(restore, scope);
  for (let index = 0; index < 6; index += 1) {
    await report({ ...previous, form: index % 2 === 0 ? "rock" : "vertex" });
  }
  await report({ ...previous, form: "integral", compare: "rock.extreme" });
  assert.equal(writes.length, 6);
  assert.equal(timer.delay, 400);
  assert.equal(location.search, "?form=vertex&compare=rock.vertex");

  history.state = { __TSR_index: 0 };
  location.hash = "#archive-switcher";
  // A second message can arrive before React has restored the destination.
  await report({ ...previous, form: "integral", compare: "rock.extreme" });
  scope.entryIndex = 0;
  vm.runInNewContext(restore, scope);
  assert.deepEqual(reopened.map(({ kind, selection, reopen }) => [kind, selection.form, selection.compare, reopen]),
    [["saga", "vertex", "rock.vertex", true]], "the frame must display the Back destination immediately");
  now += 400;
  timer?.callback();
  assert.equal(writes.length, 6, "the old frame's report never replaces the Back entry");
});

test("both embedded archives load the state bridge once, before the controllers", () => {
  assert.match(
    build,
    /stateBridgeScript = '<script src="\/archive-state-bridge\.js\?v=[\w-]+" defer><\/script>'/,
  );
  for (const kind of ["saga", "realm"]) {
    const html = read(`public/${kind}-form-archive-embedded.html`);
    assert.equal(html.match(/archive-state-bridge\.js\?v=[\w-]+/g)?.length, 1, kind);
    const head = html.slice(0, html.indexOf("</head>"));
    assert.match(head, /archive-state-bridge\.js/, `${kind} loads the bridge in its head`);
  }
});

test("the form controller opens on the requested form and reports choices", () => {
  for (const [name, controller] of [
    ["saga", saga],
    ["realm", createRealmArchiveMotion(saga)],
  ]) {
    assert.match(
      controller,
      /const requestedIndex = items\.findIndex\(item => item\.formId === document\.documentElement\.dataset\.archiveRequestedForm\);/,
      name,
    );
    assert.match(
      controller,
      /let openingIndex = requestedIndex >= 0 \? requestedIndex : defaultIndex;/,
    );
    assert.match(controller, /const isDefault = index === openingIndex;/);
    assert.match(controller, /let selectedIndex = openingIndex;/);
    assert.match(controller, /selectedIndex = index;\n {4}reportSelection\(index\);/);
    assert.match(controller, /new CustomEvent\('archive:formchange'/);
    // Only inside the page does a back-forward return keep the reported form.
    assert.match(controller, /if \(window\.parent !== window\) openingIndex = index;/);
    // The Realm normalization rewrites "saga-"; the protocol must survive it.
    assert.doesNotMatch(controller, /realm--saga-archive:formchange|archive-state-realm/);
  }
});

class FakeElement {
  constructor(id = "") {
    this.id = id;
    this.dataset = {};
    this.listeners = new Map();
    this.events = [];
  }
  addEventListener(type, callback) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), callback]);
  }
  dispatchEvent(event) {
    this.events.push(event.type);
    for (const callback of this.listeners.get(event.type) ?? []) callback(event);
    return true;
  }
  getAttribute(name) {
    return this.attributes?.[name] ?? null;
  }
}
class FakeInput extends FakeElement {
  checked = false;
}
class FakeSelect extends FakeElement {
  constructor(id, values, initial) {
    super(id);
    this.options = values.map((value) => ({ value, defaultSelected: value === initial }));
    this.value = initial;
  }
}

function bridgeHarness({
  hash = "",
  kind = "saga",
  prefix = "",
  embedded = true,
  ids = ["multi", "last-multi", "rock", "vertex"],
  selected = "multi",
  readyState = "complete",
} = {}) {
  const elements = new Map();
  const compare = new FakeElement(`${prefix}saga-form-compare-ios`);
  elements.set(compare.id, compare);
  for (const side of ["a", "b"]) {
    const select = new FakeSelect(
      `${prefix}saga-compare-select-${side}`,
      ids,
      side === "a" ? ids[0] : ids[1],
    );
    elements.set(select.id, select);
    for (const id of ids) {
      const radio = new FakeInput(`${prefix}saga-compare-${side}-${id}`);
      elements.set(radio.id, radio);
    }
  }
  const chips = ids.map((id) => {
    const chip = new FakeElement();
    chip.dataset.formId = id;
    chip.attributes = { "aria-checked": String(id === selected) };
    chip.closest = () => null;
    return chip;
  });
  const document = new FakeElement();
  document.readyState = readyState;
  document.documentElement = { dataset: { archiveKind: kind } };
  document.getElementById = (id) => elements.get(id) ?? null;
  document.querySelector = (selector) =>
    selector === '[id$="saga-form-compare-ios"]' ? compare : null;
  document.querySelectorAll = () => chips;
  const posted = [];
  const timers = [];
  const microtasks = [];
  const window = Object.assign(new FakeElement(), {
    location: { hash },
    setTimeout: (callback) => timers.push(callback) && timers.length,
    clearTimeout: () => {},
    requestAnimationFrame: (callback) => timers.push(callback),
    getComputedStyle: (element) => element.style,
  });
  window.parent = embedded ? { postMessage: (message) => posted.push(message) } : window;
  const context = vm.createContext({
    window,
    document,
    URLSearchParams,
    queueMicrotask: (callback) => microtasks.push(callback),
    Event: class {
      constructor(type) {
        this.type = type;
      }
    },
    HTMLSelectElement: FakeSelect,
    HTMLInputElement: FakeInput,
  });
  vm.runInContext(bridge, context);
  const flushMicrotasks = () => {
    while (microtasks.length) microtasks.shift()();
  };
  const flush = () => {
    flushMicrotasks();
    while (timers.length) {
      timers.shift()();
      flushMicrotasks();
    }
  };
  return { window, document, elements, compare, posted, flush, flushMicrotasks, chips };
}

test("the bridge hands a requested form and pair to the archive before it starts", () => {
  const { document, elements, posted, flush } = bridgeHarness({
    hash: "#form=vertex&compare=rock.vertex",
    selected: "vertex",
  });
  assert.equal(document.documentElement.dataset.archiveRequestedForm, "vertex");
  assert.equal(elements.get("saga-compare-a-rock").checked, true);
  assert.equal(elements.get("saga-compare-b-vertex").checked, true);
  assert.equal(elements.get("saga-compare-select-a").value, "rock");
  assert.equal(elements.get("saga-compare-select-b").value, "vertex");
  // The Realm controller follows the native select through its change event.
  assert.deepEqual(elements.get("saga-compare-select-b").events, ["change"]);
  flush();
  assert.deepEqual(posted, [], "a request the archive honoured needs no correction");
});

// A deferred script runs while readyState is "interactive", before
// DOMContentLoaded and the controllers that open the requested form. The
// bridge settled on a timer queued then, which could read the markup's default
// chip and drop ?form from the page URL after a reload or Back (the
// verify-archive-shareable-state flake). It settles after DOMContentLoaded now.
test("the bridge reads the opened form only after the controllers start", () => {
  const { document, posted, flush, chips } = bridgeHarness({
    hash: "#form=vertex&compare=rock.vertex",
    readyState: "interactive",
  });
  flush();
  assert.deepEqual(posted, [], "nothing is read before DOMContentLoaded");
  // The controller's DOMContentLoaded handler opens the requested form.
  for (const chip of chips) {
    chip.attributes["aria-checked"] = String(chip.dataset.formId === "vertex");
  }
  document.dispatchEvent({ type: "DOMContentLoaded" });
  flush();
  assert.deepEqual(posted, [], "the honoured request stays in the page URL");
});

// Like the real page, the selector can be well below the fold. Only its
// internal viewport may move, never the document or keyboard focus.
function mockRail(
  { chips, window },
  { vertical = false, x = 0, y = 0, left = 860, top = 918 } = {},
) {
  const moves = [];
  const rail = {
    scrollLeft: x,
    scrollTop: y,
    clientLeft: 1,
    clientTop: 2,
    clientWidth: vertical ? 248 : 370,
    clientHeight: vertical ? 540 : 224,
    scrollWidth: vertical ? 248 : 2735,
    scrollHeight: vertical ? 2337 : 224,
    style: vertical
      ? { overflowX: "hidden", overflowY: "auto", scrollSnapType: "none" }
      : { overflowX: "auto", overflowY: "hidden", scrollSnapType: "x proximity" },
    getBoundingClientRect: () => ({ left: 9, top: 843 }),
    querySelector: (selector) => {
      assert.equal(selector, ".stage");
      return { getBoundingClientRect: () => ({ left: 10 + 14 - x }) };
    },
    scrollTo: (options) => moves.push({ ...options }),
  };
  window.scrollTo = window.scrollBy = () => assert.fail("document scroll");
  for (const chip of chips) {
    chip.closest = (selector) => (selector === ".progression" ? rail : null);
    chip.getBoundingClientRect = () => {
      assert.equal(chip.getAttribute("aria-checked"), "true", "measure the selected chip");
      return { left, top, width: 108, height: 135, right: left + 108, bottom: top + 135 };
    };
    chip.focus = chip.scrollIntoView = () => assert.fail("focus or document scroll");
  }
  return { rail, moves };
}

test("a direct link reveals the selected chip once, inside the rail on either axis", () => {
  for (const [kind, ids] of [
    ["saga", ["multi", "last-multi", "illusionculum-ultra"]],
    ["realm", ["stella", "royal", "royal-nehan"]],
  ]) {
    for (const vertical of [false, true]) {
      const hash = `#form=${ids[2]}&compare=${ids[2]}.${ids[0]}`;
      const page = bridgeHarness({
        kind,
        ids,
        prefix: kind === "realm" ? "realm--" : "",
        hash,
        selected: ids[0],
        readyState: "interactive",
      });
      // Mobile can already be snapped to the first stage at scrollLeft 14.
      const { moves } = mockRail(page, vertical ? { vertical, left: 12, top: 1665 } : { x: 14 });
      page.flush();
      assert.deepEqual(moves, []);
      for (const chip of page.chips) {
        chip.attributes["aria-checked"] = String(chip.dataset.formId === ids[2]);
      }
      page.document.dispatchEvent({ type: "DOMContentLoaded" });
      page.flush();
      page.window.dispatchEvent({ type: "load" });
      page.window.dispatchEvent({ type: "pageshow", persisted: true });
      page.flush();
      assert.deepEqual(
        moves,
        [vertical ? { top: 617.5, behavior: "instant" } : { left: 733, behavior: "instant" }],
        kind,
      );
      assert.equal(page.window.location.hash, hash);
      assert.deepEqual(page.posted, []);
    }
  }
});

test("a late font can widen a preceding Realm tier after load without stealing a new gesture", async () => {
  for (const interrupter of [null, "pointerdown", "wheel", "keydown", "touchstart", "pagehide"]) {
    const page = bridgeHarness({
      kind: "realm",
      prefix: "realm--",
      ids: ["stella", "royal", "royal-nehan"],
      selected: "royal-nehan",
      hash: "#form=royal-nehan",
    });
    let finishFonts;
    page.document.fonts = { ready: new Promise((done) => { finishFonts = done; }) };
    const { rail } = mockRail(page, { x: 14 });
    const moves = [];
    // On a 390px phone the rail is 370px wide. Its last snapped position
    // sits 14px short of scrollWidth; the last chip ends 12px before that.
    rail.scrollWidth = 1154;
    rail.scrollTo = ({ left }) => {
      rail.scrollLeft = Math.min(left, rail.scrollWidth - rail.clientWidth - 14);
      moves.push(rail.scrollLeft);
    };
    const chip = page.chips.at(-1);
    chip.getBoundingClientRect = () => {
      const right = 10 + rail.scrollWidth - rail.scrollLeft - 26;
      return { left: right - 108, right, top: 920, bottom: 1055, width: 108, height: 135 };
    };
    page.flush();
    assert.deepEqual(moves, [770]);
    if (interrupter) page.window.dispatchEvent({ type: interrupter });
    rail.scrollWidth += 24;
    finishFonts();
    await page.document.fonts.ready;
    await Promise.resolve();
    page.flush();
    assert.deepEqual(moves, interrupter ? [770] : [770, 794], interrupter ?? "font settled");
    if (!interrupter) assert.ok(chip.getBoundingClientRect().right <= 10 + rail.clientWidth);
  }
});

test("only an honoured non-default form may move an untouched, clipped rail", () => {
  for (const [hash, selected, layout] of [
    ["#form=multi", "multi"],
    ["#form=bogus", "multi"],
    ["#compare=rock.vertex", "multi"],
    ["#form=vertex", "rock"],
    ["#form=vertex", "vertex", { x: 100 }],
    ["#form=vertex", "vertex", { vertical: true, y: 1, top: 1665 }],
    ["#form=vertex", "vertex", { left: 272 }],
    ["#form=vertex", "vertex", { vertical: true, left: 12, top: 1250 }],
  ]) {
    const page = bridgeHarness({ hash, selected });
    const { moves } = mockRail(page, layout);
    page.flush();
    assert.deepEqual(moves, [], hash);
  }
  const page = bridgeHarness({ hash: "#form=vertex", selected: "vertex" });
  const { moves } = mockRail(page, { left: 273 });
  page.flush();
  assert.deepEqual(moves, [{ left: 132, behavior: "instant" }], "one pixel clipped");
});

test("a non-scrolling grid and a manually offset rail without snapping stay put", () => {
  for (const [x, overflowX] of [
    [0, "visible"],
    [14, "auto"],
  ]) {
    const page = bridgeHarness({ hash: "#form=vertex", selected: "vertex" });
    const { rail, moves } = mockRail(page, { x });
    rail.style = { overflowX, overflowY: "visible", scrollSnapType: "none" };
    page.flush();
    assert.deepEqual(moves, []);
  }
});

test("a saved frame or a new reader choice supersedes a pending opening scroll", () => {
  for (const event of ["pagehide", "archive:formchange"]) {
    const page = bridgeHarness({ hash: "#form=vertex", selected: "vertex" });
    const { moves } = mockRail(page);
    if (event === "pagehide") {
      page.window.dispatchEvent({ type: "pagehide", persisted: true });
      page.window.dispatchEvent({ type: "pageshow", persisted: true });
    } else {
      page.document.dispatchEvent({ type: "archive:formchange", detail: { formId: "vertex" } });
    }
    page.flush();
    assert.deepEqual(moves, [], event);
  }
});

test("unknown ids and default pairs are dropped from the page URL", () => {
  for (const hash of ["#form=bogus&compare=rock.nothing", "#form=..%2F&compare=multi.last-multi"]) {
    const { document, elements, posted, flush } = bridgeHarness({ hash });
    assert.equal(
      document.documentElement.dataset.archiveRequestedForm,
      hash.includes("bogus") ? "bogus" : undefined,
    );
    assert.equal(elements.get("saga-compare-select-a").value, "multi");
    flush();
    assert.deepEqual(
      posted.map(({ type, kind, form, compare }) => ({ type, kind, form, compare })),
      [{ type: "deception-world:archive-state", kind: "saga", form: null, compare: null }],
    );
  }
});

test("later choices are reported to the page with the archive kind", () => {
  const { document, elements, compare, posted, flush } = bridgeHarness({
    kind: "realm",
    prefix: "realm--",
  });
  flush();
  assert.deepEqual(posted, []);
  document.dispatchEvent({
    type: "archive:formchange",
    detail: { formId: "vertex", isDefault: false },
  });
  flush();
  elements.get("realm--saga-compare-select-b").value = "rock";
  compare.dispatchEvent({ type: "change" });
  flush();
  document.dispatchEvent({
    type: "archive:formchange",
    detail: { formId: "multi", isDefault: true },
  });
  flush();
  assert.deepEqual(
    posted.map(({ kind, form, compare: pair }) => ({ kind, form, pair })),
    [
      { kind: "realm", form: "vertex", pair: null },
      { kind: "realm", form: "vertex", pair: "multi.rock" },
      { kind: "realm", form: null, pair: "multi.rock" },
    ],
  );
});

test("committed form and comparison choices are posted before timers or animation frames", () => {
  const { document, elements, compare, posted, flush, flushMicrotasks } = bridgeHarness({
    selected: "vertex",
    hash: "#form=vertex",
  });
  flush();
  document.dispatchEvent({
    type: "archive:formchange",
    detail: { formId: "rock", isDefault: false },
  });
  flushMicrotasks();
  assert.equal(posted.at(-1)?.form, "rock", "a quick reload must not lose the visible form");

  const slider = Object.assign(new FakeInput(), { type: "range" });
  elements.get("saga-compare-select-b").value = "vertex";
  compare.dispatchEvent({ type: "input", target: slider });
  flushMicrotasks();
  assert.equal(posted.length, 1, "scrubbing should not write a history state on every input");
  compare.dispatchEvent({ type: "change", target: slider });
  flushMicrotasks();
  assert.equal(posted.at(-1)?.compare, "multi.vertex", "a committed pair must not await a frame");

  elements.get("saga-compare-select-a").value = "vertex";
  elements.get("saga-compare-select-b").value = "multi";
  compare.dispatchEvent({ type: "click" });
  flushMicrotasks();
  assert.equal(posted.at(-1)?.compare, "vertex.multi", "swap reports both values together");
});

test("a standalone archive reads a fragment but never posts", () => {
  const { document, posted, flush } = bridgeHarness({ hash: "#form=rock", embedded: false });
  assert.equal(document.documentElement.dataset.archiveRequestedForm, "rock");
  flush();
  assert.deepEqual(posted, []);
});
