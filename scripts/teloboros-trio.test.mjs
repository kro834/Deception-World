// レルム and サイファー can take the form too (owner, 2026-12-04). What must stay
// true of that addition: the owner's sentence word for word and nowhere in
// the record, the two riders' own pictures (lazy, never an entry asset), one
// block on the page that is not a chapter and carries nothing of the page's
// record, and the same card on each of the two files.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { TELOBOROS_SAGA_ENTER_ASSETS } from "../src/lib/asset-loader.ts";
import { SPECIAL_SITE_SECTIONS } from "../src/lib/special-site-sections.ts";
import {
  TELOBOROS_TRIO,
  TELOBOROS_TRIO_ID,
  TELOBOROS_TRIO_LINE,
  TELOBOROS_TRIO_SIZE,
} from "../src/lib/teloboros-artwork.ts";
import { TELOBOROS_OWNER_TEXT } from "../src/components/teloboros-saga/teloboros-record-text.ts";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const block = read("src/components/teloboros-saga/teloboros-trio.tsx");
const page = read("src/components/teloboros-saga/teloboros-saga.tsx");
const riderPage = read("src/components/world/rider-page.tsx");

test("the owner's sentence is used word for word, from one place, and is not in the record", () => {
  assert.equal(TELOBOROS_TRIO_LINE, "レルムとサイファーもエスクエーサーになれる。");
  for (const [name, source] of [["block", block], ["rider page", riderPage]]) {
    assert.match(source, /TELOBOROS_TRIO_LINE/, name);
    assert.ok(!source.includes(TELOBOROS_TRIO_LINE), `${name}: the sentence is read, not retyped`);
  }
  assert.ok(!TELOBOROS_OWNER_TEXT.includes(TELOBOROS_TRIO_LINE));
});

test("the two riders keep their existing names and their own pictures, which are never entry assets", () => {
  assert.deepEqual(
    TELOBOROS_TRIO.map(({ id, name, to }) => [id, name, to]),
    [
      ["realm", "仮面ライダーレルム", "/riders/realm"],
      ["cipher", "仮面ライダーサイファー", "/riders/cipher"],
    ],
  );
  assert.deepEqual(TELOBOROS_TRIO_SIZE, { width: 1024, height: 1536 });
  const deliveries = read("scripts/teloboros-deliveries.mjs");
  const dossierImages = read("src/lib/dossier-images.ts");
  const route = read("src/routes/rexonance-saga-s-quasar.tsx");
  for (const rider of TELOBOROS_TRIO) {
    const small = rider.portrait.replace(/\.webp$/, "-640.webp");
    assert.equal(rider.srcSet, `${small} 640w, ${rider.portrait} 1024w`);
    for (const file of [rider.portrait, small]) {
      assert.ok(existsSync(new URL(`../public${file}`, import.meta.url)), file);
      assert.ok(deliveries.includes(`"${file}"`), `${file} is a listed delivery`);
      assert.ok(!TELOBOROS_SAGA_ENTER_ASSETS.includes(file), `${file} is not an entry asset`);
    }
    assert.ok(!dossierImages.includes(`${rider.id}-s-quasar`), "not a dossier image source");
  }
  assert.doesNotMatch(route, /TELOBOROS_TRIO|s-quasar\.webp/, "the route preloads neither picture");
  assert.equal((block.match(/loading="lazy"/g) ?? []).length, 1);
});

test("the block follows 形態段階, is not a chapter, and carries nothing of the page's record", () => {
  const order = ["<TeloborosForms", "<TeloborosTrio", "<TeloborosSpecs"].map((marker) => page.indexOf(marker));
  assert.ok(order.every((index, at) => index >= 0 && (at === 0 || index > order[at - 1])));
  assert.equal(SPECIAL_SITE_SECTIONS.teloboros.length, 7);
  assert.ok(SPECIAL_SITE_SECTIONS.teloboros.every(([id]) => id !== TELOBOROS_TRIO_ID));
  assert.match(block, /<section className="tb-trio" id=\{TELOBOROS_TRIO_ID\} aria-labelledby="tb-trio-line">/);
  // The bar keeps the forms chapter circled through the block (it circled none).
  assert.match(page, /const CHAPTER_THROUGH: Partial<Record<string, string>> = \{ "#forms": TELOBOROS_TRIO_ID \};/);
  assert.match(page, /<a href=\{href\} key=\{href\} data-local-nav-through=\{CHAPTER_THROUGH\[href\]\}>\{label\}<\/a>/);
  // No picker, readout, table, finisher, bit or record text in the block.
  assert.doesNotMatch(block, /teloboros-record|TELOBOROS_FORMS|TELOBOROS_SPEC|sprint|bit\.webp|aria-pressed|role="tab"/);
  // And the two riders are in none of the page's own instruments.
  for (const file of ["teloboros-forms", "teloboros-assembly", "teloboros-assembly-engine", "teloboros-archive", "teloboros-finishers", "teloboros-record"]) {
    const source = read(`src/components/teloboros-saga/${file}.${file === "teloboros-assembly-engine" || file === "teloboros-record" ? "ts" : "tsx"}`);
    assert.doesNotMatch(source, /TELOBOROS_TRIO/, file);
  }
});

test("each of the two files carries the same card, leading to the block; サイファー\u3000ラグナロク's record is as it was", () => {
  assert.match(riderPage, /const sQuasar = TELOBOROS_TRIO\.find\(\(entry\) => entry\.id === rider\.id\);/);
  assert.equal((riderPage.match(/<SQuasarCard entry=\{sQuasar\} \/>/g) ?? []).length, 2);
  const card = riderPage.slice(riderPage.indexOf("function SQuasarCard"), riderPage.indexOf("export function RiderPage"));
  assert.match(card, /<DisplayName value="エスクエーサー" \/>/);
  assert.doesNotMatch(card, /仮面ライダー/, "the card's title is the form's name alone");
  assert.match(card, /to="\/rexonance-saga-s-quasar"\s+hash=\{TELOBOROS_TRIO_ID\}\s+assets=\{TELOBOROS_SAGA_ENTER_ASSETS\}/);
  assert.match(card, /<span>特設サイトへ<\/span>/);
  assert.match(card, /loading="lazy"/);
  // Since d435cde9 (the owner's record of 2026-12-04) サイファー\u3000ラグナロク is a form
  // record, no longer a sealed card. It names the same driver; the card names neither.
  assert.match(riderPage, /system: "エクスサーガドライバー × ラグナロクコア",\s+name: "サイファー\u3000ラグナロク",\s+pill: "ラグナロク",/);
  assert.doesNotMatch(card, /ラグナロク|エクスサーガドライバー/);
});

test("rider special-site links start with the visible label and identify their destination", () => {
  const links = [...riderPage.matchAll(/<GuardedLink\b[^>]*className="rider-special-site-link"[^>]*>[^]*?<\/GuardedLink>/g)];
  assert.equal(links.length, 2);
  const [shared, individual] = links.map(([link]) => link);
  assert.match(shared, /aria-label="特設サイトへ：レルムとサイファーのエスクエーサー"/);
  assert.match(shared, /<span>特設サイトへ<\/span>/);
  assert.ok(individual.includes('aria-label={`${rider.special.label}：仮面ライダー${rider.special.name}`}'));
  assert.ok(individual.includes("<span>{rider.special.label}</span>"));
});

test("search: the two riders are keywords of the page, and only keywords", () => {
  const search = read("src/components/search/search-data.ts");
  const entry = search.slice(search.indexOf('id: "teloboros-saga"'), search.indexOf('id: "meta-unitas-comparison"'));
  const keywords = entry.slice(entry.indexOf("keywords: ["), entry.indexOf("aliases:"));
  for (const name of ["レルム", "サイファー"]) {
    assert.ok(keywords.includes(`"${name}"`), name);
    assert.ok(!entry.slice(entry.indexOf("aliases:")).includes(name), `${name} is not an alias`);
  }
});
