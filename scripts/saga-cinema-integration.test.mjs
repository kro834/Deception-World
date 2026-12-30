import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import sharp from "sharp";
import ts from "typescript";
import { getRouteFamily } from "../src/lib/route-family.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const route = read("src/routes/saga-cinema.tsx");
const data = read("src/components/saga-cinema/saga-cinema-data.ts");
const page = read("src/components/saga-cinema/saga-cinema.tsx");
const motion = read("src/components/saga-cinema/use-cinema-motion.ts");
const styles = read("src/components/saga-cinema/saga-cinema.css");
const menu = read("src/components/world/external-cinema-link.tsx");
const menuStyles = read("src/components/world/external-cinema-link.css");
const chrome = read("src/components/world/world-chrome.tsx");
const releaseIdentity = read("scripts/build-release-identity.mjs");
const publicVerifier = read("scripts/verify-public-deployment.mjs");
const routeTree = read("src/routeTree.gen.ts");

const films = [
  ["邂逅", "KAIKŌ", "第一部", "chapter-1.jpg"],
  ["覚醒", "KAKUSEI", "第二部", "chapter-2.jpg"],
  ["激情", "GEKIJŌ", "第三部", "chapter-3.jpg"],
  ["終末", "SHŪMATSU", "第四部", "chapter-4.jpg"],
];

test("quadrilogy keeps the four source titles and resolves each poster locally", () => {
  assert.equal((data.match(/\btitle:/gu) ?? []).length, 4);
  for (const [title, roman, part, image] of films) {
    assert.ok(data.includes(`title: "${title}"`), `${title} title`);
    assert.ok(data.includes(`roman: "${roman}"`), `${title} roman title`);
    assert.ok(data.includes(`part: "${part}"`), `${title} part`);
    const asset = `/saga-cinema-assets/${image}`;
    assert.ok(data.includes(`image: "${asset}"`), `${title} poster reference`);
    assert.ok(existsSync(new URL(`../public${asset}`, import.meta.url)), `${asset} exists`);
  }
  assert.match(data, /SAGA_CINEMA_TITLE\s*=\s*"映画『仮面ライダーサーガ』4部作 公式サイト"/u);
});

test("cinema is a native special route with first-party menu and return navigation", () => {
  assert.match(route, /createFileRoute\("\/saga-cinema"\)/u);
  assert.equal(getRouteFamily("/saga-cinema"), "special");
  assert.match(routeTree, /Route as SagaCinemaRouteImport.*\.\/routes\/saga-cinema/u);
  assert.match(publicVerifier, /"\/saga-cinema"/u);
  assert.match(page, /<SideMenuLayer context="cinema"/u);
  assert.match(page, /to="\/world"[\s\S]{0,80}hash="top"/u);
  assert.match(chrome, /context === "cinema"[\s\S]*?to="\/saga-cinema"/u);
  assert.match(chrome, /<CinemaLink beforeNavigate=\{close\}/u);
  assert.match(menu, /const CINEMA_PATH = "\/saga-cinema"/u);
  assert.match(menu, /href=\{`\$\{CINEMA_PATH\}#top`\}/u);
  assert.match(menuStyles, /menu-thumbnail-20261012\.webp/u);
  assert.match(menuStyles, /--sh-art:/u);
  assert.doesNotMatch(menu, /window\.location\.(?:assign|replace)/u);
  assert.doesNotMatch(menu, /https?:\/\//iu);
});

test("route loads a scoped stylesheet and all chapter art is addressed by local paths", () => {
  assert.match(route, /saga-cinema\.css\?url/u);
  assert.match(route, /href: cinemaCss/u);
  assert.match(styles, /\.saga-cinema\.saga-cinema \.hero/u);
  assert.doesNotMatch(styles, /(?:^|[}\n])\s*(?:html|body|:root)\s*[,{]/u);
  for (const [, , , image] of films) {
    assert.ok(styles.includes(`/saga-cinema-assets/${image}`), `${image} is used as local art`);
  }
  for (const asset of [
    ...films.map(([, , , image]) => `/saga-cinema-assets/${image}`),
    "/saga-cinema-assets/saga-logo-original.webp",
    "/saga-cinema-assets/menu-thumbnail.webp",
    "/saga-cinema-assets/menu-thumbnail-20261012.webp",
    "/saga-cinema-assets/michroma-latin.woff2",
  ]) {
    assert.ok(releaseIdentity.includes(`"${asset}"`), `${asset} is included in release identity`);
  }
  assert.match(styles, /@media\s*\(prefers-reduced-motion:\s*reduce\)/u);
});

test("cinema menu uses native-resolution poster art without loading it while closed", async () => {
  const asset = new URL(
    "../public/saga-cinema-assets/menu-thumbnail-20261012.webp",
    import.meta.url,
  );
  const bytes = readFileSync(asset);
  const meta = await sharp(bytes).metadata();
  const original = await sharp(
    fileURLToPath(new URL("../public/saga-cinema-assets/chapter-4.jpg", import.meta.url)),
  ).metadata();
  assert.equal(meta.format, "webp");
  assert.equal(meta.width, original.width);
  assert.equal(meta.height, original.height);
  assert.ok(meta.width >= 800, "high-DPI menu must not reuse the 192px thumbnail");
  assert.ok(bytes.length < 300_000, "native-resolution menu image stays under 300KB");
  assert.match(menuStyles, /\[data-open="true"\][\s\S]*menu-thumbnail-20261012/u);
  assert.doesNotMatch(menu, /menu-thumbnail|rel="preload"/u);
});

test("cinema logo shares responsive candidates with its preload and keeps the original fallback", () => {
  assert.match(data, /SAGA_CINEMA_LOGO = "\/saga-cinema-assets\/saga-logo-original\.webp"/u);
  assert.match(data, /saga-logo-640\.webp 640w, \$\{SAGA_CINEMA_LOGO\} 1536w/u);
  assert.doesNotMatch(data, /saga-logo-960/u);
  assert.match(page, /src=\{SAGA_CINEMA_LOGO\}/u);
  assert.match(page, /srcSet=\{SAGA_CINEMA_LOGO_SRCSET\}/u);
  assert.match(page, /sizes=\{SAGA_CINEMA_LOGO_SIZES\}/u);
  assert.match(route, /href: SAGA_CINEMA_LOGO,/u);
  assert.match(route, /imageSrcSet: SAGA_CINEMA_LOGO_SRCSET,/u);
  assert.match(route, /imageSizes: SAGA_CINEMA_LOGO_SIZES,/u);
});

test("the smaller cinema logo preserves source alpha and profile while reducing transferred bytes", async () => {
  const original = readFileSync(
    new URL("../public/saga-cinema-assets/saga-logo-original.webp", import.meta.url),
  );
  const candidate = readFileSync(
    new URL("../public/saga-cinema-assets/saga-logo-640.webp", import.meta.url),
  );
  const sourceMeta = await sharp(original).metadata();
  const meta = await sharp(candidate).metadata();
  assert.equal(meta.format, "webp");
  assert.equal(meta.width, 640);
  assert.equal(meta.height, Math.round((sourceMeta.height * 640) / sourceMeta.width));
  assert.equal(meta.hasAlpha, true);
  assert.deepEqual(meta.icc, sourceMeta.icc);
  assert.ok(candidate.length < original.length, "a delivery candidate must save bytes");
  const expectedAlpha = await sharp(original)
    .resize({ width: 640, kernel: "lanczos3" })
    .extractChannel("alpha")
    .raw()
    .toBuffer();
  const deliveredAlpha = await sharp(candidate).extractChannel("alpha").raw().toBuffer();
  assert.deepEqual(deliveredAlpha, expectedAlpha, "resized alpha boundaries stay exact");
});

test("closed catalogue dialogs do not preload posters and open dialogs request them immediately", () => {
  const detailImage = page.match(/<img\s+id="dialog-image"[\s\S]*?\/>/u)?.[0] ?? "";
  const galleryImage = page.match(/<img\s+id="gallery-image"[\s\S]*?\/>/u)?.[0] ?? "";
  assert.match(detailImage, /src=\{detail\.image\}/u);
  assert.match(detailImage, /loading=\{detailOpen \? "eager" : "lazy"\}/u);
  assert.match(galleryImage, /src=\{galleryPosterSource\}/u);
  assert.match(
    page,
    /const galleryPosterSource =\s+galleryRetry\?\.index === galleryIndex\s+\? `\$\{gallery\.image\}\?poster-retry=\$\{galleryRetry\.attempt\}`\s+: gallery\.image;/u,
  );
  assert.match(galleryImage, /loading=\{galleryOpen \? "eager" : "lazy"\}/u);
  assert.match(galleryImage, /key=\{galleryPosterSource\}/u);
  assert.match(page, /id="gallery-download"[\s\S]*?href=\{gallery\.image\}/u);
  const galleryChoices = page.match(/className="gallery-dots"[\s\S]*?id="gallery-download"/u)?.[0] ?? "";
  assert.match(galleryChoices, /aria-label=\{film\.title\}/u);
  assert.match(galleryChoices, /ref=\{syncGalleryThumbnail\}\s*src=\{film\.image\}/u);
  assert.match(galleryChoices, /alt=""\s*loading="lazy"/u);
  assert.match(galleryChoices, /<span>\{film\.title\}<\/span>/u);
  assert.doesNotMatch(route, /href: "\/saga-cinema-assets\/chapter-1\.jpg"/u);
});

test("only the displayed poster attempt can time out or report failure", () => {
  const source = ts.createSourceFile("saga-cinema.tsx", page, ts.ScriptTarget.ESNext, true);
  let callback;
  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      node.arguments[1]?.getText(source) === "[galleryOpen, galleryPosterSource]"
    ) {
      callback = node.arguments[0].getText(source);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  assert.ok(callback);
  const code = ts.transpileModule(`(${callback})`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;

  assert.match(data, /POSTER_DEADLINE_MS = 20000\b/u);
  const deadlines = new Set();
  let failed;
  let cleanup;
  const context = {
    POSTER_DEADLINE_MS: 20000,
    galleryOpen: false,
    galleryPosterRef: { current: null },
    setGalleryPosterFailed: (value) => {
      failed = value;
    },
    setTimeout(run, delay) {
      assert.equal(delay, 20000);
      deadlines.add(run);
      return run;
    },
    clearTimeout: (run) => deadlines.delete(run),
  };
  const monitor = runInNewContext(code, context);
  const display = (image, open = true) => {
    cleanup?.();
    context.galleryOpen = open;
    context.galleryPosterRef.current = image;
    cleanup = monitor();
  };
  const loadingImage = () => Object.assign(new EventTarget(), { complete: false, naturalWidth: 0 });

  const first = loadingImage();
  display(first, false);
  assert.equal(deadlines.size, 0);
  display(first);
  assert.equal(failed, false);
  assert.equal(deadlines.size, 1);
  const [timeOut] = deadlines;
  deadlines.delete(timeOut);
  timeOut();
  assert.equal(failed, true);
  Object.assign(first, { complete: true, naturalWidth: 853 });
  first.dispatchEvent(new Event("load"));
  assert.equal(failed, false, "late success clears the deadline failure");

  const retry = loadingImage();
  display(retry);
  retry.dispatchEvent(new Event("error"));
  assert.equal(failed, true);
  assert.equal(deadlines.size, 0, "an error clears the deadline");
  display(loadingImage());
  assert.equal(failed, false);
  display(loadingImage());
  assert.equal(deadlines.size, 1, "changing posters clears the old deadline");
  retry.dispatchEvent(new Event("error"));
  assert.equal(failed, false, "a prior element cannot fail the current pending image");
  display(context.galleryPosterRef.current, false);
  assert.equal(deadlines.size, 0, "closing clears the current deadline");
});

// Run the component's real callbacks with controllable poster responses and clocks.
const heroSource = ts.createSourceFile("saga-cinema.tsx", page, ts.ScriptTarget.ESNext, true);
function heroControl(selector, context) {
  let expression;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(heroSource) === selector) {
      const value = node.initializer;
      expression = (selector === "selectHero" ? value.arguments[0] : value).getText(heroSource);
    }
    if (
      selector instanceof RegExp &&
      ts.isCallExpression(node) &&
      /^use(?:Layout)?Effect$/.test(node.expression.getText(heroSource))
    ) {
      const callback = node.arguments[0].getText(heroSource);
      if (selector.test(callback)) expression = callback;
    }
    ts.forEachChild(node, visit);
  }
  visit(heroSource);
  assert.ok(expression, String(selector));
  const code = ts.transpileModule(`(${expression})`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return runInNewContext(code, context);
}

test("cinema follows the last hero visibility in a batch and ignores a released observer", () => {
  const hero = {};
  const changes = [];
  let deliver;
  const scope = {
    heroRef: { current: hero },
    setHeroVisible: (value) => changes.push(value),
    IntersectionObserver: class {
      constructor(callback) { deliver = callback; }
      observe(target) { assert.equal(target, hero); }
      disconnect() {}
    },
  };
  scope.window = scope;
  const release = heroControl(/\bsetHeroVisible\(/, scope)();
  const enter = { target: hero, isIntersecting: true };
  const leave = { target: hero, isIntersecting: false };
  deliver([enter, leave]);
  assert.deepEqual(changes, [false]);
  deliver([leave, enter]);
  release();
  deliver([leave]);
  assert.deepEqual(changes, [false, true]);
});

test("enabling the rotation waits for the manual choice, then advances from that poster", async () => {
  const loads = new Map();
  const timers = new Map();
  const scope = {
    calm: false, visible: true, heroVisible: true, menuOpen: false, modalOpen: false,
    automatic: false, manualPending: false, heroIndex: 3,
    cinemaWrap: (index) => index % 4,
    selectionRef: { current: 0 }, autoSelectionRef: { current: -1 },
    requestedHeroRef: { current: 3 }, committedHeroRef: { current: 3 },
    mountedRef: { current: true }, timersRef: { current: new Set() },
    setAutomatic(value) { scope.automatic = value; },
    setManualPending(value) { scope.manualPending = value; },
    setHeroIndex(value) { scope.heroIndex = value; },
    setHeroChanging() {},
    loadCinemaPoster(index) {
      const request = Promise.withResolvers();
      loads.set(index, request);
      return request.promise;
    },
    setTimeout(run, delay) { timers.set(delay, run); return delay; },
    clearTimeout(delay) { timers.delete(delay); },
  };
  scope.selectHero = heroControl("selectHero", scope);
  const schedule = heroControl(/\bselectHero\(/, scope);
  const render = () => {
    scope.autoRunning = heroControl("autoRunning", scope);
    schedule();
  };
  const choice = scope.selectHero(1, true);
  scope.automatic = true;
  render();
  timers.get(6500)?.();
  assert.deepEqual([...loads.keys()], [1], "a late second poster must not be replaced by the first");
  assert.equal(scope.autoRunning, false, "the progress bar waits for the chosen poster");
  loads.get(1).resolve();
  await new Promise(setImmediate);
  assert.equal(heroControl("autoRunning", scope), false, "the manual fade still owns the screen");
  timers.get(170)();
  await choice;
  assert.equal(scope.heroIndex, 1);
  render();
  assert.equal(scope.autoRunning, true);
  timers.get(6500)();
  assert.deepEqual([...loads.keys()], [1, 2]);
  loads.get(2).resolve();
  await new Promise(setImmediate);
  timers.get(170)();
  await new Promise(setImmediate);
  assert.equal(scope.heroIndex, 2);
});

test("a new poster choice keeps the previous image visible until its own established fade", async () => {
  const loads = new Map();
  const timers = [];
  const changing = [];
  const chapters = [];
  const select = heroControl("selectHero", {
    calm: false,
    cinemaWrap: (value) => value,
    selectionRef: { current: 0 },
    requestedHeroRef: { current: 3 },
    committedHeroRef: { current: 3 },
    mountedRef: { current: true },
    timersRef: { current: new Set() },
    setAutomatic() {},
    setManualPending() {},
    setHeroChanging: (visible) => changing.push(visible),
    setHeroIndex: (index) => chapters.push(index),
    loadCinemaPoster(index) {
      const request = Promise.withResolvers();
      loads.set(index, request);
      return request.promise;
    },
    setTimeout(run, delay) {
      timers.push({ run, delay });
      return timers.length;
    },
  });
  const first = select(0, true);
  loads.get(0).resolve();
  await new Promise(setImmediate);
  assert.equal(changing.at(-1), true);

  const latest = select(2, true);
  assert.equal(changing.at(-1), false);
  timers[0].run();
  await first;
  assert.equal(changing.at(-1), false);
  assert.deepEqual(chapters, []);

  loads.get(2).resolve();
  await new Promise(setImmediate);
  assert.equal(changing.at(-1), true);
  assert.deepEqual(timers.map(({ delay }) => delay), [170, 170]);
  timers[1].run();
  await latest;
  assert.equal(changing.at(-1), false);
  assert.deepEqual(chapters, [2]);
});

test("reduced-motion preferences and animated resources are cleaned up", () => {
  assert.match(motion, /matchMedia\("\(prefers-reduced-motion:\s*reduce\)"\)/u);
  assert.match(motion, /media\.addEventListener\("change"/u);
  assert.match(motion, /media\.removeEventListener\("change"/u);
  assert.match(motion, /observer\.disconnect\(\)/u);
  assert.match(motion, /cancelAnimationFrame\(frame\)/u);
  assert.match(motion, /removeEventListener\("resize"/u);
  assert.match(page, /timers\.forEach\(\(timer\) => clearTimeout\(timer\)\)/u);
  assert.match(page, /if \(ref\.current\?\.open\) ref\.current\.close\(\)/u);
});

test("route arrival has no second opening dialog and catalogue dialogs remain accessible", () => {
  assert.match(page, /aria-label="メインナビゲーション"/u);
  assert.match(page, /onKeyDown=\{chapterKeyboard\}/u);
  // Entry belongs to the route curtain; an automatic post-navigation modal/replay is a second intro.
  assert.doesNotMatch(
    page,
    /id="opening"|id="opening-skip"|id="enter-world"|id="replay-intro"|saga-opening-v2|openingInitializedRef|replayOpening/u,
  );
  assert.match(page, /id="film-dialog"[\s\S]*?aria-labelledby="dialog-title"/u);
  assert.match(page, /aria-label="作品情報を閉じる"/u);
  assert.match(page, /id="gallery-dialog"[\s\S]*?aria-label="メインビジュアル ギャラリー"/u);
  assert.match(page, /aria-label="ギャラリーを閉じる"/u);
  assert.match(styles, /:focus-visible/u);
});

// Exercise the real dialog and stage handlers, including native close's later task.
function cinemaPosterControls() {
  const source = heroSource.statements.find((node) => node.name?.text === "SagaCinema");
  const handlers = source.body.statements
    .filter((node) =>
      ts.isVariableStatement(node)
        ? /^(?:galleryClosed|galleryTouchEnd)$/.test(node.declarationList.declarations[0].name.getText())
        : ts.isExpressionStatement(node) && /^useLayoutEffect\([\s\S]*?\b(?:touchRef|galleryFromDetailRef)\b/.test(node.getText()),
    )
    .map((node) => node.getText())
    .join("\n");
  const dialog = page.match(/<dialog\s+ref=\{galleryRef\}[\s\S]*?\n\s*>/u)[0];
  const stage = page.match(/<div\s+className="gallery-stage"[\s\S]*?\n\s*>/u)[0];
  const render = ts.transpileModule(
    `${handlers}\n;({dialog: ${dialog.slice(0, -1)}/>, stage: ${stage.slice(0, -1)}/>});`,
    { fileName: "controls.tsx", compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React } },
  ).outputText;
  const moves = [];
  let previous;
  const state = {
    React: { createElement: (_, props) => props },
    useLayoutEffect(effect, deps) {
      if (!previous || deps.some((value, i) => value !== previous[i])) effect();
      previous = deps;
    },
    window: { visualViewport: { scale: 1 } },
    document: { activeElement: null },
    galleryOpen: true, galleryPosterSource: "a.jpg", visible: true,
    galleryRef: { current: { open: true } },
    galleryFromDetailRef: { current: true },
    detailRef: { current: { open: true } },
    detailPosterRef: { current: { focus() { state.document.activeElement = "poster"; } } },
    touchRef: { current: null },
    galleryIndex: 0,
    selectGallery: (index) => moves.push(index),
  };
  const update = (changes) => {
    Object.assign(state, changes);
    return runInNewContext(render, { ...state });
  };
  return { state, moves, update };
}

test("cinema poster dismissal restores detail focus without stealing the next action", () => {
  for (const moved of [false, true]) {
    const { state, update } = cinemaPosterControls();
    update({});
    state.galleryRef.current.open = false;
    const { dialog } = update({ galleryOpen: false });
    if (moved) state.document.activeElement = "next-film";
    dialog.onClose?.();
    assert.equal(state.document.activeElement, moved ? "next-film" : "poster");
    assert.equal(state.galleryFromDetailRef.current, false);
  }
});

test("cinema poster swipes belong to one finger on one uninterrupted view", () => {
  const { state, moves, update } = cinemaPosterControls();
  let controls = update({});
  const finger = { identifier: 1, clientX: 275, clientY: 201 };
  const start = () => {
    const event = { touches: [finger] };
    controls.dialog.onTouchStartCapture?.(event);
    controls.stage.onTouchStart(event);
  };
  const end = (changes = {}) => controls.stage.onTouchEnd({
    touches: [], changedTouches: [{ ...finger, clientX: 95 }], ...changes,
  });
  start();
  controls.dialog.onTouchStartCapture?.({ touches: [finger, { identifier: 2 }] });
  end(); // second finger touched the caption and lifted first
  assert.deepEqual(moves, [], "a second contact outside the stage cancels the swipe");
  start();
  end({ changedTouches: [{ identifier: 2, clientX: 90, clientY: 201 }] });
  start();
  end({ defaultPrevented: true });
  start();
  end({ touches: [{ identifier: 2 }] });
  start();
  state.window.visualViewport.scale = 1.5;
  end();
  state.window.visualViewport.scale = 1;
  start();
  controls = update({ visible: false });
  controls = update({ visible: true });
  end();
  assert.deepEqual(moves, [], "only the original, uninterrupted contact can finish a swipe");
  start();
  controls = update({ galleryIndex: 2, galleryPosterSource: "c.jpg" });
  end();
  assert.deepEqual(moves, [], "a newer poster wins");
  start();
  state.galleryRef.current.open = false;
  controls = update({ galleryOpen: false });
  end();
  assert.deepEqual(moves, [], "a stale touch cannot rewrite the URL after closing");
  state.galleryRef.current.open = true;
  controls = update({ galleryOpen: true });
  start();
  end();
  end();
  assert.deepEqual(moves, [3], "a fresh swipe still works exactly once");
});
