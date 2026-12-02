export type TeloborosForm = "max" | "ultra";

const base = "/teloboros-saga/";
export const TELOBOROS_PORTRAIT_SIZES = "(max-width: 700px) 100vw, (max-width: 1450px) 56vw, 820px";

export const TELOBOROS_FORMS = {
  max: {
    label: "マックス",
    name: "仮面ライダーレクソナンスサーガ　エスクエーサー",
    portrait: base + "max-portrait.webp",
    srcSet: base + "max-portrait-640.webp 640w, " + base + "max-portrait.webp 1086w",
    alt: "水色と深紅の装甲に金の縁、肩のそばに星形のビットを浮かべたマックス",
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
