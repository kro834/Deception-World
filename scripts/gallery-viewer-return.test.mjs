import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { holdGalleryKeyboardAnchor, readGalleryViewerRecord, settleGalleryViewerReturn } from "../src/components/gallery/gallery-viewer-state.ts";
import { createMemoryHistory } from "@tanstack/history";
import { isCommunityGalleryId } from "../src/components/gallery/gallery-community-client.ts";
import * as artworkLinks from "../src/components/gallery/gallery-artwork-link.ts";
import { readFileSync } from "node:fs";
import test from "node:test";

/* 2026-10-08 (the owner's reports): closing an artwork must leave the reader
   where they were, Back must close the artwork instead of leaving the
   gallery, and a refresh control in the pinned bar pulls everyone's latest
   titles without moving the page. */
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const page = read("src/components/gallery/gallery-page.tsx");
const css = read("src/styles-gallery.css");

test("the viewer freezes the page and puts the reader back where they were", () => {
  assert.match(page, /acquireViewportScrollLock\(\{ freezeBody: true \}\)/);
  assert.match(page, /readingAtRef.current = \{ top: window\.scrollY, left: window\.scrollX \}/);
  assert.match(page, /subscribeRendered: \(done\) => router\.subscribe\("onRendered", done\)/);
  assert.match(page, /router\.history\.location\.pathname !== "\/gallery"/);
  assert.ok(
    page.indexOf("const release = acquireViewportScrollLock") < page.indexOf("dialog.showModal()"),
  );
  assert.match(page, /settleGalleryViewerReturn\(/);
  assert.match(page, /galleryLayoutTop\(opener\) - originalTop/);
  assert.match(
    page,
    /galleryViewer: \{ \.\.\.record, position: \{ \.\.\.record.position, top \} \}/,
  );
  assert.match(
    page,
    /viewerOpen,\s*router,\s*featuredId,\s*works,\s*titles,\s*display.preferences.density,\s*display.status,\s*display.error,/,
  );
  // The only deferred scroll belongs to a personal action's result within the
  // viewer header. Document/history restoration must remain single-shot.
  const feedbackReveal = page.match(
    /\x20{2}const revealPersonalFeedback = [\s\S]*?\n\x20{2}};\n/,
  )?.[0];
  assert.ok(feedbackReveal);
  assert.match(feedbackReveal, /if \(!dialogRef.current\?\.open\) return/);
  assert.match(
    feedbackReveal,
    /if \(dialogRef.current\?\.open\) revealGalleryControl\(ref.current\)/,
  );
  assert.doesNotMatch(feedbackReveal, /window\.scroll|scrollIntoView|\.focus\(/);
  assert.doesNotMatch(page.replace(feedbackReveal, ""), /requestAnimationFrame/);
  const router = read("src/router.tsx");
  assert.match(router, /!document.body.hasAttribute\("data-gallery-viewer-lock"\)/);
});

test("one history entry per open viewer: Back closes it, a page close removes it", () => {
  assert.match(
    page,
    /router\.history\.push\(galleryArtworkHref\(here\.href, viewerId\), \{[\s\S]*?galleryViewer: \{[\s\S]*?position: readingAt/,
  );
  assert.match(page, /ownEntry &&[\s\S]*?router\.history\.back\(\)/);
  assert.equal(
    (page.match(/router\.history\.push\(/g) ?? []).length,
    1,
    "moving between works adds none",
  );
});

test("viewer preserves browser history shortcuts and handles only ordinary arrows", () => {
  const handler = page.match(
    /onKeyDown=\{\(event\) => \{([\s\S]*?moveWork\(event\.key[\s\S]*?)\n {8}\}\}/,
  )?.[1];
  assert.ok(handler);
  const run = new Function(
    "event",
    "moveWork",
    "restoreFocusRef",
    "HTMLInputElement",
    "editing",
    "confirmDelete",
    "communityBusy",
    handler,
  );
  const moves = [];
  const focus = { current: false };
  let prevented = 0;
  const dispatch = (key, flags = {}) =>
    run(
      { key, target: {}, preventDefault: () => prevented++, ...flags },
      (step) => moves.push(step),
      focus,
      class {},
    );
  for (const key of ["ArrowLeft", "ArrowRight"]) {
    for (const flag of ["altKey", "metaKey", "ctrlKey", "shiftKey", "defaultPrevented"])
      dispatch(key, { [flag]: true });
  }
  assert.deepEqual(moves, []);
  assert.equal(prevented, 0);
  assert.equal(focus.current, false);
  dispatch("ArrowLeft");
  dispatch("ArrowRight");
  assert.deepEqual(moves, [-1, 1]);
  assert.equal(prevented, 2);
  assert.equal(focus.current, true);
});

test("the refresh control: in the pinned bar, busy rather than disabled, announced", () => {
  assert.match(
    page,
    /className="gallery-refresh"[\s\S]*?onClick=\{refreshNow\}[\s\S]*?aria-disabled=\{refreshing\}/,
  );
  assert.doesNotMatch(
    page.match(/className="gallery-refresh"[\s\S]*?<\/button>/)[0],
    /\sdisabled=/,
  );
  assert.match(
    page,
    /id="gallery-refresh-status" className="gallery-refresh-status" aria-live="polite"/,
  );
  assert.match(page, /await communityReloadRef\.current\?\.\(\)\) \?\? false/);
  const bar = css.match(/\.gallery-topbar \{[\s\S]*?\n\}/)[0];
  assert.match(bar, /position: fixed;/);
  assert.match(
    css,
    // Owner (2026-11-20): the galleries take the site's bar height (76px; 64px on
    // phones) instead of their own 78px, so the menu button stands where it does elsewhere.
    /\.gallery-page \{\s*(?:\/\*[\s\S]*?\*\/\s*)?--gallery-bar: var\(--sh-bar-h, 76px\);\s*padding-top: calc\(var\(--gallery-bar\)/,
  );
  const button = css.match(/\.gallery-refresh \{[\s\S]*?\n\}/)[0];
  assert.match(button, /min-width: 44px;/);
  assert.match(button, /min-height: 44px;/);
});

test("gallery routes keep <html> as the sole scroller so iPad overscroll containment on <body> never traps touch pans", () => {
  const shellCss = read("src/styles-stage-shell.css");
  const studioCss = read("src/styles-exhibition-studio.css");
  for (const sheet of [shellCss, css]) {
    assert.match(
      sheet,
      /html\[data-family="gallery"\]:not\(\[data-rail-lock\]\):not\(\[data-loading\]\):not\(\[data-side-menu-open\]\):not\(\s*\[data-dialog-open\]\s*\)\s*body:not\(\[data-gallery-viewer-lock\]\)/,
    );
    assert.match(
      sheet,
      /overflow-x:\s*clip;\s*overflow-y:\s*visible;\s*touch-action:\s*pan-y pinch-zoom;/,
    );
  }
  assert.match(
    studioCss,
    /html\[data-family="gallery"\]:not\(\[data-rail-lock\]\):not\(\[data-loading\]\):not\(\[data-side-menu-open\]\):not\(\s*\[data-dialog-open\]\s*\)\s*body:has\(\.exhibition-room\)/,
  );
});

// Exercise the real open callback while the first optional stylesheet is in flight.
function pendingViewer() {
  const sheet = Promise.withResolvers();
  const selected = [];
  const view = Object.assign(new EventTarget(), { scrollY: 480, scrollX: 0 });
  const doc = { body: {}, defaultView: view };
  class Element {
    contains(target) { return target === this || target.parentElement === this; }
  }
  const opener = Object.assign(new Element(), {
    ownerDocument: doc, isConnected: true, offsetTop: 500, matches: () => false,
  });
  const image = Object.assign(new Element(), { parentElement: opener });
  const favorite = new Element();
  const history = { location: { href: "/gallery" } };
  doc.activeElement = opener;
  const open = runInNewContext(
    ts.transpileModule(
      page.slice(page.indexOf("const openViewingSession ="), page.indexOf("const openWork =")) +
        "\nopenViewingSession;",
      { compilerOptions: { target: ts.ScriptTarget.ES2022 } },
    ).outputText,
    {
      window: view, Element, useCallback: (fn) => fn, router: { history },
      cancelLinkedWorkRef: { current: null },
      viewerIntentRef: { current: 0 }, prepareGalleryViewerStyle: () => sheet.promise,
      finishReturnRef: {}, holdGalleryKeyboardAnchor, readGalleryArtworkLink: () => ({ kind: "none" }),
      setLinkNotice() {}, galleryLayoutTop: () => 500, resetEditor() {},
      setSelectedId: (id) => selected.push(id),
      readingAtRef: {}, openerTopRef: {}, openerRef: {}, openerRecordRef: {},
      restoreFocusRef: {}, viewerWorksRef: {}, viewerModeRef: {}, viewerIdRef: {},
    },
  );
  return {
    view, selected, release: sheet.resolve,
    opener, image, favorite, history,
    open: (id, keyboard = true) => open(opener, keyboard, [{ id }], "normal"),
    send(type, target, properties = {}) {
      if (type === "focusin") doc.activeElement = target;
      const event = Object.assign(new Event(type, { cancelable: true }), properties);
      Object.defineProperty(event, "target", { value: target });
      assert.ok(view.dispatchEvent(event), "the pending viewer never consumes another control's event");
    },
    escape: (extra = {}) => {
      const event = Object.assign(new Event("keydown", { cancelable: true }), { key: "Escape" }, extra);
      if (extra.handled) event.preventDefault();
      view.dispatchEvent(event);
    },
  };
}

for (const action of ["Escape", "pagehide", "composition", "legacy IME", "handled", "replace"]) {
  test(`a late viewer stylesheet respects ${action} while the gallery is still visible`, async () => {
    const ui = pendingViewer();
    const first = ui.open("g05");
    if (action === "pagehide") ui.view.dispatchEvent(new Event("pagehide"));
    else if (action === "composition") ui.escape({ isComposing: true });
    else if (action === "legacy IME") ui.escape({ keyCode: 229 });
    else if (action === "handled") ui.escape({ handled: true });
    else ui.escape();
    const second = action === "replace" ? ui.open("g07") : null;
    ui.release();
    await Promise.all([first, second]);
    const cancelled = action === "Escape" || action === "pagehide";
    assert.deepEqual(ui.selected, cancelled ? [] : [second ? "g07" : "g05"]);
    for (const event of ["pagehide", "pointerdown", "touchstart", "wheel", "keydown", "input", "focusin", "click"])
      assert.equal(getEventListeners(ui.view, event).length, 0, event);
  });
}

for (const action of ["Tab", "pointerdown", "touchstart", "click", "other focus", "history", "same link", "same image", "no focus change"]) {
  test('gallery opening while the first sheet loads: ' + action, async () => {
    const ui = pendingViewer();
    const task = ui.open("g05", !["pointerdown", "touchstart", "click"].includes(action));
    // The original click may still be propagating from the image inside the link.
    ui.send("click", ui.image);
    if (action === "Tab" || action === "no focus change") ui.send("keydown", ui.opener, { key: "Tab" });
    if (action === "Tab" || action === "other focus") ui.send("focusin", ui.favorite);
    if (["pointerdown", "touchstart", "click"].includes(action)) ui.send(action, ui.favorite);
    if (action === "history") ui.history.location = { href: "/gallery" };
    if (action.startsWith("same ")) {
      const target = action === "same link" ? ui.opener : ui.image;
      for (const event of ["pointerdown", "touchstart", "focusin", "click"]) ui.send(event, target);
    }
    ui.release();
    await task;
    const keep = action.startsWith("same ") || action === "no focus change";
    assert.deepEqual(ui.selected, keep ? ["g05"] : []);
    for (const type of ["pointerdown", "touchstart", "focusin", "click"])
      assert.equal(getEventListeners(ui.view, type).length, 0, type);
  });
}

// Drive the actual history subscription, including its synchronous replace/back callbacks.
function pendingLink(kind = "direct", hash = "#gallery-collection", communityLoaded = true, workId = "g05") {
  const view = Object.assign(new EventTarget(), { location: { origin: "https://example.test" } });
  const history = createMemoryHistory({ initialEntries: ["/library"] });
  const base = "/gallery?q=blue" + hash;
  const href = "/gallery?q=blue&work=" + workId + hash;
  const record = { id: workId, ids: [workId, "g07"], position: { top: 370, left: 0 } };
  if (kind === "restored") history.push(base);
  if (kind === "invalid position") record.position.top = -1;
  if (kind === "different work") record.id = "g07";
  const state = { unrelated: 42, galleryViewer: kind === "direct" ? undefined : record };
  if (kind === "index zero") history.replace(href, state);
  else history.push(href, state);
  const originalLength = history.length;
  const selected = [], scrolls = [];
  view.scrollTo = ({ top }) => scrolls.push(top);
  const document = { querySelector: () => null };
  let cleanup, restore;
  let notice = null;
  const context = {
    ...artworkLinks, isCommunityGalleryId, readGalleryViewerRecord, window: view, document, URL, router: { history }, AbortController,
    useEffect: (fn) => { restore = fn; cleanup = fn(); }, communityLoaded, communityLoadError: null,
    arriving: false,
    allArtworksRef: { current: record.ids.filter((id) => communityLoaded || !id.startsWith("u-")).map((id) => ({ id })) },
    cancelLinkedWorkRef: { current: null },
    viewerIntentRef: { current: 0 }, prepareGalleryViewerStyle: () => sheet.promise,
    discussionGalleryTarget: (id) => "image:gallery-" + id,
    discussionAnchor: (target) => "discussion-" + target.split(":")[1],
    galleryViewerOpenerSelector: () => "", setSelectedId: (id) => { if (id) selected.push(id); },
    visitedGalleryEntries: new Set(), readGalleryStagePreview() {}, copyGalleryStagePreview() {}, setPreviewId() {},
    setLinkNotice(next) { notice = typeof next === "function" ? next(notice) : next; },
    setEditing() {}, setTitleSaveFeedback() {}, setSaveError() {},
    setConfirmDelete() {}, setTitleConflict() {}, setResumeDiscussion() {}, setDiscussionHash() {},
  };
  for (const ref of ["stageEntry", "dialogRef", "viewerIdRef", "viewerWorksRef", "viewerModeRef",
    "viewerEntryRef", "preparingLinkRef", "restoreFocusRef", "finishReturnRef", "readingAtRef",
    "openerRef", "openerRecordRef", "openerTopRef", "openedWidthRef", "closingViewerEntryRef"]) context[ref] = { current: null };
  // Both callbacks use the same stylesheet promise in the browser. A
  // cross-realm await adds a microtask that can reverse their delivery order.
  const sheet = runInNewContext("Promise.withResolvers()", context);
  const start = page.indexOf("  useEffect(() => {\n    let active = true;\n    let previous = router.history.location;");
  const end = page.indexOf("}, [router, communityLoaded, communityLoadError, arriving]);", start);
  assert.ok(start >= 0 && end > start);
  runInNewContext(ts.transpileModule(page.slice(start, end) + "}, []);", {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText, context);
  return {
    history, base, href, selected, scrolls, originalLength, view, context,
    cleanup: () => cleanup(),
    get notice() { return notice; },
    postsFail() {
      cleanup();
      context.communityLoadError = "unavailable";
      cleanup = restore();
    },
    postsArrive() {
      cleanup();
      context.communityLoadError = null;
      context.communityLoaded = true;
      context.allArtworksRef.current = record.ids.map((id) => ({ id }));
      cleanup = restore();
    },
    escape(options = {}) {
      const event = Object.assign(new Event("keydown", { cancelable: true }), { key: "Escape" }, options);
      if (options.handled) event.preventDefault();
      view.dispatchEvent(event);
      return event;
    },
    async finish() {
      sheet.resolve();
      await sheet.promise;
      await Promise.resolve();
    },
  };
}

test("a late listing cannot reopen a dismissed viewer while its Back is in flight", async () => {
  const ui = pendingLink("restored", "#gallery-collection", false);
  try {
    await ui.finish();
    assert.deepEqual(ui.selected, ["g05"]);
    const { context, history } = ui;
    const back = history.back;
    let requests = 0, releases = 0, closeModal;
    history.back = () => { requests++; };
    Object.assign(context, {
      prepareGalleryViewerStyle: () => null,
      viewerOpen: true, viewerActiveRef: { current: false }, favoritesFilterRef: { current: null },
      acquireViewportScrollLock: () => () => { releases++; },
      settleGalleryViewerReturn,
      useLayoutEffect: (effect) => { closeModal = effect(); },
      resetEditor() {},
    });
    context.dialogRef.current = {
      open: false, showModal() { this.open = true; }, close() { this.open = false; },
      focus() {}, addEventListener() {}, removeEventListener() {},
    };
    context.document.body = { dataset: {} };
    context.router.subscribe = () => () => {};
    Object.assign(ui.view, { scrollY: 370, setTimeout: () => 1, clearTimeout() {} });
    const start = page.indexOf("  useLayoutEffect(() => {\n    const dialog = dialogRef.current;\n    if (!viewerOpen");
    const end = page.indexOf("  }, [viewerOpen, router]);", start);
    assert.ok(start >= 0 && end > start);
    const close = page.slice(page.indexOf("const closeViewer ="), page.indexOf("const moveWork ="));
    runInNewContext(ts.transpileModule(page.slice(start, end) + "}, []);\n" + close + "\ncloseViewer();", {
      compilerOptions: { target: ts.ScriptTarget.ES2022 },
    }).outputText, context);
    closeModal();
    assert.equal(requests, 1);
    assert.equal(context.dialogRef.current.open, false);
    ui.postsArrive();
    assert.deepEqual(ui.selected, ["g05"], "a resubscription must not replay the closing entry");
    assert.equal(releases, 0, "the closing viewer still owns the frozen position");
    back();
    context.finishReturnRef.current();
    assert.equal(releases, 1);
    assert.equal(history.location.href, ui.base);
    history.forward();
    assert.deepEqual(ui.selected, ["g05", "g05"], "explicit Forward can reopen the same entry");
    assert.equal(history.location.href, ui.href);
    assert.equal(requests, 1);
  } finally {
    ui.cleanup();
  }
});

// The entrance's end and the listing's arrival rerun the effect with no navigation.
for (const [label, open, entry, cleared] of [
  ["a card pressed just before", false, false, false],
  ["a viewer with its own entry", true, true, true],
  ["an open viewer whose entry is gone", true, false, true],
]) {
  test("the rerun gallery entry effect and " + label, () => {
    const ui = pendingLink("restored", "#gallery-collection", false);
    ui.history.replace(ui.base);
    const seen = [];
    ui.context.setSelectedId = (id) => seen.push(id);
    ui.context.dialogRef.current = { open };
    ui.context.viewerEntryRef.current = entry;
    ui.postsArrive();
    assert.deepEqual(seen, cleared ? [null] : []);
    // A real navigation still closes whatever was selected.
    ui.context.viewerEntryRef.current = false;
    ui.context.dialogRef.current = { open: false };
    seen.length = 0;
    ui.history.push(ui.base + "-next");
    assert.deepEqual(seen, [null]);
    ui.cleanup();
  });
}

for (const kind of ["direct", "restored", "index zero", "invalid position", "different work"]) {
  test('Escape while waiting for linked gallery styles closes only the pending ' + kind + ' entry', async () => {
    const ui = pendingLink(kind);
    ui.escape();
    ui.escape();
    await ui.finish();
    assert.deepEqual(ui.selected, []);
    assert.deepEqual(ui.scrolls, []);
    assert.equal(ui.history.location.href, ui.base);
    assert.equal(ui.history.location.state.galleryViewer, undefined);
    assert.equal(ui.history.length, ui.originalLength);
    assert.equal(getEventListeners(ui.view, "keydown").length, 0);
    if (kind === "restored") {
      ui.history.forward();
      await ui.finish();
      assert.deepEqual(ui.selected, ["g05"]);
      assert.deepEqual(ui.scrolls, [370]);
    } else {
      assert.equal(ui.history.location.state.unrelated, 42);
      ui.history.forward();
      assert.equal(ui.history.location.href, ui.base);
    }
    ui.cleanup();
  });
}

test("a cancelled artwork discussion does not reopen its thread on the card underneath", async () => {
  const ui = pendingLink("direct", "#discussion-gallery-g05");
  ui.escape();
  await ui.finish();
  assert.deepEqual(ui.selected, []);
  assert.equal(ui.history.location.href, "/gallery?q=blue");
  ui.cleanup();
});

test("pending shared links ignore handled, composing and repeated Escape and retire on exit", async () => {
  for (const flags of [{ handled: true }, { isComposing: true }, { keyCode: 229 }, { repeat: true }]) {
    const ui = pendingLink();
    ui.escape(flags);
    await ui.finish();
    assert.deepEqual(ui.selected, ["g05"]);
    assert.equal(getEventListeners(ui.view, "keydown").length, 0);
    ui.cleanup();
  }
  for (const action of ["leave", "unmount", "superseded"]) {
    const ui = pendingLink();
    if (action === "leave") ui.history.back();
    if (action === "unmount") ui.cleanup();
    if (action === "superseded") ui.context.viewerIntentRef.current++;
    ui.escape();
    await ui.finish();
    assert.deepEqual(ui.selected, []);
    assert.equal(ui.history.location.href, action === "leave" ? "/library" : ui.href);
    assert.equal(getEventListeners(ui.view, "keydown").length, 0);
    ui.cleanup();
  }
});

test("a pending Back cannot be repeated or overtaken by the viewer stylesheet", async () => {
  const ui = pendingLink("restored");
  let back = 0;
  ui.history.back = () => { back++; };
  ui.escape();
  ui.escape();
  await ui.finish();
  assert.equal(back, 1);
  assert.deepEqual(ui.selected, []);
  assert.deepEqual(ui.scrolls, []);
  assert.equal(ui.history.location.state.galleryViewer.id, "g05");
  ui.cleanup();
});

test("an open dialog owns Escape while a linked gallery view is pending", async () => {
  const ui = pendingLink();
  ui.context.document.querySelector = () => ({ open: true });
  ui.escape();
  assert.equal(ui.history.location.href, ui.href);
  ui.context.document.querySelector = () => null;
  await ui.finish();
  assert.deepEqual(ui.selected, ["g05"]);
  ui.cleanup();
});

for (const secondEscape of [false, true]) {
  test("posts arriving during Back cannot " + (secondEscape ? "rearm Escape" : "reopen the viewer"), async () => {
    const ui = pendingLink("restored", undefined, false);
    const goBack = ui.history.back;
    let requests = 0;
    ui.history.back = () => { requests++; };
    try {
      ui.escape();
      ui.postsArrive();
      if (secondEscape) ui.escape();
      await ui.finish();
      assert.equal(requests, 1);
      assert.deepEqual(ui.selected, []);
      assert.deepEqual(ui.scrolls, []);
      assert.equal(getEventListeners(ui.view, "keydown").length, 0);
      goBack();
      assert.equal(ui.history.location.href, ui.base);
      ui.history.forward();
      await ui.finish();
      assert.equal(ui.history.location.href, ui.href);
      assert.deepEqual(ui.selected, ["g05"]);
      assert.deepEqual(ui.scrolls, [370]);
    } finally {
      ui.cleanup();
    }
  });
}

const pendingPost = "u-00000000-0000-4000-8000-000000000001";
for (const kind of ["direct", "restored"]) {
  for (const action of ["Escape", "button", "wait", "composing", "handled"]) {
    test(`a linked post awaiting the public listing respects ${action} (${kind})`, async () => {
      const ui = pendingLink(kind, "#gallery-collection", false, pendingPost);
      try {
        assert.deepEqual(ui.selected, []);
        if (action === "Escape") ui.escape();
        if (action === "button") assert.ok(ui.context.cancelLinkedWorkRef.current?.());
        if (action === "composing") ui.escape({ isComposing: true });
        if (action === "handled") ui.escape({ handled: true });
        const cancelled = action === "Escape" || action === "button";
        if (cancelled) {
          assert.equal(ui.notice, null);
          assert.equal(ui.history.location.href, ui.base);
          assert.equal(ui.history.length, ui.originalLength);
          assert.equal(ui.context.cancelLinkedWorkRef.current, null);
        }
        ui.postsArrive();
        await ui.finish();
        assert.deepEqual(ui.selected, cancelled ? [] : [pendingPost]);
        assert.deepEqual(ui.scrolls, cancelled ? [] : [kind === "direct" ? 0 : 370]);
        if (cancelled && kind === "restored") {
          ui.history.forward();
          await ui.finish();
          assert.deepEqual(ui.selected, [pendingPost]);
          assert.deepEqual(ui.scrolls, [370]);
        }
      } finally {
        ui.cleanup();
      }
      assert.equal(getEventListeners(ui.view, "keydown").length, 0);
      assert.equal(ui.context.cancelLinkedWorkRef.current, null);
    });
  }
}

for (const failed of [false, true]) {
  test("browser Back retires a " + (failed ? "failed" : "waiting") + " post notice before the listing arrives", async () => {
    const ui = pendingLink("restored", "#gallery-collection", false, pendingPost);
    try {
      if (failed) ui.postsFail();
      const notice = failed ? "error" : "waiting";
      assert.equal(ui.notice, notice);
      ui.history.back();
      assert.equal(ui.history.location.href, ui.base);
      assert.equal(ui.notice, null);
      assert.equal(ui.context.cancelLinkedWorkRef.current, null);
      assert.equal(getEventListeners(ui.view, "keydown").length, 0);
      ui.history.forward();
      assert.equal(ui.history.location.href, ui.href);
      assert.equal(ui.notice, notice);
      assert.equal(typeof ui.context.cancelLinkedWorkRef.current, "function");
      ui.history.back();
      ui.postsArrive();
      await ui.finish();
      assert.equal(ui.history.location.href, ui.base);
      assert.equal(ui.notice, null);
      assert.deepEqual(ui.selected, []);
      assert.deepEqual(ui.scrolls, []);
      ui.history.forward();
      await ui.finish();
      assert.equal(ui.history.length, ui.originalLength);
      assert.equal(ui.history.location.href, ui.href);
      assert.deepEqual(ui.selected, [pendingPost]);
      assert.deepEqual(ui.scrolls, [370]);
      assert.equal(ui.notice, null);
    } finally {
      ui.cleanup();
    }
  });
}

test("a late post listing preserves a newer missing or invalid link notice", async () => {
  for (const [id, notice] of [["g99", "missing"], ["bad", "invalid"]]) {
    const ui = pendingLink("restored", "#gallery-collection", false, pendingPost);
    try {
      ui.history.back();
      ui.history.push("/gallery?work=" + id);
      assert.equal(ui.notice, notice);
      ui.postsArrive();
      await ui.finish();
      assert.equal(ui.notice, notice);
      assert.deepEqual(ui.selected, []);
    } finally {
      ui.cleanup();
    }
  }
});

function pendingCardChoice(ui) {
  const { context } = ui;
  Object.assign(ui.view, { scrollY: 586, scrollX: 0 });
  class Element {}
  const open = runInNewContext(ts.transpileModule(
    page.slice(page.indexOf("const openViewingSession ="), page.indexOf("const openWork =")) +
      "\nopenViewingSession;",
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } },
  ).outputText, Object.assign(context, {
    Element, useCallback: (fn) => fn, resetEditor() {}, galleryLayoutTop: () => 640,
  }));
  const opener = { isConnected: true, matches: () => false, contains: () => false };
  const choose = (id) => open(opener, false, [{ id }], "normal");
  return { context, opener, choose, Element };
}

for (const action of ["Escape", "focusin", "pointerdown", "pagehide", "removed", "open", "change", "Back", "restored"]) {
  test("a later gallery card while a linked post and viewer CSS are pending: " + action, async () => {
    const restored = action === "restored";
    const ui = pendingLink(restored ? "restored" : "direct", "#gallery-collection", false, pendingPost);
    const { context, opener, choose, Element } = pendingCardChoice(ui);
    try {
      const first = choose("g07");
      const hrefAtChoice = ui.history.location.href;
      const noticeAtChoice = ui.notice;
      const cancelAtChoice = context.cancelLinkedWorkRef.current;
      const second = action === "change" ? choose("g08") : undefined;
      if (action === "Escape") ui.escape();
      if (action === "removed") opener.isConnected = false;
      if (action === "Back") ui.history.back();
      if (["focusin", "pointerdown", "pagehide"].includes(action)) {
        const event = new Event(action);
        Object.defineProperty(event, "target", { value: new Element() });
        ui.view.dispatchEvent(event);
      }
      if (!restored) ui.postsArrive();
      await ui.finish();
      await Promise.all([first, second]);
      const showing = action === "open" || action === "change" || restored;
      assert.deepEqual(ui.selected, showing ? [action === "change" ? "g08" : "g07"] : []);
      assert.deepEqual(ui.scrolls, []);
      // A restored entry has its own Back target. No traversal may race the click.
      assert.equal(hrefAtChoice, restored ? ui.href : ui.base);
      if (!restored) {
        assert.equal(noticeAtChoice, null);
        assert.equal(cancelAtChoice, null);
      }
      assert.equal(ui.history.length, ui.originalLength);
      assert.equal(ui.history.location.href, action === "Back" ? "/library" : ui.base);
      if (showing) {
        assert.equal(context.readingAtRef.current.top, 586);
        assert.equal(context.openerTopRef.current, 640);
      }
    } finally {
      ui.cleanup();
    }
  });
}

for (const action of ["Escape", "button", "slow Back", "posts first", "posts before choice"]) {
  test("explicit cancel retires a restored post and its pending replacement: " + action, async () => {
    const ui = pendingLink("restored", "#gallery-collection", false, pendingPost);
    const { choose, context, Element } = pendingCardChoice(ui);
    const back = ui.history.back;
    let requests = 0;
    ui.history.back = () => {
      requests++;
      if (action !== "slow Back") back();
    };
    try {
      if (action === "posts before choice") ui.postsArrive();
      const card = choose("g07");
      assert.equal(requests, 0);
      if (action === "posts first") ui.postsArrive();
      let handled;
      const focused = [];
      if (action === "button") {
        assert.equal(ui.notice, "waiting");
        const start = page.indexOf('{linkNotice === "waiting" && (');
        const button = page.slice(start, page.indexOf("表示をキャンセル", start));
        const handler = button.match(/onClick=\{([\s\S]*?)\}\s*>/)?.[1];
        assert.ok(handler);
        context.document.getElementById = (id) => ({ focus: () => focused.push(id) });
        const target = new Element();
        for (const type of ["pointerdown", "focusin", "click"]) {
          const event = new Event(type);
          Object.defineProperty(event, "target", { value: target });
          ui.view.dispatchEvent(event);
          assert.equal(requests, 0);
        }
        runInNewContext("(" + handler + ")()", context);
      } else {
        handled = ui.escape().defaultPrevented;
      }
      const immediate = requests;
      if (action === "slow Back") ui.escape();
      if (!action.startsWith("posts")) ui.postsArrive();
      if (action === "slow Back") ui.escape();
      await ui.finish();
      await card;
      assert.deepEqual(ui.selected, []);
      assert.equal(immediate, 1);
      assert.equal(requests, 1);
      assert.equal(ui.notice, null);
      if (action === "button") assert.deepEqual(focused, ["gallery-title"]);
      else assert.equal(handled, true);
      assert.deepEqual(ui.scrolls, []);
      assert.equal(context.cancelLinkedWorkRef.current, null);
      if (action === "slow Back") back();
      assert.equal(ui.history.location.href, ui.base);
      ui.history.forward();
      await ui.finish();
      assert.equal(ui.history.location.href, ui.href);
      assert.equal(ui.history.length, ui.originalLength);
      assert.deepEqual(ui.selected, [pendingPost]);
      assert.deepEqual(ui.scrolls, [370]);
    } finally {
      ui.cleanup();
    }
    assert.equal(getEventListeners(ui.view, "keydown").length, 0);
  });
}

test("a pending card cannot send an old or unrelated Escape to another viewer", async () => {
  for (const action of [
    "focus", "removed", "pagehide", "repeat", "IME", "legacy IME", "handled",
    "dialog", "menu", "other card", "other entry", "catalogue",
  ]) {
    const ui = action === "catalogue"
      ? pendingLink("restored")
      : pendingLink("restored", "#gallery-collection", false, pendingPost);
    const { choose, context, Element, opener } = pendingCardChoice(ui);
    let backs = 0;
    ui.history.back = () => { backs++; };
    try {
      const first = choose("g07");
      const escape = getEventListeners(ui.view, "keydown").at(-1);
      const second = action === "other card" ? choose("g08") : undefined;
      if (action === "other entry") ui.history.push(ui.href, ui.history.location.state);
      if (action === "removed") opener.isConnected = false;
      if (action === "pagehide") ui.view.dispatchEvent(new Event("pagehide"));
      if (action === "focus") {
        const event = new Event("focusin");
        Object.defineProperty(event, "target", { value: new Element() });
        ui.view.dispatchEvent(event);
      }
      if (action === "dialog" || action === "menu")
        context.document.querySelector = (selector) =>
          selector.includes(action === "dialog" ? "dialog[open]" : ".side-panel") ? {} : null;
      const key = Object.assign(new Event("keydown", { cancelable: true }), {
        key: "Escape", isComposing: action === "IME", repeat: action === "repeat",
        keyCode: action === "legacy IME" ? 229 : 27,
      });
      if (action === "handled") key.preventDefault();
      // Isolate the callback that belonged to g07, not the new entry's own Escape.
      escape(key);
      assert.equal(backs, 0, action);
      assert.equal(key.defaultPrevented, action === "handled", action);
      await ui.finish();
      await Promise.all([first, second]);
      assert.equal(backs, 0, action);
      if (second) assert.deepEqual(ui.selected, ["g08"]);
      if (["IME", "legacy IME", "handled"].includes(action)) assert.deepEqual(ui.selected, ["g07"]);
    } finally {
      ui.cleanup();
    }
  }
});

test("a restored post arriving during the new card's CSS wait never takes its place", async () => {
  const ui = pendingLink("restored", "#gallery-collection", false, pendingPost);
  try {
    const { choose, context } = pendingCardChoice(ui);
    const card = choose("g07");
    ui.postsArrive();
    assert.equal(ui.history.location.href, ui.href);
    assert.deepEqual(ui.selected, []);
    await ui.finish();
    await card;
    assert.deepEqual(ui.selected, ["g07"]);
    assert.deepEqual(ui.scrolls, []);
    assert.equal(context.readingAtRef.current.top, 586);
    assert.equal(context.openerTopRef.current, 640);
    assert.equal(ui.notice, null);
  } finally {
    ui.cleanup();
  }
});
