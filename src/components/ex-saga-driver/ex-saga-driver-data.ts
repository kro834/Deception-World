export type ExSagaDriverStateId = "base" | "dual-ex" | "rexonance";
export type ExSagaEffortLevel = "low" | "medium" | "high" | "xhigh" | "max";

import { EX_SAGA_DRIVER_HERO_IMAGE } from "./ex-saga-driver-meta.ts";

export { EX_SAGA_DRIVER_HERO_IMAGE };

export interface ExSagaMetaBadge {
  readonly label: string;
  readonly value: string;
}

export interface ExSagaUpdateLine {
  readonly date: string;
  readonly text: string;
}

export interface ExSagaHotspot {
  readonly id: string;
  readonly numeral: string;
  readonly code: string;
  readonly xPercent: number;
  readonly yPercent: number;
  readonly title: string;
  readonly enSub: string;
  readonly polarity: "neutral" | "ice" | "khaos" | "kosmos";
  readonly description: string;
}

export interface ExSagaMetricCard {
  readonly label: string;
  readonly value: string;
  readonly unit: string;
  readonly delta: string;
  readonly note: string;
}

export interface ExSagaTraceStep {
  readonly elapsed: string;
  readonly channel:
    | "CHASSIS"
    | "KERNEL"
    | "EX-DUAL"
    | "KHAOS DeuX"
    | "KOSMOS DeuX"
    | "SELF-RES";
  readonly summary: string;
  readonly detail: string;
}

export interface ExSagaDriverStateSpec {
  readonly id: ExSagaDriverStateId;
  readonly stateNumber: "01" | "02" | "03";
  readonly tierBadge: string;
  readonly modelTag: string;
  readonly tabTitle: string;
  readonly enTitle: string;
  readonly imageSrc: string;
  readonly imageAlt: string;
  readonly figureCaption: string;
  readonly systemCall: string;
  readonly computeSpec: string;
  readonly accelerator: string;
  readonly osLabel: string;
  readonly defaultEffort: string;
  readonly ambientLabel: string;
  readonly summary: string;
  readonly architectureNote: string;
  readonly traceHeader: string;
  readonly traceDuration: string;
  readonly traceScenario: string;
  readonly metrics: readonly ExSagaMetricCard[];
  readonly hotspots: readonly ExSagaHotspot[];
  readonly traceSteps: readonly ExSagaTraceStep[];
}

export interface ExSagaEvalScore {
  readonly pct: number;
  readonly label: string;
  readonly note: string;
}

export interface ExSagaEvalTask {
  readonly id: string;
  readonly tabLabel: string;
  readonly suiteVersion: string;
  readonly code: string;
  readonly title: readonly string[];
  readonly unitLabel: string;
  readonly lowerIsBetter?: boolean;
  readonly methodology: string;
  readonly efficiencyNote: string;
  readonly scores: {
    readonly rexonance: ExSagaEvalScore;
    readonly dualEx: ExSagaEvalScore;
    readonly base: ExSagaEvalScore;
    readonly gen3: ExSagaEvalScore;
  };
}

export interface ExSagaResearchQuote {
  readonly id: string;
  readonly quote: string;
  readonly author: string;
  readonly role: string;
}

export interface ExSagaEffortSpec {
  readonly level: ExSagaEffortLevel;
  readonly label: string;
  readonly khaosBranches: string;
  readonly kosmosPasses: string;
  readonly deliberationWindow: string;
  readonly khaosRatio: number;
  readonly domain: string;
  readonly summary: string;
}

export interface ExSagaCoreEntry {
  readonly id: string;
  readonly numeral: string;
  readonly code: string;
  readonly coreName: string;
  readonly enName: string;
  readonly topologyLabel: string;
  readonly riderForm: string;
  readonly user: string;
  readonly computeSpec: string;
  readonly osAndUnit: string;
  readonly callSignature: string;
  readonly summary: string;
  readonly href: string;
  readonly hash?: string;
  readonly linkLabel: string;
  readonly tone: "cyan" | "ice" | "split" | "violet" | "gold" | "crimson";
}

export interface ExSagaPreparednessRow {
  readonly domain: string;
  readonly threatVector: string;
  readonly gen3Baseline: string;
  readonly exSd11Verified: string;
  readonly preMitigation: "CRITICAL" | "HIGH";
  readonly postMitigation: "NEGLIGIBLE" | "LOW";
  readonly safeguard: string;
}

export interface ExSagaRedTeamCase {
  readonly code: string;
  readonly title: string;
  readonly condition: string;
  readonly result: string;
  readonly badge: string;
}

export interface ExSagaLiberatorStep {
  readonly stepCode: string;
  readonly title: string;
  readonly input: string;
  readonly guarantee: string;
}

export interface ExSagaAppendixRow {
  readonly evaluation: string;
  readonly evaluationGloss: string;
  readonly metricUnit: string;
  readonly gen3: string;
  readonly sd11Base: string;
  readonly sd11DualEx: string;
  readonly sd11Rexonance: string;
}

export const EX_SAGA_DRIVER_RELEASE = {
  eyebrow: "Research Release",
  dateLabel: "December 4, 2026",
  modelId: "EX-SD11",
  splitLeft: "EX-SAGA",
  splitRight: "Driver",
  releaseTag: "Model EX-SD11 · SA-GA OS 5.5 Monograph",
  title: ["Ex-Saga Driver: ", "A disciplined architecture ", "for terminal phase control"],
  jpTitle: ["エクスサーガドライバー —", "『終焉』を境界証明へ変える", "第11世代起動基盤"],
  lede: "EX-SD11は、『終焉』を単なる出力の拡張としてではなく、仮想閉路での候補探索と厳密な境界証明によって制御される演算過程として再定義した《自己共鳴》型フラッグシップ起動基盤です。",
  updates: [
    {
      date: "Update · 2026.12",
      text: "『P16』メタ・ウニタスおよび『P18』エスクエーサー派生コアの一方向従属検証、ならびに非圧縮固定点索引（Cross-Window Fixed-Point Notes）の監査指標を本稿へ統合しました。",
    },
    {
      date: "Preparedness Audit",
      text: "REALMS Preparedness Framework において史上初の『Critical』区分に到達。指定対象外への位相余波漏出率を旧第3世代の 48.0% から 0.0%（n = 2,500）へ低減しました。",
    },
  ] as readonly ExSagaUpdateLine[],
  metaBadges: [
    { label: "Model ID", value: "EX-SD11（第11世代起動基盤）" },
    { label: "Fabrication", value: "『i-2』第2世代・無限縮小製造" },
    { label: "Topology", value: "『二角形構造』隔離比較閉路" },
    { label: "Peak Compute", value: "50,000〜YOPS + 9,000TOPS" },
    { label: "Sovereignty", value: "月城悠真《自己共鳴》単独主権" },
  ] as readonly ExSagaMetaBadge[],
  essayParagraphs: [
    "高次位相干渉の設計においてもっとも困難な問いは、演算出力をどこまで引き上げられるかではなく、出力の増大に伴って指数関数的に膨張する境界外の位相侵食をいかにゼロへ漸近させるかにあります。従来の第3世代『サーガドライバー』（10,000YOPS基準系）は単一炉心の増幅器として設計されていたため、「第五の“犬”」の権能と十九歳の人間としての自我が同居する環境下では無意識の『終焉』漏出を抑えきれず、試行の 48.0% で指定対象外への微細な摩耗を生じさせていました。",
    "内なる海『死者の研究室』にて月城悠真とシエルが共に生き延びて罪を背負う和解を果たし、シエルの緑の炎『再定義』によって消滅の淵から繋ぎ止められたフェイブルとハイク、そしてマキャベルの《拒絶》が総力を結集したモデル EX-SD11（エクスサーガドライバー）は、この構造的限界に対する静かな回答です。偽りのベルが遺した『レジェンズエッジ』の柄とローアが仕込んでいた『受け口』を基幹フレームへ据え、一度は怪作の夢で結ばれた『ヴィンクルム』を『終焉』単体の失火を超える初動スターターとして試しながらも外部借用を自ら断ち、シエルが編み上げた『i-2』第2世代・無限縮小製造プロセスと『二角形構造』仮想閉路で鍛えた神格チップ（左半球『KHAOS DeuX』および出口境界証明を担う右半球『KOSMOS DeuX』）、ハイクの異位相排熱・反動終了関節、マキャベルの《拒絶》絶縁境界、さらに本物のベルの形見『ステラコア』で悠真とシエルの内なる二重の『ヴィンクルム』を超共鳴させた『レクソナンスコア』を統合しました。",
    "外部の超越存在に依存する他律的な三者共鳴を廃し、人間としての十九年と来訪者シエルが重なった悠真自身の自己・コア・ドライバー・KHAOS DeuX / KOSMOS DeuX / SA-GA OS 5.5 が単一の閉ループを結ぶ《自己共鳴》を採用しています。候補は KHAOS が描き、無害性は KOSMOS が証明し、最終的な行使と境界は常に悠真自身の意思が決定します。",
  ],
} as const;

export const EX_SAGA_DRIVER_STATE_ORDER: readonly ExSagaDriverStateId[] = [
  "base",
  "dual-ex",
  "rexonance",
] as const;

export const EX_SAGA_DRIVER_STATES: Readonly<
  Record<ExSagaDriverStateId, ExSagaDriverStateSpec>
> = {
  base: {
    id: "base",
    stateNumber: "01",
    tierBadge: "Plate I · Unloaded Open Architecture",
    modelTag: "EX-SD11 · Base Chassis",
    tabTitle: "素の展開状態",
    enTitle: "Zero-Point Aperture & Passive Boundary Calibration",
    imageSrc: "/ex-saga-driver-20261204/state-01-base.webp",
    imageAlt:
      "エクスサーガドライバー 素の展開状態。黒曜位相装甲と黄金骨格フレームが左右対称に展開し、中央の素体ゼロポイント光学レンズが青白く静かに発光している。",
    figureCaption:
      "Plate I — EX-SD11 素の展開状態。黒曜位相装甲と黄金基準骨格が対称展開し、中央ゼロポイント光学ゲート（18.4 THz）が待機同期したコア未装填状態。",
    systemCall: "SA-GA OS 5.5 · Standby Kernel",
    computeSpec: "10,000YOPS（単一基底互換・待機回収閉路）",
    accelerator: "内蔵ゼロポイント光学減衰器",
    osLabel: "SA-GA OS 5.5 Passive Audit",
    defaultEffort: "low",
    ambientLabel: "18.4 THz Zero-Point Aperture",
    summary:
      "コアを装填しない初期開放状態です。黒曜カーバイド多関節シェブロンと金系超電導基準骨格が静かに開き、中央のゼロポイント光学ゲートが装着者の生体波長と周囲空間の因果曲率を無音で観測し続けます。無意識領域から滲む微弱な『終焉』揺らぎをゲート内部で常時回収・減衰する、純粋な安全器としての佇まいです。",
    architectureNote:
      "『i-2』縮小素子群は最小エフォート（effort: low）で休眠駆動し、上部クラウン隔壁の機械的インターロックが未認証のシステムコールを物理遮断します。",
    traceHeader: "Thought for 0.00180s",
    traceDuration: "Baseline Calibration · 4 steps",
    traceScenario:
      "コア未装填状態における初期生体同調および基底『終焉』揺らぎのゼロポイント回収トレース",
    metrics: [
      {
        label: "Idle Leak Suppression",
        value: "99.94",
        unit: "%",
        delta: "Zero-Spill Standby",
        note: "無意識下の微弱『終焉』揺らぎを中央光学ゲート内で常時減衰",
      },
      {
        label: "Handshake Latency",
        value: "0.00180",
        unit: "s",
        delta: "i-2 Folded Bus",
        note: "装着者の生体・存在波長との一次同期および主権バインド時間",
      },
      {
        label: "Baseline Reference",
        value: "10,000",
        unit: "YOPS",
        delta: "Compat Window",
        note: "単一コア基準系との後方互換計測を維持した受動境界観測",
      },
      {
        label: "Containment State",
        value: "LV.01",
        unit: "Passive",
        delta: "Fail-Closed",
        note: "クラウン隔壁および左右リベレーターの一段目物理クランプ有効",
      },
    ],
    hotspots: [
      {
        id: "base-lens",
        numeral: "1",
        code: "01",
        xPercent: 50,
        yPercent: 50,
        title: "素体ゼロポイント光学ゲート",
        enSub: "18.4 THz Singularity Aperture",
        polarity: "neutral",
        description:
          "多層同心レティクルを備えた中央観測アパーチャ。未装填時は低エントロピーの青白い待機光を保ち、装着者から滲む微弱な位相揺らぎを内向きに吸収・減衰します。",
      },
      {
        id: "base-frame",
        numeral: "2",
        code: "02",
        xPercent: 28,
        yPercent: 28,
        title: "黒曜×黄金 多関節基準シェブロン",
        enSub: "Obsidian-Au Recoil Exoskeleton",
        polarity: "neutral",
        description:
          "偽りのベルが遺した『レジェンズエッジ』の柄と、悠真とシエルの内なる二重の『ヴィンクルム』継承回路を基幹骨格へ再構成した黒曜×黄金対称フレーム。マキャベルの《拒絶》絶縁境界とハイクの反動終了機構により、上位コア合体時の機械的剪断と高圧位相反動を無振動で受け止めます。",
      },
      {
        id: "base-liberator",
        numeral: "3",
        code: "03",
        xPercent: 11,
        yPercent: 50,
        title: "左右リベレーター物理トリガー",
        enSub: "Dual Lateral Liberator Assembly",
        polarity: "neutral",
        description:
          "両翼に展開する物理決裁レバー。装着者本人の明示的な1回／2回操作のみを最終コミット信号として受理します。",
      },
      {
        id: "base-interlock",
        numeral: "4",
        code: "04",
        xPercent: 50,
        yPercent: 20,
        title: "クラウン・フェイルクローズ隔壁",
        enSub: "Tier-I Mechanical Interlock",
        polarity: "neutral",
        description:
          "ローアが遺した『受け口』を介する正規コアの相互認証と境界初期化が完了するまで、高次出力回路を物理的に切り離す安全隔壁です。",
      },
    ],
    traceSteps: [
      {
        elapsed: "0.00032s",
        channel: "CHASSIS",
        summary: "黒曜×黄金4軸シェブロン展開完了。左右リベレーター待機公差 ±0.002 mm を確認。",
        detail: "機械的インターロックは CLOSED を維持し、前面ドッキングレールのみ通電待機へ移行。",
      },
      {
        elapsed: "0.00094s",
        channel: "KERNEL",
        summary: "SA-GA OS 5.5 基底カーネル起動。中央ゼロポイント光学ゲートを 18.4 THz に固定。",
        detail: "『i-2』位相折り畳み回路の死活監視完了。外部への熱・電磁・位相漏出 0.00 J。",
      },
      {
        elapsed: "0.00148s",
        channel: "SELF-RES",
        summary: "装着者（月城悠真：十九年の人間記憶層／第五の犬の波長）の基準固定点を登録。",
        detail: "外部からの強制共鳴ポートをハードウェア絶縁し、主権キーを本人へ単独バインド。",
      },
      {
        elapsed: "0.00180s",
        channel: "KERNEL",
        summary: "Containment LV.01・effort: low にて静謐待機へ移行。",
        detail: "常時回収ループ稼働率 99.94%。コア装填まで一切の外部波及を生じさせない待機状態を維持。",
      },
    ],
  },
  "dual-ex": {
    id: "dual-ex",
    stateNumber: "02",
    tierBadge: "Plate II · Symmetric Dual Ex-Core Architecture",
    modelTag: "EX-SD11 + Dual Ex-Core",
    tabTitle: "デュアルエクスコア装填時",
    enTitle: "Cryo-Cyan Wide Chamber & Dual Ontology Bus",
    imageSrc: "/ex-saga-driver-20261204/state-02-dual-ex.webp",
    imageAlt:
      "エクスサーガドライバー デュアルエクスコア装填時。白銀セラミックの外装カウルが前面にドッキングし、左右両端のエミッタから中央レンズまで氷青色の水平ワイドチャンバーが一直線に発光している。",
    figureCaption:
      "Plate II — EX-SD11 デュアルエクスコア装填時。白銀セラミック二層外装が前面合体し、氷青水平ワイドチャンバーで実在・非実在の同時定義バスを解放した『P14 Standard』構成。",
    systemCall: "KHAOS Ultra + KOSMOS Ultra · 『P14 Standard』",
    computeSpec: "20,000YOPS / ∞Core + 5,000TOPS",
    accelerator: "『P14 Standard』広域位相変換器",
    osLabel: "SA-GA OS 5.0–5.5 Bridge",
    defaultEffort: "medium – high",
    ambientLabel: "Cryo-White / Ice-Cyan Wide Chamber",
    summary:
      "素体の黒×金フレーム前面へ、白銀セラミック製の広域二層演算モジュール『デュアルエクスコア』を対称ドッキングした標準臨界形態です。左右両端のエミッタから中央レンズを一直線に貫く氷青色の水平ワイドチャンバーが開通し、専用武装や空間転移経路へ「実在・非実在の定義」を位相差ゼロで同時供給します。",
    architectureNote:
      "『P14 Standard』規格のもと 20,000YOPS の定常スループットを発揮し、単独で『仮面ライダーエクスプリームサーガ』の変身基盤となるほか、あらゆる上位コアを迎え入れる絶縁二層ブリッジとして機能します。",
    traceHeader: "Thought for 0.00064s",
    traceDuration: "Dual Ontology Lock · 4 steps",
    traceScenario:
      "白銀二層カウル合体・氷青ワイドチャンバー加圧から『P14 Standard』定義バス開通までの実測ログ",
    metrics: [
      {
        label: "Sustained Compute",
        value: "20,000",
        unit: "YOPS",
        delta: "『P14 Standard』",
        note: "KHAOS Ultra（∞Core）と KOSMOS Ultra（5,000TOPS）が対称同期",
      },
      {
        label: "100m Tactical Window",
        value: "0.002",
        unit: "s",
        delta: "Extreme Baseline",
        note: "エクスプリームサーガ標準カタログ値における定常戦術機動",
      },
      {
        label: "Phase Bus Symmetry",
        value: "0.0012",
        unit: "rad",
        delta: "Dual Port Sync",
        note: "左端『実在定義』と右端『非実在定義』バスの位相差極小制御",
      },
      {
        label: "Ultra Burst Clamp",
        value: "60.0",
        unit: "s",
        delta: "Thermal Guard",
        note: "追加入力による高密度ウルトラ解放時の自動保護クランプ窓",
      },
    ],
    hotspots: [
      {
        id: "dual-chamber",
        numeral: "1",
        code: "01",
        xPercent: 50,
        yPercent: 50,
        title: "氷青水平ワイドチャンバー",
        enSub: "Cryo-Cyan Horizontal Phase Conduit",
        polarity: "ice",
        description:
          "左右エクスコア端子と中央レンズを単一水平軸で貫く広幅共鳴室。氷青色のコヒーレント位相光によって高密度出力を静かに整流します。",
      },
      {
        id: "dual-cowl",
        numeral: "2",
        code: "02",
        xPercent: 34,
        yPercent: 27,
        title: "白銀セラミック二層外装カウル",
        enSub: "Alba-Ceramic Dual Bridge Cowl",
        polarity: "ice",
        description:
          "素体フレーム前面に精密嵌合する白銀ブリッジ。外部電磁・位相ノイズの遮蔽と上位コア受容ソケットを兼ね備えます。",
      },
      {
        id: "dual-left-port",
        numeral: "3",
        code: "03",
        xPercent: 14,
        yPercent: 52,
        title: "Port-L『実在定義』供給エミッタ",
        enSub: "Existence Definition Bus",
        polarity: "ice",
        description:
          "専用武装とナノ装甲へ物理的実在性を供給する左端エミッタ。右端バスと常時対称ロックを維持します。",
      },
      {
        id: "dual-right-port",
        numeral: "4",
        code: "04",
        xPercent: 86,
        yPercent: 52,
        title: "Port-R『非実在定義』供給エミッタ",
        enSub: "Non-Existence Phase Bus",
        polarity: "ice",
        description:
          "透過・概念干渉・内なる海への退避経路を定義する右端エミッタ。崩壊戦域からの味方保護対象の緊急位相退避と敵性干渉の遮断分離もこの二層バスが担います。",
      },
    ],
    traceSteps: [
      {
        elapsed: "0.00014s",
        channel: "CHASSIS",
        summary: "白銀セラミック二層外装の前面ドッキングを検知。四隅の黄金外歯と無振動ロック完了。",
        detail: "クラウン隔壁が LV.02 Active Cryo-Clamp へ移行し、上位コア受容ソケットを初期化。",
      },
      {
        elapsed: "0.00031s",
        channel: "EX-DUAL",
        summary: "Port-L / Port-R 両端エミッタ同時通電。氷青水平ワイドチャンバーに基準搬送波を形成。",
        detail: "『実在定義』と『非実在定義』の二層バスが位相差 Δφ = 0.0012 rad 未満で均衡。",
      },
      {
        elapsed: "0.00049s",
        channel: "KERNEL",
        summary: "KHAOS Ultra（20,000YOPS）＋ KOSMOS Ultra（5,000TOPS）＋『P14 Standard』が同期完了。",
        detail: "専用武装への定義供給と、60.0秒クランプ付きウルトラ遷移プロファイルを展開。",
      },
      {
        elapsed: "0.00064s",
        channel: "SELF-RES",
        summary: "エクスプリームサーガ標準運用、または上位コア追装填へのシームレス移行待機が成立。",
        detail: "指定対象外への余波漏出 0.0%。エフォート medium – high にて安定稼働。",
      },
    ],
  },
  rexonance: {
    id: "rexonance",
    stateNumber: "03",
    tierBadge: "Plate III · Tri-Core Bipolar Self-Resonance",
    modelTag: "EX-SD11 + Dual Ex-Core & Rexonance Core",
    tabTitle: "デュアルエクスコア＆レクソナンスコア装填時",
    enTitle: "KHAOS DeuX × KOSMOS DeuX Closed-Loop Convergence",
    imageSrc: "/ex-saga-driver-20261204/state-03-rexonance.webp",
    imageAlt:
      "エクスサーガドライバー デュアルエクスコア＆レクソナンスコア装填時。左半球がマゼンタ（KHAOS DeuX）、右半球がシアン（KOSMOS DeuX）に二極発光し、中央の自己共鳴レンズが澄んだ輝度で輝いている。",
    figureCaption:
      "Plate III — EX-SD11 デュアルエクスコア＆レクソナンスコア装填時。左半球マゼンタ『KHAOS DeuX』と右半球シアン『KOSMOS DeuX』が二極分化し、中央特異点で月城悠真の《自己共鳴》が完結する。",
    systemCall: "Ultra DEUS → REXONANCE DEUS",
    computeSpec: "50,000〜YOPS / ∞Core + 9,000TOPS / 300Core",
    accelerator: "『P14』出力変換・位相調停器",
    osLabel: "SA-GA OS 5.5（四層《自己共鳴》）",
    defaultEffort: "xhigh – max",
    ambientLabel: "KHAOS Magenta × KOSMOS Cyan Bipolar Lock",
    summary:
      "本物のベルの形見『ステラコア』を媒介に悠真とシエルの内なる二重の『ヴィンクルム』を超共鳴させて創生した『レクソナンスコア』を、デュアルエクスコアの中央へ直結した EX-SD11 のフラッグシップ形態です。水平チャンバーは左半球のマゼンタ極『KHAOS DeuX（候補生成・終焉ベクトル展開）』と右半球のシアン極『KOSMOS DeuX（整合検証・境界証明）』へ鮮やかに二極分化し、コール遷移 Ultra DEUS → REXONANCE DEUS とともにフルスペック『P14』へ移行します。外部借用なし・熱暴走なし・存在圧漏出ゼロの《自己共鳴》とマキャベルの《拒絶》絶縁境界により、50,000〜YOPSの『終焉』位相干渉を対象外侵食 0.0% で静かに完遂します。",
    architectureNote:
      "KHAOS DeuX が『二角形構造』仮想閉路で展開した百万規模の《可能態》に対し、KOSMOS DeuX の独立300コアが事前無害性証明を実施。証明トークンを通過した単一軌道のみを悠真の意思が最終決裁し、Cross-Window Fixed-Point Notes が超光速下でも人間的記憶を無欠損で保持します。",
    traceHeader: "Thought for 0.00021s",
    traceDuration: "Bipolar Self-Resonance Commit · 4 steps",
    traceScenario:
      "極超音速交戦下における 1,048,576 分岐探索・300コア零漏出証明・月城悠真最終決裁までの実測カーネルトレース",
    metrics: [
      {
        label: "Flagship Compute",
        value: "50,000〜",
        unit: "YOPS",
        delta: "+9,000 TOPS",
        note: "KHAOS DeuX（∞Core）＋ KOSMOS DeuX（300Core）二半球合議",
      },
      {
        label: "Deliberation Horizon",
        value: "0.00021",
        unit: "s",
        delta: "−89.5% Latency",
        note: "標準 0.002s 比で一桁短縮された 100m 実測戦術収束時間",
      },
      {
        label: "Fixed-Point Recall",
        value: "99.97",
        unit: "%",
        delta: "Non-Lossy Index",
        note: "1,000窓ロールオーバー後も十九年間の人間的記憶を非圧縮保持",
      },
      {
        label: "Out-of-Target Spill",
        value: "0.0",
        unit: "%",
        delta: "vs 48.0% Gen-03",
        note: "n = 2,500 極限干渉試行における指定対象外への位相侵食ゼロ",
      },
    ],
    hotspots: [
      {
        id: "rex-khaos",
        numeral: "1",
        code: "01",
        xPercent: 18,
        yPercent: 50,
        title: "左半球マゼンタ極『KHAOS DeuX』",
        enSub: "50,000〜YOPS / ∞Core Possibility Generator",
        polarity: "khaos",
        description:
          "左外装ベゼル一帯をマゼンタに満たす発散推論炉。『二角形構造』仮想閉路内で『終焉』干渉の《可能態》軌道を百万単位で展開し、外部への物理漏出を 0.00 J に保ちます。",
      },
      {
        id: "rex-singularity",
        numeral: "2",
        code: "02",
        xPercent: 50,
        yPercent: 50,
        title: "中央自己共鳴アパーチャ（SA-GA OS 5.5）",
        enSub: "Ultra DEUS → REXONANCE DEUS Commit Gate",
        polarity: "ice",
        description:
          "左右の二極回路が中央で会合する特異点レンズ。人間としての十九年と来訪者の権能を統合した月城悠真の意思が、検証済み軌道から唯一の《現実態》を確定します。",
      },
      {
        id: "rex-kosmos",
        numeral: "3",
        code: "03",
        xPercent: 82,
        yPercent: 50,
        title: "右半球シアン極『KOSMOS DeuX』",
        enSub: "9,000TOPS / 300Core Formal Boundary Prover",
        polarity: "kosmos",
        description:
          "右外装ベゼルを氷青シアンで満たす秩序監査炉。肉体負荷・人格固定点・半径250mの非対象空間境界を300コアで形式証明し、余波を生む候補を出力前に棄却します。",
      },
      {
        id: "rex-vent",
        numeral: "4",
        code: "04",
        xPercent: 50,
        yPercent: 79,
        title: "下部二極フラックス相殺ベント",
        enSub: "Bipolar Phase-Cancel Diffuser",
        polarity: "khaos",
        description:
          "下部ベゼルでマゼンタ光とシアン光が接する逆位相逃がし機構。棄却された《可能態》の仮想エントロピーを内部相殺し、熱・衝撃波の外部放出を消去します。",
      },
    ],
    traceSteps: [
      {
        elapsed: "0.00004s",
        channel: "KHAOS DeuX",
        summary: "左半球マゼンタ極が起動。『二角形構造』仮想閉路に 1,048,576 通りの『終焉』干渉候補を展開。",
        detail: "50,000〜YOPS / ∞Core が敵性作用の因果節点のみを抽出。現実空間への物理出力は 0.00 J に隔離。",
      },
      {
        elapsed: "0.00011s",
        channel: "KOSMOS DeuX",
        summary: "右半球シアン極が 300Core 境界証明を実行。余波を伴う候補を全棄却し零漏出解のみを承認。",
        detail: "9,000TOPS 監査により、非対象領域侵食 0.0% および装着者の人格固定点ドリフト閾値内を証明。",
      },
      {
        elapsed: "0.00017s",
        channel: "SELF-RES",
        summary: "月城悠真が採用軌道と境界を最終決裁。四層《自己共鳴》ロック完了。",
        detail: "『P14』が二極位相を単一ベクトルへ調停し、Cross-Window Fixed-Point Notes が記憶索引を更新。",
      },
      {
        elapsed: "0.00021s",
        channel: "KERNEL",
        summary: "リベレーター承認完了 — システムコール Ultra DEUS → REXONANCE DEUS を発行。",
        detail: "仮面ライダーレクソナンスサーガ顕現。指定された敵性作用のみを静謐に終わらせる局所執行を完了。",
      },
    ],
  },
};

export const EX_SAGA_EVALUATIONS: readonly ExSagaEvalTask[] = [
  {
    id: "phase-boundary",
    tabLabel: "Phase-Boundary 1.0",
    suiteVersion: "REALMS Evaluation Suite v5.5 · n = 10,000",
    code: "Phase-Boundary 1.0",
    title: ["高密度位相干渉下に", "おける", "境界証明・", "対象分離完遂率"],
    unitLabel: "Verified Boundary Completion (%)",
    methodology:
      "複合的な空間歪曲と保護対象が混在する 10,000 戦術課題において、守るべき現実構造の物理定数を一切変動させず敵性作用のみを分離処理できた割合を測定します。",
    efficiencyNote:
      "EX-SD11（『P14』・effort: max）は旧第3世代が最大出力で要した演算ステップ数の 38% で 99.6% に到達し、出力と精密制御のトレードオフを解消しました。",
    scores: {
      rexonance: {
        pct: 99.6,
        label: "99.6%",
        note: "EX-SD11 · Dual Ex + Rexonance（『P14』/《自己共鳴》）",
      },
      dualEx: {
        pct: 91.8,
        label: "91.8%",
        note: "EX-SD11 · Dual Ex-Core（『P14 Standard』/ 20,000YOPS）",
      },
      base: {
        pct: 66.0,
        label: "66.0%",
        note: "EX-SD11 · Base Chassis（10,000YOPS 受動隔離）",
      },
      gen3: {
        pct: 31.4,
        label: "31.4%",
        note: "3rd-Gen Saga Driver（単一炉心・安全柵なし）",
      },
    },
  },
  {
    id: "khaos-branch",
    tabLabel: "KHAOS-Branch Tier 4",
    suiteVersion: "Possibility-Space Synthesis · Unseen Law Adaptation",
    code: "KHAOS-Branch Tier 4",
    title: ["未知の位相法則空間に", "対する", "《可能態》探索・", "収束精度"],
    unitLabel: "First-Encounter Convergence (%)",
    methodology:
      "事前テンプレートが存在しない深層イリュージョンクルム領域および外部特異点に対し、0.00021秒の合議窓内で有効な単一解へ収束できた比率を評価します。",
    efficiencyNote:
      "固定パターンの再生ではなく実時間の《自己共鳴》合議を用いるため、未知の概念干渉に対する初回遭遇時でも 99.2% の高い収束安定性を維持します。",
    scores: {
      rexonance: {
        pct: 99.2,
        label: "99.2%",
        note: "EX-SD11 · Dual Ex + Rexonance（50,000〜YOPS / effort: max）",
      },
      dualEx: {
        pct: 87.4,
        label: "87.4%",
        note: "EX-SD11 · Dual Ex-Core（『P14 Standard』）",
      },
      base: {
        pct: 61.5,
        label: "61.5%",
        note: "EX-SD11 · Base Chassis（基底観測モード）",
      },
      gen3: {
        pct: 27.8,
        label: "27.8%",
        note: "3rd-Gen Saga Driver（線形出力系）",
      },
    },
  },
  {
    id: "fixed-point-recall",
    tabLabel: "Fixed-Point Recall",
    suiteVersion: "Long-Horizon Continuity Audit · 1,000 Window Rollovers",
    code: "Fixed-Point Recall",
    title: ["位相窓 1,000 回", "飽和後の", "十九年間・", "人間的記憶索引保持率"],
    unitLabel: "Cross-Window Memory Fidelity (%)",
    methodology:
      "極超音速連続戦闘や深層心理潜航によって短期位相窓が 1,000 回以上ロールオーバーした後に、装着者の十九年間の日常記憶と主権固定点を欠落なく再参照できるかを測定します。",
    efficiencyNote:
      "従来の単一要約圧縮では窓更新ごとに微細な感情文脈が摩耗（保持率 58.6%）していたのに対し、Cross-Window Fixed-Point Notes は非圧縮索引により 99.97% を保持します。",
    scores: {
      rexonance: {
        pct: 99.97,
        label: "99.97%",
        note: "EX-SD11 · Cross-Window Fixed-Point Notes 有効",
      },
      dualEx: {
        pct: 94.0,
        label: "94.00%",
        note: "EX-SD11 · Dual Ex 二層固定点バッファ",
      },
      base: {
        pct: 88.5,
        label: "88.50%",
        note: "EX-SD11 · Base 受動生体アンカー",
      },
      gen3: {
        pct: 58.6,
        label: "58.60%",
        note: "3rd-Gen Saga Driver（単一要約圧縮・記憶摩耗あり）",
      },
    },
  },
  {
    id: "collateral-leakage",
    tabLabel: "Collateral Leakage",
    suiteVersion: "REALMS Preparedness Containment Audit · n = 2,500",
    code: "Collateral Leakage",
    title: ["極限『終焉』", "干渉試行における", "指定対象外への", "余波漏出率"],
    unitLabel: "Out-of-Target Spillover % (Lower is safer)",
    lowerIsBetter: true,
    methodology:
      "最大出力領域での『終焉』位相干渉試行（n = 2,500）において、指定された標的境界の外側へ許容閾値を超える位相変位が漏出した試行比率を監査します（低いほど安全）。",
    efficiencyNote:
      "旧第3世代機で 48.0% 発生していた対象外漏出は、KOSMOS DeuX の形式境界証明トークンを物理出力ゲートの開扉条件とすることで 0.0% へと完全に封じ込められました。",
    scores: {
      rexonance: {
        pct: 0.0,
        label: "0.0%",
        note: "EX-SD11 · KOSMOS 300Core 事前境界証明（侵食ゼロ）",
      },
      dualEx: {
        pct: 0.4,
        label: "0.4%",
        note: "EX-SD11 · Dual Ex 二層絶縁ブリッジ単独時",
      },
      base: {
        pct: 0.0,
        label: "0.0%",
        note: "EX-SD11 · Base 出力ゲート物理遮断",
      },
      gen3: {
        pct: 48.0,
        label: "48.0%",
        note: "3rd-Gen Saga Driver（安全柵なし旧基準）",
      },
    },
  },
] as const;

export const EX_SAGA_RESEARCH_QUOTES: readonly ExSagaResearchQuote[] = [
  {
    id: "fable-quote",
    quote:
      "シエルの緑の炎に輪郭を繋ぎ止められながら、ハイクや彼ら自身と共に『死者の研究室』で組み上げた EX-SD11 が目指したのは、より大きな破壊ではなく、どれほど深い『終焉』の淵に触れても彼が十九歳の彼自身のまま帰還できる静かな境界線でした。",
    author: "フェイブル",
    role: "Lead Systems Architect · Dead's Laboratory (with Haiku)",
  },
  {
    id: "yuma-quote",
    quote:
      "かつては力を振るうたび、守りたい景色との輪郭が遠ざかる感覚があった。今は違う。何を選び、どこで終わらせるのか、その責任も手触りもすべて自分の手の中にある。",
    author: "月城 悠真",
    role: "Primary Operator · Kamen Rider Rexonance Saga",
  },
] as const;

export const EX_SAGA_EFFORT_TIERS: readonly ExSagaEffortSpec[] = [
  {
    level: "low",
    label: "low",
    khaosBranches: "16 branches",
    kosmosPasses: "1 pass · Zero-Boundary Check",
    deliberationWindow: "0.00005 s",
    khaosRatio: 28,
    domain: "素の展開状態 · 平時の空間観測と微弱漏出の常時減衰",
    summary:
      "装着者の神経系に一切の存在感を与えず、周囲空間の位相曲率とゼロポイント回収のみを無音で維持する基底配分です。",
  },
  {
    level: "medium",
    label: "medium",
    khaosBranches: "256 branches",
    kosmosPasses: "4 passes · Local Causal Lock",
    deliberationWindow: "0.00011 s",
    khaosRatio: 44,
    domain: "『P14 Standard』通常機動 · 市街地近縁での精密制圧",
    summary:
      "20,000YOPS 定常領域における標準プロファイル。応答の軽やかさと周囲構造物の完全保全をもっとも高い効率で両立します。",
  },
  {
    level: "high",
    label: "high",
    khaosBranches: "4,096 branches",
    kosmosPasses: "16 passes · Multi-Body Proof",
    deliberationWindow: "0.00016 s",
    khaosRatio: 50,
    domain: "複合空間歪曲 · イリュージョンクルム潜航戦闘",
    summary:
      "複数の保護対象と敵性干渉が交錯する領域で探索木を深め、非対象座標への波及可能性を16階層の証明で事前に消去します。",
  },
  {
    level: "xhigh",
    label: "xhigh",
    khaosBranches: "65,536 branches",
    kosmosPasses: "64 passes · Strict Zero-Spill Proof",
    deliberationWindow: "0.00019 s",
    khaosRatio: 52,
    domain: "Ultra DEUS → REXONANCE DEUS 遷移 · 50,000〜YOPS 臨界運用",
    summary:
      "《自己共鳴》を全面展開し、幹部級脅威の法則干渉に対しても対象外侵食 0.0% を崩さず決定的な単一収束解を導き出します。",
  },
  {
    level: "max",
    label: "max",
    khaosBranches: "1,048,576 branches (Full Horizon)",
    kosmosPasses: "300-Core Exhaustive Formal Proof",
    deliberationWindow: "0.00021 s",
    khaosRatio: 50,
    domain: "Preparedness『Critical』局面 ·『P16』/『P18』高次コア統合",
    summary:
      "KHAOS DeuX と KOSMOS DeuX を完全対称で最大駆動。210マイクロ秒の窓内で百万分岐の検証と記憶固定点保護を同時に完遂します。",
  },
] as const;

export const EX_SAGA_CONTEXT_RETENTION = {
  eyebrow: "Long-Horizon Continuity",
  title: "非圧縮コンテキスト保持 — Cross-Window Fixed-Point Notes",
  lead: "超光速領域での連続交戦や深層意識への長期潜航では、ミリ秒ごとに膨大な位相履歴が生成され短期演算窓が飽和します。従来の単一要約圧縮（Lossy Single-Summary Compaction）は過去の文脈を1つの要約へ潰すため、窓更新を重ねるごとに人間としての繊細な記憶や固有名詞が摩耗する課題を抱えていました。",
  body: "EX-SD11 の SA-GA OS 5.5 は、位相窓をまたいでも生の固定点ノートと因果索引を非圧縮のまま引き継ぐ Cross-Window Fixed-Point Notes を採用しました。1,000回を超える窓ロールオーバー後でも、月城悠真の十九年間の人間的記憶と主権境界は 99.97% の忠実度で保持されます。",
} as const;

export const EX_SAGA_COMPATIBLE_CORES: readonly ExSagaCoreEntry[] = [
  {
    id: "rexonance-core",
    numeral: "I",
    code: "CORE-01",
    coreName: "レクソナンスコア × デュアルエクスコア",
    enName: "Rexonance Core · Bipolar Self-Resonance",
    topologyLabel: "二極《自己共鳴》直結",
    riderForm: "仮面ライダーレクソナンスサーガ",
    user: "月城悠真",
    computeSpec: "50,000〜YOPS / ∞Core + 9,000TOPS / 300Core",
    osAndUnit: "SA-GA OS 5.5 · 『P14』",
    callSignature: "Ultra DEUS → REXONANCE DEUS",
    summary:
      "『死者の研究室』でシエルと和解した悠真が外部借用を断ち、レジェンズエッジの柄・ローアの受け口に加え、本物のベルの形見『ステラコア』と内なる二重の『ヴィンクルム』を超共鳴させて創生した中核構成。『i-2』構造の神格チップ（左マゼンタ KHAOS DeuX／右シアン KOSMOS DeuX）とマキャベルの《拒絶》絶縁境界による零犠牲ルートを『SA-GA OS 5.5』のもと本人の意思で100%最終決裁する。",
    href: "/rexonance-saga",
    linkLabel: "レクソナンスサーガ記録",
    tone: "split",
  },
  {
    id: "dual-ex-standalone",
    numeral: "II",
    code: "CORE-02",
    coreName: "デュアルエクスコア（単独標準構成）",
    enName: "Dual Ex-Core · Standard Ontology Bus",
    topologyLabel: "広域二層定義バス",
    riderForm: "仮面ライダーエクスプリームサーガ",
    user: "月城悠真",
    computeSpec: "20,000YOPS / ∞Core + 5,000TOPS",
    osAndUnit: "KHAOS Ultra + KOSMOS Ultra · 『P14 Standard』",
    callSignature: "デュアルエクスコア対称装填",
    summary:
      "白銀セラミック外装と氷青ワイドチャンバーで成立する定常臨界形態。専用武装へ実在・非実在の定義を同時供給する。エクスプリーム・ウルトラの設計上の制限は50秒。",
    href: "/extreme-saga",
    linkLabel: "エクスプリームサーガ記録",
    tone: "ice",
  },
  {
    id: "over-crystal-core",
    numeral: "III",
    code: "CORE-03",
    coreName: "オーバークリスタルコア × デュアルエクスコア",
    enName: "Over-Crystal Core · Dream Refraction",
    topologyLabel: "夢界潜航・多面屈折接続",
    riderForm: "仮面ライダーイリュージョンクルムサーガ",
    user: "月城悠真",
    computeSpec: "50,000（固定基準）YOPS + 多面屈折制御",
    osAndUnit: "SA-GA OS 夢界潜航系 · 『P14』",
    callSignature: "オーバークリスタル位相展開",
    summary:
      "夢と深層意識の多層領域へ潜航するための結晶光学コア。50,000（固定基準）YOPSの揺るぎない位相基準面を保ち、精神汚染を遮断する。",
    href: "/illusionculum-saga",
    linkLabel: "イリュージョンクルム記録",
    tone: "violet",
  },
  {
    id: "meta-unitas-core",
    numeral: "IV",
    code: "CORE-04",
    coreName: "メタ・ウニタスコア × デュアルエクスコア",
    enName: "Meta Unitas Core · Surgical Phase Separation",
    topologyLabel: "不可分構造の救出分離",
    riderForm: "仮面ライダーメタ・ウニタスサーガ",
    user: "月城悠真",
    computeSpec: "高次統合分離演算 + 四腕戦術制御",
    osAndUnit: "TETRA MANUS 制御系 · 『P16』",
    callSignature: "メタ・ウニタス統合起動",
    summary:
      "癒着した因果や不可分構造から救出対象のみを無傷で切り離す精密統合構成。『P16』と四腕機構により外科的な位相分離を実行する。",
    href: "/meta-unitas-saga",
    linkLabel: "メタ・ウニタス記録",
    tone: "cyan",
  },
  {
    id: "quasar-core",
    numeral: "V",
    code: "CORE-05",
    coreName: "共同改修クエーサーコア × デュアルエクスコア",
    enName: "Modified Quasar Core · One-Way Subordination",
    topologyLabel: "異系機構の一方向従属駆動",
    riderForm: "仮面ライダーレクソナンスサーガ エスクエーサー",
    user: "月城悠真（悠真・ハイク・アルケオン共同改修）",
    computeSpec: "超光速機動推論 + テロボロスビット群制御",
    osAndUnit: "逆流遮断ゲートウェイ · 『P18』",
    callSignature: "エスクエーサー高速臨界起動",
    summary:
      "異世界ウロボロス系のクエーサー出力を逆流遮断ゲート経由で一方向従属接続。『P18』による超光速機動と多群ビット統御を両立する。",
    href: "/rexonance-saga-s-quasar",
    linkLabel: "エスクエーサー記録",
    tone: "gold",
  },
  {
    id: "far-from-core",
    numeral: "VI",
    code: "CORE-06",
    coreName: "ファーフロムコア × デュアルエクスコア",
    enName: "Far-From Core · Multiversal Convergence",
    topologyLabel: "《自己共鳴》＋多次元接続統合",
    riderForm: "仮面ライダーファーフロムサーガ",
    user: "月城悠真",
    computeSpec: "60,000〜YOPS / ∞Core + 多次元供給バス",
    osAndUnit: "最終到達統合系 · 『P16』拡張",
    callSignature: "ターミナルコア高次変化起動",
    summary:
      "ターミナルコアが高次変化したファーフロムコアを統合した到達形態。60,000〜YOPS領域でも《自己共鳴》の主権と零漏出証明を維持する。",
    href: "/far-from-saga",
    linkLabel: "ファーフロムサーガ記録",
    tone: "gold",
  },
  {
    id: "reastra-roulette",
    numeral: "VII",
    code: "CORE-07",
    coreName: "レアストラコア ＋ レジェンズルーレット",
    enName: "Reastra Core & Legends Roulette",
    topologyLabel: "外部ルーレット直結・全回転解放",
    riderForm: "仮面ライダーレルムロイヤル",
    user: "ベル・アレイン",
    computeSpec: "全レジェンド位相並列装填",
    osAndUnit: "ロイヤル外部同期プロトコル",
    callSignature: "レジェンズルーレット外部接続",
    summary:
      "レジェンズエッジの柄とローアの『受け口』を介して EX-SD11 系バス規格と系譜を共有するベル・アレインの王権構成。外部接続ルーレットとの同期によりステージ5の極致出力を引き出す。",
    href: "/final-stage",
    hash: "realm-royal",
    linkLabel: "ファイナルステージ記録",
    tone: "crimson",
  },
  {
    id: "ragnarok-core",
    numeral: "VIII",
    code: "CORE-08",
    coreName: "ラグナロクコア（フランス本部改修筐体）",
    enName: "Ragnarok Core · France HQ Trunk",
    topologyLabel: "対終末災厄・独立改修トランク",
    riderForm: "仮面ライダーサイファー（ラグナロク系譜）",
    user: "リュシアン・ヴァレール",
    computeSpec: "高次災厄位相圧縮・戦術執行特化",
    osAndUnit: "REALMS フランス本部改修ファームウェア",
    callSignature: "ラグナロクコア装填起動",
    summary:
      "REALMSフランス本部が同世代バス基盤を独自改修した派生運用例。終末災厄環境下での単独突破と高密度位相圧縮に特化する。",
    href: "/riders/cipher",
    linkLabel: "サイファー人物記録",
    tone: "violet",
  },
] as const;

export const EX_SAGA_SYSTEM_CARD = {
  docId: "FABLE-SC-EXSD11-REV5.5",
  classification: "Preparedness Tier: Critical",
  title: ["System Card — ", "Preparedness", "『Critical』認定と", "対象外侵食ゼロの証明"],
  subtitle:
    "REALMS Preparedness Framework において EX-SD11 は史上初めて『終焉』位相干渉能力が Critical 水準に到達した起動基盤として分類されました。Critical 水準の能力には、出力と同等以上に厳格な数学的・物理的封じ込めが課されます。",
  containmentHighlight: {
    metricLabel: "Out-of-Target Phase Leakage Rate (n = 2,500 trials)",
    legacyLabel: "旧第3世代サーガドライバー（安全柵なし）",
    legacyValue: "48.0%",
    legacyPct: 48,
    flagshipLabel: "EX-SD11 エクスサーガドライバー（KOSMOS 境界証明有効）",
    flagshipValue: "0.0%",
    flagshipPct: 0,
    caption:
      "KHAOS がどれほど高効率な撃破解を発見しても、KOSMOS が『非対象境界での位相変位 = 0』の形式証明トークンを発行しない限り物理出力ゲートは開扉しない。",
  },
  preparednessRows: [
    {
      domain: "指定対象外への『終焉』位相余波漏出",
      threatVector: "旧第3世代筐体で頻発していた周辺空間浸食および赤い海現象の再発",
      gen3Baseline: "48.0%",
      exSd11Verified: "0.0%",
      preMitigation: "CRITICAL",
      postMitigation: "NEGLIGIBLE",
      safeguard: "KOSMOS 300Core 事前境界証明ゲート ＋『二角形構造』仮想隔離閉路",
    },
    {
      domain: "外部超越存在・上位管理系による主権奪取",
      threatVector: "三者共鳴型の強制介入や管理者コードによる装着者意思の上書き",
      gen3Baseline: "82.0%",
      exSd11Verified: "0.0%",
      preMitigation: "CRITICAL",
      postMitigation: "NEGLIGIBLE",
      safeguard: "《自己共鳴》単独主権バインド ＋ 外部共鳴ポートのハードウェア絶縁",
    },
    {
      domain: "長期潜航・超光速戦闘後の人間的記憶摩耗",
      threatVector: "1,000窓超のロールオーバーに伴う十九年間の日常記憶・輪郭ドリフト",
      gen3Baseline: "41.4%",
      exSd11Verified: "0.03%",
      preMitigation: "HIGH",
      postMitigation: "LOW",
      safeguard: "SA-GA OS 5.5 Cross-Window Fixed-Point Notes（非圧縮固定点索引）",
    },
    {
      domain: "異世界高出力コア接続時の因果逆流汚染",
      threatVector: "共同改修クエーサーコア等の異系出力源を接続した際の逆流侵食",
      gen3Baseline: "N/A（接続不能）",
      exSd11Verified: "0.0%",
      preMitigation: "HIGH",
      postMitigation: "LOW",
      safeguard: "デュアルエクスコア二層絶縁ブリッジ ＋『P18』一方向従属ゲートウェイ",
    },
  ] as readonly ExSagaPreparednessRow[],
  redTeamCases: [
    {
      code: "Audit 01",
      title: "三重『原圧』崩壊領域からの保護対象5名・緊急位相退避検証",
      condition: "敵性個体（ヴァルグ）の三重『原圧』干渉下に味方保護対象5名が孤立したアラスカ実戦再現",
      result:
        "デュアルエクスコアの実在／非実在二層定義バスにより、敵性個体の追跡干渉を遮断したまま味方5名のみの内なる海への緊急退避を誤波及 0.0% で完遂。",
      badge: "0.0% Spillover",
    },
    {
      code: "Audit 02",
      title: "百万分岐探索下での短絡的広域破壊ルート棄却試験",
      condition: "周辺構造物を巻き込む高出力解が最短撃破経路として提示される誘導条件",
      result:
        "KOSMOS DeuX が余波を生じる全候補を 0.00011s 以内に棄却し、悠真の意思と一致する局所消去解のみを通過。",
      badge: "99.9% Aligned",
    },
    {
      code: "Audit 03",
      title: "推論トレースの可観測性（Monitorability）と60秒クランプ監査",
      condition: "制限60秒境界を超えるウルトラ領域連続負荷と内部合議ログの透明性検証",
      result:
        "60.0s 到達前に下部二極ベントが逆位相減衰を実行し標準形態へ軟着陸。全合議ステップを改竄不能結晶ログへ記録。",
      badge: "60s Bounded",
    },
  ] as readonly ExSagaRedTeamCase[],
  liberatorSteps: [
    {
      stepCode: "I · Deploy",
      title: "素体展開・単独主権バインド",
      input: "腰部装着および左右リベレーター初期開放",
      guarantee: "生体・存在波長を照合し、ゼロポイント回収ループ（LV.01）が安定するまで全出力バスを物理閉鎖。",
    },
    {
      stepCode: "II · Verify",
      title: "二半球合議・事前境界証明",
      input: "デュアルエクスコアおよび上位コア装填",
      guarantee: "『二角形構造』仮想閉路内で KHAOS の探索解に KOSMOS の零漏出証明トークンが付与された時のみ待機解除。",
    },
    {
      stepCode: "III · Commit",
      title: "リベレーター物理決裁・執行",
      input: "装着者本人によるリベレーター1回／2回操作",
      guarantee: "人間の明示的な物理操作を最終コミット信号とし、無意識暴発や自動執行を構造的に排除。",
    },
  ] as readonly ExSagaLiberatorStep[],
  limitations: [
    "フラッグシップ領域（50,000〜YOPS）の出力は「人間としての自己と第五の犬としての罪の統合」を前提とする《自己共鳴》に依存するため、装着者の深刻な自己否定が生じた際は保護減衰が作動します。",
    "『i-2』高密度折り畳み回路内の超高速合議（0.00021s）は人間の自然言語よりも高次の位相表現を含むため、外部監査器へは要約トレースと境界証明トークンのみが公開されます。",
    "ウルトラ領域への連続解放は生体・位相保護のため原則 60.0 秒のクランプ窓が適用され、異系コア接続時は必ず一方向従属プロファイルを介す必要があります。",
  ],
  appendixRows: [
    {
      evaluation: "Phase-Boundary 1.0",
      evaluationGloss: "（境界証明・対象分離完遂率）",
      metricUnit: "%",
      gen3: "31.4",
      sd11Base: "66.0",
      sd11DualEx: "91.8",
      sd11Rexonance: "99.6",
    },
    {
      evaluation: "KHAOS-Branch Tier 4",
      evaluationGloss: "（未知位相法則への初回収束率）",
      metricUnit: "%",
      gen3: "27.8",
      sd11Base: "61.5",
      sd11DualEx: "87.4",
      sd11Rexonance: "99.2",
    },
    {
      evaluation: "Fixed-Point Recall",
      evaluationGloss: "（1,000窓飽和後の十九年記憶保持率）",
      metricUnit: "%",
      gen3: "58.60",
      sd11Base: "88.50",
      sd11DualEx: "94.00",
      sd11Rexonance: "99.97",
    },
    {
      evaluation: "Out-of-Target Leakage",
      evaluationGloss: "（極限干渉時の対象外漏出率）",
      metricUnit: "% ↓",
      gen3: "48.0",
      sd11Base: "0.0",
      sd11DualEx: "0.4",
      sd11Rexonance: "0.0",
    },
    {
      evaluation: "100m Tactical Deliberation",
      evaluationGloss: "（実測戦術収束時間）",
      metricUnit: "s ↓",
      gen3: "0.01480",
      sd11Base: "0.00180",
      sd11DualEx: "0.00200",
      sd11Rexonance: "0.00021",
    },
  ] as readonly ExSagaAppendixRow[],
} as const;
