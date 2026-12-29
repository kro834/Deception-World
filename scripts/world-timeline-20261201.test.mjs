import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { WORLD_EPISODE_NOTES } from "../src/components/world/world-annex-data.ts";
import { privateTestSource } from "./helpers/private-test-source.mjs";

const ep5 = WORLD_EPISODE_NOTES.find(({ no }) => no === "05");

test("EP5 records Bell's end in the red sea without dating the replacement", () => {
  const signal = ep5.synopsis[5];
  assert.match(signal, /ベルは、皆から離れた水辺で液状化して爆散し、偽物としての生を終えた/);
  assert.doesNotMatch(ep5.synopsis.join(""), /本物のベルは|いつから偽物/);
});

test("EP5's December 1 log record stops before the UK fight", () => {
  const [aftermath, fable, ciel, collar, sink, door] = ep5.synopsis.slice(12, 18);
  assert.equal(ep5.synopsis.length, 27);
  assert.match(aftermath, /千桐.*華火はハイクに.*真守.*凍傷.*ローアに命を救われた/);
  assert.match(fable, /宇宙由来の物質を捕食する生命体.*インバース.*マキャベルとの融合は解け.*ジェームズの傷を再び消した/);
  assert.match(ciel, /本来の“犬”としての人格、シエル.*悠真はその手を払い.*『“犬”は“犬”でしか倒せない』/);
  assert.match(collar, /真守の凍傷も.*親機.*子機.*ヴァルグの圧は防げず/);
  assert.match(sink, /白いシルクハット.*サーガドライバーとクリスタルコア.*底へ沈んでいく.*レジェンズエッジの柄.*エクスサーガドライバーの最終調整/);
  assert.match(door, /CODE英国支部.*反管理権限の扉.*五人に、英国支部へ向かうよう促した.*蓋を押さえ続けていた。$/);
  assert.equal(ep5.synopsis[17], door);
  // The log ends before anyone crosses the door or fights at the UK branch.
  assert.doesNotMatch(ep5.synopsis.slice(12, 18).join(""), /英国支部に到着|ヴァルグを倒|変身を果たし|カスタメアカプセムが完成/);
});

// The owner-supplied LINE export (saved 2026/12/01 12:26) is only needed for this optional check.
const source = privateTestSource("WORLD_TIMELINE_20261201_SOURCE");
test("the December 1 continuation matches the supplied export", { skip: source.skip }, () => {
  const lines = readFileSync(source.path, "utf8").split(/\r?\n/);
  assert.ok(lines.length >= 15458);
  for (const [line, pattern] of [
    [13762, /ベルは.*液状化して爆散し、偽物らしい人生を終えた/],
    [14748, /気絶したらしい/],
    [14856, /ダークエネルギーなど宇宙由来の物質を捕食する生命体/],
    [14941, /パチン、と乾いた小さな音/],
    [14987, /おはよぉぉぉぉ/],
    [15168, /トークルーム名を「“ 仮面の奪い合い ”/],
    [15305, /一丁上がりだ/],
    [15376, /偽りのベル.*レジェンズエッジ/],
    [15387, /ジジッ/],
    [15412, /東風谷慶弥の五人/],
    [15427, /おっかえりぃ/],
  ]) assert.match(lines[line - 1], pattern, String(line));
  assert.ok(lines.slice(14954, 15166).join("\n").includes("“犬”は“犬”でしか倒せない"));
  assert.ok(lines.slice(15458).every((line) => !line.trim() || line.trim() === '"'));
});
