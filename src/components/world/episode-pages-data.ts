import { MANAGER_ASSETS } from "@/lib/asset-loader";
import { episodeTeaserThumbnail } from "../../lib/episode-teaser-images.ts";
import { WORLD_EPISODE_NOTES, type WorldAnnexLine } from "./world-annex-data.ts";

// EP feature pages (/world/ep/01 …). Laid out after a broadcast series'
// per-episode pages: the episode's story, a guide, and a teaser of the next
// episode with switchable stills. Only the structure is borrowed; every word
// here comes from this repository (WORLD_EPISODE_NOTES for the story, the
// World's episode cards for the art). Nothing is added from guesswork.
//
// The art mirrors the World's EPISODES records (world-home.tsx). They are kept
// apart so the feature pages never load the World's home module; the test
// scripts/episode-pages.test.mjs fails if the two drift.

export type EpisodeArt = {
  src: string;
  pos: string;
  alt: string;
  width: number;
  height: number;
};

export type EpisodeGlimpse = EpisodeArt & {
  label: string;
  thumbnail?: string;
  /** A dossier the still links to, with its hash and its warm-up assets. */
  to?: string;
  hash?: string;
  assets?: readonly string[];
};

export type EpisodePageRecord = {
  no: string;
  title: string;
  titleLang?: "en";
  key: EpisodeArt;
  stills?: readonly EpisodeGlimpse[];
  /** The still the gallery opens on, by file name: the one that fills the
      window best (wide: 900px and wider), never the key art again. */
  galleryStart?: { wide: string; upright: string };
  /** The forms and characters the World's pickup shows for this episode. */
  cast: readonly EpisodeGlimpse[];
};

export type EpisodePage = EpisodePageRecord & {
  stage: string | null;
  synopsis: readonly string[];
  lines: readonly WorldAnnexLine[];
};

export const EPISODE_PAGE_RECORDS: readonly EpisodePageRecord[] = [
  {
    no: "01",
    title: "HIDE-AND-SEEK",
    titleLang: "en",
    key: {
      src: "/episode-01-hide-and-seek.jpeg",
      pos: "50% 30%",
      alt: "紫と金の装甲をまとった仮面ライダーが剣を構えるEP1のサムネイル",
      width: 1086,
      height: 1448,
    },
    stills: [
      {
        label: "瓦礫の街",
        src: "/episodes/01/still-01.webp",
        thumbnail: "/episodes/01/still-01-thumb.webp",
        pos: "50% 50%",
        alt: "崩れた街を歩く金髪の人物",
        width: 1260,
        height: 1680,
      },
      {
        label: "店内の攻防",
        src: "/episodes/01/still-02.webp",
        thumbnail: "/episodes/01/still-02-thumb.webp",
        pos: "50% 50%",
        alt: "荒れた店内で橙色の装甲と黒金の装甲のライダーが交戦する",
        width: 1672,
        height: 941,
      },
      {
        label: "白いコート",
        src: "/episodes/01/still-03.webp",
        thumbnail: "/episodes/01/still-03-thumb.webp",
        pos: "50% 50%",
        alt: "赤いリボンと白いコートを身に着け、振り返る人物",
        width: 1024,
        height: 1535,
      },
    ],
    galleryStart: { wide: "still-02", upright: "still-03" },
    cast: [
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
        assets: ["/rider-profile-argenome.jpeg"],
      },
    ],
  },
  {
    no: "02",
    title: "LEGENDS",
    titleLang: "en",
    key: {
      src: "/episode-02-legends.jpeg",
      pos: "50% 50%",
      alt: "赤い装甲のライダーと黒金のライダーが交戦するEP2のサムネイル",
      width: 1448,
      height: 1086,
    },
    stills: [
      {
        label: "桜の下の斬撃",
        src: "/episodes/02/still-01.webp",
        thumbnail: "/episodes/02/still-01-thumb.webp",
        pos: "50% 50%",
        alt: "桜の舞う街で赤と黒金のライダーの斬撃が交差する",
        width: 1448,
        height: 1086,
      },
      {
        label: "赤い月",
        src: "/episodes/02/still-02.webp",
        thumbnail: "/episodes/02/still-02-thumb.webp",
        pos: "50% 50%",
        alt: "赤い月が浮かぶ廃墟に立つ赤い装甲のライダー",
        width: 1086,
        height: 1448,
      },
      {
        label: "二人のライダー",
        src: "/episodes/02/still-03.webp",
        thumbnail: "/episodes/02/still-03-thumb.webp",
        pos: "50% 50%",
        alt: "金色の光が差す広間に青緑と赤のライダーが並ぶ",
        width: 1535,
        height: 1024,
      },
      {
        label: "刃を交える",
        src: "/episodes/02/still-04.webp",
        thumbnail: "/episodes/02/still-04-thumb.webp",
        pos: "50% 50%",
        alt: "暗い広間で黒金と赤のライダーが紫と赤の剣を交える",
        width: 1448,
        height: 1086,
      },
    ],
    galleryStart: { wide: "still-03", upright: "still-02" },
    cast: [
      {
        label: "仮面ライダーレルムレジェンズ",
        src: "/rider-profile-realm.jpeg",
        pos: "50% 8%",
        alt: "仮面ライダーレルムレジェンズ",
        width: 1221,
        height: 1800,
        to: "/riders/realm",
        assets: ["/rider-profile-realm.jpeg"],
      },
      {
        label: "仮面ライダーレルム　アースフォーム",
        src: "/rider-realm-earth.jpeg",
        pos: "50% 12%",
        alt: "仮面ライダーレルム アースフォーム",
        width: 1026,
        height: 1533,
        to: "/characters/terra",
        assets: ["/character-terra.jpeg"],
      },
      {
        label: "仮面ライダーレルム　ムーンフォーム",
        src: "/rider-realm-moon.jpeg",
        pos: "50% 10%",
        alt: "仮面ライダーレルム ムーンフォーム",
        width: 1024,
        height: 1536,
        to: "/characters/luna",
        assets: ["/character-luna.jpeg"],
      },
    ],
  },
  {
    no: "03",
    title: "DECEPTION WORLD",
    titleLang: "en",
    key: {
      src: "/episode-03-deception-world.jpeg",
      pos: "50% 18%",
      alt: "紅い夜の和風都市に青金と紅黒の仮面ライダーが並ぶEP3のサムネイル",
      width: 1086,
      height: 1448,
    },
    stills: [
      {
        label: "桜の京都",
        src: "/episodes/03/still-01.webp",
        thumbnail: "/episodes/03/still-01-thumb.webp",
        pos: "50% 50%",
        alt: "桜と月に照らされた京都に立つ青と金の装甲のライダー",
        width: 1024,
        height: 1536,
      },
      {
        label: "向かい合う二人",
        src: "/episodes/03/still-02.webp",
        thumbnail: "/episodes/03/still-02-thumb.webp",
        pos: "50% 50%",
        alt: "光が差す広間で白髪の人物と金髪の人物が向かい合う",
        width: 1050,
        height: 1498,
      },
      {
        label: "踏切の黒金のライダー",
        src: "/episodes/03/still-03.webp",
        thumbnail: "/episodes/03/still-03-thumb.webp",
        pos: "50% 50%",
        alt: "赤く光る踏切の前に立つ紫のバイザーのライダー",
        width: 1122,
        height: 1402,
      },
    ],
    galleryStart: { wide: "still-01", upright: "still-01" },
    cast: [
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
        assets: ["/rider-cipher.jpeg"],
      },
      {
        label: "仮面ライダーレディック",
        src: "/rider-leddic-ishihen.jpeg",
        pos: "50% 12%",
        alt: "仮面ライダーレディック",
        width: 750,
        height: 1400,
        to: "/riders/leddic",
        assets: ["/rider-leddic-ishihen.jpeg"],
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
    key: {
      src: "/episode-04-kill.jpeg",
      pos: "50% 16%",
      alt: "黒い衣装の人物が崩壊した街に立つEP4のサムネイル",
      width: 1122,
      height: 1402,
    },
    stills: [
      {
        label: "黒い装甲と大剣",
        src: "/episodes/04/still-01.webp",
        pos: "50% 50%",
        alt: "赤く光る目の黒いライダーが、ひび割れた大剣を地面に突き立てる",
        width: 1086,
        height: 1448,
      },
    ],
    galleryStart: { wide: "still-01", upright: "still-01" },
    cast: [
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
    key: {
      src: "/episode-05-arrival.webp",
      pos: "50% 0%",
      alt: "雪の森に立つ赤い棘の怪物を描いたEP5のサムネイル",
      width: 1536,
      height: 1024,
    },
    stills: [
      {
        label: "雪の森の来訪者",
        src: "/episodes/05/still-01.webp",
        thumbnail: "/episodes/05/still-01-thumb.webp",
        pos: "50% 50%",
        alt: "雪山を背に、赤い棘をまとった黒い怪物が手を広げる",
        width: 1536,
        height: 1024,
      },
      {
        label: "緑炎の中の二人",
        src: "/episodes/05/still-02.webp",
        thumbnail: "/episodes/05/still-02-thumb.webp",
        pos: "50% 50%",
        alt: "緑の炎が上がる廃墟を背景に、黒髪の二人が立つ",
        width: 1672,
        height: 941,
      },
      {
        label: "銀にほどける姿",
        src: "/episodes/05/still-03.webp",
        thumbnail: "/episodes/05/still-03-thumb.webp",
        pos: "50% 50%",
        alt: "白いコートの人物の顔から、銀色の液体が流れるように伸びる",
        width: 1025,
        height: 1535,
      },
      {
        label: "廃墟に立つ怪物",
        src: "/episodes/05/still-04.webp",
        thumbnail: "/episodes/05/still-04-thumb.webp",
        pos: "50% 50%",
        alt: "瓦礫に膝をつく青金のライダーの背後に赤い棘の怪物が立つ",
        width: 1024,
        height: 1536,
      },
    ],
    galleryStart: { wide: "still-02", upright: "still-04" },
    cast: [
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
    titleLang: "en",
    key: {
      src: "/episode-06-rexonance.webp",
      pos: "50% 50%",
      alt: "レクソナンスと赤い棘の怪物が向かい合うEP6のサムネイル",
      width: 1672,
      height: 941,
    },
    stills: [
      {
        label: "廃墟のレクソナンス",
        src: "/episodes/06/still-01.webp",
        thumbnail: "/episodes/06/still-01-thumb.webp",
        pos: "50% 50%",
        alt: "青と金の装甲をまとったレクソナンスの背後に赤い棘の怪物が立つ",
        width: 1536,
        height: 1024,
      },
      {
        label: "赤い棘の怪物",
        src: "/episodes/06/still-02.webp",
        thumbnail: "/episodes/06/still-02-thumb.webp",
        pos: "50% 50%",
        alt: "赤い棘の怪物の向こうにレクソナンスの横顔が見える",
        width: 1536,
        height: 1024,
      },
      {
        label: "廃墟での攻防",
        src: "/episodes/06/still-03.webp",
        thumbnail: "/episodes/06/still-03-thumb.webp",
        pos: "50% 50%",
        alt: "石造りの廃墟でレクソナンスと赤い棘の怪物が交戦する",
        width: 1536,
        height: 1024,
      },
      {
        label: "青と赤の対峙",
        src: "/episodes/06/still-04.webp",
        thumbnail: "/episodes/06/still-04-thumb.webp",
        pos: "50% 50%",
        alt: "青紫の光を放つレクソナンスと赤い棘の怪物が向かい合う",
        width: 1672,
        height: 941,
      },
      {
        label: "光をまとうレクソナンス",
        src: "/episodes/06/still-05.webp",
        thumbnail: "/episodes/06/still-05-thumb.webp",
        pos: "50% 50%",
        alt: "青と紫の光をまとったレクソナンスが正面へ手を伸ばす",
        width: 1672,
        height: 941,
      },
      {
        label: "空を背に",
        src: "/episodes/06/still-06.webp",
        thumbnail: "/episodes/06/still-06-thumb.webp",
        pos: "50% 50%",
        alt: "晴れた空を背に、金の角と青紫の装甲が光るレクソナンスの姿",
        width: 1199,
        height: 1312,
      },
    ],
    // Upright, still-06 would fill more of a phone; verify-episode-reading holds
    // this gallery to its first still there.
    galleryStart: { wide: "still-05", upright: "still-01" },
    cast: [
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
    titleLang: "en",
    key: {
      src: "/episode-07-ragnarok.webp",
      pos: "50% 10%",
      alt: "廃屋で手を組む、金色と虹色の装甲をまとった二人のライダー",
      width: 1536,
      height: 1024,
    },
    stills: [
      {
        label: "廊下の銃口",
        src: "/episodes/07/still-01.webp",
        thumbnail: "/episodes/07/still-01-thumb.webp",
        pos: "50% 25%",
        alt: "灯りのともる和風の廊下で、尾を持つ黒金の装甲の戦士が青く光る銃口をこちらへ向ける",
        width: 1122,
        height: 1402,
      },
      {
        label: "深紅のコート",
        src: "/episodes/07/still-02.webp",
        thumbnail: "/episodes/07/still-02-thumb.webp",
        pos: "50% 15%",
        alt: "障子が並ぶ畳の廊下を、深紅のコートを着た薄紫の髪の人物が歩く",
        width: 1024,
        height: 1536,
      },
      {
        label: "壁を破る拳",
        src: "/episodes/07/still-03.webp",
        thumbnail: "/episodes/07/still-03-thumb.webp",
        pos: "50% 50%",
        alt: "黒金と結晶の装甲の戦士が放った巨大な拳が壁を突き破り、畳の間にいる紫と黒の装甲の戦士へ迫る",
        width: 1536,
        height: 1024,
      },
    ],
    galleryStart: { wide: "still-03", upright: "still-01" },
    cast: [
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
    // Use the existing portrait until a dedicated cover is supplied.
    key: {
      src: "/manager-rex-loi.webp",
      pos: "50% 12%",
      alt: "赤い外套をまとい、右手を差し出すレックス・ロワ",
      width: 1024,
      height: 1536,
    },
    cast: [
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

/** How many stills the teaser of an episode without published art reserves. */
export const EPISODE_PLACEHOLDER_GLIMPSES = 3;

export const EPISODE_PAGES: readonly EpisodePage[] = EPISODE_PAGE_RECORDS.map((record) => {
  const note = WORLD_EPISODE_NOTES.find((item) => item.no === record.no);
  return {
    ...record,
    stage: note?.stage ?? null,
    synopsis: note?.synopsis ?? [],
    lines: note?.lines ?? [],
  };
});

export const EPISODE_PAGE_NUMBERS: readonly string[] = EPISODE_PAGES.map((page) => page.no);

export function isEpisodePageNo(no: string): boolean {
  return EPISODE_PAGE_NUMBERS.includes(no);
}

export function episodePage(no: string): EpisodePage | undefined {
  return EPISODE_PAGES.find((page) => page.no === no);
}

/** Titles announced ahead of an episode's page; its story stays hidden. */
const UPCOMING_EPISODE_TITLES: Readonly<Record<string, string>> = {};

export function episodeNeighbours(no: string) {
  const index = EPISODE_PAGES.findIndex((page) => page.no === no);
  // A split chapter does not announce the number of the next instalment.
  const upcomingNo =
    index === EPISODE_PAGES.length - 1 && /^\d+$/.test(no)
      ? String(Number(no) + 1).padStart(2, "0")
      : undefined;
  return {
    previous: index > 0 ? EPISODE_PAGES[index - 1] : undefined,
    next: index >= 0 ? EPISODE_PAGES[index + 1] : undefined,
    /** The number after the last published page, for its "coming" teaser. */
    upcomingNo,
    /** That episode's title, once it is announced. */
    upcomingTitle: upcomingNo ? UPCOMING_EPISODE_TITLES[upcomingNo] : undefined,
  };
}

/** The teaser stills of an episode: its key art first, then its pickups. */
export function episodeGlimpses(page: EpisodePageRecord): readonly EpisodeGlimpse[] {
  // The key art is already loaded in the panel. Only the other tabs need
  // their own prints, so reading a preview doesn't fetch every portrait.
  return [
    { ...page.key, label: `EP.${page.no} キービジュアル` },
    ...page.cast.map((member) => ({
      ...member,
      thumbnail: member.thumbnail ?? episodeTeaserThumbnail(member.src),
    })),
  ];
}

export function episodePagePath(no: string) {
  return `/world/ep/${no}`;
}
