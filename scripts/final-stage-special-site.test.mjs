import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { FINAL_STAGE_NATIVE_WIDTHS, rexonanceImage } from "../src/lib/rexonance-images.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const readOptional = (path) => {
  const url = new URL(`../${path}`, import.meta.url);
  return existsSync(url) ? readFileSync(url, "utf8") : null;
};
const publicAsset = (name) => new URL(`../public/${name}`, import.meta.url);

const route = read("src/routes/final-stage.tsx");
const menu = read("src/components/world/world-chrome.tsx");
const transitions = read("src/styles-route-transitions.css");
const loadGate = read("src/components/load-gate-controller.tsx");
const loader = read("src/lib/asset-loader.ts");
const deployment = read("scripts/verify-public-deployment.mjs");
const component = readOptional("src/components/final-stage/final-stage.tsx");
const styles = readOptional("src/styles-final-stage.css");

test("Sweet War takes the main story entrance, with separate transitions for the archived records", () => {
  assert.match(route, /createFileRoute\("\/final-stage"\)/);
  assert.match(route, /styles-final-stage\.css\?url/);
  assert.match(route, /\{ property: "og:image", content: "\/sweet-war-logo\.jpg" \}/);
  assert.match(menu, /<span>スイートウォー<\/span>/);
  assert.match(menu, /SWEET_WAR_ENTER_ASSETS/);
  assert.match(loader, /export const SWEET_WAR_ENTER_ASSETS/);
  assert.match(loadGate, /SWEET WAR/);
  assert.match(transitions, /\.is-sweet-war-dive/);
  assert.match(
    menu,
    /context\?:\s*"world" \| "archive" \| "movie" \| "cinema" \| "gallery" \| SpecialSiteId;/,
  );
  assert.match(loader, /export const FINAL_STAGE_ENTER_ASSETS/);
  assert.match(loadGate, /"\/final-stage": "final-stage"/);
  assert.match(loadGate, /FINAL STAGE \/\/ STORY SITE/);
  assert.match(loadGate, /最終位相へダイブ中/);
  assert.match(transitions, /\.is-final-stage-dive/);
  assert.match(deployment, /"\/final-stage"/);
});

test("Sweet War is listed under STORIES after Dream Chapter, not under SPECIAL", () => {
  const specialNavigation = menu.slice(
    menu.indexOf("<p>SPECIAL</p>"),
    menu.indexOf("<p>STORIES</p>"),
  );
  assert.equal(specialNavigation.indexOf("<span>スイートウォー</span>"), -1);
  const stories = menu.slice(menu.indexOf("<p>STORIES</p>"), menu.indexOf("<p>RIDERS</p>"));
  // Owner (2026-10-21): the films' names are marked up in their phrases (映画第一作 / 「…」).
  const dreamPosition = stories.lastIndexOf(
    '<span className="side-panel-phrase">映画第一作</span>',
  );
  const finalStagePosition = stories.indexOf("<span>スイートウォー</span>");
  assert.ok(dreamPosition >= 0);
  assert.ok(finalStagePosition > dreamPosition);
  // Owner (2026-11-20): 残っていた英字ラベルを削除（10-23「セカンダリラベルを置かない」）。
  // The new work keeps a single Japanese label.
  assert.doesNotMatch(stories, /<i>(?:FINAL STAGE|SWEET WAR)<\/i>|<span>ファイナルステージ<\/span>/);
  // rx6: the chapter list moved to src/lib/special-site-sections.ts, which the
  // side menu and the site search share.
  const sections = readFileSync(
    new URL("../src/lib/special-site-sections.ts", import.meta.url),
    "utf8",
  );
  assert.match(menu, /SPECIAL_SITE_SECTIONS\[/);
  assert.match(sections, /\["story", "あらすじ", "STORY"\]/);
  assert.match(sections, /\["characters", "登場人物", "CHARACTERS"\]/);
});

test("Final Stage component wires the shared chrome, section anchors, and hero title", () => {
  assert.ok(component, "src/components/final-stage/final-stage.tsx should exist");
  assert.match(component, /<SideMenuLayer context="final-stage"/);
  assert.match(component, /id="top"/);
  assert.match(component, /className="rxs-page fst-page(?: dg-focus-scope)?"/);
  assert.match(component, /aria-labelledby="fst-title"/);
  assert.match(component, /id="story"/);
  assert.match(component, /id="characters"/);
  assert.match(component, /id="far-from-saga"/);
  assert.match(component, /id="realm-royal"/);
  assert.match(component, /fetchPriority="high"/);
  assert.doesNotMatch(component, /import\s+["'][^"']+\.css["']/);
});

test("Final Stage rails support liquid long-press and swipe selection", () => {
  assert.ok(component, "src/components/final-stage/final-stage.tsx should exist");
  assert.match(component, /initRail\(rail\)/);
  assert.match(component, /railselect/);
  assert.match(component, /fst-ffs-stage-tab-/);
  assert.match(component, /fst-rr-form-tab-/);
  assert.match(component, /タップ、長押し、または左右へのスライドで切り替え/);
});

test("Final Stage parallax only updates meaningful visible frames", () => {
  assert.ok(component, "src/components/final-stage/final-stage.tsx should exist");
  assert.match(component, /window\.matchMedia\("\(pointer: coarse\)"\)\.matches/);
  assert.match(component, /window\.visualViewport\?\.height/);
  assert.match(component, /Math\.abs\(progress - lastProgress\) < 0\.002/);
  assert.match(component, /document\.visibilityState === "visible"/);
  assert.match(component, /visibilitychange/);
});

test("Final Stage stops scheduling progress beyond the hero and resumes after a resize or return", () => {
  const start = component.indexOf('  useEffect(() => {\n    if (!motionReady || window.matchMedia');
  const end = component.indexOf("}, [motionReady]);", start);
  assert.ok(start >= 0 && end > start);
  const source = component.slice(start, end + "}, [motionReady]);".length);
  const frames = new Map();
  const writes = [];
  const document = Object.assign(new EventTarget(), { visibilityState: "visible" });
  const viewport = new EventTarget();
  let height = 1000;
  let reads = 0;
  let sequence = 0;
  Object.defineProperty(viewport, "height", { get: () => { reads++; return height; } });
  const window = Object.assign(new EventTarget(), {
    visualViewport: viewport,
    matchMedia: () => ({ matches: false }),
    scrollY: 999,
    requestAnimationFrame(callback) { frames.set(++sequence, callback); return sequence; },
    cancelAnimationFrame(id) { frames.delete(id); },
  });
  let release;
  runInNewContext(source, {
    useEffect(setup) { release = setup(); },
    motionReady: true,
    pageRef: { current: { style: { setProperty: (name, value) => writes.push([name, value]) } } },
    window, document,
  });
  const scroll = (y) => { window.scrollY = y; window.dispatchEvent(new Event("scroll")); };
  const flush = () => {
    assert.equal(frames.size, 1);
    const [draw] = frames.values();
    frames.clear();
    draw();
  };
  scroll(1000);
  flush();
  const afterEdge = reads;
  for (let i = 0; i < 600; i++) scroll(1001 + i);
  assert.equal(frames.size, 0, "no hero frames while reading the rest of the page");
  assert.equal(reads, afterEdge);
  height = 2000;
  viewport.dispatchEvent(new Event("resize"));
  flush();
  scroll(2500);
  flush();
  scroll(3000);
  assert.equal(frames.size, 0);
  scroll(1500);
  scroll(1000);
  flush();
  scroll(400);
  document.visibilityState = "hidden";
  document.dispatchEvent(new Event("visibilitychange"));
  scroll(0);
  assert.equal(frames.size, 0);
  document.visibilityState = "visible";
  document.dispatchEvent(new Event("visibilitychange"));
  flush();
  assert.deepEqual(writes, ["0.999", "0.800", "1.000", "0.500", "0.000"]
    .map((value) => ["--rxs-hero-progress", value]));
  scroll(10);
  release();
  viewport.dispatchEvent(new Event("resize"));
  scroll(20);
  assert.equal(frames.size, 0);
});

test("Final Stage stylesheet keeps responsive orientation and reduced-motion rules", () => {
  assert.ok(styles, "src/styles-final-stage.css should exist");
  assert.match(styles, /\.fst-page/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(styles, /orientation: portrait/);
  assert.match(styles, /orientation: landscape/);
  assert.doesNotMatch(styles, /touch-action:/);
});

test("Final Stage public artwork is present, WebP encoded, and budgeted", () => {
  const artwork = [
    ["rider-far-from-saga-middle.webp", 600_000],
    ["rider-far-from-saga-high.webp", 600_000],
    ["rider-far-from-saga-xhigh.webp", 600_000],
    ["rider-far-from-saga-max.webp", 600_000],
    ["rider-far-from-saga-ultra.webp", 600_000],
    ["rider-realm-royal.webp", 600_000],
    ["rider-realm-royal-02.webp", 600_000],
    ["rider-realm-royal-03.webp", 600_000],
    ["rider-realm-royal-04.webp", 600_000],
    ["final-stage-logo.webp", 400_000],
  ];
  for (const [name, budget] of artwork) {
    const asset = publicAsset(name);
    assert.equal(existsSync(asset), true, `${name} should exist`);
    const header = readFileSync(asset).subarray(0, 12);
    assert.equal(header.toString("latin1", 0, 4), "RIFF", `${name} should be RIFF`);
    assert.equal(header.toString("latin1", 8, 12), "WEBP", `${name} should be WEBP`);
    assert.ok(statSync(asset).size < budget, `${name} should stay below ${budget} bytes`);
  }
  const ogImage = publicAsset("final-stage-logo.jpeg");
  assert.equal(existsSync(ogImage), true, "final-stage-logo.jpeg should exist");
  const jpegHeader = readFileSync(ogImage).subarray(0, 3);
  assert.deepEqual([...jpegHeader], [0xff, 0xd8, 0xff], "final-stage-logo.jpeg should be JPEG");
});

test("Final Stage responsive artwork uses the canonical file at native width", () => {
  assert.equal(Object.keys(FINAL_STAGE_NATIVE_WIDTHS).length, 12);
  for (const [source, width] of Object.entries(FINAL_STAGE_NATIVE_WIDTHS)) {
    const candidates = rexonanceImage(source).srcSet.split(", ");
    assert.equal(candidates.at(-1), `${source} ${width}w`);
    for (const candidate of candidates) {
      const [path] = candidate.split(" ");
      assert.ok(existsSync(publicAsset(path.slice(1))), path);
    }
    const superseded = source.slice(1).replace(".webp", `-delivery-${width}.webp`);
    assert.equal(existsSync(publicAsset(superseded)), false);
  }
});

test("Sweet War owns the entrance; existing Final Stage fragments still open their records", async () => {
  const { isFinalStageRecord, SWEET_WAR_SRCSET, SWEET_WAR_TITLE, SWEET_WAR_STATUS } =
    await import("../src/lib/sweet-war.ts");
  const { discussionPageTarget, isRegisteredDiscussionTarget } =
    await import("../src/lib/discussion/registry.ts");
  for (const hash of ["", "#top", "#fst-title", "#discussion-sweet-war", "#unrecognized"]) {
    assert.equal(isFinalStageRecord(hash), false);
    assert.equal(discussionPageTarget("/final-stage" + hash), "page:sweet-war");
  }
  for (const id of ["archive", "story", "characters", "riders", "far-from-saga", "realm-royal", "discussion-final-stage", "discussion-picture-asset-rider-realm-royal~1"]) {
    assert.ok(isFinalStageRecord(id) && isFinalStageRecord("#" + id));
    assert.equal(discussionPageTarget("/final-stage#" + id), "page:final-stage");
  }
  assert.ok(await isRegisteredDiscussionTarget("page:final-stage"));
  assert.ok(await isRegisteredDiscussionTarget("page:sweet-war"));
  assert.equal(SWEET_WAR_TITLE, "10th 仮面ライダーサーガ スイートウォー");
  assert.equal(SWEET_WAR_STATUS, "公開準備中");
  assert.match(route, /isFinalStageRecord\(state\.location\.hash\)/);
  assert.match(route, /imageSrcSet: SWEET_WAR_SRCSET/);
  assert.match(route, /imageSizes: SWEET_WAR_SIZES/);
  const teaser = read("src/components/final-stage/sweet-war.tsx");
  assert.match(teaser, /srcSet=\{SWEET_WAR_SRCSET\}/);
  assert.match(teaser, /sizes=\{SWEET_WAR_SIZES\}/);
  assert.match(teaser, /alt=\{SWEET_WAR_TITLE\}/);
  assert.match(teaser, /className="sw-status">\{SWEET_WAR_STATUS\}/);
  assert.doesNotMatch(teaser, /final-stage-logo|#characters|#story|#riders/);
  const sharp = (await import("sharp")).default;
  const candidates = SWEET_WAR_SRCSET.split(", ");
  assert.equal(candidates.length, 3);
  for (const item of candidates) {
    const [name, descriptor] = item.split(" ");
    const image = await sharp(fileURLToPath(publicAsset(name.slice(1)))).metadata();
    assert.equal(image.format, "webp");
    assert.equal(descriptor, image.width + "w");
    assert.equal(image.height, Math.round(image.width * 2 / 3));
    assert.equal(image.exif, undefined);
  }
  const card = await sharp(fileURLToPath(publicAsset("sweet-war-logo.jpg"))).metadata();
  assert.deepEqual([card.format, card.width, card.height], ["jpeg", 1200, 800]);
});
