import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  EX_SAGA_COMPATIBLE_CORES,
  EX_SAGA_DRIVER_RELEASE,
  EX_SAGA_DRIVER_STATES,
  EX_SAGA_RESEARCH_QUOTES,
  EX_SAGA_SYSTEM_CARD,
} from "../src/components/ex-saga-driver/ex-saga-driver-data.ts";
import { WORLD_EPISODE_NOTES } from "../src/components/world/world-annex-data.ts";
import { VARG_FACTS, VARG_SECTIONS } from "../src/components/world/varg-data.ts";
import { privateTestSource } from "./helpers/private-test-source.mjs";

const read = (relPath) => readFileSync(new URL(`../${relPath}`, import.meta.url), "utf8");

const ep5 = WORLD_EPISODE_NOTES.find(({ no }) => no === "05");
const ep6 = WORLD_EPISODE_NOTES.find(({ no }) => no === "06");

test("2026-12-06 EP5 second half: Stonehenge 5-rider defence without Lucien, Masterpiece satiety (亡界/滅界), and Dead's Laboratory Ex-Saga Driver boot", () => {
  assert.ok(ep5, "EP5 note must exist");
  const tail = ep5.synopsis.slice(18).join("\n");
  const ep5Full = [ep5.stage, ...ep5.synopsis].join("\n");
  assert.ok(tail.length > 0, "EP5 has post-December-1-log canon paragraphs");

  // 1. Stonehenge 5-rider anti-authority co-op & Lucien's absence.
  assert.match(ep5Full, /ストーンヘンジ/);
  assert.match(tail, /ジェームズ/);
  assert.match(tail, /フィジカムインパクト/);
  assert.match(tail, /フィジカムトランスフォーム/);
  assert.match(tail, /真守|アルゲノム/);
  assert.match(tail, /ハッキングゲーマー/);
  assert.match(tail, /ステージセレクト/);
  assert.match(tail, /千桐/);
  assert.match(tail, /犭フォーム|犭（けものへん）フォーム/);
  assert.match(tail, /華火/);
  assert.match(tail, /刂フォーム|刂（りっとう）フォーム/);
  assert.match(tail, /慶弥/);
  assert.match(tail, /完全神化/);
  assert.match(tail, /反管理権限/);

  // 2. Varg severs his right arm to escape restraint, consumes Earth's Masterpiece,
  //    lifts the warmth reality-alteration (earth freeze), manifests 亡界 & 滅界,
  //    and corners all five at zero-range (2026-12-07 continuation L18258–18758).
  assert.match(tail, /マスターピース/);
  assert.match(tail, /満腹/);
  assert.match(tail, /保温の現実改変を解除/);
  assert.match(tail, /亡界/);
  assert.match(tail, /滅界/);
  assert.match(tail, /コレクトゲーマー/);
  assert.match(tail, /高速化/);
  assert.match(tail, /白い虚無の断絶帯/);
  assert.match(tail, /原圧\(699\)/);
  assert.match(tail, /華火を受け止めたのは、千桐.*華火の呼びかけ.*灬フォーム/);
  assert.match(tail, /約三日で地球が凍りつく/);
  assert.match(tail, /フィジカムウイング/);
  assert.match(tail, /レムウイング/);
  assert.match(tail, /原圧\(598\)/);
  assert.match(tail, /偏心収束/);
  assert.match(tail, /五条の白い虚無の切断線/);

  // 3. Dead's Laboratory: Haiku joins, Yuma & Ciel reconcile, green flame "再定義"
  //    saves Fable, pure-End ignition misfires at 0.00, external Vinculum is rejected,
  //    i-2 / KHAOS DeuX / KOSMOS DeuX / 《拒絶》 / SA-GA OS 5.5 are integrated,
  //    and real Bell's keepsake ステラコア + dual internal ヴィンクルム birth レクソナンスコア
  //    and 仮面ライダーレクソナンスサーガ breaking through dimensional bulkheads (L18759–19068).
  assert.match(ep5Full, /死者の研究室/);
  assert.match(tail, /ハイク/);
  assert.match(tail, /悠真[\s\S]*シエル|シエル[\s\S]*悠真/);
  assert.match(tail, /和解|共に生き|ともに生き|引き受け|重な/);
  assert.match(tail, /緑の炎/);
  assert.match(tail, /再定義/);
  assert.match(tail, /フェイブル/);
  assert.match(tail, /『?レジェンズエッジ』?(?:の柄)?/);
  assert.match(tail, /エクスサーガドライバー/);
  assert.match(tail, /0\.00/);
  assert.match(tail, /ヴィンクルム/);
  assert.match(tail, /i-2/);
  assert.match(tail, /二角形構造/);
  assert.match(tail, /KHAOS DeuX/);
  assert.match(tail, /KOSMOS DeuX/);
  assert.match(tail, /SA-GA OS 5\.5/);
  assert.match(tail, /ステラコア/);
  assert.match(tail, /レクソナンスコア/);
  assert.match(tail, /仮面ライダーレクソナンスサーガ/);
  assert.match(tail, /次元隔壁/);

  // 4. Superseded 2026-12-01 draft claims and superseded misstatements stay out.
  assert.doesNotMatch(
    tail,
    /オーバーゼッツ\s*カスタメア|カスタメアカプセムを開発班から受け取り|カスタメアカプセムを受け取りながら|リュシアン.*(?:防衛戦に加わ|サイファーでヴァルグ|まとめて仕留め|『TRACE』)|ヴァルグただ一人を.*深層心理へ引きずり込|魂ごと消えるため、どこへも戻れない|明晰夢操作を覚え|赤い星雲が現実改変を伴って地表へ降下/,
  );
});

test("2026-12-12 EP6 continues from the laboratory and ends with the three replies before EP7", () => {
  assert.ok(ep6, "EP6 note must exist");
  const story = ep6.synopsis.join("\n");

  assert.match(
    story,
    /満腹(?:の|へ至った|に達した|となった|状態の|である)?ヴァルグ|マスターピース[\s\S]{0,60}満腹[\s\S]{0,60}ヴァルグ|満腹[\s\S]{0,40}ヴァルグ/,
  );
  assert.match(story, /亡界/);
  assert.match(story, /滅界/);
  assert.match(story, /反管理権限/);
  const laboratory = ep5.synopsis.slice(18).join("\n");
  assert.match(laboratory, /受け口/);
  assert.match(laboratory, /『?レジェンズエッジ』?の柄/);
  assert.match(story, /ステラコア/);
  assert.match(story, /レクソナンスコア/);
  assert.match(story, /次元隔壁/);
  assert.match(story, /満腹のヴァルグ[\s\S]*遡及終焉[\s\S]*供給大動脈を断ち[\s\S]*界外へ退いた/);
  assert.match(ep6.synopsis.at(-1), /華火.*慶弥.*千桐.*悠真/);

  assert.doesNotMatch(
    story,
    /空腹のヴァルグ|腹を空かせたヴァルグ|空腹のまま|腹を満たすため|ヴァルグの腹は完全に満たされた|覚えたばかりの明晰夢|夢世界でフェイブルから感じ取った|フェイブルが生前に|赤い星雲が降下/,
  );
  assert.doesNotMatch(story, /ラグナロク|RAGNAROK|マックス|ウルトラ|アルケオン/);

  // Cross-check with Varg dossier facts.
  const vargFacts = Object.fromEntries(VARG_FACTS.map(({ dt, dd }) => [dt, dd]));
  assert.equal(vargFacts["特異性"], "原圧、滅界、亡界");
  assert.match(
    VARG_SECTIONS.find((s) => s.no === "18")?.body.join("") ?? "",
    /『マスターピース』を捕食して満腹に達したヴァルグには、『亡界』と『滅界』が顕現する/,
  );
});

test("2026-12-06 ex-saga-driver-data.ts: synchronized with Dead's Laboratory origin and 4-part lineage", () => {
  const essay = EX_SAGA_DRIVER_RELEASE.essayParagraphs.join("\n");
  assert.match(essay, /内なる海『死者の研究室』/);
  assert.match(essay, /月城悠真とシエル.*和解/);
  assert.match(essay, /緑の炎『再定義』/);
  assert.match(essay, /フェイブルとハイク/);
  assert.match(essay, /『レジェンズエッジ』の柄/);
  assert.match(essay, /ローア.*『受け口』/);
  assert.match(essay, /『ステラコア』/);
  assert.match(essay, /内なる二重の『ヴィンクルム』/);
  assert.match(essay, /『レクソナンスコア』/);
  assert.match(essay, /神格チップ/);
  assert.doesNotMatch(essay, /夢の研究室にてフェイブルが設計を完了し/);

  const baseHotspots = EX_SAGA_DRIVER_STATES.base.hotspots.map((h) => h.description).join("\n");
  assert.match(baseHotspots, /レジェンズエッジ/);
  assert.match(baseHotspots, /ヴィンクルム/);
  assert.match(baseHotspots, /受け口/);

  const dualExHotspots = EX_SAGA_DRIVER_STATES["dual-ex"].hotspots
    .map((h) => h.description)
    .join("\n");
  assert.doesNotMatch(dualExHotspots, /敵性体単独引き込み/);

  const fableQuote = EX_SAGA_RESEARCH_QUOTES.find((q) => q.id === "fable-quote");
  assert.ok(fableQuote, "fable-quote exists");
  assert.match(fableQuote.quote, /緑の炎/);
  assert.match(fableQuote.quote, /死者の研究室/);
  assert.match(fableQuote.role, /Dead's Laboratory/);
  assert.doesNotMatch(fableQuote.role, /Dream Research Laboratory/);

  const core01 = EX_SAGA_COMPATIBLE_CORES.find((c) => c.code === "CORE-01");
  const core07 = EX_SAGA_COMPATIBLE_CORES.find((c) => c.code === "CORE-07");
  assert.match(
    core01?.summary ?? "",
    /死者の研究室[\s\S]*レジェンズエッジの柄[\s\S]*受け口[\s\S]*ステラコア[\s\S]*ヴィンクルム[\s\S]*神格チップ/,
  );
  assert.match(core07?.summary ?? "", /レジェンズエッジの柄とローアの『受け口』/);

  const audit01 = EX_SAGA_SYSTEM_CARD.redTeamCases.find((c) => c.code === "Audit 01");
  assert.ok(audit01, "Audit 01 exists");
  assert.match(audit01.result, /内なる海への緊急退避/);
  assert.doesNotMatch(audit01.result, /敵性個体のみの深層引き込み/);
});

test("2026-12-06 hygiene guard: forbidden terms and full-width spaces stay out of synchronized files", () => {
  const FORBIDDEN_PATTERNS = [
    ["冤罪", /冤罪/u],
    ["full-width space (\\u3000)", /\u3000/u],
    ["EXCONVERT", /EXCONVERT/u],
    ["GODSIDE", /GODSIDE/u],
    ["FAR UP!", /FAR UP[!！]?/u],
  ];

  for (const targetFile of [
    "src/components/world/world-annex-data.ts",
    "src/components/ex-saga-driver/ex-saga-driver-data.ts",
    "src/components/world/varg-data.ts",
  ]) {
    const raw = read(targetFile);
    for (const [label, pattern] of FORBIDDEN_PATTERNS) {
      assert.doesNotMatch(raw, pattern, `${targetFile} must not contain ${label}`);
    }
  }

  const allEpisodeText = WORLD_EPISODE_NOTES.flatMap((ep) => [
    ep.title,
    ep.stage,
    ...ep.synopsis,
    ...ep.lines.flatMap((l) => [l.text, l.by]),
  ]).join("\n");
  for (const [label, pattern] of FORBIDDEN_PATTERNS) {
    assert.doesNotMatch(allEpisodeText, pattern, `WORLD_EPISODE_NOTES must not contain ${label}`);
  }
  assert.doesNotMatch(allEpisodeText, /霊符・夢想封印/);
});

// Optional physical-line check against the owner-supplied 2026-12-07 LINE export (19,068 lines).
const dec7Source = privateTestSource("WORLD_TIMELINE_20261207_SOURCE");
test("2026-12-07 EP5 continuation matches the supplied LINE export through L19068", { skip: dec7Source.skip }, () => {
  const lines = readFileSync(dec7Source.path, "utf8").split(/\r?\n/);
  assert.ok(lines.length >= 19068);
  for (const [line, pattern] of [
    [18344, /『亡界』を奪い取った反動/],
    [18496, /真っ白な虚無の断絶帯/],
    [18505, /【 原圧\(699\) 】/],
    [18538, /へんしんかえて、灬に/],
    [18622, /オーバーゼッツ フィジカムウイング/],
    [18698, /【 原圧\(598\) \(偏心収束\) 】/],
    [18756, /五条の白い虚無の切断線/],
    [18771, /止めろ、月城/],
    [18839, /『i-2』/],
    [18861, /『KHAOS DeuX』/],
    [18863, /『KOSMOS DeuX』/],
    [18921, /『SA-GA OS 5\.5』/],
    [18967, /『ステラコア』/],
    [19019, /『レクソナンスコア』/],
    [19064, /行ってくる。───俺が、アイツを止める/],
    [19066, /仮面ライダーレクソナンスサーガ/],
  ]) {
    assert.match(lines[line - 1], pattern, `L${line}`);
  }
});

// Optional physical-line check against the owner-supplied 2026-12-06 LINE export (18,256 lines).
const dec6Source = privateTestSource("WORLD_TIMELINE_20261206_SOURCE");
test("2026-12-06 EP5 continuation matches the supplied LINE export through L18256", { skip: dec6Source.skip }, () => {
  const lines = readFileSync(dec6Source.path, "utf8").split(/\r?\n/);
  assert.ok(lines.length >= 18256);
  for (const [line, pattern] of [
    [15475, /ペルソナ5ガシャット/],
    [15585, /これは、俺自身の悪夢だ/],
    [15821, /CODEイギリス支部/],
    [15873, /カスタメアカプセム.*最終定着完了/],
    [16041, /オーバーゼッツ フィジカムインパクト/],
    [16407, /【ステージセレクト！】/],
    [16645, /オーバーゼッツ フィジカムトランスフォーム/],
    [17674, /自らの右腕を肩口から文字通り引き千切って/],
    [17676, /イサクのマスターピース/],
    [17711, /保温の現実改変/],
    [17748, /悠真の掌をぎゅっと力強く握り返した/],
    [17826, /緑の炎/],
    [17896, /再定義/],
    [18045, /【 亡界 】/],
    [18089, /【 滅界 】/],
    [18142, /0\.00/],
    [18207, /ヴィンクルム/],
    [18243, /再度リベレーターを力強く操作した/],
    [18253, /サーガが来るのを待つ/],
  ]) {
    assert.match(lines[line - 1], pattern, `L${line}`);
  }
});
