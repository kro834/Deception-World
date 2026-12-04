import { type CSSProperties, type KeyboardEvent, useId, useRef, useState } from "react";
import { GuardedLink } from "@/components/load-gate";
import { useWorldMode } from "@/components/world/use-world-mode";
import { SideMenuLayer, SideMenuTrigger } from "@/components/world/world-chrome";
import {
  EX_SAGA_COMPATIBLE_CORES,
  EX_SAGA_DRIVER_RELEASE,
  EX_SAGA_DRIVER_STATES,
  EX_SAGA_DRIVER_STATE_ORDER,
  EX_SAGA_EVALUATIONS,
  EX_SAGA_SYSTEM_CARD,
  type ExSagaDriverStateId,
} from "./ex-saga-driver-data";

type StageViewMode = "inspect" | "compare";

const NAV_SECTIONS = [
  ["top", "Overview"],
  ["states", "States"],
  ["evaluations", "Evaluations"],
  ["architecture", "Architecture"],
  ["system-card", "System Card"],
] as const;

export function ExSagaDriverPage() {
  useWorldMode();
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeStateId, setActiveStateId] = useState<ExSagaDriverStateId>("rexonance");
  const [stageMode, setStageMode] = useState<StageViewMode>("inspect");
  const [showHotspots, setShowHotspots] = useState(true);
  const [selectedHotspotIndex, setSelectedHotspotIndex] = useState(0);
  const [compareLeftId, setCompareLeftId] = useState<ExSagaDriverStateId>("base");
  const [compareRightId, setCompareRightId] = useState<ExSagaDriverStateId>("rexonance");
  const [splitPercent, setSplitPercent] = useState(52);

  const tabRefs = useRef<Record<ExSagaDriverStateId, HTMLButtonElement | null>>({
    base: null,
    "dual-ex": null,
    rexonance: null,
  });
  const baseId = useId();

  const activeState = EX_SAGA_DRIVER_STATES[activeStateId];
  const activeHotspot =
    activeState.hotspots[selectedHotspotIndex] ?? activeState.hotspots[0];
  const compareLeft = EX_SAGA_DRIVER_STATES[compareLeftId];
  const compareRight = EX_SAGA_DRIVER_STATES[compareRightId];

  const selectState = (nextId: ExSagaDriverStateId) => {
    setActiveStateId(nextId);
    setSelectedHotspotIndex(0);
  };

  const onStateTabKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    currentIndex: number,
  ) => {
    if (
      event.defaultPrevented ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    ) {
      return;
    }
    const total = EX_SAGA_DRIVER_STATE_ORDER.length;
    let nextIndex = -1;
    if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % total;
    else if (event.key === "ArrowLeft") nextIndex = (currentIndex - 1 + total) % total;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = total - 1;
    if (nextIndex < 0) return;
    event.preventDefault();
    const nextId = EX_SAGA_DRIVER_STATE_ORDER[nextIndex];
    selectState(nextId);
    tabRefs.current[nextId]?.focus();
  };

  return (
    <>
      <SideMenuLayer open={menuOpen} onOpenChange={setMenuOpen} />
      <div className="exd-shell" data-active-state={activeStateId}>
        <header className="exd-topbar">
          <div className="exd-topbar-inner">
            <GuardedLink
              to="/world"
              assets={[]}
              className="exd-brand"
              aria-label="Deception World メインサイトへ戻る"
            >
              <span className="exd-brand-mark" aria-hidden="true">
                DW
              </span>
              <span className="exd-brand-copy">
                <strong>DECEPTION WORLD</strong>
                <small>FABLE RESEARCH ARCHIVE · EX-SD11</small>
              </span>
            </GuardedLink>

            <nav className="exd-local-nav" aria-label="ページ内セクション">
              {NAV_SECTIONS.map(([hash, label]) => (
                <a key={hash} href={`#${hash}`}>
                  {label}
                </a>
              ))}
            </nav>

            <div className="exd-topbar-actions">
              <GuardedLink
                to="/transformation-lab"
                assets={[]}
                className="exd-lab-chip"
              >
                変身研究室
              </GuardedLink>
              <SideMenuTrigger open={menuOpen} onOpenChange={setMenuOpen} />
            </div>
          </div>
        </header>

        <main
          id="main"
          className="exd-main"
          tabIndex={-1}
          data-skip-native-target=""
        >
          {/* 00: Research Release Hero */}
          <section id="top" className="exd-section exd-hero">
            <div className="exd-container">
              <div className="exd-release-meta">
                <span className="exd-pill exd-pill-accent">
                  {EX_SAGA_DRIVER_RELEASE.eyebrow}
                </span>
                <span className="exd-mono-tag">
                  MODEL: {EX_SAGA_DRIVER_RELEASE.modelId}
                </span>
                <span className="exd-mono-tag">
                  {EX_SAGA_DRIVER_RELEASE.releaseTag}
                </span>
              </div>

              <h1 className="exd-hero-title">
                <span className="exd-hero-en">{EX_SAGA_DRIVER_RELEASE.title}</span>
                <span className="exd-hero-jp">{EX_SAGA_DRIVER_RELEASE.jpTitle}</span>
              </h1>

              <p className="exd-hero-lede">{EX_SAGA_DRIVER_RELEASE.lede}</p>

              <div className="exd-hero-cta-row">
                <a href="#states" className="exd-btn exd-btn-primary">
                  3段階ステート機構を検証する
                </a>
                <a href="#system-card" className="exd-btn exd-btn-ghost">
                  System Card を読む
                </a>
                <GuardedLink
                  to="/rexonance-saga"
                  assets={[]}
                  className="exd-btn exd-btn-ghost"
                >
                  レクソナンスサーガ特設 ↗
                </GuardedLink>
              </div>

              <dl className="exd-badge-strip" aria-label="モデル主要諸元">
                {EX_SAGA_DRIVER_RELEASE.metaBadges.map((badge) => (
                  <div key={badge.label} className="exd-badge-cell">
                    <dt>{badge.label}</dt>
                    <dd>{badge.value}</dd>
                  </div>
                ))}
              </dl>

              <div className="exd-essay-grid">
                <div className="exd-essay-kicker">
                  <span>EXECUTIVE SUMMARY</span>
                  <strong>増幅器から、自己共鳴する推論・執行基盤へ。</strong>
                </div>
                <div className="exd-essay-body">
                  {EX_SAGA_DRIVER_RELEASE.essayParagraphs.map((paragraph, idx) => (
                    <p key={idx}>{paragraph}</p>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* 01: Interactive 3-State Hardware Showcase */}
          <section
            id="states"
            className="exd-section exd-states-section"
            aria-labelledby={`${baseId}-states-heading`}
          >
            <div className="exd-container">
              <div className="exd-section-head">
                <p className="exd-kicker">01 // HARDWARE STATES &amp; CHAIN-OF-RESONANCE</p>
                <h2 id={`${baseId}-states-heading`}>
                  三段階コア装填ステートと《自己共鳴》トレース
                </h2>
                <p className="exd-section-desc">
                  同一光学軸で記録された3つのハードウェア状態を選択し、外装ドッキング・二極発光・内部の推論／境界検証ログを比較できます。
                </p>
              </div>

              <div className="exd-console-bar">
                <div
                  className="exd-state-tablist"
                  role="tablist"
                  aria-label="エクスサーガドライバーの装填状態"
                >
                  {EX_SAGA_DRIVER_STATE_ORDER.map((stateId, index) => {
                    const spec = EX_SAGA_DRIVER_STATES[stateId];
                    const selected = activeStateId === stateId && stageMode === "inspect";
                    return (
                      <button
                        key={stateId}
                        ref={(el) => {
                          tabRefs.current[stateId] = el;
                        }}
                        id={`${baseId}-tab-${stateId}`}
                        type="button"
                        role="tab"
                        aria-selected={activeStateId === stateId}
                        aria-controls={`${baseId}-panel-${stateId}`}
                        tabIndex={activeStateId === stateId ? 0 : -1}
                        className="exd-state-tab"
                        data-state={stateId}
                        data-active={selected || (stageMode === "compare" && activeStateId === stateId)}
                        onKeyDown={(event) => onStateTabKeyDown(event, index)}
                        onClick={() => {
                          selectState(stateId);
                          setStageMode("inspect");
                        }}
                      >
                        <span className="exd-tab-num">STATE {spec.stateNumber}</span>
                        <strong className="exd-tab-title">{spec.tabTitle}</strong>
                        <small className="exd-tab-sub">{spec.modelTag}</small>
                      </button>
                    );
                  })}
                </div>

                <div className="exd-mode-controls" role="group" aria-label="ステージ表示モード">
                  <button
                    type="button"
                    className="exd-chip-toggle"
                    aria-pressed={stageMode === "inspect"}
                    onClick={() => setStageMode("inspect")}
                  >
                    単体・ホットスポット解析
                  </button>
                  <button
                    type="button"
                    className="exd-chip-toggle"
                    aria-pressed={stageMode === "compare"}
                    onClick={() => setStageMode("compare")}
                  >
                    A/B スライダー比較
                  </button>
                  {stageMode === "inspect" && (
                    <button
                      type="button"
                      className="exd-chip-toggle"
                      aria-pressed={showHotspots}
                      onClick={() => setShowHotspots((prev) => !prev)}
                    >
                      マーカー {showHotspots ? "ON" : "OFF"}
                    </button>
                  )}
                </div>
              </div>

              <div
                id={`${baseId}-panel-${activeStateId}`}
                role="tabpanel"
                aria-labelledby={`${baseId}-tab-${activeStateId}`}
                className="exd-stage-card"
                data-ambient={activeStateId}
              >
                {stageMode === "inspect" ? (
                  <>
                    <div className="exd-stage-hud">
                      <span className="exd-hud-tag">{activeState.tierBadge}</span>
                      <span className="exd-hud-call">{activeState.systemCall}</span>
                      <span className="exd-hud-ambient">{activeState.ambientLabel}</span>
                    </div>

                    <figure className="exd-viewport">
                      <div className="exd-canvas-16x9">
                        {EX_SAGA_DRIVER_STATE_ORDER.map((stateId) => {
                          const item = EX_SAGA_DRIVER_STATES[stateId];
                          const isCurrent = stateId === activeStateId;
                          return (
                            <img
                              key={stateId}
                              src={item.imageSrc}
                              alt={isCurrent ? item.imageAlt : ""}
                              aria-hidden={!isCurrent}
                              width={1672}
                              height={941}
                              loading={stateId === "rexonance" ? "eager" : "lazy"}
                              decoding="async"
                              className="exd-stage-img"
                              data-visible={isCurrent}
                            />
                          );
                        })}

                        {showHotspots &&
                          activeState.hotspots.map((spot, idx) => {
                            const selected = idx === selectedHotspotIndex;
                            return (
                              <button
                                key={spot.id}
                                type="button"
                                className="exd-hotspot-pin"
                                data-polarity={spot.polarity}
                                aria-pressed={selected}
                                aria-label={`${spot.code}: ${spot.title}`}
                                style={
                                  {
                                    left: `${spot.xPercent}%`,
                                    top: `${spot.yPercent}%`,
                                  } as CSSProperties
                                }
                                onClick={() => setSelectedHotspotIndex(idx)}
                              >
                                <span>{spot.code}</span>
                              </button>
                            );
                          })}
                      </div>
                      <figcaption className="exd-figcaption">
                        {activeState.figureCaption}
                      </figcaption>
                    </figure>

                    {showHotspots && activeHotspot && (
                      <div
                        className="exd-hotspot-inspector"
                        data-polarity={activeHotspot.polarity}
                      >
                        <div className="exd-hotspot-selector">
                          {activeState.hotspots.map((spot, idx) => (
                            <button
                              key={spot.id}
                              type="button"
                              aria-pressed={idx === selectedHotspotIndex}
                              onClick={() => setSelectedHotspotIndex(idx)}
                            >
                              <span>{spot.code}</span>
                              <strong>{spot.title}</strong>
                            </button>
                          ))}
                        </div>
                        <div className="exd-hotspot-detail">
                          <div className="exd-hotspot-head">
                            <span className="exd-mono-tag">{activeHotspot.code}</span>
                            <h3>{activeHotspot.title}</h3>
                            <small>{activeHotspot.enSub}</small>
                          </div>
                          <p>{activeHotspot.description}</p>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="exd-compare-panel">
                    <div className="exd-compare-pickers">
                      <div className="exd-compare-group">
                        <span className="exd-mono-tag">LEFT LAYER (A)</span>
                        <div className="exd-mini-pills">
                          {EX_SAGA_DRIVER_STATE_ORDER.map((id) => (
                            <button
                              key={id}
                              type="button"
                              aria-pressed={compareLeftId === id}
                              onClick={() => setCompareLeftId(id)}
                            >
                              {EX_SAGA_DRIVER_STATES[id].stateNumber}{" "}
                              {EX_SAGA_DRIVER_STATES[id].tabTitle}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="exd-compare-group">
                        <span className="exd-mono-tag">RIGHT LAYER (B)</span>
                        <div className="exd-mini-pills">
                          {EX_SAGA_DRIVER_STATE_ORDER.map((id) => (
                            <button
                              key={id}
                              type="button"
                              aria-pressed={compareRightId === id}
                              onClick={() => setCompareRightId(id)}
                            >
                              {EX_SAGA_DRIVER_STATES[id].stateNumber}{" "}
                              {EX_SAGA_DRIVER_STATES[id].tabTitle}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div
                      className="exd-canvas-16x9 exd-split-stage"
                      style={{ "--exd-split": `${splitPercent}%` } as CSSProperties}
                    >
                      <img
                        src={compareRight.imageSrc}
                        alt={compareRight.imageAlt}
                        width={1672}
                        height={941}
                        decoding="async"
                        className="exd-split-img exd-split-right"
                      />
                      <img
                        src={compareLeft.imageSrc}
                        alt={compareLeft.imageAlt}
                        width={1672}
                        height={941}
                        decoding="async"
                        className="exd-split-img exd-split-left"
                      />
                      <div className="exd-split-divider" aria-hidden="true">
                        <span className="exd-split-handle">⇄</span>
                      </div>
                      <span className="exd-split-badge is-left">
                        A: {compareLeft.tabTitle}
                      </span>
                      <span className="exd-split-badge is-right">
                        B: {compareRight.tabTitle}
                      </span>
                    </div>

                    <label className="exd-split-slider-row">
                      <span className="exd-mono-tag">
                        SPLIT POSITION: {splitPercent}%
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={splitPercent}
                        aria-label="2つの装填状態の比較スライダー"
                        onChange={(e) => setSplitPercent(Number(e.target.value))}
                      />
                    </label>
                  </div>
                )}

                {/* State Copy + Specs + OpenAI o1-style Reasoning Trace */}
                <div className="exd-state-body">
                  <div className="exd-state-prose">
                    <div className="exd-state-prose-head">
                      <span className="exd-mono-tag">{activeState.modelTag}</span>
                      <h3>{activeState.tabTitle}</h3>
                      <p className="exd-state-en">{activeState.enTitle}</p>
                    </div>
                    <p>{activeState.summary}</p>
                    <p className="exd-state-subnote">{activeState.architectureNote}</p>

                    <dl className="exd-inline-specs">
                      <div>
                        <dt>COMPUTE</dt>
                        <dd>{activeState.computeSpec}</dd>
                      </div>
                      <div>
                        <dt>ACCELERATOR</dt>
                        <dd>{activeState.accelerator}</dd>
                      </div>
                      <div>
                        <dt>OS / CALL</dt>
                        <dd>
                          {activeState.osLabel} · {activeState.systemCall}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="exd-metrics-grid">
                    {activeState.metrics.map((metric) => (
                      <article key={metric.label} className="exd-metric-card">
                        <span className="exd-metric-label">{metric.label}</span>
                        <div className="exd-metric-value-row">
                          <strong>{metric.value}</strong>
                          <span className="exd-metric-unit">{metric.unit}</span>
                        </div>
                        <span className="exd-metric-delta">{metric.delta}</span>
                        <p>{metric.note}</p>
                      </article>
                    ))}
                  </div>

                  <details className="exd-trace-box" open>
                    <summary className="exd-trace-summary">
                      <span className="exd-trace-dot" aria-hidden="true" />
                      <strong>{activeState.traceHeader}</strong>
                      <span className="exd-trace-meta">{activeState.traceDuration}</span>
                    </summary>
                    <div className="exd-trace-content">
                      <p className="exd-trace-scenario">{activeState.traceScenario}</p>
                      <ol className="exd-trace-list">
                        {activeState.traceSteps.map((step) => (
                          <li
                            key={`${activeState.id}-${step.elapsed}`}
                            className="exd-trace-step"
                            data-channel={step.channel}
                          >
                            <div className="exd-trace-step-head">
                              <span className="exd-trace-time">{step.elapsed}</span>
                              <span className="exd-trace-channel">{step.channel}</span>
                              <strong>{step.summary}</strong>
                            </div>
                            <p>{step.detail}</p>
                          </li>
                        ))}
                      </ol>
                    </div>
                  </details>
                </div>
              </div>
            </div>
          </section>

          {/* 02: Evaluations */}
          <section
            id="evaluations"
            className="exd-section"
            aria-labelledby={`${baseId}-evals-heading`}
          >
            <div className="exd-container">
              <div className="exd-section-head">
                <p className="exd-kicker">02 // EVALUATIONS &amp; GENERATIONAL BENCHMARKS</p>
                <h2 id={`${baseId}-evals-heading`}>
                  世代間ベンチマーク比較（Gen-03 対 EX-SD11 三形態）
                </h2>
                <p className="exd-section-desc">
                  フェイブル研究室の隔離仮想環境における10,000試行評価。旧第3世代『サーガドライバー』と比較し、EX-SD11は出力と封じ込め安全性を同時に引き上げています。
                </p>
              </div>

              <div className="exd-legend-bar" aria-label="グラフ凡例">
                <span>
                  <i className="is-gen3" aria-hidden="true" /> Gen-03 旧サーガドライバー
                </span>
                <span>
                  <i className="is-base" aria-hidden="true" /> State 01: 素の展開状態
                </span>
                <span>
                  <i className="is-dual" aria-hidden="true" /> State 02: デュアルエクスコア装填
                </span>
                <span>
                  <i className="is-rex" aria-hidden="true" /> State 03: デュアルエクス＆レクソナンスコア
                </span>
              </div>

              <div className="exd-eval-grid">
                {EX_SAGA_EVALUATIONS.map((task) => (
                  <article key={task.id} className="exd-eval-card">
                    <header className="exd-eval-head">
                      <span className="exd-mono-tag">{task.code}</span>
                      <h3>{task.title}</h3>
                      <small>{task.unitLabel}</small>
                    </header>
                    <p className="exd-eval-desc">{task.methodology}</p>

                    <div className="exd-bars">
                      {[
                        ["Gen-03 旧型", task.scores.gen3, "gen3"],
                        ["01 素の展開", task.scores.base, "base"],
                        ["02 デュアルエクス", task.scores.dualEx, "dual"],
                        ["03 レクソナンス", task.scores.rexonance, "rex"],
                      ].map(([label, score, series]) => {
                        const s = score as { pct: number; label: string };
                        return (
                          <div key={String(series)} className="exd-bar-row">
                            <span className="exd-bar-name">{label}</span>
                            <div className="exd-bar-track" aria-hidden="true">
                              <div
                                className={`exd-bar-fill is-${series}`}
                                style={{ width: `${s.pct}%` }}
                              />
                            </div>
                            <strong className="exd-bar-val">{s.label}</strong>
                          </div>
                        );
                      })}
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>

          {/* 03: Architecture & Core Compatibility Matrix */}
          <section
            id="architecture"
            className="exd-section"
            aria-labelledby={`${baseId}-arch-heading`}
          >
            <div className="exd-container">
              <div className="exd-section-head">
                <p className="exd-kicker">03 // DUAL-HEMISPHERE ARCHITECTURE &amp; CORE MATRIX</p>
                <h2 id={`${baseId}-arch-heading`}>
                  KHAOS × KOSMOS 二半球パイプラインと全8系統コア互換表
                </h2>
                <p className="exd-section-desc">
                  『i-2』位相折り畳み回路上で分離された生成極（左・マゼンタ）と検証極（右・シアン）が中央特異点で合流し、全派生サーガおよび外部ルーレット／改修筐体へと拡張されます。
                </p>
              </div>

              <div className="exd-pipeline" aria-label="自己共鳴演算パイプライン図">
                <div className="exd-pipe-node is-khaos">
                  <span className="exd-mono-tag">LEFT HEMISPHERE · MAGENTA</span>
                  <h3>KHAOS DeuX</h3>
                  <strong>50,000〜YOPS / ∞Core</strong>
                  <p>
                    『二角形構造』の隔離仮想閉路内で『終焉』干渉の《可能態》候補を超並列生成。実空間へのエネルギー漏出は 0.00 J。
                  </p>
                </div>

                <div className="exd-pipe-node is-center">
                  <span className="exd-mono-tag">SINGULARITY · SA-GA OS 5.5</span>
                  <h3>月城悠真《自己共鳴》決裁</h3>
                  <strong>『P14』位相調停 ＋ リベレーター承認</strong>
                  <p>
                    人間としての19年の記憶と第五の“犬”の権能を統合した悠真自身の意思が、検証済み候補から唯一の《現実態》を選択・確定。
                  </p>
                </div>

                <div className="exd-pipe-node is-kosmos">
                  <span className="exd-mono-tag">RIGHT HEMISPHERE · CYAN</span>
                  <h3>KOSMOS DeuX</h3>
                  <strong>9,000TOPS / 300Core</strong>
                  <p>
                    肉体負荷・ナノ装甲整合・人格固定点・周辺空間の境界証明を独立300コアで実施し、巻き込みを生む候補を即時棄却。
                  </p>
                </div>
              </div>

              <div className="exd-core-grid">
                {EX_SAGA_COMPATIBLE_CORES.map((core) => (
                  <article
                    key={core.id}
                    className="exd-core-card"
                    data-tone={core.tone}
                  >
                    <div className="exd-core-top">
                      <span className="exd-mono-tag">{core.code}</span>
                      <span className="exd-core-topology">{core.topologyLabel}</span>
                    </div>
                    <h3>{core.coreName}</h3>
                    <p className="exd-core-rider">
                      <strong>{core.riderForm}</strong>
                      <span>（装着者：{core.user}）</span>
                    </p>
                    <p className="exd-core-summary">{core.summary}</p>
                    <dl className="exd-core-meta">
                      <div>
                        <dt>演算・出力</dt>
                        <dd>{core.computeSpec}</dd>
                      </div>
                      <div>
                        <dt>制御基盤</dt>
                        <dd>{core.osAndUnit}</dd>
                      </div>
                      <div>
                        <dt>起動プロトコル</dt>
                        <dd>{core.callSignature}</dd>
                      </div>
                    </dl>
                    <GuardedLink
                      to={core.href}
                      assets={[]}
                      className="exd-core-link"
                    >
                      <span>{core.linkLabel}</span>
                      <i aria-hidden="true">↗</i>
                    </GuardedLink>
                  </article>
                ))}
              </div>
            </div>
          </section>

          {/* 04: System Card & Safety */}
          <section
            id="system-card"
            className="exd-section exd-system-card-section"
            aria-labelledby={`${baseId}-syscard-heading`}
          >
            <div className="exd-container">
              <div className="exd-section-head">
                <p className="exd-kicker">
                  04 // SYSTEM CARD · {EX_SAGA_SYSTEM_CARD.docId}
                </p>
                <h2 id={`${baseId}-syscard-heading`}>
                  {EX_SAGA_SYSTEM_CARD.title}
                </h2>
                <p className="exd-section-desc">
                  {EX_SAGA_SYSTEM_CARD.subtitle}
                </p>
              </div>

              <div className="exd-table-wrap">
                <table className="exd-table">
                  <thead>
                    <tr>
                      <th scope="col">評価領域</th>
                      <th scope="col">対象リスクベクトル</th>
                      <th scope="col">緩和前</th>
                      <th scope="col">緩和後</th>
                      <th scope="col">実装された安全機構</th>
                    </tr>
                  </thead>
                  <tbody>
                    {EX_SAGA_SYSTEM_CARD.preparednessRows.map((row) => (
                      <tr key={row.domain}>
                        <th scope="row">{row.domain}</th>
                        <td>{row.threatVector}</td>
                        <td>
                          <span
                            className="exd-risk-pill"
                            data-risk={row.preMitigation}
                          >
                            {row.preMitigation}
                          </span>
                        </td>
                        <td>
                          <span
                            className="exd-risk-pill"
                            data-risk={row.postMitigation}
                          >
                            {row.postMitigation}
                          </span>
                        </td>
                        <td>{row.safeguard}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="exd-safety-columns">
                <div className="exd-safety-panel">
                  <span className="exd-mono-tag">RED-TEAMING VERIFICATION</span>
                  <h3>極限境界レッドチーミング記録</h3>
                  <div className="exd-redteam-list">
                    {EX_SAGA_SYSTEM_CARD.redTeamCases.map((item) => (
                      <article key={item.code} className="exd-redteam-item">
                        <div className="exd-redteam-head">
                          <span className="exd-mono-tag">{item.code}</span>
                          <span className="exd-pass-badge">{item.badge}</span>
                        </div>
                        <h4>{item.title}</h4>
                        <p className="exd-redteam-cond">条件：{item.condition}</p>
                        <p>{item.result}</p>
                      </article>
                    ))}
                  </div>
                </div>

                <div className="exd-safety-panel">
                  <span className="exd-mono-tag">LIBERATOR INTERLOCK</span>
                  <h3>リベレーター三段階物理承認規約</h3>
                  <ol className="exd-step-list">
                    {EX_SAGA_SYSTEM_CARD.liberatorSteps.map((step) => (
                      <li key={step.stepCode}>
                        <span className="exd-mono-tag">{step.stepCode}</span>
                        <h4>{step.title}</h4>
                        <p className="exd-step-input">操作：{step.input}</p>
                        <p>{step.guarantee}</p>
                      </li>
                    ))}
                  </ol>

                  <div className="exd-limitations">
                    <h4>既知の運用制約（Known Limitations）</h4>
                    <ul>
                      {EX_SAGA_SYSTEM_CARD.limitations.map((line, idx) => (
                        <li key={idx}>{line}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>

              <footer className="exd-footer">
                <div>
                  <span className="exd-mono-tag">
                    DECEPTION WORLD · HARDWARE RESEARCH ARCHIVE
                  </span>
                  <p>
                    EX-SD11 エクスサーガドライバー機構記録（Fable Dream Labs / REALMS Technical Archive）
                  </p>
                </div>
                <div className="exd-footer-links">
                  <GuardedLink to="/transformation-lab" assets={[]}>
                    変身・フォーム研究室
                  </GuardedLink>
                  <GuardedLink to="/form-archive" assets={[]}>
                    フォームアーカイブ
                  </GuardedLink>
                  <GuardedLink to="/world" hash="top" assets={[]}>
                    メインサイトへ戻る ←
                  </GuardedLink>
                </div>
              </footer>
            </div>
          </section>
        </main>
      </div>
    </>
  );
}
