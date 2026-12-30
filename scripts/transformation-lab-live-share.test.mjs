import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { advanceLab, createLabUrlWriter, labSearch, parseLabState } from "../src/lib/transformation-lab-state.js";
import { createLabLeave, LAB_LEAVE_EVENT, LAB_LEAVE_FROM } from "../src/lib/transformation-lab-leave.ts";
import { SuitLeave } from "../src/lib/rexonance-suit-leave.ts";
import { readLocalHistoryReturn, rememberLocalHistoryReturn } from "../src/lib/local-history-return.ts";

const filename = new URL(
  "../src/components/transformation-lab/transformation-lab.tsx",
  import.meta.url,
);
const source = ts.createSourceFile(
  filename.pathname,
  readFileSync(filename, "utf8"),
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);

function findBody(node, find) {
  return find(node) ?? ts.forEachChild(node, (child) => findBody(child, find));
}
const byName = (name) => findBody(source, (node) =>
  ts.isVariableDeclaration(node) && node.name.getText(source) === name ? node.initializer : null);
const copy = findBody(source, (node) =>
  ts.isVariableDeclaration(node) && node.name.getText(source) === "copy" ? node.initializer : null,
);
const clock = findBody(source, (node) => {
  if (!ts.isCallExpression(node) || node.expression.getText(source) !== "useEffect") return null;
  const effect = node.arguments[0];
  return effect?.getText(source).includes("advanceLab(") ? effect : null;
});

const evaluate = (fn, scope, file = source) =>
  runInNewContext(
    ts.transpileModule("(" + fn.getText(file) + ")", {
      compilerOptions: { target: ts.ScriptTarget.ESNext },
    }).outputText,
    scope,
  );

const stageFile = new URL("./lab-stage.tsx", filename);
const stage = ts.createSourceFile(
  stageFile.pathname, readFileSync(stageFile, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX,
);

test("a failed lab import keeps retry available when the reader changes form, then mounts the latest one", async () => {
  const effect = findBody(stage, (node) =>
    ts.isCallExpression(node) && node.expression.getText(stage) === "useEffect"
      && node.arguments[0]?.getText(stage).includes("loadLabAssembly(") ? node : null);
  assert.ok(effect);
  assert.equal(effect.arguments[1].elements.some((dep) => dep.getText(stage) === "form"), false);
  const runway = Object.assign(new EventTarget(), { dataset: { form: "standard" } });
  let status, ready, onForm, attempts = 0;
  const mounted = [];
  const mount = evaluate(effect.arguments[0], {
    Event, host: { current: runway }, rider: "far-from", sharedFormClock: false,
    playhead: { current: 1 }, setFallback() {},
    setStatus(value) { status = value; },
    readyCallback: { current(value) { ready = value; } },
    MutationObserver: class {
      constructor(sync) { this.sync = sync; }
      observe(node, options) {
        if (node === runway && options.attributeFilter.includes("data-form")) onForm = this.sync;
      }
      disconnect() { if (onForm === this.sync) onForm = undefined; }
    },
    loadLabConfig: async () => ({ figure: "/middle" }),
    loadLabAssembly: async () => {
      if (++attempts === 1) throw new Error("offline");
      return { mountRexonanceAssembly(node) {
        mounted.push(node.dataset.form);
        Object.assign(node.dataset, { rznLoad: "ready", rznFormLoad: "ready", rznDrawnAt: "1" });
      } };
    },
  }, stage);
  const leave = mount();
  await new Promise(setImmediate);
  assert.equal(status, "error");
  for (const form of ["high", "max", "ultra"]) {
    runway.dataset.form = form;
    onForm?.();
    assert.equal(attempts, 1, "a form change does not start a new import");
    assert.equal(status, "error", form + " must not hide the retry button");
    assert.equal(ready, false);
  }
  leave();
  const finish = mount();
  await new Promise(setImmediate);
  assert.deepEqual(mounted, ["ultra"]);
  assert.equal(status, "ready");
  assert.equal(ready, true);
  finish();
});

test("a failed form without a painted frame offers a retry at any beat and waits for an actual redraw", () => {
  const sync = findBody(stage, (node) =>
    ts.isVariableDeclaration(node) && node.name.getText(stage) === "sync" ? node.initializer : null);
  const dataset = { form: "ultra", rznLoad: "ready", rznFormLoad: "error" };
  const playhead = { current: 0.945 };
  let status, ready;
  const update = evaluate(sync, {
    runway: { dataset }, playhead, setStatus: (value) => { status = value; },
    readyCallback: { current: (value) => { ready = value; } },
  }, stage);
  const check = (expected) => {
    update();
    assert.equal(status, expected);
    assert.equal(ready, expected === "ready");
  };
  // Direct generation (e.g. Meta Unitas Ultra) cannot draw without the artwork.
  check("error");
  playhead.current = 0.62;
  check("error");
  dataset.rznFormLoad = "loading";
  check("loading");
  dataset.rznFormLoad = "ready";
  check("loading");
  dataset.rznDrawnAt = "0.62";
  check("ready");
  // A standard suit already drawn before a later form change can still play.
  dataset.rznFormLoad = "error";
  check("ready");
  playhead.current = 0.945;
  check("error");
  dataset.form = "standard";
  check("ready");
  dataset.rznLoad = "static";
  check("static");
});

function checkLabHistoryReturn({ playing = false, flush = false } = {}) {
  const effect = (expression) => findBody(source, (node) => {
    if (!ts.isCallExpression(node) || node.expression.getText(source) !== "useEffect") return null;
    return node.arguments[0]?.getText(source).includes(expression) ? node.arguments[0] : null;
  });
  const initialUrl = "http://127.0.0.1:8157/transformation-lab?at=0.62&compare=far-from&zoom=head";
  const handlers = new Map();
  const key = "lab-selection-" + playing + "-" + flush;
  let pending;
  const history = {
    state: { __TSR_key: key },
    replaceState(_state, _title, url) {
      assert.ok(flush, "Back should cancel the delayed write");
      view.location.href = url;
    },
  };
  const view = {
    history, location: new URL(initialUrl),
    addEventListener(type, handler) { handlers.set(type, handler); },
    removeEventListener(type) { handlers.delete(type); },
  };
  const scope = {
    URL, URLSearchParams, labSearch, parseLabState, window: view, location: view.location,
    atLab: () => view.location.pathname === "/transformation-lab",
    document: { documentElement: { dataset: {} }, addEventListener() {}, removeEventListener() {} },
    matchMedia: () => ({ matches: false }),
    labPath: { current: null }, urlWriter: { current: null }, current: { current: null },
    stopPlayback: { current: null }, opening: { current: false }, cancelLeave() {},
    setHydrated(value) { scope.hydrated = value; },
    setPlaying(value) { scope.playing = value; },
    setState(value) { scope.state = value; scope.current.current = value; },
    createLabUrlWriter: (history, options) => createLabUrlWriter(history, {
      ...options, schedule(callback) { pending = callback; return 1; }, cancel() { pending = null; },
    }),
    rememberLocalHistoryReturn: (value) => rememberLocalHistoryReturn(value, view),
    readLocalHistoryReturn: () => readLocalHistoryReturn(view),
  };
  const mount = evaluate(effect("createLabUrlWriter(window.history"), scope);
  const queueWrite = evaluate(effect("urlWriter.current?.write"), scope);
  const unmount = mount();
  assert.equal(scope.state.progress, 0.62);
  const next = playing
    ? { ...scope.state, progress: 0.65, speed: 0.25, direction: -1, loop: true }
    : { ...scope.state, progress: 0.945 };
  scope.setPlaying(playing);
  scope.setState(next);
  queueWrite();
  assert.equal(view.location.href, initialUrl);
  if (flush) pending?.();
  const returnUrl = view.location.href;

  scope.location = view.location = new URL("http://127.0.0.1:8157/world");
  history.state = { __TSR_key: "lab-pending-selection-world" };
  handlers.get("popstate")();
  unmount();

  scope.location = view.location = new URL(returnUrl);
  history.state = { __TSR_key: "lab-fresh-entry" };
  const unmountFresh = mount();
  assert.deepEqual(scope.state, parseLabState(view.location.search), "a fresh visit uses the URL");
  unmountFresh();

  history.state = { __TSR_key: key };
  const unmountForward = mount();
  assert.deepEqual(scope.state, next);
  assert.equal(scope.playing, false, "Forward restores a paused moment");
  unmountForward();
}

test("Back and Forward preserve a selection made within the URL write delay", () => {
  checkLabHistoryReturn();
});

test("Back and Forward preserve speed, loop and direction chosen during live comparison", () => {
  checkLabHistoryReturn({ playing: true, flush: true });
  checkLabHistoryReturn({ playing: true });
});

test("copying live freezes the pending rendered moment, link and confirmation together", async () => {
  assert.ok(clock && copy, "use the lab's real scheduler and copy handler");
  const previous = parseLabState(
    "?rider=far-from&form=ultra&compare=meta-unitas&compareForm=ultra&side=b&at=0.62&zoom=head&speed=1.5&loop=1",
  );
  const current = { current: previous };
  const stopPlayback = { current: null };
  const frames = new Map();
  let frameId = 0;
  const runFrame = (time) => {
    const [id, callback] = frames.entries().next().value;
    frames.delete(id);
    callback(time);
  };
  const committed = [];
  const playing = [];
  const copies = [];
  const messages = [];
  let cancelledLeaves = 0;
  const scope = {
    ready: true,
    playing: true,
    direction: 1,
    state: previous, // React is still serving the previous committed event handler.
    current,
    opening: { current: false },
    copyRequest: { current: 0 },
    stopPlayback,
    cancelLeave: () => (cancelledLeaves += 1),
    leaveThen: () => false,
    setState: (state) => committed.push(state),
    setPlaying: (value) => playing.push(value),
    setCopyResult: (result) => messages.push(result),
    advanceLab: (progress, milliseconds) => progress + milliseconds / 12000,
    requestAnimationFrame: (callback) => {
      frames.set(++frameId, callback);
      return frameId;
    },
    cancelAnimationFrame: (id) => frames.delete(id),
    URL,
    labSearch,
    location: { href: "http://127.0.0.1:8157/transformation-lab?at=0.62" },
    navigator: { clipboard: { writeText: async (url) => copies.push(url) } },
  };
  const stop = evaluate(clock, scope)();
  runFrame(100);
  runFrame(133);
  const latest = current.current;
  assert.notEqual(latest.progress, previous.progress);
  assert.equal(frames.size, 1, "another playback frame is queued");

  await evaluate(copy, scope)();
  assert.equal(frames.size, 0, "share stops the playback callback synchronously");
  assert.deepEqual(playing, [false]);
  assert.equal(cancelledLeaves, 1);
  assert.equal(committed.at(-1), latest);
  const shared = parseLabState(new URL(copies[0]).search);
  assert.deepEqual(shared, { ...latest });
  assert.equal(messages.at(-1).state, latest);
  assert.equal(messages.at(-1).ok, true);

  stop();
  assert.equal(stopPlayback.current, null);
});

test("opening the site menu dismisses late opening playback, deferred replay and the active clock", () => {
  const changeMenu = byName("changeMenuOpen");
  assert.ok(changeMenu && ts.isCallExpression(changeMenu), "use the lab's real menu callback");
  for (const control of ["SideMenuLayer", "SideMenuTrigger"]) {
    const element = findBody(source, (node) => ts.isJsxSelfClosingElement(node)
      && node.tagName.getText(source) === control ? node : null);
    assert.ok(element?.attributes.properties.some((attribute) => ts.isJsxAttribute(attribute)
      && attribute.name.getText(source) === "onOpenChange"
      && attribute.initializer?.getText(source) === "{changeMenuOpen}"), control);
  }
  const whenReady = findBody(source, (node) =>
    ts.isCallExpression(node) && node.expression.getText(source) === "useEffect"
      && node.arguments[0]?.getText(source).includes("!ready || !opening.current")
      ? node.arguments[0] : null);
  const state = parseLabState("");
  const menus = [], playing = [];
  let deferred, stops = 0;
  const scope = {
    ready: true, playing: false, direction: 1, state,
    document: { hidden: false }, current: { current: state }, opening: { current: true },
    stopPlayback: { current: () => { stops += 1; } },
    pendingLeave: { current: null }, awaitingLoopEndpoint: { current: false }, setReplayWaiting: () => {},
    stages: { current: null },
    leave: {
      ask: (_stage, finish) => { deferred = finish; return true; },
      cancel: () => { deferred = undefined; },
    },
    setState: (update) => Object.assign(state, update(state)),
    setPlaying: (next) => playing.push(next), setMenuOpen: (next) => menus.push(next),
  };
  for (const name of ["clearLeave", "cancelLeave", "leaveThen"]) {
    scope[name] = evaluate(byName(name).arguments[0], scope);
  }
  const menu = evaluate(changeMenu.arguments[0], scope);
  const ready = evaluate(whenReady, scope);
  const play = evaluate(byName("play"), scope);

  menu(true);    // reader opened the menu before the first images were ready
  ready();       // they finish decoding with the menu still open
  menu(false);   // closing alone must not resume the dismissed autoplay
  ready();
  assert.deepEqual(playing, [false]);
  assert.deepEqual(menus, [true, false]);
  assert.equal(stops, 1);

  state.progress = 1;
  play();        // from the finished suit: wait for the stage's exit
  assert.equal(typeof deferred, "function");
  menu(true);
  assert.equal(deferred, undefined, "a late stage exit must not restart playback");
  menu(false);
  assert.deepEqual(playing, [false, false]);
  assert.equal(stops, 2);
  assert.equal(state.progress, 1);

  state.progress = 0.6;
  play();
  assert.equal(playing.at(-1), true, "a new explicit play is still honored");
});

test("the automatic exit starts once the stage has committed the exact completed playhead", () => {
  const state = parseLabState("?at=0.999&loop=1");
  const stage = new EventTarget();
  const suit = new SuitLeave();
  const leave = createLabLeave();
  const frames = new Map();
  let frameId = 0;
  let stageProgress = state.progress;
  let now = 116.7;
  const requests = [];
  stage.addEventListener(LAB_LEAVE_EVENT, (event) => {
    event.preventDefault();
    requests.push(stageProgress);
    suit.begin("retract", now, event.detail.done);
  });
  const scope = {
    state, playing: true, ready: true, direction: 1,
    current: { current: state }, stopPlayback: { current: null },
    stages: { current: { querySelector: () => stage } },
    pendingLeave: { current: null }, awaitingLoopEndpoint: { current: false }, leave, advanceLab,
    opening: { current: false }, LAB_LEAVE_FROM,
    setReplayWaiting() {},
    setPlaying: (value) => { scope.playing = value; },
    setState: (value) => { scope.state = value; },
    requestAnimationFrame: (callback) => {
      frames.set(++frameId, callback);
      return frameId;
    },
    cancelAnimationFrame: (id) => frames.delete(id),
  };
  for (const name of ["clearLeave", "leaveThen"]) {
    scope[name] = evaluate(byName(name).arguments[0], scope);
  }
  const tick = (time) => {
    const [id, callback] = frames.entries().next().value;
    frames.delete(id);
    callback(time);
  };
  const stop = evaluate(clock, scope)();
  try {
    tick(100);
    tick(116.7);
    assert.equal(scope.state.progress, 1);
    assert.deepEqual(requests, [], "a clock frame cannot start the exit before the stage receives 1");
    assert.equal(suit.step(116.7, stageProgress, true, 1300, 0), "");

    // React visits the child layout effect first, committing the exact endpoint
    // to the stage before the parent layout effect may ask the suit to leave.
    stageProgress = scope.state.progress;
    const commit = findBody(source, (node) => {
      if (!ts.isCallExpression(node) || node.expression.getText(source) !== "useLayoutEffect") return null;
      const effect = node.arguments[0];
      return effect?.getText(source).includes("awaitingLoopEndpoint.current") ? effect : null;
    });
    assert.ok(commit, "use the lab's actual endpoint commit");
    evaluate(commit, scope)();
    assert.deepEqual(requests, [1]);
    assert.equal(suit.step(133.4, stageProgress, true, 1300, 0), "play");
    assert.equal(suit.step(1450, stageProgress, true, 1300, 0), "hold");
    assert.equal(scope.state.progress, 0);
    assert.equal(scope.playing, true);
    assert.equal(frames.size, 1, "the loop resumes without using any elapsed time from the exit");
    tick(1467);
    assert.equal(scope.state.progress, 0, "the first resumed frame starts a fresh clock sample");
    suit.step(1467, 0, true, 1300, 0);

    // A rewind in the next endpoint's commit window uses that same exit and
    // supersedes the loop's continuation without starting a premature exit.
    stageProgress = 0.999;
    scope.current.current = { ...scope.state, progress: stageProgress };
    now = 1484;
    tick(now);
    scope.change = (patch) => { scope.state = { ...scope.state, ...patch }; };
    evaluate(byName("rewind"), scope)();
    assert.equal(scope.pendingLeave.current.kind, "rewind");
    assert.deepEqual(requests, [1]);
    stageProgress = scope.state.progress;
    evaluate(commit, scope)();
    assert.deepEqual(requests, [1, 1]);
    assert.equal(suit.step(1485, stageProgress, true, 1300, 0), "play");
    assert.equal(suit.step(2800, stageProgress, true, 1300, 0), "hold");
    assert.equal(scope.state.progress, 0);
    assert.equal(scope.playing, false);
    assert.equal(frames.size, 0, "rewind replaces the automatic continuation");
  } finally {
    stop();
    leave.cancel();
  }
});
