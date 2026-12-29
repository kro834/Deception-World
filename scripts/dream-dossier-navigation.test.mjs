import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import { DREAM_CHAPTERS } from "../src/lib/dream-chapter-index.ts";

const source = readFileSync(new URL("../src/components/dream-chapter/dream-chapter.tsx", import.meta.url), "utf8");
const file = ts.createSourceFile("dream-chapter.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const chapter = file.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === "DreamChapter");
const navigation = chapter.body.statements.find((node) => ts.isVariableStatement(node)
  && node.declarationList.declarations.some((declaration) => declaration.name.getText(file) === "openDossier"));
assert.ok(navigation, "direct record links are handled by the mounted route's current hash");
const data = {};
runInNewContext(ts.transpileModule(readFileSync(new URL("../src/components/dream-chapter/dream-chapter-data.ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText, {
  exports: data,
  require(specifier) {
    // Shared identities stay real; this fixture still evaluates the dossier data.
    assert.equal(specifier, "../../lib/dream-chapter-index.ts");
    return { DREAM_CHAPTERS };
  },
});

// Exercise the actual card and in-file link callbacks, not a second copy of
// the opening policy. Both kinds of dossier have their own JSX handlers.
function clickHandler(scope, attribute, prefix) {
  function find(node) {
    if (ts.isJsxOpeningElement(node) && node.attributes.properties.some((prop) =>
      prop.name?.getText(file) === attribute && prop.initializer?.getText(file).includes(prefix))) {
      return node.attributes.properties.find((prop) => prop.name?.getText(file) === "onClick")
        ?.initializer.expression.getText(file);
    }
    return ts.forEachChild(node, find);
  }
  const handler = find(scope);
  assert.ok(handler, prefix);
  return handler;
}

function openFragment(hash, { missing = false, outside = false, card = false, returning = null } = {}) {
  class Button {}
  const id = hash.replace(/^#/, "");
  const trigger = Object.assign(new Button(), { id, blur() {} });
  const window = new EventTarget();
  const router = { history: { location: { href: "/dream-chapter#characters" } } };
  const result = { character: null, dolminence: null, menu: true };
  const refs = { character: { current: null }, dolminence: { current: null } };
  const action = card ? `(${clickHandler(chapter, "id", id.startsWith("dream-character-")
    ? "dream-character-" : "dream-dolminence-")})(event);` : "openDossier(hash);";
  runInNewContext(ts.transpileModule(`${navigation.getText(file)}\n${action}`, {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText, {
    useCallback: (callback) => callback, hash,
    window, router, AbortController, readDreamDialogReturn: () => returning, pendingDossier: { current: null },
    event: { currentTarget: trigger, detail: 1 },
    item: data.DREAM_CHARACTERS.find((item) => id === `dream-character-${item.id}`),
    record: data.DREAM_DOLMINENCE.find((item) => id === `dream-dolminence-${item.id}`),
    DREAM_CHARACTERS: data.DREAM_CHARACTERS, DREAM_DOLMINENCE: data.DREAM_DOLMINENCE,
    // Simulate a streamed copy preceding the hydrated card in document order.
    document: { getElementById: () => new Button() },
    CSS: { escape: (id) => id },
    HTMLButtonElement: Button,
    pageRef: { current: {
      querySelector: (selector) =>
        !missing && !outside && selector === `#${hash.replace(/^#/, "")}` ? trigger : null,
      contains: (item) => item === trigger && !outside,
    } },
    characterTriggerRef: refs.character, dolminenceTriggerRef: refs.dolminence,
    setCharacter: (value) => { result.character = value; },
    setDolminenceRecord: (value) => { result.dolminence = value; },
    setCharacterOpenedByKeyboard: (value) => { result.characterKeyboard = value; },
    setDolminenceOpenedByKeyboard: (value) => { result.dolminenceKeyboard = value; },
    setMenuOpen: (value) => { result.menu = value; },
  });
  return { result, refs, trigger, window, router };
}

for (const [group, prefix, entry] of [
  ["character", "dream-character-", data.DREAM_CHARACTERS[0]],
  ["dolminence", "dream-dolminence-", data.DREAM_DOLMINENCE[0]],
]) {
  test(`${group}: a second card waits for the first dialog's delayed Back`, async () => {
    const { promise, resolve } = Promise.withResolvers();
    const returning = { ready: promise, matches: () => true };
    const ui = openFragment(prefix + entry.id, { card: true, returning });
    assert.equal(ui.result[group], null, "the old entry must not be adopted before Back lands");
    resolve(true);
    await promise;
    assert.equal(ui.result[group], entry);
    assert.equal(ui.refs[group].current, ui.trigger);
    assert.equal(ui.result[`${group}Keyboard`], false);
  });

  test(`${group}: a later action or a failed return supersedes a pending dossier`, async () => {
    for (const reason of ["click", "keydown", "pagehide", "failed", "another-entry"]) {
      const { promise, resolve } = Promise.withResolvers();
      const returning = { ready: promise, matches: () => reason !== "another-entry" };
      const ui = openFragment("#" + prefix + entry.id, { returning });
      ui.window.dispatchEvent(new Event(reason));
      resolve(reason !== "failed");
      await promise;
      assert.equal(ui.result[group], null, reason);
    }
  });
}

test("all seven precise record hashes open the existing dossier and retain its own return trigger", () => {
  for (const character of data.DREAM_CHARACTERS) {
    const ui = openFragment(`dream-character-${character.id}`);
    assert.equal(ui.result.character, character);
    assert.equal(ui.result.dolminence, null);
    assert.equal(ui.refs.character.current, ui.trigger);
    assert.equal(ui.result.characterKeyboard, true);
    assert.equal(ui.result.menu, false);
  }
  for (const record of data.DREAM_DOLMINENCE) {
    const ui = openFragment(`#dream-dolminence-${record.id}`);
    assert.equal(ui.result.dolminence, record);
    assert.equal(ui.result.character, null);
    assert.equal(ui.refs.dolminence.current, ui.trigger);
    assert.equal(ui.result.dolminenceKeyboard, true);
  }
  const keiya = openFragment("dream-character-keiya").result.character;
  assert.ok(keiya.sections.some((section) => section.items?.some((item) => item.name === "魔力ねじれ")),
    "the matched modal-only phrase is now rendered in the opened record");
});

test("ordinary, malformed, unknown or absent fragment targets never open a dossier", () => {
  for (const hash of ["", "characters", "dolminence", "dream-case-5", "%ZZ", "dream-character-unknown", "dream-dolminence-keiya"]) {
    const ui = openFragment(hash);
    assert.equal(ui.result.character, null);
    assert.equal(ui.result.dolminence, null);
    assert.equal(ui.result.menu, true);
  }
  for (const options of [{ missing: true }, { outside: true }]) {
    assert.equal(openFragment("dream-character-keiya", options).result.character, null);
  }
  assert.match(source, /useRouterState\(\{ select: \(state\) => state.location.hash \}\)/);
  assert.match(source, /openDossier\(dossierHash\);\s*\}, \[dossierHash, openDossier\]\)/);
});

test("quick search can reopen the same file, but returning to its page cannot", () => {
  const effects = chapter.body.statements.filter((node) =>
    node.getText(file).startsWith("useEffect(") && node.getText(file).includes("openDossier"));
  for (const dossierHash of ["dream-character-keiya", "dream-dolminence-lord-knight"]) {
    const listeners = new Map();
    const listen = (name, callback) => {
      listeners.set(name, callback);
      return () => listeners.delete(name);
    };
    const opened = [], cleanup = [];
    const page = { href: `/dream-chapter#${dossierHash}`, hash: dossierHash, state: { __TSR_key: "page" } };
    const copy = { ...page, state: { __TSR_key: "copy", dreamDialogEntry: "dialog" } };
    const router = { subscribe: listen, history: { subscribe: (fn) => listen("history", fn) } };
    runInNewContext(ts.transpileModule(effects.map((node) => node.getText(file)).join("\n"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS },
    }).outputText, {
      router, dossierHash, openDossier: (hash) => opened.push(hash),
      useEffect: (fn) => cleanup.push(fn()),
    });
    const navigate = (fromLocation, toLocation, type) => {
      listeners.get("onBeforeNavigate")?.({ fromLocation, toLocation });
      if (type) listeners.get("history")?.({ action: { type }, location: toLocation });
      listeners.get("onResolved")?.({ fromLocation, toLocation });
    };
    navigate(page, copy, "PUSH");
    navigate(copy, page, "BACK");
    navigate(page, page, "BACK"); // Back beat the dialog's first render.
    navigate(copy, copy);
    navigate(page, { ...page, href: "/dream-chapter?guide=1#" + dossierHash });
    assert.deepEqual(opened, []);
    navigate(page, page); // TanStack reloads an identical selection without a push.
    assert.deepEqual(opened, [dossierHash]);
    cleanup.forEach((stop) => stop?.());
    assert.equal(listeners.size, 0);
  }
});

function mountDialog(name, record, keyboard = true, hash = "#characters") {
  const fn = file.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === name);
  const helpers = file.statements.filter((node) => ts.isFunctionDeclaration(node) &&
    ["dossierLinkDismissal", "settleDossierFocus"].includes(node.name?.text));
  const exports = {};
  const events = [], frames = [], subscribers = new Set();
  const window = Object.assign(new EventTarget(), {
    location: { hash }, requestAnimationFrame: (callback) => frames.push(callback),
  });
  const document = { body: {}, activeElement: null };
  let cleanup, refIndex = 0;
  class Element {
    constructor(label) { this.label = label; this.isConnected = true; }
    focus() {
      events.push(`focus:${this.label}`);
      document.activeElement = this;
      window.dispatchEvent(new Event("focusin"));
    }
    blur() {
      events.push(`blur:${this.label}`);
      if (document.activeElement === this) document.activeElement = document.body;
    }
  }
  const trigger = new Element("trigger"), close = new Element("close");
  document.activeElement = trigger;
  const dialog = Object.assign(new Element("dialog"), {
    open: false,
    showModal() { this.open = true; events.push("show"); },
    close() { this.open = false; document.activeElement = document.body; events.push("dialog-close"); },
  });
  const jsx = (type, props) => ({ type, props });
  runInNewContext(ts.transpileModule(`${helpers.map((node) => node.getText(file)).join("\n")}\n${fn.getText(file)}\nexports.Dialog = ${name};`, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, {
    exports, require: () => ({ jsx, jsxs: jsx }),
    useRef: () => ({ current: [dialog, close][refIndex++] }),
    useEffect: (effect) => { cleanup = effect(); },
    useRouter: () => ({ history: { subscribe: (subscriber) => {
      subscribers.add(subscriber);
      return () => subscribers.delete(subscriber);
    } } }),
    lockDreamViewport: () => { events.push("lock"); return () => events.push("unlock"); },
    claimDreamDialogEntry: () => {
      events.push("claim-entry");
      return (reason) => events.push(reason ? `release-entry:${reason}` : "release-entry");
    },
    settlePickupScroll: () => () => events.push("stop-settling"),
    noteBackdropPress: () => {}, pressBeganOnBackdrop: () => false,
    document, window, AbortController, HTMLElement: Element,
    DossierContent: () => {}, DolminenceContent: () => {},
  });
  const tree = exports.Dialog({ character: record, record, openedByKeyboard: keyboard,
    trigger, onClose: () => events.push("close-state") });
  function follow(href, options = {}) {
    const content = name === "CharacterDialog" ? "DossierContent" : "DolminenceContent";
    const component = file.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === content);
    const handler = clickHandler(component, "href", href === "#relations" ? href : "#dream-chronicle-event-");
    runInNewContext(`(${handler})(event)`, {
      onClose: tree.props.children.props.children[1].props.onClose,
      event: { button: 0, currentTarget: { hash: href }, ...options },
    });
  }
  return { events, dialog, tree, follow, frames, window, document, trigger,
    cleanup: (beforePaint) => { cleanup(); beforePaint?.(); frames.splice(0).forEach((fn) => fn()); },
    history: (type) => subscribers.forEach((fn) => fn({ action: { type } })), subscribers };
}

for (const [name, record] of [["CharacterDialog", data.DREAM_CHARACTERS[1]], ["DolminenceDialog", data.DREAM_DOLMINENCE[0]]]) {
  test(`${name}: a link to the current fragment leaves no orphan history entry`, () => {
    for (const href of ["#relations", "#dream-chronicle-event-2"]) {
      const ui = mountDialog(name, record, true, href);
      // The stable-fragment listener prevents a second native navigation.
      ui.frames.push(() => ui.events.push("align-fragment"));
      ui.follow(href, { defaultPrevented: true });
      assert.ok(ui.events.includes("close-state"));
      ui.cleanup();
      assert.ok(ui.events.includes("release-entry:revisit"), "only the actual Back should wait for alignment");
      assert.ok(ui.events.indexOf("release-entry:revisit") < ui.events.indexOf("align-fragment"),
        "a launcher pressed before paint must already see the closing traversal");
      assert.ok(!ui.events.includes("focus:trigger"), "the link destination keeps focus");

      const other = mountDialog(name, record);
      other.follow(href);
      other.cleanup();
      assert.ok(other.events.includes("release-entry:navigation"), "a new fragment owns the next entry");
    }
  });

  test(`${name}: opening a related link in another tab keeps this file open`, () => {
    for (const options of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
      const ui = mountDialog(name, record);
      ui.follow("#relations", options);
      assert.ok(!ui.events.includes("close-state"));
      ui.cleanup();
    }
  });

  test(`${name}: direct opening, Escape and explicit close preserve keyboard return focus`, () => {
    const ui = mountDialog(name, record);
    assert.equal(ui.dialog.open, true);
    assert.ok(ui.events.includes("focus:close"));
    // Owner, 2026-12-12 (「1はやって」): the file takes its own history entry,
    // claimed before the lock freezes the reader's offset.
    assert.deepEqual(ui.events.slice(0, 3), ["claim-entry", "show", "lock"]);
    let prevented = false;
    ui.tree.props.onCancel({ preventDefault: () => { prevented = true; } });
    assert.equal(prevented, true);
    assert.ok(ui.events.includes("close-state"));
    ui.cleanup();
    assert.equal(ui.dialog.open, false);
    assert.ok(ui.events.includes("focus:trigger"));
    assert.equal(ui.subscribers.size, 0);
    // Escape/× give the entry back after the unlock, so no stray entry remains.
    assert.ok(ui.events.indexOf("release-entry") > ui.events.indexOf("unlock"));
    const closeUi = mountDialog(name, record);
    closeUi.tree.props.children.props.children[0].props.onClick({ detail: 0 });
    assert.ok(closeUi.events.includes("close-state"));
    closeUi.cleanup();
    assert.ok(closeUi.events.includes("focus:trigger"));
    assert.equal(closeUi.events.filter((event) => event === "release-entry").length, 1);
  });

  test(`${name}: a later action wins over the old opener's pending focus`, () => {
    for (const reason of ["pointerdown", "keydown", "click", "focusin", "pagehide", "taken", "gone"]) {
      const ui = mountDialog(name, record);
      const activations = [true];
      ui.tree.props.onCancel({ preventDefault() {} });
      ui.cleanup(() => {
        if (reason === "taken") ui.document.activeElement = {};
        else if (reason === "gone") ui.trigger.isConnected = false;
        else ui.window.dispatchEvent(new Event(reason));
        // Pending launchers may disable their button, leaving focus on body.
        // A stale focusin on another card makes them cancel the new opening.
        ui.window.addEventListener("focusin", () => activations.push(false));
      });
      assert.deepEqual(activations, [true], reason);
      assert.ok(!ui.events.includes("focus:trigger"), reason);
    }
    const ui = mountDialog(name, record, false);
    ui.cleanup(() => {
      ui.window.dispatchEvent(new Event("keydown"));
      ui.trigger.focus();
    });
    assert.equal(ui.document.activeElement, ui.trigger, "a new keyboard visit is not blurred");
  });

  test(`${name}: browser history cancels settling and releases the old page without restoring its trigger`, () => {
    for (const action of ["BACK", "FORWARD", "GO"]) {
      const ui = mountDialog(name, record);
      ui.events.length = 0;
      ui.history(action);
      assert.deepEqual(ui.events.slice(0, 4), ["stop-settling", "dialog-close", "unlock", "close-state"]);
      ui.cleanup();
      assert.ok(!ui.events.includes("focus:trigger"));
      assert.equal(ui.subscribers.size, 0);
      // The traversal already left the entry; release only forgets it.
      assert.deepEqual(ui.events.filter((event) => event.startsWith("release-entry")), ["release-entry"]);
    }
  });

  test(`${name}: ordinary pointer openings retain their original focus behavior`, () => {
    const ui = mountDialog(name, record, false);
    assert.ok(ui.events.includes("focus:dialog"));
    assert.ok(!ui.events.includes("focus:close"));
    ui.cleanup();
    assert.ok(!ui.events.includes("focus:trigger"));
  });
}
