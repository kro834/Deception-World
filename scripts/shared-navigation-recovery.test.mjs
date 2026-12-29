import * as menuPageContext from "../src/lib/menu-page-context.ts";
import { LATEST_PUBLISHED_EPISODE } from "../src/lib/episode-route-meta.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { watchSideMenuSwipeLifecycle } from "../src/lib/side-menu-swipe-lifecycle.js";

const nativeRequire = createRequire(import.meta.url);
function load(path, require, globals = {}) {
  const exports = {};
  const source = readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  runInNewContext(
    ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    }).outputText,
    { exports, require, ...globals },
  );
  return exports;
}

function walk(node, predicate) {
  if (!node || typeof node !== "object") return null;
  if (predicate(node)) return node;
  for (const child of [node.props?.children].flat(Infinity)) {
    const found = walk(child, predicate);
    if (found) return found;
  }
  return null;
}

function mountMenu({ pageTop = null, locationTop = null, groupHeight = 600, clock = null } = {}) {
  const effects = [];
  const cleanups = [];
  const changes = [];
  const stateUpdates = [];
  const window = new EventTarget();
  window.innerWidth = 834;
  window.innerHeight = 900;
  const watched = new Map();
  const records = [];
  let flushMutations = () => {};
  class MutationObserver {
    constructor(callback) {
      flushMutations = () => callback(this.takeRecords());
    }
    observe(target, options) {
      assert.ok(!options.subtree, "the menu must not watch the whole page");
      watched.set(target, options);
    }
    takeRecords() {
      return records.splice(0);
    }
    disconnect() {
      watched.clear();
      this.takeRecords();
    }
  }
  const document = Object.assign(new EventTarget(), {
    documentElement: { dataset: {} },
    querySelector: () => null,
    querySelectorAll: () => [],
  });
  class Element extends EventTarget {
    isConnected = true;
    #inert = false;
    inertWrites = 0;
    get inert() {
      return this.#inert;
    }
    set inert(value) {
      this.inertWrites++;
      this.#inert = value;
      if (watched.get(this)?.attributeFilter?.includes("inert"))
        records.push({ type: "attributes", target: this, attributeName: "inert" });
    }
    matches(selector) {
      return selector.split(", ").includes(this.selector);
    }
    append(child) {
      child.parentElement?.removeChild(child);
      child.isConnected = true;
      child.parentElement = this;
      this.children.push(child);
      if (watched.get(this)?.childList)
        records.push({ type: "childList", target: this, addedNodes: [child], removedNodes: [] });
    }
    removeChild(child) {
      child.isConnected = false;
      child.parentElement = null;
      this.children.splice(this.children.indexOf(child), 1);
      if (watched.get(this)?.childList)
        records.push({ type: "childList", target: this, addedNodes: [], removedNodes: [child] });
    }
    style = {
      removeProperty(name) {
        delete this[name];
      },
    };
    children = [];
    focus(options) {
      this.focusOptions = options;
      document.activeElement = this;
    }
    blur() {
      if (document.activeElement === this) document.activeElement = document.body;
    }
  }
  const opener = new Element();
  const close = new Element();
  const panel = new Element();
  panel.dataset = {};
  panel.scrollTop = 0;
  let capturedPointer = null;
  panel.setPointerCapture = (id) => {
    capturedPointer = id;
  };
  panel.hasPointerCapture = (id) => capturedPointer === id;
  panel.releasePointerCapture = () => {
    capturedPointer = null;
  };
  panel.getBoundingClientRect = () => ({ top: 0, bottom: 320 });
  panel.contains = (node) => node === panel || node === close;
  panel.ownerDocument = document;
  document.body = new Element();
  const main = new Element();
  document.body.append(main);
  main.append(panel);
  main.append(opener);
  const frame = new Element();
  frame.inert = true;
  main.append(frame);
  document.activeElement = opener;
  const group = {
    getBoundingClientRect: () => ({ top: 200 - panel.scrollTop, height: groupHeight }),
  };
  const row = (top, href) =>
    top === null
      ? null
      : {
          getAttribute: (name) => name === "href" ? href : null,
          getBoundingClientRect: () => ({
            top: top - panel.scrollTop,
            bottom: top + 48 - panel.scrollTop,
          }),
          closest: () => group,
        };
  const pageRow = row(pageTop, "/riders/saga");
  const locationRow = row(locationTop, "/world#riders");
  panel.querySelectorAll = () => [];
  panel.querySelector = (selector) => {
    if (selector.includes('aria-current="page"')) return pageRow;
    if (selector.includes('aria-current="location"')) return locationRow;
    if (selector === ".side-panel-head") return { getBoundingClientRect: () => ({ bottom: 84 }) };
    if (selector === ".side-panel-close") return close;
    return null;
  };
  window.sessionStorage = { getItem: () => null };
  // The orbit's header band is the panel's scroll padding (2026-12-17, B1).
  window.getComputedStyle = () => ({
    paddingBottom: "24px",
    scrollPaddingTop: "84px",
    visibility: "visible",
  });
  if (clock) window.performance = { now: () => clock.now, timeOrigin: 0 };
  window.requestAnimationFrame = () => 1;
  window.cancelAnimationFrame = () => {};
  window.clearTimeout = clearTimeout;
  window.setTimeout = setTimeout;
  const module = load(
    "src/components/world/world-chrome.tsx",
    (name) => {
      if (name === "react")
        return {
          useEffect: (effect) => effects.push(effect),
          useLayoutEffect: (effect) => effects.push(effect),
          useState: (initial) => [initial, (value) => stateUpdates.push(value)],
          useRef: (current) => ({ current }),
        };
      if (name === "react/jsx-runtime")
        return {
          jsx: (type, props) => ({ type, props }),
          jsxs: (type, props) => ({ type, props }),
        };
      if (name === "@tanstack/react-router")
        return {
          useRouter: () => ({ history: { subscribe: () => () => {} } }),
          useRouterState: ({ select }) =>
            select({ location: { pathname: "/world", hash: "records" } }),
        };
      if (name === "@/lib/side-menu-swipe-lifecycle.js") return { watchSideMenuSwipeLifecycle };
      if (name === "@/lib/viewport-scroll-lock.js")
        return { acquireViewportScrollLock: () => () => {} };
      if (name === "./dossier-nav")
        return { RIDER_NAV: [], RIKUEI_NAV: [], RELATED_NAV: [] };
      // Owner (2026-10-27): exercise the real extracted menu helper in this fixture.
      if (name === "@/lib/menu-page-context") return menuPageContext;
      if (name === "@/lib/episode-route-meta") return { LATEST_PUBLISHED_EPISODE };
      if (name === "@/lib/thumbnail-images") return { launcherTile: () => undefined };
      return {};
    },
    { window, document, HTMLElement: Element, Node: Element, MutationObserver },
  );
  const tree = module.SideMenuLayer({ open: true, onOpenChange: (open) => changes.push(open) });
  walk(tree, (node) => node.props?.id === "site-side-panel").props.ref.current = panel;
  const closeButton = walk(tree, (node) => node.props?.["aria-label"] === "メニューを閉じる");
  for (const effect of effects) {
    const cleanup = effect();
    if (typeof cleanup === "function") cleanups.push(cleanup);
  }
  return {
    Element,
    flushMutations,
    watched,
    main,
    frame,
    panel,
    window,
    menuProps: walk(tree, (node) => node.props?.id === "site-side-panel").props,
    replayLink: walk(tree, (node) => node.props?.search?.opening === true).props,
    closeProps: closeButton.props,
    scrimProps: walk(tree, (node) => node.props?.className === "side-panel-scrim").props,
    announcementProps: walk(tree, (node) => node.props?.id === "site-announcement-dialog").props,
    announcementTrigger: walk(
      tree,
      (node) => node.props?.["aria-controls"] === "site-announcement-dialog",
    ).props,
    stateUpdates,
    pageRow,
    locationRow,
    close,
    opener,
    document,
    changes,
    closeBy: (detail) => {
      document.activeElement = close;
      closeButton.props.onClick({ detail, currentTarget: close });
      cleanups.forEach((cleanup) => cleanup());
    },
    unmount: () => cleanups.forEach((cleanup) => cleanup()),
  };
}

test("an open menu also isolates late siblings and an archive that finishes loading", () => {
  const menu = mountMenu();
  const footer = new menu.Element();
  menu.document.body.append(footer);
  menu.frame.inert = false;
  const dialog = new menu.Element();
  dialog.selector = "dialog";
  menu.main.append(dialog);
  menu.flushMutations();
  assert.equal(footer.inert, true);
  assert.equal(menu.frame.inert, true);
  assert.equal(menu.opener.inert, true);
  assert.equal(dialog.inert, false);
  assert.equal(menu.panel.inert, false);
  assert.equal(menu.main.inert, false);
  menu.flushMutations();
  menu.closeBy(0);
  assert.equal(menu.watched.size, 0);
  assert.equal(menu.opener.inert, false);
  assert.equal(footer.inert, false);
  assert.equal(menu.frame.inert, false);
});

test("menu cleanup respects existing and later inert owners, even before observer delivery", () => {
  const menu = mountMenu();
  const late = new menu.Element();
  menu.main.append(late);
  menu.flushMutations();
  assert.equal(late.inert, true);
  late.inert = true;
  menu.flushMutations();
  menu.opener.inert = true;
  menu.unmount();
  assert.equal(menu.frame.inert, true);
  assert.equal(late.inert, true);
  assert.equal(menu.opener.inert, true);
  assert.equal(menu.watched.size, 0);
});

test("menu portals release only their own inert state when moved, removed or reattached", () => {
  const menu = mountMenu();
  const body = menu.document.body;
  const control = new menu.Element();
  const dialog = new menu.Element();
  dialog.selector = "dialog";
  menu.main.append(dialog);
  body.append(control);
  menu.flushMutations();
  assert.equal(control.inert, true);
  body.append(control);
  menu.flushMutations();
  assert.equal(control.inertWrites, 1, "reordering a background control keeps it inert");
  dialog.append(control);
  menu.flushMutations();
  assert.equal(control.inert, false, "an announcement can use the portalled control");
  body.append(control);
  menu.flushMutations();
  assert.equal(control.inert, true);
  body.removeChild(control);
  menu.flushMutations();
  assert.equal(control.inert, false);
  const writesAfterRemoval = control.inertWrites;
  menu.opener.inert = true;
  dialog.append(menu.opener);
  menu.flushMutations();
  assert.equal(menu.opener.inert, true, "another owner's lock survives the move");
  menu.unmount();
  assert.equal(control.inertWrites, writesAfterRemoval, "no stale release on menu close");
  assert.equal(menu.opener.inert, true);
});

test("the menu never observes the inert attribute of its own controls or unrelated markup", () => {
  const menu = mountMenu();
  for (const selector of ["dialog", ".side-panel-scrim", "script", "style", "link"]) {
    const node = new menu.Element();
    node.selector = selector;
    menu.main.append(node);
    menu.flushMutations();
    assert.equal(node.inert, false, selector);
    assert.equal(menu.watched.has(node), false, selector);
  }
  assert.equal(menu.watched.has(menu.panel), false);
  menu.unmount();
});

test("a detached menu never isolates the arriving route while cleanup is pending", () => {
  const menu = mountMenu();
  menu.panel.isConnected = false;
  const nextPage = new menu.Element();
  menu.document.body.append(nextPage);
  menu.flushMutations();
  assert.equal(nextPage.inert, false);
  menu.unmount();
  assert.equal(menu.opener.inert, false);
  assert.equal(menu.watched.size, 0);
});

test("keyboard closing restores the trigger after a pointer-opened menu", () => {
  const menu = mountMenu();
  menu.closeBy(0);
  assert.equal(menu.document.activeElement, menu.opener);
  assert.equal(menu.opener.focusOptions.preventScroll, true);
  assert.deepEqual(menu.changes, [false]);
  assert.equal(menu.document.documentElement.dataset.sideMenuOpen, undefined);
});

// Owner, 2026-12-17 (O4): a close by touch hands focus back to the menu
// button, so VoiceOver keeps the reader's place, replacing the old blur. The
// ring stays off after a tap: focusVisible: false, rings only on :focus-visible.
test("pointer closing returns focus to the trigger without a keyboard focus ring", () => {
  const menu = mountMenu();
  menu.closeBy(1);
  assert.equal(menu.document.activeElement, menu.opener);
  assert.equal(menu.opener.focusOptions.preventScroll, true);
  assert.equal(menu.opener.focusOptions.focusVisible, false);
  assert.equal(menu.document.documentElement.dataset.sideMenuOpen, undefined);
});

// C1 (2026-12-17): the second tap of a double tap on the menu button lands
// on the close button that sits where the button was, or on the scrim, and
// closed the menu it had just opened.
test("a double tap's second tap closes nothing; a reader's later tap does", () => {
  const clock = { now: 1000 };
  const menu = mountMenu({ clock });
  const tap = (props, press, click) => {
    menu.menuProps.onPointerDownCapture({ timeStamp: press });
    props.onClick({ detail: 1, timeStamp: click, currentTarget: menu.close });
  };
  // Stamped before the menu was on screen (queued behind a busy opening),
  // and 300ms after it: both are the same double tap.
  tap(menu.closeProps, 900, 1290);
  tap(menu.closeProps, 1300, 1360);
  menu.scrimProps.onPointerDownCapture({ timeStamp: 1120 });
  menu.scrimProps.onClick({ detail: 1, timeStamp: 1180 });
  assert.deepEqual(menu.changes, []);
  // A keyboard press is never held back.
  menu.closeProps.onClick({ detail: 0, timeStamp: 1100, currentTarget: menu.close });
  assert.deepEqual(menu.changes, [false]);
  // Nor is a click with no press of its own (assistive technology).
  menu.closeProps.onClick({ detail: 1, timeStamp: 1150, currentTarget: menu.close });
  assert.deepEqual(menu.changes, [false, false]);
  // Past the settle time, a tap closes as before.
  tap(menu.closeProps, 1400, 1460);
  menu.scrimProps.onPointerDownCapture({ timeStamp: 1500 });
  menu.scrimProps.onClick({ detail: 1, timeStamp: 1540 });
  assert.deepEqual(menu.changes, [false, false, false, false]);
  menu.unmount();
});

test("a double tap's second tap starts no swipe", () => {
  const clock = { now: 1000 };
  const menu = mountMenu({ clock });
  const swipe = (start) => {
    const pointer = { pointerId: 3, pointerType: "touch", isPrimary: true, clientX: 50, clientY: 200 };
    menu.menuProps.onPointerDown({ ...pointer, timeStamp: start });
    menu.menuProps.onPointerMove({ ...pointer, clientX: 160, timeStamp: start + 40 });
    menu.menuProps.onPointerUp({ ...pointer, clientX: 170, timeStamp: start + 60 });
  };
  swipe(1200);
  assert.equal(menu.panel.style.translate, undefined);
  assert.deepEqual(menu.changes, []);
  swipe(1400);
  assert.deepEqual(menu.changes, [false]);
  menu.unmount();
});

test("closing during route settling releases the menu lock without changing the cover", () => {
  const menu = mountMenu();
  const { dataset } = menu.document.documentElement;
  dataset.routeCover = "settling";
  assert.equal(dataset.sideMenuOpen, "true");
  menu.closeBy(0);
  assert.equal(dataset.sideMenuOpen, undefined);
  assert.equal(dataset.routeCover, "settling");
  assert.equal(menu.document.activeElement, menu.opener);
});

for (const phase of ["covering", "revealing"]) {
  test(`menu cleanup leaves the scroll lock with the ${phase} route cover`, () => {
    const menu = mountMenu();
    const { dataset } = menu.document.documentElement;
    dataset.routeCover = phase;
    menu.closeBy(1);
    assert.equal(dataset.sideMenuOpen, "true");
    assert.equal(dataset.routeCover, phase);
  });
}

test("opening replay ignores modified, non-primary and already handled clicks", () => {
  const menu = mountMenu();
  const writes = [];
  menu.window.sessionStorage.setItem = (...args) => writes.push(args);
  for (const key of ["metaKey", "ctrlKey", "shiftKey", "altKey", "defaultPrevented"]) {
    menu.replayLink.onClick({ button: 0, [key]: true });
  }
  menu.replayLink.onClick({ button: 1 });
  assert.deepEqual(writes, []);
  assert.deepEqual(menu.changes, []);
  menu.unmount();
});

for (const storage of ["available", "blocked"]) {
  test(`opening replay closes the menu once with session storage ${storage}`, () => {
    const menu = mountMenu();
    const writes = [];
    menu.window.sessionStorage.setItem = (...args) => {
      writes.push(args);
      if (storage === "blocked") throw new Error("Storage unavailable");
    };
    menu.replayLink.onClick({ button: 0 });
    assert.deepEqual(writes, [["dw-opening-replay", "1"]]);
    assert.deepEqual(menu.changes, [false]);
    menu.unmount();
  });
}

test("a queued native close cannot dismiss a reopened announcement", () => {
  const menu = mountMenu();
  const dialog = { open: true };
  menu.announcementTrigger.onClick({ detail: 0 });
  menu.announcementProps.onCancel({ preventDefault() {} });
  menu.announcementTrigger.onClick({ detail: 0 });
  assert.equal(menu.stateUpdates.at(-1), true);
  menu.stateUpdates.length = 0;
  menu.announcementProps.onClose({ currentTarget: dialog });
  assert.deepEqual(menu.stateUpdates, []);
  dialog.open = false;
  menu.announcementProps.onClose({ currentTarget: dialog });
  assert.deepEqual(menu.stateUpdates, [false]);
  assert.deepEqual(menu.changes, []);
  menu.unmount();
});

test("short landscape shows the current World location even when its group is too tall", () => {
  const menu = mountMenu({ locationTop: 640 });
  assert.equal(menu.panel.scrollTop, 392);
  const bounds = menu.locationRow.getBoundingClientRect();
  assert.ok(bounds.top >= 84 && bounds.bottom <= 320 - 24);
  menu.unmount();
});

test("a current dossier file keeps priority over a section marker", () => {
  const menu = mountMenu({ pageTop: 800, locationTop: 640 });
  assert.equal(menu.panel.scrollTop, 552);
  assert.equal(menu.pageRow.getBoundingClientRect().bottom, 296);
  menu.unmount();
});

test("a group that fits still opens with its heading below the sticky panel head", () => {
  const menu = mountMenu({ locationTop: 320, groupHeight: 180 });
  // Owner (2026-10-21): the kicker clears the head's fade. 2026-12-17 (B1):
  // the orbit's head is a 0px anchor and its header band is the panel's
  // scroll padding (84px here, notch included); the group rests one row gap
  // under the band, 84 + 8 = 92, where the head's own 0 + 36 left the kicker
  // under the band on a phone.
  assert.equal(menu.panel.scrollTop, 108);
  assert.equal(menu.locationRow.getBoundingClientRect().top, 212);
  menu.unmount();
});

test("a group taller than the screen keeps its current row in view, the kicker under the head", () => {
  const menu = mountMenu({ locationTop: 640, groupHeight: 900 });
  assert.equal(menu.panel.scrollTop, 392);
  menu.unmount();
});

function NativeLink({ to, hash, children, ...props }) {
  return React.createElement("a", { ...props, href: `${to}${hash ? `#${hash}` : ""}` }, children);
}

function recoveryMarkup(recent) {
  const { RecoveryTiles } = load("src/components/library/recovery-tiles.tsx", (name) => {
    if (name === "@tanstack/react-router") return { Link: NativeLink };
    if (name === "@/components/shared-navigation-context") return { useLoadGate: () => ({}) };
    if (name === "@/lib/library-data")
      return {
        LIBRARY_ENTRIES: [
          { id: "realm", path: "/riders/realm", hash: "dossier-profile", title: "レルム" },
        ],
      };
    if (name === "@/lib/record-art") return { pathArt: () => ({ src: "/portrait.webp" }) };
    if (name === "@/lib/record-images") return { recordImage: (src) => ({ src }) };
    if (name === "./library-store") return { useLibraryStore: () => ({ saved: { recent } }) };
    if (name.endsWith("?url")) return { default: "sheet.css" };
    return nativeRequire(name);
  });
  const { NotFoundComponent } = load("src/lib/error-component.tsx", (name) => {
    if (name === "@/components/library/recovery-tiles") return { RecoveryTiles };
    if (name === "@/lib/still-pictures") return { STILL_RIDER_PRELOADS: [] };
    if (name === "lucide-react") return { TriangleAlert: () => null };
    if (name.endsWith("?url")) return { default: "sheet.css" };
    return nativeRequire(name);
  });
  return renderToStaticMarkup(React.createElement(NotFoundComponent));
}

for (const [name, recent, expected] of [
  ["no saved history", [], "/library"],
  ["a valid recent file", [{ id: "realm" }], "/riders/realm#dossier-profile"],
  ["a removed recent file", [{ id: "missing" }], "/library"],
]) {
  test(`404 offers three native recovery destinations with ${name}`, () => {
    const html = recoveryMarkup(recent);
    // The three doors, and the site's name in the header.
    const doors = html.slice(html.indexOf("<nav"));
    assert.equal((html.match(/<a\b/g) ?? []).length, 4);
    assert.equal((doors.match(/<a\b/g) ?? []).length, 3);
    assert.equal((doors.match(/href="\/world"/g) ?? []).length, 1);
    assert.equal((html.match(/href="\/search"/g) ?? []).length, 1);
    assert.ok(html.includes(`href="${expected}"`));
    assert.match(html, /<h1 id="not-found-heading">記録が見つかりません。<\/h1>/);
    assert.match(html, /<nav class="recovery-tiles" aria-label="次に開く資料">/);
  });
}

test("download explains source-code scope without changing archive or retry destinations", () => {
  const { Route } = load("src/routes/download.tsx", (name) => {
    if (name === "@tanstack/react-router")
      return { createFileRoute: () => (options) => options, Link: NativeLink };
    if (name === "@/lib/world-head")
      return { createWorldHead: (head) => ({ ...head, links: head.stylesheetLinks }) };
    if (name === "@/lib/still-pictures") return { STILL_RIDER_PRELOADS: [] };
    if (name.endsWith("?url")) return { default: "sheet.css" };
    return nativeRequire(name);
  });
  const html = renderToStaticMarkup(React.createElement(Route.component));
  assert.match(
    html,
    /href="https:\/\/github\.com\/kro834\/Deception-World\/archive\/refs\/heads\/main\.zip"/,
  );
  assert.match(html, /href="\/api\/export"/);
  assert.match(html, /href="\/world"/);
  assert.match(html, /最新mainのソースをZIPで保存する/);
  assert.match(html, /公開サイトの配信版とは異なる場合があります/);
  assert.match(html, /ギャラリーに投稿した画像・しおり・個人設定・node_modules は含みません/);
  assert.match(Route.head().title, /ソースコードの取得/);
});

test("rotation drops the captured menu offset and ignores the stale touch release", () => {
  const menu = mountMenu();
  const pointer = {
    pointerId: 7,
    pointerType: "touch",
    isPrimary: true,
    clientX: 50,
    clientY: 200,
    // A reader's swipe, past the double-tap settle time (C1, 2026-12-17).
    timeStamp: 1010,
  };
  menu.menuProps.onPointerDown(pointer);
  menu.menuProps.onPointerMove({ ...pointer, clientX: 115, timeStamp: 1060 });
  assert.equal(menu.panel.style.translate, "65px 0");
  assert.equal(menu.panel.hasPointerCapture(7), true);
  menu.window.innerWidth = 1194;
  menu.window.dispatchEvent(new Event("resize"));
  assert.equal(menu.panel.style.translate, undefined);
  assert.equal(menu.panel.style.transition, undefined);
  assert.equal(menu.panel.hasPointerCapture(7), false);
  menu.menuProps.onPointerUp({ ...pointer, clientX: 250, timeStamp: 1080 });
  assert.deepEqual(menu.changes, []);
  menu.unmount();
});

test("height changes keep the keyboard row visible until a manual pan or wheel", () => {
  for (const type of ["touchmove", "wheel"]) {
    const { panel, Element, window, document, unmount } = mountMenu();
    const row = new Element();
    panel.contains = (item) => item === panel || item === row;
    row.selector = ":focus-visible";
    row.closest = (selector) => selector === ".side-panel-group" ? panel : null;
    row.getClientRects = () => [row.getBoundingClientRect()];
    row.getBoundingClientRect = () => ({ top: 215 - panel.scrollTop, bottom: 260 - panel.scrollTop });
    window.getComputedStyle = () => ({ scrollPaddingTop: "60px", scrollPaddingBottom: "100px" });
    const notify = (type, input = {}) =>
      document.dispatchEvent(
        Object.defineProperty(Object.assign(new Event(type), input), "target", { value: row }),
      );
    window.innerHeight = 360;
    panel.getBoundingClientRect = () => ({ top: 0, bottom: window.innerHeight });
    const resize = (height) => {
      window.innerHeight = height;
      window.dispatchEvent(new Event("resize"));
    };
    document.activeElement = row;
    resize(320);
    assert.equal(panel.scrollTop, 40);
    notify(type, type === "wheel" ? { deltaY: -80 } : { touches: [{}] });
    panel.scrollTop = 0;
    resize(300);
    assert.equal(panel.scrollTop, 0, type);
    notify("focusin");
    assert.equal(panel.scrollTop, 60);
    resize(280);
    assert.equal(panel.scrollTop, 80, "a new keyboard focus resumes tracking");
    notify("wheel", { deltaX: 100, deltaY: 0 });
    notify("wheel", { ctrlKey: true, deltaY: 80 });
    notify("touchmove", { touches: [{}, {}] });
    resize(260);
    assert.equal(panel.scrollTop, 100, "zoom and horizontal input are not vertical pans");
    unmount();
  }
});
