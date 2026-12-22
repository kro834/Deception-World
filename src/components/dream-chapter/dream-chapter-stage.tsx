import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { DREAM_CASE_NOTES, DREAM_CASES } from "./dream-chapter-data";

type DreamBridgeAxis = "all" | "reality" | "threshold" | "dreamscape";
type DreamStagePhaseId =
  | "intersect"
  | "safeguard"
  | "unlock"
  | "dawn"
  | "arrival"
  | "revolt";
type DreamCinemaMoodId = "dawn" | "dream" | "night" | "crimson" | "eclipse" | "revolt";

type CasePhaseSpec = {
  no: string;
  stagePhase: DreamStagePhaseId;
  cinemaMood: DreamCinemaMoodId;
  phaseCode: string;
  accent: string;
  secondary: string;
  emerald: string;
  moon: string;
  motifLabel: string;
  reality: { head: string; detail: string; href: string };
  threshold: { head: string; detail: string; href: string };
  dreamscape: { head: string; detail: string; href: string };
};

const DREAM_CASE_PHASES: readonly CasePhaseSpec[] = [
  {
    no: "0",
    stagePhase: "intersect",
    cinemaMood: "night",
    phaseCode: "PHASE 00 // INTERSECT",
    accent: "#a982e8",
    secondary: "#4b7bec",
    emerald: "#7fa6ff",
    moon: "#efe6ff",
    motifLabel: "紫蝶の廃墟 × ベルベットルーム × 白い扉",
    reality: {
      head: "碧栄の悪夢と現実の家族",
      detail:
        "ロストナイトメアが蝕む街・碧栄。夢で感じた痛みや家族を守ろうとした気持ちまで偽物にはならないと慶弥へ告げる。",
      href: "#dream-case-0-paragraph-2",
    },
    threshold: {
      head: "群青の忠告と白い扉への跳躍",
      detail:
        "青い照明のベルベットルームでヴァルトマンが他者との繋がりを促し、怪作が開いた白い扉へ三人で飛び込む。",
      href: "#dream-case-0-paragraph-3",
    },
    dreamscape: {
      head: "慶弥の夢から別の幻想郷へ",
      detail:
        "穏やかな日常を壊そうとするナイトメアを退け、探偵・怪作と共に未知の幻想郷へと足を踏み入れる。",
      href: "#dream-chronicle-case-0",
    },
  },
  {
    no: "1",
    stagePhase: "safeguard",
    cinemaMood: "dream",
    phaseCode: "PHASE 01 // SAFEGUARD",
    accent: "#df6858",
    secondary: "#8c489f",
    emerald: "#c468b4",
    moon: "#f2c8b6",
    motifLabel: "人里防衛 × マキャベルの悪夢 × 開きかけた扉",
    reality: {
      head: "壊れ続ける身体と孤独の記憶",
      detail:
        "永守邸で眠りについたシエルの意識下で、これまで抱え込んできた傷と孤独の記憶が容赦なく突きつけられる。",
      href: "#dream-case-1-paragraph-3",
    },
    threshold: {
      head: "拒絶の悪夢・マキャベルと最後の扉",
      detail:
        "心の奥底へ引きずり込まれかけたシエルを慶弥の声が引き戻すが、最後の心の扉は開きかけたまま残される。",
      href: "#dream-case-note-1",
    },
    dreamscape: {
      head: "別の幻想郷・人里襲撃と永守邸",
      detail:
        "花火屋Dyna・Miteの助太刀で刺客を退け、霊夢との衝突を経て永守荘司のもとで傷を癒やす場所を得る。",
      href: "#dream-chronicle-case-1",
    },
  },
  {
    no: "2",
    stagePhase: "unlock",
    cinemaMood: "crimson",
    phaseCode: "PHASE 02 // UNLOCK",
    accent: "#66c7bc",
    secondary: "#e6be70",
    emerald: "#d95663",
    moon: "#fff3d1",
    motifLabel: "マキャベル受容・融和 × 最後の心の扉の解錠",
    reality: {
      head: "異なる早苗との出会いと家族の影",
      detail:
        "人里の復旧を手伝う慶弥が守矢神社を訪れ、自分の妻とは別の世界を生きる早苗や神奈子、諏訪子に出会う。",
      href: "#dream-case-2-paragraph-1",
    },
    threshold: {
      head: "孤独の肯定とマキャベルとの融和",
      detail:
        "自分から生まれた悪夢が抱える孤独を認めて手を伸ばし、最後の心の扉を開いてこれまでとは異なる力を宿す。",
      href: "#dream-case-2-paragraph-3",
    },
    dreamscape: {
      head: "永守邸防衛と博麗神社の決戦",
      detail:
        "幻想郷全土へ広がる悪夢の軍勢に対し、紫たちが境内を守るなかシエルが博麗神社へ帰還する。",
      href: "#dream-chronicle-case-2",
    },
  },
  {
    no: "3",
    stagePhase: "dawn",
    cinemaMood: "dawn",
    phaseCode: "PHASE 03 // DAWN",
    accent: "#f4cf78",
    secondary: "#9be7ff",
    emerald: "#c8f4ec",
    moon: "#ffffff",
    motifLabel: "ディルクルム黎明核 × 拒絶の修復と肉体反動",
    reality: {
      head: "死さえ退ける力の反動と霊夢の叱責",
      detail:
        "変身を解いた途端に命の危機へ陥るシエル。自分だけが犠牲になればいいという考えを霊夢が厳しく叱る。",
      href: "#dream-case-3-paragraph-3",
    },
    threshold: {
      head: "破壊と修復を引き戻す「拒絶」の力",
      detail:
        "ディルクルムサーガの一撃が味方まで巻き込み、自らの拒絶の力で壊した境内と仲間の命を引き戻す。",
      href: "#dream-case-3-paragraph-1",
    },
    dreamscape: {
      head: "各地の防衛戦と旧地獄・永遠亭",
      detail:
        "永遠亭・魔法の森・白玉楼での反撃と並行し、旧地獄でルシファーの自爆を退け荒れ果てた地底を修復する。",
      href: "#dream-chronicle-case-3",
    },
  },
  {
    no: "4",
    stagePhase: "arrival",
    cinemaMood: "eclipse",
    phaseCode: "PHASE 04 // ARRIVAL",
    accent: "#d93b49",
    secondary: "#8f52d6",
    emerald: "#32132e",
    moon: "#cc2436",
    motifLabel: "ひび割れた紅月 × 月の都の罠 × 怪作強奪",
    reality: {
      head: "謝罪と「共に帰る」ための再起",
      detail:
        "怪作と霊夢へこれまでの振る舞いを謝罪し、仲間を残して死ぬのではなく共に帰るために再び戦場へ向かう。",
      href: "#dream-case-4-paragraph-1",
    },
    threshold: {
      head: "ヴァルトマンの破滅警告と未知の悪夢",
      detail:
        "一人で終わらせようとする先にある『破滅』を警告され、旧地獄では拒絶を破る未知の悪夢が隙を生む。",
      href: "#dream-case-note-4",
    },
    dreamscape: {
      head: "月の都の罠とロードナイトによる奪取",
      detail:
        "ドレミーに化けたウツロの罠に落ち、旧地獄の激戦の末に怪作がロードナイトに奪われ永遠亭へ集まる。",
      href: "#dream-chronicle-case-4",
    },
  },
  {
    no: "5",
    stagePhase: "revolt",
    cinemaMood: "revolt",
    phaseCode: "PHASE 05 // TAKE BACK THE SAKU.",
    accent: "#7ce8ff",
    secondary: "#f6d374",
    emerald: "#4ce6b8",
    moon: "#a8ecff",
    motifLabel: "ベルベット契約 × サードアイ覚醒 × 本部突入",
    reality: {
      head: "それぞれの朝と生還のゆびきり",
      detail:
        "守矢での生還の約束、橙とサヨの対話、永琳の毛布と狗瓦の目覚めを経て、必ず現実に帰ると誓う。",
      href: "#dream-case-5-paragraph-5",
    },
    threshold: {
      head: "正式契約・「サードアイ」とマキャベル共闘",
      detail:
        "ベルベットルームで三人が自らの意思で契約を交わし認知の歪みを見抜く力を授かり、黒い扉の奥へ進む。",
      href: "#dream-case-5-paragraph-3",
    },
    dreamscape: {
      head: "十二神将降下と本部最深部の培養ポッド",
      detail:
        "オーロラカーテンから降下する軍勢と各地で戦うなか、培養ポッドで眠る怪作を見つけロードナイトと対峙する。",
      href: "#dream-chronicle-case-5",
    },
  },
  {
    no: "6",
    stagePhase: "revolt",
    cinemaMood: "revolt",
    phaseCode: "PHASE 06 // RESIST DESPAIR.",
    accent: "#91d1a6",
    secondary: "#f6d374",
    emerald: "#4ce6b8",
    moon: "#b7d5c8",
    motifLabel: "ドルミネンス本部最深部",
    reality: {
      head: "生還を託す慶弥",
      detail: "慶弥はゲムデウスクロノスの前に残り、夕夏と怪作に生き延びるよう託す。",
      href: "#dream-case-6-paragraph-1",
    },
    threshold: {
      head: "怪作の内に眠る悪夢",
      detail: "サヨを置いていけない怪作が出口で引き返す。悲しみと怒りの中、内なる悪夢が目を覚ます。",
      href: "#dream-case-6-paragraph-2",
    },
    dreamscape: {
      head: "オムニアムゴアナイトメア",
      detail: "怪作の変貌で、本部の広間に緑の波動が広がる。ロードケイオスに奪われた悪夢を、ノクスとなった怪作が取り戻す。",
      href: "#dream-chronicle-case-6",
    },
  },
] as const;

const AXIS_FILTERS: readonly { id: DreamBridgeAxis; label: string }[] = [
  { id: "all", label: "三層並置" },
  { id: "reality", label: "現実・帰還" },
  { id: "threshold", label: "境界・心層" },
  { id: "dreamscape", label: "夢境・幻想郷" },
];

function resolveDreamPhase(caseNo: string): CasePhaseSpec {
  return DREAM_CASE_PHASES.find((item) => item.no === caseNo) ?? DREAM_CASE_PHASES[0];
}

function announceDreamCase(caseNo: string, operated = false) {
  if (typeof document === "undefined") return;
  const spec = resolveDreamPhase(caseNo);
  const root = document.documentElement;
  if (root?.dataset) {
    if (root.dataset.dreamCase !== spec.no) {
      root.dataset.dreamCase = spec.no;
    }
    if (operated) {
      if (root.dataset.dreamPhase !== spec.stagePhase) {
        root.dataset.dreamPhase = spec.stagePhase;
      }
      if (root.dataset.dreamMood !== spec.cinemaMood) {
        root.dataset.dreamMood = spec.cinemaMood;
      }
    }
  }
  if (typeof window !== "undefined" && typeof CustomEvent === "function") {
    window.dispatchEvent(
      new CustomEvent("dreamcasechange", {
        detail: {
          caseNo: spec.no,
          phase: spec.stagePhase,
          mood: spec.cinemaMood,
          operated,
        },
      }),
    );
  }
}

/** Interactive 3-layer chronology bridge linking Reality, Threshold (Velvet/Core) and Dreamscape across the current cases. */
export function DreamChronoBridge({
  chapter,
  bookmarkCase,
  onSelectCase,
}: {
  chapter: string | null;
  bookmarkCase?: string | null;
  onSelectCase?: (caseNo: string) => void;
}) {
  const id = useId();
  const [trackedChapter, setTrackedChapter] = useState<string | null>(chapter);
  const [selectedNo, setSelectedNo] = useState<string>(chapter ?? bookmarkCase ?? "0");
  const [axis, setAxis] = useState<DreamBridgeAxis>("all");

  if (chapter !== trackedChapter) {
    setTrackedChapter(chapter);
    if (chapter !== null && DREAM_CASE_PHASES.some((p) => p.no === chapter)) {
      setSelectedNo(chapter);
    }
  }

  useEffect(() => {
    announceDreamCase(selectedNo, false);
  }, [selectedNo]);

  useEffect(() => {
    const onExternalCase = (event: Event) => {
      const nextNo = (event as CustomEvent<{ caseNo?: string }>).detail?.caseNo;
      if (nextNo && DREAM_CASE_PHASES.some((p) => p.no === nextNo)) {
        setSelectedNo((current) => (current === nextNo ? current : nextNo));
      }
    };
    window.addEventListener("dreamcasechange", onExternalCase);
    return () => window.removeEventListener("dreamcasechange", onExternalCase);
  }, []);

  const choose = (caseNo: string) => {
    setTrackedChapter(caseNo);
    setSelectedNo(caseNo);
    announceDreamCase(caseNo, true);
    onSelectCase?.(caseNo);
  };

  const onNodeKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const last = DREAM_CASE_PHASES.length - 1;
    const next =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? (index + 1) % DREAM_CASE_PHASES.length
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? (index + last) % DREAM_CASE_PHASES.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    const targetNo = DREAM_CASE_PHASES[next].no;
    choose(targetNo);
    event.currentTarget.parentElement
      ?.querySelectorAll<HTMLButtonElement>("[role=tab]")
      [next]?.focus();
  };

  const phaseIndex = Math.max(
    0,
    DREAM_CASE_PHASES.findIndex((item) => item.no === selectedNo),
  );
  const phase = DREAM_CASE_PHASES[phaseIndex];
  const episode = DREAM_CASES[phaseIndex];
  const note = DREAM_CASE_NOTES.find((item) => item.no === phase.no);

  return (
    <section
      id="dream-chrono-bridge"
      tabIndex={-1}
      className="dream-chrono-bridge"
      aria-labelledby={`${id}-title`}
      data-case-phase={phase.no}
      data-stage-phase={phase.stagePhase}
      data-bridge-axis={axis}
      style={
        {
          "--bridge-accent": phase.accent,
          "--bridge-secondary": phase.secondary,
          "--bridge-progress": String(phaseIndex / (DREAM_CASE_PHASES.length - 1)),
        } as CSSProperties
      }
    >
      <header className="dream-chrono-bridge-head">
        <div className="dream-chrono-bridge-title-group">
          <p className="dream-chrono-bridge-kicker" lang="en">
            DREAM × REALITY CHRONOLOGY BRIDGE
          </p>
          <h3 id={`${id}-title`}>夢境×現実 時系列ブリッジ</h3>
        </div>
        <div className="dream-chrono-bridge-axes" role="group" aria-label="時系列の表示軸">
          {AXIS_FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={axis === item.id}
              onClick={() => setAxis(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      <div className="dream-chrono-bridge-rail-wrap">
        <span className="dream-chrono-bridge-track" aria-hidden="true">
          <i />
        </span>
        <div className="dream-chrono-bridge-nodes" role="tablist" aria-label="Case進行タイムライン">
          {DREAM_CASE_PHASES.map((item, index) => {
            const caseData = DREAM_CASES[index];
            const selected = item.no === phase.no;
            const hasBookmark = bookmarkCase === item.no;
            return (
              <button
                key={item.no}
                type="button"
                role="tab"
                id={`${id}-tab-${item.no}`}
                aria-selected={selected}
                aria-controls={`${id}-panel`}
                tabIndex={selected ? 0 : -1}
                data-case-node={item.no}
                onClick={() => choose(item.no)}
                onKeyDown={(event) => onNodeKeyDown(event, index)}
              >
                <span className="dream-chrono-node-no" lang="en">
                  CASE {item.no}
                </span>
                <strong className="dream-chrono-node-title">{caseData.title}</strong>
                {hasBookmark ? (
                  <em className="dream-chrono-node-mark" aria-label="しおり位置">
                    栞
                  </em>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      <div
        id={`${id}-panel`}
        role="tabpanel"
        aria-labelledby={`${id}-tab-${phase.no}`}
        className="dream-chrono-bridge-panel"
      >
        <div className="dream-chrono-bridge-banner">
          <span className="dream-chrono-bridge-code" lang="en">
            {phase.phaseCode}
          </span>
          <span className="dream-chrono-bridge-motif">{phase.motifLabel}</span>
          {note?.motto ? (
            <span className="dream-chrono-bridge-motto" lang="en">
              “{note.motto}”
            </span>
          ) : null}
        </div>

        <div className="dream-chrono-bridge-lanes">
          {(axis === "all" || axis === "reality") && (
            <article className="dream-chrono-lane is-reality">
              <header>
                <small lang="en">REALITY / ORIGIN</small>
                <span>現実・帰還軸</span>
              </header>
              <h4>{phase.reality.head}</h4>
              <p>{phase.reality.detail}</p>
              <a href={phase.reality.href}>
                <span>該当段落へ</span>
                <span aria-hidden="true">↗</span>
              </a>
            </article>
          )}

          {(axis === "all" || axis === "threshold") && (
            <article className="dream-chrono-lane is-threshold">
              <header>
                <small lang="en">THRESHOLD / VELVET &amp; CORE</small>
                <span>境界・心層軸</span>
              </header>
              <h4>{phase.threshold.head}</h4>
              <p>{phase.threshold.detail}</p>
              <a href={phase.threshold.href}>
                <span>境界の記録へ</span>
                <span aria-hidden="true">↗</span>
              </a>
            </article>
          )}

          {(axis === "all" || axis === "dreamscape") && (
            <article className="dream-chrono-lane is-dreamscape">
              <header>
                <small lang="en">DREAMSCAPE / GENSOKYO &amp; HQ</small>
                <span>夢境・戦線軸</span>
              </header>
              <h4>{phase.dreamscape.head}</h4>
              <p>{phase.dreamscape.detail}</p>
              <a href={phase.dreamscape.href}>
                <span>出来事の記録へ</span>
                <span aria-hidden="true">↗</span>
              </a>
            </article>
          )}
        </div>

        <footer className="dream-chrono-bridge-foot">
          <a className="dream-chrono-bridge-primary" href={`#dream-case-${episode.no}`}>
            <span>
              CASE {episode.no}「{episode.title}」本編を開く
            </span>
            <span aria-hidden="true">↗</span>
          </a>
          <div className="dream-chrono-bridge-links">
            <a href={`#dream-case-note-${episode.no}`}>章の言葉 ↗</a>
            <a href={`#dream-chronicle-case-${episode.no}`}>出来事一覧 ↗</a>
          </div>
          {phase.no === "5" ? (
            <p className="dream-chrono-bridge-status">
              記録途中 — 劇場版第二作『ディセプションワールド』へと連なる境界線
            </p>
          ) : null}
        </footer>
      </div>
    </section>
  );
}

/** A manually operated stage: no autoplay, scroll interception or unoperated network art. */
export function DreamChapterStage({
  chapter,
  onSelectCase,
}: {
  chapter: string | null;
  onSelectCase?: (caseNo: string) => void;
}) {
  const id = useId();
  const stageRef = useRef<HTMLElement | null>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const pendingAnchor = useRef<{ index: number; top: number } | null>(null);
  const inViewRef = useRef(false);
  const operatedRef = useRef(false);
  const [bambooReady, setBambooReady] = useState(false);
  const [selection, setSelection] = useState({
    chapter,
    index: Math.max(
      0,
      DREAM_CASES.findIndex((episode) => episode.no === chapter),
    ),
    direction: 1,
    turn: 0,
  });
  if (chapter !== selection.chapter) {
    const index = DREAM_CASES.findIndex((episode) => episode.no === chapter);
    setSelection({ ...selection, chapter, index: index < 0 ? selection.index : index, turn: 0 });
  }

  useEffect(() => {
    const element = stageRef.current;
    if (!element) return;
    const unlockIfReady = () => {
      if (inViewRef.current && operatedRef.current) {
        setBambooReady(true);
      }
    };
    const onExternalCase = (event: Event) => {
      const detail = (event as CustomEvent<{ operated?: boolean }>).detail;
      if (detail?.operated) {
        operatedRef.current = true;
        unlockIfReady();
      }
    };
    window.addEventListener("dreamcasechange", onExternalCase);

    if (typeof IntersectionObserver === "undefined") {
      inViewRef.current = true;
      unlockIfReady();
      return () => window.removeEventListener("dreamcasechange", onExternalCase);
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          inViewRef.current = true;
          unlockIfReady();
          observer.disconnect();
          break;
        }
      },
      { rootMargin: "240px 0px" },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
      window.removeEventListener("dreamcasechange", onExternalCase);
    };
  }, []);

  // The three chronology lanes above the stage reflow with the preview.
  // Keep the visible controls under the reader's hand through this commit.
  // External chapter changes and native Back have their own destinations.
  useLayoutEffect(() => {
    const anchor = pendingAnchor.current;
    pendingAnchor.current = null;
    const controls = controlsRef.current;
    if (!anchor || !controls || selection.index !== anchor.index) return;
    const delta = controls.getBoundingClientRect().top - anchor.top;
    if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: "instant" });
  }, [selection]);

  const episode = DREAM_CASES[selection.index];
  const phase = DREAM_CASE_PHASES[selection.index] ?? DREAM_CASE_PHASES[0];
  const note = DREAM_CASE_NOTES[selection.index];

  const select = (index: number) => {
    const next = Math.max(0, Math.min(DREAM_CASES.length - 1, index));
    const nextNo = DREAM_CASES[next]?.no ?? null;
    const box = controlsRef.current?.getBoundingClientRect();
    pendingAnchor.current =
      box && box.bottom > 0 && box.top < window.innerHeight && next !== selection.index
        ? { index: next, top: box.top }
        : null;
    operatedRef.current = true;
    setBambooReady(true);
    setSelection((current) =>
      current.index === next
        ? { ...current, chapter: nextNo ?? current.chapter }
        : {
            ...current,
            chapter: nextNo ?? current.chapter,
            index: next,
            direction: next > current.index ? 1 : -1,
            turn: current.turn + 1,
          },
    );
    if (nextNo) {
      announceDreamCase(nextNo, true);
      onSelectCase?.(nextNo);
    }
  };

  return (
    <section
      ref={stageRef}
      id="dream-chapter-stage"
      tabIndex={-1}
      aria-label="章の舞台"
      className="dream-chapter-stage"
      data-case={episode.no}
      data-stage-case={episode.no}
      data-stage-phase={phase.stagePhase}
      data-stage-mood={phase.cinemaMood}
      data-direction={selection.direction}
      data-operated={selection.turn > 0 ? "true" : "false"}
      data-bamboo-ready={bambooReady ? "true" : undefined}
    >
      <div
        className="dream-chapter-stage-scene"
        style={
          {
            "--stage-accent": phase.accent,
            "--stage-glow": phase.secondary,
            "--stage-emerald": phase.emerald,
            "--stage-moon": phase.moon,
          } as CSSProperties
        }
      >
        <div className="dream-chapter-stage-theatre" aria-hidden="true">
          <div className="dream-chapter-stage-corridor" key={selection.turn}>
            <span className="dream-chapter-stage-bamboo" />
            <span className="dream-chapter-stage-aurora" />
            <span className="dream-chapter-stage-eclipse" />
            <span className="dream-chapter-stage-moon">
              <i className="dream-chapter-stage-moon-fissure" />
            </span>
            <span className="dream-chapter-stage-resonance" />
            <span className="dream-chapter-stage-core" />
            <span className="dream-chapter-stage-thirdeye" />
            <span className="dream-chapter-stage-butterflies">
              <i />
              <i />
            </span>
            <span className="dream-chapter-stage-horizon" />
            <div className="dream-chapter-stage-wings">
              {DREAM_CASES.map((item, index) => (
                <span key={item.no} style={{ "--layer": index } as CSSProperties}>
                  <b>{item.no}</b>
                </span>
              ))}
            </div>
            <div className="dream-chapter-stage-door">
              <i />
              <i />
            </div>
            <span className="dream-chapter-stage-numeral">{episode.no}</span>
          </div>
          <span className="dream-chapter-stage-plinth" />
        </div>
        <div ref={controlsRef} className="dream-chapter-stage-controls">
          <div className="dream-chapter-stage-chapters" role="group" aria-label="舞台で章を選ぶ">
            {DREAM_CASES.map((item, index) => (
              <button
                key={item.no}
                type="button"
                aria-pressed={index === selection.index}
                aria-controls={`${id}-preview`}
                aria-label={`CASE ${item.no}「${item.title}」をプレビュー`}
                onClick={() => select(index)}
              >
                <span aria-hidden="true">{item.no}</span>
                <b>{item.title}</b>
              </button>
            ))}
          </div>
          <div className="dream-chapter-stage-console">
            <button
              type="button"
              onClick={() => select(selection.index - 1)}
              disabled={selection.index === 0}
              aria-label="前の章をプレビュー"
              aria-controls={`${id}-preview`}
            >
              ←
            </button>
            <label className="dream-chapter-stage-slider">
              <span className="dream-chapter-stage-range-label">章をめくる</span>
              <input
                id={`${id}-range`}
                type="range"
                min="0"
                max={DREAM_CASES.length - 1}
                step="1"
                value={selection.index}
                aria-valuetext={`CASE ${episode.no}「${episode.title}」`}
                aria-controls={`${id}-preview`}
                onChange={(event) => select(Number(event.target.value))}
              />
            </label>
            <button
              type="button"
              onClick={() => select(selection.index + 1)}
              disabled={selection.index === DREAM_CASES.length - 1}
              aria-label="次の章をプレビュー"
              aria-controls={`${id}-preview`}
            >
              →
            </button>
          </div>
        </div>
        <div className="dream-chapter-stage-sheet">
          <div className="dream-chapter-stage-copy" id={`${id}-preview`}>
            <p className="dream-chapter-stage-case">
              <span>CASE {episode.no}</span>
              {note?.motto ? <small lang="en">{note.motto}</small> : null}
            </p>
            <h3>{episode.title}</h3>
            <p className="dream-chapter-stage-lead">{episode.lead}</p>
            <a className="dream-chapter-stage-enter" href={`#dream-case-${episode.no}`}>
              この章を読む <span aria-hidden="true">↗</span>
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
