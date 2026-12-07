// These are excerpts of the existing scroll movie. The standard suit's face
// window includes both its atlas sweep (.678–.700) and the skin closing at
// .852. Max and Ultra use rexonance-direct-assembly's separate signed flights.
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
    { label: "ナノマシンの集結", from: 0.07, to: 0.27 },
    { label: "装甲の再構成", from: 0.3, to: 0.55 },
    { label: "装甲の定着", from: 0.68, to: 0.86 },
  ],
  excelsior: [],
} as const;
