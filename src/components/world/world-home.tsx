import { forwardRef, memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { startTransition } from "react";
import { animateSelectionArrival } from "@/lib/selection-arrival.js";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { bootRailsAfterPaint, scheduleRailBoot } from "@/lib/liquid/boot-after-paint";
import { MANAGER_ASSETS, WORLD_ENTER_ASSETS } from "@/lib/asset-loader";
import { GuardedLink, useLoadGate } from "@/components/load-gate";
import { rememberWorldEntry } from "@/lib/command-deck-mode";
import { useWorldMode } from "./use-world-mode";
import { useReadingFit } from "./use-reading-fit";
import { RailIndicator } from "./liquid-rail";
import { SideMenuLayer, SideMenuTrigger } from "./world-chrome";
import { RELATED_NAV, RIDER_NAV, NameText } from "./dossier-nav";
import { SlideOpenControl } from "./slide-open-control";
import { UiVectorIcon } from "./ui-vector-icon";
import { resetPickupScroll, settlePickupScroll } from "./pickup-scroll-reset";
import { scrollDossierPickup } from "./dossier-pickup-keyboard";
import { captureRiderReturn, readRiderReturn, restoreRiderControl } from "./rider-return-state";
import { mountFilmMotion } from "@/lib/film-motion";
import { keepLineAfterTurn } from "@/lib/keep-line-after-turn";
import { FilmTextScan } from "@/components/cinematic/film-text-scan";
import { ThemeVideo } from "@/components/cinematic/theme-video";
import { RevealText } from "./reveal-text";
import { revealLabel } from "./reveal-label";
import { DOG_ARTWORK, OtherArtworkCard, OTHER_ARTWORK } from "./other-artwork-card";
import { MirageTicker } from "./mirage-ticker";
import { useMirageBoot } from "./use-mirage-boot";
import { useWorldAssembly } from "./use-world-assembly";
import { RisingWorld } from "./rising-world";
import { WorldAnnexRecords, WorldAnnexRiders } from "./world-annex-sections";
import { createViewportResizeFilter } from "@/lib/viewport-resize";
import { drawPoster } from "@/lib/poster-shuffle";
import { usePosterAction, watchPosterSwipe } from "@/lib/poster-swipe";
import { createReadyPosterLoader } from "@/lib/ready-poster-loader";
import { warmWorldSwaps } from "./world-swap-warmups";
import { useDecodedArtworkFrames } from "@/components/artwork-stage/use-decoded-artwork-frames";
import { useDialogHistoryDismiss } from "./use-dialog-history-dismiss";
import { WorldAtmosphere } from "./world-atmosphere";
import { WORLD_COLUMNS } from "./world-columns-data";
import { MysteryColumnProse } from "./mystery-column-prose";
import { WorldExploration } from "./world-exploration";
import { ArtworkStage } from "@/components/artwork-stage/artwork-stage";
import { PosterLight, WorldPosterReel } from "./world-poster-reel";
import { PosterDiscussionSlot } from "@/components/artwork-stage/poster-discussion-slot";
import { WorldChapterRail, WorldContents, WorldSpecialDoors } from "./world-special";

const POSTER_SHUFFLE_PREVIEW_START_MS = 160;
const POSTER_SHUFFLE_PREVIEW_CUTOFF_MS = 350;
const POSTER_SHUFFLE_LANDING_MS = 715;
const POSTER_SHUFFLE_SETTLE_MS = 430;

function mayPrefetchPoster() {
  const connection = (
    navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
  ).connection;
  return (
    document.documentElement.dataset.worldEffects !== "economy" &&
    !connection?.saveData &&
    !["slow-2g", "2g"].includes(connection?.effectiveType ?? "")
  );
}

const POSTERS = [
  {
    src: "/deception-world-poster-delivery.webp",
    width: 1024,
    height: 1536,
    pos: "50% 50%",
    fit: "cover",
    alt: "仮面ライダーサーガ Deception Worldの集合ポスター",
  },
  {
    src: "/poster-card-03.jpeg",
    width: 1086,
    height: 1448,
    pos: "50% 28%",
    fit: "cover",
    alt: "仮面ライダーサーガのキービジュアル 03",
  },
  {
    src: "/poster-card-04.jpeg",
    width: 1023,
    height: 1537,
    pos: "50% 30%",
    fit: "cover",
    alt: "仮面ライダーサーガのキービジュアル 04",
  },
  {
    src: "/poster-card-05.jpeg",
    width: 1086,
    height: 1448,
    pos: "50% 32%",
    fit: "cover",
    alt: "Deception Worldのキービジュアル 05",
  },
  {
    src: "/poster-card-06.jpeg",
    width: 1086,
    height: 1448,
    pos: "50% 28%",
    fit: "cover",
    alt: "仮面ライダーレルムのキービジュアル 06",
  },
  {
    src: "/poster-card-07.jpeg",
    width: 1254,
    height: 1254,
    pos: "50% 50%",
    fit: "contain",
    alt: "仮面ライダーローアのキービジュアル 07",
  },
  {
    src: "/poster-card-08.jpeg",
    width: 1254,
    height: 1254,
    pos: "50% 50%",
    fit: "contain",
    alt: "青い装甲のライダーのキービジュアル 08",
  },
  {
    src: "/poster-card-10.jpeg",
    width: 1122,
    height: 1402,
    pos: "50% 28%",
    fit: "cover",
    alt: "仮面ライダーレディックのキービジュアル 10",
  },
  {
    src: "/poster-card-11.jpeg",
    width: 1122,
    height: 1402,
    pos: "50% 28%",
    fit: "cover",
    alt: "仮面ライダーアルゲノムのキービジュアル 11",
  },
  {
    src: "/poster-card-12.jpeg",
    width: 1122,
    height: 1402,
    pos: "50% 28%",
    fit: "cover",
    alt: "仮面ライダーオーバーゼッツのキービジュアル 12",
  },
  {
    src: "/poster-card-13.jpeg",
    width: 1086,
    height: 1448,
    pos: "50% 28%",
    fit: "cover",
    alt: "仮面ライダーフリートのキービジュアル 13",
  },
  {
    src: "/poster-card-14.jpeg",
    width: 1086,
    height: 1448,
    pos: "50% 28%",
    fit: "cover",
    alt: "仮面ライダールーラーのキービジュアル 14",
  },
  {
    src: "/poster-card-15.jpeg",
    width: 1536,
    height: 1024,
    pos: "50% 50%",
    fit: "contain",
    alt: "仮面ライダーサーガ Deception Worldのタイトルポスター",
  },
  {
    src: "/poster-card-16.jpeg",
    width: 1672,
    height: 941,
    pos: "50% 50%",
    fit: "contain",
    alt: "二人のライダーが並ぶDeception Worldのキービジュアル",
  },
  {
    src: "/poster-card-17.jpeg",
    width: 960,
    height: 1280,
    pos: "50% 46%",
    fit: "cover",
    alt: "夜空の下で佇む青と金の仮面ライダーサーガ",
  },
  {
    src: "/poster-card-19.jpeg",
    width: 1280,
    height: 853,
    pos: "50% 50%",
    fit: "contain",
    alt: "雪原で赤い剣を振るうライダーの戦闘キービジュアル",
  },
  {
    src: "/poster-card-20.jpeg",
    width: 1024,
    height: 1280,
    pos: "50% 46%",
    fit: "cover",
    alt: "赤いライダーと白緑のライダーが並ぶキービジュアル",
  },
  {
    src: "/poster-card-21.jpeg",
    width: 1280,
    height: 720,
    pos: "50% 50%",
    fit: "contain",
    alt: "白緑と青金のライダーが対峙するキービジュアル",
  },
  {
    src: "/poster-card-22.jpeg",
    width: 853,
    height: 1280,
    pos: "50% 42%",
    fit: "cover",
    alt: "星空を宿す装甲のライダーのキービジュアル",
  },
  {
    src: "/poster-card-23.jpeg",
    width: 1024,
    height: 1280,
    pos: "50% 48%",
    fit: "cover",
    alt: "青と金の仮面ライダーサーガが構えるキービジュアル",
  },
  {
    src: "/poster-card-24.jpeg",
    width: 960,
    height: 1280,
    pos: "50% 46%",
    fit: "cover",
    alt: "星の装甲をまとったライダーが低く構えるキービジュアル",
  },
  {
    src: "/poster-card-25.jpeg",
    width: 861,
    height: 1280,
    pos: "50% 43%",
    fit: "cover",
    alt: "荒野で大剣を構える赤いライダーのキービジュアル",
  },
  {
    src: "/poster-card-26.jpeg",
    width: 1024,
    height: 1280,
    pos: "50% 48%",
    fit: "cover",
    alt: "森で向き合うライダーとレックス・ロワのキービジュアル",
  },
  {
    src: "/poster-card-27.jpeg",
    width: 1122,
    height: 1402,
    pos: "50% 42%",
    fit: "cover",
    alt: "赤い装甲と大剣を携えた仮面ライダーサーガのキービジュアル",
  },
  {
    src: "/poster-card-28.jpeg",
    width: 1024,
    height: 1536,
    pos: "50% 38%",
    fit: "cover",
    alt: "夕焼けの廃都に立つ多色の神装ライダー",
  },
  {
    src: "/poster-card-29.jpeg",
    width: 1024,
    height: 1536,
    pos: "50% 38%",
    fit: "cover",
    alt: "夕焼けの廃都に立つ星光のライダー",
  },
  {
    src: "/poster-card-30.jpeg",
    width: 1023,
    height: 1537,
    pos: "50% 34%",
    fit: "cover",
    alt: "紅い光を宿すヴェール姿の人物",
  },
  {
    src: "/poster-card-31.jpeg",
    width: 1122,
    height: 1402,
    pos: "50% 40%",
    fit: "cover",
    alt: "アーマードライダーモスコのキービジュアル",
  },
  {
    src: "/poster-card-32-20260825.jpeg",
    width: 1122,
    height: 1402,
    pos: "50% 50%",
    fit: "cover",
    alt: "青と桃色の光をまとった仮面ライダーサイファー",
  },
  {
    src: "/poster-card-33.jpeg",
    width: 1122,
    height: 1402,
    pos: "50% 50%",
    fit: "cover",
    alt: "夜の遊園地に立つ紅黒の装甲ライダー",
  },
  {
    src: "/rider-saga-rexonance-thumbnail-20260827.jpeg",
    width: 680,
    height: 906,
    pos: "50% 28%",
    fit: "cover",
    alt: "仮面ライダーレクソナンスサーガのキービジュアル",
  },
  {
    src: "/rider-vandal-thumbnail-20260827.jpeg",
    width: 900,
    height: 1202,
    pos: "50% 26%",
    fit: "cover",
    alt: "仮面ライダーヴァンダールの新キービジュアル",
  },
];

const RIDERS = [
  {
    id: "saga",
    no: "01",
    name: "SAGA",
    ja: "サーガ",
    person: "シエル ／ 月城悠真",
    tone: "#248cff",
    img: "/rider-saga-portrait-20261223.jpeg",
    pos: "50% 0%",
    desc: "最も弱い地点から、それでも世界の結末へ踏み込む第一のライダー。",
  },
  {
    id: "realm",
    no: "02",
    name: "REALM",
    ja: "レルム",
    person: "ベル・アレイン",
    tone: "#f14a60",
    img: "/rider-realm.jpeg",
    pos: "50% 16%",
    desc: "サーガ世界の歴史を継承し、再び戦場へ帰還した第二のライダー。",
  },
  {
    id: "lore",
    no: "03",
    name: "LORE",
    ja: "ローア",
    person: "ローア",
    tone: "#67d8ff",
    img: "/rider-loa.jpeg",
    pos: "50% 12%",
    desc: "サーガ世界を管轄し、二人と並び立つ第三のライダー。",
  },
  {
    id: "vandal",
    no: "04",
    name: "VANDAL",
    ja: "ヴァンダール",
    person: "レックス・ロワ",
    tone: "#e71a9c",
    img: "/rider-vandal-thumbnail-20260827.jpeg",
    pos: "50% 14%",
    desc: "『六詠』のレックス・ロワが変身し、肉弾戦特化の力で戦場へ立つ第四のライダー。",
  },
  {
    id: "leddic",
    no: "05",
    name: "LEDDIC",
    ja: "レディック",
    person: "在原華火 ／ 捜査一課・警部補",
    tone: "#69df74",
    img: "/rider-leddic-home.jpeg",
    pos: "50% 18%",
    desc: "規格外の幸運と無敗の体術で、本人も気付かぬまま事件の核心へ辿り着く警部補。",
  },
  {
    id: "argenome",
    no: "06",
    name: "ARGENOME",
    ja: "アルゲノム",
    person: "紅城真守",
    tone: "#d71920",
    img: "/rider-algenome.jpeg",
    pos: "50% 16%",
    desc: "幻想郷を救った紅魔館の執事。高速機動と無音の接近を両立し、ガシャコンエッジで異常を切り分ける。",
  },
  {
    id: "over-zeztz",
    no: "07",
    name: "OVER ZEZTZ",
    ja: "オーバーゼッツ",
    person: "コードナンバー：セヴン ／ ジェームズ・スミス",
    tone: "#32e1d0",
    img: "/rider-over-zeztz-thumbnail-20260829.jpg",
    pos: "50% 30%",
    desc: "陽気な軽口の奥で最適解を選び、改良型ゼッツシステムを駆るCODE英国支部の最強エージェント。",
  },
  {
    id: "cipher",
    no: "08",
    name: "CIPHER",
    ja: "サイファー",
    person: "リュシアン・ヴァレール ／ SCARS特務情報官",
    tone: "#f05bcf",
    img: "/rider-cipher-thumbnail-20260825.jpeg",
    pos: "50% 8%",
    desc: "SCARSに所属する謎の特務情報官。情報的不確定性を利用して戦う。",
  },
];

const COLUMNS = WORLD_COLUMNS;

type EpisodePickup = {
  label: string;
  displayLines?: readonly string[];
  src: string;
  pos: string;
  alt: string;
  width: number;
  height: number;
  to: string;
  hash?: string;
  assets: readonly string[];
};

type EpisodeRecord = {
  no: string;
  title: string;
  src: string;
  pos: string;
  alt: string;
  pickups?: EpisodePickup[];
};

const EPISODES: EpisodeRecord[] = [
  {
    no: "01",
    title: "HIDE-AND-SEEK",
    src: "/episode-01-hide-and-seek.jpeg",
    pos: "50% 30%",
    alt: "紫と金の装甲をまとった仮面ライダーが剣を構えるEP1のサムネイル",
    pickups: [
      {
        label: "リームー/仮面ライダーフリート",
        src: "/manager-reemu-rider.jpeg",
        pos: "50% 12%",
        alt: "リームーが変身した仮面ライダーフリート",
        width: 1086,
        height: 1448,
        to: "/managers/reemu",
        assets: MANAGER_ASSETS.reemu,
      },
      {
        label: "紅城真守/仮面ライダーアルゲノム",
        src: "/rider-profile-argenome.jpeg",
        pos: "50% 8%",
        alt: "紅城真守が変身した仮面ライダーアルゲノム",
        width: 1350,
        height: 1800,
        to: "/riders/argenome",
        assets: RIDER_NAV.find((item) => item.id === "argenome")?.assets ?? [
          "/civilian-argenome.jpeg",
        ],
      },
    ],
  },
  {
    no: "02",
    title: "LEGENDS",
    src: "/episode-02-legends.jpeg",
    pos: "50% 50%",
    alt: "赤い装甲のライダーと黒金のライダーが交戦するEP2のサムネイル",
    pickups: [
      {
        label: "仮面ライダーレルムレジェンズ",
        displayLines: ["仮面ライダーレルム", "レジェンズ"],
        src: "/rider-profile-realm.jpeg",
        pos: "50% 8%",
        alt: "仮面ライダーレルムレジェンズ",
        width: 1221,
        height: 1800,
        to: "/riders/realm",
        assets: RIDER_NAV.find((item) => item.id === "realm")?.assets ?? [
          "/civilian-bell-20260826.jpeg",
        ],
      },
      {
        label: "仮面ライダーレルム　アースフォーム",
        src: "/rider-realm-earth.jpeg",
        pos: "50% 12%",
        alt: "仮面ライダーレルム アースフォーム",
        width: 1026,
        height: 1533,
        to: "/characters/terra",
        // The file shows its hero on arrival; the form pickup loads lazily.
        assets: RELATED_NAV.find((item) => item.id === "01")?.assets ?? ["/character-terra.jpeg"],
      },
      {
        label: "仮面ライダーレルム　ムーンフォーム",
        src: "/rider-realm-moon.jpeg",
        pos: "50% 10%",
        alt: "仮面ライダーレルム ムーンフォーム",
        width: 1024,
        height: 1536,
        to: "/characters/luna",
        assets: RELATED_NAV.find((item) => item.id === "02")?.assets ?? ["/character-luna.jpeg"],
      },
    ],
  },
  {
    no: "03",
    title: "DECEPTION WORLD",
    src: "/episode-03-deception-world.jpeg",
    pos: "50% 18%",
    alt: "紅い夜の和風都市に青金と紅黒の仮面ライダーが並ぶEP3のサムネイル",
    pickups: [
      {
        label: "仮面ライダールーラー",
        src: "/manager-shuza-rider.jpeg",
        pos: "50% 12%",
        alt: "仮面ライダールーラー",
        width: 1085,
        height: 1449,
        to: "/managers/shuza",
        assets: MANAGER_ASSETS.shuza,
      },
      {
        label: "仮面ライダーサイファー",
        src: "/rider-cipher.jpeg",
        pos: "50% 12%",
        alt: "仮面ライダーサイファー",
        width: 1024,
        height: 1280,
        to: "/riders/cipher",
        assets: RIDER_NAV.find((item) => item.id === "cipher")?.assets ?? ["/rider-cipher.jpeg"],
      },
      {
        label: "仮面ライダーレディック",
        src: "/rider-leddic-ishihen.jpeg",
        pos: "50% 12%",
        alt: "仮面ライダーレディック",
        width: 750,
        height: 1400,
        to: "/riders/leddic",
        assets: RIDER_NAV.find((item) => item.id === "leddic")?.assets ?? [
          "/rider-leddic-ishihen.jpeg",
        ],
      },
      {
        label: "夜明護尊",
        src: "/character-yoake-mamori.jpeg",
        pos: "50% 12%",
        alt: "夜明護尊",
        width: 736,
        height: 976,
        to: "/characters/yoake-mamori",
        assets: ["/character-yoake-mamori.jpeg"],
      },
    ],
  },
  {
    no: "04",
    title: "癒えぬ傷を負った者共",
    src: "/episode-04-kill.jpeg",
    pos: "50% 16%",
    alt: "黒い衣装の人物が崩壊した街に立つEP4のサムネイル",
    pickups: [
      {
        label: "仮面ライダーファルス",
        src: "/manager-lejas-rider.jpeg",
        pos: "50% 8%",
        alt: "仮面ライダーファルス",
        width: 1086,
        height: 1448,
        to: "/managers/lejas",
        hash: "form-records",
        assets: [...MANAGER_ASSETS.lejas, "/manager-lejas-rider.jpeg"],
      },
      {
        label: "仮面ライダールーラー・エニグマモード",
        displayLines: ["仮面ライダールーラー", "エニグマモード"],
        src: "/rider-ruler-enigma.webp",
        pos: "50% 0%",
        alt: "仮面ライダールーラー・エニグマモード",
        width: 1023,
        height: 1535,
        to: "/characters/dante",
        hash: "ruler-enigma",
        assets: ["/character-dante.webp", "/rider-ruler-enigma.webp"],
      },
      {
        label: "仮面ライダールーラー・ポラリスモード",
        displayLines: ["仮面ライダールーラー", "ポラリスモード"],
        src: "/rider-ruler-polaris.webp",
        pos: "50% 0%",
        alt: "仮面ライダールーラー・ポラリスモード",
        width: 1023,
        height: 1537,
        to: "/characters/dante",
        hash: "ruler-polaris",
        assets: ["/character-dante.webp", "/rider-ruler-polaris.webp"],
      },
      {
        label: "仮面ライダーアルゲノム コレクトゲーマー",
        displayLines: ["仮面ライダーアルゲノム", "コレクトゲーマー"],
        src: "/rider-profile-argenome.jpeg",
        pos: "50% 8%",
        alt: "仮面ライダーアルゲノム コレクトゲーマー",
        width: 1350,
        height: 1800,
        to: "/riders/argenome",
        hash: "form-record-1",
        assets: ["/rider-profile-argenome.jpeg"],
      },
      {
        label: "仮面ライダーオーバーゼッツ エクスプロム",
        displayLines: ["仮面ライダーオーバーゼッツ", "エクスプロム"],
        src: "/rider-over-zeztz-explom-20261019-v2.jpeg",
        pos: "50% 8%",
        alt: "仮面ライダーオーバーゼッツ エクスプロム",
        width: 904,
        height: 1280,
        to: "/riders/over-zeztz",
        hash: "form-record-2",
        assets: ["/rider-over-zeztz-explom-20261019-v2.jpeg"],
      },
      {
        label: "仮面ライダーレディック 犭フォーム",
        displayLines: ["仮面ライダーレディック", "犭フォーム"],
        src: "/rider-leddic-kemonohen-9237.jpeg",
        pos: "50% 8%",
        alt: "仮面ライダーレディック 犭フォーム",
        width: 1050,
        height: 1400,
        to: "/riders/leddic",
        hash: "partner-form-3",
        assets: ["/rider-leddic-kemonohen-9237.jpeg"],
      },
    ],
  },
  {
    no: "05",
    title: "来訪",
    src: "/episode-05-arrival.webp",
    pos: "50% 0%",
    alt: "雪の森に立つ赤い棘の怪物を描いたEP5のサムネイル",
    pickups: [
      {
        label: "ヴァルグ",
        src: "/character-varg-20261021-720.webp",
        pos: "50% 8%",
        alt: "ヴァルグ",
        width: 720,
        height: 956,
        to: "/characters/dante",
        hash: "character-section-04",
        assets: ["/character-varg-20261021-720.webp"],
      },
    ],
  },
  {
    no: "06",
    title: "REXONANCE",
    src: "/episode-06-rexonance.webp",
    pos: "50% 50%",
    alt: "レクソナンスと赤い棘の怪物が向かい合うEP6のサムネイル",
    pickups: [
      {
        label: "仮面ライダーレクソナンスサーガ",
        src: "/rider-rexonance-saga-pickup-20261221.webp",
        pos: "50% 8%",
        alt: "仮面ライダーレクソナンスサーガ",
        width: 1086,
        height: 1448,
        to: "/rexonance-saga",
        assets: ["/rider-rexonance-saga-pickup-20261221.webp"],
      },
    ],
  },
  {
    no: "07",
    title: "RAGNAROK",
    src: "/episode-07-ragnarok.webp",
    pos: "50% 10%",
    alt: "廃屋で手を組む、金色と虹色の装甲をまとった二人のライダー",
    pickups: [
      {
        label: "リュシアン・ヴァレール/仮面ライダーサイファー",
        src: "/rider-cipher.jpeg",
        pos: "50% 12%",
        alt: "仮面ライダーサイファー",
        width: 1024,
        height: 1280,
        to: "/riders/cipher",
        assets: ["/rider-cipher.jpeg"],
      },
    ],
  },
  {
    no: "08-1",
    title: "呪詛 Serenade",
    src: "/manager-rex-loi.webp",
    pos: "50% 12%",
    alt: "赤い外套をまとい、右手を差し出すレックス・ロワ",
    pickups: [
      {
        label: "リュシアン・ヴァレール/仮面ライダーサイファー",
        src: "/rider-cipher.jpeg",
        pos: "50% 12%",
        alt: "仮面ライダーサイファー",
        width: 1024,
        height: 1280,
        to: "/riders/cipher",
        assets: ["/rider-cipher.jpeg"],
      },
      {
        label: "レジャス/仮面ライダーファルス",
        src: "/manager-lejas-rider.jpeg",
        pos: "50% 8%",
        alt: "レジャスが変身した仮面ライダーファルス",
        width: 1086,
        height: 1448,
        to: "/managers/lejas",
        hash: "form-records",
        assets: [...MANAGER_ASSETS.lejas, "/manager-lejas-rider.jpeg"],
      },
    ],
  },
];

function scrollAxisX(scroller: HTMLElement | null, child: HTMLElement | null) {
  if (!scroller || !child) return;
  const left = child.offsetLeft - (scroller.clientWidth - child.clientWidth) / 2;
  const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ? "auto"
    : "smooth";
  scroller.scrollTo({ left: Math.max(0, left), behavior });
}

function bindRail(el: HTMLElement | null, onIndex: (i: number) => void) {
  if (!el) return () => undefined;
  const handler = (e: Event) => onIndex((e as CustomEvent).detail.index);
  el.addEventListener("railselect", handler);
  return () => el.removeEventListener("railselect", handler);
}

// The archive's return anchors, in the order of its tabs.
const MANAGER_ARCHIVE_HASHES = [
  "manager-archive",
  "manager-archive-unmanaged",
  "manager-archive-other",
  "manager-archive-dogs",
];

function syncRail(rail: HTMLElement | null, index: number) {
  if (!rail || rail.dataset.liquidDragging === "true") return;
  rail.querySelectorAll<HTMLElement>('button[role="tab"]').forEach((tab, i) => {
    tab.classList.toggle("is-active", i === index);
    tab.setAttribute("aria-selected", String(i === index));
    tab.tabIndex = i === index ? 0 : -1;
  });
  rail.dispatchEvent(new Event("liquidrelayout"));
}

function ArchivePlaceholder({ index, tone }: { index: number; tone: "unmanaged" | "other" }) {
  return (
    <div
      className={`archive-placeholder is-${tone}`}
      role="img"
      aria-label={`未判明の資料スロット ${index}`}
    >
      <span>{String(index).padStart(2, "0")}</span>
      <i aria-hidden="true" />
      <b>？？？</b>
    </div>
  );
}

/* Rails are memoized so poster autoplay / tab-panel state cannot reset
   the active state and indicator position managed by the rail. */
const ManagerRail = memo(
  forwardRef<HTMLDivElement>(function ManagerRail(_props, ref) {
    return (
      <div
        ref={ref}
        className="manager-archive-tabs liquid-swipe-tabs"
        role="tablist"
        aria-label="キャラクター分類"
      >
        <RailIndicator />
        <button
          id="manager-tab-0"
          type="button"
          role="tab"
          className="is-active"
          aria-selected="true"
          aria-controls="manager-panel-0"
          style={{ ["--liquid-accent" as string]: "var(--cyan)" }}
        >
          <b>六詠</b>
        </button>
        <button
          id="manager-tab-1"
          type="button"
          role="tab"
          tabIndex={-1}
          aria-selected="false"
          style={{ ["--liquid-accent" as string]: "var(--red)" }}
        >
          <b>管理外</b>
        </button>
        <button
          id="manager-tab-2"
          type="button"
          role="tab"
          tabIndex={-1}
          aria-selected="false"
          style={{ ["--liquid-accent" as string]: "#69df74" }}
        >
          <b>その他</b>
        </button>
        <button
          id="manager-tab-3"
          type="button"
          role="tab"
          tabIndex={-1}
          aria-selected="false"
          style={{ ["--liquid-accent" as string]: "#ed667e" }}
        >
          <b>犬</b>
        </button>
      </div>
    );
  }),
);

const ColumnRail = memo(
  forwardRef<HTMLDivElement>(function ColumnRail(_props, ref) {
    return (
      <div
        ref={ref}
        className="world-column-tabs liquid-swipe-tabs"
        role="tablist"
        aria-label="コラムを選択"
      >
        <RailIndicator />
        {COLUMNS.map((c, i) => (
          <button
            key={c.no}
            type="button"
            role="tab"
            id={`column-tab-${i}`}
            aria-controls="world-column-panel"
            className={i === 0 ? "is-active" : ""}
            aria-selected={i === 0}
            tabIndex={i === 0 ? 0 : -1}
            style={{ ["--liquid-accent" as string]: "var(--gold)" }}
          >
            <small>{c.no}</small>
            <b>
              {c.title === "脚本制と採録制" ? (
                <>
                  脚本制と
                  <br className="tab-br" />
                  採録制
                </>
              ) : c.no === "05" ? (
                <>
                  “犬”と
                  <br className="tab-br" />
                  “イサク”の謎
                </>
              ) : (
                c.title
              )}
            </b>
          </button>
        ))}
      </div>
    );
  }),
);

const PickupRail = memo(
  forwardRef<HTMLDivElement>(function PickupRail(_props, ref) {
    return (
      <div
        ref={ref}
        className="world-column-tabs world-column-dialog-tabs liquid-swipe-tabs"
        role="tablist"
        aria-label="ピックアップするコラム"
      >
        <RailIndicator />
        {COLUMNS.map((c, i) => (
          <button
            key={c.no}
            type="button"
            role="tab"
            id={`column-dialog-tab-${i}`}
            aria-controls={`column-dialog-panel-${i}`}
            className={i === 0 ? "is-active" : ""}
            aria-selected={i === 0}
            tabIndex={i === 0 ? 0 : -1}
            style={{ ["--liquid-accent" as string]: "var(--gold)" }}
          >
            <small>{c.no}</small>
            <b>
              {c.title === "脚本制と採録制" ? (
                <>
                  脚本制と
                  <br className="tab-br" />
                  採録制
                </>
              ) : c.no === "05" ? (
                <>
                  “犬”と
                  <br className="tab-br" />
                  “イサク”の謎
                </>
              ) : (
                c.title
              )}
            </b>
          </button>
        ))}
      </div>
    );
  }),
);

const RiderRail = memo(
  forwardRef<HTMLDivElement, { initialIndex: number }>(function RiderRail({ initialIndex }, ref) {
    return (
      <div className="rider-selector">
        <div
          ref={ref}
          className="rider-tabs liquid-swipe-tabs"
          role="tablist"
          aria-label="八人のメインライダー"
          aria-orientation="vertical"
          aria-describedby="rider-selection-help"
        >
          <RailIndicator />
          {RIDERS.map((r, i) => (
            <button
              key={r.id}
              type="button"
              role="tab"
              id={`rider-tab-${r.id}`}
              aria-controls="rider-active-panel"
              className={i === initialIndex ? "is-active" : ""}
              aria-selected={i === initialIndex}
              data-rider-name={r.ja}
              tabIndex={i === initialIndex ? 0 : -1}
              style={{
                ["--tab-tone" as string]: r.tone,
                ["--liquid-accent" as string]: r.tone,
              }}
            >
              <small>{r.no}</small>
              <span>{r.name}</span>
              <i />
            </button>
          ))}
        </div>
        <div className="rider-selection-guide" id="rider-selection-help">
          <p>タップで切り替え。長押しして、指を滑らせて選択。</p>
          <p data-rider-selection-status aria-live="polite" aria-atomic="true">
            指を離すとライダーが切り替わります。
          </p>
        </div>
      </div>
    );
  }),
);

/* Scroll-lit headings (reveal-text.tsx, styles-world-reveal.css). Module
   scope, so a WorldHome commit hands the memoised RevealText the same element
   and React skips it; each heading's aria-label is revealLabel() of it. */
const STORY_TITLE = (
  <>
    救うべき世界は、
    <br />
    <em>現実</em>にある。
  </>
);
const RIDERS_TITLE = <>八人の戦いが交わる。</>;
const RECORDS_TITLE = (
  <>
    戦いの記録を
    <br />
    辿る。
  </>
);
const FINALE_TITLE = (
  <>
    サーガは、
    <br />
    まだ終わらない。
  </>
);

type WorldSectionId = "story" | "riders" | "records";

/* The location marker changes at three scroll boundaries. Owning it here keeps
   those updates to three links instead of re-rendering the whole World page. */
const WorldSectionNav = memo(function WorldSectionNav() {
  const navRef = useRef<HTMLElement>(null);
  const lastActiveRef = useRef<WorldSectionId | null | undefined>(undefined);
  const [activeSection, setActiveSection] = useState<WorldSectionId | null>(null);

  useEffect(() => {
    const shell = navRef.current?.closest<HTMLElement>(".site-shell");
    const topbar = navRef.current?.closest<HTMLElement>(".topbar");
    let previousTopbarHeight = 0;
    const sections = (["story", "riders", "records"] as const)
      .map((id) => document.getElementById(id))
      .filter((section): section is HTMLElement => section != null);
    if (!sections.length) return;
    let frame = 0;
    let resizeSettleTimer = 0;
    const syncActiveSection = () => {
      frame = 0;
      // Text enlargement may grow the fixed header. Reuse this observer rather
      // than hiding the first title underneath it or adding another listener.
      const topbarHeight = topbar?.offsetHeight ?? 0;
      if (topbarHeight > 0 && topbarHeight !== previousTopbarHeight) {
        shell?.style.setProperty("--film-topbar-height", `${topbarHeight}px`);
        previousTopbarHeight = topbarHeight;
      }
      const marker = Math.max(92, Math.min(200, window.innerHeight * 0.22));
      let current: WorldSectionId | null = null;
      let lastBottom = Infinity;
      sections.forEach((section) => {
        // Short landscape viewports can place the native hash landing (96px)
        // just below the visual marker (92px). Count that landing as active.
        // Read every sync, so a route stylesheet that applies late still counts.
        const landing = parseFloat(getComputedStyle(section).scrollMarginTop) || 0;
        const rect = section.getBoundingClientRect();
        lastBottom = rect.bottom;
        if (rect.top <= Math.max(marker, landing + 8)) {
          current = section.id as WorldSectionId;
        }
      });
      // Past the end of the last chapter (the finale, the footer, the RISING
      // gate) no chapter is current, so RECORDS stops lighting the header.
      if (lastBottom <= marker) current = null;
      // An identical update still schedules a render right after a real one.
      if (current === lastActiveRef.current) return;
      lastActiveRef.current = current;
      setActiveSection(current);
    };
    const requestSectionSync = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(syncActiveSection);
    };
    const significantResize = createViewportResizeFilter();
    // The URL bar collapsing mid-scroll is followed by scroll events anyway. A
    // small height-only change with no scroll (a window edge, split screen,
    // DeX) syncs once it settles. A rotation can change the safe area.
    const requestResizeSync = () => {
      window.clearTimeout(resizeSettleTimer);
      if (significantResize()) requestSectionSync();
      else resizeSettleTimer = window.setTimeout(requestSectionSync, 150);
    };
    const resizeObserver =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(requestSectionSync);
    sections.forEach((section) => resizeObserver?.observe(section));
    if (topbar) resizeObserver?.observe(topbar);
    window.addEventListener("scroll", requestSectionSync, { passive: true });
    window.addEventListener("resize", requestResizeSync, { passive: true });
    window.visualViewport?.addEventListener("resize", requestResizeSync, { passive: true });
    // The first read waits for the next frame: here, right after hydration, it
    // forced the whole page's style and layout in the middle of the effects.
    requestSectionSync();
    return () => {
      window.removeEventListener("scroll", requestSectionSync);
      window.removeEventListener("resize", requestResizeSync);
      window.visualViewport?.removeEventListener("resize", requestResizeSync);
      resizeObserver?.disconnect();
      shell?.style.removeProperty("--film-topbar-height");
      if (frame) window.cancelAnimationFrame(frame);
      window.clearTimeout(resizeSettleTimer);
    };
  }, []);

  return (
    <nav ref={navRef} className="world-section-nav" aria-label="世界の章">
      <a
        href="#story"
        aria-label="STORY：ストーリーへ移動"
        aria-current={activeSection === "story" ? "location" : undefined}
      >
        STORY
      </a>
      <a
        href="#riders"
        aria-label="RIDERS：ライダーへ移動"
        aria-current={activeSection === "riders" ? "location" : undefined}
      >
        RIDERS
      </a>
      <a
        href="#records"
        aria-label="RECORDS：記録へ移動"
        aria-current={activeSection === "records" ? "location" : undefined}
      >
        RECORDS
      </a>
    </nav>
  );
});

// The opening's handoff holds the World's ambient motion until its landing
// starts fading into the page (data-opening-handoff-arriving).
function openingHandoffHolds() {
  const root = document.documentElement;
  return (
    root.hasAttribute("data-opening-handoff-active") &&
    !root.hasAttribute("data-opening-handoff-arriving")
  );
}

export function WorldHome() {
  useWorldMode();
  useEffect(() => rememberWorldEntry(), []);
  useReadingFit("story");
  const { go, notifyOpeningDestination } = useLoadGate();
  const router = useRouter();
  const locationHash = useRouterState({ select: (state) => state.location.hash });
  const shellRef = useRef<HTMLDivElement>(null);
  const openingBrandRef = useRef<HTMLAnchorElement>(null);
  const openingSigilRef = useRef<HTMLSpanElement>(null);
  const openingHeroRef = useRef<HTMLElement>(null);
  const openingBackdropRef = useRef<HTMLDivElement>(null);
  const openingFocusRef = useRef<HTMLHeadingElement>(null);
  const [initialRiderTab, setInitialRiderTab] = useState(0);
  const {
    frames: posterFrames,
    show: goPoster,
    cancel: cancelPosterFrame,
    load: decodePosterFrame,
    settle: settlePosterFrame,
  } = useDecodedArtworkFrames();
  const poster = posterFrames.current.index;
  const prevPoster = posterFrames.previous?.index ?? null;
  const [posterFailure, setPosterFailure] = useState<number | null>(null);
  const [brokenPosterKey, setBrokenPosterKey] = useState<number | null>(null);
  const posterRestoring = useRef(false);
  const [posterResetting, setPosterResetting] = useState(false);
  const posterShuffleButton = useRef<HTMLButtonElement>(null);
  const [locked, setLocked] = useState(false);
  const [posterControlsFocused, setPosterControlsFocused] = useState(false);
  const posterControlsFocusedRef = useRef(false);
  const posterControlContacts = useRef(new Set<number>());
  const [shuffling, setShuffling] = useState(false);
  const [ambientPaused, setAmbientPaused] = useState(
    () => typeof document !== "undefined" && (document.hidden || openingHandoffHolds()),
  );
  const [managerTab, setManagerTab] = useState(0);
  const previousManagerTab = useRef(0);
  useLayoutEffect(() => {
    const previous = previousManagerTab.current;
    previousManagerTab.current = managerTab;
    if (previous === managerTab) return;
    return animateSelectionArrival(
      shellRef.current?.querySelector<HTMLElement>(".manager-archive-panel") ?? null,
      managerTab > previous ? 1 : -1,
    );
  }, [managerTab]);
  const [columnTab, setColumnTab] = useState(0);
  const [riderTab, setRiderTab] = useState(0);
  const [previousRiderTab, setPreviousRiderTab] = useState<number | null>(null);
  const [episode, setEpisode] = useState(0);
  const [episodePickup, setEpisodePickup] = useState<number | null>(null);
  const [pickupOpen, setPickupOpen] = useState(false);
  const [sideMenuOpen, setSideMenuOpen] = useState(false);
  const [heroVisible, setHeroVisible] = useState(true);
  // Read by the poster timer at once; the state follows when scrolling settles.
  const heroInViewRef = useRef(true);
  const [motionReduced, setMotionReduced] = useState(false);
  const managerRail = useRef<HTMLDivElement>(null);
  const columnRail = useRef<HTMLDivElement>(null);
  const riderRail = useRef<HTMLDivElement>(null);
  const episodeGridRef = useRef<HTMLDivElement>(null);
  const episodePickupDialogRef = useRef<HTMLDialogElement>(null);
  const episodePickupTriggerRef = useRef<HTMLButtonElement | null>(null);
  const episodePickupOpenedByKeyboard = useRef(false);
  const episodePointerFocusTimer = useRef<number | null>(null);
  const episodeScrollTimer = useRef<number | null>(null);
  const cancelEpisodePickupScrollReset = useRef<(() => void) | null>(null);
  const pickupBtnRef = useRef<HTMLButtonElement>(null);
  const pickupDialogRef = useRef<HTMLDialogElement>(null);
  const pickupRail = useRef<HTMLDivElement>(null);
  const pickupCloseTimer = useRef<number | null>(null);
  const cancelColumnPickupScrollReset = useRef<(() => void) | null>(null);
  const cancelPickupRails = useRef<(() => void) | null>(null);
  const shuffleTimers = useRef<number[]>([]);
  const shuffleSeen = useRef(new Set<number>());
  const shuffleActive = useRef(false);
  const shuffleRunId = useRef(0);
  const [posterInteraction, setPosterInteraction] = useState(0);
  const posterLoader = useRef<ReturnType<typeof createReadyPosterLoader> | null>(null);
  const episodeProgrammatic = useRef(false);
  const riderTabRef = useRef(riderTab);
  const riderSelection = useRef({ id: RIDERS[riderTab].id, poster, locked });
  const riderTransitionTimer = useRef<number | null>(null);
  const pausedAmbientAnimations = useRef<Animation[]>([]);

  const loadPoster = useCallback((index: number, priority: "high" | "low" = "high") => {
    posterLoader.current ??= createReadyPosterLoader((image, source) =>
      preparePosterImage(image, source),
    );
    return posterLoader.current.load(POSTERS[index].src, priority);
  }, []);

  const cancelPosterShuffle = useCallback(() => {
    setPosterInteraction(++shuffleRunId.current);
    shuffleTimers.current.forEach((timer) => window.clearTimeout(timer));
    shuffleTimers.current = [];
    shuffleActive.current = false;
    posterRestoring.current = false;
    cancelPosterFrame();
    setShuffling(false);
    setPosterResetting(false);
  }, [cancelPosterFrame]);

  useEffect(() => mountFilmMotion(shellRef.current), []);
  useEffect(() => keepLineAfterTurn(shellRef.current), []);
  useMirageBoot(shellRef);
  const building = useWorldAssembly(shellRef, motionReduced);
  useEffect(() => {
    building.current?.setPaused(sideMenuOpen || pickupOpen || episodePickup !== null);
  }, [building, sideMenuOpen, pickupOpen, episodePickup]);
  // A first rider or archive-tab choice paints its picture at once
  // (world-swap-warmups.ts). The return layout effect has set the shown rider.
  useEffect(
    () =>
      warmWorldSwaps(
        shellRef.current ?? document,
        RIDERS.map((rider) => rider.img),
        riderTabRef.current,
      ),
    [],
  );

  // A later pagehide needs the live choices without replaying the original
  // dossier return whenever the reader changes the rider or the artwork.
  useLayoutEffect(() => {
    riderSelection.current = { id: RIDERS[riderTab].id, poster, locked };
  }, [riderTab, poster, locked]);

  useLayoutEffect(() => {
    let stopAlign: (() => void) | undefined;
    const align = (ticket = readRiderReturn()) => {
      if (!ticket || ticket.id !== RIDERS[riderTabRef.current]?.id) return;
      const control = shellRef.current?.querySelector<HTMLButtonElement>(".rider-dossier-open");
      if (control) {
        stopAlign?.();
        stopAlign = restoreRiderControl(ticket, control, () => riderSelection.current);
      }
    };
    const restore = () => {
      const ticket = readRiderReturn();
      if (!ticket) return;
      const returnIndex = RIDERS.findIndex((rider) => rider.id === ticket.id);
      if (returnIndex < 0) return;
      riderTabRef.current = returnIndex;
      setInitialRiderTab(returnIndex);
      setRiderTab(returnIndex);
      if (ticket.poster != null && POSTERS[ticket.poster]) {
        const storedPoster = ticket.poster;
        cancelPosterShuffle();
        const runId = shuffleRunId.current;
        posterRestoring.current = true;
        // Returning to the same index only counts as a hit if its print works.
        // The entry image can already be broken before hydration.
        const image = shellRef.current?.querySelector<HTMLImageElement>(
          '#poster-stage .world-stage-image[data-layer="current"]',
        );
        const retry = !!(image?.complete && image.naturalWidth === 0 && image.getAttribute("src"));
        void goPoster(storedPoster, { retry }).then((ready) => {
          if (shuffleRunId.current !== runId) return;
          posterRestoring.current = false;
          setPosterFailure(ready ? null : storedPoster);
        });
      }
      if (ticket.locked != null) setLocked(ticket.locked);
      align(ticket);
    };
    restore();
    const onPageShow = (event: PageTransitionEvent) => {
      // BFCache kept the reader's live choices. Only resume a matching opener.
      if (event.persisted) align();
    };
    window.addEventListener("pageshow", onPageShow);
    return () => {
      stopAlign?.();
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [cancelPosterShuffle, goPoster, locationHash]);

  // The side menu's 六詠 row, the manager files' return links and the guides
  // land on #manager-archive: that is the 六詠 classification, even when
  // another tab was showing.
  useLayoutEffect(() => {
    if (locationHash !== "manager-archive") return;
    setManagerTab(0);
    syncRail(managerRail.current, 0);
  }, [locationHash]);

  const selectColumnForHash = useCallback((hash: string) => {
    const index = COLUMNS.findIndex((item) => hash === `world-column-${item.no}`);
    if (index < 0) return;
    setColumnTab(index);
    syncRail(columnRail.current, index);
  }, []);

  // A same-href load (the menu row tapped again after switching tabs) keeps
  // the hash, so the hash effects never hear it; the router still does.
  useEffect(
    () =>
      router.subscribe("onBeforeNavigate", ({ toLocation }) => {
        if (toLocation.pathname !== "/world") return;
        const hash = toLocation.hash.replace(/^#/, "");
        const index = MANAGER_ARCHIVE_HASHES.indexOf(hash);
        if (index < 0) {
          selectColumnForHash(hash);
          return;
        }
        setManagerTab(index);
        syncRail(managerRail.current, index);
      }),
    [router, selectColumnForHash],
  );

  useLayoutEffect(() => {
    if (locationHash !== "manager-archive-other") return;
    setManagerTab(2);
    syncRail(managerRail.current, 2);
  }, [locationHash]);

  useLayoutEffect(() => {
    if (locationHash !== "manager-archive-unmanaged") return;
    setManagerTab(1);
    syncRail(managerRail.current, 1);
  }, [locationHash]);

  useLayoutEffect(() => {
    if (locationHash !== "manager-archive-dogs") return;
    setManagerTab(3);
    syncRail(managerRail.current, 3);
  }, [locationHash]);

  // A search result opens one column: /world#world-column-02.
  useLayoutEffect(() => selectColumnForHash(locationHash), [locationHash, selectColumnForHash]);

  useLayoutEffect(() => {
    let firstFrame = 0;
    let secondFrame = 0;
    let retryFrame = 0;
    let cancelled = false;
    // LoadGate keeps the destination handshake open for 2.2s. Keep probing
    // connected targets for almost that whole window instead of assuming a
    // fixed 24-frame budget, which can expire early on throttled devices.
    const destinationReadyDeadline = window.performance.now() + 2_000;

    const announceDestination = () => {
      if (cancelled) return;
      const destination = {
        path: "/world",
        brand: openingBrandRef.current,
        sigil: openingSigilRef.current,
        hero: openingHeroRef.current,
        backdrop: openingBackdropRef.current,
        focus: openingFocusRef.current,
      };
      const targets = [
        destination.brand,
        destination.sigil,
        destination.hero,
        destination.backdrop,
        destination.focus,
      ];

      if (
        window.location.pathname === destination.path &&
        targets.every((target) => target?.isConnected)
      ) {
        notifyOpeningDestination(destination);
        return;
      }

      if (window.performance.now() < destinationReadyDeadline) {
        retryFrame = window.requestAnimationFrame(announceDestination);
      }
    };

    firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        announceDestination();
      });
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(firstFrame);
      window.cancelAnimationFrame(secondFrame);
      window.cancelAnimationFrame(retryFrame);
    };
  }, [notifyOpeningDestination]);

  useEffect(() => {
    let handoffActive = openingHandoffHolds();
    const syncAmbientPause = () => {
      setAmbientPaused(document.hidden || handoffActive);
    };
    const handleVisibilityChange = () => {
      handoffActive = openingHandoffHolds();
      syncAmbientPause();
    };
    const handleOpeningHandoff = (event: Event) => {
      const detail = (event as CustomEvent<{ active?: boolean }>).detail;
      handoffActive = typeof detail?.active === "boolean" ? detail.active : openingHandoffHolds();
      syncAmbientPause();
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    document.addEventListener("deception-world:opening-handoff", handleOpeningHandoff);
    syncAmbientPause();
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      document.removeEventListener("deception-world:opening-handoff", handleOpeningHandoff);
    };
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotionPreference = () => setMotionReduced(media.matches);
    syncMotionPreference();
    media.addEventListener?.("change", syncMotionPreference);
    return () => media.removeEventListener?.("change", syncMotionPreference);
  }, []);

  const selectRider = useCallback((next: number) => {
    const current = riderTabRef.current;
    if (current === next) return;
    if (riderTransitionTimer.current != null) window.clearTimeout(riderTransitionTimer.current);
    setPreviousRiderTab(current);
    riderTabRef.current = next;
    setRiderTab(next);
    riderTransitionTimer.current = window.setTimeout(() => {
      setPreviousRiderTab(null);
      riderTransitionTimer.current = null;
    }, 220);
  }, []);

  /* A pointer choice on a phone brings the chosen panel's top into view once,
     keeping the whole rail in sight: below 760 px the panel sits under the rail,
     often past the fold, so a tap only moved the highlight. One user-initiated
     scroll, no loop. It runs two frames after a completed selection, so a hold
     that is still dragging, the rail's page lock and a keyboard step (its tab
     is focus-visible) all leave the page where it is. #riders-return and
     syncRail dispatch no railselect, so a return never scrolls. */
  const revealRiderPanel = useCallback(() => {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (!window.matchMedia("(max-width: 760px)").matches) return;
        const rail = riderRail.current;
        if (!rail || rail.dataset.liquidDragging === "true") return;
        if (document.documentElement.hasAttribute("data-rail-lock")) return;
        const tab = rail.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
        if (!tab || tab.matches(":focus-visible")) return;
        const panel = document.getElementById("rider-active-panel");
        if (!panel) return;
        const top = panel.getBoundingClientRect().top;
        if (top <= window.innerHeight - 140) return;
        const headerBottom =
          document.querySelector(".site-shell > .topbar")?.getBoundingClientRect().bottom ?? 0;
        // Measure the layout, not the paint: the console's scroll-linked
        // entrance (mx-lift) still holds it low while it enters, and it has
        // settled by the time this scroll ends. The cap keeps the whole rail,
        // frame and corners, clear of the header.
        const layoutTop = (el: HTMLElement) => {
          let y = -window.scrollY;
          for (let n: HTMLElement | null = el; n; n = n.offsetParent as HTMLElement | null) {
            y += n.offsetTop + (n === el ? 0 : n.clientTop);
          }
          return y;
        };
        const dy = Math.min(
          layoutTop(panel) - window.innerHeight * 0.6,
          layoutTop(rail) - headerBottom - 12,
        );
        if (dy <= 24) return;
        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        window.scrollBy({ top: dy, behavior: reducedMotion ? "auto" : "smooth" });
      }),
    );
  }, []);

  useEffect(() => {
    const off1 = bindRail(managerRail.current, setManagerTab);
    const off2 = bindRail(columnRail.current, setColumnTab);
    const off3 = bindRail(riderRail.current, (i) => {
      selectRider(i);
      revealRiderPanel();
    });
    const off4 = bindRail(pickupRail.current, setColumnTab);
    const disposeRails = bootRailsAfterPaint();
    return () => {
      off1();
      off2();
      off3();
      off4();
      disposeRails();
    };
  }, [selectRider, revealRiderPanel]);

  useEffect(() => {
    const contacts = posterControlContacts.current;
    const end = (event: PointerEvent) => { contacts.delete(event.pointerId); };
    const reset = () => contacts.clear();
    window.addEventListener("pointerup", end, true);
    window.addEventListener("pointercancel", end, true);
    window.addEventListener("blur", reset);
    window.addEventListener("pagehide", reset);
    return () => {
      window.removeEventListener("pointerup", end, true);
      window.removeEventListener("pointercancel", end, true);
      window.removeEventListener("blur", reset);
      window.removeEventListener("pagehide", reset);
      reset();
    };
  }, []);

  useEffect(() => {
    if (locked || ambientPaused || motionReduced || !heroVisible) return;
    if (posterControlsFocused || posterResetting || posterFailure !== null) return;
    if (sideMenuOpen || pickupOpen || episodePickup !== null || shuffling) return;

    let cancelled = false;
    let decoding = false;
    let nextIndex = (poster + 1) % POSTERS.length;
    const runId = shuffleRunId.current;
    const canAdvance = () =>
      !cancelled &&
      shuffleRunId.current === runId &&
      !shuffleActive.current &&
      !posterRestoring.current &&
      !posterControlsFocusedRef.current &&
      posterControlContacts.current.size === 0 &&
      !document.hidden &&
      heroInViewRef.current &&
      !document.querySelector("dialog[open]");

    let warm: Promise<boolean> | undefined;
    const preload = mayPrefetchPoster()
      ? window.setTimeout(() => {
          if (canAdvance()) warm = loadPoster(nextIndex, "low").catch(() => false);
        }, 2400)
      : undefined;

    const timer = window.setInterval(async () => {
      if (decoding || !heroInViewRef.current || !canAdvance()) return;
      decoding = true;
      try {
        const ready = warm ? await warm : true;
        warm = undefined;
        if (!canAdvance()) return;
        const shown = ready && (await goPoster(nextIndex, { canShow: canAdvance }));
        if (!shown && canAdvance()) {
          // Leave a failed image in the collection, but continue rotating.
          nextIndex = (nextIndex + 1) % POSTERS.length;
          if (nextIndex === poster) nextIndex = (nextIndex + 1) % POSTERS.length;
        }
      } catch {
        // An automatic advance may fail. Keep the current poster for the next beat.
      } finally {
        decoding = false;
      }
    }, 5200);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.clearTimeout(preload);
    };
  }, [
    goPoster,
    loadPoster,
    ambientPaused,
    heroVisible,
    locked,
    motionReduced,
    poster,
    sideMenuOpen,
    pickupOpen,
    episodePickup,
    shuffling,
    posterControlsFocused,
    posterResetting,
    posterFailure,
    posterInteraction,
  ]);

  useEffect(() => {
    if (!ambientPaused) {
      const paused = pausedAmbientAnimations.current;
      pausedAmbientAnimations.current = [];
      paused.forEach((animation) => {
        if (animation.playState !== "paused") return;
        try {
          animation.play();
        } catch {
          // A route handoff can detach one animated node while the remaining
          // ambient loops are still valid. Resume each loop independently.
        }
      });
      return;
    }
    const pauseInfiniteAnimations = () => {
      const shell = shellRef.current;
      if (!shell || typeof shell.getAnimations !== "function") return;
      const runningLoops = shell
        .getAnimations({ subtree: true })
        .filter(
          (animation) =>
            animation.playState === "running" &&
            animation.effect?.getTiming().iterations === Infinity,
        );
      runningLoops.forEach((animation) => animation.pause());
      pausedAmbientAnimations.current = Array.from(
        new Set([...pausedAmbientAnimations.current, ...runningLoops]),
      );
    };
    pauseInfiniteAnimations();
    const frame = window.requestAnimationFrame(pauseInfiniteAnimations);
    return () => window.cancelAnimationFrame(frame);
  }, [ambientPaused]);

  useEffect(() => {
    if (motionReduced && shuffleActive.current) cancelPosterShuffle();
  }, [cancelPosterShuffle, motionReduced]);

  useEffect(() => {
    const paused =
      ambientPaused || !heroVisible || sideMenuOpen || pickupOpen || episodePickup !== null;
    if (paused && (shuffleActive.current || posterResetting)) cancelPosterShuffle();
  }, [
    cancelPosterShuffle,
    ambientPaused,
    heroVisible,
    sideMenuOpen,
    pickupOpen,
    episodePickup,
    posterResetting,
  ]);

  useEffect(() => {
    const shell = shellRef.current;
    if (!shell || typeof IntersectionObserver === "undefined") return;
    const regions = shell.querySelectorAll<HTMLElement>("[data-performance-region]");
    // Hero visibility only gates the poster autoplay. Commit it once scrolling
    // settles: re-rendering the page mid-fling costs a long frame on phones.
    let pendingHeroVisible: boolean | null = null;
    let heroVisibleTimer = 0;
    const commitHeroVisible = () => {
      heroVisibleTimer = 0;
      if (pendingHeroVisible === null) return;
      const next = pendingHeroVisible;
      pendingHeroVisible = null;
      startTransition(() => setHeroVisible(next));
    };
    const deferHeroVisible = () => {
      if (pendingHeroVisible === null) return;
      window.clearTimeout(heroVisibleTimer);
      heroVisibleTimer = window.setTimeout(commitHeroVisible, 180);
    };
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          (entry.target as HTMLElement).dataset.viewportActive = String(entry.isIntersecting);
          if (entry.target === openingHeroRef.current) {
            heroInViewRef.current = entry.isIntersecting;
            pendingHeroVisible = entry.isIntersecting;
            deferHeroVisible();
          }
        });
      },
      { rootMargin: "240px 0px" },
    );
    regions.forEach((region) => observer.observe(region));
    window.addEventListener("scroll", deferHeroVisible, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", deferHeroVisible);
      window.clearTimeout(heroVisibleTimer);
    };
  }, []);

  useEffect(() => {
    const grid = episodeGridRef.current;
    if (!grid) return;
    let frame = 0;
    let settleTimer = 0;
    let touching = false;
    const releaseProgrammaticScroll = () => {
      episodeProgrammatic.current = false;
      if (episodeScrollTimer.current != null) {
        window.clearTimeout(episodeScrollTimer.current);
        episodeScrollTimer.current = null;
      }
    };
    const syncFromScroll = () => {
      frame = 0;
      if (episodeProgrammatic.current) return;
      const cards = Array.from(grid.querySelectorAll<HTMLElement>(".episode-card"));
      if (!cards.length) return;
      const mid = grid.scrollLeft + grid.clientWidth / 2;
      let best = 0;
      let bestDist = Number.POSITIVE_INFINITY;
      cards.forEach((card, i) => {
        const center = card.offsetLeft + card.offsetWidth / 2;
        const dist = Math.abs(center - mid);
        if (dist < bestDist) {
          bestDist = dist;
          best = i;
        }
      });
      setEpisode((cur) => (cur === best ? cur : best));
    };
    const settleScroll = () => {
      window.clearTimeout(settleTimer);
      settleTimer = 0;
      if (touching || episodeProgrammatic.current) return;
      const cards = Array.from(grid.querySelectorAll<HTMLElement>(".episode-card"));
      const maxLeft = Math.max(0, grid.scrollWidth - grid.clientWidth);
      let target: HTMLElement | null = null;
      let distance = Number.POSITIVE_INFINITY;
      cards.forEach((card) => {
        const left = Math.min(
          maxLeft,
          Math.max(0, card.offsetLeft - (grid.clientWidth - card.clientWidth) / 2),
        );
        const delta = Math.abs(left - grid.scrollLeft);
        if (delta < distance) {
          distance = delta;
          target = card;
        }
      });
      // Native snapping can stop between cards after interrupted iOS momentum.
      // Align only after release and idle; never compete with a held gesture.
      if (target && distance > 1) scrollAxisX(grid, target);
      syncFromScroll();
    };
    const scheduleSettle = () => {
      window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(settleScroll, 180);
    };
    const startTouch = () => {
      touching = true;
      window.clearTimeout(settleTimer);
      releaseProgrammaticScroll();
    };
    const endTouch = (event: TouchEvent) => {
      // Lifting one of two fingers is not a release: the other still holds
      // the rail, and an alignment now would scroll under it.
      touching = Array.from(event.touches).some(
        (touch) => touch.target instanceof Node && grid.contains(touch.target),
      );
      if (!touching) scheduleSettle();
    };
    const onScroll = () => {
      scheduleSettle();
      if (frame) return;
      frame = requestAnimationFrame(syncFromScroll);
    };
    grid.addEventListener("touchstart", startTouch, { passive: true });
    grid.addEventListener("touchend", endTouch, { passive: true });
    grid.addEventListener("touchcancel", endTouch, { passive: true });
    grid.addEventListener("pointerdown", releaseProgrammaticScroll, { passive: true });
    grid.addEventListener("wheel", releaseProgrammaticScroll, { passive: true });
    grid.addEventListener("scroll", onScroll, { passive: true });
    grid.addEventListener("scrollend", settleScroll);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.clearTimeout(settleTimer);
      grid.removeEventListener("touchstart", startTouch);
      grid.removeEventListener("touchend", endTouch);
      grid.removeEventListener("touchcancel", endTouch);
      grid.removeEventListener("pointerdown", releaseProgrammaticScroll);
      grid.removeEventListener("wheel", releaseProgrammaticScroll);
      grid.removeEventListener("scroll", onScroll);
      grid.removeEventListener("scrollend", settleScroll);
    };
  }, []);

  useEffect(() => {
    syncRail(columnRail.current, columnTab);
    syncRail(pickupRail.current, columnTab);
  }, [columnTab]);

  useEffect(() => {
    syncRail(riderRail.current, riderTab);
    if (riderTab !== riderTabRef.current) return;
    // The active image may have failed before hydration or while fading out.
    const image = shellRef.current?.querySelector<HTMLImageElement>(
      "#rider-active-panel .rider-visual img.is-on",
    );
    if (image?.complete && image.naturalWidth === 0) recoverRiderArt(image);
  }, [riderTab]);

  // Only the selected classification's panel is rendered, so only its tab
  // names a panel; the others would point screen readers at nothing.
  useEffect(() => {
    managerRail.current?.querySelectorAll<HTMLElement>('button[role="tab"]').forEach((tab, i) => {
      if (i === managerTab) tab.setAttribute("aria-controls", `manager-panel-${i}`);
      else tab.removeAttribute("aria-controls");
    });
  }, [managerTab]);

  useEffect(() => {
    return () => {
      if (pickupCloseTimer.current != null) window.clearTimeout(pickupCloseTimer.current);
      shuffleRunId.current += 1;
      shuffleTimers.current.forEach((timer) => window.clearTimeout(timer));
      shuffleActive.current = false;
      posterLoader.current?.dispose();
      posterLoader.current = null;
      if (riderTransitionTimer.current != null) window.clearTimeout(riderTransitionTimer.current);
      if (episodeScrollTimer.current != null) window.clearTimeout(episodeScrollTimer.current);
      if (episodePointerFocusTimer.current != null) {
        window.clearTimeout(episodePointerFocusTimer.current);
      }
      cancelEpisodePickupScrollReset.current?.();
      cancelColumnPickupScrollReset.current?.();
      cancelPickupRails.current?.();
    };
  }, []);
  // The first print is in the server HTML. If it
  // fails before hydration, React attaches onError too late to hear it and
  // the stage keeps a broken image instead of offering 再試行; read the
  // element once instead (a fast cache or network error on Safari settles
  // before hydration).
  useEffect(() => {
    const image = shellRef.current?.querySelector<HTMLImageElement>(
      '#poster-stage .world-stage-image[data-layer="current"]',
    );
    if (image?.complete && image.naturalWidth === 0 && image.getAttribute("src")) {
      setBrokenPosterKey(0);
      setPosterFailure(0);
    }
  }, []);
  const current = POSTERS[poster];
  const rider = RIDERS[riderTab];
  const column = COLUMNS[columnTab];
  const selectedEpisodePickup = episodePickup == null ? null : EPISODES[episodePickup];

  const requestPoster = async (next: number, retry = false) => {
    cancelPosterShuffle();
    const runId = shuffleRunId.current;
    const retryControl = retry ? document.activeElement : null;
    if (!retry) setPosterFailure(null);
    setPosterResetting(true);
    const ready = await goPoster(next, {
      retry: retry || (next === poster && brokenPosterKey === posterFrames.current.key),
    });
    if (shuffleRunId.current !== runId) return;
    if (ready && retryControl && retryControl === document.activeElement) {
      posterShuffleButton.current?.focus({ preventScroll: true });
    }
    setPosterResetting(false);
    setPosterFailure(ready ? null : next);
  };

  const shufflePoster = (trigger?: "flick" | React.MouseEvent<HTMLButtonElement>) => {
    if (ambientPaused || shuffleActive.current) return;
    posterRestoring.current = false;
    cancelPosterFrame();
    setPosterFailure(null);
    setPosterResetting(false);
    shuffleActive.current = true;
    setShuffling(true);
    setLocked(true);
    const runId = ++shuffleRunId.current;
    shuffleTimers.current.forEach((timer) => window.clearTimeout(timer));
    shuffleTimers.current = [];

    const draw = drawPoster(POSTERS.length, poster, shuffleSeen.current, window.crypto);
    const finalPoster = draw.index;
    const ownsShuffle = () => shuffleActive.current && shuffleRunId.current === runId;
    const candidateIsCurrent = () =>
      ownsShuffle() &&
      heroInViewRef.current &&
      !document.hidden &&
      !document.querySelector("dialog[open]");
    const stopIfUnavailable = () => {
      if (candidateIsCurrent()) return false;
      if (ownsShuffle()) cancelPosterShuffle();
      return true;
    };
    const canAnimateShuffle = () =>
      !motionReduced &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches &&
      mayPrefetchPoster();
    const schedule = (callback: () => void, delay: number) => {
      shuffleTimers.current.push(window.setTimeout(callback, delay));
    };
    const completeShuffle = () => {
      if (stopIfUnavailable()) return;
      shuffleActive.current = false;
      shuffleTimers.current = [];
      setShuffling(false);
    };
    const selectFinal = async (ready: boolean, animate: boolean) => {
      if (stopIfUnavailable()) return;
      if (!ready) cancelPosterFrame();
      const shown =
        ready &&
        (await goPoster(finalPoster, {
          canShow: candidateIsCurrent,
          transition: animate ? "shuffle-final" : "instant",
        }));
      if (stopIfUnavailable()) return;
      if (!shown) setPosterFailure(finalPoster);
      else draw.accept();
      if (shown && animate) schedule(completeShuffle, POSTER_SHUFFLE_SETTLE_MS);
      else completeShuffle();
    };

    const finalReady = loadPoster(finalPoster);
    // A flick deals the result directly. No intermediate image request or
    // minimum spin time, but the mounted image still has to decode.
    if (trigger === "flick" || !canAnimateShuffle()) {
      void finalReady.then((ready) => selectFinal(ready, trigger === "flick" && canAnimateShuffle()));
      return;
    }

    const preview = (poster + 1) % POSTERS.length;
    if (preview !== poster && preview !== finalPoster) {
      const previewDeadline = performance.now() + POSTER_SHUFFLE_PREVIEW_CUTOFF_MS;
      let leadElapsed = false;
      let previewReady = false;
      let previewPending = false;
      const canShowPreview = () =>
        candidateIsCurrent() && performance.now() < previewDeadline && canAnimateShuffle();
      const selectPreview = () => {
        if (!leadElapsed || !previewReady || !canShowPreview()) return;
        previewPending = true;
        void goPoster(preview, { canShow: canShowPreview, transition: "shuffle-preview" }).then(
          () => { previewPending = false; },
        );
      };
      // Turn one ready print, leaving a full beat for it before the landing.
      // If its mounted element is still decoding at the cutoff, keep the
      // current print and let the chosen result take priority.
      schedule(() => {
        leadElapsed = true;
        selectPreview();
      }, POSTER_SHUFFLE_PREVIEW_START_MS);
      schedule(() => {
        if (ownsShuffle() && previewPending) cancelPosterFrame();
      }, POSTER_SHUFFLE_PREVIEW_CUTOFF_MS);
      void loadPoster(preview, "low").then((ready) => {
        previewReady = ready;
        selectPreview();
      });
    }

    schedule(() => {
      if (stopIfUnavailable()) return;
      void finalReady.then((ready) => selectFinal(ready, canAnimateShuffle()));
    }, POSTER_SHUFFLE_LANDING_MS);
  };

  const goEpisode = (index: number) => {
    const next = Math.max(0, Math.min(EPISODES.length - 1, index));
    setEpisode(next);
    const card = episodeGridRef.current?.querySelectorAll<HTMLElement>(".episode-card")[next];
    episodeProgrammatic.current = true;
    scrollAxisX(episodeGridRef.current, card ?? null);
    if (episodeScrollTimer.current != null) window.clearTimeout(episodeScrollTimer.current);
    episodeScrollTimer.current = window.setTimeout(() => {
      episodeProgrammatic.current = false;
      episodeScrollTimer.current = null;
    }, 520);
  };

  // Keep the touched print in place until release, including a decode
  // which began before the finger or trackpad press landed.
  const holdPoster = (event: React.PointerEvent<HTMLElement>) => {
    if (event.button === 0) posterControlContacts.current.add(event.pointerId);
  };
  const flickShuffle = usePosterAction(() => shufflePoster("flick"));
  useEffect(
    () =>
      watchPosterSwipe(posterShuffleButton.current, {
        canSwipe: () => !shuffleActive.current && heroInViewRef.current,
        onSwipe: flickShuffle,
      }),
    [flickShuffle],
  );

  const openEpisodePickup = (
    index: number,
    trigger: HTMLButtonElement,
    openedByKeyboard: boolean,
  ) => {
    const dialog = episodePickupDialogRef.current;
    if (!dialog || !EPISODES[index]?.pickups?.length) return;
    if (episodePointerFocusTimer.current != null) {
      window.clearTimeout(episodePointerFocusTimer.current);
      episodePointerFocusTimer.current = null;
    }
    episodeGridRef.current?.removeAttribute("data-pointer-focus-suppressed");
    goEpisode(index);
    episodePickupTriggerRef.current = trigger;
    episodePickupOpenedByKeyboard.current = openedByKeyboard;
    setEpisodePickup(index);
    cancelEpisodePickupScrollReset.current?.();
    if (!dialog.open) {
      try {
        dialog.showModal();
      } catch {
        /* already open */
      }
    }
    if (!openedByKeyboard) dialog.focus({ preventScroll: true });
    cancelEpisodePickupScrollReset.current = settlePickupScroll(
      dialog,
      [".episode-pickup-panel"],
      () => {
        if (episodePickupOpenedByKeyboard.current) {
          dialog
            .querySelector<HTMLButtonElement>(".episode-pickup-close")
            ?.focus({ preventScroll: true });
        } else {
          dialog.focus({ preventScroll: true });
        }
      },
    );
  };

  const closeEpisodePickup = () => {
    cancelEpisodePickupScrollReset.current?.();
    cancelEpisodePickupScrollReset.current = null;
    const dialog = episodePickupDialogRef.current;
    if (dialog?.open) dialog.close();
  };

  const openPickup = () => {
    const dlg = pickupDialogRef.current;
    if (!dlg) return;
    if (pickupCloseTimer.current != null) {
      window.clearTimeout(pickupCloseTimer.current);
      pickupCloseTimer.current = null;
    }
    delete dlg.dataset.closing;
    cancelColumnPickupScrollReset.current?.();
    cancelPickupRails.current?.();
    if (!dlg.open) {
      try {
        dlg.showModal();
      } catch {
        /* already open */
      }
    }
    // WebKit otherwise auto-focuses the first column tab for a frame after a
    // pointer slide, making column 01 look selected even when another column
    // is active. Move focus to the neutral dialog surface immediately; the
    // rail remains keyboard-accessible when a user deliberately tabs into it.
    dlg.focus({ preventScroll: true });
    setPickupOpen(true);
    syncRail(pickupRail.current, columnTab);
    cancelColumnPickupScrollReset.current = settlePickupScroll(
      dlg,
      [".world-column-dialog-card"],
      () => {
        cancelPickupRails.current = scheduleRailBoot((boot) => {
          if (!dlg.open || !dlg.isConnected) return;
          boot(dlg);
          pickupRail.current?.dispatchEvent(new Event("liquidrelayout"));
        });
        dlg.focus({ preventScroll: true });
      },
    );
  };

  const closePickup = (event?: { stopPropagation?: () => void; preventDefault?: () => void }) => {
    event?.stopPropagation?.();
    const dlg = pickupDialogRef.current;
    if (!dlg?.open) {
      setPickupOpen(false);
      return;
    }
    if (dlg.dataset.closing === "true") return;
    cancelColumnPickupScrollReset.current?.();
    cancelPickupRails.current?.();
    cancelColumnPickupScrollReset.current = null;
    dlg.dataset.closing = "true";
    if (pickupCloseTimer.current != null) window.clearTimeout(pickupCloseTimer.current);
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    pickupCloseTimer.current = window.setTimeout(
      () => {
        try {
          dlg.close();
        } catch {
          /* already closed */
        }
        delete dlg.dataset.closing;
        pickupCloseTimer.current = null;
        setPickupOpen(false);
      },
      reducedMotion ? 0 : 360,
    );
  };

  useDialogHistoryDismiss(episodePickupDialogRef, () => {
    episodePickupOpenedByKeyboard.current = false;
    closeEpisodePickup();
  });
  useDialogHistoryDismiss(pickupDialogRef, () => {
    cancelColumnPickupScrollReset.current?.();
    cancelPickupRails.current?.();
    cancelColumnPickupScrollReset.current = null;
    if (pickupCloseTimer.current != null) window.clearTimeout(pickupCloseTimer.current);
    pickupCloseTimer.current = null;
    pickupDialogRef.current?.close();
    setPickupOpen(false);
  });

  return (
    <main
      ref={shellRef}
      className="site-shell motion-on film-edition mirage-edition"
      data-motion-enabled="true"
    >
      <WorldAtmosphere />
      <SideMenuLayer open={sideMenuOpen} onOpenChange={setSideMenuOpen} />
      <div className="ambient" aria-hidden="true">
        <div className="ambient-grid" />
        <div className="ambient-orb orb-a" />
        <div className="ambient-orb orb-b" />
        <div className="grain" />
      </div>

      <header className="topbar">
        <div className="topbar-leading">
          <a
            ref={openingBrandRef}
            className="brand"
            href="#top"
            aria-label="Deception World トップへ"
          >
            <span ref={openingSigilRef} className="brand-sigil">
              <i>DW</i>
            </span>
            <span>
              <b>DECEPTION WORLD</b>
              <small>KAMEN RIDER SAGA</small>
            </span>
          </a>
        </div>
        <WorldSectionNav />
        <div className="topbar-actions">
          <SideMenuTrigger open={sideMenuOpen} onOpenChange={setSideMenuOpen} />
        </div>
      </header>
      <section
        ref={openingHeroRef}
        className="hero world-artwork-hero"
        id="top" tabIndex={-1} data-skip-native-target=""
        data-performance-region
      >
        <div ref={openingBackdropRef} className="world-artwork-light" aria-hidden="true" />
        <ArtworkStage
          variant="world"
          className="world-poster-stage"
          artwork={{
            id: current.src,
            src: current.src,
            alt: current.alt,
            width: current.width,
            height: current.height,
          }}
          economy={motionReduced}
          media={
            <div
              className="world-poster-media"
              id="poster-stage"
              onPointerDownCapture={holdPoster}
              tabIndex={-1}
              aria-busy={shuffling || posterResetting}
            >
              <PosterLight index={poster} />
              <div
                className="world-stage-media"
                data-transitioning={prevPoster !== null}
                data-poster-transition={posterFrames.current.transition ?? "standard"}
              >
                {[posterFrames.previous, posterFrames.current, posterFrames.pending].map(
                  (frame) => {
                    if (!frame) return null;
                    const art = POSTERS[frame.index];
                    const staged = frame === posterFrames.pending;
                    const active = frame === posterFrames.current;
                    const layer = staged ? "pending" : active ? "current" : "previous";
                    return (
                      <img
                        className={`world-stage-image world-stage-image-${layer}`}
                        data-layer={layer}
                        key={frame.key}
                        data-failed={brokenPosterKey === frame.key || undefined}
                        src={art.src}
                        width={art.width}
                        height={art.height}
                        {...posterImage(art.src)}
                        alt={active ? art.alt : ""}
                        fetchPriority={
                          frame.key === 0 ||
                          (staged && (posterResetting || (shuffling && frame.transition !== "shuffle-preview")))
                            ? "high"
                            : "low"
                        }
                        decoding="async"
                        onLoad={(event) => {
                          if (staged) void decodePosterFrame(frame, event.currentTarget);
                          else if (active && brokenPosterKey === frame.key) {
                            setBrokenPosterKey(null);
                            setPosterFailure((failed) => (failed === frame.index ? null : failed));
                          }
                        }}
                        onError={() => {
                          if (staged) settlePosterFrame(frame, false);
                          else if (active) {
                            setBrokenPosterKey(frame.key);
                            setPosterFailure(frame.index);
                          }
                        }}
                      />
                    );
                  },
                )}
              </div>
            </div>
          }
          controls={
            <div
              className="world-stage-controls"
              onPointerDownCapture={holdPoster}
              onFocusCapture={() => {
                posterControlsFocusedRef.current = true;
                setPosterControlsFocused(true);
              }}
              onBlurCapture={(event) => {
                if (event.currentTarget.contains(event.relatedTarget)) return;
                posterControlsFocusedRef.current = false;
                setPosterControlsFocused(false);
              }}
            >
              <WorldPosterReel
                posters={POSTERS}
                current={poster}
                previous={posterFrames.current.transition === "instant" ? null : prevPoster}
                busy={shuffling || posterResetting}
                select={(index) => {
                  setLocked(true);
                  return requestPoster(index);
                }}
              />
              <div
                className="world-stage-control-cluster"
                role="group"
                aria-label="キービジュアル操作"
              >
                <button
                  ref={posterShuffleButton}
                  type="button"
                  className="poster-shuffle dw-control-surface"
                  aria-disabled={shuffling}
                  aria-busy={shuffling}
                  aria-label="ポスターをシャッフル（SHUFFLE POSTER）"
                  onClick={shufflePoster}
                >
                  <span aria-hidden="true">
                    <UiVectorIcon kind="shuffle" size={18} />
                  </span>
                  <b className="world-stage-state-label" aria-hidden="true">
                    <span data-inactive={shuffling || undefined}>SHUFFLE POSTER</span>
                    <span data-inactive={!shuffling || undefined}>SHUFFLING...</span>
                  </b>
                </button>
                <button
                  type="button"
                  className="poster-reset dw-control-surface"
                  aria-disabled={poster === 0 && !shuffling && !posterResetting}
                  aria-label="先頭のポスターへ戻る（RESET）"
                  onClick={() => {
                    if (poster !== 0 || shuffling || posterResetting) void requestPoster(0);
                  }}
                >
                  <span aria-hidden="true">
                    <UiVectorIcon kind="reset" size={17} />
                  </span>
                  <b>RESET</b>
                </button>
                <button
                  type="button"
                  className={
                    locked
                      ? "poster-lock dw-control-surface is-locked"
                      : "poster-lock dw-control-surface is-unlocked"
                  }
                  aria-pressed={locked}
                  aria-label={
                    locked ? "ロックを解除して自動切替にする" : "ポスターをロックして固定する"
                  }
                  onClick={() => {
                    cancelPosterShuffle();
                    setLocked((v) => !v);
                  }}
                >
                  <span aria-hidden="true">
                    {locked ? (
                      <svg viewBox="0 0 24 24" width="14" height="14">
                        <path
                          d="M8 10V8a4 4 0 0 1 8 0v2"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                        />
                        <rect
                          x="6"
                          y="10"
                          width="12"
                          height="10"
                          rx="2"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                        />
                      </svg>
                    ) : (
                      <svg viewBox="0 0 24 24" width="14" height="14">
                        <path
                          d="M8 10V8a4 4 0 0 1 7.5-2"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                        />
                        <rect
                          x="6"
                          y="10"
                          width="12"
                          height="10"
                          rx="2"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                        />
                      </svg>
                    )}
                  </span>
                  <b className="world-stage-state-label" aria-hidden="true">
                    <span data-inactive={locked || undefined}>自動切替</span>
                    <span data-inactive={!locked || undefined}>固定中</span>
                  </b>
                </button>
              </div>
              <div className="world-stage-readout">
                <output
                  aria-label="表示中のポスター"
                  aria-live={locked || posterControlsFocused ? "polite" : "off"}
                  aria-atomic="true"
                  aria-busy={shuffling || posterResetting}
                >
                  {String(poster + 1).padStart(2, "0")} / {String(POSTERS.length).padStart(2, "0")}
                </output>
                <PosterDiscussionSlot />
              </div>
              {posterFailure !== null && (
                <div className="world-poster-recovery">
                  <span role="status">画像を読み込めませんでした。</span>
                  <button
                    type="button"
                    aria-disabled={posterResetting}
                    onClick={() => {
                      if (!posterResetting) void requestPoster(posterFailure, true);
                    }}
                  >
                    {posterResetting ? "読み込み中" : "再試行"}
                  </button>
                </div>
              )}
            </div>
          }
        >
          <div className="world-stage-front">
            <div className="world-stage-identity" data-film-reveal>
              <FilmTextScan />
              <p className="anime-work-title">
                <span>仮面ライダーサーガ 劇場版第二作</span>
                <b>
                  <i className="mr-word" data-text="DECEPTION">
                    DECEPTION
                  </i>{" "}
                  <i className="mr-word" data-text="WORLD">
                    WORLD
                  </i>
                </b>
              </p>
            </div>
            <div className="world-stage-copy">
              <p className="eyebrow">
                <span>THE SECOND SAGA</span>
                <i />
              </p>
              <h1
                ref={openingFocusRef}
                tabIndex={-1}
                data-opening-handoff-focus-target
                data-film-reveal
              >
                <FilmTextScan />
                <span>世界は、</span>
                <strong>
                  <i className="mr-redact">欺瞞</i>で<wbr />できて<wbr />いる。
                </strong>
              </h1>
              <div className="world-stage-actions">
                <a className="primary-action dw-control-surface" href="#story">
                  <span>ENTER THE WORLD</span>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M5 12h13M13 6l6 6-6 6" />
                  </svg>
                </a>
                <a className="text-action" href="#poster-stage">
                  POSTER
                </a>
              </div>
            </div>
          </div>
          <div className="world-stage-context">
            <p className="world-stage-lead">
              救うべき世界は、目の前にある。
              <br />
              6人の最上位管理人と8人のライダーが、現実世界を舞台に交錯する。
            </p>
          </div>
        </ArtworkStage>
        <a className="scroll-cue" href="#op" aria-label="オープニング">
          <i />
        </a>
      </section>

      <ThemeVideo
        theme="op"
        title="なとり「SPEED」"
        videoId="4Qh2xfLqa0g"
        still={{ ...posterImage("/poster-card-16.jpeg"), width: 1672, height: 941 }}
      />

      <section className="story-section" id="story">
        <div className="section-index" data-film-reveal>
          <span>01</span>
          <i className="film-boundary-line" aria-hidden="true" />
        </div>
        <div className="story-layout">
          <div className="story-art" aria-hidden="true">
            <img
              src="/episode-03-deception-world.jpeg"
              {...episodeThumbnail("/episode-03-deception-world.jpeg")}
              sizes="(max-width: 559px) 76vw, (max-width: 899px) 100vw, 50vw"
              alt=""
              width={1086}
              height={1448}
              loading="lazy"
              decoding="async"
              data-build="violet"
            />
          </div>
          <div className="story-heading">
            <h2 data-film-reveal data-text-reveal="heading" aria-label={revealLabel(STORY_TITLE)}>
              <FilmTextScan />
              <RevealText>{STORY_TITLE}</RevealText>
            </h2>
            <nav className="world-story-paths" aria-label="物語の登場人物">
              <a href="#riders">
                ライダー
                <UiVectorIcon kind="arrow-right" size={15} />
              </a>
              <a
                href="#manager-archive"
                onClick={(event) => {
                  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
                  setManagerTab(0);
                  syncRail(managerRail.current, 0);
                }}
              >
                六詠
                <UiVectorIcon kind="arrow-right" size={15} />
              </a>
              <a href="#cast-roster">
                人物一覧
                <UiVectorIcon kind="arrow-right" size={15} />
              </a>
            </nav>
          </div>
          <div className="story-copy">
            <p className="story-lead story-lead-sequel">
              <span>『ドリームチャプター』に続く</span>
              <span>劇場版第二作</span>
            </p>
            <p data-text-reveal="copy">
              <RevealText copy>
                荒廃した碧栄で追われる月城悠真の前に、死んだはずのベル・アレインが現れるが、悠真はその手を取れず逃走を続ける。一方、サーガが管理人ローアの管轄から逸脱したことを知ったレックス・ロワは、六詠の介入を決める。
              </RevealText>
            </p>
            <p data-text-reveal="copy">
              <RevealText copy>
                悠真をかばうベルとローアに、刑事、怪盗、CODEのエージェントが加勢する。しかし、共闘してもフリートを攻略できない。再襲撃に備え、ベルはレジェンズルーレットを求めてREALMSフランス本部へ向かう。
              </RevealText>
            </p>
            <p data-text-reveal="copy">
              <RevealText copy>
                次に一行を狙ったのは六詠第三位のシュザだった。真守を連れ去られた悠真たちは、人の願いさえ書き換える支配と、夜明護尊に阻まれる。天守閣で追い詰められた彼らに残された逃げ道は、悠真自身の夢へと続いていた。
              </RevealText>
            </p>
          </div>
        </div>

        <div className="world-story-navigation">
          <MirageTicker variant="open" records={EPISODES.length} />
          <WorldContents />
          <WorldExploration />
        </div>

        <div className="threat-panel" id="manager-archive" data-performance-region>
          <span
            id="manager-archive-dogs"
            className="manager-archive-return-anchor"
            aria-hidden="true"
          />
          <span
            id="manager-archive-other"
            className="manager-archive-return-anchor"
            aria-hidden="true"
          />
          <span
            id="manager-archive-unmanaged"
            className="manager-archive-return-anchor"
            aria-hidden="true"
          />
          <div className="threat-copy" data-film-reveal>
            <h3>
              {managerTab === 0 ? (
                <>
                  SIX SIGNALS
                  <br />
                  ABOVE THE WORLD.
                </>
              ) : managerTab === 1 ? (
                <>
                  OUTSIDE
                  <br />
                  THE SYSTEM.
                </>
              ) : managerTab === 2 ? (
                <>
                  OTHER
                  <br />
                  RECORDS.
                </>
              ) : (
                <>
                  DOGS
                  <br />
                  RECORDS.
                </>
              )}
            </h3>
            <p>
              {managerTab === 0 ? (
                <RingCopy text="最上位管理人、六詠。六つの個体記録を照合できます。" />
              ) : managerTab === 1 ? (
                "六詠にも通常の管理人体系にも属さない、ダンテ／ヴァルグの人物資料を閲覧できます。"
              ) : managerTab === 2 ? (
                "物語に関わる、その他の人物資料を閲覧できます。"
              ) : (
                "終の来訪者『犬』の個体記録を閲覧できます。"
              )}
            </p>
          </div>
          <div className="signal-column">
            <ManagerRail ref={managerRail} />

            {managerTab === 0 ? (
              <div
                id="manager-panel-0"
                key="managers"
                className="manager-archive-panel is-managers"
                role="tabpanel"
                aria-labelledby="manager-tab-0"
              >
                <div
                  className="manager-slot-grid signal-array"
                  aria-label="六詠を示す6つのシグナル"
                >
                  <GuardedLink
                    className="signal has-visual is-accessible is-face-safe zeus-signal"
                    to="/managers/zeus"
                    assets={MANAGER_ASSETS.zeus}
                    style={{ ["--delay" as string]: "0s" }}
                    aria-label="六詠I ゼウスの個別資料を開く"
                  >
                    <img
                      src="/manager-zeus-thumb.jpeg"
                      {...managerThumbnail("zeus")}
                      alt="ゼウスのキャラクタービジュアル"
                      width={640}
                      height={497}
                      style={{ objectPosition: "50% 0%" }}
                      loading="lazy"
                      decoding="async"
                    />
                    <span>I</span>
                    <i />
                    <b>ゼウス</b>
                    <em className="signal-apex" aria-hidden="true">
                      <svg viewBox="0 0 24 24" focusable="false">
                        <path d="M12 1.5 14.4 9.6 22.5 12l-8.1 2.4L12 22.5l-2.4-8.1L1.5 12l8.1-2.4L12 1.5Z" />
                      </svg>
                    </em>
                  </GuardedLink>
                  <GuardedLink
                    className="signal has-visual is-accessible"
                    to="/managers/rex-loi"
                    assets={MANAGER_ASSETS["rex-loi"]}
                    style={{ ["--delay" as string]: "0.16s" }}
                    aria-label="六詠II レックス・ロワの個別資料を開く"
                  >
                    <img
                      src="/manager-rex-loi-thumb.jpeg"
                      {...managerThumbnail("rex-loi")}
                      alt="レックス・ロワのキャラクタービジュアル"
                      width={640}
                      height={960}
                      style={{ objectPosition: "50% 0%" }}
                      loading="lazy"
                      decoding="async"
                    />
                    <span>II</span>
                    <i />
                    <b>レックス・ロワ</b>
                    <CastTurnFace member="rex-loi" />
                  </GuardedLink>
                  <GuardedLink
                    className="signal has-visual is-accessible"
                    to="/managers/shuza"
                    assets={MANAGER_ASSETS.shuza}
                    style={{ ["--delay" as string]: "0.32s" }}
                    aria-label="六詠III シュザの個別資料を開く"
                  >
                    <img
                      src="/manager-shuza-thumb.jpeg"
                      {...managerThumbnail("shuza")}
                      alt="シュザのキャラクタービジュアル"
                      width={640}
                      height={913}
                      style={{ objectPosition: "50% 16%" }}
                      loading="lazy"
                      decoding="async"
                    />
                    <span>III</span>
                    <i />
                    <b>シュザ</b>
                    <CastTurnFace member="shuza" />
                  </GuardedLink>
                  <GuardedLink
                    className="signal has-visual is-accessible lejas-signal"
                    to="/managers/lejas"
                    assets={MANAGER_ASSETS.lejas}
                    style={{ ["--delay" as string]: "0.48s" }}
                    aria-label="六詠IV レジャスの個別資料を開く"
                  >
                    <img
                      src="/manager-lejas-portrait-thumb.jpeg"
                      {...managerThumbnail("lejas-portrait")}
                      alt="レジャスの顔アップ"
                      width={640}
                      height={799}
                      style={{ objectPosition: "50% 8%", objectFit: "cover" }}
                      loading="lazy"
                      decoding="async"
                    />
                    <span>IV</span>
                    <i />
                    <b>レジャス</b>
                    <CastTurnFace member="lejas" />
                  </GuardedLink>
                  <GuardedLink
                    className="signal has-visual is-accessible is-face-safe"
                    to="/managers/opus"
                    assets={MANAGER_ASSETS.opus}
                    style={{ ["--delay" as string]: "0.64s" }}
                    aria-label="六詠V オパスの個別資料を開く"
                  >
                    <img
                      src="/manager-opus-thumb.jpeg"
                      {...managerThumbnail("opus")}
                      alt="オパスのキャラクタービジュアル"
                      width={640}
                      height={851}
                      style={{ objectPosition: "50% 0%" }}
                      loading="lazy"
                      decoding="async"
                    />
                    <span>V</span>
                    <i />
                    <b>オパス</b>
                    <CastTurnFace member="opus" />
                  </GuardedLink>
                  <GuardedLink
                    className="signal has-visual is-accessible"
                    to="/managers/reemu"
                    assets={MANAGER_ASSETS.reemu}
                    style={{ ["--delay" as string]: "0.8s" }}
                    aria-label="六詠VI リームーの個別資料を開く"
                  >
                    <img
                      src="/manager-reemu-thumb.jpeg"
                      {...managerThumbnail("reemu")}
                      alt="リームーのキャラクタービジュアル"
                      width={540}
                      height={960}
                      style={{ objectPosition: "50% 14%" }}
                      loading="lazy"
                      decoding="async"
                    />
                    <span>VI</span>
                    <i />
                    <b>リームー</b>
                    <CastTurnFace member="reemu" />
                  </GuardedLink>
                  <CastTurnEdges group="rikuei" />
                </div>
              </div>
            ) : managerTab === 1 ? (
              <div
                id="manager-panel-1"
                key="unmanaged"
                className="manager-archive-panel is-unmanaged"
                role="tabpanel"
                aria-labelledby="manager-tab-1"
              >
                <p className="visually-hidden">管理外。ダンテの人物資料を閲覧できます。</p>
                <div className="manager-slot-grid unmanaged-array" aria-label="管理外">
                  <GuardedLink
                    className="dante-archive"
                    to="/characters/dante"
                    assets={["/character-dante.webp"]}
                    aria-label="ダンテ／ヴァルグの人物資料へ"
                  >
                    <span className="dante-visual">
                      <img
                        src="/character-dante-thumb.webp"
                        alt="ダンテのキャラクタービジュアル"
                        width={360}
                        height={450}
                        loading="lazy"
                        decoding="async"
                      />
                    </span>
                    <span className="dante-copy">
                      <b>ダンテ／ヴァルグ</b>
                      <em>管理人殺し ／ 第二の犬</em>
                    </span>
                  </GuardedLink>
                  {Array.from({ length: 5 }, (_, index) => (
                    <ArchivePlaceholder key={index} index={index + 2} tone="unmanaged" />
                  ))}
                </div>
              </div>
            ) : managerTab === 3 ? (
              <div
                id="manager-panel-3"
                key="dogs"
                className="manager-archive-panel is-other is-dogs"
                role="tabpanel"
                aria-labelledby="manager-tab-3"
              >
                <h4>終の来訪者『犬』</h4>
                <div className="manager-slot-grid other-array" aria-label="犬の個体記録">
                  <GuardedLink
                    className="other-archive-card"
                    to="/characters/dante"
                    hash="character-section-04"
                    assets={["/character-varg-20261021-720.webp"]}
                    aria-label="第二の犬 ダンテ／ヴァルグの人物資料を開く"
                  >
                    <img
                      src="/character-varg-20261021-360.webp"
                      srcSet="/character-varg-20261021-360.webp 360w, /character-varg-20261021-720.webp 720w, /character-varg-20261021.webp 1088w"
                      sizes="(max-width: 760px) 45vw, 360px"
                      alt="第二の犬・ヴァルグの本来形態"
                      width={1088}
                      height={1445}
                      style={{ objectFit: "contain" }}
                      loading="lazy"
                      decoding="async"
                    />
                    <span className="other-card-shade" aria-hidden="true" />
                    <span className="other-card-code">SECOND DOG / 02</span>
                    <span className="other-card-copy">
                      <small>第二の犬・ヴァルグ</small>
                      <b>ダンテ／ヴァルグ</b>
                      <i>始原的管理外存在</i>
                    </span>
                  </GuardedLink>
                  {/* The fifth Dog (owner, 2026-11-30): his card shows the owner's
                      landscape key art and opens his original form enlarged
                      (other-artwork-card.tsx, DOG_ARTWORK). */}
                  <OtherArtworkCard artwork={DOG_ARTWORK} />
                </div>
              </div>
            ) : (
              <div
                id="manager-panel-2"
                key="other"
                className="manager-archive-panel is-other"
                role="tabpanel"
                aria-labelledby="manager-tab-2"
              >
                <div className="manager-slot-grid other-array" aria-label="関連人物">
                  <GuardedLink
                    className="other-archive-card"
                    to="/characters/terra"
                    // Only what the file shows on arrival (its hero); the
                    // form pickup there (710-760 KB) loads lazily.
                    assets={
                      RELATED_NAV.find((item) => item.id === "01")?.assets ?? [
                        "/character-terra.jpeg",
                      ]
                    }
                    aria-label="テラ・アレインの個別資料を開く"
                  >
                    <img
                      src="/character-terra-thumb.jpeg"
                      {...dossierImage("/character-terra-thumb.jpeg")}
                      alt="テラ・アレインのキャラクタービジュアル"
                      width={720}
                      height={954}
                      style={{ objectPosition: "50% 12%" }}
                      loading="lazy"
                      decoding="async"
                    />
                    <span className="other-card-shade" aria-hidden="true" />
                    <span className="other-card-code">RELATED / 01</span>
                    <span className="other-card-copy">
                      <b>
                        <NameText value="テラ・アレイン" />
                      </b>
                      <i>レルム アースフォーム</i>
                    </span>
                  </GuardedLink>
                  <GuardedLink
                    className="other-archive-card"
                    to="/characters/luna"
                    assets={
                      RELATED_NAV.find((item) => item.id === "02")?.assets ?? [
                        "/character-luna.jpeg",
                      ]
                    }
                    aria-label="ルナ・アレインの個別資料を開く"
                  >
                    <img
                      src="/character-luna-thumb.jpeg"
                      {...dossierImage("/character-luna-thumb.jpeg")}
                      alt="ルナ・アレインのキャラクタービジュアル"
                      width={720}
                      height={1260}
                      style={{ objectPosition: "50% 12%" }}
                      loading="lazy"
                      decoding="async"
                    />
                    <span className="other-card-shade" aria-hidden="true" />
                    <span className="other-card-code">RELATED / 02</span>
                    <span className="other-card-copy">
                      <b>
                        <NameText value="ルナ・アレイン" />
                      </b>
                      <i>レルム ムーンフォーム</i>
                    </span>
                  </GuardedLink>
                  {OTHER_ARTWORK.map((artwork) => (
                    <OtherArtworkCard key={artwork.id} artwork={artwork} />
                  ))}
                  <GuardedLink
                    className="other-archive-card"
                    to="/characters/yoake-mamori"
                    assets={["/character-yoake-mamori.jpeg"]}
                    aria-label="夜明護尊の個別資料を開く"
                  >
                    <img
                      src="/character-yoake-mamori.jpeg"
                      {...dossierImage("/character-yoake-mamori.jpeg")}
                      alt="夜明護尊のキャラクタービジュアル"
                      width={736}
                      height={976}
                      style={{ objectPosition: "50% 12%" }}
                      loading="lazy"
                      decoding="async"
                    />
                    <span className="other-card-shade" aria-hidden="true" />
                    <span className="other-card-code">RELATED / 05</span>
                    <span className="other-card-copy">
                      <small>よあけまもりのみこと</small>
                      <b>夜明護尊</b>
                    </span>
                  </GuardedLink>
                  {Array.from({ length: 1 }, (_, index) => (
                    <ArchivePlaceholder key={index} index={index + 6} tone="other" />
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <section className="world-column" aria-label="世界観コラム" data-performance-region>
          <div className="world-column-content">
            <div className="world-column-index">
              <ColumnRail ref={columnRail} />
            </div>
            <div
              id="world-column-panel"
              className="world-column-copy"
              role="tabpanel"
              aria-labelledby={`column-tab-${columnTab}`}
              aria-label={`コラム${column.no} ${column.title}`}
            >
              <div className="world-column-number-stack">
                {COLUMNS.map((item, index) => (
                  <p
                    key={item.no}
                    className={`world-column-number world-column-stack-item${index === columnTab ? " is-active" : ""}`}
                    aria-hidden={index !== columnTab}
                  >
                    コラム{item.no}
                  </p>
                ))}
              </div>
              <div className="world-column-heading-stack">
                {COLUMNS.map((item, index) => (
                  <h3
                    key={item.no}
                    id={`world-column-${item.no}`}
                    className={`world-column-stack-item${index === columnTab ? " is-active" : ""}`}
                    aria-hidden={index !== columnTab}
                  >
                    {item.title}
                  </h3>
                ))}
              </div>
              <div className="world-column-summary-stack">
                {COLUMNS.map((item, index) => (
                  <div
                    key={item.no}
                    className={`world-column-summary-pane world-column-stack-item${index === columnTab ? " is-active" : ""}`}
                    aria-hidden={index !== columnTab}
                  >
                    <p>{item.body}</p>
                  </div>
                ))}
              </div>
              <SlideOpenControl
                ariaControls="world-column-pickup"
                ariaLabel="世界観コラムのピックアップを開く"
                buttonRef={pickupBtnRef}
                className="world-column-slide-open"
                expanded={pickupOpen}
                label="ピックアップ"
                onOpen={openPickup}
              />
            </div>
          </div>
        </section>
      </section>

      <section className="riders-section" id="riders" data-performance-region>
        <span id="riders-return" className="riders-return-anchor" aria-hidden="true" />
        <div className="section-index" data-film-reveal>
          <span>02</span>
          <i className="film-boundary-line" aria-hidden="true" />
        </div>
        <div className="section-title">
          <h2 data-film-reveal data-text-reveal="heading" aria-label={revealLabel(RIDERS_TITLE)}>
            <FilmTextScan />
            <RevealText>{RIDERS_TITLE}</RevealText>
          </h2>
          <p data-text-reveal="copy">
            <RevealText copy>
              主人公、帰還者、二人の管理人、刑事、怪盗、英国支部のエージェント、潜入情報官。異なる立場の八人が、同じ世界で戦う。
            </RevealText>
          </p>
        </div>
        <div className="rider-console">
          <RiderRail ref={riderRail} initialIndex={initialRiderTab} />
          <div
            id="rider-active-panel"
            className="rider-detail"
            role="tabpanel"
            aria-labelledby={`rider-tab-${rider.id}`}
            style={{ ["--rider-tone" as string]: rider.tone }}
          >
            <div className="rider-visual fit-cover">
              {RIDERS.map((r, i) =>
                i === riderTab || i === previousRiderTab ? (
                  <img
                    key={r.id}
                    src={r.img}
                    {...riderArtCandidates(r.img)}
                    onError={i === riderTab ? (event) => recoverRiderArt(event.currentTarget) : undefined}
                    alt={i === riderTab ? `仮面ライダー${r.ja}のビジュアル` : ""}
                    className={i === riderTab ? "is-on" : ""}
                    data-build={i === riderTab ? "ice" : undefined}
                    style={{ objectPosition: r.pos }}
                    decoding="async"
                    loading={i === riderTab && previousRiderTab !== null ? "eager" : "lazy"}
                    fetchPriority={i === riderTab ? "auto" : "low"}
                    draggable={false}
                  />
                ) : null,
              )}
            </div>
            <div className="rider-monogram" aria-hidden="true">
              {rider.name.slice(0, 1)}
            </div>
            <div className="rider-copy-block">
              <p className="rider-person">
                <NameText value={rider.person} />
              </p>
              <h3 aria-label={`仮面ライダー${rider.ja}`} aria-live="polite" aria-atomic="true">
                <span className="rider-name-line">仮面ライダー</span>
                <br />
                <span className="rider-name-line">
                  <NameText value={rider.ja} seams />
                </span>
              </h3>
              <p className="rider-description">{rider.desc}</p>
              {/* The ring system: the eight riders' positions are shown in the
                  copy. The rail handles input and announces the selection. */}
              <span className="rider-ring-dial" aria-hidden="true">
                <span
                  className="rider-ring-dial-ring"
                  style={{ ["--ring-turn" as string]: riderTab }}
                >
                  {RIDERS.map((r, i) => (
                    <i
                      key={r.id}
                      className={i === riderTab ? "is-on" : undefined}
                      style={{ ["--ring-i" as string]: i }}
                    />
                  ))}
                </span>
              </span>
              <SlideOpenControl
                className="rider-dossier-open"
                ariaLabel={`仮面ライダー${rider.ja}の個別資料を開く`}
                label="個別資料"
                opensDialog={false}
                onOpen={(source) => {
                  const control =
                    shellRef.current?.querySelector<HTMLButtonElement>(".rider-dossier-open");
                  const viewport = window.visualViewport;
                  captureRiderReturn({
                    id: rider.id,
                    poster,
                    locked,
                    keyboard: source === "keyboard",
                    viewportFraction: control
                      ? (control.getBoundingClientRect().top - (viewport?.offsetTop ?? 0)) /
                        Math.max(1, viewport?.height ?? window.innerHeight)
                      : undefined,
                  });
                  return go({
                    to: `/riders/${rider.id}`,
                    fromRiderControl: true,
                    assets: RIDER_NAV.find((n) => n.id === rider.id)?.assets ?? [rider.img],
                    focusDestination: source === "keyboard",
                  });
                }}
              />
              <div className="world-rider-browse" role="group" aria-label="隣のライダーへ切り替え">
                {([-1, 1] as const).map((step) => {
                  const target = (riderTab + step + RIDERS.length) % RIDERS.length;
                  const name = RIDERS[target].ja;
                  const previous = step === -1;
                  return (
                    <button
                      key={step}
                      type="button"
                      aria-label={`${previous ? "前" : "次"}のライダー：${name}`}
                      aria-controls="rider-active-panel"
                      onClick={() => selectRider(target)}
                    >
                      {previous && <UiVectorIcon kind="arrow-left" size={15} />}
                      <span>{name}</span>
                      {!previous && <UiVectorIcon kind="arrow-right" size={15} />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      <WorldAnnexRiders />

      <section className="records-section" id="records" data-performance-region>
        <div className="section-index" data-film-reveal>
          <span>03</span>
          <i className="film-boundary-line" aria-hidden="true" />
        </div>
        <div className="records-heading">
          <h2 data-film-reveal data-text-reveal="heading" aria-label={revealLabel(RECORDS_TITLE)}>
            <FilmTextScan />
            <RevealText>{RECORDS_TITLE}</RevealText>
          </h2>
        </div>
        <section className="episode-archive" aria-labelledby="episode-archive-title">
          <div className="episode-archive-heading">
            <div>
              <h3 id="episode-archive-title">判明済みエピソード</h3>
            </div>
            <div className="episode-archive-meta">
              <div className="episode-controls" aria-label="エピソードの表示操作">
                <button
                  type="button"
                  className="dw-control-surface"
                  disabled={episode === 0}
                  onClick={() => goEpisode(episode - 1)}
                  aria-label="前のエピソードへ"
                >
                  <span aria-hidden="true">
                    <UiVectorIcon kind="arrow-left" size={17} />
                  </span>
                </button>
                <output aria-live="polite">
                  {String(episode + 1).padStart(2, "0")} /{" "}
                  {String(EPISODES.length).padStart(2, "0")}
                </output>
                <button
                  type="button"
                  className="dw-control-surface"
                  disabled={episode === EPISODES.length - 1}
                  onClick={() => goEpisode(episode + 1)}
                  aria-label="次のエピソードへ"
                >
                  <span aria-hidden="true">
                    <UiVectorIcon kind="arrow-right" size={17} />
                  </span>
                </button>
              </div>
            </div>
          </div>
          <div
            className="episode-grid"
            ref={episodeGridRef}
            role="region"
            tabIndex={0}
            aria-label="判明済みエピソードのハイライト。左右キーでも切り替えられます"
            onKeyDownCapture={(event) => {
              // Home/End on the region go to the first or last record instead
              // of scrolling the page. They sit in their own handler so the
              // arrows below keep their region-only rule: a focused card's keys
              // never move the rail.
              if (event.target !== event.currentTarget) return;
              if (event.key !== "Home" && event.key !== "End") return;
              if (
                event.defaultPrevented ||
                event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
              ) return;
              event.preventDefault();
              goEpisode(event.key === "Home" ? 0 : EPISODES.length - 1);
            }}
            onKeyDown={(event) => {
              if (
                event.defaultPrevented ||
                event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
              ) return;
              if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
              event.preventDefault();
              if (event.target !== event.currentTarget) return;
              goEpisode(episode + (event.key === "ArrowRight" ? 1 : -1));
            }}
          >
            {EPISODES.map((ep, i) => (
              <article
                key={ep.no}
                className={`episode-card${i === episode ? " is-active" : ""}${ep.pickups?.length ? " has-pickup" : ""}`}
              >
                <div className="episode-card-surface">
                  <div className="episode-thumbnail">
                    <img
                      src={ep.src}
                      {...episodeThumbnail(ep.src)}
                      alt={ep.alt}
                      style={{ objectPosition: ep.pos }}
                      loading="lazy"
                      decoding="async"
                    />
                    <span aria-hidden="true">EP.{ep.no}</span>
                    <i aria-hidden="true" />
                  </div>
                  <div className="episode-card-copy">
                    <h4>{ep.title}</h4>
                  </div>
                </div>
                <button
                  type="button"
                  className="episode-card-select"
                  aria-label={`EP.${ep.no} ${ep.title}を選択`}
                  aria-pressed={i === episode}
                  onClick={() => goEpisode(i)}
                />
                {ep.pickups?.length ? (
                  <button
                    type="button"
                    className="episode-pickup-plus dw-control-surface"
                    aria-haspopup="dialog"
                    aria-controls="episode-pickup-dialog"
                    aria-label={`EP.${ep.no}のピックアップを開く`}
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      openEpisodePickup(i, event.currentTarget, event.detail === 0);
                    }}
                  >
                    <span className="episode-pickup-plus-icon" aria-hidden="true">
                      <UiVectorIcon kind="plus" size={23} />
                    </span>
                  </button>
                ) : null}
                {/* The episode's feature page (/world/ep/NN): its story, guide
                    and the next episode's teaser. Sits above the select layer. */}
                <GuardedLink
                  to={`/world/ep/${ep.no}`}
                  assets={[ep.src]}
                  className="episode-page-link"
                  aria-label={`EP.${ep.no} ${ep.title}の特設ページを開く`}
                >
                  <span>特設ページ</span>
                  <UiVectorIcon kind="arrow-right" size={13} />
                </GuardedLink>
              </article>
            ))}
          </div>
        </section>
      </section>

      <WorldAnnexRecords />

      <ThemeVideo
        theme="ed"
        title="なとり「ヘルプミーテイクミー」"
        videoId="fglwAtunAj4"
      />

      <section className="finale-section" data-performance-region>
        <div className="finale-sticky">
          <div className="finale-backdrop" aria-hidden="true">
            <img
              {...posterImage(WORLD_ENTER_ASSETS[0], WORLD_FINALE_SIZES)}
              alt=""
              width={1024}
              height={1536}
              loading="lazy"
              decoding="async"
              fetchPriority="low"
              data-build="gold"
            />
          </div>
          <div className="finale-content">
            <h2 data-film-reveal data-text-reveal="heading" aria-label={revealLabel(FINALE_TITLE)}>
              <FilmTextScan />
              <RevealText>{FINALE_TITLE}</RevealText>
            </h2>
            <a className="primary-action dw-control-surface" href="#top">
              <span>RETURN TO THE KEY VISUAL</span>
            </a>
          </div>
        </div>
      </section>

      <MirageTicker variant="close" records={EPISODES.length} />

      <footer>
        <b className="ws-billing" aria-hidden="true">
          DECEPTION
        </b>
        <div className="footer-title">
          <span>仮面ライダーサーガ</span>
          <b>DECEPTION WORLD</b>
        </div>
        <p>ORIGINAL PROJECT / CONCEPT VISUAL EXPERIENCE</p>
        <WorldSpecialDoors />
        <a href="#top">BACK TO TOP ↑</a>
      </footer>

      <RisingWorld />

      <WorldChapterRail />

      <dialog
        ref={episodePickupDialogRef}
        id="episode-pickup-dialog"
        className="episode-pickup-dialog"
        tabIndex={-1}
        aria-labelledby="episode-pickup-title"
        onKeyDown={(event) => {
          if (!scrollDossierPickup(event, ".episode-pickup-panel")) return;
          cancelEpisodePickupScrollReset.current?.();
          cancelEpisodePickupScrollReset.current = null;
        }}
        onClose={() => {
          const dialog = episodePickupDialogRef.current;
          // Native close is queued. A previous close must not clear the
          // episode that has been opened again in the meantime.
          if (dialog?.open) return;
          if (dialog) resetPickupScroll(dialog, [".episode-pickup-panel"]);
          setEpisodePickup(null);
          if (!episodePickupOpenedByKeyboard.current) {
            const trigger = episodePickupTriggerRef.current;
            const grid = episodeGridRef.current;
            const clearPointerFocus = () => {
              trigger?.blur();
              grid?.blur();
              const active = document.activeElement;
              if (
                active instanceof HTMLElement &&
                (active === trigger || active === grid || grid?.contains(active))
              ) {
                active.blur();
              }
            };
            grid?.setAttribute("data-pointer-focus-suppressed", "true");
            clearPointerFocus();
            window.requestAnimationFrame(clearPointerFocus);
            episodePointerFocusTimer.current = window.setTimeout(() => {
              clearPointerFocus();
              grid?.removeAttribute("data-pointer-focus-suppressed");
              episodePointerFocusTimer.current = null;
            }, 240);
          }
          episodePickupTriggerRef.current = null;
          episodePickupOpenedByKeyboard.current = false;
        }}
        onCancel={(event) => {
          event.preventDefault();
          closeEpisodePickup();
        }}
        onPointerDown={noteBackdropPress}
        onClick={(event) => {
          if (event.target === episodePickupDialogRef.current && pressBeganOnBackdrop(event))
            closeEpisodePickup();
        }}
      >
        <button
          type="button"
          className="episode-pickup-close dw-control-surface"
          onClick={closeEpisodePickup}
          aria-label="エピソードのピックアップを閉じる"
        >
          <span className="episode-pickup-close-icon" aria-hidden="true">
            <UiVectorIcon kind="close" size={16} />
          </span>
        </button>
        <div className="episode-pickup-panel">
          <header className="episode-pickup-heading">
            <small>EPISODE {selectedEpisodePickup?.no ?? "--"}</small>
            <h2 id="episode-pickup-title">{selectedEpisodePickup?.title ?? "EPISODE PICKUP"}</h2>
          </header>
          <div className="episode-pickup-grid">
            {selectedEpisodePickup?.pickups
              ? selectedEpisodePickup.pickups.map((item, index) => (
                  <GuardedLink
                    className="episode-pickup-item"
                    key={item.label}
                    to={item.to}
                    hash={item.hash}
                    assets={item.assets}
                    beforeNavigate={closeEpisodePickup}
                    aria-label={`${item.label}の個別ページを開く`}
                  >
                    <figure>
                      <img
                        src={item.src}
                        {...dossierImage(item.src)}
                        alt={item.alt}
                        style={{ objectPosition: item.pos }}
                        width={item.width}
                        height={item.height}
                        loading={index === 0 ? "eager" : "lazy"}
                        decoding="async"
                        fetchPriority={index === 0 ? "high" : "low"}
                      />
                    </figure>
                    <div>
                      <h3>
                        {item.displayLines?.map((line) => (
                          <span className="episode-pickup-name-line" key={line}>
                            <NameText value={line} />
                          </span>
                        )) ?? <NameText value={item.label} />}
                      </h3>
                      <span className="episode-pickup-open" aria-hidden="true">
                        <UiVectorIcon kind="arrow-right" size={15} />
                      </span>
                    </div>
                  </GuardedLink>
                ))
              : null}
          </div>
        </div>
      </dialog>

      <dialog
        ref={pickupDialogRef}
        id="world-column-pickup"
        className="world-column-dialog"
        tabIndex={-1}
        aria-labelledby="world-column-pickup-title"
        onKeyDown={(event) => {
          if (!scrollDossierPickup(event, ".world-column-dialog-card")) return;
          cancelColumnPickupScrollReset.current?.();
          cancelColumnPickupScrollReset.current = null;
        }}
        onClose={() => {
          const dialog = pickupDialogRef.current;
          // Native close is queued. A previous close must not clear the
          // current viewer's Escape timer after it has been opened again.
          if (dialog?.open) return;
          if (pickupCloseTimer.current != null) {
            window.clearTimeout(pickupCloseTimer.current);
            pickupCloseTimer.current = null;
          }
          if (dialog) delete dialog.dataset.closing;
          if (dialog) resetPickupScroll(dialog, [".world-column-dialog-card"]);
          setPickupOpen(false);
        }}
        onCancel={(e) => {
          e.preventDefault();
          closePickup();
        }}
        onPointerDown={noteBackdropPress}
        onClick={(e) => {
          if (e.target === pickupDialogRef.current && pressBeganOnBackdrop(e)) closePickup();
        }}
      >
        <button
          type="button"
          className="world-column-dialog-close"
          onPointerUp={(e) => {
            e.preventDefault();
            e.stopPropagation();
            closePickup(e);
          }}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            closePickup(e);
          }}
          aria-label="ピックアップを閉じる"
        >
          <span>CLOSE</span>
          <i aria-hidden="true">
            <svg viewBox="0 0 24 24" width="14" height="14">
              <path
                d="M6.2 6.2l11.6 11.6M17.8 6.2L6.2 17.8"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </svg>
          </i>
        </button>
        <div className="world-column-dialog-card">
          <div className="world-column-dialog-heading">
            <small>{column.kicker}</small>
            <h2 id="world-column-pickup-title">世界観コラム</h2>
          </div>
          <PickupRail ref={pickupRail} />
          <div className="world-column-dialog-copy-stack">
            {COLUMNS.map((item, index) => (
              <div
                key={item.no}
                id={`column-dialog-panel-${index}`}
                className={`world-column-dialog-copy world-column-dialog-copy-pane${index === columnTab ? " is-active" : ""}`}
                role="tabpanel"
                aria-labelledby={`column-dialog-tab-${index}`}
                aria-hidden={index !== columnTab}
              >
                <p className="world-column-dialog-number">コラム{item.no}</p>
                <h3>{item.title}</h3>
                {item.no === "05" ? (
                  <MysteryColumnProse paragraphs={item.pickup} />
                ) : (
                  <div>
                    {item.pickup.map((para) => (
                      <p key={para.slice(0, 18)}>{para}</p>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </dialog>
    </main>
  );
}
import { dossierImage } from "@/lib/dossier-images";
import { CastTurnFace } from "@/components/turn-card/turn-face";
import { CastTurnEdges } from "@/components/turn-card/turn-edges";
import { noteBackdropPress, pressBeganOnBackdrop } from "@/lib/backdrop-press";
import { RingCopy } from "@/components/turn-card/ring-copy";
import {
  WORLD_FINALE_SIZES,
  episodeThumbnail,
  managerThumbnail,
  posterImage,
  preparePosterImage,
} from "@/lib/thumbnail-images";
import { recoverRiderArt, riderArtCandidates } from "@/lib/world-rider-images";
