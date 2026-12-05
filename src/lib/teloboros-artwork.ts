export type TeloborosForm = "max" | "ultra";

const base = "/teloboros-saga/";
export const TELOBOROS_PORTRAIT_SIZES = "(max-width: 700px) 100vw, (max-width: 1450px) 56vw, 820px";

export const TELOBOROS_FORMS = {
  max: {
    label: "マックス",
    name: "仮面ライダーレクソナンスサーガ　エスクエーサー",
    portrait: base + "max-portrait.webp?v=20261205",
    srcSet: base + "max-portrait-640.webp?v=20261205 640w, " + base + "max-portrait.webp?v=20261205 1086w",
    alt: "白銀の装甲に水色と深紅の光をまとい、腰のドライバーに青紫の渦を宿して両手を開くマックス",
    sprint: "0.00008",
  },
  ultra: {
    label: "ウルトラ",
    name: "仮面ライダーレクソナンスサーガ　エスクエーサー・ウルトラ",
    portrait: base + "ultra-portrait.webp",
    srcSet: base + "ultra-portrait-640.webp 640w, " + base + "ultra-portrait.webp 1086w",
    alt: "紺の装甲に銀の肩羽を重ね、胸とベルトに青紫の渦が光るウルトラ",
    sprint: "0.00003",
  },
} as const;

// The form is not the page's rider's alone (owner, 2026-12-04): the owner's
// own sentence, and the two pictures that came with it
// (scripts/build-teloboros-trio.mjs). The names are the riders' existing
// names. Nothing of the page's record belongs to these two.
export const TELOBOROS_TRIO_LINE = "レルムとサイファーもエスクエーサーになれる。";
export const TELOBOROS_TRIO_SIZE = { width: 1024, height: 1536 } as const;
/** The block's anchor on the page: the two riders' files lead to it. Not a
 * chapter (it is not in SPECIAL_SITE_SECTIONS). */
export const TELOBOROS_TRIO_ID = "realm-cipher";
export const TELOBOROS_TRIO = [
  {
    id: "realm",
    name: "仮面ライダーレルム",
    to: "/riders/realm",
    portrait: base + "realm-s-quasar.webp",
    srcSet: base + "realm-s-quasar-640.webp 640w, " + base + "realm-s-quasar.webp 1024w",
    alt: "紺と銀の装甲に金の縁、反った角の上に光輪を浮かべ、マントを広げたレルム",
  },
  {
    id: "cipher",
    name: "仮面ライダーサイファー",
    to: "/riders/cipher",
    portrait: base + "cipher-s-quasar.webp",
    srcSet: base + "cipher-s-quasar-640.webp 640w, " + base + "cipher-s-quasar.webp 1024w",
    alt: "紺と白の装甲に金の縁、額に目を持ち、両肩の後ろに大きな円筒を構えたサイファー",
  },
] as const;
