import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import test from "node:test";
import { REXONANCE_PROFILE_TEXT } from "../src/lib/rexonance-profile.ts";

const riderPage = readFileSync(
  new URL("../src/components/world/rider-page.tsx", import.meta.url),
  "utf8",
);
const pickup = readFileSync(
  new URL("../src/components/world/manager-stub.tsx", import.meta.url),
  "utf8",
);
const worldHome = readFileSync(
  new URL("../src/components/world/world-home.tsx", import.meta.url),
  "utf8",
);
const styles = readFileSync(
  new URL("../src/styles-world/rexonance-pickup.css", import.meta.url),
  "utf8",
);
// Owner (2026-10-23): the covers' art (Rexonance's among them) lives in form-signature-gate.tsx,
// their timing in form-signature-state.ts; FormPickup keeps the lifecycle.
const gateArt = readFileSync(
  new URL("../src/components/world/form-signature-gate.tsx", import.meta.url),
  "utf8",
);
const gateSpec = readFileSync(
  new URL("../src/components/world/form-signature-state.ts", import.meta.url),
  "utf8",
);
function readParts(path) {
  const directory = new URL(`../source-parts/${path}/`, import.meta.url);
  return readdirSync(directory)
    .filter((part) => part.endsWith(".part"))
    .sort()
    .map((part) => readFileSync(new URL(part, directory), "utf8"))
    .join("");
}

const reconstructedRider = readParts("src/components/world/rider-page.tsx");
const reconstructedPickup = readParts("src/components/world/manager-stub.tsx");
const reconstructedHome = readParts("src/components/world/world-home.tsx");

const assets = [
  "rider-rexonance-saga-pickup-20260922.webp",
  "weapon-realm-slayer-mark-vi.jpeg",
  "weapon-realm-slayer-mark-xiv.jpeg",
  "weapon-axis-raker-mark-vii-arcs.jpeg",
  "weapon-axis-raker-mark-vii-launcher.jpeg",
  "weapon-unite-edge-lancer.jpeg",
  "weapon-unite-edge-mk2-3-sword.png",
  "weapon-unite-edge-mk2-3-lancer.png",
  "weapon-telsark-saber.jpeg",
];

test("Saga keeps Extreme and Rexonance as two dedicated pickup records", () => {
  assert.match(riderPage, /name: "エクスプリームサーガ"[\s\S]*?featuredPickup: true/);
  assert.match(riderPage, /name: "レクソナンスサーガ"[\s\S]*?featuredPickup: true,[\s\S]*?theme: "rexonance"/);
  assert.ok(
    riderPage.indexOf('displayName: "エクスプリームサーガ"') <
      riderPage.indexOf('displayName: "レクソナンスサーガ"'),
    "the collapsed Rexonance heading should follow the Extreme heading",
  );
  assert.match(riderPage, /rider\.id === "saga"[\s\S]*?rider\.forms\.filter\(\(form\) => form\.featuredPickup\)/);
  // Owner 2026-10-16: new catalog values; long setting prose shares the verbatim profile.
  assert.match(riderPage, /372\.2t/);
  assert.match(riderPage, /483\.5t/);
  assert.match(riderPage, /50000〜YOPS／∞Core/);
  assert.match(riderPage, /SA-GA OS 5\.5/);
  assert.match(riderPage, /overview: rexonanceSection\("概要"\)/);
  assert.match(riderPage, /finishers: rexonanceEntries\("必殺技"\)/);
  assert.match(REXONANCE_PROFILE_TEXT, /REXONANCE NANO ARMOR/);
  assert.match(REXONANCE_PROFILE_TEXT, /デウスシフト・レクソナンスパーク/);
});

test("all supplied Rexonance and linked-armament assets are present and mapped", () => {
  for (const asset of assets) {
    assert.ok(statSync(new URL(`../public/${asset}`, import.meta.url)).size > 50_000, asset);
    assert.match(riderPage, new RegExp(asset.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
  for (const label of [
    "レルムスレイヤー・マークⅥ",
    "レルムスレイヤー・マークXIV",
    "アクシスレイカー・マークⅦ　アークスモード",
    "アクシスレイカー・マークⅦ　ランチャーモード",
    "ユナイトエッジ　ランサーモード",
    "ユナイトエッジ・マークⅡ＆Ⅲ　ソードモード",
    "ユナイトエッジ・マークⅡ＆Ⅲ　ランサーモード",
    "テルサークセイバー",
  ]) {
    assert.ok(riderPage.includes(label), label);
  }
});

test("ユナイトエッジ・マークⅡ＆Ⅲ sword and lancer modes follow ユナイトエッジ, with no EN label", () => {
  const order = [
    "weapon-unite-edge-lancer.jpeg",
    "weapon-unite-edge-mk2-3-sword.png",
    "weapon-unite-edge-mk2-3-lancer.png",
    "weapon-telsark-saber.jpeg",
  ].map((asset) => riderPage.indexOf(asset));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.ok(order.every((index) => index > 0));
  for (const [asset, name] of [
    ["weapon-unite-edge-mk2-3-sword.png", "ユナイトエッジ・マークⅡ＆Ⅲ　ソードモード"],
    ["weapon-unite-edge-mk2-3-lancer.png", "ユナイトエッジ・マークⅡ＆Ⅲ　ランサーモード"],
  ]) {
    const entry = riderPage.match(new RegExp(`\\{[^{}]*${asset.replace(".", "\\.")}[^{}]*\\}`, "u"))?.[0] ?? "";
    assert.ok(entry.includes(`name: "${name}"`), name);
    assert.doesNotMatch(entry, /label:/);
  }
  assert.match(riderPage, /weapon-unite-edge-lancer\.jpeg[\s\S]*?label: "UNITE EDGE \/ LANCER MODE",\s*wide: true/);
});

test("the テルサークセイバー entry is the eighth and last, carries no EN label, and the gallery renders a label only when given", () => {
  const saber = riderPage.match(/\{[^{}]*weapon-telsark-saber\.jpeg[^{}]*\}/u)?.[0] ?? "";
  assert.match(saber, /name: "テルサークセイバー"/);
  assert.match(saber, /strip: true/);
  assert.doesNotMatch(saber, /label:/);
  assert.ok(
    riderPage.indexOf("weapon-unite-edge-mk2-3-lancer.png") < riderPage.indexOf("weapon-telsark-saber.jpeg"),
    "the saber follows the seven others",
  );
  for (const source of [riderPage, pickup]) {
    assert.match(source, /label\?: string/);
  }
  assert.match(pickup, /weapon\.label \? <small>\{weapon\.label\}<\/small> : null/);
  assert.match(styles, /\.rexonance-weapon-grid figure\.is-strip > div \{[^}]*aspect-ratio: 2172 \/ 457/);
});

test("Eight Riders uses the supplied Rexonance portrait for Saga", () => {
  for (const source of [worldHome, reconstructedHome]) {
    assert.match(
      source,
      /id: "saga"[\s\S]*?img: "\/rider-saga-rexonance-thumbnail-20260827\.jpeg"/,
    );
  }
  const asset = new URL("../public/rider-saga-rexonance-thumbnail-20260827.jpeg", import.meta.url);
  const bytes = readFileSync(asset);
  assert.equal(bytes[0], 0xff);
  assert.equal(bytes[1], 0xd8);
  assert.ok(statSync(asset).size < 200_000, "Saga thumbnail should remain below 200 KB");
});

test("Rexonance opens through an isolated cyan-pink spiral gate", () => {
  assert.match(pickup, /const isRexonance = rider\.theme === "rexonance"/);
  assert.match(pickup, /setGateActive\(true\)/);
  assert.match(pickup, /gatePending\.current = true/);
  assert.match(pickup, /new window\.Image\(\)/);
  assert.match(pickup, /preload\.decode\?\.\(\)/);
  assert.match(
    pickup,
    /window\.setTimeout\(\s*finishGate,\s*reducedMotion \? 180 : economy \? gate\.calmCap : gate\.cap,?\s*\)/,
  );
  assert.match(gateSpec, /rexonance: \{\s*life: "rexonanceGateLife",\s*cap: 1400,/);
  assert.match(gateArt, /event\.animationName !== life/);
  assert.match(pickup, /life=\{gate\.life\}/);
  assert.match(pickup, /createPortal\(/);
  assert.match(pickup, /if \(gatePending\.current\) return/);
  assert.match(pickup, /aria-busy=\{gateActive\}/);
  // Owner (2026-10-21): the closed record's figure no longer preloads the 382 KB file at high priority against the hero; the gate's warm-up fetches it on open.
  assert.doesNotMatch(pickup, /fetchPriority=\{isRexonance \? "high" : "auto"\}/);
  assert.doesNotMatch(pickup, /loading=\{isRexonance \? "eager" : "lazy"\}/);
  assert.match(pickup, /preload\.fetchPriority = "high"/);
  assert.match(gateArt, /rexonance-gate-spiral is-cyan/);
  assert.match(gateArt, /rexonance-gate-spiral is-pink/);
  assert.match(gateArt, /rexonance-gate-stars/);
  assert.match(gateArt, /rexonance-gate-prism/);
  assert.match(gateArt, /rexonance-gate-horizon/);
  assert.match(pickup, /className="rexonance-weapon-gallery"/);
  assert.match(styles, /\.is-rexonance-pickup/);
  assert.match(styles, /\.is-rexonance-dialog/);
  assert.match(styles, /\.rexonance-weapon-grid/);
  assert.match(styles, /@keyframes rexonanceStarConverge/);
  assert.match(styles, /@keyframes rexonancePrismConverge/);
  assert.match(styles, /@keyframes rexonanceHorizonCyan/);
  assert.match(styles, /@keyframes rexonancePortraitFloat/);
  assert.match(styles, /@media \(max-width: 700px\)/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)/);
});

test("Rexonance pickup title keeps the requested two-line Japanese break and remains responsive", () => {
  for (const source of [pickup, reconstructedPickup]) {
    assert.match(
      source,
      /isRexonance \? \([\s\S]*?<span>\{riderPrefix\}<\/span>[\s\S]*?<b>\{formName\}<\/b>/,
    );
    assert.match(source, /<DisplayName value=\{record\.name\} \/>/);
  }
  assert.match(styles, /\.is-rexonance-dialog \.form-pickup-heading h2 span,[\s\S]*?display: block/);
  assert.match(styles, /\.is-rexonance-dialog \.form-pickup-heading h2 b \{[\s\S]*?white-space: normal[\s\S]*?overflow-wrap: anywhere/);
  assert.match(styles, /\.is-rexonance-pickup \.form-pickup-copy h2 b \{[\s\S]*?white-space: normal[\s\S]*?overflow-wrap: anywhere/);
});

test("generated and reconstructable source retain the Rexonance feature markers", () => {
  for (const source of [reconstructedRider, reconstructedPickup]) {
    assert.match(source, /rexonance/i);
  }
  assert.match(reconstructedRider, /rider-rexonance-saga-pickup-20260922\.webp/);
  assert.match(reconstructedPickup, /<FormGate\b/);
});
