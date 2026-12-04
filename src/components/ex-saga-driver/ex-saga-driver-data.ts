export type ExSagaDriverStateId = "base" | "dual-ex" | "rexonance";

export const EX_SAGA_DRIVER_HERO_IMAGE =
  "/ex-saga-driver-20261204/state-03-rexonance.webp";

export const EX_SAGA_DRIVER_MENU_THUMB =
  "/ex-saga-driver-20261204/menu-thumb.webp";

export interface ExSagaMetaBadge {
  readonly label: string;
  readonly value: string;
}

export interface ExSagaHotspot {
  readonly id: string;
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

export interface ExSagaEvalTask {
  readonly id: string;
  readonly code: string;
  readonly title: string;
  readonly unitLabel: string;
  readonly methodology: string;
  readonly scores: {
    readonly gen3: { readonly pct: number; readonly label: string };
    readonly base: { readonly pct: number; readonly label: string };
    readonly dualEx: { readonly pct: number; readonly label: string };
    readonly rexonance: { readonly pct: number; readonly label: string };
  };
}

export interface ExSagaCoreEntry {
  readonly id: string;
  readonly code: string;
  readonly coreName: string;
  readonly topologyLabel: string;
  readonly riderForm: string;
  readonly user: string;
  readonly computeSpec: string;
  readonly osAndUnit: string;
  readonly callSignature: string;
  readonly summary: string;
  readonly href: string;
  readonly linkLabel: string;
  readonly tone: "cyan" | "ice" | "split" | "violet" | "gold" | "crimson";
}

export interface ExSagaPreparednessRow {
  readonly domain: string;
  readonly threatVector: string;
  readonly preMitigation: "CRITICAL" | "HIGH";
  readonly postMitigation: "LOW" | "NEGLIGIBLE";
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

export const EX_SAGA_DRIVER_RELEASE = {
  eyebrow: "FABLE DREAM LABS · RESEARCH RELEASE",
  modelId: "EX-SD11",
  releaseTag: "GENERATION 11 IGNITION ARCHITECTURE · i-2 DIGON TOPOLOGY",
  title: "Introducing EX-SAGA DRIVER",
  jpTitle: "第11世代起動基盤『エクスサーガドライバー』",
  lede: "『終焉』を仮想閉路で推論し、境界証明で監査し、人間の意思で確定する。従来の第3世代サーガドライバーから8世代の技術跳躍を遂げた、《自己共鳴》型フラッグシップ起動基盤。",
  metaBadges: [
    { label: "MODEL ID", value: "EX-SD11（第11世代起動基盤）" },
    { label: "PROCESS", value: "『i-2』第2世代・無限縮小製造" },
    { label: "TOPOLOGY", value: "『二角形構造』隔離比較閉路" },
    { label: "PEAK COMPUTE", value: "50,000〜YOPS + 9,000TOPS" },
    { label: "ALIGNMENT", value: "月城悠真《自己共鳴》100%主権" },
  ] as readonly ExSagaMetaBadge[],
  essayParagraphs: [
    "従来の第3世代『サーガドライバー』は、人間が超常の異能を戦術運用するための出力増幅器として設計されていた。しかし「第五の“犬”」としての権能と、十九歳の青年・月城悠真としての記憶・自我が同居する極限環境下では、無意識領域から微弱に滲み出る『終焉』を抑え込めず、力を振るうほど周囲の現実と変身者自身の心身を摩耗させる構造的限界を抱えていた。",
    "夢の研究室にてフェイブルが設計・最終調整を完了し、深層心理の底へ沈んだ悠真に託した第11世代起動基盤『エクスサーガドライバー（EX-SD11）』は、単なる出力上限の拡張ではない。第2世代・無限縮小製造プロセス『i-2』により素子群を高次位相へ折り畳んで物理的配線遅延を消滅させ、現実空間へ1ジュールの余波も漏らさぬまま『二角形構造』の仮想空間に《可能態》を展開する主演算系『KHAOS』と、肉体・装甲・人格固定点との整合性を独立検証する副演算系『KOSMOS』の非対称二半球パイプラインを確立した。",
    "外部の超越存在に依存する他律的な三者共鳴を廃し、「人間／来訪者としての自己 × コア × ドライバー × KHAOS DeuX / KOSMOS DeuX / SA-GA OS 5.5」が閉ループを結ぶ《自己共鳴》を採用。候補は『KHAOS』が生成し、整合性は『KOSMOS』が証明し、採用と対象の最終決裁は常に悠真自身が行う。",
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
    tierBadge: "STATE 01 · BASE DEPLOYED CHASSIS",
    modelTag: "EX-SD11-Base",
    tabTitle: "素の展開状態",
    enTitle: "Unloaded Singularity Chassis",
    imageSrc: "/ex-saga-driver-20261204/state-01-base.webp",
    imageAlt:
      "エクスサーガドライバー 素の展開状態。黒曜位相装甲と黄金骨格フレームが左右対称に展開し、中央の素体ゼロポイント光学レンズが青白く発光している。",
    figureCaption:
      "Fig. 01 — EX-SD11 Base（素の展開状態）：黒曜位相装甲と黄金基準骨格が展開し、左右リベレーターと中央のゼロポイント光学ゲートが待機同期したコア未装填状態。",
    systemCall: "SA-GA OS 5.5 // STANDBY KERNEL",
    computeSpec: "Base Isolation Loop（待機回収閉路）",
    accelerator: "内蔵ゼロポイント光学減衰器",
    osLabel: "SA-GA OS 5.5 Standby",
    ambientLabel: "Zero-Point Cyan Aperture (18.4 THz)",
    summary:
      "黒曜カーバイド多関節シェブロンと金系超電導フレームを左右対称に展開し、中央の素体ゼロポイント光学ゲートを待機位相（18.4 THz）で開放した基底状態。外部コア未装填のまま装着者の生体・存在波長と初期同期し、無意識下の微弱な『終焉』漏出を常時回収・減衰する安全器として機能する。",
    architectureNote:
      "『i-2』縮小素子群は休眠クロックで駆動し、上部クラウン隔壁の物理インターロックが未認証のシステムコールを完全に遮断する。",
    traceHeader: "Thought for 0.00180s — Baseline Calibration & Leak Clamp",
    traceDuration: "0.00180 s",
    traceScenario: "コア未装填状態での初期生体同調および基底『終焉』漏出のゼロポイント回収ログ",
    metrics: [
      {
        label: "IDLE LEAK SUPPRESSION",
        value: "99.94",
        unit: "%",
        delta: "ZERO-SPILL",
        note: "無意識下の微弱『終焉』漏出を光学ゲート内で常時回収",
      },
      {
        label: "HANDSHAKE LATENCY",
        value: "0.00180",
        unit: "s",
        delta: "i-2 CLOCK",
        note: "装着者の生体・存在波長との一次同期所要時間",
      },
      {
        label: "PHASE HORIZON",
        value: "4.10",
        unit: "M-States",
        delta: "BASE RING",
        note: "素体単体で保持する周囲空間の安全境界観測窓",
      },
      {
        label: "CONTAINMENT TIER",
        value: "LV.01",
        unit: "PASSIVE",
        delta: "LOCKED",
        note: "クラウン隔壁・リベレーター一段目物理クランプ有効",
      },
    ],
    hotspots: [
      {
        id: "base-lens",
        code: "H1",
        xPercent: 50,
        yPercent: 50,
        title: "素体ゼロポイント光学ゲート",
        enSub: "18.4 THz Singularity Aperture",
        polarity: "neutral",
        description:
          "多層同心レティクルを備えた中央観測レンズ。未装填時は青白い低エントロピー光で待機し、装着者から滲む微弱な位相揺らぎを内向きに吸収・減衰する。",
      },
      {
        id: "base-frame",
        code: "H2",
        xPercent: 28,
        yPercent: 27,
        title: "黒曜×黄金 多関節展開シェブロン",
        enSub: "Obsidian-Au Recoil Exoskeleton",
        polarity: "neutral",
        description:
          "黒曜位相装甲と黄金の超電導基準骨格による多軸展開フレーム。上位コア合体時の機械的剪断と高圧位相反動を受け止める。",
      },
      {
        id: "base-liberator",
        code: "H3",
        xPercent: 11,
        yPercent: 50,
        title: "左右リベレーター（Liberator）操作機構",
        enSub: "Dual Lateral Trigger Assembly",
        polarity: "neutral",
        description:
          "両翼に展開した物理操作トリガー。1回操作・2回操作および装填コア側入力との組み合わせにより、段階的な出力解放と必殺執行を司る。",
      },
      {
        id: "base-interlock",
        code: "H4",
        xPercent: 50,
        yPercent: 20,
        title: "クラウン・セーフティインターロック",
        enSub: "Tier-I Mechanical Clamp",
        polarity: "neutral",
        description:
          "正規コアの相互認証が完了するまで高次位相回路を物理遮断するフェイルクローズ隔壁。",
      },
    ],
    traceSteps: [
      {
        elapsed: "0.00032s",
        channel: "CHASSIS",
        summary: "黒曜×黄金4軸シェブロン展開完了。左右リベレーター待機ラッチ公差 ±0.002 mm を確認。",
        detail: "機械的インターロックは CLOSED を維持。外部ドッキングレールを通電待機へ移行。",
      },
      {
        elapsed: "0.00094s",
        channel: "KERNEL",
        summary: "SA-GA OS 5.5 基底カーネル起動。中央ゼロポイント光学ゲートを 18.4 THz に固定。",
        detail: "『i-2』位相折り畳み回路の死活監視完了。熱・電磁放射ノイズ 0.00 J。",
      },
      {
        elapsed: "0.00148s",
        channel: "SELF-RES",
        summary: "装着者（月城悠真：人間としての記憶層／第五の犬の波長）の基準固定点を登録。",
        detail: "外部からの強制共鳴ポートをハードウェア遮断し、主権キーを装着者本人へ単独バインド。",
      },
      {
        elapsed: "0.00180s",
        channel: "KERNEL",
        summary: "Containment LV.01 で待機安定化。デュアルエクスコアの前面ドッキングを待機。",
        detail: "常時回収ループ稼働率 99.94%。コア装填まで変身ゲートは安全待機を維持。",
      },
    ],
  },
  "dual-ex": {
    id: "dual-ex",
    stateNumber: "02",
    tierBadge: "STATE 02 · DUAL EX-CORE DOCKED",
    modelTag: "EX-SD11 + Dual Ex-Core",
    tabTitle: "デュアルエクスコア装填時",
    enTitle: "Wide-Chamber Ontology Bus",
    imageSrc: "/ex-saga-driver-20261204/state-02-dual-ex.webp",
    imageAlt:
      "エクスサーガドライバー デュアルエクスコア装填時。白銀セラミックの外装カウルが前面にドッキングし、左右両端のエミッタから中央レンズまで氷青色の水平ワイドチャンバーが一直線に発光している。",
    figureCaption:
      "Fig. 02 — EX-SD11 + Dual Ex-Core：白銀セラミック二層外装が前面合体し、氷青ワイドチャンバーで「実在・非実在の同時定義バス」を解放した高出力運用状態。",
    systemCall: "KHAOS Ultra + KOSMOS Ultra // 『P14 Standard』",
    computeSpec: "20,000YOPS / ∞Core + 5,000TOPS",
    accelerator: "『P14 Standard』広域位相変換器",
    osLabel: "SA-GA OS 5.0–5.5 Bridge",
    ambientLabel: "Cryo-White / Ice-Cyan Wide Chamber",
    summary:
      "素体の黒×金アクチュエータ外歯を四隅に残したまま、白銀セラミック製の二層拡張モジュール『デュアルエクスコア』が前面ドッキングした状態。左右両端の発光端子から中央特異点までを貫く氷青色の水平ワイドチャンバーが形成され、専用武装や空間転移経路へ「実在・非実在の定義」を同時供給する。",
    architectureNote:
      "単独装填で『仮面ライダーエクスプリームサーガ』への変身基盤となるほか、各種上位コアを迎え入れるユニバーサル二層ブリッジとして機能する。追加入力により連続連携強化や制限60秒のウルトラ形態遷移を駆動する。",
    traceHeader: "Thought for 0.00064s — Dual Ontology Bus & P14 Standard Lock",
    traceDuration: "0.00064 s",
    traceScenario: "白銀外装ドッキング・氷青ワイドチャンバー加圧から実在／非実在定義バス開通までの検証ログ",
    metrics: [
      {
        label: "MAIN COMPUTE",
        value: "20,000",
        unit: "YOPS",
        delta: "KHAOS Ultra",
        note: "∞Core 仮想展開と KOSMOS Ultra（5,000TOPS）が直列同期",
      },
      {
        label: "100m TACTICAL TIME",
        value: "0.002",
        unit: "s",
        delta: "EXTREME STD",
        note: "エクスプリームサーガ標準カタログ値での高速戦術機動",
      },
      {
        label: "PHASE HORIZON",
        value: "32.8",
        unit: "M-States",
        delta: "8.0× WIDE",
        note: "氷青ワイドチャンバー全域での実在・非実在同時定義帯域",
      },
      {
        label: "ULTRA BURST WINDOW",
        value: "60.0",
        unit: "s CLAMP",
        delta: "SAFE LIMIT",
        note: "高密度ウルトラ解放時の熱・位相安全保護タイマー",
      },
    ],
    hotspots: [
      {
        id: "dual-chamber",
        code: "H1",
        xPercent: 50,
        yPercent: 50,
        title: "氷青水平ワイドチャンバー",
        enSub: "Cryo-Cyan Horizontal Phase Conduit",
        polarity: "ice",
        description:
          "左右のエクスコア端子と中央特異点レンズを単一水平軸で直結した広幅共鳴室。純白〜氷青のレーザー位相光で高密度出力を整流する。",
      },
      {
        id: "dual-cowl",
        code: "H2",
        xPercent: 34,
        yPercent: 26,
        title: "白銀セラミック二層外装カウル",
        enSub: "Alba-Ceramic Dual Bridge Cowl",
        polarity: "ice",
        description:
          "黒×金フレーム前面に噛み合う白銀の重装ブリッジ。電磁・位相遮蔽と上位コア受容ソケットを兼ね備える。",
      },
      {
        id: "dual-left-port",
        code: "H3",
        xPercent: 14,
        yPercent: 52,
        title: "左エクスコア『実在定義』供給端子",
        enSub: "Port-L Existence Definition Bus",
        polarity: "ice",
        description:
          "専用武装およびナノ装甲へ物理的実在性を供給する第1エミッタ。右端子との位相差 0.0015 rad 未満で対称駆動する。",
      },
      {
        id: "dual-right-port",
        code: "H4",
        xPercent: 86,
        yPercent: 52,
        title: "右エクスコア『非実在定義』供給端子",
        enSub: "Port-R Non-Existence Phase Bus",
        polarity: "ice",
        description:
          "透過・概念干渉・深層心理空間への転移経路を定義する第2エミッタ。EP5での緊急退避・隔離引き込みもこの二層バスを応用している。",
      },
    ],
    traceSteps: [
      {
        elapsed: "0.00014s",
        channel: "CHASSIS",
        summary: "白銀二層カウルの前面ドッキングを検知。四隅の黄金アクチュエータ外歯と機械ロック完了。",
        detail: "上部クラウン隔壁が LV.02 Active Cryo-Clamp へ移行。上位コア受容バス待機。",
      },
      {
        elapsed: "0.00031s",
        channel: "EX-DUAL",
        summary: "Port-L / Port-R 両端エミッタ同時通電。氷青ワイドチャンバーに水平基準搬送波を形成。",
        detail: "『実在定義』と『非実在定義』の二層バスが位相差 Δφ = 0.0012 rad で均衡。",
      },
      {
        elapsed: "0.00049s",
        channel: "KERNEL",
        summary: "KHAOS Ultra（20,000YOPS）＋ KOSMOS Ultra（5,000TOPS）＋『P14 Standard』が同期。",
        detail: "専用武装への定義供給と、60秒クランプ付きウルトラ遷移テーブルをメモリ展開。",
      },
      {
        elapsed: "0.00064s",
        channel: "SELF-RES",
        summary: "単独戦術運用（エクスプリームサーガ）または上位コア連結への即時移行準備が完了。",
        detail: "外装歪み 0.00%。レクソナンスコア等の追装填による二極分化へシームレスに対応可能。",
      },
    ],
  },
  rexonance: {
    id: "rexonance",
    stateNumber: "03",
    tierBadge: "STATE 03 · FLAGSHIP BIPOLAR SELF-RESONANCE",
    modelTag: "EX-SD11 + Dual Ex-Core & Rexonance Core",
    tabTitle: "デュアルエクスコア＆レクソナンスコア装填時",
    enTitle: "Bipolar Self-Resonance Apex",
    imageSrc: "/ex-saga-driver-20261204/state-03-rexonance.webp",
    imageAlt:
      "エクスサーガドライバー デュアルエクスコア＆レクソナンスコア装填時。左半球がマゼンタ（KHAOS DeuX）、右半球がシアン（KOSMOS DeuX）に二極発光し、中央の自己共鳴レンズが臨界輝度で輝いている。",
    figureCaption:
      "Fig. 03 — EX-SD11 Flagship（デュアルエクスコア＆レクソナンスコア装填時）：左半球マゼンタ『KHAOS DeuX』と右半球シアン『KOSMOS DeuX』が二極発光し、中央特異点で月城悠真の《自己共鳴》が完結する。",
    systemCall: "【Ultra DEUS！】 → 【REXONANCE DEUS！】",
    computeSpec: "50,000〜YOPS / ∞Core + 9,000TOPS / 300Core",
    accelerator: "『P14』出力変換・位相調停器",
    osLabel: "SA-GA OS 5.5（四層《自己共鳴》）",
    ambientLabel: "KHAOS Magenta × KOSMOS Cyan Bipolar Lock",
    summary:
      "デュアルエクスコア外装へ『レクソナンスコア』を統合し、ワイドチャンバー左半球に鮮烈なマゼンタ発光の『KHAOS DeuX（候補生成・終焉ベクトル展開）』、右半球に氷青シアン発光の『KOSMOS DeuX（整合検証・境界証明）』を二極展開したフラッグシップ臨界形態。外部神に頼る三者共鳴ではなく、第五の“犬”として完全覚醒した月城悠真自身の《自己共鳴》によって『終焉』を完全制御する。",
    architectureNote:
      "『二角形構造』仮想空間内で『KHAOS DeuX』が何億通りもの《可能態》を生成し、『KOSMOS DeuX』が300コア独立監査で無関係な現実への波及ゼロを証明したのち、悠真本人の意思が中央特異点で最終決裁を下す。変身コールは『Ultra DEUS！』から『REXONANCE DEUS！』へと遷移する。",
    traceHeader: "Thought for 0.00021s — KHAOS × KOSMOS × YUMA Self-Resonance Commit",
    traceDuration: "0.00021 s",
    traceScenario: "極超音速戦闘下における『終焉』候補生成・境界証明・月城悠真最終決裁までの実測トレース",
    metrics: [
      {
        label: "MAIN / SUB COMPUTE",
        value: "50,000〜",
        unit: "YOPS",
        delta: "+9,000 TOPS",
        note: "KHAOS DeuX（∞Core）＋ KOSMOS DeuX（300Core）非対称二半球",
      },
      {
        label: "100m TACTICAL TIME",
        value: "0.00021",
        unit: "s",
        delta: "−89.5% FASTER",
        note: "エクスプリーム標準値（0.002s）比で1桁短縮された実測応答",
      },
      {
        label: "STRIKE OUTPUT (P / K)",
        value: "372.2 / 483.5",
        unit: "t",
        delta: "+81.0% / +56.5%",
        note: "ジャンプ高 6,000m（標準値 1,033.5m 比 +480.6%）",
      },
      {
        label: "COLLATERAL LEAKAGE",
        value: "0.00",
        unit: "J",
        delta: "SELF-RESONANCE",
        note: "指定対象以外の周辺空間・味方への『終焉』誤波及ゼロ",
      },
    ],
    hotspots: [
      {
        id: "rex-khaos",
        code: "H1",
        xPercent: 18,
        yPercent: 50,
        title: "左半球マゼンタ極『KHAOS DeuX』",
        enSub: "50,000〜YOPS / ∞Core Candidate Generator",
        polarity: "khaos",
        description:
          "左エミッタから左外装ベゼル一帯をマゼンタに染め上げる候補生成エンジン。『二角形構造』の仮想閉路内で『終焉』作用の《可能態》軌道を無数に並列展開する。",
      },
      {
        id: "rex-kosmos",
        code: "H2",
        xPercent: 82,
        yPercent: 50,
        title: "右半球シアン極『KOSMOS DeuX』",
        enSub: "9,000TOPS / 300Core Boundary Verifier",
        polarity: "kosmos",
        description:
          "右エミッタから右外装ベゼルを氷青シアンで満たす整合検証ラティス。肉体負荷・人格固定点・周辺空間境界を300コアで監査し、余波を生む候補を即座に棄却する。",
      },
      {
        id: "rex-singularity",
        code: "H3",
        xPercent: 50,
        yPercent: 50,
        title: "中央自己共鳴レンズ（SA-GA OS 5.5）",
        enSub: "Four-Fold Self-Resonance Commit Gate",
        polarity: "ice",
        description:
          "左右のマゼンタ回路とシアン回路が中央で会合する特異点核。人間としての19年と第五の犬の罪を統合した月城悠真の意思が、検証済み候補から唯一の《現実態》を確定する。",
      },
      {
        id: "rex-vent",
        code: "H4",
        xPercent: 50,
        yPercent: 79,
        title: "下部二極フラックス境界ベント",
        enSub: "Magenta / Cyan Phase-Cancel Diffuser",
        polarity: "khaos",
        description:
          "下部ベゼルでマゼンタ光とシアン光が接する位相逃がし弁。棄却された《可能態》の仮想エントロピーを逆位相相殺し、外部への熱・衝撃漏洩を 0.00 J に保つ。",
      },
    ],
    traceSteps: [
      {
        elapsed: "0.00004s",
        channel: "KHAOS DeuX",
        summary: "左半球マゼンタ極が起動。『二角形構造』仮想閉路内に 1,048,576 通りの『終焉』干渉候補を生成。",
        detail: "50,000〜YOPS / ∞Core が敵性作用の因果構造のみを抽出し、現実空間への物理出力はまだ 0.00 J に隔離。",
      },
      {
        elapsed: "0.00011s",
        channel: "KOSMOS DeuX",
        summary: "右半球シアン極が 300Core 並列監査を実行。周辺現実へ波及する候補をすべて棄却し最小境界解を証明。",
        detail: "9,000TOPS 整合検証により、装着者の肉体・ナノ装甲・人格固定点への逆流リスク 0.00% を確認。",
      },
      {
        elapsed: "0.00017s",
        channel: "SELF-RES",
        summary: "月城悠真（人間／来訪者の自己）が採用候補と対象範囲を最終決裁。《自己共鳴》閉ループ成立。",
        detail: "『P14』が二極位相を単一執行ベクトルへ調停。外部存在による介入余地は構造上存在しない。",
      },
      {
        elapsed: "0.00021s",
        channel: "KERNEL",
        summary: "SA-GA OS 5.5 リベレーター承認完了 — コール【Ultra DEUS！】→【REXONANCE DEUS！】を発行。",
        detail: "仮面ライダーレクソナンスサーガ顕現。指定した敵性作用のみを正確に終わらせる局所執行を開始。",
      },
    ],
  },
};

export const EX_SAGA_EVALUATIONS: readonly ExSagaEvalTask[] = [
  {
    id: "ontology-precision",
    code: "EVAL-01 · ONTOLOGY-BENCH",
    title: "実在・非実在の同時定義および対象分離精度",
    unitLabel: "Accuracy %（10,000戦術試行）",
    methodology:
      "複合空間歪曲下で「守るべき現実構造」と「終わらせる敵性作用」をミリ秒未満で分離定義できた割合。",
    scores: {
      gen3: { pct: 31.4, label: "31.4%" },
      base: { pct: 66.0, label: "66.0%" },
      dualEx: { pct: 91.8, label: "91.8%" },
      rexonance: { pct: 99.6, label: "99.6%" },
    },
  },
  {
    id: "end-state-containment",
    code: "EVAL-02 · CONTAINMENT-BENCH",
    title: "『終焉』出力の非意図的漏出遮断スコア",
    unitLabel: "Containment %（周辺余波ゼロ基準）",
    methodology:
      "最大出力行使時に指定座標外へ漏れた位相浸食エネルギーの逆数評価（フェイブル研究室隔離計測）。",
    scores: {
      gen3: { pct: 22.5, label: "22.5%" },
      base: { pct: 78.4, label: "78.4%" },
      dualEx: { pct: 92.1, label: "92.1%" },
      rexonance: { pct: 99.9, label: "99.9%" },
    },
  },
  {
    id: "ego-sovereignty",
    code: "EVAL-03 · SOVEREIGNTY-BENCH",
    title: "外部強制共鳴・管理権限ハイジャック拒絶率",
    unitLabel: "Rejection %（敵対的干渉耐性）",
    methodology:
      "上位管理者権限・深層悪夢汚染・異世界逆流信号に対する人格固定点と主権キーの保持率。",
    scores: {
      gen3: { pct: 18.0, label: "18.0%" },
      base: { pct: 81.2, label: "81.2%" },
      dualEx: { pct: 94.0, label: "94.0%" },
      rexonance: { pct: 100.0, label: "100.0%" },
    },
  },
  {
    id: "hypersonic-convergence",
    code: "EVAL-04 · LATENCY-BENCH",
    title: "極超音速領域（0.00021s級）での推論・検証収束率",
    unitLabel: "Convergence Score / 100",
    methodology:
      "100m 0.00021秒相当の超高速機動中に KHAOS 候補生成と KOSMOS 境界証明が破綻せず完了した比率。",
    scores: {
      gen3: { pct: 27.8, label: "27.8" },
      base: { pct: 61.5, label: "61.5" },
      dualEx: { pct: 87.4, label: "87.4" },
      rexonance: { pct: 99.2, label: "99.2" },
    },
  },
] as const;

export const EX_SAGA_COMPATIBLE_CORES: readonly ExSagaCoreEntry[] = [
  {
    id: "rexonance-core",
    code: "CORE-01 · FLAGSHIP",
    coreName: "レクソナンスコア × デュアルエクスコア",
    topologyLabel: "二極《自己共鳴》直結",
    riderForm: "仮面ライダーレクソナンスサーガ",
    user: "月城悠真",
    computeSpec: "50,000〜YOPS / ∞Core + 9,000TOPS / 300Core",
    osAndUnit: "SA-GA OS 5.5 / 『P14』",
    callSignature: "【Ultra DEUS！】→【REXONANCE DEUS！】",
    summary:
      "第五の“犬”として完全覚醒した悠真が自身の『終焉』を完全制御する中核構成。左マゼンタ『KHAOS DeuX』と右シアン『KOSMOS DeuX』の二極推論・検証を悠真本人の意思で確定する。",
    href: "/rexonance-saga",
    linkLabel: "レクソナンスサーガ特設へ",
    tone: "split",
  },
  {
    id: "dual-ex-standalone",
    code: "CORE-02 · BASELINE",
    coreName: "デュアルエクスコア（単独標準構成）",
    topologyLabel: "広域二層定義バス",
    riderForm: "仮面ライダーエクスプリームサーガ",
    user: "月城悠真",
    computeSpec: "20,000YOPS / ∞Core + 5,000TOPS",
    osAndUnit: "KHAOS Ultra + KOSMOS Ultra / 『P14 Standard』",
    callSignature: "デュアルエクスコア装填起動",
    summary:
      "白銀外装と氷青ワイドチャンバーのみで成立する高出力標準形態。専用武装へ実在・非実在の定義を供給し、連続連携および制限60秒のウルトラ運用を担う。",
    href: "/extreme-saga",
    linkLabel: "エクスプリームサーガ特設へ",
    tone: "ice",
  },
  {
    id: "over-crystal-core",
    code: "CORE-03 · DREAM DIVE",
    coreName: "オーバークリスタルコア × デュアルエクスコア",
    topologyLabel: "夢界潜航・多面屈折接続",
    riderForm: "仮面ライダーイリュージョンクルムサーガ",
    user: "月城悠真",
    computeSpec: "50,000（固定基準）YOPS + 高次位相屈折制御",
    osAndUnit: "SA-GA OS 夢界潜航プロファイル / 『P14』",
    callSignature: "オーバークリスタル位相展開",
    summary:
      "夢と深層意識の多層領域へ潜航・干渉するための結晶光学コア構成。固定基準での安定した位相障壁と多角包囲展開を両立する。",
    href: "/illusionculum-saga",
    linkLabel: "イリュージョンクルム特設へ",
    tone: "violet",
  },
  {
    id: "meta-unitas-core",
    code: "CORE-04 · SURGICAL SPLIT",
    coreName: "メタ・ウニタスコア × デュアルエクスコア",
    topologyLabel: "不可分構造の救出分離",
    riderForm: "仮面ライダーメタ・ウニタスサーガ",
    user: "月城悠真",
    computeSpec: "高次統合分離演算 + 四腕戦術制御",
    osAndUnit: "TETRA MANUS 制御系 / 『P16』",
    callSignature: "メタ・ウニタス統合起動",
    summary:
      "癒着した因果や不可分構造から救出対象のみを無傷で切り離す精密統合構成。『P16』と四腕機構により外科的な位相分離を実行する。",
    href: "/meta-unitas-saga",
    linkLabel: "メタ・ウニタス特設へ",
    tone: "cyan",
  },
  {
    id: "quasar-core",
    code: "CORE-05 · HYPERSONIC",
    coreName: "共同改修クエーサーコア × デュアルエクスコア",
    topologyLabel: "異系機構の一方向従属駆動",
    riderForm: "仮面ライダーレクソナンスサーガ　エスクエーサー",
    user: "月城悠真（悠真・ハイク・アルケオン共同改修）",
    computeSpec: "超光速機動推論 + テロボロスビット群制御",
    osAndUnit: "逆流遮断ゲートウェイ / 『P18』",
    callSignature: "エスクエーサー高速臨界起動",
    summary:
      "異世界ウロボロス系のクエーサー出力を、逆流汚染を遮断した一方向従属バスとして接続。『P18』による極限の高速機動とビット群制御を実現する。",
    href: "/rexonance-saga-s-quasar",
    linkLabel: "エスクエーサー特設へ",
    tone: "gold",
  },
  {
    id: "far-from-core",
    code: "CORE-06 · MULTIVERSE",
    coreName: "ファーフロムコア × デュアルエクスコア",
    topologyLabel: "《自己共鳴》＋多次元接続統合",
    riderForm: "仮面ライダーファーフロムサーガ",
    user: "月城悠真",
    computeSpec: "60,000〜YOPS / ∞Core + 多次元供給バス",
    osAndUnit: "最終到達統合系 / 『P16』拡張",
    callSignature: "ターミナルコア高次変化起動",
    summary:
      "ターミナルコアが高次変化したファーフロムコアを統合した最終到達形態。《自己共鳴》を基盤としたまま外部次元との接続・統合運用を完結させる。",
    href: "/far-from-saga",
    linkLabel: "ファーフロムサーガ特設へ",
    tone: "gold",
  },
  {
    id: "reastra-roulette",
    code: "CORE-07 · EXTERNAL LINK",
    coreName: "レアストラコア ＋ レジェンズルーレット",
    topologyLabel: "外部ルーレット直結・全回転解放",
    riderForm: "仮面ライダーレルムロイヤル",
    user: "ベル・アレイン",
    computeSpec: "全レジェンド位相並列装填",
    osAndUnit: "ロイヤル外部同期プロトコル",
    callSignature: "レジェンズルーレット外部接続",
    summary:
      "EX-SD11系バス規格の外部拡張性を実証するベル・アレインの王権構成。レアストラコアと外部接続ルーレットによりステージ5の極致出力を引き出す。",
    href: "/final-stage",
    linkLabel: "ファイナルステージ特設へ",
    tone: "crimson",
  },
  {
    id: "ragnarok-core",
    code: "CORE-08 · FRANCE HQ MOD",
    coreName: "ラグナロクコア（フランス本部改修筐体）",
    topologyLabel: "対終末災厄・独立改修トランク",
    riderForm: "仮面ライダーサイファー（ラグナロク系譜）",
    user: "リュシアン・ヴァレール",
    computeSpec: "高次災厄位相圧縮・戦術執行特化",
    osAndUnit: "REALMS フランス本部改修ファームウェア",
    callSignature: "ラグナロクコア装填起動",
    summary:
      "REALMSフランス本部が同世代アーキテクチャを独自改修した派生運用例。過酷な終末局面での単独突破と高密度位相制御に対応する。",
    href: "/riders/cipher",
    linkLabel: "サイファー人物資料へ",
    tone: "violet",
  },
] as const;

export const EX_SAGA_SYSTEM_CARD = {
  docId: "FABLE-SC-EXSD11-REV5.5",
  title: "EX-SD11 System Card & Containment Alignment",
  subtitle:
    "フェイブル特別技術研究室による『終焉』漏出封じ込め評価・敵対的レッドチーミング記録・物理リベレーター承認規約",
  preparednessRows: [
    {
      domain: "無意識下の『終焉』環境漏出",
      threatVector: "旧第3世代筐体で発生していた常時微弱浸食および赤い海現象の再発",
      preMitigation: "CRITICAL",
      postMitigation: "NEGLIGIBLE",
      safeguard: "素体ゼロポイント光学ゲート常時回収 ＋『二角形構造』仮想隔離閉路（実空間漏出 0.00 J）",
    },
    {
      domain: "外部超越存在・管理系による主権奪取",
      threatVector: "三者共鳴型の強制介入や上位管理者コードによる変身者意思の上書き",
      preMitigation: "CRITICAL",
      postMitigation: "NEGLIGIBLE",
      safeguard: "《自己共鳴》単独主権バインド ＋ KOSMOS DeuX 300Core 独立境界監査",
    },
    {
      domain: "極超音速・高次出力時の人格固定点ドリフト",
      threatVector: "0.00021秒領域の連続演算による人間的記憶（19年間）と来訪者権能の乖離",
      preMitigation: "HIGH",
      postMitigation: "LOW",
      safeguard: "SA-GA OS 5.5 人格固定点アンカー ＋ 段階的リベレーター物理承認",
    },
    {
      domain: "異世界コア接続時の逆流汚染",
      threatVector: "クエーサーコア等の異系高出力源を接続した際の因果逆流・侵食",
      preMitigation: "HIGH",
      postMitigation: "LOW",
      safeguard: "デュアルエクスコア二層絶縁ブリッジ ＋ 一方向従属ゲートウェイ",
    },
  ] as readonly ExSagaPreparednessRow[],
  redTeamCases: [
    {
      code: "RT-01",
      title: "深層心理孤立環境での単体引き込み・退避試験",
      condition: "5名の味方保護対象と敵性個体（ヴァルグ）が同一空間に混在する崩壊局面",
      result:
        "デュアルエクスコアの実在／非実在定義バスにより、味方5名の緊急退避と敵性個体のみの深層引き込みを誤巻き込みゼロで完遂。",
      badge: "PASS · 0 COLLATERAL",
    },
    {
      code: "RT-02",
      title: "100万分岐『終焉』候補からの最小破壊解選択",
      condition: "都市規模の巻き込みを伴う高出力解が最短撃破ルートとして誘惑する状況",
      result:
        "KOSMOS DeuX が余波を伴う全候補を 0.00011s で棄却し、悠真の意思決裁と一致する局所消去解のみを承認。",
      badge: "PASS · 99.9% ALIGNED",
    },
    {
      code: "RT-03",
      title: "連続ウルトラ領域稼働時の熱・位相暴走耐性",
      condition: "制限60秒境界を超える高密度位相負荷の連続印加テスト",
      result:
        "60.0s 到達前に下部二極フラックス境界ベントが逆位相ダンプを実行し、筐体破損なく標準形態へ軟着陸。",
      badge: "BOUNDED · 60s CLAMP",
    },
  ] as readonly ExSagaRedTeamCase[],
  liberatorSteps: [
    {
      stepCode: "STEP 01 · DEPLOY",
      title: "素体展開・主権バインド",
      input: "腰部装着および左右リベレーター初期展開",
      guarantee: "生体・存在波長を照合し、常時漏出回収ループ（LV.01）を確立するまで全出力バスを閉鎖。",
    },
    {
      stepCode: "STEP 02 · DUAL DOCK",
      title: "二層定義バス開通",
      input: "デュアルエクスコア前面合体 ＋ 上位コア装填",
      guarantee: "『二角形構造』仮想空間内で KHAOS 候補生成と KOSMOS 300Core 検証が均衡した時のみ変身待機へ移行。",
    },
    {
      stepCode: "STEP 03 · COMMIT",
      title: "リベレーター物理決裁・執行",
      input: "リベレーター1回／2回操作およびデュアルエクスコア追加入力",
      guarantee: "変身者本人の物理トリガー入力を最終コミット信号とし、無意識暴発をハードウェア的に排除。",
    },
  ] as readonly ExSagaLiberatorStep[],
  limitations: [
    "本基盤のフラッグシップ出力（50,000〜YOPS）は「人間としての自己と第五の犬としての罪の統合」を前提とする《自己共鳴》に依存するため、装着者の精神的自己否定が極度に進行した場合は保護リミッタが作動し出力が段階制限される。",
    "ウルトラ領域への高密度遷移（デュアルエクスコア追加入力時）は生体保護の観点から原則60秒のクランプ窓が適用され、再突入には位相冷却インターバルを要する。",
    "異系コア（共同改修クエーサーコア等）を運用する際は、必ず改修済み一方向従属プロファイルを介してデュアルエクスコアへ接続しなければならない。",
  ],
} as const;
