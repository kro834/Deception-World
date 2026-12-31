import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createMemoryHistory } from "@tanstack/history";
import { GALLERY_PUBLIC_POST_LIMIT } from "../src/lib/gallery-limits.ts";
import { GALLERY_ARTWORKS } from "../src/components/gallery/gallery-data.ts";
import {
  galleryArtworkHref,
  planGalleryArtworkEntry,
} from "../src/components/gallery/gallery-artwork-link.ts";
import {
  galleryAdjacentId,
  galleryLayoutTop,
  galleryTurnedReturnTop,
  galleryRevealDelta,
  gallerySwipeStep,
  galleryViewerSequence,
  holdGalleryKeyboardAnchor,
  readGalleryViewerRecord,
  settleGalleryViewerReturn,
} from "../src/components/gallery/gallery-viewer-state.ts";

test("keyboard focus reveals only a clipped control within its settings viewport", () => {
  const viewport = { top: 43, bottom: 367 };
  assert.equal(galleryRevealDelta({ top: 366, bottom: 410 }, viewport), 43);
  assert.equal(galleryRevealDelta({ top: 10, bottom: 54 }, viewport), -33);
  assert.equal(galleryRevealDelta({ top: 200, bottom: 244 }, viewport), 0);
});

test("return anchor uses document layout rather than entrance animation or frozen body offsets", () => {
  const body = { offsetTop: 0, offsetParent: null };
  const page = { offsetTop: 78, offsetParent: body };
  const card = { offsetTop: 9600, offsetParent: page };
  const link = { offsetTop: 2, offsetParent: card, ownerDocument: { body } };
  assert.equal(galleryLayoutTop(link), 9680);
  body.offsetTop = -9500;
  assert.equal(galleryLayoutTop(link), 9680);
  card.offsetTop += 420;
  assert.equal(galleryLayoutTop(link), 10100);
});

test("a picture closed the other way round stands whole between the bar and the edge", () => {
  const view = { height: 390, bar: 64 };
  const at = (offset, height) => 9000 - galleryTurnedReturnTop(9000 - offset, { top: 9000, height }, view);
  assert.equal(at(301, 170), 204, "below the edge: up until the whole card shows");
  assert.equal(at(119, 170), 119, "already whole: its height in the window is kept");
  assert.equal(at(-32, 170), 64, "under the bar: down to it");
  assert.equal(at(301, 500), 64, "taller than the window: from its top");
});

function keyboardAnchorFixture() {
  const view = Object.assign(new EventTarget(), { scrollY: 1672, scrollX: 7 });
  const doc = { body: {}, defaultView: view };
  const opener = { ownerDocument: doc, offsetParent: doc.body, offsetTop: 2031 };
  doc.activeElement = opener;
  return { view, doc, opener };
}

test("a pending viewer sheet preserves the activation anchor, not WebKit's later focus scroll", () => {
  const { view, opener } = keyboardAnchorFixture();
  const finish = holdGalleryKeyboardAnchor(opener);
  view.scrollY = 1620;
  view.dispatchEvent(new Event("scroll"));
  // A real layout change during loading is compensated separately on return.
  opener.offsetTop += 24;
  const anchor = finish();
  assert.deepEqual(anchor, { position: { top: 1672, left: 7 }, openerTop: 2031 });
  assert.equal(anchor.position.top + galleryLayoutTop(opener) - anchor.openerTop, 1696);
  assert.equal(view.scrollY, 1620, "capturing an anchor must not scroll the reader");
});

test("manual input or a different focus wins while a gallery viewer is loading", () => {
  for (const kind of ["pointerdown", "touchstart", "wheel", "keydown", "input", "focus"]) {
    const { view, doc, opener } = keyboardAnchorFixture();
    const finish = holdGalleryKeyboardAnchor(opener);
    if (kind === "focus") doc.activeElement = {};
    else view.dispatchEvent(new Event(kind));
    view.scrollY = 1800;
    assert.equal(finish(), undefined, kind);
  }
});

test("two pending gallery activations do not share anchors or leak input listeners", () => {
  const { view, doc, opener } = keyboardAnchorFixture();
  const first = holdGalleryKeyboardAnchor(opener);
  view.dispatchEvent(new Event("keydown"));
  view.scrollY = 1890;
  const second = { ...opener, offsetTop: 2311 };
  doc.activeElement = second;
  const latest = holdGalleryKeyboardAnchor(second);
  assert.equal(first(), undefined);
  assert.deepEqual(latest(), { position: { top: 1890, left: 7 }, openerTop: 2311 });
  assert.equal(holdGalleryKeyboardAnchor(opener), undefined);
  for (const kind of ["pointerdown", "touchstart", "wheel", "keydown", "input"])
    assert.equal(getEventListeners(view, kind).length, 0);
});

test("viewer keeps a filtered/reversed sequence without mutating discovery or changing categories", () => {
  const all = ["a", "b", "c"].map((id) => ({ id }));
  const filtered = [all[2], all[0]];
  const session = galleryViewerSequence(all, filtered, all[0]);
  assert.deepEqual(session, filtered);
  assert.notEqual(session, filtered);
  assert.equal(
    galleryAdjacentId(
      session.map((work) => work.id),
      "a",
      1,
    ),
    "c",
  );
  assert.equal(
    galleryAdjacentId(
      session.map((work) => work.id),
      "c",
      -1,
    ),
    "a",
  );
  assert.deepEqual(galleryViewerSequence(all, filtered, all[1]), all);
  assert.deepEqual(filtered, [all[2], all[0]]);
  assert.equal(galleryAdjacentId([], "a", 1), null);
  assert.equal(galleryAdjacentId(["a"], "a", -1), null);
  assert.equal(galleryAdjacentId(["a", "b"], "missing", -1), null);
});

test("Back/Forward records validate all fields and tolerate old boolean entries safely", () => {
  const record = { id: "b", ids: ["a", "b", "b"], position: { top: 8240.5, left: 0 } };
  assert.deepEqual(readGalleryViewerRecord(record), { ...record, ids: ["a", "b"] });
  for (const value of [
    true,
    null,
    {},
    { ...record, id: "gone" },
    { ...record, ids: [1] },
    { ...record, position: { top: NaN, left: 0 } },
    { ...record, position: { top: -1, left: 0 } },
    { ...record, ids: Array(GALLERY_PUBLIC_POST_LIMIT + GALLERY_ARTWORKS.length + 1).fill("b") },
    { ...record, mode: "automatic" },
  ]) {
    assert.equal(readGalleryViewerRecord(value), null);
  }
  assert.deepEqual(readGalleryViewerRecord({ ...record, mode: "shuffle" }), {
    ...record,
    ids: ["a", "b"],
    mode: "shuffle",
  });
});

test("a full public listing plus the catalogue keeps viewer movement and history in sync", () => {
  const catalogueIds = GALLERY_ARTWORKS.map(({ id }) => id);
  const postIds = Array.from(
    { length: GALLERY_PUBLIC_POST_LIMIT },
    (_, index) => `u-12345678-1234-4234-9234-${String(index).padStart(12, "0")}`,
  );
  const availableIds = [...catalogueIds, ...postIds];
  const lastCatalogueId = catalogueIds.at(-1);
  const href = galleryArtworkHref("/gallery", lastCatalogueId);
  const history = createMemoryHistory({ initialEntries: ["/gallery", href] });
  const record = {
    id: lastCatalogueId,
    ids: availableIds,
    position: { top: 8240.5, left: 0 },
    opener: { kind: "grid", artworkId: lastCatalogueId },
  };
  history.replace(href, { galleryViewer: record });

  const saved = readGalleryViewerRecord(history.location.state.galleryViewer);
  assert.deepEqual(saved, record);
  const next = galleryAdjacentId(saved.ids, saved.id, 1);
  assert.equal(next, postIds[0]);
  history.replace(galleryArtworkHref(history.location.href, next), {
    galleryViewer: { ...saved, id: next },
  });
  assert.equal(history.length, 2);
  assert.equal(history.location.href, `/gallery?work=${postIds[0]}`);

  history.back();
  assert.equal(history.location.href, "/gallery");
  history.forward();
  let idReads = 0;
  const restored = planGalleryArtworkEntry({
    href: history.location.href,
    viewerState: structuredClone(history.location.state.galleryViewer),
    availableIds: new Proxy(availableIds, {
      get(target, key, receiver) {
        if (typeof key === "string" && /^\d+$/.test(key)) idReads++;
        return Reflect.get(target, key, receiver);
      },
    }),
    communityLoaded: true,
    communityFailed: false,
  });
  assert.deepEqual(restored, {
    kind: "open",
    record: { ...record, id: postIds[0] },
    cleanHref: null,
  });
  assert.ok(idReads <= availableIds.length * 2,
    `restoring a full deck read the catalogue ${idReads} times for ${availableIds.length} entries`);
});

test("horizontal swipes move one work; vertical, slow, diagonal and browser-edge gestures do not", () => {
  const start = { x: 200, y: 350, at: 1000 };
  assert.equal(gallerySwipeStep(start, { x: 80, y: 360, at: 1300 }, 390), 1);
  assert.equal(gallerySwipeStep(start, { x: 310, y: 350, at: 1300 }, 390), -1);
  assert.equal(gallerySwipeStep(start, { x: 205, y: 510, at: 1300 }, 390), 0);
  assert.equal(gallerySwipeStep(start, { x: 80, y: 470, at: 1300 }, 390), 0);
  assert.equal(gallerySwipeStep(start, { x: 80, y: 350, at: 1900 }, 390), 0);
  assert.equal(gallerySwipeStep({ ...start, x: 10 }, { x: 200, y: 350, at: 1300 }, 390), 0);
  assert.equal(gallerySwipeStep(start, { x: 170, y: 350, at: 1300 }, 390), 0);
});

test("the viewer accepts a deliberate wide-screen swipe while preserving browser edges", () => {
  const start = { x: 900, y: 350, at: 1000 };
  const end = { x: 790, y: 362, at: 1300 };
  assert.equal(gallerySwipeStep(start, end, 1512, 96), 1);
  assert.equal(gallerySwipeStep(start, end, 1512), 0);
  assert.equal(gallerySwipeStep(start, { ...end, x: 805 }, 1512, 96), 0);
  assert.equal(
    gallerySwipeStep({ ...start, x: 1500 }, { ...end, x: 1390 }, 1512, 96),
    0,
  );
});

function returnHarness() {
  const log = [];
  let rendered;
  let timeout;
  let frame;
  const finish = settleGalleryViewerReturn({
    subscribeRendered(done) {
      log.push("subscribe");
      rendered = done;
      return () => log.push("unsubscribe");
    },
    schedule(done) {
      log.push("schedule");
      timeout = done;
      return () => log.push("cancel");
    },
    scheduleFrame(done) {
      log.push("schedule frame");
      frame = done;
      return () => {
        log.push("cancel frame");
        frame = undefined;
      };
    },
    leaveEntry() {
      log.push("back");
    },
    finish() {
      log.push("release");
    },
  });
  return {
    log,
    finish,
    rendered: () => rendered(),
    timeout: () => timeout(),
    frame: () => frame?.(),
  };
}

test("close observes the router before Back, retains the lock, and releases exactly once", () => {
  const harness = returnHarness();
  assert.deepEqual(harness.log, ["subscribe", "schedule", "back"]);
  harness.rendered();
  harness.rendered();
  assert.deepEqual(harness.log, ["subscribe", "schedule", "back", "schedule frame"]);
  harness.frame();
  assert.equal(harness.log.includes("release"), false);
  harness.frame();
  assert.deepEqual(harness.log, [
    "subscribe",
    "schedule",
    "back",
    "schedule frame",
    "schedule frame",
    "unsubscribe",
    "cancel",
    "cancel frame",
    "release",
  ]);
  harness.timeout();
  harness.finish();
  assert.equal(harness.log.filter((item) => item === "release").length, 1);
});

test("fallback and reopening/unmount cancel old restoration before a new session owns the page", () => {
  for (const action of ["timeout", "finish"]) {
    const harness = returnHarness();
    harness.rendered();
    harness[action]();
    harness.frame();
    harness.rendered();
    assert.equal(harness.log.filter((item) => item === "release").length, 1);
  }
});

test("gallery uses the shared server-rendered viewport cover outside its paint clip", () => {
  const css = readFileSync(new URL("../src/styles-gallery.css", import.meta.url), "utf8");
  const root = readFileSync(new URL("../src/routes/__root.tsx", import.meta.url), "utf8");
  const page = readFileSync(
    new URL("../src/components/gallery/gallery-page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(
    root,
    /<body[^>]*>\s*<SkipLink \/>\s*<ContentProtection \/>\s*\{chrome && <div className="viewport-chrome-cover" aria-hidden="true" \/>\}/,
  );
  assert.doesNotMatch(page, /createPortal|gallery-statusbar-cover/);
  const header = css.match(/\.gallery-topbar \{[\s\S]*?\n\}/)[0];
  assert.match(header, /background: #171614;/);
  assert.match(header, /backdrop-filter: none;/);
});

test("short viewers reclaim the site's generic footer padding and keep collapsed tools on one row", () => {
  const css = readFileSync(new URL("../src/styles-gallery.css", import.meta.url), "utf8");
  const footer = [...css.matchAll(/\.gallery-viewer-footer \{([\s\S]*?)\n\}/g)]
    .map((match) => match[1])
    .find((rule) => rule.includes("min-height: 58px"));
  assert.match(footer, /padding: 14px 0 0;/);
  assert.match(footer, /background: transparent;/);
  assert.match(css, /\.gallery-viewer-tools:not\(\[open\]\) \{\s*flex-basis: auto;/);
});
