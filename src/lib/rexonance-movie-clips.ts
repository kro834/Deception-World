// These are excerpts of the existing scroll movie. The standard suit's face
// window includes both its atlas sweep (.678–.700) and the skin closing at
// .852. Max uses rexonance-direct-assembly's separate signed flights. ULTRA
// (owner, 2026-12-09) is the standard suit-up: its nanites increase from .42
// (SKIN_ULTRA_MORE) and the finished suit burns into ULTRA over .915–.972
// (ULTRA_SCROLL_BURN), its exact art from .975.
export type AssemblyMovieClip = { label: string; from: number; to: number };

export const REXONANCE_MOVIE_CLIPS = {
  standard: [
    { label: "装甲の装着", from: 0.16, to: 0.39 },
    { label: "マスクの収束", from: 0.66, to: 0.86 },
    { label: "リアクターの起動", from: 0.855, to: 0.94 },
  ],
  max: [
    { label: "炎の立ち上がり", from: 0.12, to: 0.32 },
    { label: "装甲の展開", from: 0.34, to: 0.56 },
    { label: "装甲の定着", from: 0.68, to: 0.86 },
  ],
  ultra: [
    { label: "装甲の装着", from: 0.16, to: 0.39 },
    { label: "ナノマシンの増量", from: 0.4, to: 0.64 },
    { label: "炎に包まれてウルトラへ", from: 0.88, to: 0.98 },
  ],
  excelsior: [],
} as const;
