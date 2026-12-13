import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const home = read("src/components/world/world-home.tsx");
const dossier = read("src/components/world/rider-page.tsx");
const nav = read("src/components/world/dossier-nav.tsx");
const gate = read("src/components/load-gate-controller.tsx");
const worldCss = read("src/styles-world.css");
const cutInCss = read("src/styles-world/22.css");

test("Cipher is the eighth rider everywhere the rider index is exposed", () => {
  assert.match(home, /id: "cipher",\s*no: "08"/);
  assert.match(home, /aria-label="八人のメインライダー"/);
  // Owner (2026-10-23): 不要なセカンダリラベルを削除（レイアウトで説明） — the English
  // eyebrow over 八人の戦いが交わる。 is gone; the heading and the eight tabs say it.
  assert.doesNotMatch(home, /EIGHT RIDERS \/ ONE WORLD/);
  assert.match(nav, /href: "\/riders\/cipher"/);
  assert.match(nav, /kicker: "RIDER 08"/);
  // Owner (2026-10-23): 不要なセカンダリラベルを削除（レイアウトで説明）
  // The end card's EIGHT RIDERS caption is gone: its roster lists the eight.
  assert.match(
    dossier,
    /<DossierNav items=\{RIDER_NAV\} currentHref=\{`\/riders\/\$\{rider\.id\}`\} \/>/,
  );
  assert.equal(
    (
      nav
        .slice(nav.indexOf("export const RIDER_NAV"), nav.indexOf("export const RELATED_NAV"))
        .match(/href: "\/riders\//g) ?? []
    ).length,
    8,
  );
});

test("Lucien and both Cipher forms use the supplied records and assets", () => {
  for (const path of [
    "../public/civilian-cipher.jpeg",
    "../public/rider-cipher.jpeg",
    "../public/rider-cipher-blacksite.jpeg",
  ]) {
    assert.equal(existsSync(new URL(path, import.meta.url)), true, `${path} must exist`);
  }
  assert.match(dossier, /title: "SCARS特務情報官"/);
  assert.match(dossier, /name: "サイファー"/);
  assert.match(dossier, /name: "サイファー・ブラックサイト"/);
  assert.match(dossier, /rider\.id === "cipher"\s*\?\s*rider\.forms/);
  assert.match(dossier, /name: "SPOOF"/);
  assert.doesNotMatch(dossier, /DEAD DROP|NO TRACE|CIPHER BLACK!/);
  assert.match(dossier, /name: "BLACKOUT"/);
  assert.match(dossier, /name: "BURN NOTICE"/);
  assert.match(dossier, /"ON EARTH!\?"/);
  assert.match(dossier, /"FOCUS ON!"/);
  assert.match(dossier, /サイファードライバー × プライムコア/);
  assert.match(dossier, /name: "サイファーエンター"/);
  assert.match(dossier, /name: "サイファーコンカー"/);
});

test("Cipher calls and comparisons follow the revised September record", () => {
  const cipher = dossier.slice(
    dossier.indexOf('id: "cipher"'),
    dossier.indexOf("export function RiderPage"),
  );
  const calls = [...cipher.matchAll(/calls: \[([\s\S]*?)\]/g)].map((match) =>
    [...match[1].matchAll(/"([^"]+)"/g)].map((item) => item[1]),
  );
  assert.deepEqual(calls, [
    ["CIPHER IN!", "ROLLOUT!", "CIPHER!", "ON EARTH!?"],
    ["CIPHER IN!", "ROLLOUT!", "ERASE THE TRACE!", "BLACKSITE!", "FOCUS ON!"],
  ]);
  for (const value of [
    "ディルクルムサーガやヴィンクルムサーガ",
    "エクスプリームサーガやレルムレジェンズ",
    "エクスプリームサーガ・ウルトラを大幅に下回る",
    "CIPHER ENTER！",
    "CIPHER CONQUER！",
    "7200TOPS / 96Core",
    "18000TOPS / 144Core",
    "2400E",
    "5200E",
  ])
    assert.ok(cipher.includes(value), value);
  assert.doesNotMatch(
    cipher,
    /DEAD DROP|NO TRACE|CIPHER BLACK!|REALMSフランス本部からSCARSへ潜入|インテグラルサーガやヴァーテックス/,
  );
  assert.doesNotMatch(gate, /NO TRACE \/\/ DEAD DROP/);
});

test("Cipher dossier navigation mounts the enhanced false-trace cut-in", () => {
  assert.match(gate, /RIDER_CUT_IN_ROUTES/);
  assert.match(gate, /"\/riders\/cipher": "cipher"/);
  assert.match(gate, /cipher-reticle/);
  assert.match(gate, /cipher-slash-field[^]*?Array\.from\(\{ length: 20 \}/);
  assert.match(gate, /cipher-data-fragments[^]*?Array\.from\(\{ length: 16 \}/);
  assert.match(worldCss, /styles-world\/22\.css/);
  assert.match(cutInCss, /\.is-cipher-cutin\.is-revealing \.cipher-slash-field/);
  // Saga now takes the covered route path; keep ordinary navigation excluded from covers.
  assert.match(
    gate,
    /if \(\s*!isArchiveTransition &&\s*!isZeusTransition &&\s*!isGalleryTransition &&\s*!isCinemaTransition &&\s*!riderTransitionVariant\s*\) \{[\s\S]*?await preloadRouteWithDeadline\(\s*\(\) =>\s*navigate\(\{\s*to,\s*hash,\s*search: navigationSearch \?\? \(changesDocument \? undefined : true\),?\s*\}\),\s*requestSignal,\s*\{ proceedOnError: false \},\s*\);[\s\S]*?return;/,
  );
});
