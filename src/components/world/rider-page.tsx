/* eslint-disable react-refresh/only-export-components */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useRouter } from "@tanstack/react-router";
import { GuardedLink } from "@/components/load-gate";
import { FINAL_STAGE_ENTER_ASSETS, TELOBOROS_SAGA_ENTER_ASSETS } from "@/lib/asset-loader";
import { dossierImage, riderPortraitImage } from "@/lib/dossier-images";
import { useImageRecovery } from "@/lib/image-recovery";
import { PagePeak } from "@/components/peak/page-peak";
import { plateTone } from "@/lib/plate-tone";
import { plateStyle } from "@/lib/print-plates";
import { REXONANCE_CALLS } from "@/lib/rexonance-calls";
import {
  TELOBOROS_TRIO,
  TELOBOROS_TRIO_ID,
  TELOBOROS_TRIO_LINE,
  TELOBOROS_TRIO_SIZE,
} from "@/lib/teloboros-artwork";
import {
  CIPHER_RAGNAROK_CALLS,
  CIPHER_RAGNAROK_CHAPTERS,
  CIPHER_RAGNAROK_STATS,
  cipherRagnarokRecord,
  cipherRagnarokSection,
} from "@/lib/cipher-ragnarok-profile";
import {
  rexonanceEntries,
  rexonanceEntryHeading,
  rexonanceSection,
} from "@/lib/rexonance-profile";
import { DisplayName } from "@/components/name-text";
import { useWorldMode } from "./use-world-mode";
import { revealFormPill, useRiderFormHistory } from "./use-rider-form-history";
import { useDialogHistoryDismiss } from "./use-dialog-history-dismiss";
import { DossierNav, RIDER_NAV, NameText } from "./dossier-nav";
import { FileEnd } from "./file-end";
import { FormPickup, REX_LOI } from "./manager-stub";
import { DossierContents, DossierReader, PhrasedText, Quote } from "./dossier-reader";
import { rememberDossierArchiveReturn } from "@/lib/dossier-origin";
import { CharacterChapterTools } from "./character-reading-tools";
import { SlideOpenControl } from "./slide-open-control";
import { UiVectorIcon } from "./ui-vector-icon";
import { resetPickupScroll, settlePickupScroll } from "./pickup-scroll-reset";
import { scrollDossierPickup } from "./dossier-pickup-keyboard";
import { DossierTopbar } from "./world-chrome";
import { noteBackdropPress, pressBeganOnBackdrop } from "@/lib/backdrop-press";
import type { FormTheme } from "./form-signature-state";

type RiderDossierForm = {
  img: string;
  pos: string;
  system: string;
  name: string;
  displayName?: string;
  sub?: string;
  /** The form switcher's own short label, when it is not the name. */
  pill?: string;
  /** A bookmark from the announcement, before this form had a numbered record. */
  formerId?: string;
  calls: string[];
  quote?: string;
  overview?: string[];
  featuredPickup?: boolean;
  theme?: FormTheme;
  recordImg?: string;
  stats?: { dt: string; dd: string; wide?: boolean }[];
  abilities?: { name: string; note?: string; body: string; group?: string; tone?: string }[];
  arsenal?: { name: string; body: string }[];
  finishers?: { name: string; body: string }[];
  weaponGallery?: { img: string; pos?: string; name: string; label?: string; wide?: boolean; strip?: boolean }[];
  /** A form with more than one picture: the looks its record's gallery shows
      (they also stand for the form in the first record's gallery). */
  gallery?: { img: string; pos: string; name: string; sub?: string }[];
};

type RiderDossier = {
  id: string;
  no: string;
  name: string;
  ja: string;
  person: string;
  enPerson: string;
  epithet: string;
  tone: string;
  img: string;
  pos: string;
  civilianImg: string;
  civilianPos: string;
  title: string;
  quotes: string[];
  facts: { dt: string; dd: string }[];
  sections: { no: string; kicker: string; title: string; body: string[] }[];
  forms: RiderDossierForm[];
  /** A form announced by name only; its record stays sealed. */
  sealedForm?: { pill: string; name: string; system: string };
  civilian: { name: string; kicker: string; body: string; cv?: string };
  partner?: {
    name: string;
    enName: string;
    image: string;
    pos: string;
    kicker: string;
    tag: string;
    call: string;
    body: string[];
    facts: { dt: string; dd: string }[];
    forms: RiderDossierForm[];
  };
  nightmare?: {
    name: string;
    kicker: string;
    quote: string;
    img: string;
    pos: string;
    facts: { dt: string; dd: string }[];
    sections: { no: string; kicker: string; title: string; body: string[] }[];
  };
  special?: {
    kicker: string;
    name: string;
    en: string;
    sub?: string;
    quote: string;
    img: string;
    pos: string;
    to: "/final-stage";
    hash?: string;
    assets: readonly string[];
    label: string;
  };
};

export const RIDER_DOSSIERS: RiderDossier[] = [
  {
    id: "saga",
    no: "01",
    name: "SAGA",
    ja: "サーガ",
    person: "シエル ／ 月城悠真",
    enPerson: "YUMA TSUKISHIRO",
    epithet: "夢見る者",
    tone: "#248cff",
    img: "/rider-profile-saga.jpeg",
    pos: "50% 10%",
    civilianImg: "/civilian-yuma-20260826.jpeg",
    civilianPos: "50% 12%",
    title: "滅ぼすはずだった世界を取り戻す、夢見る者。",
    quotes: ["俺たちが夢を叶えるんだ。", "世界を変える", "俺達の世界を返せ…！"],
    facts: [
      { dt: "NAME", dd: "月城 悠真（つきしろ ゆうま）" },
      { dt: "AGE", dd: "19歳" },
      { dt: "SPECIES", dd: "人間" },
      { dt: "HEIGHT", dd: "179cm" },
      { dt: "WEIGHT", dd: "70kg" },
      { dt: "ROLE", dd: "仮面ライダーサーガ" },
    ],
    sections: [
      {
        no: "01",
        kicker: "来歴",
        title: "仲間と夢を叶え、奪われた世界を取り戻す。",
        body: [
          "表向きは何の変哲もない十九歳の青年として振る舞っていたが、その正体は地球へ到達した際に本来の青年・月城悠真を喰らい、その姿と記憶を継いだ終の来訪者『第五の犬・シエル』である。怪作の夢へ潜ったことで呪縛から解放され、仲間のために戦う意志を育んだ。",
          "アラスカでのヴァルグ戦と『死者の研究室』での対話を経て、内なる悠真の人格とシエルの本性は罪を背負い共に生き抜く道を選ぶ。消えゆくフェイブルをシエルが緑の炎で繋ぎ止め、ローアの散華と偽りのベルが遺したレジェンズエッジを受け継いでフェイブル、ハイク、マキャベルゴアナイトメアと共に『エクスサーガドライバー』を完成させ、さらに本物のベルの形見『ステラコア』で悠真とシエルの内なる二重の『ヴィンクルム』を《自己共鳴》へと相転移させて『レクソナンスサーガ』へ覚醒し、次元隔壁を撃ち抜いて凍結するストーンヘンジへ駆けつけた。",
        ],
      },
      {
        no: "02",
        kicker: "戦い方",
        title: "変身後の能力を活かした遠距離戦。",
        body: [
          "かつては変身前の交戦を徹底して避けていたが、シエルとしての本性と和解して以降は生身でも制御された『終焉』と緑の炎を行使できる。変身後は万物を拒絶する半汎用式ライダーシステムを駆使し、変身後の能力を活かした遠距離戦から超高密度の近接戦まで自在に切り替える。",
        ],
      },
      {
        no: "03",
        kicker: "サーガシステム",
        // A zero-width space lets the title break between 半汎用式 and
        // ライダーシステム: phrase breaking otherwise keeps the compound whole,
        // and a phone column of 360-390px then splits it as システ／ム。
        title: "万物を拒絶する、半汎用式\u200bライダーシステム。",
        body: [
          "『拒絶』は他者から拒まれる恐怖、喪失、受け入れ難い事実、希死念慮までを含む。クリスタルコアとターミナルコア（ヴィンクルムサーガ）を経て、レジェンズエッジの柄（ローアの『受け口』）と『i-2』構造のKHAOS DeuX／KOSMOS DeuXチップ、マキャベルゴアナイトメアの《拒絶》絶縁境界、『SA-GA OS 5.5』を組み込んだ『エクスサーガドライバー』およびデュアルエクスコアへ発展し、外部借用を断って本物のベルの形見『ステラコア』と悠真・シエルの内なる二重の『ヴィンクルム』を《自己共鳴》させた『レクソナンスコア』直結によって『レクソナンスサーガ』へ至る。",
        ],
      },
    ],
    forms: [
      {
        img: "/saga-extreme-middle-20261006.jpeg",
        pos: "50% 8%",
        system: "エクスサーガドライバー × デュアルエクスコア",
        name: "エクスプリームサーガ",
        displayName: "エクスプリームサーガ",
        sub: "MIDDLE",
        featuredPickup: true,
        calls: ["EXCONVERT!!", "HIGH SUPREME!!", "Rollout!", "GENOCIDE! RIDER! SA-GA!"],
        stats: [
          { dt: "HEIGHT", dd: "249.9cm" },
          { dt: "WEIGHT", dd: "255.3kg" },
          { dt: "PUNCH", dd: "205.6t／測定不能" },
          { dt: "KICK", dd: "308.9t／測定不能" },
          { dt: "JUMP", dd: "1033.5m" },
          { dt: "100m", dd: "0.002sec" },
        ],
        abilities: [
          {
            name: "LEARNING",
            body: "一撃から重心、意図、発動条件、夢界接続、精神状態、因果の揺らぎを解析する。",
          },
          {
            name: "DARK MATTER CHARGING",
            body: "宇宙と夢に混在するダークマターを負荷なく集積し、分離、接続、構造解析、矛盾結果の保持能力を高める。",
          },
          {
            name: "HIGH SUPREME",
            body: "MIDDLEで生んだ可能性をULTRAの裁定へ繋ぎ、史上最高の戦闘力を発揮する。",
          },
        ],
        arsenal: [
          {
            name: "フェイタルエッジ／レルムスレイヤー／アクシスレイカー",
            body: "悠真が継続して使用する三種の追加武装。デュアルエクスコアは外部武装へ実在・非実在の定義を供給する。",
          },
          {
            name: "ユナイトエッジ",
            body: "分離した二刀で一点を貫き、攻撃の結果を固定する。最大8888次元の結果を保持し、悪夢だけを剥離する。",
          },
        ],
        finishers: [
          {
            name: "ハイグリーム・エッジ",
            body: "四段階チャージで放つ強斬撃。初撃を避けられても、相手が回避した先に合わせて二撃目を固定する。",
          },
          {
            name: "エクスプリームビッグバン",
            body: "対象を残すべきものと終わらせるべきものへ分岐し、完全な悪夢は存在可能性ごと消す。",
          },
        ],
      },
      {
        img: "/saga-extreme-ultra-20261006.jpeg",
        pos: "50% 8%",
        system: "エクスサーガドライバー × デュアルエクスコア",
        name: "エクスプリームサーガ・ウルトラ",
        sub: "ULTRA",
        calls: ["HIGH SUPREME!", "ULTRA CORE!", "EXSUPREME SAGA ULTRA!"],
      },
      {
        img: "/rider-rexonance-saga-pickup-20261221.webp",
        pos: "50% 7%",
        system: "エクスサーガドライバー × デュアルエクスコア／レクソナンスコア",
        name: "レクソナンスサーガ",
        displayName: "レクソナンスサーガ",
        sub: "SELF RESONANCE / FINAL ARRIVAL",
        featuredPickup: true,
        theme: "rexonance",
        quote: "無限出力を、無限の攻撃として完成させる。",
        calls: [...REXONANCE_CALLS],
        stats: [
          { dt: "HEIGHT", dd: "244.9cm" },
          { dt: "WEIGHT", dd: "190.8kg" },
          { dt: "PUNCH", dd: "372.2t" },
          { dt: "KICK", dd: "483.5t" },
          { dt: "JUMP", dd: "6000m" },
          { dt: "100m", dd: "0.00021s／100m" },
          // FLIGHT and all rows after it span the full width of the sheet.
          { dt: "FLIGHT", dd: "測定不能", wide: true },
          // The processors' rows as the owner's spec table states them
          // (canon of 2026-11-23: 主演算／副演算／認識・制御／戦闘OS).
          { dt: "主演算", dd: "50000〜YOPS／∞Core『KHAOS DeuX』" },
          { dt: "副演算", dd: "9000TOPS／300Core『KOSMOS DeuX』" },
          {
            dt: "認識・制御",
            dd: "『Paranormal Realizer Ultra』／『Neural Resonancer Ultra』／『P14』",
          },
          { dt: "戦闘OS", dd: "『SA-GA OS 5.5』" },
          { dt: "EMP", dd: "無限大" },
        ],
        overview: rexonanceSection("概要"),
        abilities: [
          ...rexonanceEntries("製造プロセス・特殊演算構造"),
          ...rexonanceEntries("統合演算・神経接続機構"),
          ...rexonanceEntries("超光速機動・推進制御機構"),
          ...rexonanceEntries("装甲・外観"),
          ...rexonanceEntries("固有能力"),
        ].map((entry) => ({ name: rexonanceEntryHeading(entry), body: entry.body })),
        arsenal: [
          {
            // The owner's list line: 『NAME』／『NAME』… (the names, by ／).
            name: [...rexonanceSection("追加武装")[0].matchAll(/『([^』]+)』/gu)]
              .map((match) => match[1])
              .join("／"),
            body: rexonanceSection("追加武装").slice(1).join("\n"),
          },
        ],
        finishers: rexonanceEntries("必殺技"),
        weaponGallery: [
          {
            img: "/weapon-realm-slayer-mark-vi.jpeg",
            pos: "50% 50%",
            name: "レルムスレイヤー・マークⅥ",
            label: "ORDER BREAKER / MARK VI",
          },
          {
            img: "/weapon-realm-slayer-mark-xiv.jpeg",
            pos: "50% 50%",
            name: "レルムスレイヤー・マークXIV",
            label: "ORDER BREAKER / MARK XIV",
          },
          {
            img: "/weapon-axis-raker-mark-vii-arcs.jpeg",
            pos: "50% 50%",
            name: "アクシスレイカー・マークⅦ　アークスモード",
            label: "AXIS RAKER / ARCS MODE",
          },
          {
            img: "/weapon-axis-raker-mark-vii-launcher.jpeg",
            pos: "50% 50%",
            name: "アクシスレイカー・マークⅦ　ランチャーモード",
            label: "AXIS RAKER / LAUNCHER MODE",
          },
          {
            img: "/weapon-unite-edge-lancer.jpeg",
            pos: "50% 50%",
            name: "ユナイトエッジ　ランサーモード",
            label: "UNITE EDGE / LANCER MODE",
            wide: true,
          },
          {
            // The owner's own pictures and names (2026-12-04). No EN label.
            img: "/weapon-unite-edge-mk2-3-sword.png",
            pos: "50% 50%",
            name: "ユナイトエッジ・マークⅡ＆Ⅲ　ソードモード",
          },
          {
            img: "/weapon-unite-edge-mk2-3-lancer.png",
            pos: "50% 50%",
            name: "ユナイトエッジ・マークⅡ＆Ⅲ　ランサーモード",
          },
          {
            // The owner's own picture and name (2026-12-04): a panorama, so it
            // takes its own full row at its native ratio. No EN label.
            img: "/weapon-telsark-saber.jpeg",
            pos: "50% 50%",
            name: "テルサークセイバー",
            strip: true,
          },
        ],
      },
    ],
    civilian: {
      name: "月城 悠真",
      kicker: "変身者",
      body: "『サーガの世界』でシエルに選ばれた青年。仲間と夢を叶えるために戦う。",
      cv: "坂田将吾",
    },
    nightmare: {
      name: "マキャベルゴアナイトメア",
      kicker: "NIGHTMARE PICKUP 01 / MACHIAVEL GORE NIGHTMARE",
      quote: "アナタは、ワタシの主人公でしょ？",
      img: "/nightmare-machiavel-gore.jpeg",
      pos: "48% 8%",
      facts: [
        { dt: "FORM", dd: "マキャベルゴアナイトメア" },
        { dt: "HOST", dd: "シエル（月城悠真）" },
        { dt: "HEIGHT", dd: "219.8cm（est.）" },
        { dt: "WEIGHT", dd: "75.8kg（est.）" },
        { dt: "NIGHTMARE", dd: "拒絶" },
        { dt: "CV", dd: "上田麗奈" },
      ],
      sections: [
        {
          no: "01",
          kicker: "誕生の経緯",
          title: "シエルの魂から生まれた、もう一人のシエル。",
          body: [
            "『仮面ライダーサーガ ドリームチャプター』Case 1では声のみで現れ、Case 2で姿と正体を明かした特別なナイトメア。通常のナイトメアが夢主の深層心理へ侵入して悪夢を生むのに対し、彼女はシエルの魂に引き寄せられて誕生した。",
            "本編でも悠真の夢の深層に留まり、重傷を負ったジェームズや紅城真守の傷と凍傷を癒やしたほか、『死者の研究室』でシエルの無色の炎が暴発した際や『エクスサーガドライバー』の最終改修では至高の《拒絶》を絶縁境界へ織り込み、悠真の力が味方や大地を傷つける結果そのものを永遠に拒絶する防壁を確立した。",
          ],
        },
        {
          no: "02",
          kicker: "外見",
          title: "薔薇とレースを纏う、女性型のナイトメア。",
          body: [
            "青い巨大な衣装を纏う女性型の大柄なナイトメア。ドレス、喪服、花嫁衣装、舞台衣装のいずれにも見える装いには、白銀のレース、赤と青の薔薇が刻まれる。フードの内側に人の顔はなく、花弁のように開閉する赤黒い発光体の中心へ白い瞳が一つだけ浮かぶ。",
          ],
        },
        {
          no: "03",
          kicker: "拒絶の力",
          title: "『それ、いらない』で攻撃の到達を拒む。",
          body: [
            "『それ、いらない』の一言で、攻撃の威力ではなく『攻撃が届く』という結果を成立させない。視線は常にシエルだけへ注がれる。一人称は『ワタシ』、二人称は『アナタ』。",
          ],
        },
      ],
    },
    special: {
      kicker: "ファイナルステージ",
      name: "ファーフロムサーガ",
      en: "FAR FROM SAGA",
      sub: "MIDDLE / HIGH / XHIGH / MAX / ULTRA",
      quote:
        "レクソナンスの《自己共鳴》と、ヴィンクルムの接続を一つの戦闘体系へ。ファイナルステージ限定の超究極フォーム。",
      img: "/rider-far-from-saga-middle.webp",
      pos: "50% 8%",
      to: "/final-stage",
      hash: "far-from-saga",
      assets: FINAL_STAGE_ENTER_ASSETS,
      label: "特設サイトへ",
    },
  },
  {
    id: "realm",
    no: "02",
    name: "REALM",
    ja: "レルム",
    person: "ベル・アレイン",
    enPerson: "BELL ALAIN",
    epithet: "完成品",
    tone: "#f14a60",
    img: "/rider-profile-realm.jpeg",
    pos: "50% 8%",
    civilianImg: "/civilian-bell-20260826.jpeg",
    civilianPos: "50% 10%",
    title: "REALMSが誇る完全適合者、ベル・アレイン。",
    quotes: ["ああ…処理しといて", "良い人だった事は間違い無い！", "いや、仕留める"],
    facts: [
      { dt: "NAME", dd: "ベル・アレイン" },
      { dt: "AGE", dd: "26歳" },
      { dt: "GENDER", dd: "男性" },
      { dt: "NATIONALITY", dd: "フランス" },
      { dt: "HEIGHT", dd: "183cm" },
      { dt: "WEIGHT", dd: "76kg" },
    ],
    sections: [
      {
        no: "01",
        kicker: "REALMSでの役割",
        title: "前線で戦いながら、部隊の戦況を管理する。",
        body: [
          "ベル・アレインは、検体災害と高危険度異常存在へ対抗するREALMSの元日本支部リーダー。創設者ソル・アレインと英国人の母の息子で、レルムズドライバー唯一の完全適合者である。",
          "自ら前線へ出ながら戦況、人員、被害予測、敵の進路を同時管理する。EP2でレルムレジェンズの不適正ロックを受けた後、EP5の赤い海にて本編の彼が『偽りのベル』であったことが明かされ、消滅の間際に遺したレジェンズエッジの柄はフェイブル経由で悠真へ託された。その柄にはローアが仕込んだ本物のベルの魂の受け皿が宿っており、インバース崩壊時の魂の退避と、後の『レアストラコア』を携えたレルムロイヤルへの帰還へ繋がっていく。",
        ],
      },
      {
        no: "02",
        kicker: "人物と判断基準",
        title: "軽口を絶やさず、共存できるかを見極める。",
        body: [
          "明るく親しみやすく、冗談や軽口で場を動かす一方、意思と理性を不可逆的に失った災害は、過去の善性にかかわらず排除する。外見や出自に惑わされず、共存できるかどうかで判断する。",
        ],
      },
      {
        no: "03",
        kicker: "外見と戦闘",
        title: "生身でも、この世界で最強とされる。",
        body: [
          "黒く染めた髪、淡い蒼の瞳、長い耳を持ち、白いコートを好む。反射神経、空間認識、情報処理に秀で、初手の必殺技と欺瞞を織り交ぜる。",
        ],
      },
    ],
    forms: [
      {
        img: "/rider-profile-realm.jpeg",
        pos: "50% 8%",
        system: "レルムズドライバー × レジェンズルーレット",
        name: "レルム",
        displayName: "レルムレジェンズ",
        sub: "レジェンズ",
        calls: [
          "ROULETTE ON!",
          "JARAMM… LEGENDS! HIT!",
          "Rollout!",
          "JACKPOT!!",
          "RIDER! REALM! LEGENDS!!",
        ],
        stats: [
          { dt: "HEIGHT", dd: "218.8cm" },
          { dt: "WEIGHT", dd: "103.6kg" },
          { dt: "PUNCH", dd: "198.6t" },
          { dt: "KICK", dd: "268.8t" },
          { dt: "JUMP", dd: "188.8m" },
          { dt: "100m", dd: "0.06sec" },
        ],
        abilities: [
          {
            name: "レジェンズルーレット",
            body: "敵、戦場、目的、許容損害から方策を抽出する混合戦略生成器。勝率、EMP、被害、ベルの倫理で重み付けする。",
          },
          {
            name: "LEGENDS",
            body: "伝説から人物の力ではなく、勝利の開始条件、方策、終了条件を抽出する。",
          },
          {
            name: "JACKPOT",
            body: "IDENTIFY、REACH、SAFE、CLOSEの四証明で、全経路を同じ勝利条件へ収束させる。",
          },
        ],
        arsenal: [
          {
            name: "メビウスネイバー",
            body: "矢で装甲処理、損傷転嫁、再生、権限経路を観測する弩。",
          },
          {
            name: "レルムスレイヤー",
            body: "防御と回避を観測しながら逃走、転嫁、再生、時間回帰、分身交換を順に閉じる銃。",
          },
          {
            name: "レジェンズエッジ",
            body: "一撃の刃長、角度、位相、軌道を更新し、斬撃を刺突、柄打ち、追撃へ組み替える長剣。偽りのベルが消滅した後に残された柄は、死者の研究室にて『エクスサーガドライバー』の中核部材として組み込まれた。",
          },
        ],
        finishers: [
          {
            name: "レジェンズモディフィカーレ",
            body: "敵本体、管理構造、再生中枢へ攻撃可能だと実証する高速キック。",
          },
          {
            name: "ジャックポット・レジェンズフィナーレ",
            body: "四証明の完了後、観測楔、敗北回避経路の封鎖、最終行動へ最適化したキックを順に実行する。",
          },
        ],
      },
    ],
    civilian: {
      name: "ベル・アレイン",
      kicker: "変身者",
      body: "REALMS元日本支部リーダー。レルムズドライバー唯一の完全適合者。",
    },
    special: {
      kicker: "ファイナルステージ",
      name: "レルムロイヤル",
      en: "REALM ROYAL",
      sub: "ROYAL / WRATH / ABYSS / BIRTH / ULTRA",
      quote:
        "武器と盾を生み出して操り、受け止めた攻撃のエネルギーを自分と仲間の力へ変える。仮面ライダーレルムの究極形態。",
      img: "/rider-realm-royal.webp",
      pos: "50% 10%",
      to: "/final-stage",
      hash: "realm-royal",
      assets: FINAL_STAGE_ENTER_ASSETS,
      label: "特設サイトへ",
    },
  },
  {
    id: "lore",
    no: "03",
    name: "LORE",
    ja: "ローア",
    person: "ローア",
    enPerson: "LORE",
    epithet: "卑怯者",
    tone: "#67d8ff",
    img: "/rider-profile-lore.jpeg",
    pos: "50% 10%",
    civilianImg: "/civilian-lore.jpeg",
    civilianPos: "50% 8%",
    title: "自ら弄んだ世界で、かつての敵と共闘する管理人。",
    quotes: [
      "命の終わり際に向けられる最後の眼差しが好きだった",
      "私を生かすためだけに削られた人生が、静かに幕を下ろす瞬間が好きだった",
    ],
    facts: [
      { dt: "NAME", dd: "ローア" },
      { dt: "AGE", dd: "不明" },
      { dt: "GENDER", dd: "男性" },
      { dt: "BIRTHDAY", dd: "9月2日" },
      { dt: "HEIGHT", dd: "179.0cm" },
      { dt: "WEIGHT", dd: "71.2kg" },
      { dt: "CV", dd: "小林千晃" },
    ],
    sections: [
      {
        no: "01",
        kicker: "現在の立場",
        title: "世界を弄んだ管理人は、かつての敵と並び立つ。",
        body: [
          "サーガ世界の管理人であり、かつてシエルを殺害した経験を持つ。弱体化しながらも過去に敵対した者たちとの共闘へ臨み、アラスカでのヴァルグ戦では『ローア・ソリッド』となって凶刃から悠真たちを庇い抜いた。管理権限と生命の核を使い果たし、赤い海で白いシルクハットと、レジェンズエッジに仕込んだベルの魂の受け皿を遺して散華した。",
        ],
      },
      {
        no: "02",
        kicker: "人物と過去",
        title: "憂さ晴らしに創造した世界を、バッドエンドへ導いた。",
        body: [
          "自己肯定感は低いが、プライドは高い。口論で大敗した際の憂さ晴らしとしてサーガ世界を創造し、そこで偶然行った人助けを感謝されて舞い上がった結果、『仮面ライダーサーガ』の結末をバッドエンドへ導いた。",
        ],
      },
    ],
    forms: [
      {
        img: "/rider-profile-lore.jpeg",
        pos: "50% 10%",
        system: "ローアドライバー × ローアライズコア",
        name: "ローア",
        sub: "リキッド",
        calls: ["LIQUID On!", "Roll Out…", "FLOWING Lore System", "Liquid PHASE…!"],
        stats: [
          { dt: "HEIGHT", dd: "可変" },
          { dt: "WEIGHT", dd: "可変" },
          { dt: "PUNCH", dd: "66.8t" },
          { dt: "KICK", dd: "176.9t" },
          { dt: "JUMP", dd: "488.8m" },
          { dt: "100m", dd: "0.05sec" },
        ],
        abilities: [
          {
            name: "LIQUID",
            body: "肉体と装甲を流動位相へ変換し、物理攻撃の衝撃を一点で受け止めず全身へ分散する。",
          },
          {
            name: "REPAIR",
            body: "破損した空間、精神、夢界接続を流動的に補修する。崩壊を一時的に止める応急処置を得意とする。",
          },
          {
            name: "SOLID",
            body: "対象の位置、動作、能力発動、位相変動を一時的に固定する。高速移動、空間転移、夢界潜行を大幅に制限する。",
          },
        ],
        arsenal: [
          {
            name: "ローアライズコア",
            body: "リキッドとソリッドの位相を切り替える中核。EMPは無制限。",
          },
        ],
        finishers: [
          {
            name: "FLOW ENDER",
            body: "対象周囲の空間を流動化し、流動位相エネルギーを収束した蹴撃で内部構造を液状情報へ分解する。",
          },
          {
            name: "PRESS ENDER",
            body: "対象周囲の空間を固定し、高密度位相エネルギーを収束したライダーキックを叩き込む。",
          },
        ],
      },
    ],
    civilian: {
      name: "ローア",
      kicker: "変身者",
      body: "サーガ世界を創造した管理人。アラスカで悠真たちを庇い抜き、白いシルクハットを遺して赤い海に散った。",
      cv: "小林千晃",
    },
  },
  {
    id: "vandal",
    no: "04",
    name: "VANDAL",
    ja: "ヴァンダール",
    person: "レックス・ロワ",
    enPerson: "VANDAL",
    epithet: "秩序の大口と裁定者の仮面",
    tone: "#e71a9c",
    img: "/rider-vandal-20260826.jpeg",
    pos: "50% 8%",
    civilianImg: "/civilian-vandal.jpeg",
    civilianPos: "50% 10%",
    title: "秩序の神が振るう、破壊者の拳。",
    quotes: REX_LOI.quotes,
    facts: REX_LOI.facts,
    sections: REX_LOI.sections,
    forms: REX_LOI.rider ? [REX_LOI.rider] : [],
    civilian: {
      name: "レックス・ロワ",
      kicker: "変身者",
      body: "秩序と破壊を司る六詠第二位の管理人。仮面ライダーヴァンダールに変身する。",
      cv: "斎賀みつき",
    },
  },
  {
    id: "leddic",
    no: "05",
    name: "LEDDIC",
    ja: "レディック",
    person: "在原華火",
    enPerson: "HANAKA ARIHARA",
    epithet: "規格外の幸運",
    tone: "#69df74",
    img: "/rider-profile-leddic.jpeg",
    pos: "50% 10%",
    civilianImg: "/civilian-leddic.jpeg",
    civilianPos: "50% 12%",
    title: "規格外の幸運で、核心へ辿り着く警部補。",
    quotes: ["偶然だよ。たぶん", "事件は、私が追う前に私の前へ来る"],
    facts: [
      { dt: "NAME", dd: "在原華火（ありはら はなか）" },
      { dt: "AGE", dd: "24歳" },
      { dt: "GENDER", dd: "女性" },
      { dt: "HEIGHT", dd: "176cm" },
      { dt: "WEIGHT", dd: "71kg" },
      { dt: "OCCUPATION", dd: "捜査一課・警部補" },
    ],
    sections: [
      {
        no: "01",
        kicker: "捜査と幸運",
        title: "何気ない一言で、事件の核心を突く。",
        body: [
          "現場叩き上げで捜査一課へ進んだ警部補。無口で冷静に見えるが、実際は口下手で深く考えていないことが多い。何気なく口にした言葉が事件の核心を突き、遭遇した人物がたまたま犯人だったという規格外の強運を持つ。",
        ],
      },
      {
        no: "02",
        kicker: "体術と変身装置",
        title: "負け知らずの体術と、設計通りに使わない能力。",
        body: [
          "柔道、空手、剣道、捕縛術で性別を問わず一度も敗れたことがない。腕時計型の変身装置『レディックウォッチ』を用い、与えられた能力を設計通りに扱わず、悪知恵と幸運で転用する。",
          "ハイクの改修によって反管理権限が組み込まれ、在原華火の時計を親機、無神千桐の時計を子機とする親子リンクが確立された。ストーンヘンジでは『刂フォーム』の『制』『刹』『刈』と刂カッターを駆使した。『マスターピース』を喰らったヴァルグが亡界・滅界を繰り出すなか、虚無の断絶帯へ突っ込みかけた華火を千桐が受け止める。今度は華火が、意識の薄れかけた千桐に『灬フォーム』への切り替えを促した。",
        ],
      },
    ],
    forms: [
      {
        img: "/rider-profile-leddic.jpeg",
        pos: "50% 10%",
        system: "四八式腕時計型偏装甲装置 × レディックウォッチ",
        name: "レディック",
        sub: "草かんむりフォーム",
        calls: ["草かんむり！！", "SUPPORT To GRASS！！！！！"],
        stats: [
          { dt: "HEIGHT", dd: "204.6cm" },
          { dt: "WEIGHT", dd: "90.8kg" },
          { dt: "PUNCH", dd: "3t" },
          { dt: "KICK", dd: "10.6t" },
          { dt: "JUMP", dd: "45.6m" },
          { dt: "100m", dd: "5.4秒" },
        ],
        abilities: [
          {
            name: "草",
            body: "文字を書き出すことで生えている草を操作し、成長させて足止め用の罠を作る。引き抜いて鞭として振るい、対象へ括り付けて拘束する。",
          },
          {
            name: "薬",
            body: "患者や負傷者の状態に適した回復用の薬を生み出す。怪我の度合いが大きいほど、精製に必要な時間も延びる。",
          },
        ],
        arsenal: [
          {
            name: "草薙刀",
            body: "全長150cm、緑色の柄の両端に約25cmずつの刃を備えた薙刀。危険だからという理由で折り、二刀流として扱う。",
          },
        ],
        finishers: [
          {
            name: "SUPPORT To GRASS",
            body: "支援、妨害、拘束、回復を一つの戦闘へ混在させ、豪快な近接戦闘と同居させる。",
          },
        ],
      },
      {
        img: "/rider-leddic-ishihen.jpeg",
        pos: "50% 8%",
        system: "四八式腕時計型偏装甲装置 × レディックウォッチ",
        name: "レディック",
        sub: "石偏フォーム",
        calls: ["石偏！！！！", "GUARD By ROCK！！"],
        quote: "他者を護る盾として、圧倒的な頑強さを。",
        overview: [
          "在原華火が変身する第二形態。草かんむりフォームと同じタイミングで与えられていたが、華火が存在ごと忘れていたため、登場は少し遅れる。",
          "後に登場するフォームを含めても頭3つほど抜き出た圧倒的な頑強さを誇り、他者を護る盾として存分に力を発揮する。武器の岩山盾は『重い』と言いながら、華火がすぐに放り投げてしまう。",
        ],
        stats: [
          { dt: "HEIGHT", dd: "230cm" },
          { dt: "WEIGHT", dd: "308kg" },
          { dt: "PUNCH", dd: "10.6t" },
          { dt: "KICK", dd: "30.4t" },
          { dt: "JUMP", dd: "0.5m" },
          { dt: "100m", dd: "15秒" },
        ],
        abilities: [
          { name: "堅", body: "『堅』の文字を書き出し、防御力をさらに数倍へ高める。" },
          {
            name: "壊",
            body: "自身や護りたい対象へ飛来する危険物を空中でばらばらに破壊する。気体の場合は原子同士の結合を無理矢理破壊し、無毒化する。",
          },
        ],
        arsenal: [
          { name: "岩山盾", body: "読みは『がんざんじゅん』。高さ約150cm、重量約480kgの大盾。" },
        ],
      },
      {
        img: "/rider-leddic-rittou.jpeg",
        pos: "50% 8%",
        system: "四八式腕時計型偏装甲装置 × レディックウォッチ",
        name: "レディック",
        sub: "刂フォーム",
        calls: ["To control is to conquer."],
        overview: [
          "千桐の暴走を見た在原華火が、ハイクに頼んで実装してもらった姿。",
          "暴走する千桐を制止すること、そして自身も前線で暴れるという願望を反映している。",
        ],
        stats: [
          { dt: "HEIGHT", dd: "249cm" },
          { dt: "WEIGHT", dd: "133kg" },
          { dt: "PUNCH", dd: "23t" },
          { dt: "KICK", dd: "68t" },
          { dt: "JUMP", dd: "102m" },
          { dt: "100m", dd: "4.3秒" },
        ],
        abilities: [
          {
            name: "制",
            body: "千桐の暴走を一時的に抑えることができる文字。千桐の暴走以外にも、無機物の動きを止めることができる。",
          },
          {
            name: "刹",
            body: "光速に近い速さで動くことが可能になり、戦場を縦横無尽に駆け回る。また、速さが増すことにより質量が増加する。",
          },
        ],
        arsenal: [
          {
            name: "刂カッター",
            body: "カッターナイフのように刃が伸び、切れ味が悪くなると簡単に折ることができる。",
          },
        ],
        finishers: [
          {
            name: "刈",
            body: "文字通り敵の命を刈り取る必殺技。刂カッターの刃を3つ消費し、制の字も同時に扱うことで、嵐のような連撃も可能。",
          },
        ],
      },
    ],
    civilian: {
      name: "在原華火",
      kicker: "変身者",
      body: "捜査一課の警部補。口下手な言動と規格外の幸運で、事件の核心に辿り着く。",
      cv: "悠木碧",
    },
    partner: {
      name: "無神 千桐",
      enName: "CHIGIRI NAIKAMI",
      image: "/civilian-naikami-chigiri.jpeg",
      pos: "50% 16%",
      kicker: "警部 / 華火の相棒",
      tag: "#敏腕コンビ",
      call: "レディック！！！ LETS GO！！！！！！！",
      body: [
        "熱血でやかましい一方、物事の本質を捉え、自分の中へきちんと落とし込んでから発言する警部。非常にまっすぐな性格で、その実直さゆえに損をすることも少なくない。",
        "幹部候補生だったが、まっすぐ過ぎる姿勢から上司と衝突し、出世街道から早々に外された。本人はほとんど気にしておらず、元幹部候補として培った高水準の頭脳と、ボクシングで鍛えた体術を現場で発揮する。在原華火以外には一度も負けたことがない。ハイクの改修で反管理権限を得た時計を、親機である華火の時計につないだ。ストーンヘンジでは『犭フォーム』で大剣『万物殺し』を振るい、『滅界』に刀身の半分を削られながらも、断絶帯へ突っ込みかけた華火を受け止める。華火の呼びかけに応じて高速の『灬フォーム』に切り替え、慶弥の隣に立った。",
      ],
      facts: [
        { dt: "READING", dd: "ないかみ ちぎり" },
        { dt: "AGE", dd: "28歳" },
        { dt: "GENDER", dd: "男性" },
        { dt: "HEIGHT", dd: "198cm" },
        { dt: "WEIGHT", dd: "98kg" },
        { dt: "OCCUPATION", dd: "警察官（警部）" },
        { dt: "CV", dd: "谷山紀章" },
        { dt: "PRONOUN", dd: "俺／自分　君／アンタ／お前" },
      ],
      forms: [
        {
          img: "/rider-leddic-hoko.jpeg",
          pos: "50% 8%",
          system: "レディックウォッチ × 戈フォーム",
          name: "レディック",
          sub: "戈フォーム",
          calls: ["戈フォーム！！！", "BREAK & Destroy！！！"],
          quote: "火力を突き詰め、華火の支援を突破力へ変える。",
          overview: [
            "無神千桐が変身する第一形態。在原華火とコンビを組むため、支援系を名目とする彼女と対になるよう、火力を突き詰めたフォームとなっている。",
          ],
          stats: [
            { dt: "HEIGHT", dd: "209.6cm" },
            { dt: "WEIGHT", dd: "99.8kg" },
            { dt: "PUNCH", dd: "2t" },
            { dt: "KICK", dd: "15t" },
            { dt: "JUMP", dd: "58.3m" },
            { dt: "100m", dd: "4.7秒" },
          ],
          abilities: [
            {
              name: "戦",
              body: "『戦』の文字を書き出し、変身状態のスペックを1.35倍へ引き上げる。円龍幻月刀の使用中に限り、必殺技ヴァルキリーを放てる。",
            },
            {
              name: "戒",
              body: "敵の攻撃へ備え、カウンターを当てる。一度以上見た、または受けた技に限って実行できる。",
            },
          ],
          arsenal: [
            {
              name: "円龍幻月刀",
              body: "関雲長が用いた青龍刀に酷似する大型武器。読みは『えんりゅうげんげつとう』。",
            },
          ],
          finishers: [
            {
              name: "ヴァルキリー",
              body: "『戦』による強化中、円龍幻月刀から放つ戈フォームの必殺技。",
            },
          ],
        },
        {
          img: "/rider-leddic-rekka-20260829.jpeg",
          pos: "50% 8%",
          system: "レディックウォッチ × 灬フォーム",
          name: "レディック",
          sub: "灬フォーム",
          calls: ["灬フォーム！！！！", "Frame To BURST！！！！"],
          quote: "炎と脚力を、一瞬の突破へ。",
          overview: [
            "無神千桐が変身する第二形態。『れっか』の名どおり脚の速さを突き詰め、灬が火を表す字であることから炎系の部首も扱う。二つのフォームでありながら、実質的には三つのフォームに相当する運用幅を持つ。",
          ],
          stats: [
            { dt: "HEIGHT", dd: "199cm" },
            { dt: "WEIGHT", dd: "72kg" },
            { dt: "PUNCH", dd: "0.2t" },
            { dt: "KICK", dd: "68.2t" },
            { dt: "JUMP", dd: "88m" },
            { dt: "100m", dd: "0.5秒" },
          ],
          abilities: [
            { name: "無", body: "一度の変身につき一度だけ、どのような攻撃も受けない。" },
            {
              name: "烈",
              body: "炎爪の炎をさらに熱くし、勢いを数倍へ引き上げる。脚部の噴出口からガスとして放ち、移動速度を高めることもできる。",
            },
          ],
          arsenal: [
            {
              name: "炎爪",
              body: "読みは『えんそう』。握り込むと爪が飛び出す紅い鉤爪で、刃同士を擦り合わせて炎を起こす。",
            },
          ],
        },
        {
          img: "/rider-leddic-kemonohen-9237.jpeg",
          pos: "50% 8%",
          system: "レディックウォッチ × 犭フォーム",
          name: "レディック",
          sub: "犭フォーム",
          theme: "kemonohen",
          calls: ["犭フォーム！！！", "A Catastrophe Caused By Beasts"],
          quote: "自我と引き換えに、目に映る全てを狩る狂戦士。",
          overview: [
            "ハイクによるレディックウォッチの魔改造で変身可能となった形態。人間の身体では本来出力できない強大な力を得る代償として自我を失い、視界に入る全ての存在へ襲いかかるベルセルクと化す。",
          ],
          stats: [
            { dt: "HEIGHT", dd: "227cm" },
            { dt: "WEIGHT", dd: "165kg" },
            { dt: "PUNCH", dd: "112t" },
            { dt: "KICK", dd: "615t" },
            { dt: "JUMP", dd: "98m" },
            { dt: "100m", dd: "0.83秒" },
          ],
          abilities: [
            {
              name: "狂",
              body: "変身と同時に発動し、解除まで永続する。怒り・憎悪・殺意といった戦闘意欲と破壊衝動を糧に、自身を強化し狂化させる。",
            },
            {
              name: "猛",
              body: "獣じみた咆哮の反響で周囲をソナーのように感知し、捉えた存在へ見境なく全身に突撃命令を下す。",
            },
          ],
          arsenal: [
            {
              name: "万物殺し",
              body: "読みは『ばんぶつころし』。刃渡りだけで自身の身長に匹敵する大振りの両刃剣。",
            },
          ],
          finishers: [
            {
              name: "狩",
              body: "『猛』で感知した対象へ万物殺しを片手に突貫し、敵をみじん切りにする必殺技。",
            },
          ],
        },
      ],
    },
  },
  {
    id: "argenome",
    no: "06",
    name: "ARGENOME",
    ja: "アルゲノム",
    person: "紅城真守",
    enPerson: "ARGENOME",
    epithet: "義賊",
    tone: "#d71920",
    img: "/rider-profile-argenome.jpeg",
    pos: "50% 8%",
    civilianImg: "/civilian-argenome.jpeg",
    civilianPos: "50% 10%",
    title: "病を頂戴する、高速の義賊。",
    quotes: ["今宵、貴様の病を頂戴する"],
    facts: [
      { dt: "NAME", dd: "紅城真守" },
      { dt: "AGE", dd: "不明" },
      { dt: "GENDER", dd: "男性" },
      { dt: "OCCUPATION", dd: "紅魔館の執事" },
      { dt: "DRIVER", dd: "ゲーマドライバー" },
      { dt: "WEAPON", dd: "ガシャコンエッジ" },
    ],
    sections: [
      {
        no: "01",
        kicker: "来歴",
        title: "幻想郷を救った、紅魔館の執事。",
        body: [
          "紅魔館の執事として仕え、幻想郷を救った紅城真守。ゲーマドライバーへライダーガシャットを装填することで、仮面ライダーアルゲノムへ変身する。",
          "『世界を奪う義賊』を名乗り、赤い海でシエルの記憶を垣間見て一度は絶望しながらも再起。天守閣決戦ではシュザから管理権限を奪い取り、城門の水堀とアラスカではジェームズを救出してローアの最期を見届けた。",
        ],
      },
      {
        no: "02",
        kicker: "戦い方",
        title: "高速機動と無音の接近。",
        body: [
          "ファントムローブは布が風に揺れる音まで消し、ブーツも足音を発生させない。敵を探して音を立てずに接近し、攻撃とともに駆除プログラムを流し込む。",
          "CODE英国支部防衛戦では、ハイクが安全リミッターを焼き切った『ペルソナ5』と『ゲムデウスクロニクル』のガシャットで『ハッキングゲーマー』に変身。『ステージセレクト』で職員と未渡しのカプセムを英国支部に残し、戦場をストーンヘンジへ移した。地球が凍り始めると、『コレクトゲーマー』の力で『亡界』を盗み取り、『高速化』でジェームズを救う。だが、盗んだ『亡界』の負荷で回路がショートし、感電して落下。今度はジェームズに助けられるが、二人とも『原圧(598)』の偏心収束で氷床に縫い留められた。",
        ],
      },
    ],
    forms: [
      {
        img: "/rider-profile-argenome.jpeg",
        pos: "50% 8%",
        system: "ゲーマドライバー × ライダーガシャット",
        name: "アルゲノム",
        sub: "コレクトゲーマー",
        calls: ["マイティジャンプ！", "マイティシーフ！", "マイティマイティコレクト！", "X！"],
        stats: [
          { dt: "HEIGHT", dd: "203.0cm" },
          { dt: "WEIGHT", dd: "100.5kg" },
          { dt: "PUNCH", dd: "92.1t" },
          { dt: "KICK", dd: "130.5t" },
          { dt: "JUMP", dd: "67.5m (ひと跳び)" },
          { dt: "100m", dd: "0.5秒(※通常の場合)" },
        ],
        abilities: [
          {
            name: "Xギアスーツ",
            body: "真守の動作を補助・強化し、装着者の技量を戦闘力へ反映する。",
          },
          {
            name: "メックライフガード",
            body: "急所への損傷を全身へ分散し、残存体力が少ないほど防御力を上昇させる。",
          },
          {
            name: "クイックファイト",
            body: "グローブがガシャコンウェポンと通信して攻撃を最適化し、攻撃と同時に駆除プログラムを流し込む。",
          },
        ],
        arsenal: [
          {
            name: "ガシャコンエッジ",
            body: "高速戦闘に適したナイフ型ガシャコンウェポン。分離パルス発生装置『パルスプリッター』により、バグスターと感染者を分離する。",
          },
          {
            name: "ファントムローブ",
            body: "防弾加工された首元のマント。防火、耐水、絶縁性に優れ、風による揺らぎの音まで消す。",
          },
        ],
        finishers: [{ name: "コレクトクリティカルストライク", body: "仮面ライダーアルゲノムの必殺技。" }],
      },
    ],
    civilian: {
      name: "紅城真守",
      kicker: "変身者",
      body: "幻想郷を救った紅魔館の執事。仮面ライダーアルゲノムとして戦う。",
      cv: "石川界人",
    },
  },
  {
    id: "over-zeztz",
    no: "07",
    name: "OVER ZEZTZ",
    ja: "オーバーゼッツ",
    person: "ジェームズ・スミス",
    enPerson: "JAMES SMITH",
    epithet: "もう一人のセヴン",
    tone: "#32e1d0",
    img: "/rider-profile-over-zeztz.jpeg",
    pos: "50% 8%",
    civilianImg: "/character-james-20260829.jpg",
    civilianPos: "50% 8%",
    title: "英国支部から派遣された、最強のエージェント。",
    quotes: [
      "My name is Code Number Seven.",
      "Nice to meet you… but I’m about to erase you.",
      "So, goodbye. I'm on it.",
    ],
    facts: [
      { dt: "NAME", dd: "James Smith" },
      { dt: "CODE", dd: "セヴン" },
      { dt: "AGE", dd: "28歳" },
      { dt: "SEX", dd: "男性" },
      { dt: "HEIGHT", dd: "185cm" },
      { dt: "AFFILIATION", dd: "CODE英国支部" },
      { dt: "OCCUPATION", dd: "エージェント" },
    ],
    sections: [
      {
        no: "01",
        kicker: "CODEでの任務",
        title: "軽口を飛ばしながら、任務を遂行する。",
        body: [
          "コードナンバー・セヴンを名乗るCODE英国支部のエージェント。陽気な軽口を飛ばしながらも任務に最適な手段を選び、改良型ゼッツシステムを駆る。近接戦闘と銃器の扱いから潜入、解析、情報回収まで、一人でこなす。",
          "かつてナイトメアに妻ヴィクトリアと娘エマを奪われた過去を持つ。ハイクによりゼッツドライバーへ反管理権限と仮想円環を組み込まれ、天守閣決戦では『エクスプロム』へ覚醒してフリートの愛刀《天智》を粉砕した（怪作の夢で活動するCODEのセブン＝万津莫とは別世界の同機関エージェントにあたる）。",
        ],
      },
      {
        no: "02",
        kicker: "支援装備",
        title: "戦闘・潜入・解析を支えるCODE装備。",
        body: [
          "ゼッツフォン、ゼッツカメラ、ゼッツセンサー、ゼッツライセンスを任務に用いる。エージェントとしての身分と装備を伴い、世界の境界を越えて活動する。",
          "ロシア支部長レスターからのエニグマSOSを解読して異変を察知。CODE英国支部防衛戦では禁忌の『エクスプロム』を自力で克服すると誓って封印し、開発班が死守した『カスタメアカプセム』を地下要塞へ残したままストーンヘンジへ転移した。『フィジカムインパクト』から空中で『フィジカムトランスフォーム』へ切り替え、伸縮する腕でヴァルグを拘束した。『亡界』を盗んだ真守が感電して落下すると、『フィジカムウイング』に変身。『レムウイング』を広げ、空中で真守を抱き留めたが、翼が凍って砕け、二人は氷床へ墜落した。",
        ],
      },
    ],
    forms: [
      {
        img: "/rider-profile-over-zeztz.jpeg",
        pos: "50% 8%",
        system: "ゼッツドライバー × フィジカムインパクトカプセム",
        name: "オーバーゼッツ",
        sub: "フィジカムインパクト",
        calls: ["グッドモーニング！ ライダー！", "ゼ・ゼ・ゼッツ！", "インパクト！"],
        stats: [
          { dt: "HEIGHT", dd: "200.5cm" },
          { dt: "WEIGHT", dd: "97.7kg" },
          { dt: "PUNCH", dd: "17.7t" },
          { dt: "KICK", dd: "37.7t" },
          { dt: "JUMP", dd: "27.7m" },
          { dt: "100m", dd: "1.7秒" },
        ],
        abilities: [
          {
            name: "フィジカムマスク",
            body: "オブザームロッドで環境観測、レッドオプチカムで視力強化、レッドシグナムで生体測定を行う。",
          },
          {
            name: "クラッシャム",
            body: "濃酸素吸入で疲労回復、集中力、判断力、睡眠を向上させる。",
          },
          {
            name: "インパクトレムアーム／レッグ",
            body: "腕で強力パンチ、脚で衝撃波を伝播させ崩壊攻撃を行う。",
          },
        ],
        arsenal: [
          { name: "ブレイカムゼッツァー", body: "可変武器。さまざまな形態に切り替える。" },
          { name: "ワルサーP38", body: "1938年ドイツ陸軍採用の自動式拳銃。ジェームズの愛用品。" },
        ],
        finishers: [
          { name: "インパクトバニッシュ", body: "フィジカムインパクトの必殺技。" },
          { name: "インパクトオーバーバニッシュ", body: "フィジカムインパクトの超必殺技。" },
        ],
      },
      {
        img: "/rider-over-zeztz-explom-20261019-v2.jpeg",
        pos: "50% 8%",
        system: "ゼッツドライバー",
        name: "オーバーゼッツ",
        sub: "エクスプロム",
        theme: "explom",
        calls: [
          "アメイジング！ ライダー！",
          "ゼッツ！ゼッツ！ゼッツ！",
          "オーバー！",
          "エクスプロム！",
        ],
        overview: ["炸ける"],
        stats: [
          { dt: "HEIGHT", dd: "205.9cm（est.）" },
          { dt: "WEIGHT", dd: "110.0kg（est.）" },
          { dt: "PUNCH", dd: "77.7〜t（est.）" },
          { dt: "KICK", dd: "77.7〜t（est.）" },
          { dt: "JUMP", dd: "50.5m（ひと跳び est.）" },
          { dt: "100m", dd: "1.0秒（100m est.）" },
        ],
        finishers: [
          {
            name: "エクスプロムスマッシュ",
            body: "蓄積されていた全ての衝撃を炸裂させ、圧倒的な破壊力をさらに最大化する必殺技。",
          },
        ],
        arsenal: [
          {
            name: "エクスプロムカプセム",
            body: "ジェームズ・スミスが自らのナイトメアの力から生み出した炸裂を司る夢を叶える特殊なカプセム。",
          },
          {
            name: "ゼッツドライバー",
            body: "仮面ライダーオーバーゼッツのドライバー。エクスプロムカプセムを使用することで、従来型カプセムの壁を超えた固有能力を引き出して仮面ライダーオーバーゼッツ エクスプロムへの変身を可能とする。",
          },
        ],
        abilities: [
          {
            name: "エクスプロムマスク — クリムゾンオブザームロッド",
            body: "エクスプロムマスクの観測装置。変身者に内在するナイトメアの持つ超感覚器を利用して任務遂行を最適化するための周辺環境情報を収集する。",
          },
          {
            name: "エクスプロムマスク — ベリルオプチカム",
            body: "エクスプロムマスクの複眼。変身者に内在するナイトメアの視覚を利用した超視力により対象が持つ根源的な力場を感知し、崩壊点を見極めることが可能。",
          },
          {
            name: "エクスプロムマスク — ベリルシグナム",
            body: "エクスプロムマスクの精密測定装置。ナイトメアの力との融合係数を測定して変身継続性を診断する。その結果、変身解除を実行する場合もある。",
          },
          {
            name: "エクスプロムマスク — ロバストクラッシャム",
            body: "エクスプロムマスクの口。非常に堅牢な装甲に覆われており、ゼッツドライバーから供給される次元流体「エクスプロムゲイム」を取り込むことで変身者に負荷がかかるほどの肉体強化を行う。",
          },
          {
            name: "オーバーゼッツネイキッド",
            body: "オーバーゼッツ エクスプロムの強化被膜。粒子状の暗黒物質が全身を包み込むことで変身者に内在するナイトメアの力を具現化し、外部から受けた衝撃を「エクスプロムゲイム」へと変換、蓄積する。",
          },
          {
            name: "エクスプロムレッグ",
            body: "オーバーゼッツ エクスプロムの脚部。圧倒的な破壊力をさらに最大化する必殺技「エクスプロムスマッシュ」の発動により、蓄積されていた全ての衝撃を炸裂させる。",
          },
          {
            name: "アメイジングマスキュラー",
            body: "オーバーゼッツ エクスプロムの能力変換デバイス。変身者に内在するナイトメアの力を引き出して自らを破裂しかねないほどの圧倒的な破壊力を生み出す。",
          },
          {
            name: "オーバーゼッツゲイムライン",
            body: "オーバーゼッツ エクスプロムの能力増強路。ゼッツドライバーに装填されたエクスプロムカプセムの固有能力を次元流体化した「エクスプロムゲイム」を全身に供給し、変身者に負荷がかかるほどの肉体強化を施しつつ、変換された衝撃を蓄える。",
          },
          {
            name: "エクスプロムアーム",
            body: "オーバーゼッツ エクスプロムの腕部。ナイトメアの力から生まれた破壊力を衝動のままに発揮して拳1つで対象を崩壊させる。また、圧倒的な破壊力をさらに最大化する必殺技「エクスプロムスマッシュ」の発動により、蓄積されていた全ての衝撃を炸裂させる。",
          },
        ],
      },
      {
        // Owner's official spec (2026-10-24), verbatim. Set in a mechanical
        // face (styles-form-signature.css, data-form-theme="custom").
        img: "/overzetts-custom-20261024/rider-over-zeztz-custom.jpeg",
        pos: "50% 8%",
        recordImg: "/overzetts-custom-20261024/rider-over-zeztz-custom-action.jpeg",
        system: "ゼッツドライバー × カスタメアカプセム",
        name: "オーバーゼッツ",
        sub: "カスタム",
        theme: "custom",
        calls: ["アタッチメント！ライダー！", "ゼッツ！ゼッツ！ゼッツ！オーバー！", "カスタム！"],
        stats: [
          { dt: "HEIGHT", dd: "200.5cm（est.）" },
          { dt: "WEIGHT", dd: "107.7kg（est.）" },
          { dt: "PUNCH", dd: "40.71t（est.）" },
          { dt: "KICK", dd: "63.71t（est.）" },
          { dt: "JUMP", dd: "40.71m（ひと跳び est.）" },
          { dt: "100m", dd: "1.5秒（100m est.）" },
        ],
        finishers: [
          {
            name: "カスタム・オーバーカミング",
            body: "仮面ライダーオーバーゼッツ カスタムの必殺技。",
          },
        ],
        arsenal: [
          {
            name: "カスタメアカプセム",
            body: "CODEイギリス支部のエンジニア達が開発した四つの属性の夢を叶え、制御する特殊なカプセム。",
          },
          {
            name: "ゼッツドライバー",
            body: "仮面ライダーオーバーゼッツのドライバー。カスタメアカプセムを使用することで、仮面ライダーオーバーゼッツ カスタムへの変身を可能とする他、従来型カプセムの壁を超えた四つの属性の固有能力を引き出すことが可能。",
          },
        ],
        abilities: [
          {
            name: "インパクト",
            group: "フィジカム（身体能力）",
            tone: "#ff4a4a",
            body: "カスタムアーマーの機能を強化し、装着者の身体能力を大幅に向上させる。また、装着者の意思に応じて、負傷した部位や破損した装甲を圧縮・変形させ、外骨格として機能させることが可能。これにより、身体の動作を補助するとともに、装着者にかかる衝撃を緩和し、戦闘能力の低下を抑制する。",
          },
          {
            name: "ウィング",
            group: "フィジカム（身体能力）",
            tone: "#ff4a4a",
            body: "リベリティケープを翼状の追加装備「CW7.0」へと変形させ、自在な飛行能力を獲得する。完璧なボディコントロールとバランス制御により、空気の流れを的確に捉え、揚力と推進力を生み出すことで、空中を自在に舞うことが可能。また、翼を広げたまま羽ばたかずに滑空することで、エネルギー消費を最小限に抑えながら長距離飛行を実現する。",
          },
          {
            name: "トランスフォーム",
            group: "フィジカム（身体能力）",
            tone: "#ff4a4a",
            body: "カスタムアーマーの変形機構を起動し、装甲の形状や構造を変化させることで、状況に応じた戦闘形態へ移行する。また、カスタムゲイムを利用してナノマシンを構築し、背部に触手型の機械腕「プロテムアーム」を追加武装として生成する。複数の機械腕を自在に操ることで、攻撃・防御・捕縛など、多方向からの立体的な戦闘を可能にする。",
          },
          {
            name: "ストリーム",
            group: "テクノロム（文明技術）",
            tone: "#3f8cff",
            body: "カスタムアーマーに水を吸収・貯蔵し、高水圧のレーザーや弾丸として射出するほか、優れた防水機能を発揮する。また、カスタムゲイムラインを風力へ変換することで、周囲の空気を軽度に操作することも可能。",
          },
          {
            name: "マシーナリー",
            group: "テクノロム（文明技術）",
            tone: "#3f8cff",
            body: "手甲およびドローンから複数のワイヤーを射出し、対象や周囲の構造物に接続する。ワイヤーを高速で巻き取ることで、対象への急速接近や立体的な高速移動を可能にするほか、敵に巻き付けて拘束することもできる。また、カスタムゲイムによって構築されたナノマシンを用いて、クロウアーム型追加武装「カスタムクロウ」を生成し、鋭い爪を備えた機械腕による攻撃や捕縛を可能にする。さらに、前腕部・両肩部・大腿部に搭載された発射機構から追尾式小型ミサイルやフレアを射出し、遠距離攻撃や敵の追尾・誘導への対抗を行う。",
          },
          {
            name: "プロジェクション",
            group: "テクノロム（文明技術）",
            tone: "#3f8cff",
            body: "カスタムアーマーの両肩から小型ドローンを展開し、実体を持たない仮想投影体「ダミープロジェクター」を生成する。オーバーゼッツ カスタムの姿を投影することで敵の視覚を欺き、位置や攻撃対象を錯乱させる。さらに、展開した小型ドローンにはワイヤーおよび小型ミサイルの発射機能も備わっており、投影による撹乱と並行して、敵への急速接近や遠距離攻撃を行うことが可能。",
          },
          {
            name: "リカバリー",
            group: "エスプリム（精神力）",
            tone: "#35d46a",
            body: "ナノマシンを含有したミスト「RM77」をカスタムアームから射出し、武器や建造物、装甲の損傷を修復する。さらに、生物の傷を治癒することも可能。",
          },
          {
            name: "バリア",
            group: "エスプリム（精神力）",
            tone: "#35d46a",
            body: "追加武装「エクスディフェンダー」を構築・生成し、10基の盾を自身を取り囲むように展開する。あらゆる方向からの攻撃を防ぐ強固な防御障壁を形成し、外部からの脅威から自身や周囲の対象を守る。",
          },
          {
            name: "ワンダー",
            group: "パラダイム（次元操作）",
            tone: "#a45cff",
            body: "視覚機能にミクロ単位の観測を可能とする精密スコープ機能を付与し、それに連動して微細な対象にも対応できる精密動作性を獲得する。また、カスタムゲイムを利用して攻撃範囲を拡張することで、巨大な敵に対しても有効な攻撃を行うことが可能。",
          },
          {
            name: "グラビティ",
            group: "パラダイム（次元操作）",
            tone: "#a45cff",
            body: "パラダイムの選択時、カスタムゲイムを利用してナノマシンを構築し、両腕に追加武装「カスタムグラビティ」を生成する。この武装に搭載された反重力機構によって、緊急時の空中飛行や姿勢制御を可能にする。さらに、対象に作用する重力を操作し、離れた敵や物体を自身のもとへ引き寄せることができる。",
          },
          {
            name: "カスタムマスク — テクニティオブザームロッド",
            body: "カスタムマスクの観測装置。カスタメアカプセムに内包された人工知能「B.R.I.G.H.T.」によって周辺環境情報を収集・解析し、戦況に応じて任務遂行に最適な四つの属性の能力を変身者に提案、サポートする。",
          },
          {
            name: "カスタムマスク — アナライザーオプチカム",
            body: "カスタムマスクの複眼。カスタメアカプセムで選択された属性の夢の力に応じて光学機能を最適化し、特殊視覚モードへと移行する。これにより、各属性に対応した様々なカプセムの力を最大限に引き出し、自在に行使することを可能とする。",
          },
          {
            name: "カスタムマスク — アナライザーシグナム",
            body: "カスタムマスクの精密測定装置。変身中の生理反応（脳波、呼吸、心拍など）を測定して変身継続性を診断する。その結果、変身解除を実行する場合もある。",
          },
          {
            name: "カスタムマスク — ソリッドクラッシャム",
            body: "カスタムマスクの口。非常に堅牢な装甲に覆われており、特殊多重フィルターを用いた濃酸素吸入により素早い疲労回復効果をはじめ、集中力や判断力、睡眠の質を向上させる。",
          },
          {
            name: "ゼッツエグゾスキム",
            body: "仮面ライダーオーバーゼッツの強化被膜。全身を包み込むことで変身者の内なる力を具現化し、精神と肉体の脆弱性を補完する。",
          },
          {
            name: "カスタムアーマー",
            body: "仮面ライダーオーバーゼッツの特殊装甲。強化改良特殊合金「グドメアナイト」で全身を覆うことで、ゼッツエグゾスキム単体では防ぎきれない強大な攻撃や、変身者の精神と肉体を脅かす極限の負荷からその身を保護する。",
          },
          {
            name: "リベリティケープ",
            body: "仮面ライダーオーバーゼッツのカスタム装備。強化改良特殊合金「グドメアナイト」を用いたナノマシンが搭載されており、カスタメアカプセムで選択された属性の夢の力に応じて形状や構造を自在に変化させることが可能。装甲の修復や防御機能の補助など、多彩な用途に対応し、戦闘状況に応じてオーバーゼッツの能力を最大限に引き出す。",
          },
          {
            name: "カスタムレッグ",
            body: "仮面ライダーオーバーゼッツ カスタムの脚部。カスタメアカプセムで選択された属性の夢の力に応じて機能を変化させ、飛行能力の獲得や跳躍力・機動力の強化など、多彩な能力を発揮する。また、必殺技発動時には、脚部の加速装置「エクステンションブースター」によって加速し、四つの属性の夢を融合させた力で対象を崩壊させる。",
          },
          {
            name: "セパレートプロテクター",
            body: "オーバーゼッツ カスタムの能力変換デバイス。改変された事象や空間などを詳細に分析し、身体能力、文明技術、精神力、次元操作の四つの属性の夢の能力を統合、変換し、本来あるべき状態に再構築する。また、この力を応用することでナイトメアと一体化した夢主を救出することも可能。",
          },
          {
            name: "ゼッツゲイムライン",
            body: "オーバーゼッツ カスタムの能力増強路。ゼッツドライバーに装填されたカスタメアカプセムの固有能力を次元流体化した「カスタムゲイム」を全身に供給し、選択された夢の力に応じて身体能力を最適化することで、多彩な能力を発揮する。",
          },
          {
            name: "カスタムアーム",
            body: "オーバーゼッツ カスタムの腕部。カスタメアカプセムで選択された属性の夢の力に応じて機能を変化させ、リカバリーミストの射出などの多彩な能力を発揮する。",
          },
        ],
      },
    ],
    civilian: {
      name: "ジェームズ・スミス",
      kicker: "変身者",
      body: "CODE英国支部から派遣されたエージェント。コードナンバーはセヴン。",
    },
  },
  {
    id: "cipher",
    no: "08",
    name: "CIPHER",
    ja: "サイファー",
    person: "リュシアン・ヴァレール",
    enPerson: "LUCIEN VALÈRE",
    epithet: "SCARS特務情報官",
    tone: "#f05bcf",
    img: "/rider-cipher.jpeg",
    pos: "50% 8%",
    civilianImg: "/civilian-cipher.jpeg",
    civilianPos: "50% 20%",
    title: "SCARS特務情報官",
    quotes: [
      "信用なんて要らねえよ。俺が仕事を終わらせるまで、敵だと思ってろ",
      "俺は媚びねぇ…俺に踏み込んで来んな",
      "そうやって俺達は、延々と滅亡の未来を辿る運命か…！",
    ],
    facts: [
      { dt: "NAME", dd: "リュシアン・ヴァレール" },
      { dt: "AGE", dd: "30歳" },
      { dt: "GENDER", dd: "男性" },
      { dt: "NATIONALITY", dd: "フランス" },
      { dt: "HEIGHT", dd: "186.2cm" },
      { dt: "WEIGHT", dd: "78.4kg" },
      { dt: "AFFILIATION", dd: "SCARS" },
      { dt: "ROLE", dd: "特務情報官" },
      { dt: "CV", dd: "内山昂輝" },
    ],
    sections: [
      {
        no: "01",
        kicker: "SCARSでの立場",
        title: "スカーズに所属する、謎の男。",
        body: ["正体不明の組織『スカーズ』で特務情報官を務める、謎の男。"],
      },
      {
        no: "02",
        kicker: "潜入時の判断",
        title: "相手にどう見られているかを、正確に把握する。",
        body: [
          "徹底したプロフェッショナル。目的、必要情報、成功条件、撤退条件を常に切り分け、感情的な好悪を任務判断へ混ぜることを嫌う。愛想を振り撒かず、信用を獲得すること自体にも興味を示さない。潜入で重要なのは好かれることではなく、《相手が自分をどういう人物だと思っているかを把握し、その認識から逸脱しないこと》だと考えているからだ。",
          "そのため必要とあれば敵を助け、味方を攻撃し、故意に任務を失敗し、時には本当に仲間へ損害を与える判断すら行う。",
        ],
      },
      {
        no: "03",
        kicker: "犠牲への考え方",
        title: "準備不足の犠牲を、必要な犠牲と呼ばない。",
        body: [
          "無関係な人間を使い捨てることを極端に嫌う。任務上どうしても避けられなかった犠牲と、自分たちの無能や準備不足が生んだ犠牲を同じ言葉で処理する者へは、露骨な嫌悪を向ける。「必要な犠牲だった、で報告書を閉じる奴は大体ただの馬鹿だ」という言葉には、損失を数字へ変換して責任から逃げる態度への拒絶が表れている。",
        ],
      },
      {
        no: "04",
        kicker: "ベルと悠真との関係",
        title: "ベルとは情報を共有し、悠真には敵意を演じる。",
        body: [
          "口調は冷静だが、育ちの良いフランス人らしい言葉遣いからは少し遠く、親しい相手ほど口が悪くなる。特にベルとは旧知のため容赦がない。ベル側も彼の態度には慣れており、互いに悪態を吐きながら必要な情報だけは正確に交換する。",
          "悠真に対しては潜入任務の都合上、長期間明確な敵意を演じる。それは演技ではあるが、彼自身も悠真の危うい自己犠牲性には苛立ちを覚えており、本気で批判する。南極のSCARS拠点で帰還した偽りのダンテの異変を見抜き『暫定“犬”』の出現を記録した一方、CODE英国支部防衛戦には姿を見せず、ヴァルグという世界規模の脅威の裏で独自の潜入と観測を続けている。",
        ],
      },
      {
        no: "05",
        kicker: "サイファーシステム",
        title: "偽装と経路追跡で、敵の判断を狂わせる。",
        body: [
          "サイファーシステムは潜入、偽装、情報収集、対組織工作を主目的として開発された。認証信号の偽装、能力や命令の経路追跡、位置情報などへの偽信号の混入によって、《情報的不確定性》を利用して戦う。",
          "潜入継続が不可能となった場合、あるいは対象の確実な排除が必要な場合にはブラックサイトへ移行。偽装へ割り当てていた演算資源とEMPの大部分を身体駆動、武装、敵解析へ転用する。",
        ],
      },
    ],
    forms: [
      {
        img: "/rider-cipher.jpeg",
        pos: "50% 8%",
        system: "サイファードライバー × プロキシコア",
        name: "サイファー",
        calls: ["CIPHER IN!", "ROLLOUT!", "CIPHER!", "ON EARTH!?"],
        overview: [
          "リュシアンがREALMSフランス本部で極秘開発された『サイファードライバー』と『プロキシコア』を使用して変身する仮面ライダー。通常のREALMS SYSTEMが直接戦闘と異常存在対処を目的とするのに対し、潜入、偽装、情報収集、対組織工作を主目的に設計された。",
          "純粋な性能だけでもディルクルムサーガやヴィンクルムサーガにも迫る戦闘力を持つが、本領は単純な数値ではなく《情報的不確定性》を利用した戦闘。",
        ],
        stats: [
          { dt: "HEIGHT", dd: "211.8cm" },
          { dt: "WEIGHT", dd: "88.6kg" },
          { dt: "PUNCH", dd: "68.8t" },
          { dt: "KICK", dd: "118.6t" },
          { dt: "JUMP", dd: "128.8m" },
          { dt: "100m", dd: "0.18秒" },
          { dt: "CALCULATION", dd: "7200TOPS / 96Core" },
          { dt: "AI", dd: "SPECTRE" },
          { dt: "EMP", dd: "2400E" },
        ],
        abilities: [
          {
            name: "SPOOF",
            body: "対象の認証信号、通信形式、権限署名を解析し、限定的な偽装信号を生成する。",
          },
          {
            name: "TRACE",
            body: "敵が能力や命令を行使した際、処理の発生源と対象までの経路を追跡する。通信、エネルギー、管理権限、戦闘命令を流れとして捉え、攻撃すべき中継点や情報源を特定する。",
          },
          {
            name: "PROXY",
            body: "自身の位置情報、敵対判定、通信発信点などへ複数の偽信号を混入する。高度な解析能力を持つ敵ほど大量の情報を処理する必要が生じるため、逆に判断負荷が増大する場合がある。",
          },
        ],
        finishers: [
          {
            name: "サイファーエンター",
            body: "『CIPHER ENTER！』\n\n『TRACE』で対象の視線、照準、攻撃予測を解析した後、『PROXY』によって複数方向へ偽の突入情報を生成して発動。敵の認識上では複数のライダーキックが同時に接近する中、サイファー本体は側方を通過するように跳躍し、空中で身体を反転させながら背後方向へ蹴撃を放つ。接触直前に偽信号を一斉消去し、本物の位置を再認識される前に命中させるライダーキック。",
          },
        ],
      },
      {
        img: "/rider-cipher-blacksite.jpeg",
        pos: "50% 7%",
        system: "サイファードライバー × プライムコア",
        name: "サイファー・ブラックサイト",
        sub: "BLACKSITE",
        calls: ["CIPHER IN!", "ROLLOUT!", "ERASE THE TRACE!", "BLACKSITE!", "FOCUS ON!"],
        overview: [
          "リュシアンがREALMSフランス本部で極秘開発された『サイファードライバー』と『プライムコア』を使用して変身する仮面ライダー。潜入継続が不可能となった場合、または対象を確実に排除しなければ任務を達成できない場合に移行する強襲戦闘形態である。",
          "SPOOFやPROXYなどへ割り当てられていた演算資源及びEMPの大部分を身体駆動、武装、敵解析へ転用し、戦闘能力を飛躍的に向上させる。短時間であればエクスプリームサーガやレルムレジェンズ級の相手とも正面から交戦可能。ただし、純粋な総合戦闘性能ではエクスプリームサーガ・ウルトラを大幅に下回る。",
        ],
        stats: [
          { dt: "HEIGHT", dd: "217.8cm" },
          { dt: "WEIGHT", dd: "108.8kg" },
          { dt: "PUNCH", dd: "176.8t" },
          { dt: "KICK", dd: "248.8t" },
          { dt: "JUMP", dd: "188.8m" },
          { dt: "100m", dd: "0.045秒" },
          { dt: "CALCULATION", dd: "18000TOPS / 144Core" },
          { dt: "AI", dd: "SPECTRE BLACK" },
          { dt: "EMP", dd: "5200E" },
        ],
        abilities: [
          {
            name: "BLACKOUT",
            body: "敵の視覚、通信、照準、能力発動補助へ流入する情報を一時的に分断する。完全な能力封印ではなく、情報入力と出力の間へ僅かな遅延を生じさせ、数瞬だけで致命的な間合いへ侵入する。",
          },
          {
            name: "BURN NOTICE",
            body: "潜入任務中に取得した対象の戦闘情報を一括解放し、現在の敵へ特化した戦闘プロファイルを構築する。長期間観測した相手ほど攻略精度が高い一方、未観測の敵への恩恵は少なく、未知への適応力はレルムレジェンズなどに劣る。",
          },
        ],
        finishers: [
          {
            name: "サイファーコンカー",
            body: "『CIPHER CONQUER！』\n\n『BURN NOTICE』で対象の攻撃認識条件を解析し、『BLACKOUT』によって自身の加速、敵対信号、必殺技反応を通常動作として誤認させて発動。真正面から高速接近した後、間合い寸前で垂直に跳躍し、対象の頭上を越えながら身体を前方へ反転。逆さの姿勢から斜め下へ高出力の回転蹴りを叩き込み、接触直前まで防御及び回避判断を遅延させた状態で命中させるライダーキック。",
          },
        ],
      },
      {
        // The owner's record of 2026-12-04 with its two pictures
        // (src/lib/cipher-ragnarok-profile.ts holds the text as supplied): the
        // call, the spec table and every chapter are read from it, in the
        // owner's order, each chapter under its own title. The pill keeps the
        // label the form had while its record was sealed.
        img: "/rider-cipher-ragnarok.jpeg",
        pos: "50% 6%",
        system: "エクスサーガドライバー × ラグナロクコア",
        name: "サイファー　ラグナロク",
        pill: "ラグナロク",
        formerId: "form-record-sealed",
        calls: CIPHER_RAGNAROK_CALLS,
        overview: cipherRagnarokSection("概要"),
        stats: CIPHER_RAGNAROK_STATS,
        abilities: CIPHER_RAGNAROK_CHAPTERS.flatMap((chapter) =>
          cipherRagnarokRecord(chapter).map((entry) => ({
            ...entry,
            group: chapter,
            tone: "var(--rider-tone)",
          })),
        ),
        finishers: cipherRagnarokRecord("必殺技"),
        // The owner's two titles (《 》), without the 仮面ライダー every name
        // here leaves to its prefix.
        gallery: [
          { img: "/rider-cipher-ragnarok.jpeg", pos: "50% 6%", name: "サイファー　ラグナロク" },
          {
            img: "/rider-cipher-ragnarok-gun-unified.jpeg",
            pos: "50% 6%",
            name: "サイファー　ラグナロク・ガン・ユニファイド",
          },
        ],
      },
    ],
    civilian: {
      name: "リュシアン・ヴァレール",
      kicker: "変身者",
      body: "SCARSの特務情報官。潜入と偽装、情報収集を専門とする。",
      cv: "内山昂輝",
    },
  },
];

function formsShareName(forms: RiderDossierForm[]) {
  const first = forms[0]?.displayName ?? forms[0]?.name;
  return forms.length > 1 && forms.every((form) => (form.displayName ?? form.name) === first);
}

function RiderFormPills({
  forms,
  owner,
  partner = false,
  sealedForm,
}: {
  forms: RiderDossierForm[];
  owner?: string;
  partner?: boolean;
  sealedForm?: RiderDossier["sealedForm"];
}) {
  const rail = useRef<HTMLElement>(null);
  const router = useRouter();
  const [fragment, setFragment] = useState("");
  const samePickupName = formsShareName(forms);

  // The server never sees the fragment. Read it after hydration, then follow
  // native fragment links and the router's push/replace and history traversals.
  useEffect(() => {
    const sync = (hash: string) => {
      try {
        setFragment(decodeURIComponent(hash.replace(/^#/, "")));
      } catch {
        setFragment("");
      }
    };
    const readHash = () => sync(window.location.hash);
    readHash();
    window.addEventListener("hashchange", readHash);
    const unsubscribe = router.history.subscribe(({ location }) => sync(location.hash));
    return () => {
      window.removeEventListener("hashchange", readHash);
      unsubscribe();
    };
  }, [router]);

  useEffect(() => {
    const nav = rail.current;
    const current = nav?.querySelector("a[aria-current]");
    if (!nav || !current) return;
    // The orbit may still have the records hidden on a cold arrival. Reveal
    // the link once the rail has a width, without moving the page or focus.
    const reveal = () => revealFormPill(nav, nav.querySelector("a:focus-visible") ?? current);
    reveal();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(reveal);
    observer.observe(nav);
    observer.observe(current);
    return () => observer.disconnect();
  }, [fragment]);

  return (
    <nav
      ref={rail}
      className="dossier-form-pills"
      onFocus={(event) => {
        if (event.target.matches("a:focus-visible")) {
          revealFormPill(event.currentTarget, event.target);
        }
      }}
      aria-label={owner ? `${owner}のフォーム切替` : "フォーム切替"}
    >
      {forms.map((form, index) => {
        const id = `${partner ? "partner-form" : "form-record"}-${index + 1}`;
        const current = fragment === id || (!sealedForm && fragment === form.formerId);
        return (
          <a
            key={id}
            href={`#${id}`}
            aria-current={current ? "location" : undefined}
          >
            <i aria-hidden="true">{String(index + 1).padStart(2, "0")}</i>
            <b>
              <NameText
                value={
                  form.pill ??
                  (samePickupName ? form.sub : undefined) ??
                  form.displayName ??
                  form.name
                }
                seams
              />
            </b>
          </a>
        );
      })}
      {sealedForm ? (
        <a
          href="#form-record-sealed"
          className="is-sealed"
          aria-current={fragment === "form-record-sealed" ? "location" : undefined}
        >
          <i aria-hidden="true">{String(forms.length + 1).padStart(2, "0")}</i>
          <b>
            <NameText value={sealedForm.pill} seams />
          </b>
        </a>
      ) : null}
    </nav>
  );
}

// The form this rider can take too (owner, 2026-12-04): the rider's own
// picture leads to the form's page, to the block where the rider stands (as
// the Final Stage card leads to its form's section). One card, the same on
// both files, in the special-site card's markup; it sits in #special-site,
// the part the file's orbit already knows. The title is the form's name alone.
type SQuasarEntry = (typeof TELOBOROS_TRIO)[number];
function SQuasarCard({ entry }: { entry: SQuasarEntry }) {
  return (
    <article className="rider-special-site-card rider-s-quasar-card">
      <div className="rider-special-site-visual">
        <img
          src={entry.portrait}
          srcSet={entry.srcSet}
          sizes="(min-width: 1100px) 520px, 100vw"
          alt={entry.alt}
          style={{ objectPosition: "50% 0%" }}
          width={TELOBOROS_TRIO_SIZE.width}
          height={TELOBOROS_TRIO_SIZE.height}
          loading="lazy"
          decoding="async"
          fetchPriority="low"
        />
      </div>
      <div className="rider-special-site-copy">
        <h2 id="rider-s-quasar-title">
          <b>
            <DisplayName value="エスクエーサー" />
          </b>
        </h2>
        <q>{TELOBOROS_TRIO_LINE}</q>
        <GuardedLink
          to="/rexonance-saga-s-quasar"
          hash={TELOBOROS_TRIO_ID}
          assets={TELOBOROS_SAGA_ENTER_ASSETS}
          className="rider-special-site-link"
          aria-label="特設サイトへ：レルムとサイファーのエスクエーサー"
        >
          <span>特設サイトへ</span>
          <i aria-hidden="true">↗</i>
        </GuardedLink>
      </div>
    </article>
  );
}

export function RiderPage({ id }: { id: string }) {
  useWorldMode();
  const rider = RIDER_DOSSIERS.find((r) => r.id === id) ?? RIDER_DOSSIERS[0];
  const nightmareRef = useRef<HTMLDialogElement>(null);
  // Hero, form pictures, cards and pickups ask once more after a failed load.
  const pageRef = useRef<HTMLElement>(null);
  useImageRecovery(pageRef);
  useRiderFormHistory(pageRef);
  const cancelNightmareScrollReset = useRef<(() => void) | null>(null);
  useEffect(
    () => () => {
      cancelNightmareScrollReset.current?.();
      cancelNightmareScrollReset.current = null;
    },
    [],
  );
  const resetNightmareScroll = () => {
    const dialog = nightmareRef.current;
    if (dialog) resetPickupScroll(dialog, [".rider-nightmare-dialog-panel"]);
  };
  const openNightmare = () => {
    const dlg = nightmareRef.current;
    if (!dlg) return;
    cancelNightmareScrollReset.current?.();
    try {
      dlg.showModal();
    } catch {
      /* already open */
    }
    cancelNightmareScrollReset.current = settlePickupScroll(
      dlg,
      [".rider-nightmare-dialog-panel"],
      () => {
        dlg.focus({ preventScroll: true });
      },
    );
  };
  const closeNightmare = () => {
    cancelNightmareScrollReset.current?.();
    cancelNightmareScrollReset.current = null;
    nightmareRef.current?.close();
  };
  const primaryForm = rider.forms[0];
  useDialogHistoryDismiss(nightmareRef, closeNightmare);
  const partnerForms = rider.partner?.forms ?? [];
  const pickupForms =
    rider.id === "saga"
      ? rider.forms.filter((form) => form.featuredPickup)
      : rider.id === "cipher"
        ? rider.forms
        : rider.id === "leddic"
          ? rider.forms
          : rider.id === "over-zeztz"
            ? rider.forms
            : primaryForm
              ? [primaryForm]
              : [];
  const sQuasar = TELOBOROS_TRIO.find((entry) => entry.id === rider.id);
  const samePickupName = formsShareName(pickupForms);
  const samePartnerName = formsShareName(partnerForms);
  return (
    <main
      ref={pageRef}
      className="manager-page rider-dossier-page dg-focus-scope"
      data-rider={rider.id}
      data-plate={plateTone(rider.civilianImg)}
      style={{
        ...plateStyle(rider.civilianImg),
        ["--manager-accent" as string]: rider.tone,
        ["--manager-accent-soft" as string]: rider.tone,
        ["--rider-tone" as string]: rider.tone,
        ["--archive-accent" as string]: rider.tone,
        ["--archive-accent-soft" as string]: rider.tone,
        ["--future-hud-primary" as string]: rider.tone,
      }}
    >
      <div className="manager-ambient" aria-hidden="true">
        <div className="manager-grid" />
        <div className="manager-glow" />
      </div>
      {/* A file shows no file line in its top bar (2026-10-23, the dossier
          sheets); the label names the brand link's way back. */}
      <DossierTopbar
        fileLabel={`${rider.civilian.name}の資料`}
        returnHash="riders-return"
        returnLabel="ライダー一覧へ戻る"
      />
      <i className="dg-rail" aria-hidden="true" />
      <section className="manager-hero" id="dossier-profile">
        <div className="manager-portrait-column">
          <div className="manager-portrait-frame">
            <img
              src={rider.civilianImg}
              {...dossierImage(rider.civilianImg)}
              {...riderPortraitImage(rider.civilianImg)}
              alt={`${rider.civilian.name}の変身前ビジュアル`}
              style={{
                objectPosition: `var(--dossier-portrait-position, ${rider.civilianPos ?? "center"})`,
                objectFit: "var(--dossier-portrait-fit, cover)" as CSSProperties["objectFit"],
              }}
              loading="eager"
              decoding="async"
              fetchPriority="high"
            />
            <i className="dossier-arrive-scan" aria-hidden="true" />
          </div>
        </div>
        <div className="manager-introduction">
          <header className="dossier-identity">
            {/* The file's numeral, drawn in outline over the name as on the
                end card (decorative: the name is the heading). */}
            <span className="dossier-file-numeral" aria-hidden="true">
              {rider.no}
            </span>
            <h1 id="main" tabIndex={-1} data-skip-native-target="">
              <span
                className="manager-display-name"
                style={{ ["--name-len" as string]: [...rider.civilian.name].length }}
              >
                <NameText value={rider.civilian.name} />
              </span>
            </h1>
            <p className="manager-title"># {rider.epithet}</p>
          </header>
          <div className="manager-quotes">
            {rider.quotes.map((q) => (
              <Quote key={q} text={q} />
            ))}
          </div>
          <dl className="manager-facts">
            {rider.facts.map((f) => (
              <div key={f.dt}>
                <dt>{f.dt}</dt>
                <dd>
                  <NameText value={f.dd} seams />
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
      <DossierReader name={rider.civilian.name} identity forms={pickupForms.length > 0} />
      <section
        className={`rider-archive-identity-records${rider.nightmare ? " has-nightmare" : ""}${rider.partner ? " has-partner" : ""}`}
        id="identity-records"
        aria-label={rider.partner ? "変身前記録と相棒記録" : "変身前記録"}
      >
        <figure className="rider-archive-civilian">
          <div className="rider-archive-civilian-visual">
            <img
              src={rider.civilianImg}
              srcSet={
                rider.id === "over-zeztz"
                  ? "/character-james-20260829.webp"
                  : dossierImage(rider.civilianImg).srcSet
              }
              sizes="(max-width: 760px) 92vw, (max-width: 1120px) 44vw, 520px"
              alt=""
              style={{ objectPosition: rider.civilianPos }}
              loading="lazy"
              decoding="async"
              fetchPriority="low"
            />
            <i className="rider-archive-civilian-shade" />
          </div>
          <figcaption>
            <p>{rider.civilian.kicker}</p>
            <small>変身前の姿</small>
            <h2>{rider.civilian.name}</h2>
            <p>{rider.civilian.body}</p>
            {rider.civilian.cv ? <p>CV {rider.civilian.cv}</p> : null}
          </figcaption>
        </figure>
        {rider.partner ? (
          <figure id="partner-record" className="rider-archive-civilian rider-partner-card">
            <div className="rider-archive-civilian-visual">
              <img
                src={rider.partner.image}
                {...dossierImage(rider.partner.image)}
                alt={`${rider.partner.name}の人物ビジュアル`}
                style={{ objectPosition: rider.partner.pos }}
                loading="lazy"
                decoding="async"
                fetchPriority="low"
              />
              <i className="rider-archive-civilian-shade" />
            </div>
            <figcaption>
              <p>{rider.partner.kicker}</p>
              <small>{rider.partner.tag}</small>
              <h2>
                <NameText value={rider.partner.name} />
              </h2>
              <q className="rider-partner-call">{rider.partner.call}</q>
              <div className="rider-partner-copy">
                {rider.partner.body.map((paragraph) => (
                  <p key={paragraph.slice(0, 24)}>{paragraph}</p>
                ))}
              </div>
              <dl>
                {rider.partner.facts.map((fact) => (
                  <div key={fact.dt}>
                    <dt>{fact.dt}</dt>
                    <dd>
                      <NameText value={fact.dd} seams />
                    </dd>
                  </div>
                ))}
              </dl>
            </figcaption>
          </figure>
        ) : null}
        {rider.nightmare ? (
          <article className="rider-nightmare-card">
            <div className="rider-nightmare-card-visual">
              <img
                src={rider.nightmare.img}
                {...dossierImage(rider.nightmare.img)}
                alt={`${rider.nightmare.name}のビジュアル`}
                style={{ objectPosition: rider.nightmare.pos }}
                loading="lazy"
                decoding="async"
                fetchPriority="low"
              />
              <i className="rider-nightmare-card-shade" />
            </div>
            <div className="rider-nightmare-card-copy">
              <h2>
                <span>{rider.nightmare.name}</span>
              </h2>
              <q>{rider.nightmare.quote}</q>
              <SlideOpenControl
                className="rider-nightmare-pickup-button"
                ariaLabel={`${rider.nightmare.name}をピックアップ`}
                label="記録を開く"
                onOpen={openNightmare}
              />
            </div>
          </article>
        ) : null}
      </section>
      <section
        className="manager-dossier"
        id="dossier-index"
        aria-label={`${rider.civilian.name}の人物資料`}
      >
        <DossierContents sections={rider.sections} />
        <div className="manager-sections">
          {rider.sections.map((s) => (
            <article
              className="manager-copy-section dg-reveal"
              id={`character-section-${s.no}`}
              aria-labelledby={`character-section-title-${s.no}`}
              tabIndex={-1}
              key={s.no}
            >
              <div className="manager-copy-heading">
                <span>{s.no}</span>
                <p>{s.kicker}</p>
                <h2 id={`character-section-title-${s.no}`}>
                  <PhrasedText text={s.title} />
                </h2>
              </div>
              <div className="manager-copy-body">
                {s.body.map((p) => (
                  <p key={p.slice(0, 24)}>{p}</p>
                ))}
              </div>
              {rider.sections.length > 1 || pickupForms.length ? (
                <CharacterChapterTools
                  sections={rider.sections}
                  currentNo={s.no}
                  continuation={
                    pickupForms.length ? { href: "#form-records", title: "変身記録" } : undefined
                  }
                />
              ) : null}
            </article>
          ))}
        </div>
      </section>
      {pickupForms.length ? (
        <div className="rider-form-pickup-stack" id="form-records">
          {rider.id === "saga" || rider.id === "realm" || rider.id === "cipher" || rider.id === "argenome" ? (
            <div className="dossier-form-archive">
              {rider.id === "saga" || rider.id === "realm" ? (
                <GuardedLink
                  to="/form-archive"
                  search={rider.id === "realm" ? { archive: "realm" } : {}}
                  assets={[]}
                  className="dossier-read-link"
                  beforeNavigate={rememberDossierArchiveReturn}
                >
                  フォームアーカイブ
                  <span aria-hidden="true">↗</span>
                </GuardedLink>
              ) : null}
              {rider.id === "saga" || rider.id === "realm" || rider.id === "cipher" ? (
                <GuardedLink
                  to="/ex-saga-driver"
                  assets={[]}
                  className="dossier-read-link"
                >
                  エクスサーガドライバー機構記録
                  <span aria-hidden="true">↗</span>
                </GuardedLink>
              ) : null}
              {rider.id === "saga" || rider.id === "argenome" ? (
                <GuardedLink
                  to="/dream-chapter"
                  hash={rider.id === "saga" ? "dream-character-ciel" : "characters"}
                  assets={[]}
                  className="dossier-read-link"
                >
                  ドリームチャプター関連記録
                  <span aria-hidden="true">↗</span>
                </GuardedLink>
              ) : null}
            </div>
          ) : null}
          {pickupForms.length > 1 ? (
            <RiderFormPills
              forms={pickupForms}
              owner={partnerForms.length > 1 ? rider.civilian.name : undefined}
              sealedForm={rider.sealedForm}
            />
          ) : null}
          {pickupForms.map((form, index) => (
            <FormPickup
              id={`form-record-${index + 1}`}
              formerId={rider.sealedForm ? undefined : form.formerId}
              labelWithSub={samePickupName}
              key={`${form.name}-${form.sub ?? "base"}`}
              rider={{
                img: form.img,
                pos: form.pos,
                system: form.system,
                name: form.displayName ?? (index === 0 ? rider.ja : form.name),
                sub: form.sub ?? (index === 0 && form.name !== rider.ja ? form.name : undefined),
                calls: form.calls,
                quote: form.quote,
                overview: form.overview,
                theme: form.theme,
                recordImg: form.recordImg,
                stats: form.stats,
                abilities: form.abilities,
                arsenal: form.arsenal,
                finishers: form.finishers,
                weaponGallery: form.weaponGallery,
                // A form with its own looks shows them; the first record
                // shows every look of the file.
                extraForms:
                  form.gallery ??
                  (rider.id === "saga"
                    ? form.theme === "rexonance"
                      ? undefined
                      : rider.forms.filter(
                          (candidate) => !candidate.featuredPickup || candidate === form,
                        )
                    : index === 0
                      ? rider.forms.flatMap((candidate) => candidate.gallery ?? [candidate])
                      : undefined),
              }}
            />
          ))}
          {rider.sealedForm ? (
            <section
              className="dossier-sealed-form"
              id="form-record-sealed"
              aria-labelledby="form-record-sealed-title"
            >
              <p className="dossier-sealed-form-no">
                FORM RECORD {String(pickupForms.length + 1).padStart(2, "0")}
              </p>
              <h3 id="form-record-sealed-title">
                <span>仮面ライダー</span>
                <b>{rider.sealedForm.name}</b>
              </h3>
              <p className="dossier-sealed-form-system">{rider.sealedForm.system}</p>
              <p className="dossier-sealed-form-pending">情報解禁まで、今しばらくお待ちください。</p>
              <span className="dossier-sealed-form-mark" aria-hidden="true">
                NO SIGNAL
              </span>
            </section>
          ) : null}
        </div>
      ) : null}
      {rider.special ? (
        <section
          className="rider-special-site"
          id="special-site"
          aria-labelledby="rider-special-site-title"
        >
          <article className="rider-special-site-card">
            <div className="rider-special-site-visual">
              <img
                src={rider.special.img}
                {...dossierImage(rider.special.img)}
                alt={`仮面ライダー${rider.special.name}のビジュアル`}
                style={{ objectPosition: rider.special.pos }}
                width="1080"
                height="1440"
                loading="lazy"
                decoding="async"
                fetchPriority="low"
              />
            </div>
            <div className="rider-special-site-copy">
              <p>{rider.special.kicker}</p>
              <h2 id="rider-special-site-title">
                <span>仮面ライダー</span>
                <b>
                  <DisplayName value={rider.special.name} />
                </b>
              </h2>
              {rider.special.sub ? <em>{rider.special.sub}</em> : null}
              <q>{rider.special.quote}</q>
              <GuardedLink
                to={rider.special.to}
                hash={rider.special.hash}
                assets={rider.special.assets}
                className="rider-special-site-link"
                aria-label={`${rider.special.label}：仮面ライダー${rider.special.name}`}
              >
                <span>{rider.special.label}</span>
                <i aria-hidden="true">↗</i>
              </GuardedLink>
            </div>
          </article>
          {sQuasar ? <SQuasarCard entry={sQuasar} /> : null}
        </section>
      ) : sQuasar ? (
        <section
          className="rider-special-site"
          id="special-site"
          aria-labelledby="rider-s-quasar-title"
        >
          <SQuasarCard entry={sQuasar} />
        </section>
      ) : null}
      {rider.partner && partnerForms.length ? (
        <section className="rider-partner-forms" aria-labelledby="rider-partner-forms-title">
          <header>
            <h2 id="rider-partner-forms-title">
              <NameText value={rider.partner.name} />
              の変身記録
            </h2>
            {partnerForms.length > 1 ? (
              <RiderFormPills forms={partnerForms} owner={rider.partner.name} partner />
            ) : null}
          </header>
          <div className="rider-form-pickup-stack">
            {partnerForms.map((form, index) => (
              <FormPickup
                id={`partner-form-${index + 1}`}
                labelWithSub={samePartnerName}
                key={`${form.name}-${form.sub ?? "base"}`}
                rider={{
                  img: form.img,
                  pos: form.pos,
                  system: form.system,
                  name: form.name,
                  sub: form.sub,
                  calls: form.calls,
                  quote: form.quote,
                  overview: form.overview,
                  theme: form.theme,
                  stats: form.stats,
                  abilities: form.abilities,
                  arsenal: form.arsenal,
                  finishers: form.finishers,
                  extraForms: partnerForms,
                }}
              />
            ))}
          </div>
        </section>
      ) : null}
      {/* ヴァンダール's record is レックス・ロワ's: the door stands in that file. */}
      <FileEnd
        door={
          rider.id !== "vandal" && pickupForms[0]?.img ? { src: pickupForms[0].img } : undefined
        }
      >
        <DossierNav items={RIDER_NAV} currentHref={`/riders/${rider.id}`} />
      </FileEnd>
      <PagePeak />
      {rider.nightmare ? (
        <dialog
          ref={nightmareRef}
          className="rider-nightmare-dialog dg-focus-scope"
          tabIndex={-1}
          aria-label={rider.nightmare.name}
          onKeyDown={(event) => {
            if (!scrollDossierPickup(event, ".rider-nightmare-dialog-panel")) return;
            cancelNightmareScrollReset.current?.();
            cancelNightmareScrollReset.current = null;
          }}
          onClose={resetNightmareScroll}
          onCancel={(e) => {
            e.preventDefault();
            closeNightmare();
          }}
          onPointerDown={noteBackdropPress}
          onClick={(e) => {
            if (e.target === nightmareRef.current && pressBeganOnBackdrop(e)) closeNightmare();
          }}
        >
          <div className="rider-nightmare-dialog-panel">
            <button
              type="button"
              className="rider-nightmare-dialog-close"
              onClick={closeNightmare}
              aria-label="閉じる"
            >
              <i aria-hidden="true">
                <UiVectorIcon kind="close" size={18} />
              </i>
            </button>
            <div className="rider-nightmare-dialog-heading">
              <h2>
                <span>{rider.nightmare.name}</span>
              </h2>
              <q>{rider.nightmare.quote}</q>
            </div>
            <div className="rider-nightmare-dialog-layout">
              <figure>
                <img
                  src={rider.nightmare.img}
                  {...dossierImage(rider.nightmare.img)}
                  alt=""
                  style={{ objectPosition: rider.nightmare.pos }}
                  loading="lazy"
                  decoding="async"
                  fetchPriority="low"
                />
              </figure>
              <div className="rider-nightmare-dialog-record">
                <dl>
                  {rider.nightmare.facts.map((f) => (
                    <div key={f.dt}>
                      <dt>{f.dt}</dt>
                      <dd>
                        <NameText value={f.dd} seams />
                      </dd>
                    </div>
                  ))}
                </dl>
                <div className="rider-nightmare-dialog-sections">
                  {rider.nightmare.sections.map((s) => (
                    <section key={s.no}>
                      <header>
                        <span>{s.no}</span>
                        <p>{s.kicker}</p>
                      </header>
                      <h3>
                        <PhrasedText text={s.title} />
                      </h3>
                      <div>
                        {s.body.map((p) => (
                          <p key={p.slice(0, 20)}>{p}</p>
                        ))}
                      </div>
                    </section>
                  ))}
                </div>
              </div>
            </div>
            <button type="button" className="form-pickup-end-close" onClick={closeNightmare}>
              <span>CLOSE</span>
              <i aria-hidden="true">
                <UiVectorIcon kind="close" size={16} />
              </i>
            </button>
          </div>
        </dialog>
      ) : null}
    </main>
  );
}
