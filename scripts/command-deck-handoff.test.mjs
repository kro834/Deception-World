import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import * as worldPosters from "../src/components/command-deck/world-posters.ts";
import * as poster from "../src/lib/command-deck-poster.ts";
import * as sweetWar from "../src/lib/sweet-war.ts";
import * as pendingImages from "../src/lib/release-pending-images.js";
import * as swipeLifecycle from "../src/lib/side-menu-swipe-lifecycle.js";
import { LATEST_PUBLISHED_EPISODE } from "../src/lib/episode-route-meta.ts";

const source = readFileSync(new URL("../src/components/command-deck/command-deck.tsx", import.meta.url), "utf8");
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
// The rider wall reads each rider's file and its two smaller steps.
const launcherTiles = new Proxy({}, {
  get: (_, route) => ({ source: route, variants: [{ path: route }, { path: route }] }),
});
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
};
const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
function find(tree, predicate) {
  if (!tree || typeof tree !== "object") return null;
  if (predicate(tree)) return tree;
  for (const child of [tree.props?.children].flat(Infinity)) {
    const found = find(child, predicate);
    if (found) return found;
  }
  return null;
}

function testPosterFrames(index = 0) {
  const frames = { current: { index, key: 0 }, previous: null, pending: null };
  let key = 0;
  let finish;
  const settle = (frame, ready) => {
    if (!frame || frame !== frames.pending) return;
    frames.pending = null;
    if (ready) {
      frames.previous = frames.current;
      frames.current = frame;
    }
    finish(ready);
  };
  return {
    frames,
    show(next, { retry } = {}) {
      settle(frames.pending, false);
      if (next === frames.current.index && !retry) return Promise.resolve(true);
      frames.pending = { index: next, key: ++key };
      return new Promise((resolve) => { finish = resolve; });
    },
    load: (frame) => settle(frame, true),
    cancel: () => settle(frames.pending, false),
    settle,
  };
}

function listenerHub() {
  const handlers = new Map();
  return {
    addEventListener(name, fn) {
      if (!handlers.has(name)) handlers.set(name, new Set());
      handlers.get(name).add(fn);
    },
    removeEventListener(name, fn) { handlers.get(name)?.delete(fn); },
    fire(name, event = {}) {
      event.type ??= name;
      for (const fn of handlers.get(name) ?? []) fn(event);
    },
  };
}

function runtime({ draw = 0, random = () => 0, reduced = false, economy = false, scene = 0, viewport, measured, cold = false, leadImage, reloadFrom, documentLead = false } = {}) {
  const mounted = [], deadlines = new Map();
  const effectDependencies = [];
  const paint = deferred(), route = deferred(), cleanups = [], starts = [], navigations = [], warmups = [], cancellations = [];
  const saved = [], backgroundImages = [], priorities = [], promoted = [];
  let assetWork;
  const readiness = deferred(), assigned = [], connectivity = { onLine: true };
  const windowEvents = listenerHub(), documentEvents = listenerHub();
  const visualViewport = viewport && { ...listenerHub(), ...viewport };
  const window = {
    ...windowEvents,
    __dwPoster: reloadFrom ? -1 : draw, innerWidth: 1000, innerHeight: 800, scrollX: 0, scrollY: 0,
    performance: { getEntriesByType: () => [{ type: "reload" }] },
    visualViewport, matchMedia: () => ({ matches: reduced }),
    setTimeout: (fn, delay) => { deadlines.set(fn, delay); return fn; },
    clearTimeout: (fn) => deadlines.delete(fn),
    navigator: connectivity,
    location: { href: "http://local.test/", assign: (href) => assigned.push(href) },
  };
  const document = {
    ...documentEvents,
    hidden: false,
    documentElement: { dataset: economy ? { worldEffects: "economy" } : {} },
    dispatchEvent: (event) => { cancellations.push(event.type); },
  };
  class TestElement {
    constructor(selector, parent = null) {
      this.selector = selector;
      this.parent = parent;
    }
    closest(selector) {
      if (selector === this.selector) return this;
      return this.parent?.closest(selector) ?? null;
    }
    blur() {}
  }
  const link = new TestElement("a[href]");
  const menuTrigger = new TestElement(".command-deck-menu button.side-panel-trigger");
  const values = [], refs = [];
  const expectedInitialIndex = [0, 12, 15][scene] + draw;
  const posterFrames = testPosterFrames(expectedInitialIndex);
  let allow = true, failure = false, warmThrows = false, decoded = true, constrained = false, stateIndex, refIndex, effectIndex;
  let matches = [{ status: "success" }];
  let tree;
  const jsx = (type, props) => ({ type, props });
  const gate = {
    ...(cold ? { prepare: () => readiness.promise } : {}),
    beginOpeningHandoff(value) { starts.push(value); return allow; },
    async go(value) { navigations.push(value); if (failure) throw new Error("route cancelled"); await route.promise; },
  };
  const exports = {};
  runInNewContext(code, {
    exports, CustomEvent, Element: TestElement,
    Image: class { constructor() { backgroundImages.push(this); } },
    window, document,
    require(name) {
      if (name === "@/lib/release-pending-images.js") return pendingImages;
      if (name === "@/lib/side-menu-swipe-lifecycle.js") return swipeLifecycle;
      if (name === "@/lib/episode-route-meta") return { LATEST_PUBLISHED_EPISODE };
      if (name === "@/lib/sweet-war") return sweetWar;
      if (name === "react") return {
        useRef: (current) => (refs[refIndex++] ??= { current }),
        useState(initial) {
          const index = stateIndex++;
          if (!(index in values)) values[index] = index === 0 && scene && !reloadFrom ? { scene, artwork: draw }
            : typeof initial === "function" ? initial() : initial;
          return [
            values[index],
            (value) => { values[index] = typeof value === "function" ? value(values[index]) : value; },
          ];
        },
        useCallback(fn, dependencies) {
          if (!reloadFrom) return fn;
          const index = refIndex++;
          const memo = refs[index];
          if (memo && dependencies.every((value, i) => Object.is(value, memo.dependencies[i]))) return memo.fn;
          refs[index] = { fn, dependencies };
          return fn;
        },
        useEffect(effect, dependencies) {
          const index = effectIndex++;
          if (index in cleanups) {
            if (!reloadFrom || dependencies.every((value, i) => Object.is(value, effectDependencies[index][i]))) return;
            cleanups[index]?.();
          }
          effectDependencies[index] = dependencies;
          if (leadImage && (!tree || reloadFrom)) mounted.push(() => { cleanups[index] = effect(); });
          else cleanups[index] = effect();
        },
      };
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (name === "@/components/shared-navigation-context") return { useLoadGate: () => gate };
      if (name === "@tanstack/react-router") return { useRouter: () => ({ preloadRoute: (value) => { warmups.push(value); if (warmThrows) throw new Error("warmup unavailable"); return Promise.resolve(matches); } }) };
      if (name === "@/lib/visual-paint") return { waitForVisualPaint: () => paint.promise };
      if (name === "@/lib/asset-loader") return {
        WORLD_ENTER_ASSETS: ["/world.webp"], DREAM_CHAPTER_ENTER_ASSETS: ["/dream.webp"], SWEET_WAR_ENTER_ASSETS: ["/sweet-war-logo-640.webp"],
        assetsWarmed: () => decoded,
        isConstrainedConnection: () => constrained,
        promoteQueuedAsset: (asset) => promoted.push(asset),
        preloadAssets: async (value, _, priority) => {
          warmups.push(value);
          priorities.push(priority);
          await assetWork;
        },
      };
      if (name === "@/lib/opening-logo") return { OPENING_LOGO_FIRST: { src: "/logo.webp" } };
      if (name === "./world-posters") return worldPosters;
      if (name === "@/lib/command-deck-poster") return {
        ...poster, drawWorldPoster: (count, previous) => poster.drawWorldPoster(count, previous, random),
      };
      if (name === "@/lib/thumbnail-images") return { posterImage: () => ({}), episodeThumbnail: () => ({}), LAUNCHER_TILE_IMAGES: launcherTiles };
      if (name === "@/lib/rexonance-images") return { rexonanceImage: () => ({}) };
      if (name === "@/lib/local-history-return") return { readLocalHistoryReturn: () => null, rememberLocalHistoryReturn() {} };
      if (name === "@/lib/command-deck-selection") return {
        readDeckSelection: () => reloadFrom ?? null,
        saveDeckSelection: (_, selection) => saved.push(selection),
      };
      if (name === "@/components/artwork-stage/artwork-stage") return { ArtworkStage() {} };
      if (name === "@/components/artwork-stage/poster-discussion-slot") {
        return { PosterDiscussionSlot() {} };
      }
      if (name === "@/components/artwork-stage/use-decoded-artwork-frames") {
        return { useDecodedArtworkFrames: (_, initialIndex) => {
          assert.equal(initialIndex, expectedInitialIndex);
          return posterFrames;
        } };
      }
      if (name === "@/components/screening-ended") return { ScreeningEndedBadge() {}, isScreeningEnded: () => false };
      if (name === "lucide-react") return {};
      throw new Error(`Unexpected dependency ${name}`);
    },
  });
  const render = () => {
    stateIndex = 0;
    refIndex = 0;
    effectIndex = 0;
    tree = exports.CommandDeck({ documentLead });
    if (leadImage && (reloadFrom || mounted.length)) {
      const stage = find(tree, (node) => node.props?.variant === "home");
      const lead = find(stage.props.media, (node) => node.props?.imageRef);
      if (lead) {
        lead.props.imageRef.current = posterFrames.frames.current.key === 0 ? leadImage : null;
      }
      mounted.splice(0).forEach((mount) => mount());
    }
    return tree;
  };
  render();
  const entry = find(tree, (node) => node.type?.name === "DeckWorldEntry");
  const logoRect = measured ?? { left: 650, top: 220, width: 250, height: 167 };
  if (entry) entry.props.logoRef.current = {
    currentSrc: "/logo-960.webp", src: "/logo.webp", getBoundingClientRect: () => logoRect,
  };
  const anchor = entry?.type(entry.props);
  return {
    get tree() { return tree; }, deadlines, priorities, promoted,
    set assets(value) { assetWork = value; },
    render, posterFrames, anchor, entry, starts, navigations, warmups,
    paint, route, logoRect, cancellations, saved, backgroundImages, readiness, assigned, connectivity,
    window, document,
    fire: windowEvents.fire,
    otherLink: (extra = {}) => documentEvents.fire("click", {
      target: new TestElement("a[href]"), button: 0, ...extra,
    }),
    openMenu: (detail) => documentEvents.fire("click", {
      target: detail === 0 ? menuTrigger : new TestElement("svg", menuTrigger),
      button: 0, detail,
    }),
    set matches(value) { matches = value; },
    set decoded(value) { decoded = value; }, set constrained(value) { constrained = value; },
    set allow(value) { allow = value; }, set failure(value) { failure = value; }, set warmThrows(value) { warmThrows = value; },
    unmount() { cleanups.forEach((cleanup) => cleanup?.()); },
    click(extra = {}) {
      const event = { defaultPrevented: false, button: 0, detail: 1, currentTarget: link, target: link,
        preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, ...extra };
      documentEvents.fire("click", event);
      anchor.props.onClick(event); return event;
    },
  };
}

test("World deck entry retains its native href and starts one covered handoff before route work", async () => {
  const ui = runtime();
  assert.equal(ui.anchor.props.href, "/world");
  assert.equal(ui.anchor.props.className, "command-deck-enter");
  ui.click(); ui.click();
  assert.equal(ui.starts.length, 1);
  assert.equal(ui.starts[0].logoRect, ui.logoRect);
  assert.equal(ui.starts[0].logoSrc, "/logo-960.webp");
  assert.equal(ui.navigations.length, 0, "route work waits for the existing two-paint promise");
  ui.paint.resolve(); await flush();
  assert.equal(ui.navigations.length, 1);
  assert.equal(ui.navigations[0].to, "/world");
  assert.equal(ui.navigations[0].transitionCovered, true);
  assert.deepEqual(Array.from(ui.navigations[0].assets), ["/world.webp"]);
  ui.click(); assert.equal(ui.starts.length, 1, "an in-flight route cannot start a second dive");
  ui.route.resolve(); await flush(); ui.unmount();
  assert.deepEqual(ui.cancellations, [], "normal navigation unmount must retain the arrival cover");
});

test("modified and prevented clicks retain browser navigation without starting a handoff", () => {
  for (const extra of [{ button: 1 }, { metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { defaultPrevented: true }]) {
    const ui = runtime(); const event = ui.click(extra);
    assert.equal(ui.starts.length, 0); assert.equal(ui.navigations.length, 0);
    assert.equal(event.defaultPrevented, extra.defaultPrevented === true); ui.unmount();
  }
});

test("the three illustrated work selectors retain native destinations and name the selected panel", () => {
  const paths = ["/world", "/dream-chapter", "/final-stage"];
  for (const scene of [0, 1, 2]) {
    const ui = runtime({ scene });
    const shelf = find(ui.tree, (node) => node.props?.className === "command-deck-scene-buttons");
    const tabs = shelf.props.children;
    const panel = find(ui.tree, (node) => node.props?.id === "command-deck-work-panel");
    assert.ok(panel, "the active artwork, title and entries share a panel");
    assert.equal(panel.props["aria-labelledby"], tabs[scene].props.id);
    assert.deepEqual(Array.from(tabs, (tab) => tab.props.href), paths);
    for (const tab of tabs) {
      // The thumbnail is a CommittedImage (an <img> whose sources attach on commit).
      const image = find(
        tab,
        (node) => node.type === "img" || node.type?.name === "CommittedImage",
      );
      assert.ok(image?.props.src, tab.props.href);
      assert.equal(image.props.alt, "", "the adjacent work name labels its thumbnail");
    }
    const chapters = find(panel, (node) => node.props?.className === "command-deck-chapter-links");
    if (scene === 2) {
      assert.equal(chapters, null, "Sweet War has no announced chapters yet");
      assert.equal(workCoverElement(ui, "final").props.src, "/sweet-war-logo-640.webp");
    } else {
      assert.equal(chapters.props.children.length, 3);
      for (const link of chapters.props.children) {
        assert.ok(link.props.href.startsWith(paths[scene] + "#"));
      }
    }
    ui.unmount();
  }
});

test("World and Dream expose all their directly selectable posters and name their own entrances", () => {
  for (const scene of [0, 1]) {
    const ui = runtime({ scene });
    const stage = find(ui.tree, (node) => node.props?.variant === "home");
    const strip = find(stage.props.controls, (node) => node.props?.className === "command-deck-art-strip");
    assert.ok(strip, "a reader can choose a poster without cycling through earlier images");
    const choices = strip.props.children;
    assert.equal(choices.length, [12, 3][scene]);
    assert.equal(choices.filter((choice) => choice.props["aria-pressed"]).length, 1);
    for (const [index, choice] of choices.entries()) {
      assert.equal(choice.type, "button");
      assert.ok(choice.props["aria-label"].includes(String(index + 1)));
      const preview = find(
        choice,
        (node) =>
          (node.type === "img" || node.type?.name === "CommittedImage") && node.props.alt === "",
      );
      assert.match(preview.props.src, new RegExp(`^/work-posters/${["world", "dream"][scene]}-${index + 1}-112\\.webp$`));
      assert.ok(readFileSync(new URL(`../public${preview.props.src}`, import.meta.url)).length < 12_000);
    }
    assert.deepEqual(ui.backgroundImages, [], "a work loads its full artwork only when selected");
    const entry = ui.entry || find(ui.tree, (node) => node.props?.className === "command-deck-enter");
    const text = find(entry, (node) => node.type === "strong").props.children;
    assert.equal(text, ["世界に入る", "ドリームチャプターへ"][scene]);
    ui.unmount();
  }
});

test("Sweet War shows one logo with the announced title, status and route", async () => {
  const ui = runtime({ scene: 2 });
  const visual = artworkControls(ui);
  assert.equal(visual.stage.props.artwork.id, "final-0");
  assert.equal(visual.stage.props.artwork.src, "/sweet-war-logo.webp");
  assert.equal(visual.stage.props.controls, false);
  assert.match(visual.current.props.children.props.srcSet, /sweet-war-logo-640\.webp 640w/);
  assert.match(visual.current.props.children.props.srcSet, /sweet-war-logo-960\.webp 960w/);
  assert.match(visual.current.props.children.props.alt, /10th 仮面ライダーサーガ スイートウォー/u);
  const heading = find(visual.stage, (node) => node.type === "h1");
  assert.equal(heading.props["aria-label"], "SWEET WAR");
  assert.equal(find(visual.stage, (node) => node.props?.className === "command-deck-stage-lead").props.children, "公開準備中");
  const entry = find(visual.stage, (node) => node.props?.className === "command-deck-enter");
  assert.equal(entry.props.href, "/final-stage");
  assert.equal(find(entry, (node) => node.type === "strong").props.children, "スイートウォーへ");

  const anchor = entry.type(entry.props);
  anchor.props.onFocus();
  await flush();
  assert.deepEqual(Array.from(ui.warmups[1]), ["/sweet-war-logo-640.webp"]);
  posterPress(ui, posterPointer(160, 120));
  posterRelease(ui, posterPointer(90, 120));
  assert.equal(ui.posterFrames.frames.pending, null);
  assert.deepEqual(ui.cancellations, []);
  ui.unmount();
});

test("each new World print keeps its aspect ratio and comment thread at every delivered size", async () => {
  const { default: sharp } = await import("sharp");
  const { default: threads } = await import("../src/lib/discussion/image-assets.generated.ts");
  const ui = runtime();
  const targets = new Set();
  for (let index = 3; index < 12; index++) {
    const button = artworkControls(ui).choices[index];
    button.props.onClick();
    const { src, srcSet, width, height, onLoad } = artworkControls(ui).pending.props.children.props;
    const stem = `/work-posters/world-${index + 1}`;
    assert.equal(src, stem + ".webp");
    assert.ok(threads[src]);
    targets.add(threads[src]);
    const candidates = srcSet.split(", ");
    assert.equal(candidates[0], stem + "-640.webp 640w");
    assert.equal(candidates.at(-1), `${src} ${width}w`);
    for (const entry of [stem + "-112.webp 112w", ...candidates]) {
      const [path, size] = entry.split(" ");
      const image = await sharp(readFileSync(new URL("../public" + path, import.meta.url))).metadata();
      assert.equal(image.width + "w", size);
      assert.equal(image.height, Math.round(image.width * height / width));
      assert.equal(threads[path], threads[src]);
    }
    onLoad({ currentTarget: {} });
    await flush();
    assert.equal(artworkControls(ui).number, String(index + 1).padStart(2, "0"));
    assert.equal(ui.saved.at(-1).artwork, index);
  }
  assert.equal(targets.size, 9);
  ui.unmount();
});

const posterPointer = (x, y, extra = {}) => ({
  isPrimary: true, pointerType: "touch", pointerId: 9, clientX: x, clientY: y,
  target: { closest: (selector) => selector === ".artwork-stage__aperture" }, ...extra,
});
const posterPanel = (ui) => find(ui.tree, (node) => node.props?.id === "command-deck-work-panel");
const posterPress = (ui, pointer) => {
  ui.fire("pointerdown", pointer);
  posterPanel(ui).props.onPointerDown(pointer);
};
const posterRelease = (ui, pointer) => {
  ui.fire("pointerup", pointer);
  posterPanel(ui).props.onPointerUp(pointer);
};

test("poster swipes accept deliberate horizontal touches and leave vertical gestures to the page", async () => {
  const ui = runtime();
  const findPanel = () => find(ui.render(), (node) => node.props?.id === "command-deck-work-panel");
  let panel = findPanel();
  const pointer = posterPointer;
  const swipe = (start, end) => {
    panel.props.onPointerDown(start);
    panel.props.onPointerUp(end);
  };
  swipe(pointer(120, 120), pointer(65, 120));
  assert.equal(ui.posterFrames.frames.pending.index, 1);
  assert.deepEqual(ui.cancellations, ["deception-world:deck-poster-swipe"]);
  ui.posterFrames.settle(ui.posterFrames.frames.pending, true);
  await flush();
  panel = findPanel();
  swipe(pointer(120, 120), pointer(175, 120));
  assert.equal(ui.posterFrames.frames.pending.index, 0);
  ui.posterFrames.settle(ui.posterFrames.frames.pending, true);
  await flush();
  panel = findPanel();
  assert.deepEqual(ui.saved.map((selection) => [selection.scene, selection.artwork]), [[0, 0], [0, 1], [0, 0]]);
  swipe(pointer(120, 120), pointer(92, 120));
  swipe(pointer(120, 120), pointer(70, 180));
  swipe(pointer(120, 120, { pointerType: "mouse" }), pointer(35, 120));
  swipe(pointer(120, 120, { target: { closest: () => null } }), pointer(35, 120));
  panel.props.onPointerDown(pointer(120, 120));
  panel.props.onPointerCancel(pointer(120, 120));
  panel.props.onPointerUp(pointer(35, 120));
  panel.props.onPointerDown(pointer(120, 120));
  panel.props.onPointerDown(pointer(121, 125, { isPrimary: false, pointerId: 10 }));
  panel.props.onPointerUp(pointer(35, 120));
  assert.equal(ui.saved.length, 3);
  assert.deepEqual(ui.cancellations, Array(2).fill("deception-world:deck-poster-swipe"),
    "only completed horizontal swipes take over a pending menu");
  const strip = find(find(ui.tree, (node) => node.props?.variant === "home").props.controls, (node) => node.props?.className === "command-deck-art-strip");
  strip.props.children[2].props.onClick();
  ui.posterFrames.settle(ui.posterFrames.frames.pending, true);
  await flush();
  assert.equal(ui.saved.at(-1).artwork, 2);
  ui.unmount();
});

const posterSwipeInterruptions = {
  "a mouse press takes over from the touch": (ui) => {
    ui.fire("pointerdown", { pointerId: 1, pointerType: "mouse", button: 0 });
  },
  "a second touch lands and lifts outside the work panel": (ui) => {
    const outside = posterPointer(60, 60, { pointerId: 10, isPrimary: false, target: {} });
    ui.fire("pointerdown", outside);
    ui.fire("pointerup", outside);
  },
  "the browser reports a second contact through touch events": (ui) => {
    ui.fire("touchstart", { touches: [{ identifier: 1 }, { identifier: 2 }] });
  },
  "the viewport has zoomed by release": ({ window }) => { window.visualViewport.scale = 1.5; },
  "pinch zoom starts and ends before release": ({ window }) => {
    window.visualViewport.scale = 1.5;
    window.visualViewport.fire("resize");
    window.visualViewport.scale = 1;
    window.visualViewport.fire("resize");
  },
  "the poster loses pointer capture": (_, panel) => {
    panel.props.onLostPointerCapture?.(posterPointer(90, 120));
  },
  "the reader leaves the work panel": (_, panel) => {
    panel.props.onPointerLeave?.(posterPointer(90, 120));
  },
  "the browser hides and restores the page": (ui) => { ui.fire("pagehide"); },
  "the reader backgrounds the tab": ({ document }) => {
    document.hidden = true;
    document.fire("visibilitychange");
    document.hidden = false;
  },
  "the reader traverses history": (ui) => { ui.fire("popstate"); },
  "the page has already scrolled": ({ window }) => { window.scrollY += 75; },
  "the viewport rotates": (ui) => { ui.fire("orientationchange"); },
  "the menu takes over by keyboard while still loading": (ui) => { ui.openMenu(0); },
  "the pending menu opens between press and lift": (ui) => {
    ui.fire("deception-world:side-menu-open-input");
  },
  "the menu is open at release": ({ document }) => {
    document.documentElement.dataset.sideMenuOpen = "true";
  },
};
for (const [description, interrupt] of Object.entries(posterSwipeInterruptions)) {
  test(`poster ignores the original release after ${description}`, () => {
    const ui = runtime({ viewport: { scale: 1, width: 1000 } });
    posterPress(ui, posterPointer(180, 120));
    interrupt(ui, posterPanel(ui));
    posterRelease(ui, posterPointer(85, 121));
    assert.equal(ui.posterFrames.frames.pending, null, "the obsolete release requested another poster");
    assert.deepEqual(ui.cancellations, [], "an interrupted swipe must leave a pending menu alone");
    ui.unmount();
  });
}

test("a new primary touch recovers when the old contact ends outside the document", () => {
  for (const interrupt of ["onPointerLeave", "onLostPointerCapture"]) {
    const ui = runtime({ viewport: { scale: 1, width: 390 } });
    const old = posterPointer(180, 120);
    posterPress(ui, old);
    posterPanel(ui).props[interrupt](old);
    // No pointerup/pointercancel for the old id. A fresh primary touch
    // establishes that all earlier fingers have already left the screen.
    posterPress(ui, posterPointer(180, 120, { pointerId: 15 }));
    posterRelease(ui, posterPointer(85, 121, { pointerId: 15 }));
    assert.equal(ui.posterFrames.frames.pending?.index, 1, interrupt);
    assert.deepEqual(ui.cancellations, ["deception-world:deck-poster-swipe"]);
    ui.unmount();
  }
});

test("poster swipes leave both viewport edges to browser and menu gestures", () => {
  for (const [start, end] of [[24, 100], [976, 900]]) {
    const ui = runtime({ viewport: { scale: 1, width: 1000 } });
    posterPress(ui, posterPointer(start, 120));
    posterRelease(ui, posterPointer(end, 120));
    assert.equal(ui.posterFrames.frames.pending, null);
    assert.deepEqual(ui.cancellations, []);
    ui.unmount();
  }
});

test("a fresh pen swipe and a rapid reverse touch still supersede an undecoded poster", async () => {
  const ui = runtime({ viewport: { scale: 1, width: 1000 } });
  const pen = { pointerType: "pen", pointerId: 18 };
  posterPress(ui, posterPointer(180, 120));
  posterPress(ui, posterPointer(188, 120, pen));
  posterRelease(ui, posterPointer(85, 120, pen));
  posterRelease(ui, posterPointer(75, 120));
  assert.equal(ui.posterFrames.frames.pending, null, "touch and pen cannot take turns owning the same stroke");
  assert.deepEqual(ui.cancellations, []);

  posterPress(ui, posterPointer(180, 120, pen));
  ui.window.innerHeight += 10;
  ui.fire("resize");
  ui.window.visualViewport.fire("resize");
  posterRelease(ui, posterPointer(85, 120, pen));
  assert.equal(ui.posterFrames.frames.pending.index, 1, "browser toolbar height does not invalidate the stroke");

  ui.render();
  posterPress(ui, posterPointer(85, 120));
  posterRelease(ui, posterPointer(180, 120));
  await flush();
  assert.equal(ui.posterFrames.frames.pending, null);
  assert.equal(ui.posterFrames.frames.current.index, 0);
  assert.equal(ui.saved.at(-1).artwork, 0);
  assert.deepEqual(ui.cancellations, Array(2).fill("deception-world:deck-poster-swipe"));
  ui.unmount();
});

test("entry passes reduced/economy and keyboard intent through the existing handoff", async () => {
  const ui = runtime({ reduced: true, economy: true }); ui.click({ detail: 0 });
  assert.equal(ui.starts[0].reducedMotion, true); assert.equal(ui.starts[0].economy, true);
  ui.paint.resolve(); await flush(); assert.equal(ui.navigations[0].focusDestination, true);
  ui.route.resolve(); await flush(); ui.unmount();
});

test("rejected, cancelled and unmounted entries never leave a local navigation latch", async () => {
  const rejected = runtime(); rejected.allow = false; rejected.click();
  assert.equal(rejected.navigations.length, 0);
  rejected.allow = true; rejected.click(); assert.equal(rejected.starts.length, 2);
  rejected.paint.resolve(); rejected.route.resolve(); await flush(); rejected.unmount();
  const cancelled = runtime(); cancelled.failure = true; cancelled.click(); cancelled.paint.resolve(); await flush();
  cancelled.failure = false; cancelled.click(); await flush(); assert.equal(cancelled.navigations.length, 2);
  cancelled.route.resolve(); await flush(); cancelled.unmount();
  const departed = runtime(); departed.click(); departed.unmount(); departed.paint.resolve(); await flush();
  assert.equal(departed.navigations.length, 0, "a late paint cannot navigate after Back or unmount");
  assert.deepEqual(departed.cancellations, ["deception-world:cancel-route-transition"], "prepaint departure releases the provider through its existing cancellation contract");
});

test("pointer, keyboard and touch intent warm the World route and assets only once", async () => {
  const ui = runtime(); ui.anchor.props.onPointerEnter(); ui.anchor.props.onFocus(); ui.anchor.props.onTouchStart();
  await flush(); assert.equal(ui.warmups.length, 2); ui.unmount();
});

test("a resolved warm-up without decoded art can be retried on fresh deck intent", async () => {
  for (const scene of [0, 1, 2]) {
    const ui = runtime({ scene });
    const entry = find(ui.tree, (node) => node.props?.className === "command-deck-enter");
    const anchor = ui.anchor ?? entry.type(entry.props);
    ui.decoded = false;
    anchor.props.onFocus();
    await flush();
    assert.equal(ui.warmups.length, 2);
    ui.decoded = true;
    anchor.props.onFocus();
    await flush();
    assert.equal(ui.warmups.length, 4, "a fresh interaction can recover a missed image");
    anchor.props.onFocus();
    await flush();
    assert.equal(ui.warmups.length, 4, "after success keep the original reservation");
    ui.unmount();
  }
});

test("a failed or redirected route needs new intent, while a known 404 stays settled", async () => {
  for (const response of [undefined, [{ status: "success" }, { status: "error" }], [{ status: "notFound" }]]) {
    const ui = runtime();
    ui.matches = response;
    ui.anchor.props.onFocus();
    await flush();
    assert.equal(ui.warmups.length, 2);
    ui.matches = [{ status: "success" }];
    ui.anchor.props.onFocus();
    await flush();
    assert.equal(ui.warmups.length, response?.[0]?.status === "notFound" ? 2 : 4);
    ui.unmount();
  }
});

test("constrained links defer speculation while touch intent can still prepare the destination", async () => {
  for (const scene of [0, 1, 2]) {
    const ui = runtime({ scene });
    const entry = find(ui.tree, (node) => node.props?.className === "command-deck-enter");
    const anchor = ui.anchor ?? entry.type(entry.props);
    ui.constrained = true;
    anchor.props.onFocus();
    await flush();
    assert.equal(ui.warmups.length, 0);
    anchor.props.onTouchStart();
    await flush();
    assert.equal(ui.warmups.length, 2);
    ui.unmount();
  }
});

test("Dream and Sweet War use guarded entry without the World dive", () => {
  for (const scene of [1, 2]) {
    const ui = runtime({ scene }); assert.equal(ui.entry, null);
    const entry = find(ui.tree, (node) => node.props?.className === "command-deck-enter");
    assert.equal(entry.type.name, "DeckLink");
    assert.ok(["/dream-chapter", "/final-stage"].includes(entry.props.href)); ui.unmount();
  }
});


test("offscreen mobile logo rings use a modest viewport-local origin without changing the source artwork", async () => {
  const ui = runtime({
    viewport: { offsetLeft: 30, offsetTop: 50, width: 390, height: 844 },
    measured: { left: 40, top: 1000, width: 200, height: 134 },
  });
  ui.click(); const source = ui.starts[0];
  assert.equal(source.logoSrc, "/logo-960.webp");
  assert.ok(source.logoRect.width <= 208);
  assert.ok(Math.abs(source.logoRect.left + source.logoRect.width * 0.573 - (30 + 390 * 0.5)) < 0.001);
  assert.ok(Math.abs(source.logoRect.top + source.logoRect.height * 0.315 - (50 + 844 * 0.42)) < 0.001);
  ui.paint.resolve(); ui.route.resolve(); await flush(); ui.unmount();
});


test("synchronous intent warmup failure is handled and permits a later retry", async () => {
  const ui = runtime(); ui.warmThrows = true;
  assert.doesNotThrow(() => ui.anchor.props.onFocus()); await flush();
  assert.equal(ui.warmups.length, 2, "one warmup failure does not prevent the other preparation");
  ui.warmThrows = false; ui.anchor.props.onFocus(); await flush();
  assert.equal(ui.warmups.length, 4); ui.unmount();
});

test("a missing source logo retains usable World navigation without starting a broken dive", async () => {
  const ui = runtime(); ui.entry.props.logoRef.current = null; ui.click();
  assert.equal(ui.starts.length, 0); assert.equal(ui.navigations[0].to, "/world");
  assert.equal(ui.navigations[0].transitionCovered, undefined);
  ui.route.resolve(); await flush(); ui.unmount();
});

function visualPaintClock() {
  const frames = [], timers = [], exports = {};
  runInNewContext(ts.transpileModule(readFileSync(new URL("../src/lib/visual-paint.ts", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText, { exports, window: {
    requestAnimationFrame: (callback) => frames.push(callback),
    setTimeout: (callback, delay) => timers.push({ callback, delay }),
  } });
  return { frames, timers, wait: exports.waitForVisualPaint };
}

test("the shared title/deck clock waits exactly two paint frames", async () => {
  const clock = visualPaintClock(); let complete = false;
  clock.wait().then(() => { complete = true; });
  assert.equal(clock.timers[0].delay, 96);
  clock.frames.shift()(); await flush(); assert.equal(complete, false);
  clock.frames.shift()(); await flush(); assert.equal(complete, true);
});

test("the shared clock retains the title's 96ms frozen-tab fail-safe", async () => {
  const clock = visualPaintClock(); let complete = false;
  clock.wait().then(() => { complete = true; });
  clock.timers[0].callback(); await flush(); assert.equal(complete, true);
});

function deckPauseRuntime({ hidden = false, reduced = false, economy = false, drawable = true, observe = false, block } = {}) {
  const imports = [], stages = [];
  let intersect;
  const targets = new Set();
  class Observer {
    constructor(fn) { intersect = fn; }
    observe(target) { targets.add(target); }
    unobserve(target) { targets.delete(target); }
    disconnect() { targets.clear(); }
  }
  const callbacks = [], effects = [], cleanups = [], pauses = { gpu: [], html: [] }, disposed = [];
  class Surface extends EventTarget {
    listeners = new Map();
    addEventListener(type, callback) {
      super.addEventListener(type, callback);
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type).add(callback);
    }
    removeEventListener(type, callback) { super.removeEventListener(type, callback); this.listeners.get(type)?.delete(callback); }
  }
  const document = Object.assign(new Surface(), { hidden, documentElement: { dataset: economy ? { worldEffects: "economy" } : {} } });
  const window = Object.assign(new Surface(), {
    innerWidth: 1000, innerHeight: 800,
    matchMedia: () => motion,
    setTimeout: (callback) => callbacks.push(callback),
    clearTimeout() {},
  });
  const motion = Object.assign(new Surface(), { matches: reduced });
  const exports = {}, jsx = (type, props) => ({ type, props });
  const renderer = (kind) => ({ setPaused: (value) => pauses[kind].push(value), setScene(index) { stages.push(index); }, update() {}, pulse() {}, dispose: () => disposed.push(kind) });
  runInNewContext(code, {
    exports, document, Image: class {},
    IntersectionObserver: observe ? Observer : undefined,
    HTMLCanvasElement: drawable ? class { requestPaint() {} } : class {},
    window,
    require(name) {
      if (name === "@/lib/episode-route-meta") return { LATEST_PUBLISHED_EPISODE };
      if (name === "@/lib/side-menu-swipe-lifecycle.js") return swipeLifecycle;
      if (name === "react") return { useRef: (current) => ({ current }), useState: (value) => [typeof value === "function" ? value() : value, () => {}], useEffect: (effect) => effects.push(effect), useCallback: (fn) => fn };
      if (name === "@/components/artwork-stage/use-decoded-artwork-frames") {
        const posterFrames = testPosterFrames();
        return { useDecodedArtworkFrames: () => posterFrames };
      }
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (name === "@/lib/command-deck-renderer" || name === "@/lib/command-deck-html-canvas") {
        const kind = name.endsWith("-renderer") ? "gpu" : "html";
        imports.push(kind);
        const module = kind === "gpu"
          ? { mountCommandDeckRenderer: () => renderer(kind) }
          : { mountCommandDeckHtmlCanvas: () => renderer(kind) };
        return block?.kind === kind ? block.promise.then(() => module) : module;
      }
      if (name === "@/lib/opening-logo") return { OPENING_LOGO_FIRST: { src: "/logo.webp" } };
      if (name === "./world-posters") return worldPosters;
      if (name === "@/lib/command-deck-poster") return poster;
      if (name === "@/lib/release-pending-images.js") return pendingImages;
      if (name === "@/lib/command-deck-selection") return { readDeckSelection: () => null, saveDeckSelection() {} };
      if (name === "@/lib/thumbnail-images") return { posterImage: () => ({}), episodeThumbnail: () => ({}), LAUNCHER_TILE_IMAGES: launcherTiles };
      if (name === "@/lib/rexonance-images") return { rexonanceImage: () => ({}) };
      if (name === "@/components/screening-ended") return { ScreeningEndedBadge() {}, isScreeningEnded: () => false };
      return {};
    },
  });
  const tree = exports.CommandDeck({});
  const attach = (node) => {
    if (!node || typeof node !== "object") return;
    if (node.props?.ref) node.props.ref.current = { name: node.props.className };
    for (const child of [node.props?.children].flat(Infinity)) attach(child);
  };
  attach(tree);
  for (const effect of effects) { const cleanup = effect(); if (cleanup) cleanups.push(cleanup); }
  return {
    document, motion, pauses, disposed, imports, stages, targets,
    near(name, isIntersecting = true) {
      const target = [...targets].find((item) => item.name === name);
      assert.ok(target, name);
      intersect([{ target, isIntersecting }]);
    },
    mount: async () => { callbacks.shift()(); await flush(); },
    handoff(active) {
      if (active) document.documentElement.dataset.openingHandoffActive = "true";
      else delete document.documentElement.dataset.openingHandoffActive;
      document.dispatchEvent(new Event("deception-world:opening-handoff"));
    },
    unmount: () => cleanups.forEach((cleanup) => cleanup()),
  };
}

test("the existing handoff pauses both deck engines, resumes on release, and removes its listener", async () => {
  const ui = deckPauseRuntime(); await ui.mount();
  assert.equal(ui.pauses.gpu.at(-1), false); assert.equal(ui.pauses.html.at(-1), false);
  ui.handoff(true); assert.equal(ui.pauses.gpu.at(-1), true); assert.equal(ui.pauses.html.at(-1), true);
  ui.handoff(false); assert.equal(ui.pauses.gpu.at(-1), false); assert.equal(ui.pauses.html.at(-1), false);
  ui.document.hidden = true; ui.handoff(true); ui.handoff(false);
  assert.equal(ui.pauses.gpu.at(-1), true, "cover cancellation must not resume a backgrounded deck");
  ui.unmount();
  assert.equal(ui.document.listeners.get("deception-world:opening-handoff").size, 0);
  assert.deepEqual(ui.disposed, ["gpu", "html"]);
});

test("a deck engine that mounts during the cover reads the existing active handoff attribute", async () => {
  const ui = deckPauseRuntime(); ui.handoff(true); await ui.mount();
  assert.equal(ui.pauses.gpu.at(-1), true); assert.equal(ui.pauses.html.at(-1), true);
  ui.handoff(false); assert.equal(ui.pauses.gpu.at(-1), false); ui.unmount();
});


test("a stalled decorative layer cannot block the other one or attach after departure", async () => {
  for (const kind of ["gpu", "html"]) {
    const block = { kind, ...deferred() };
    const other = kind === "gpu" ? "html" : "gpu";
    const ui = deckPauseRuntime({ block });
    await ui.mount();
    assert.deepEqual(ui.pauses[other], [false], other);
    assert.deepEqual(ui.pauses[kind], []);
    ui.unmount();
    block.resolve();
    await flush();
    assert.deepEqual(ui.pauses[kind], []);
    assert.deepEqual(ui.disposed, [other]);
  }
});

test("a hidden or reduced dashboard waits to fetch both optional renderers until it can draw", async () => {
  for (const option of ["hidden", "reduced"]) {
    const ui = deckPauseRuntime({ [option]: true });
    await ui.mount();
    assert.deepEqual(ui.imports, [], option);
    ui.document.hidden = false;
    ui.motion.matches = false;
    ui.document.dispatchEvent(new Event("visibilitychange"));
    ui.motion.dispatchEvent(new Event("change"));
    await flush();
    assert.deepEqual(ui.imports, ["gpu", "html"]);
    assert.deepEqual(ui.stages, [0]);
    ui.unmount();
    assert.equal(ui.document.listeners.get("visibilitychange").size, 0);
    assert.equal(ui.motion.listeners.get("change").size, 0);
  }
});

test("the dashboard only requests the optional HTML projection on supported high-quality displays", async () => {
  for (const options of [{ economy: true }, { drawable: false }]) {
    const ui = deckPauseRuntime(options);
    await ui.mount();
    assert.deepEqual(ui.imports, ["gpu"]);
    ui.unmount();
  }
});

test("the gallery tile warms on its own approach, independently of the top of the page", async () => {
  const ui = deckPauseRuntime({ observe: true });
  await ui.mount();
  assert.deepEqual(ui.imports, []);
  ui.near("command-deck-engine");
  await flush();
  assert.deepEqual(ui.imports, ["gpu"]);
  ui.near("command-deck-html-projection");
  await flush();
  assert.deepEqual(ui.imports, ["gpu", "html"]);
  assert.equal(ui.pauses.html.at(-1), false);
  ui.handoff(true);
  assert.equal(ui.pauses.html.at(-1), true);
  ui.unmount();
  assert.equal(ui.targets.size, 0);
});

test("CSS fallback HUD and logo share one ring centre for desktop, visible iPad and offscreen phone origins", async () => {
  for (const scenario of [
    { viewport: { offsetLeft: 0, offsetTop: 0, width: 1440, height: 900 }, measured: { left: 1100, top: 330, width: 250, height: 167 } },
    { viewport: { offsetLeft: 12, offsetTop: 30, width: 834, height: 1194 }, measured: { left: 45, top: 950, width: 220, height: 147 } },
    { viewport: { offsetLeft: 0, offsetTop: 22, width: 390, height: 822 }, measured: { left: 36, top: 1400, width: 220, height: 147 } },
  ]) {
    const ui = runtime(scenario); ui.click();
    const { logoRect, hudRect } = ui.starts[0];
    assert.ok(Math.abs(hudRect.left + hudRect.width / 2 - (logoRect.left + logoRect.width * 0.573)) < 0.001);
    assert.ok(Math.abs(hudRect.top + hudRect.height / 2 - (logoRect.top + logoRect.height * 0.315)) < 0.001);
    assert.equal(hudRect.width, Math.min(620, scenario.viewport.width * 0.84));
    assert.equal(hudRect.height, hudRect.width);
    ui.paint.resolve(); ui.route.resolve(); await flush(); ui.unmount();
  }
});

function artworkControls(ui) {
  const stage = find(ui.render(), (node) => node.props?.variant === "home");
  const roles = stage.props.controls;
  return {
    stage,
    choices: find(roles, (node) => node.props?.className === "command-deck-art-strip")?.props.children ?? [],
    number: find(roles, (node) => node.type === "b")?.props.children ?? null,
    pending: find(stage.props.media, (node) => node.props?.className === "artwork-stage__image artwork-stage__image--pending"),
    current: find(stage.props.media, (node) => node.props?.className === "artwork-stage__image artwork-stage__image--current"),
    shown: find(stage.props.media, (node) =>
      node.props?.className === "artwork-stage__image artwork-stage__image--current" &&
      !node.props["aria-hidden"]),
    recovery: find(roles, (node) => node.props?.className === "command-deck-poster-recovery"),
  };
}

function workCoverElement(ui, id = "world") {
  const tab = find(ui.render(), (node) => node.props?.id === `command-deck-tab-${id}`);
  return find(tab, (node) => node.props?.className === "command-deck-work-cover");
}

function workCover(ui, id) {
  return workCoverElement(ui, id).props;
}

test("the active World print recovers from a retained landscape source after rotation", () => {
  let measure;
  let settle;
  let observations = 0;
  let disconnected = false;
  const view = {
    devicePixelRatio: 3,
    setTimeout: (callback) => { settle = callback; return 1; },
    clearTimeout: () => { settle = undefined; },
    ResizeObserver: class {
      constructor(callback) {
        measure = (width, height) => callback([{ contentRect: { width, height } }]);
      }
      observe(node) { assert.equal(node, image); observations++; }
      unobserve(node) { assert.equal(node, image); }
      disconnect() { disconnected = true; }
    },
  };
  const sources = poster.COMMAND_DECK_LEAD_POSTER.srcSet.split(", ");
  const image = Object.assign(new EventTarget(), {
    ownerDocument: { defaultView: view },
    complete: true,
    naturalWidth: 192,
    currentSrc: "https://local.test/deception-world-poster-delivery-640.webp",
    srcset: sources.join(", "),
  });
  const stop = poster.observeCommandDeckLead(image);
  const resize = (width, height) => { measure(width, height); settle(); };
  resize(192, 287.984375);
  image.currentSrc = "https://local.test/work-posters/world-1-384.webp";
  // A landscape image can finish before layout reports the smaller slot.
  image.dispatchEvent(new Event("load"));
  assert.equal(image.srcset, sources.join(", "), "ignore the previous portrait measurement");
  resize(83.203125, 124.796875);
  assert.equal(image.srcset, sources.join(", "), "a sufficient print stays untouched");
  // A turn passes through the new height with the old width.
  measure(380, 570);
  resize(83.203125, 124.796875);
  assert.equal(image.srcset, sources.join(", "), "only the size that holds can ask for a larger print");
  resize(192, 287.984375);
  assert.equal(image.srcset, sources.slice(1).join(", "), "576px needs the 640w candidate");
  image.currentSrc = "https://local.test/deception-world-poster-delivery-640.webp";
  image.complete = false;
  resize(216, 324);
  assert.equal(image.srcset, sources.slice(1).join(", "), "do not supersede an in-flight request");
  image.complete = true;
  const before = observations;
  image.dispatchEvent(new Event("load"));
  assert.equal(observations, before + 1, "a completed request needs a fresh measurement");
  resize(216, 324);
  assert.equal(image.srcset, sources.slice(2).join(", "), "648px needs the 720w candidate");
  resize(380, 570);
  assert.equal(image.srcset, sources[3], "never exceed the original 1024w ceiling");
  measure(192, 287.984375);
  stop();
  assert.equal(settle, undefined, "leaving cancels the pending look");
  assert.ok(disconnected);
  const after = observations;
  image.dispatchEvent(new Event("load"));
  assert.equal(observations, after, "an inactive print has no load listener");
});

test("a loaded World print is shared across rotation without a downgrade and return", () => {
  const ui = runtime();
  const lead = artworkControls(ui).current.props.children.props;
  const sources = lead.srcSet.split(", ");
  const image = { currentSrc: "", srcset: lead.srcSet };
  const choose = (pixels) => {
    const available = image.srcset.split(", ");
    const entry = available.find((item) => parseInt(item.split(" ")[1], 10) >= pixels);
    return (entry ?? available.at(-1)).split(" ")[0];
  };
  const load = (pixels) => {
    image.currentSrc = choose(pixels);
    lead.onLoad({ currentTarget: image });
    assert.equal(workCover(ui).src, image.currentSrc);
  };
  // The first portrait needs 576 pixels. Both views can keep its 640w
  // file when the 844 x 390 landscape aperture only needs 250 pixels.
  load(576);
  assert.equal(image.currentSrc, "/deception-world-poster-delivery-640.webp");
  assert.equal(choose(250), image.currentSrc);
  assert.equal(choose(576), image.currentSrc);
  assert.equal(image.srcset, sources.slice(1).join(", "));
  load(648);
  assert.equal(image.currentSrc, "/deception-world-poster-delivery-720.webp");
  assert.equal(choose(250), image.currentSrc);
  load(754);
  assert.equal(image.currentSrc, "/work-posters/world-1-1024.webp");
  assert.equal(choose(576), image.currentSrc);
  assert.equal(lead.srcSet, poster.COMMAND_DECK_LEAD_POSTER.srcSet, "a fresh visit keeps all sizes");
  ui.unmount();
});

test("a warm minimum World print needs no source writes until upgrade or departure", async () => {
  const chosen = "https://local.test/work-posters/world-1-384.webp";
  const larger = "https://local.test/deception-world-poster-delivery-640.webp";
  for (const end of ["upgrade", "leave"]) {
    const ui = runtime();
    const lead = artworkControls(ui).current.props.children.props;
    const attrs = new Map();
    const writes = [];
    const tab = {
      currentSrc: chosen,
      getAttribute: (name) => attrs.get(name) ?? null,
      setAttribute(name, value) { writes.push(name); attrs.set(name, value); },
      removeAttribute(name) { writes.push(name); attrs.delete(name); },
    };
    const commit = () => {
      const cover = workCoverElement(ui);
      cover.type(cover.props).props.ref(tab);
    };
    commit();
    assert.equal(attrs.get("srcset"), lead.srcSet);
    writes.length = 0;
    const image = {
      currentSrc: chosen,
      get srcset() { return lead.srcSet; },
      set srcset(value) { writes.push(value); },
    };
    lead.onLoad({ currentTarget: image });
    commit();
    assert.deepEqual(writes, [], "both images already selected the shared 384w file");
    if (end === "upgrade") {
      lead.onLoad({ currentTarget: { currentSrc: larger } });
    } else {
      artworkControls(ui).choices[1].props.onClick();
      artworkControls(ui).pending.props.children.props.onLoad({ currentTarget: {} });
      await flush();
    }
    commit();
    assert.deepEqual(Object.fromEntries(attrs), { src: end === "upgrade" ? larger : chosen });
    ui.unmount();
  }
});

test("pinning the World cover never exposes a 100vw slot or the old fallback", () => {
  const ui = runtime();
  const lead = artworkControls(ui).current.props.children.props;
  const chosen = "/work-posters/world-1-384.webp";
  const attrs = new Map();
  const node = {
    getAttribute: (key) => attrs.get(key) ?? null,
    setAttribute: (key, value) => attrs.set(key, value),
    removeAttribute(key) {
      attrs.delete(key);
      // A browser can select a new image after each individual mutation.
      if (attrs.has("srcset")) assert.equal(attrs.get("sizes"), lead.sizes);
      else assert.equal(attrs.get("src"), chosen);
    },
  };
  const commit = () => {
    const cover = workCoverElement(ui);
    cover.type(cover.props).props.ref(node);
  };
  commit();
  assert.equal(attrs.get("srcset"), lead.srcSet);
  assert.equal(attrs.get("sizes"), lead.sizes);
  lead.onLoad({ currentTarget: { currentSrc: chosen } });
  commit();
  assert.deepEqual(Object.fromEntries(attrs), { src: chosen });
  ui.unmount();
});

test("hydrating the document lead does not reapply the sources already settled before window.load", () => {
  const ui = runtime({ documentLead: true });
  const lead = artworkControls(ui).current.props.children;
  const src = "https://local.test/deception-world-poster-delivery.webp";
  const leadAttributes = { src: lead.props.src, sizes: lead.props.sizes, srcset: `${poster.COMMAND_DECK_LEAD_POSTER.src} 1024w` };
  const coverAttributes = { src };
  const writes = [];
  const image = (attributes) => ({
    hasAttribute: (name) => name in attributes,
    getAttribute: (name) => attributes[name] ?? null,
    setAttribute(name, value) { writes.push([name, value]); attributes[name] = value; },
    removeAttribute(name) { if (name in attributes) writes.push([name]); delete attributes[name]; },
  });
  const cover = image(coverAttributes);
  const commit = (element, node) => element.type(element.props).props.ref(node);
  commit(lead, image(leadAttributes));
  commit(workCoverElement(ui), cover);
  lead.props.onLoad({ currentTarget: { currentSrc: src } });
  commit(workCoverElement(ui), cover);
  assert.deepEqual(writes, []);
  assert.equal(coverAttributes.src, src);

  workCover(ui).onError();
  commit(workCoverElement(ui), cover);
  assert.equal(coverAttributes.src, "/work-posters/world-1-384.webp", "the failed shared cover can still fall back");
  assert.match(coverAttributes.srcset, /world-1-384\.webp 384w/);
  ui.unmount();
});

test("the server cover shares the completed print during initial load only", () => {
  const preview = "/work-posters/world-1-112.webp";
  const sources = poster.COMMAND_DECK_LEAD_POSTER.srcSet;
  const makeDocument = ({ complete, readyState = "interactive", coverSrcSet = null }) => {
    const lead = { complete, naturalWidth: complete ? 512 : 0, currentSrc: "", srcset: sources };
    const cover = {
      src: preview,
      getAttribute(name) { return name === "src" ? this.src : coverSrcSet; },
    };
    const view = new EventTarget();
    const document = Object.assign(new EventTarget(), {
      readyState,
      defaultView: view,
      querySelector: (selector) => selector.startsWith("#command-deck-tab-world") ? cover : lead,
    });
    return { lead, cover, view, document };
  };
  const currentSource = (path) => `https://local.test${path}`;
  for (const entry of sources.split(", ")) {
    const [path] = entry.split(" ");
    const { lead, cover, document } = makeDocument({ complete: false });
    poster.shareCommandDeckDocumentLead(document);
    document.dispatchEvent(new Event("load"));
    assert.equal(cover.src, preview, "a different image finishing cannot select a print");
    Object.assign(lead, { complete: true, naturalWidth: 512, currentSrc: currentSource(path) });
    document.dispatchEvent(new Event("load"));
    assert.equal(cover.src, lead.currentSrc, `the cover uses the selected ${entry}`);
    lead.currentSrc = currentSource(poster.COMMAND_DECK_LEAD_POSTER.src);
    document.dispatchEvent(new Event("load"));
    assert.equal(cover.src, currentSource(path), "subsequent loads belong to the mounted deck");
  }

  for (const [options, expected] of [
    [{ complete: true }, currentSource(poster.COMMAND_DECK_LEAD_POSTER.src)],
    [{ complete: true, readyState: "complete" }, preview],
    [{ complete: true, coverSrcSet: sources }, preview],
    [{ complete: false }, preview],
  ]) {
    const { lead, cover, document, view } = makeDocument(options);
    lead.currentSrc = currentSource(poster.COMMAND_DECK_LEAD_POSTER.src);
    poster.shareCommandDeckDocumentLead(document);
    view.dispatchEvent(new Event("load"));
    lead.complete = true;
    lead.naturalWidth = 512;
    document.dispatchEvent(new Event("load"));
    assert.equal(cover.src, expected);
  }
});

test("the World tab shares the pending preview and then the actual selected lead file", async () => {
  const ui = runtime();
  assert.equal(workCover(ui).src, "/work-posters/world-1-112.webp");
  assert.match(workCover(ui, "dream").srcSet, /dream-1-384\.webp 384w/);
  const lead = artworkControls(ui).current.props.children.props;
  assert.equal(lead.srcSet, poster.COMMAND_DECK_LEAD_POSTER.srcSet);
  assert.equal(workCover(ui).srcSet, lead.srcSet);
  assert.equal(workCover(ui).sizes, lead.sizes);
  const chosen = "/deception-world-poster-delivery-720.webp";
  lead.onLoad({ currentTarget: { currentSrc: chosen, src: lead.src } });
  assert.equal(workCover(ui).src, chosen);
  assert.equal(workCover(ui).srcSet, undefined);
  assert.equal(workCover(ui).sizes, undefined);
  // Switching away must not leave a second responsive hero watching resize.
  artworkControls(ui).choices[1].props.onClick();
  artworkControls(ui).pending.props.children.props.onLoad({ currentTarget: {} });
  await flush();
  assert.equal(workCover(ui).src, chosen);
  assert.equal(workCover(ui).srcSet, undefined);
  assert.equal(workCover(ui).sizes, undefined);
  ui.unmount();
});

test("a failed lead or failed shared cover keeps the independent World tab fallback", () => {
  for (const failure of ["lead", "cover"]) {
    const ui = runtime();
    const lead = artworkControls(ui).current.props.children.props;
    if (failure === "lead") lead.onError();
    else {
      lead.onLoad({ currentTarget: { currentSrc: lead.src } });
      workCover(ui).onError();
      assert.ok(artworkControls(ui).shown, "a tab error cannot hide a good print");
    }
    const cover = workCover(ui);
    assert.equal(cover.src, "/work-posters/world-1-384.webp");
    assert.match(cover.srcSet, /world-1-384\.webp 384w/);
    assert.equal(cover.onError, undefined);
    ui.unmount();
  }
  const restored = runtime({ scene: 1 });
  assert.match(workCover(restored).srcSet, /world-1-384\.webp 384w/);
  restored.unmount();
});

test("a tab waits for an in-flight lead and can share it again after a cover error", async () => {
  const ui = runtime();
  const lead = artworkControls(ui).current.props.children.props;
  const tabs = find(ui.render(), (node) => node.props?.className === "command-deck-scene-buttons");
  tabs.props.children[1].props.onClick({ button: 0, preventDefault() {} });
  assert.equal(workCover(ui).src, "/work-posters/world-1-112.webp");
  const chosen = "/deception-world-poster-delivery-640.webp";
  lead.onLoad({ currentTarget: { currentSrc: chosen, src: lead.src } });
  assert.equal(workCover(ui).src, chosen);
  workCover(ui).onError();
  assert.equal(workCover(ui).src, "/work-posters/world-1-384.webp");
  assert.equal(workCover(ui).onError, undefined);
  // Loading a new lead is a fresh opportunity, without a retry on the tab itself.
  ui.posterFrames.settle(ui.posterFrames.frames.pending, true);
  await flush();
  const updated = find(ui.render(), (node) => node.props?.className === "command-deck-scene-buttons");
  updated.props.children[0].props.onClick({ button: 0, preventDefault() {} });
  ui.posterFrames.settle(ui.posterFrames.frames.pending, true);
  await flush();
  artworkControls(ui).current.props.children.props.onLoad({ currentTarget: { currentSrc: chosen } });
  assert.equal(workCover(ui).src, chosen);
  ui.unmount();
});

test("the dashboard preload and lead print can reuse the World selector's 384px cover", () => {
  const ui = runtime();
  const tab = find(ui.tree, (node) => node.props?.id === "command-deck-tab-world");
  const cover = find(tab, (node) => node.props?.className === "command-deck-work-cover");
  const lead = artworkControls(ui).current.props.children.props;
  const candidate = "/work-posters/world-1-384.webp 384w";
  assert.ok(cover.props.srcSet.split(/,\s*/).includes(candidate));
  assert.ok(lead.srcSet.split(/,\s*/).includes(candidate));
  assert.equal(lead.srcSet, poster.COMMAND_DECK_LEAD_POSTER.srcSet);
  assert.equal(lead.sizes, poster.commandDeckArtworkSizes(lead.width, lead.height));
  assert.equal(cover.props.srcSet, lead.srcSet);
  assert.equal(cover.props.sizes, lead.sizes);
  cover.props.onError();
  const retryTab = find(ui.render(), (node) => node.props?.id === "command-deck-tab-world");
  const fallback = find(retryTab, (node) => node.props?.className === "command-deck-work-cover");
  assert.equal(fallback.props.src, "/work-posters/world-1-384.webp");
  assert.doesNotMatch(fallback.props.srcSet, /deception-world-poster-delivery/);
  assert.equal(fallback.props.onError, undefined);
  ui.unmount();
});

test("the initial full image stays behind its matching preview until it loads", () => {
  const ui = runtime();
  const art = artworkControls(ui);
  assert.equal(art.shown, null);
  const preview = find(art.stage.props.media, (node) => node.props?.className === "command-deck-poster-placeholder");
  assert.match(preview.props.style.backgroundImage, /world-1-112/);
  art.current.props.children.props.onLoad({ currentTarget: {} });
  assert.ok(artworkControls(ui).shown);
  assert.equal(find(artworkControls(ui).stage.props.media, (node) => node.props?.className === "command-deck-poster-placeholder"), null);
  ui.unmount();
});

test("a slow or failed poster keeps the decoded print, thumbnail and count aligned", async () => {
  const ui = runtime();
  artworkControls(ui).current.props.children.props.onLoad({ currentTarget: {} });
  artworkControls(ui).choices[1].props.onClick();
  const waiting = artworkControls(ui);
  assert.ok(waiting.shown);
  assert.ok(waiting.pending.props["aria-hidden"]);
  assert.equal(waiting.choices[0].props["aria-pressed"], true);
  assert.equal(waiting.choices[1].props["data-pending"], true);
  assert.equal(waiting.number, "01");
  assert.deepEqual(ui.saved.map(({ scene, artwork }) => [scene, artwork]), [[0, 0]]);
  waiting.pending.props.children.props.onError();
  await flush();

  const failed = artworkControls(ui);
  assert.equal(failed.number, "01");
  assert.equal(failed.choices[0].props["aria-pressed"], true);
  assert.ok(failed.recovery);
  failed.recovery.props.children[1].props.onClick();
  const retry = artworkControls(ui);
  retry.pending.props.children.props.onLoad({ currentTarget: {} });
  await flush();

  const recovered = artworkControls(ui);
  assert.equal(recovered.number, "02");
  assert.equal(recovered.choices[1].props["aria-pressed"], true);
  assert.equal(recovered.recovery, null);
  assert.equal(ui.saved.at(-1).artwork, 1);
  ui.unmount();
});

test("new work links are immediately usable and a failed print cannot show the previous work", async () => {
  const ui = runtime();
  const tabs = find(ui.render(), (node) => node.props?.className === "command-deck-scene-buttons");
  tabs.props.children[1].props.onClick({
    button: 0,
    preventDefault() {},
  });
  const waiting = artworkControls(ui);
  const chapterLinks = find(waiting.stage, (node) => node.props?.className === "command-deck-chapter-links");
  assert.deepEqual(Array.from(chapterLinks.props.children, (node) => node.props.href), [
    "/dream-chapter#cases",
    "/dream-chapter#characters",
    "/dream-chapter#posters",
  ]);
  assert.equal(waiting.shown, null);
  assert.equal(waiting.number, "–");
  assert.equal(ui.saved.at(-1).scene, 1);
  waiting.pending.props.children.props.onError();
  await flush();

  const failed = artworkControls(ui);
  assert.ok(find(failed.stage, (node) => node.props?.href === "/dream-chapter"));
  assert.equal(failed.shown, null);
  assert.ok(failed.recovery);
  failed.recovery.props.children[1].props.onClick();
  artworkControls(ui).pending.props.children.props.onLoad({ currentTarget: {} });
  await flush();
  assert.equal(artworkControls(ui).number, "01");
  assert.match(artworkControls(ui).shown.props.children.props.src, /dream-chapter-poster-05/);
  ui.unmount();
});

test("poster keyboard navigation wraps, preserves browser shortcuts and commits only the decoded choice", async () => {
  const ui = runtime();
  const tabs = find(ui.tree, (node) => node.props?.className === "command-deck-scene-buttons");
  tabs.props.children[1].props.onClick({ button: 0, preventDefault() {} });
  artworkControls(ui).pending.props.children.props.onLoad({ currentTarget: {} });
  await flush();
  const writes = ui.saved.length;
  let focused = 0;
  const buttons = [0, 1, 2].map((index) => ({ focus() { focused = index; } }));
  const press = (key, extra = {}) => {
    let handled = false;
    artworkControls(ui).choices[focused].props.onKeyDown({
      key, ...extra,
      currentTarget: { tagName: "BUTTON", parentElement: { querySelectorAll: () => buttons } },
      preventDefault() { handled = true; },
    });
    return handled;
  };
  for (const extra of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { defaultPrevented: true }])
    assert.equal(press("ArrowLeft", extra), false);
  for (const key of [" ", "Enter", "Tab", "ArrowDown"]) assert.equal(press(key), false);
  assert.equal(artworkControls(ui).pending, null);
  for (const [key, expected] of [["ArrowLeft", 2], ["ArrowRight", 0], ["End", 2], ["Home", 0], ["ArrowRight", 1]]) {
    assert.equal(press(key), true);
    assert.equal(focused, expected);
  }
  assert.equal(artworkControls(ui).number, "01");
  assert.equal(ui.saved.length, writes);
  artworkControls(ui).pending.props.children.props.onLoad({ currentTarget: {} });
  await flush();
  assert.equal(artworkControls(ui).number, "02");
  assert.equal(ui.saved.at(-1).scene, 1);
  assert.equal(ui.saved.at(-1).artwork, 1);
  ui.unmount();
});

test("late poster completion cannot overwrite a newer thumbnail choice", async () => {
  const ui = runtime();
  artworkControls(ui).choices[1].props.onClick();
  const stale = artworkControls(ui).pending;
  artworkControls(ui).choices[2].props.onClick();
  const latest = artworkControls(ui).pending;
  stale.props.children.props.onLoad({ currentTarget: {} });
  await flush();
  assert.equal(artworkControls(ui).number, "01");
  assert.deepEqual(ui.saved.map(({ scene, artwork }) => [scene, artwork]), [[0, 0]]);
  latest.props.children.props.onLoad({ currentTarget: {} });
  await flush();
  assert.equal(artworkControls(ui).number, "03");
  assert.equal(ui.saved.at(-1).artwork, 2);
  ui.unmount();
});

for (const phase of ["pending", "decoded before commit"]) {
  test(`a replaced poster's responsive error cannot offer a stale retry while the next is ${phase}`, async () => {
    for (const scene of [0, 1, 2]) {
      // Sweet War has a single logo. Reach it from a decoded World print.
      const logo = scene === 2;
      const ui = runtime({ scene: logo ? 0 : scene });
      artworkControls(ui).choices[1].props.onClick();
      artworkControls(ui).pending.props.children.props.onLoad({ currentTarget: {} });
      await flush();
      const { current, choices } = artworkControls(ui);
      if (logo) {
        find(ui.tree, (node) => node.props?.id === "command-deck-tab-final").props.onClick({ button: 0, preventDefault() {} });
      } else {
        choices[2].props.onClick();
      }
      const { pending } = artworkControls(ui);
      const finish = async () => {
        pending.props.children.props.onLoad({ currentTarget: {} });
        await flush();
      };
      // A viewport change can request a new source for the still-mounted second
      // image. Its error can arrive on either side of the new image's decode.
      if (phase === "decoded before commit") await finish();
      current.props.children.props.onError();
      if (phase === "pending") {
        const waiting = artworkControls(ui);
        assert.equal(waiting.shown, null, "hide the broken fallback");
        assert.ok(waiting.pending);
        assert.equal(waiting.recovery, null, "no failure for the older print");
        await finish();
      }
      const result = artworkControls(ui);
      assert.equal(result.stage.props.artwork.id, ["world-2", "dream-2", "final-0"][scene]);
      assert.equal(result.number, logo ? null : "03");
      assert.ok(result.shown);
      assert.equal(result.recovery, null, "a stale retry would bring back the second print");
      assert.equal(ui.saved.at(-1).scene, scene);
      assert.equal(ui.saved.at(-1).artwork, logo ? 0 : 2);
      result.current.props.children.props.onError();
      artworkControls(ui).recovery.props.children[1].props.onClick();
      const retry = artworkControls(ui);
      assert.equal(retry.pending.props.children.props.src, result.shown.props.children.props.src);
      if (logo) assert.equal(retry.choices.length, 0);
      else assert.equal(retry.choices[2].props["data-pending"], true);
      ui.unmount();
    }
  });
}


test("cold World entry coalesces repeated clicks and waits to paint the cover", async () => {
  const ui = runtime({ cold: true });
  ui.click(); ui.click();
  assert.equal(ui.starts.length, 0);
  ui.readiness.resolve(true); await flush();
  assert.equal(ui.starts.length, 1);
  assert.equal(ui.navigations.length, 0);
  ui.paint.resolve(); await flush();
  assert.equal(ui.navigations.length, 1);
  assert.equal(ui.navigations[0].transitionCovered, true);
  ui.route.resolve(); await flush(); ui.unmount();
});

test("cancelled cold clicks do not enter World after the runtime arrives", async () => {
  for (const event of ["pagehide", "popstate", "another-link"]) {
    const ui = runtime({ cold: true }); ui.click();
    if (event === "another-link") ui.otherLink();
    else ui.fire(event);
    ui.readiness.resolve(true); await flush();
    assert.equal(ui.starts.length, 0, event);
    assert.equal(ui.navigations.length, 0, event);
    assert.deepEqual(ui.assigned, [], event);
    ui.unmount();
  }
});

test("World may be chosen again before a cancelled cold press settles", async () => {
  for (const loaded of [true, false]) {
    const ui = runtime({ cold: true });
    ui.click();
    ui.otherLink();
    ui.click({ detail: 0 });
    ui.click({ detail: 0 });
    ui.readiness.resolve(loaded);
    await flush();
    assert.equal(ui.starts.length, loaded ? 1 : 0);
    assert.deepEqual(ui.assigned, loaded ? [] : ["/world"]);
    ui.paint.resolve();
    await flush();
    assert.equal(ui.navigations.length, loaded ? 1 : 0);
    if (loaded) assert.equal(ui.navigations[0].focusDestination, true);
    ui.route.resolve();
    await flush();
    ui.unmount();
  }
});

test("a newer menu activation cancels cold World entry on readiness or fallback", async () => {
  for (const [detail, input] of [[1, "pointer"], [0, "keyboard"]]) {
    for (const ready of [true, false]) {
      const label = `${input}, ${ready ? "controller ready" : "native fallback"}`;
      const ui = runtime({ cold: true });
      ui.click();
      ui.openMenu(detail);
      ui.readiness.resolve(ready);
      ui.paint.resolve();
      await flush();
      assert.equal(ui.starts.length, 0, label);
      assert.equal(ui.navigations.length, 0, label);
      assert.deepEqual(ui.assigned, [], label);
      ui.unmount();
    }
  }
});

test("a fresh keyboard entry works after cancelling a cold entry with the menu", async () => {
  const ui = runtime({ cold: true });
  ui.click();
  ui.openMenu(1);
  ui.readiness.resolve(true);
  await flush();
  assert.equal(ui.starts.length, 0);

  ui.click({ detail: 0 });
  ui.paint.resolve();
  await flush();
  assert.equal(ui.starts.length, 1);
  assert.equal(ui.navigations.length, 1);
  assert.equal(ui.navigations[0].focusDestination, true);
  ui.route.resolve();
  await flush();
  ui.unmount();
});

test("a modified link activation leaves a pending World entry alone", async () => {
  const ui = runtime({ cold: true });
  ui.click();
  ui.otherLink({ ctrlKey: true });
  ui.readiness.resolve(true);
  ui.paint.resolve();
  await flush();
  assert.equal(ui.starts.length, 1);
  assert.equal(ui.navigations.length, 1);
  ui.route.resolve();
  await flush();
  ui.unmount();
});

test("World stays on the deck offline and its native fallback can be retried when online", async () => {
  const ui = runtime({ cold: true });
  ui.connectivity.onLine = false;
  ui.click();
  ui.readiness.resolve(false);
  await flush();
  assert.deepEqual(ui.assigned, []);
  assert.equal(ui.starts.length, 0);
  ui.connectivity.onLine = true;
  ui.click();
  await flush();
  assert.deepEqual(ui.assigned, ["/world"]);
  ui.unmount();
});

test("a failed cold runtime keeps the World door usable as a native navigation", async () => {
  const ui = runtime({ cold: true }); ui.click(); ui.readiness.resolve(false);
  await flush();
  assert.deepEqual(ui.assigned, ["/world"]);
  assert.equal(ui.starts.length, 0);
  ui.unmount();
});

test("the decoded poster follows measured slot upgrades instead of an intermediate rotation viewport", () => {
  const ui = runtime();
  const lead = artworkControls(ui).current.props.children.props;
  const image = {
    currentSrc: "/deception-world-poster-delivery-720.webp",
    srcset: lead.srcSet,
    sizes: lead.sizes,
    ownerDocument: { defaultView: { ResizeObserver: class {}, devicePixelRatio: 2 } },
  };
  lead.onLoad({ currentTarget: image });
  assert.equal(image.sizes, "360px");
  assert.equal(image.srcset, lead.srcSet.split(", ").slice(2).join(", "));
  ui.unmount();
});


function pendingLead() {
  return {
    complete: false,
    naturalWidth: 0,
    ownerDocument: { defaultView: {} },
    getAttribute: (name) => name === "src" ? poster.COMMAND_DECK_LEAD_POSTER.fallbackSrc : null,
  };
}

test("an initial poster that emits no events offers the same retry as a later poster", async () => {
  const ui = runtime({ leadImage: pendingLead() });
  assert.equal(artworkControls(ui).recovery, null);
  for (const [fn, delay] of ui.deadlines) if (delay === 8000) fn();
  const failed = artworkControls(ui);
  assert.ok(failed.recovery, "the lead must not keep an indefinite loading placeholder");
  assert.equal(failed.number, "–");
  failed.recovery.props.children[1].props.onClick();
  const pending = artworkControls(ui).pending;
  assert.ok(pending);
  pending.props.children.props.onLoad({ currentTarget: {} });
  await flush();
  assert.equal(artworkControls(ui).number, "01");
  assert.equal(artworkControls(ui).recovery, null);
  ui.unmount();
  assert.equal(ui.deadlines.size, 0);
});

test("the initial poster deadline cannot hide a recovered or departed image", () => {
  for (const outcome of ["loaded", "departed", "late"]) {
    const image = pendingLead();
    const ui = runtime({ leadImage: image });
    const before = artworkControls(ui).current.props.children.props;
    const succeed = () => {
      image.currentSrc = poster.COMMAND_DECK_LEAD_POSTER.fallbackSrc;
      image.complete = true;
      image.naturalWidth = 640;
      before.onLoad({ currentTarget: image });
    };
    if (outcome === "loaded") succeed();
    if (outcome === "departed") before.imageRef.current = null;
    for (const [fn, delay] of ui.deadlines) if (delay === 8000) fn();
    if (outcome === "late") {
      const afterTimeout = artworkControls(ui);
      assert.ok(afterTimeout.recovery);
      image.currentSrc = poster.COMMAND_DECK_LEAD_POSTER.fallbackSrc;
      afterTimeout.current.props.children.props.onLoad({ currentTarget: image });
    }
    assert.equal(artworkControls(ui).recovery, null, outcome);
    ui.unmount();
    assert.equal(ui.deadlines.size, 0);
  }
});

function warmEntry(ui) {
  const entry = find(ui.tree, (node) => node.props?.className === "command-deck-enter");
  return ui.anchor ?? entry.type(entry.props);
}

test("a stalled route cannot prevent a failed poster warm-up from retrying, or vice versa", async () => {
  for (const scene of [0, 1, 2]) {
    for (const stalled of ["route", "image"]) {
      const ui = runtime({ scene });
      const slow = deferred();
      const anchor = warmEntry(ui);
      ui.matches = stalled === "route" ? slow.promise : [{ status: "error" }];
      ui.decoded = stalled !== "route";
      ui.assets = stalled === "image" ? slow.promise : undefined;
      anchor.props.onTouchStart();
      await flush();
      assert.equal(ui.warmups.length, 2);
      ui.matches = [{ status: "success" }];
      ui.decoded = true;
      ui.assets = undefined;
      anchor.props.onTouchStart();
      await flush();
      assert.equal(ui.warmups.length, 4, `scene ${scene}, stalled ${stalled}`);
      slow.resolve([{ status: "error" }]);
      await flush();
      anchor.props.onTouchStart();
      await flush();
      assert.equal(ui.warmups.length, 4, "a late failure cannot release a newer reservation");
      ui.unmount();
    }
  }
});

test("a touch upgrades one focused warm-up, even if the poster is already queued", async () => {
  for (const scene of [0, 1, 2]) {
    for (const queued of [true, false]) {
      const ui = runtime({ scene });
      const anchor = warmEntry(ui);
      const slow = deferred();
      ui.assets = slow.promise;
      anchor.props.onFocus();
      if (queued) await flush();
      anchor.props.onTouchStart();
      anchor.props.onTouchStart();
      await flush();
      assert.equal(ui.warmups.length, 2, "no new route or poster reservation");
      if (queued) assert.deepEqual(ui.promoted, [...ui.warmups[1]]);
      else assert.deepEqual(ui.priorities, ["high"]);
      slow.resolve();
      await flush();
      ui.unmount();
    }
  }
});

test("late lead recovery supersedes its own retry, never the reader's next choice", async () => {
  for (const different of [false, true]) {
    const image = pendingLead();
    const ui = runtime({ leadImage: image });
    for (const [fn, delay] of ui.deadlines) if (delay === 8000) fn();
    const failed = artworkControls(ui);
    failed.recovery.props.children[1].props.onClick();
    const retry = artworkControls(ui).pending;
    assert.ok(retry);
    if (different) artworkControls(ui).choices[1].props.onClick();
    image.currentSrc = poster.COMMAND_DECK_LEAD_POSTER.fallbackSrc;
    image.naturalWidth = 640;
    image.complete = true;
    artworkControls(ui).current.props.children.props.onLoad({ currentTarget: image });
    retry.props.children.props.onError();
    await flush();
    assert.equal(artworkControls(ui).recovery, null, "the obsolete timeout cannot reappear");
    if (different) {
      const next = artworkControls(ui).pending;
      assert.ok(next);
      next.props.children.props.onLoad({ currentTarget: {} });
      await flush();
    }
    assert.equal(artworkControls(ui).number, different ? "02" : "01");
    assert.equal(artworkControls(ui).pending, null);
    ui.unmount();
  }
});

test("each World draw starts on the matching thumbnail and advances from that exact print", async () => {
  for (let draw = 0; draw < 12; draw++) {
    const ui = runtime({ draw });
    const initial = artworkControls(ui);
    assert.equal(initial.number, String(draw + 1).padStart(2, "0"));
    assert.equal(initial.choices[draw].props["aria-pressed"], true);
    assert.equal(ui.saved.at(-1).artwork, draw);
    const next = find(initial.stage.props.controls, (node) => node.props?.["aria-label"] === "次のビジュアル");
    next.props.onClick();
    const expected = (draw + 1) % 12;
    assert.equal(ui.posterFrames.frames.pending.index, expected);
    assert.equal(ui.saved.at(-1).artwork, draw);
    ui.posterFrames.settle(ui.posterFrames.frames.pending, true);
    await flush();
    assert.equal(ui.saved.at(-1).artwork, expected);
    ui.unmount();
  }
});

test("a non-default World first print keeps its own timeout and retry", async () => {
  const ui = runtime({ draw: 11, leadImage: pendingLead() });
  for (const [fn, delay] of ui.deadlines) if (delay === 8000) fn();
  artworkControls(ui).recovery.props.children[1].props.onClick();
  assert.equal(ui.posterFrames.frames.pending.index, 11);
  artworkControls(ui).pending.props.children.props.onLoad({ currentTarget: {} });
  await flush();
  assert.equal(artworkControls(ui).number, "12");
  ui.unmount();
});

test("a stalled Dream or Sweet War reload offers retry for the exact restored artwork", async () => {
  for (const scene of [1, 2]) {
    const ui = runtime({ scene, draw: scene === 1 ? 1 : 0, reloadFrom: { scene, artwork: 0 }, leadImage: pendingLead(), documentLead: true });
    const initial = artworkControls(ui);
    assert.equal(initial.recovery, null, `scene ${scene}`);
    const timeout = [...ui.deadlines].find(([, delay]) => delay === 8000)?.[0];
    assert.equal(typeof timeout, "function", `scene ${scene} must have an 8s deadline`);
    assert.equal(initial.shown, null);
    timeout();
    const failed = artworkControls(ui);
    assert.equal(failed.number, scene === 1 ? "–" : null);
    assert.equal(failed.recovery.props.children[1].props.children, "再試行");
    failed.recovery.props.children[1].props.onClick();
    assert.equal(ui.posterFrames.frames.pending.index, ui.posterFrames.frames.current.index);
    artworkControls(ui).pending.props.children.props.onLoad({ currentTarget: {} });
    await flush();
    const recovered = artworkControls(ui);
    assert.equal(recovered.number, scene === 1 ? "02" : null);
    assert.ok(recovered.shown);
    assert.equal(recovered.recovery, null);
    ui.unmount();
    assert.equal(ui.deadlines.size, 0);
  }
});

test("late Dream or Sweet War reload images recover without superseding a newer choice", async () => {
  for (const scene of [1, 2]) {
    for (const action of ["before commit", "retry", "new choice", "late error"]) {
      const image = pendingLead();
      const ui = runtime({ scene, draw: scene === 1 ? 1 : 0, reloadFrom: { scene, artwork: 0 }, leadImage: image, documentLead: true });
      const initial = artworkControls(ui);
      const timeout = [...ui.deadlines].find(([, delay]) => delay === 8000)?.[0];
      assert.equal(typeof timeout, "function", `scene ${scene} must have an 8s deadline`);
      timeout();
      // A load can arrive after the timeout queues failure but before React commits it.
      let original = initial.current;
      let pending;
      if (action !== "before commit") {
        const failed = artworkControls(ui);
        if (action === "retry") failed.recovery.props.children[1].props.onClick();
        else if (scene === 1) failed.choices[2].props.onClick();
        else find(ui.render(), (node) => node.props?.id === "command-deck-tab-dream").props.onClick({ button: 0, preventDefault() {} });
        ({ current: original, pending } = artworkControls(ui));
      }
      if (action === "late error") {
        original.props.children.props.onError();
      } else {
        image.complete = true;
        image.naturalWidth = 640;
        original.props.children.props.onLoad({ currentTarget: image });
      }
      if (action === "retry") pending.props.children.props.onError();
      const choiceChanged = action === "new choice" || action === "late error";
      if (choiceChanged) {
        const { pending: next, recovery } = artworkControls(ui);
        assert.ok(next, "late initial load must keep the newer print staged");
        assert.equal(recovery, null, "late initial error must not offer a retry for the older print");
        next.props.children.props.onLoad({ currentTarget: {} });
      }
      await flush();
      const recovered = artworkControls(ui);
      const expected = scene === 1
        ? { number: choiceChanged ? "03" : "02", id: choiceChanged ? "dream-2" : "dream-1" }
        : { number: choiceChanged ? "01" : null, id: choiceChanged ? "dream-0" : "final-0" };
      assert.equal(recovered.number, expected.number);
      assert.equal(recovered.stage.props.artwork.id, expected.id);
      assert.ok(recovered.shown);
      assert.equal(recovered.recovery, null);
      assert.equal(recovered.pending, null);
      ui.unmount();
    }
  }
});

test("cached Dream and Sweet War artwork is visible without another load event", () => {
  for (const scene of [1, 2]) {
    const leadImage = { ...pendingLead(), complete: true, naturalWidth: 640 };
    const ui = runtime({ scene, draw: scene === 1 ? 1 : 0, reloadFrom: { scene, artwork: 0 }, leadImage, documentLead: true });
    const ready = artworkControls(ui);
    assert.ok(ready.shown);
    assert.equal(ready.number, scene === 1 ? "02" : null);
    assert.equal(ready.recovery, null);
    assert.equal(ui.deadlines.size, 0);
    ui.unmount();
  }
});

test("Dream skips its previous poster and Sweet War always reuses its logo", async () => {
  for (const [random, first] of [[0, 0], [0.5, 1], [0.99, 2]]) {
    const ui = runtime({ random: () => random });
    const select = async (scene) => {
      const tabs = find(ui.render(), (node) => node.props?.className === "command-deck-scene-buttons");
      tabs.props.children[scene].props.onClick({ button: 0, preventDefault() {} });
      ui.posterFrames.settle(ui.posterFrames.frames.pending, true);
      await flush();
      return ui.saved.at(-1).artwork;
    };
    assert.equal(await select(1), first);
    assert.equal(await select(2), 0);
    assert.notEqual(await select(1), first);
    assert.equal(await select(2), 0);
    ui.unmount();
  }
});
