import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { createRealmArchiveMotion } from "./build-realm-archive-motion.mjs";

const sagaArchive = readFileSync(
  new URL("../archives/saga-form-archive-standalone.html", import.meta.url),
  "utf8",
);
const realmStandalone = readFileSync(
  new URL("../archives/realm-form-archive-standalone.html", import.meta.url),
  "utf8",
);
const realmEmbedded = readFileSync(
  new URL("../public/realm-form-archive-embedded.html", import.meta.url),
  "utf8",
);
const realmMotion = readFileSync(
  new URL("../public/realm-archive-motion.js", import.meta.url),
  "utf8",
);

test("Realm motion controller is regenerated exactly from Saga's current controllers", () => {
  assert.equal(realmMotion.replaceAll("\r\n", "\n"), createRealmArchiveMotion(sagaArchive));
});

test("Realm form selection preserves the Realm identity in the browser title", () => {
  const controller = createRealmArchiveMotion(sagaArchive);
  assert.match(
    controller,
    /document\.title = selectedName \+ '｜仮面ライダーレルム フォームアーカイブ'/,
  );
  assert.doesNotMatch(controller, /仮面ライダーサーガ フォームアーカイブ/);
});

test("Windows and Unix source archives generate identical controllers", () => {
  const lf = sagaArchive.replaceAll("\r\n", "\n");
  assert.equal(createRealmArchiveMotion(lf), createRealmArchiveMotion(lf.replaceAll("\n", "\r\n")));
});

test("Realm archive loads its normalized motion controller in both deliverables", () => {
  for (const html of [realmStandalone, realmEmbedded]) {
    // r51: the controller now opens on a requested form (rx6).
    // Owner (2026-10-21): r52 releases the lightbox's closing fill, so a second opening shows its art.
    // 2026-11-23: bumped with the archive motion profile change (phones equal PC).
    // 2026-12-04: bumped with the section reveal that also works for sections
    // too tall to ever show 8% of themselves (the Realm comparison on a phone).
    assert.match(html, /<script src="\/realm-archive-motion\.js\?v=20261204-reveal" defer><\/script>/);
  }
});

test("a section too tall to ever show 8% of itself still reveals in both archives", () => {
  const sagaEmbedded = readFileSync(
    new URL("../public/saga-form-archive-embedded.html", import.meta.url),
    "utf8",
  );
  for (const controller of [sagaArchive, sagaEmbedded, realmMotion]) {
    const match = controller.match(
      /const revealObserver = new IntersectionObserver\((entries => \{[\s\S]*?\n\s*\}), (\{ rootMargin: '0px 0px -8% 0px', threshold: \[[^\]]*\] \})\);/,
    );
    assert.ok(match, "the section reveal observer is present");
    const options = vm.runInNewContext(`(${match[2]})`);
    assert.ok(Array.from(options.threshold).includes(0), "a threshold at 0 reports a section as it enters");
    const unobserved = [];
    const callback = vm.runInNewContext(`(${match[1]})`, {
      revealObserver: { unobserve: (target) => unobserved.push(target) },
      window: { innerHeight: 640 },
    });
    const section = (height) => {
      const classes = new Set();
      return { classList: { add: (name) => classes.add(name) }, classes, height };
    };
    // A 640px phone view less the observer's -8% bottom margin.
    const entry = (target, ratio, isIntersecting = true) => ({
      target,
      isIntersecting,
      intersectionRatio: ratio,
      boundingClientRect: { height: target.height },
      rootBounds: { height: 588.8 },
    });
    const ordinary = section(900);
    callback([entry(ordinary, 0.04)]);
    assert.equal(ordinary.classes.has("is-v6s-revealed"), false, "an ordinary section waits until 8% is in view");
    callback([entry(ordinary, 0.08)]);
    assert.equal(ordinary.classes.has("is-v6s-revealed"), true);
    // The Realm comparison measured 24,174px tall on a 320px phone and could show
    // at most 2.4% of itself, so it stayed at opacity .01 before.
    const realmComparison = section(24174);
    callback([entry(realmComparison, 0.0243)]);
    assert.equal(realmComparison.classes.has("is-v6s-revealed"), true, "the tall comparison reveals as it enters");
    const below = section(24174);
    callback([entry(below, 0, false)]);
    assert.equal(below.classes.has("is-v6s-revealed"), false, "nothing reveals before it enters");
    assert.deepEqual(unobserved, [ordinary, realmComparison]);
  }
});

test("Realm master controller targets IDs that exist in the Realm archive", () => {
  const requiredIds = [
    "realm--saga-forms-performance-v5",
    "realm--form-selector",
    "realm--saga-progression-v5",
    "realm--saga-detail-title-v5",
    "realm--saga-detail-v5",
    "realm--saga-ratio-body-v5",
    "realm--saga-ability-body-v5",
    "realm--saga-form-compare-ios",
  ];
  for (const id of requiredIds) {
    assert.match(realmStandalone, new RegExp(`id="${id}"`));
    assert.match(realmMotion, new RegExp(id));
  }
  assert.match(realmMotion, /const DEFAULT_FORM_ID = 'stella'/);
  assert.match(realmMotion, /09 \/ 09 FORMS/);
  assert.doesNotMatch(realmMotion, /querySelector\('#form-selector'\)/);
  assert.doesNotMatch(realmMotion, /document\.getElementById\('saga-/);
});

test("Realm receives Saga's form-selection and detail-transition effects", () => {
  for (const marker of [
    "function playTransitionFx(direction)",
    "function animateTelemetry(direction)",
    "function transitionArticles(previousIndex, nextIndex, direction, token)",
    "function animateSelectionUi(item, direction, token)",
    "v6s-reveal-capable",
    "is-art-pointer-active",
    "motion-capable",
    "v6s-ready",
    "window.RealmMotionController",
  ]) {
    assert.match(realmMotion, new RegExp(marker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
  assert.match(realmMotion, /const exitDuration = compactMotion \? 170 : 220/);
  assert.match(realmMotion, /const entryDuration = compactMotion \? 390 : 510/);
  assert.match(realmMotion, /direction \* \(compactMotion \? 20 : 28\)/);
  assert.match(realmMotion, /duration: 340, delay: index \* 18/);
  assert.match(realmMotion, /duration: 620, easing: 'cubic-bezier\(\.16,\.82,\.22,1\)'/);
});

test("both archives derive the current-location marker from final document geometry", () => {
  for (const controller of [sagaArchive, realmMotion]) {
    assert.match(controller, /function updateArchiveLocation\(\)/);
    assert.match(controller, /function resolveArchiveLocationEntry\(/);
    assert.match(controller, /target\.getBoundingClientRect\(\)\.top \+ scrollTop/);
    assert.match(controller, /window\.innerHeight \* 0\.18/);
    assert.match(controller, /Math\.abs\(formEntry\.top - detailEntry\.top\) <= 96/);
    assert.match(controller, /currentIndex === 0 \|\| currentIndex === 1 \? currentIndex : 0/);
    assert.match(
      controller,
      /reachedEntries\[reachedEntries\.length - 1\] \|\| formEntry \|\| byDocumentTop\[0\]/,
    );
    assert.match(controller, /locationIntentIndex/);
    assert.match(controller, /scrollend/);
    assert.match(controller, /const atDocumentEnd = maxScroll > 0 && scrollTop >= maxScroll - 2/);
    assert.match(controller, /return byDocumentTop\[byDocumentTop\.length - 1\]/);
    assert.match(controller, /data-current-location/);
    assert.doesNotMatch(controller, /const sectionObserver = new IntersectionObserver/);
  }
});

function extractArchiveLocationResolver(controller) {
  const match = controller.match(/function resolveArchiveLocationEntry\([\s\S]*?\n {2}\}/);
  assert.ok(match, "current-location resolver should be present");
  return Function(`"use strict"; return (${match[0]});`)();
}

test("iPad two-column Form and Detail navigation preserves either explicit selection", () => {
  for (const controller of [sagaArchive, realmMotion]) {
    const resolveLocation = extractArchiveLocationResolver(controller);
    const measured = [
      { index: 0, top: 1080 },
      { index: 1, top: 1069 },
      { index: 4, top: 4124 },
      { index: 2, top: 4422 },
      { index: 3, top: 6008 },
    ];

    assert.equal(
      resolveLocation(measured, 1309, false, 0).index,
      0,
      "Form must not flip to Detail",
    );
    assert.equal(
      resolveLocation(measured, 1309, false, 1).index,
      1,
      "Detail must not flip to Form",
    );
    assert.equal(
      resolveLocation(measured, 1309, false, 2).index,
      0,
      "returning from later content starts at Form",
    );
    assert.equal(
      resolveLocation(measured, 240, false, -1).index,
      0,
      "initial state starts at Form despite crossed heading coordinates",
    );
    assert.equal(
      resolveLocation(measured, 5541, true, 2).index,
      3,
      "document end resolves to the final physical section",
    );
  }
});

test("Realm static detail fallback yields to the Saga motion controller", () => {
  assert.match(
    realmStandalone,
    /#realm--saga-forms-performance-v5#realm--saga-forms-performance-v5:not\(\.motion-capable\) \.form-detail/,
  );
  assert.match(
    realmStandalone,
    /#realm--saga-forms-performance-v5#realm--saga-forms-performance-v5:not\(\.motion-capable\) #realm--saga-pick-stella:checked/,
  );
});
