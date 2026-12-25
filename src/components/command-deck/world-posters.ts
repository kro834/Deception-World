import { COMMAND_DECK_LEAD_POSTER, commandDeckArtworkSizes } from "../../lib/command-deck-poster.ts";
import { posterImage } from "../../lib/thumbnail-images.ts";

export const WORLD_POSTERS = [
  {
    src: COMMAND_DECK_LEAD_POSTER.src,
    alt: "仮面ライダーサーガ Deception World のキービジュアル",
    width: COMMAND_DECK_LEAD_POSTER.width,
    height: COMMAND_DECK_LEAD_POSTER.height,
  },
  {
    src: "/poster-card-16.jpeg",
    alt: "二人のライダーが並ぶ Deception World のキービジュアル",
    width: 1672,
    height: 941,
  },
  {
    src: "/poster-card-17.jpeg",
    alt: "夜空の下で佇む青と金の仮面ライダーサーガ",
    width: 960,
    height: 1280,
  },
  {
    src: "/work-posters/world-4.webp",
    alt: "金環を背に、光の剣を頭上に掲げる青と緑のライダー",
    width: 1024,
    height: 1536,
  },
  {
    src: "/work-posters/world-5.webp",
    alt: "浅瀬で拳を交える白と金のライダーと赤い棘の巨人",
    width: 1774,
    height: 887,
  },
  {
    src: "/work-posters/world-6.webp",
    alt: "教室で二人のライダーが交差させる虹色と赤金の剣",
    width: 1536,
    height: 1024,
  },
  {
    src: "/work-posters/world-7.webp",
    alt: "通路で背中合わせに戦う二人と壁に打ちつけられる紅のライダー",
    width: 1672,
    height: 941,
  },
  {
    src: "/work-posters/world-8.webp",
    alt: "赤いリボンの青年と桃色に輝く装甲が額を突き合わせる瞬間",
    width: 1672,
    height: 941,
  },
  {
    src: "/work-posters/world-9.webp",
    alt: "星雲の下、二人を背に双剣を構える銀と青のライダー",
    width: 1672,
    height: 941,
  },
  {
    src: "/work-posters/world-10.webp",
    alt: "光の差す廃屋で手を取り合う金の装甲の騎士とレクソナンス",
    width: 1536,
    height: 1024,
  },
  {
    src: "/work-posters/world-11.webp",
    alt: "十字に分かれた画面に並ぶ角のある人物と白い仮面、二人の青年",
    width: 1254,
    height: 1254,
  },
  {
    src: "/work-posters/world-12.webp",
    alt: "廃屋で白い異形に喉をつかまれながら剣を向けるレクソナンス",
    width: 1122,
    height: 1402,
  },
] as const;

// The early document request and the interactive deck share these exact prints.
export function worldPosterImage(art: { src: string; width: number; height: number }) {
  const sizes = commandDeckArtworkSizes(art.width, art.height);
  if (art.src.startsWith("/work-posters/world-")) {
    const stem = art.src.slice(0, -".webp".length);
    const prints = [`${stem}-640.webp 640w`];
    if (art.width > 1500) prints.push(`${stem}-960.webp 960w`);
    prints.push(`${art.src} ${art.width}w`);
    return { src: art.src, srcSet: prints.join(", "), sizes };
  }
  if (art.src === COMMAND_DECK_LEAD_POSTER.src) {
    return {
      src: COMMAND_DECK_LEAD_POSTER.fallbackSrc,
      srcSet: COMMAND_DECK_LEAD_POSTER.srcSet,
      sizes,
    };
  }
  return { src: art.src, ...posterImage(art.src, sizes), sizes };
}
