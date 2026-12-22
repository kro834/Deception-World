// These are excerpts of the existing scroll movie. The standard suit's face
// window includes the two arriving cheek couriers, the rising crown and
// the classic atlas sweep (.678–.700). MAX (owner, 2026-11-12 and 2026-12-09) is the standard suit-up: the
// finished suit burns in green fire and explodes apart into MAX over
// .9–.973 (MAX_SCROLL_BLAST), its exact art from .975. ULTRA
// (owner, 2026-12-09) is the standard suit-up: its nanites increase from .42
// (SKIN_ULTRA_MORE) and the finished suit burns into ULTRA over .915–.972
// (ULTRA_SCROLL_BURN), its exact art from .975. On the page both changes
// keep a clock of their own from .9 (rexonance-form-play.js): an excerpt that
// stops at .98 still shows them to the end.
export type AssemblyMovieClip = { label: string; from: number; to: number };

export const REXONANCE_MOVIE_CLIPS = {
  standard: [
    { label: "装甲の装着", from: 0.16, to: 0.68 },
    { label: "マスクの収束", from: 0.59, to: 0.86 },
    { label: "リアクターの起動", from: 0.855, to: 0.94 },
  ],
  max: [
    { label: "装甲の装着", from: 0.16, to: 0.39 },
    { label: "マスクの収束", from: 0.66, to: 0.86 },
    { label: "緑の炎に焼かれて爆散", from: 0.88, to: 0.98 },
  ],
  ultra: [
    { label: "装甲の装着", from: 0.16, to: 0.39 },
    { label: "ナノマシンの増量", from: 0.4, to: 0.64 },
    { label: "炎に包まれてウルトラへ", from: 0.88, to: 0.98 },
  ],
  excelsior: [],
} as const;
