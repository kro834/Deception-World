import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { WORLD_EPISODE_NOTES } from "../src/components/world/world-annex-data.ts";

const ep7 = WORLD_EPISODE_NOTES.find(({ no }) => no === "07");
const ep8 = WORLD_EPISODE_NOTES.find(({ no }) => no === "08-1");

test("RAGNAROK continues from the offered hand through the first OUT VERSE", () => {
  const scenes = ep7.synopsis.slice(21, 28);
  assert.match(scenes[0], /右手.*ためら.*協力を申し出た/);
  assert.match(scenes[1], /手を握り返した.*グラウとヴェルム.*古い結晶.*旧潮見会館.*南極/);
  assert.match(scenes[2], /カロン.*背中をリュシアンに任せ.*空の紙袋.*ソネット/);
  assert.match(scenes[3], /エデン.*イデア.*右手.*五人分の靴.*『拒絶』を裏返した.*夢へ踏み込んだ/);
  assert.match(scenes[4], /ギラファ.*エデンを蹴り倒し.*エクスサーガドライバー.*ラグナロクコア/);
  assert.match(scenes[5], /インバース.*サイファー ラグナロク.*夢へ戻った.*シーダとクイン/);
  assert.match(scenes[6], /OUT VERSE.*死者を一人.*終わり.*ギラファの加速.*ソネット.*退く/);
});

test("the unnumbered EDEN flashback and the returning officer precede Serenade", () => {
  const scenes = ep7.synopsis.slice(28);
  assert.equal(scenes.length, 12);
  assert.match(scenes[0], /^『開扉』.*EDEN.*数分前に遡る.*マキャベル.*イデアが命を落とした.*扉の枠/);
  assert.match(scenes[1], /黒い扉.*白い研究室.*フェイブルとハイク.*ユナイトエッジ・マークⅣ.*白い魚/);
  assert.match(scenes[2], /青年がベルトを拾った.*碧栄.*追跡部隊.*十六人全員/);
  assert.match(scenes[3], /久我.*杣.*二人きりにしない.*シエル.*死んで逃げない/);
  assert.match(scenes[4], /ロザ.*欠けた結晶.*台帳/);
  assert.match(scenes[5], /久我.*周波数.*荷札.*ソネット.*ロザ.*印.*しまった/);
  assert.match(scenes[6], /ソネット.*グラウとヴェルム.*二度.*エウレル.*シエル/);
  assert.match(scenes[7], /十五人足りない.*誰が帰るかは選べない.*ブラックサイト.*裏口/);
  assert.match(scenes[8], /ソネット.*予熱.*青年.*大空洞.*黒い剣/);
  assert.match(scenes[9], /第四の“犬”エウレル.*五代目ゼウス.*自ら棺に留まった.*外へ出たい/);
  assert.match(scenes[10], /メタ・ウニタスサーガ・ウルトラ.*引き離した.*ラグナロク.*退路/);
  assert.match(scenes[11], /シエル.*ヴィンクルムサーガ二百体.*エウレル.*インバース.*魂だけ.*一歩/);
});

test("EP8-1 records the first independent cut and the four seconds on the backup radio", () => {
  assert.equal(WORLD_EPISODE_NOTES[WORLD_EPISODE_NOTES.indexOf(ep7) + 1], ep8);
  assert.equal(ep8.title, "呪詛 Serenade");
  assert.equal(ep8.stage, "南極の地下要塞・光の間・夢の研究室");
  assert.equal(ep8.lines.length, 0);
  const [zeus, design, blade, radio, memory] = ep8.synopsis;
  assert.match(zeus, /シエル.*歩ける.*第一位の席.*まだ決められない.*碧栄の十五人/);
  assert.match(design, /ソネット.*境界変換継手.*魂の擦れる音.*死蝋.*消さず/);
  assert.match(blade, /主電源.*ロザ.*量産一号機.*プライムコア.*ヴィンクルム.*変身もせず.*誰の魂も削らず/);
  assert.match(radio, /荷札.*四秒間.*田代班長.*最後尾.*久我.*自分の名前/);
  assert.match(memory, /シエル.*エレーヌとニナ.*昼が戻ったら.*光の間/);
});

test("EP8-1 distinguishes a connection from a return and leaves both worlds' fate open", () => {
  const [rex, signal, worlds, time, opus, watch] = ep8.synopsis.slice(5);
  assert.match(rex, /レックス・ロワ.*第一の“犬”.*アルケオン.*初めから同じ存在.*リームー.*報告/);
  assert.match(signal, /夢の研究室.*新たに帰ってきた者はいない.*死者の側.*ヴィンクルム.*相手が誰かはまだ分からない/);
  assert.match(worlds, /イサク.*事前承認.*署名.*もう一方の地球.*同時に消えるかは分からない/);
  assert.match(time, /アルケオン.*蓄え.*世界と群れ.*悠真とシエル/);
  assert.match(opus, /次に失敗すれば.*六詠.*脚本制.*ウロボロス.*ローア.*死亡確定台帳/);
  assert.match(watch, /レジャス.*オパスの代理管理権.*境界・帰還監査役.*ロザと青年.*十四人.*十五人はまだ帰ってこない/);
});

const sourcePath = process.env.WORLD_TIMELINE_20270102_SOURCE;
test("the January 2 export preserves the handoff, title changes and final audit", { skip: !sourcePath }, () => {
  const lines = readFileSync(sourcePath, "utf8").trimEnd().split(/\r?\n/);
  assert.equal(lines.length, 27586);
  // Keep diagnostics to physical line numbers, including when the wrong export is supplied.
  for (const [line, pattern] of [
    [21226, /𝐸𝑃𝟕「𝓡𝓐𝓖𝓝𝓐𝓡𝓞𝓚」/],
    [23796, /俺の責任.*手を貸させてもらう/],
    [23806, /リュシアンの手を握り返す/],
    [23817, /グラウとヴェルム.*故郷.*魂/],
    [23842, /旧潮見会館.*南極の吹雪/],
    [23972, /悠真の夢.*マキャベルゴアナイトメア.*五人/],
    [24017, /反管理権限.*拒絶.*裏返した/],
    [24349, /ラグナロクコア.*リュシアン/],
    [24390, /仮面ライダーサイファー\s+ラグナロク/],
    [24658, /クインの変身.*変身を強制解除されたシーダ/],
    [24711, /一つの魂.*生前の肉体/],
    [24715, /OUT VERSE/],
    [24812, /開花.*𝓡𝓐𝓖𝓝𝓐𝓡𝓞𝓚/],
    [24813, /開扉.*𝓔𝓓𝓔𝓝/],
    [24820, /数分前.*遡る/],
    [24885, /エデン.*回し蹴り.*絶命/],
    [24904, /マキャベル.*手首.*掴み上げた/],
    [24942, /黒い扉.*白い研究室/],
    [25036, /ユナイトエッジ・マークⅣ/],
    [25082, /サイファードライバー.*拾い上げる/],
    [25141, /碧栄.*十六人/],
    [25159, /俺が殺した.*あんたも含めて/],
    [25196, /久我.*水筒/],
    [25200, /杣.*駅前の食堂/],
    [25297, /死んで逃げたりしない/],
    [25428, /グラウは死んだ.*ヴェルム/],
    [25573, /荷札.*周波数/],
    [25759, /ロザ.*確認印.*引き出し/],
    [25944, /二回目をちょっと待ってた/],
    [25991, /十五人.*足りない/],
    [26033, /BLACKSITE/],
    [26121, /お前を選べたわけじゃない/],
    [26187, /三人.*待機室/],
    [26236, /焼成炉.*予熱.*落としてください/],
    [26515, /死の棺.*選んだのは私自身/],
    [26669, /メタ・ウニタスサーガ・ウルトラ/],
    [26690, /ゼウスからエウレルを引き剥がした/],
    [26767, /ファルスとデアヴァンダール.*退避/],
    [26800, /ヴィンクルムサーガ.*二百体/],
    [26873, /インバース.*エウレルの肉体.*魂だけ/],
    [26894, /悠真.*同じ呼吸.*次の足/],
    [26896, /呪詛.*𝓢𝓮𝓻𝓮𝓷𝓪𝓭𝓮/],
    [26900, /EP8-1“ 呪詛 ” 「𝓢𝓮𝓻𝓮𝓷𝓪𝓭𝓮」/],
    [26911, /ちゃんと歩けるよ、悠真/],
    [26978, /第一位.*全面復帰.*まだ決められない/],
    [27029, /死蝋.*設計署名/],
    [27046, /主電源.*予熱を落とし/],
    [27093, /プライムコア.*調整済み.*ヴィンクルム/],
    [27097, /リュシアン.*変身すら行わず/],
    [27099, /左掌.*漆黒の短剣.*赤い封鎖膜/],
    [27102, /眩暈も起きない.*保管区画の扉/],
    [27131, /予備〇七号機.*四秒/],
    [27153, /田代班長の声/],
    [27176, /久我.*家族.*俺が自分の名前で伝えます/],
    [27198, /エレーヌとニナ.*第五の個体シエル/],
    [27262, /レックス.*自分を見下ろす、自分自身の眼/],
    [27264, /レックス・ロワ.*アルケオン.*初めから同一の存在/],
    [27298, /キジンクグツ不使用.*リームー自身の判断/],
    [27333, /南極.*夢の研究室/],
    [27337, /帰還した人間はゼロ/],
    [27341, /死者の側.*一件.*相手が誰であるかまでは特定できん/],
    [27353, /もう一方の地球.*署名なき事前承認/],
    [27361, /両世界が同時に消えるかどうかまでは未確定/],
    [27422, /蓄え.*群れ.*猶予/],
    [27505, /次の失敗.*六詠.*脚本制.*ウロボロス/],
    [27519, /ローア.*死亡確定台帳/],
    [27538, /オパス.*相棒/],
    [27565, /代理管理権.*剥奪/],
    [27569, /境界・帰還監査役.*帰還者/],
    [27580, /残り十四人.*座標記録.*検知手順.*ロザ.*青年/],
    [27586, /第一の“犬”アルケオン.*南極の深部回廊/],
  ]) {
    assert.ok(pattern.test(lines[line - 1] ?? ""), "World source mismatch at L" + line);
  }
});
