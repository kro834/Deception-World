import { Fragment, type CSSProperties, type KeyboardEvent, type RefObject, type SyntheticEvent, useEffect, useId, useRef, useState } from "react";
import { GuardedLink } from "@/components/load-gate";
import { PlateSheet } from "@/components/peak/plate-sheet";
import { imageRetrySource, useImageRecovery, watchImageRecovery } from "@/lib/image-recovery";
import { watchRemovedImages } from "@/lib/release-pending-images.js";
import { useWorldMode } from "@/components/world/use-world-mode";
import { UiVectorIcon } from "@/components/world/ui-vector-icon";
import { SideMenuLayer, SideMenuTrigger } from "@/components/world/world-chrome";
import {
  EX_SAGA_COMPATIBLE_CORES,
  EX_SAGA_CONTEXT_RETENTION,
  EX_SAGA_DRIVER_HERO_IMAGE,
  EX_SAGA_DRIVER_RELEASE,
  EX_SAGA_DRIVER_STATES,
  EX_SAGA_DRIVER_STATE_ORDER,
  EX_SAGA_EFFORT_TIERS,
  EX_SAGA_EVALUATIONS,
  EX_SAGA_RESEARCH_QUOTES,
  EX_SAGA_SYSTEM_CARD,
  type ExSagaDriverStateId,
  type ExSagaEffortLevel,
} from "./ex-saga-driver-data";
import {
  EX_SAGA_DRIVER_HERO_SIZES,
  EX_SAGA_DRIVER_HERO_SRCSET,
  EX_SAGA_DRIVER_PHONE,
} from "./ex-saga-driver-meta";

type StageViewMode = "inspect" | "compare";

// An image can finish before hydration or after a retry. Keep its own
// preview visible until the matching full-size plate is available.
function syncPlate(image: HTMLImageElement | null) {
  image?.toggleAttribute("data-exd-pending", !image.complete || !image.naturalWidth);
}

function onPlateChange(event: SyntheticEvent<HTMLImageElement>) {
  syncPlate(event.currentTarget);
}

// The crossfade keeps a plate mounted. If its one automatic retry failed,
// React still sees an unchanged src prop when the reader picks it again.
// Only that explicit selection starts a new attempt at the original URL.
function reselectPlate(
  stage: HTMLElement | null,
  id: ExSagaDriverStateId,
  side?: "left" | "right",
) {
  const selector = side
    ? `.exd-split-img.is-${side}`
    : `.exd-stage-plate[data-exd-plate="${id}"] .exd-stage-img`;
  const image = stage?.querySelector<HTMLImageElement>(selector);
  if (!image?.complete || image.naturalWidth > 0) return;
  const src = EX_SAGA_DRIVER_STATES[id].imageSrc;
  if (image.getAttribute("src") === imageRetrySource(src, 1)) image.setAttribute("src", src);
}

const plateProps = {
  width: 1672,
  height: 941,
  decoding: "async",
  ref: syncPlate,
  onLoad: onPlateChange,
  onError: onPlateChange,
} as const;

interface SpiralParticle {
  readonly cx: string;
  readonly cy: string;
  readonly r: string;
  readonly opacity: string;
  readonly tone: string;
}

/** The release's emblem: one deterministic phyllotaxis spiral, printed in ink
 * on the first sheet of paper (static, the same on the server). */
const ASTRA_EMBLEM_PARTICLES: readonly SpiralParticle[] = (() => {
  const items: SpiralParticle[] = [];
  const total = 340;
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  for (let i = 0; i < total; i += 1) {
    const t = i / total;
    const baseRadius = 10 + Math.pow(t, 0.8) * 98;
    const theta = i * goldenAngle + Math.sin(t * Math.PI * 2.5) * 0.26;
    const spiralArm = Math.cos(theta * 2 - t * 8.4);

    const radius = baseRadius + spiralArm * 3.2 * t;
    const x = 120 + Math.cos(theta) * radius;
    const y = 120 + Math.sin(theta) * radius;

    const fade = Math.pow(1 - t, 1.3);
    const armBoost = 0.54 + 0.46 * ((spiralArm + 1) * 0.5);
    const opacity = Math.min(1, 0.34 + fade * armBoost * 0.8);
    const dotR = 0.8 + (1 - t) * 1.15 + (spiralArm > 0.55 ? 0.35 : 0);

    items.push({
      cx: x.toFixed(2),
      cy: y.toFixed(2),
      r: dotR.toFixed(2),
      opacity: opacity.toFixed(3),
      tone: i % 7 === 0 ? "var(--exd-bronze)" : i % 5 === 0 ? "var(--exd-accent)" : "currentColor",
    });
  }
  return items;
})();

const NAV_SECTIONS = [
  ["top", "Overview"],
  ["states", "States"],
  ["evaluations", "Evaluations"],
  ["architecture", "Architecture"],
  ["system-card", "Safety"],
] as const;

function HeadingPhrases({ phrases }: { phrases: readonly string[] }) {
  return phrases.map((phrase) => {
    const text = phrase.trimEnd();
    return (
      <Fragment key={phrase}>
        <span className="exd-heading-phrase">{text}</span>
        {phrase.slice(text.length)}
      </Fragment>
    );
  });
}

function ExSagaAstraEmblem() {
  return (
    <svg
      viewBox="0 0 240 240"
      width={240}
      height={240}
      aria-hidden="true"
      className="exd-emblem-svg"
    >
      <circle
        cx="120"
        cy="120"
        r="112"
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.2"
        strokeWidth="0.6"
      />
      {ASTRA_EMBLEM_PARTICLES.map((p, idx) => (
        <circle
          key={idx}
          cx={p.cx}
          cy={p.cy}
          r={p.r}
          fill={p.tone}
          fillOpacity={p.opacity}
        />
      ))}
      <circle cx="120" cy="120" r="2.4" fill="currentColor" />
    </svg>
  );
}

/* The third state's picture, on a phone in a lighter size. The box ends just
   under the belt, only empty floor is cut. */
function OpeningPlate({
  imageRef,
  src,
}: {
  imageRef: RefObject<HTMLImageElement | null>;
  src: string;
}) {
  return (
    <div className="exd-hero-plate" aria-hidden="true">
      <img
        ref={imageRef}
        src={src}
        srcSet={src === EX_SAGA_DRIVER_HERO_IMAGE ? EX_SAGA_DRIVER_HERO_SRCSET : undefined}
        sizes={EX_SAGA_DRIVER_HERO_SIZES}
        width={1672}
        height={941}
        alt=""
        decoding="sync"
        fetchPriority="high"
        draggable={false}
      />
    </div>
  );
}

export function ExSagaDriverPage() {
  useWorldMode();
  const [menuOpen, setMenuOpen] = useState(false);
  const [heroImage, setHeroImage] = useState<string>(EX_SAGA_DRIVER_HERO_IMAGE);
  const [activeStateId, setActiveStateId] = useState<ExSagaDriverStateId>("rexonance");
  const [inspected, setInspected] = useState<ExSagaDriverStateId[]>(["rexonance"]);
  const [stageMode, setStageMode] = useState<StageViewMode>("inspect");
  const [showHotspots, setShowHotspots] = useState(false);
  const [selectedHotspotIndex, setSelectedHotspotIndex] = useState(0);
  const [compareLeftId, setCompareLeftId] = useState<ExSagaDriverStateId>("base");
  const [compareRightId, setCompareRightId] = useState<ExSagaDriverStateId>("rexonance");
  const [splitPercent, setSplitPercent] = useState(50);
  const [activeEvalId, setActiveEvalId] = useState<string>(EX_SAGA_EVALUATIONS[0].id);
  const [activeEffort, setActiveEffort] = useState<ExSagaEffortLevel>("max");

  const stateTabRefs = useRef<Record<ExSagaDriverStateId, HTMLButtonElement | null>>({
    base: null,
    "dual-ex": null,
    rexonance: null,
  });
  const evalTabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const baseId = useId();
  const statePanelId = `${baseId}-panel`;
  const evalPanelId = `${baseId}-eval-panel`;

  const activeState = EX_SAGA_DRIVER_STATES[activeStateId];
  const stageRef = useRef<HTMLDivElement>(null);
  useEffect(() => watchRemovedImages(stageRef.current), []);
  // The opening and the third state are one file, and the opening asks for it.
  // The stage's copy is lazy until the answer is known, then comes from
  // memory. After a failure it begins at the retry address, so one visit never
  // asks twice for an address that has just failed. On a phone the opening is
  // a lighter file of its own: it recovers by itself, and the stage's copy
  // comes when the reader is near.
  const openingRef = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const box = openingRef.current?.parentElement;
    if (box && window.matchMedia(EX_SAGA_DRIVER_PHONE).matches)
      return watchImageRecovery(box, "img", window);
    let live = true;
    const settle = (failed: boolean) => {
      const plate = live
        ? stageRef.current?.querySelector<HTMLImageElement>(
            `.exd-stage-img[src="${EX_SAGA_DRIVER_HERO_IMAGE}"]`,
          )
        : null;
      if (!plate) return;
      if (failed && !plate.naturalWidth)
        plate.setAttribute("src", imageRetrySource(EX_SAGA_DRIVER_HERO_IMAGE, 1));
      plate.loading = "eager";
    };
    // decode() also answers for a picture that ended before hydration.
    const answer = openingRef.current?.decode?.();
    if (answer) answer.then(() => settle(false), () => settle(true));
    else settle(false);
    return () => {
      live = false;
    };
  }, []);
  // Keep previously inspected images for the crossfade. Only the selected
  // original and the two live comparison plates are eligible for retry.
  useImageRecovery(
    stageRef,
    stageMode === "inspect" ? `.exd-stage-img[src="${activeState.imageSrc}"]` : ".exd-split-img",
  );
  const activeHotspot =
    activeState.hotspots[selectedHotspotIndex] ?? activeState.hotspots[0];
  const compareLeft = EX_SAGA_DRIVER_STATES[compareLeftId];
  const compareRight = EX_SAGA_DRIVER_STATES[compareRightId];
  const activeEval =
    EX_SAGA_EVALUATIONS.find((item) => item.id === activeEvalId) ??
    EX_SAGA_EVALUATIONS[0];
  const activeEffortSpec =
    EX_SAGA_EFFORT_TIERS.find((tier) => tier.level === activeEffort) ??
    EX_SAGA_EFFORT_TIERS[4];

  const selectState = (nextId: ExSagaDriverStateId) => {
    reselectPlate(stageRef.current, nextId);
    setInspected((ids) => ids.includes(nextId) ? ids : [...ids, nextId]);
    setActiveStateId(nextId);
    setSelectedHotspotIndex(0);
  };

  // The opening shows the third state's file. If that file only came on its
  // automatic retry, an opening without its picture takes the address that
  // answered.
  const onHeroPlateLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    onPlateChange(event);
    const { src } = event.currentTarget;
    if (src.includes("retry=") && !openingRef.current?.naturalWidth) setHeroImage(src);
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
    setStageMode("inspect");
    stateTabRefs.current[nextId]?.focus();
  };

  const onEvalTabKeyDown = (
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
    const total = EX_SAGA_EVALUATIONS.length;
    let nextIndex = -1;
    if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % total;
    else if (event.key === "ArrowLeft") nextIndex = (currentIndex - 1 + total) % total;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = total - 1;
    if (nextIndex < 0) return;
    event.preventDefault();
    const nextEval = EX_SAGA_EVALUATIONS[nextIndex];
    setActiveEvalId(nextEval.id);
    evalTabRefs.current[nextIndex]?.focus();
  };

  const evalRows = [
    {
      key: "rexonance",
      name: "EX-SD11 · Rexonance",
      sub: activeEval.scores.rexonance.note,
      pct: activeEval.scores.rexonance.pct,
      label: activeEval.scores.rexonance.label,
      variant: "primary" as const,
    },
    {
      key: "dualEx",
      name: "EX-SD11 · Dual Ex-Core",
      sub: activeEval.scores.dualEx.note,
      pct: activeEval.scores.dualEx.pct,
      label: activeEval.scores.dualEx.label,
      variant: "secondary" as const,
    },
    {
      key: "base",
      name: "EX-SD11 · Base Chassis",
      sub: activeEval.scores.base.note,
      pct: activeEval.scores.base.pct,
      label: activeEval.scores.base.label,
      variant: "muted" as const,
    },
    {
      key: "gen3",
      name: "3rd-Gen Saga Driver",
      sub: activeEval.scores.gen3.note,
      pct: activeEval.scores.gen3.pct,
      label: activeEval.scores.gen3.label,
      variant: "legacy" as const,
    },
  ];

  const evalMaxScale = activeEval.lowerIsBetter ? 50 : 100;

  return (
    <>
      <SideMenuLayer open={menuOpen} onOpenChange={setMenuOpen} />
      <div className="exd-page" data-active-state={activeStateId}>
        <PlateSheet />
        <header className="exd-topbar">
          <GuardedLink
            to="/world"
            assets={[]}
            className="exd-brand-link"
            aria-label="Deception World メインサイトへ戻る"
          >
            <span className="exd-brand-word">DECEPTION WORLD</span>
            <span className="exd-brand-sep" aria-hidden="true" />
            <span className="exd-brand-model">{EX_SAGA_DRIVER_RELEASE.modelId}</span>
          </GuardedLink>

          <nav className="exd-nav" aria-label="ページ内セクション">
            {NAV_SECTIONS.map(([hash, label]) => (
              <a key={hash} href={`#${hash}`} className="exd-nav-link">
                {label}
              </a>
            ))}
          </nav>

          <div className="exd-topbar-right">
            <GuardedLink
              to="/transformation-lab"
              assets={[]}
              className="exd-quiet-link"
            >
              Transformation Lab
            </GuardedLink>
            <SideMenuTrigger open={menuOpen} onOpenChange={setMenuOpen} />
          </div>
        </header>

        <main
          id="main"
          className="exd-main"
          tabIndex={-1}
          data-skip-native-target=""
        >
          {/* ================================================================
              01. HERO & EDITORIAL ESSAY (#top)
             ================================================================ */}
          <section id="top" className="exd-hero">
            <div className="exd-door">
              <h1 className="exd-hero-title">
                <HeadingPhrases phrases={EX_SAGA_DRIVER_RELEASE.title} />
              </h1>
              <OpeningPlate imageRef={openingRef} src={heroImage} />
              <p className="exd-hero-subtitle">
                <HeadingPhrases phrases={EX_SAGA_DRIVER_RELEASE.jpTitle} />
              </p>
              <p className="exd-hero-lede">{EX_SAGA_DRIVER_RELEASE.lede}</p>

              <div className="exd-hero-actions">
                <a href="#states" className="exd-btn exd-btn-primary pk-primary">
                  実機3形態を見る
                  <UiVectorIcon kind="arrow-right" className="pk-arrow" />
                </a>
                <a href="#system-card" className="exd-btn pk-text">
                  System Card
                </a>
                <GuardedLink to="/rexonance-saga" assets={[]} className="exd-btn pk-text">
                  Rexonance Saga ↗
                </GuardedLink>
              </div>

              <p className="exd-release-line">
                <span>{EX_SAGA_DRIVER_RELEASE.dateLabel}</span>
                <span className="exd-dot exd-release-divider" aria-hidden="true">
                  ·
                </span>
                <span className="exd-release-model">
                  <span>{EX_SAGA_DRIVER_RELEASE.eyebrow}</span>
                  <span className="exd-dot" aria-hidden="true">
                    ·
                  </span>
                  <span>{EX_SAGA_DRIVER_RELEASE.modelId}</span>
                </span>
              </p>
            </div>

            <div className="exd-paper" data-ground="paper">
              <div className="exd-prologue">
                <div className="exd-lockup-row" aria-hidden="true">
                  <span className="exd-lockup-word is-left">
                    {EX_SAGA_DRIVER_RELEASE.splitLeft}
                  </span>
                  <ExSagaAstraEmblem />
                  <span className="exd-lockup-word is-right">
                    {EX_SAGA_DRIVER_RELEASE.splitRight}
                  </span>
                </div>

                <div className="exd-prologue-text">
                  <div className="exd-update-ledger" aria-label="リリース更新情報">
                    {EX_SAGA_DRIVER_RELEASE.updates.map((u) => (
                      <p key={u.date} className="exd-update-row">
                        <span className="exd-update-date">{u.date}</span>
                        <span className="exd-update-text">{u.text}</span>
                      </p>
                    ))}
                  </div>

                  <div className="exd-prose exd-intro-essay">
                    {EX_SAGA_DRIVER_RELEASE.essayParagraphs.map((paragraph, idx) => (
                      <p key={idx}>{paragraph}</p>
                    ))}
                  </div>
                </div>

                <dl className="exd-meta-ledger" aria-label="モデル基礎仕様">
                  {EX_SAGA_DRIVER_RELEASE.metaBadges.map((item) => (
                    <div key={item.label} className="exd-meta-row">
                      <dt>{item.label}</dt>
                      <dd>{item.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>
          </section>

          {/* ================================================================
              02. THREE-STATE HARDWARE MONOGRAPH STAGE (#states)
             ================================================================ */}
          <section
            id="states"
            className="exd-section exd-night"
            aria-labelledby={`${baseId}-states-heading`}
          >
            <div className="exd-spread">
              <span className="exd-kicker">Hardware States</span>
              <h2 id={`${baseId}-states-heading`} className="exd-h2">
                <span className="exd-heading-phrase">三段階の機構遷移と</span>
                <span className="exd-heading-phrase">《自己共鳴》の成立</span>
              </h2>
              <p className="exd-section-lead">
                同一光学軸で撮影・記録された3つの装填形態です。余分な装飾を排した実機プロポーションの変遷とともに、内部で進行するミリ秒未満の二半球合議を確認できます。
              </p>
            </div>

            <div ref={stageRef} className="exd-stage" data-ambient={activeStateId}>
              <div className="exd-stage-toolbar">
                <div
                  className="exd-pill-group"
                  role="tablist"
                  aria-label="エクスサーガドライバーの装填状態"
                >
                  {EX_SAGA_DRIVER_STATE_ORDER.map((stateId, index) => {
                    const spec = EX_SAGA_DRIVER_STATES[stateId];
                    const isSelected = activeStateId === stateId;
                    return (
                      <button
                        key={stateId}
                        ref={(el) => {
                          stateTabRefs.current[stateId] = el;
                        }}
                        id={`${baseId}-tab-${stateId}`}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        aria-controls={statePanelId}
                        tabIndex={isSelected ? 0 : -1}
                        className="exd-pill"
                        onKeyDown={(e) => onStateTabKeyDown(e, index)}
                        onClick={() => {
                          selectState(stateId);
                          setStageMode("inspect");
                        }}
                      >
                        {spec.tabTitle}
                      </button>
                    );
                  })}
                </div>

                <div className="exd-stage-tools" role="group" aria-label="表示切替">
                  <button
                    type="button"
                    className="exd-tool-btn"
                    aria-pressed={stageMode === "inspect"}
                    onClick={() => setStageMode("inspect")}
                  >
                    Inspect
                  </button>
                  <button
                    type="button"
                    className="exd-tool-btn"
                    aria-pressed={stageMode === "compare"}
                    onClick={() => setStageMode("compare")}
                  >
                    Compare
                  </button>
                  {stageMode === "inspect" && (
                    <button
                      type="button"
                      className="exd-tool-btn"
                      aria-pressed={showHotspots}
                      onClick={() => setShowHotspots((v) => !v)}
                    >
                      Notes {showHotspots ? "On" : "Off"}
                    </button>
                  )}
                </div>
              </div>

              <div
                id={statePanelId}
                role="tabpanel"
                aria-labelledby={`${baseId}-tab-${activeStateId}`}
              >
                {stageMode === "inspect" ? (
                  <figure className="exd-figure-frame">
                    <div className="exd-canvas-16x9">
                      {EX_SAGA_DRIVER_STATE_ORDER.map((stateId) => {
                        const item = EX_SAGA_DRIVER_STATES[stateId];
                        const isCurrent = stateId === activeStateId;
                        return (
                          <div
                            key={stateId}
                            className="exd-stage-plate"
                            data-exd-plate={stateId}
                            data-visible={isCurrent}
                          >
                            {inspected.includes(stateId) && (
                              <img
                                {...plateProps}
                                onLoad={stateId === "rexonance" ? onHeroPlateLoad : onPlateChange}
                                src={item.imageSrc}
                                alt={isCurrent ? item.imageAlt : ""}
                                aria-hidden={!isCurrent}
                                loading={isCurrent && stateId !== "rexonance" ? "eager" : "lazy"}
                                className="exd-stage-img"
                                data-visible={isCurrent}
                              />
                            )}
                          </div>
                        );
                      })}

                      {showHotspots &&
                        activeState.hotspots.map((spot, idx) => {
                          const selected = idx === selectedHotspotIndex;
                          return (
                            <button
                              key={spot.id}
                              type="button"
                              className="exd-pin"
                              aria-pressed={selected}
                              aria-label={`${spot.numeral}: ${spot.title}`}
                              style={
                                {
                                  left: `${spot.xPercent}%`,
                                  top: `${spot.yPercent}%`,
                                } as CSSProperties
                              }
                              onClick={() => setSelectedHotspotIndex(idx)}
                            >
                              {spot.numeral}
                            </button>
                          );
                        })}
                    </div>

                    <figcaption className="exd-plate-caption">
                      <span>{activeState.figureCaption}</span>
                      <span className="exd-plate-call">{activeState.systemCall}</span>
                    </figcaption>
                  </figure>
                ) : (
                  <div className="exd-compare-wrap">
                    <div className="exd-compare-controls">
                      <div className="exd-compare-side">
                        <span className="exd-compare-tag">Left (A)</span>
                        <div className="exd-mini-pills">
                          {EX_SAGA_DRIVER_STATE_ORDER.map((id) => (
                            <button
                              key={id}
                              type="button"
                              className="exd-mini-pill"
                              aria-pressed={compareLeftId === id}
                              onClick={() => {
                                reselectPlate(stageRef.current, id, "left");
                                setCompareLeftId(id);
                              }}
                            >
                              {EX_SAGA_DRIVER_STATES[id].tabTitle}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="exd-compare-side">
                        <span className="exd-compare-tag">Right (B)</span>
                        <div className="exd-mini-pills">
                          {EX_SAGA_DRIVER_STATE_ORDER.map((id) => (
                            <button
                              key={id}
                              type="button"
                              className="exd-mini-pill"
                              aria-pressed={compareRightId === id}
                              onClick={() => {
                                reselectPlate(stageRef.current, id, "right");
                                setCompareRightId(id);
                              }}
                            >
                              {EX_SAGA_DRIVER_STATES[id].tabTitle}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div
                      className="exd-canvas-16x9 exd-split-viewport"
                      style={{ "--exd-split": `${splitPercent}%` } as CSSProperties}
                    >
                      <div className="exd-split-plate is-right" data-exd-plate={compareRightId}>
                        <img
                          key={compareRightId}
                          {...plateProps}
                          src={compareRight.imageSrc}
                          alt={compareRight.imageAlt}
                          className="exd-split-img is-right"
                        />
                      </div>
                      <div className="exd-split-plate is-left" data-exd-plate={compareLeftId}>
                        <img
                          key={compareLeftId}
                          {...plateProps}
                          src={compareLeft.imageSrc}
                          alt={compareLeft.imageAlt}
                          className="exd-split-img is-left"
                        />
                      </div>
                      <div className="exd-split-line" aria-hidden="true">
                        <span className="exd-split-knob">↔</span>
                      </div>
                      <span className="exd-split-label is-left">
                        {compareLeft.tabTitle}
                      </span>
                      <span className="exd-split-label is-right">
                        {compareRight.tabTitle}
                      </span>
                    </div>

                    <label className="exd-range-bar">
                      <span className="exd-range-meta">
                        Split Plane · {splitPercent}%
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

                {stageMode === "inspect" && showHotspots && activeHotspot && (
                  <div className="exd-annotation-drawer">
                    <div className="exd-annotation-tabs">
                      {activeState.hotspots.map((spot, idx) => (
                        <button
                          key={spot.id}
                          type="button"
                          className="exd-annotation-tab"
                          aria-pressed={idx === selectedHotspotIndex}
                          onClick={() => setSelectedHotspotIndex(idx)}
                        >
                          <span>0{idx + 1}</span>
                          <strong>{spot.title}</strong>
                        </button>
                      ))}
                    </div>
                    <div className="exd-annotation-body">
                      <span className="exd-annotation-sub">{activeHotspot.enSub}</span>
                      <p>{activeHotspot.description}</p>
                    </div>
                  </div>
                )}

                <div className="exd-state-body">
                  <div className="exd-state-prose">
                    <span className="exd-state-badge">{activeState.tierBadge}</span>
                    <h3 className="exd-state-h3">{activeState.tabTitle}</h3>
                    <p className="exd-state-en">{activeState.enTitle}</p>
                    <p className="exd-prose-p">{activeState.summary}</p>
                    <p className="exd-prose-note">{activeState.architectureNote}</p>
                  </div>

                  <div className="exd-stat-grid">
                    {activeState.metrics.map((metric) => (
                      <div key={metric.label} className="exd-stat-cell">
                        <span className="exd-stat-label">{metric.label}</span>
                        <div className="exd-stat-num-row">
                          <strong className="exd-stat-num">{metric.value}</strong>
                          <span className="exd-stat-unit">{metric.unit}</span>
                        </div>
                        <span className="exd-stat-delta">{metric.delta}</span>
                        <p className="exd-stat-note">{metric.note}</p>
                      </div>
                    ))}
                  </div>

                  <dl className="exd-spec-strip">
                    <div>
                      <dt>Compute</dt>
                      <dd>{activeState.computeSpec}</dd>
                    </div>
                    <div>
                      <dt>Unit</dt>
                      <dd>{activeState.accelerator}</dd>
                    </div>
                    <div>
                      <dt>Sequence</dt>
                      <dd>{activeState.systemCall}</dd>
                    </div>
                    <div>
                      <dt>Default Effort</dt>
                      <dd>{activeState.defaultEffort}</dd>
                    </div>
                  </dl>

                  <details className="exd-trace">
                    <summary className="exd-trace-summary">
                      <span className="exd-trace-title">
                        {activeState.traceHeader}
                      </span>
                      <span className="exd-trace-sub">
                        {activeState.traceDuration}
                      </span>
                    </summary>
                    <div className="exd-trace-panel">
                      <p className="exd-trace-caption">{activeState.traceScenario}</p>
                      <ol className="exd-trace-list">
                        {activeState.traceSteps.map((step) => (
                          <li
                            key={`${activeState.id}-${step.elapsed}`}
                            className="exd-trace-item"
                          >
                            <span className="exd-trace-time">{step.elapsed}</span>
                            <span className="exd-trace-chan">{step.channel}</span>
                            <div className="exd-trace-copy">
                              <strong>{step.summary}</strong>
                              <p>{step.detail}</p>
                            </div>
                          </li>
                        ))}
                      </ol>
                    </div>
                  </details>
                </div>
              </div>
            </div>
          </section>

          {/* ================================================================
              03. EVALUATIONS & PULL QUOTES (#evaluations)
             ================================================================ */}
          <section
            id="evaluations"
            className="exd-section exd-paper"
            data-ground="paper"
            aria-labelledby={`${baseId}-evals-heading`}
          >
            <div className="exd-spread">
              <span className="exd-kicker">Evaluations</span>
              <h2 id={`${baseId}-evals-heading`} className="exd-h2">
                <span className="exd-heading-phrase">実測ベンチマークと</span>
                <span className="exd-heading-phrase">世代間比較</span>
              </h2>
              <p className="exd-section-lead">
                隔離検証環境における代表4指標の実測データです。EX-SD11 は単一炉心の第3世代機と比べ、演算収束精度を引き上げながら対象外への余波漏出をゼロへ収束させています。
              </p>
            </div>

            <div className="exd-eval-stage">
              <div className="exd-eval-tabs-bar">
                <div
                  className="exd-pill-group"
                  role="tablist"
                  aria-label="評価ベンチマーク選択"
                >
                  {EX_SAGA_EVALUATIONS.map((item, idx) => {
                    const selected = item.id === activeEval.id;
                    return (
                      <button
                        key={item.id}
                        ref={(el) => {
                          evalTabRefs.current[idx] = el;
                        }}
                        id={`${baseId}-eval-tab-${item.id}`}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        aria-controls={evalPanelId}
                        tabIndex={selected ? 0 : -1}
                        className="exd-pill"
                        onKeyDown={(e) => onEvalTabKeyDown(e, idx)}
                        onClick={() => setActiveEvalId(item.id)}
                      >
                        {item.tabLabel}
                      </button>
                    );
                  })}
                </div>
                <span className="exd-eval-suite">{activeEval.suiteVersion}</span>
              </div>

              <div
                id={evalPanelId}
                role="tabpanel"
                aria-labelledby={`${baseId}-eval-tab-${activeEval.id}`}
                className="exd-eval-body"
              >
                <div className="exd-eval-header">
                  <div>
                    <h3 className="exd-eval-h3">
                      <HeadingPhrases phrases={activeEval.title} />
                    </h3>
                    <p className="exd-eval-desc">{activeEval.methodology}</p>
                  </div>
                  <span className="exd-eval-unit">{activeEval.unitLabel}</span>
                </div>

                <div className="exd-chart-rows">
                  {evalRows.map((row) => {
                    const rawWidth = (row.pct / evalMaxScale) * 100;
                    const barPct =
                      row.pct === 0 ? 0.6 : Math.min(100, Math.max(2, rawWidth));
                    return (
                      <div
                        key={row.key}
                        className={`exd-chart-row is-${row.variant}`}
                      >
                        <div className="exd-chart-label">
                          <strong>{row.name}</strong>
                          <span>{row.sub}</span>
                        </div>
                        <div className="exd-chart-track" aria-hidden="true">
                          <div
                            className={`exd-chart-fill is-${row.variant}`}
                            style={{ width: `${barPct}%` }}
                          />
                        </div>
                        <span className="exd-chart-val">{row.label}</span>
                      </div>
                    );
                  })}
                </div>

                <p className="exd-eval-footnote">{activeEval.efficiencyNote}</p>
              </div>
            </div>

            <div className="exd-quotes">
              {EX_SAGA_RESEARCH_QUOTES.map((q) => (
                <blockquote key={q.id} className="exd-pullquote">
                  <p className="exd-pullquote-text">“{q.quote}”</p>
                  <footer className="exd-pullquote-cite">
                    <strong>{q.author}</strong>
                    <span> — {q.role}</span>
                  </footer>
                </blockquote>
              ))}
            </div>
          </section>

          {/* ================================================================
              04. ARCHITECTURE, EFFORT SCALING & CORE INDEX (#architecture)
             ================================================================ */}
          <section
            id="architecture"
            className="exd-section exd-paper"
            data-ground="paper"
            aria-labelledby={`${baseId}-arch-heading`}
          >
            <div className="exd-spread">
              <span className="exd-kicker">Architecture &amp; Scaling</span>
              <h2 id={`${baseId}-arch-heading`} className="exd-h2">
                <span className="exd-heading-phrase">双半球合議と</span>{" "}
                <span className="exd-heading-phrase">5 段階エフォート配分</span>
              </h2>
              <div className="exd-prose">
                <p>
                  EX-SD11 の演算核は、可能性を広げる左半球 <strong>KHAOS DeuX（50,000〜YOPS / ∞Core）</strong> と、境界の無害性を証明する右半球 <strong>KOSMOS DeuX（9,000TOPS / 300Core）</strong> の対称構造をとります。戦況の複雑さに応じて <code>low</code> から <code>max</code> までの 5 段階エフォートを動的に選択し、不要な神経負荷を抑えながら必要な局面でのみ百万分岐の探索を解放します。
                </p>
              </div>
            </div>

            <div className="exd-effort-module" aria-label="エフォート配分シミュレータ">
              <div className="exd-effort-top">
                <span className="exd-effort-label">Reasoning &amp; Proof Effort</span>
                <div
                  className="exd-effort-pills"
                  role="group"
                  aria-label="エフォート段階の選択"
                >
                  {EX_SAGA_EFFORT_TIERS.map((tier) => (
                    <button
                      key={tier.level}
                      type="button"
                      className="exd-effort-pill"
                      aria-pressed={activeEffort === tier.level}
                      onClick={() => setActiveEffort(tier.level)}
                    >
                      {tier.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="exd-effort-meter" aria-hidden="true">
                <div
                  className="exd-effort-khaos"
                  style={{ width: `${activeEffortSpec.khaosRatio}%` }}
                />
                <div
                  className="exd-effort-kosmos"
                  style={{ width: `${100 - activeEffortSpec.khaosRatio}%` }}
                />
              </div>

              <dl className="exd-effort-specs">
                <div>
                  <dt>KHAOS Horizon</dt>
                  <dd>{activeEffortSpec.khaosBranches}</dd>
                </div>
                <div>
                  <dt>KOSMOS Verification</dt>
                  <dd>{activeEffortSpec.kosmosPasses}</dd>
                </div>
                <div>
                  <dt>Deliberation Window</dt>
                  <dd>{activeEffortSpec.deliberationWindow}</dd>
                </div>
              </dl>

              <p className="exd-effort-domain">{activeEffortSpec.domain}</p>
              <p className="exd-effort-summary">{activeEffortSpec.summary}</p>
            </div>

            <div className="exd-spread exd-retention-block">
              <span className="exd-kicker">{EX_SAGA_CONTEXT_RETENTION.eyebrow}</span>
              <h3 className="exd-h3">
                <HeadingPhrases phrases={EX_SAGA_CONTEXT_RETENTION.title.split(/(?<= — )/u)} />
              </h3>
              <div className="exd-prose">
                <p>{EX_SAGA_CONTEXT_RETENTION.lead}</p>
                <p>{EX_SAGA_CONTEXT_RETENTION.body}</p>
              </div>
            </div>

            <div className="exd-catalogue-wrap">
              <div className="exd-catalogue-head">
                <div>
                  <span className="exd-kicker">Compatible Cores</span>
                  <h3 className="exd-catalogue-title">
                    <span className="exd-heading-phrase">対応コア・</span>
                    <span className="exd-heading-phrase">派生アーキテクチャ総覧</span>
                    <span className="exd-heading-phrase">（全 8 系統）</span>
                  </h3>
                </div>
                <span className="exd-catalogue-sub">
                  EX-SD11 Universal Dual-Bridge Specification
                </span>
              </div>

              <div className="exd-core-index">
                {EX_SAGA_COMPATIBLE_CORES.map((core) => (
                  <article key={core.id} className="exd-core-row">
                    <div className="exd-core-num">{core.numeral}</div>
                    <div className="exd-core-main">
                      <div className="exd-core-heading">
                        <h4>
                          <HeadingPhrases phrases={core.coreName.split(/(?<= [×＋] )|(?=（)/u)} />
                        </h4>
                        <span className="exd-core-en">{core.enName}</span>
                      </div>
                      <p className="exd-core-desc">{core.summary}</p>
                    </div>
                    <dl className="exd-core-specs">
                      <div>
                        <dt>Form / Operator</dt>
                        <dd>
                          {core.riderForm}（{core.user}）
                        </dd>
                      </div>
                      <div>
                        <dt>Compute &amp; Unit</dt>
                        <dd>
                          {core.computeSpec} · {core.osAndUnit}
                        </dd>
                      </div>
                    </dl>
                    <div className="exd-core-action">
                      <GuardedLink
                        to={core.href}
                        hash={core.hash}
                        assets={[]}
                        className="exd-row-link"
                      >
                        <span>{core.linkLabel}</span>
                        <span aria-hidden="true">↗</span>
                      </GuardedLink>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </section>

          {/* ================================================================
              05. SYSTEM CARD, PREPAREDNESS & DATA TABLES (#system-card)
             ================================================================ */}
          <section
            id="system-card"
            className="exd-section exd-paper"
            data-ground="paper"
            aria-labelledby={`${baseId}-syscard-heading`}
          >
            <div className="exd-spread">
              <span className="exd-kicker">
                {EX_SAGA_SYSTEM_CARD.classification} · {EX_SAGA_SYSTEM_CARD.docId}
              </span>
              <h2 id={`${baseId}-syscard-heading`} className="exd-h2">
                <HeadingPhrases phrases={EX_SAGA_SYSTEM_CARD.title} />
              </h2>
              <p className="exd-section-lead">{EX_SAGA_SYSTEM_CARD.subtitle}</p>
            </div>

            <div className="exd-leakage-card" aria-label="対象外余波漏出率の比較">
              <span className="exd-leakage-kicker">
                {EX_SAGA_SYSTEM_CARD.containmentHighlight.metricLabel}
              </span>
              <div className="exd-leakage-rows">
                <div className="exd-leakage-row">
                  <div className="exd-leakage-head">
                    <span>
                      {EX_SAGA_SYSTEM_CARD.containmentHighlight.legacyLabel}
                    </span>
                    <strong>
                      {EX_SAGA_SYSTEM_CARD.containmentHighlight.legacyValue}
                    </strong>
                  </div>
                  <div className="exd-leakage-track" aria-hidden="true">
                    <div className="exd-leakage-bar is-legacy" />
                  </div>
                </div>

                <div className="exd-leakage-row is-flagship">
                  <div className="exd-leakage-head">
                    <span>
                      {EX_SAGA_SYSTEM_CARD.containmentHighlight.flagshipLabel}
                    </span>
                    <strong>
                      {EX_SAGA_SYSTEM_CARD.containmentHighlight.flagshipValue}
                    </strong>
                  </div>
                  <div className="exd-leakage-track" aria-hidden="true">
                    <div className="exd-leakage-bar is-zero" />
                  </div>
                </div>
              </div>
              <p className="exd-leakage-caption">
                {EX_SAGA_SYSTEM_CARD.containmentHighlight.caption}
              </p>
            </div>

            <div className="exd-table-block">
              <div className="exd-table-caption-row">
                <h3 className="exd-table-title">
                  <span className="exd-heading-phrase">Table 1 —</span>{" "}
                  <span className="exd-heading-phrase">Preparedness &amp; Containment Safeguards</span>
                </h3>
                <span className="exd-table-meta">
                  Dead&apos;s Laboratory · Fable &amp; Haiku Audit
                </span>
              </div>
              <div className="exd-table-scroll">
                <table role="table" className="exd-table exd-table-safeguards">
                  <thead role="rowgroup">
                    <tr role="row">
                      <th role="columnheader" scope="col">評価領域</th>
                      <th role="columnheader" scope="col">旧第3世代実測</th>
                      <th role="columnheader" scope="col" className="is-highlight">
                        EX-SD11 実測
                      </th>
                      <th role="columnheader" scope="col">緩和後リスク</th>
                      <th role="columnheader" scope="col">ハードウェア・OS安全機構</th>
                    </tr>
                  </thead>
                  <tbody role="rowgroup">
                    {EX_SAGA_SYSTEM_CARD.preparednessRows.map((row) => (
                      <tr key={row.domain} role="row">
                        <th role="rowheader" scope="row">
                          <span className="exd-th-main">{row.domain}</span>
                          <span className="exd-th-sub">{row.threatVector}</span>
                        </th>
                        <td role="cell">
                          <HeadingPhrases phrases={row.gen3Baseline.split(/(?=（)/u)} />
                        </td>
                        <td role="cell" className="is-highlight">{row.exSd11Verified}</td>
                        <td role="cell">{row.postMitigation}</td>
                        <td role="cell" className="is-prose">{row.safeguard}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="exd-table-block">
              <div className="exd-table-caption-row">
                <h3 className="exd-table-title">
                  <span className="exd-heading-phrase">Table 2 —</span>{" "}
                  <span className="exd-heading-phrase">Generational Quantitative Summary</span>
                </h3>
                <span className="exd-table-meta">
                  All figures verified under SA-GA OS 5.5
                </span>
              </div>
              <div className="exd-table-scroll">
                <table role="table" className="exd-table exd-table-summary">
                  <thead role="rowgroup">
                    <tr role="row">
                      <th role="columnheader" scope="col">Evaluation Suite</th>
                      <th role="columnheader" scope="col">Unit</th>
                      <th role="columnheader" scope="col">3rd-Gen</th>
                      <th role="columnheader" scope="col">EX-SD11 Base</th>
                      <th role="columnheader" scope="col">EX-SD11 Dual Ex</th>
                      <th role="columnheader" scope="col" className="is-highlight">
                        EX-SD11 Rexonance
                      </th>
                    </tr>
                  </thead>
                  <tbody role="rowgroup">
                    {EX_SAGA_SYSTEM_CARD.appendixRows.map((row) => (
                      <tr key={row.evaluation} role="row">
                        <th role="rowheader" scope="row">
                          {row.evaluation}
                          <span className="exd-th-sub">
                            {row.evaluationGloss}
                          </span>
                        </th>
                        <td role="cell">{row.metricUnit}</td>
                        <td role="cell">{row.gen3}</td>
                        <td role="cell">{row.sd11Base}</td>
                        <td role="cell">{row.sd11DualEx}</td>
                        <td role="cell" className="is-highlight">{row.sd11Rexonance}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="exd-governance-grid">
              <div>
                <span className="exd-kicker">Red-Teaming Audits</span>
                <h3 className="exd-h3">極限境界監査記録</h3>
                <div className="exd-ledger-list">
                  {EX_SAGA_SYSTEM_CARD.redTeamCases.map((item) => (
                    <article key={item.code} className="exd-ledger-item">
                      <div className="exd-ledger-head">
                        <span>{item.code}</span>
                        <span>{item.badge}</span>
                      </div>
                      <h4>
                        <HeadingPhrases phrases={item.title.split(/(?<=からの|での|・)|(?=（)|(?<=）)/u)} />
                      </h4>
                      <p className="exd-muted-copy">条件：{item.condition}</p>
                      <p>{item.result}</p>
                    </article>
                  ))}
                </div>
              </div>

              <div>
                <span className="exd-kicker">Physical Governance</span>
                <h3 className="exd-h3">
                  <span className="exd-heading-phrase">リベレーター</span>
                  <span className="exd-heading-phrase">三段階物理決裁規約</span>
                </h3>
                <ol className="exd-ledger-list is-ordered">
                  {EX_SAGA_SYSTEM_CARD.liberatorSteps.map((step) => (
                    <li key={step.stepCode} className="exd-ledger-item">
                      <div className="exd-ledger-head">
                        <span>{step.stepCode}</span>
                      </div>
                      <h4>{step.title}</h4>
                      <p className="exd-muted-copy">入力：{step.input}</p>
                      <p>{step.guarantee}</p>
                    </li>
                  ))}
                </ol>
              </div>
            </div>

            <div className="exd-footnotes">
              <span className="exd-kicker">Known Limitations &amp; Monitorability</span>
              <ol>
                {EX_SAGA_SYSTEM_CARD.limitations.map((line, idx) => (
                  <li key={idx}>{line}</li>
                ))}
              </ol>
            </div>
          </section>

          {/* The way on, in the plate's own blue: the next record first. */}
          <footer className="exd-footer">
            <GuardedLink to="/rexonance-saga" assets={[]} className="exd-next">
              レクソナンスサーガ特設
              <UiVectorIcon kind="arrow-right" className="exd-next-arrow" />
            </GuardedLink>
            <div className="exd-footer-links">
              <GuardedLink to="/riders/saga" assets={[]}>
                サーガ／月城悠真
              </GuardedLink>
              <GuardedLink to="/riders/realm" assets={[]}>
                レルム／ベル・アレイン
              </GuardedLink>
              <GuardedLink to="/riders/lore" assets={[]}>
                ローア資料
              </GuardedLink>
              <GuardedLink to="/characters/dante" assets={[]}>
                ダンテ／ヴァルグ
              </GuardedLink>
              <GuardedLink to="/world/ep/05" assets={[]}>
                EP.05「来訪」
              </GuardedLink>
              <GuardedLink to="/world/ep/06" assets={[]}>
                EP.06「REXONANCE」
              </GuardedLink>
              <GuardedLink to="/transformation-lab" assets={[]}>
                変身・フォーム研究室
              </GuardedLink>
              <GuardedLink to="/form-archive" assets={[]}>
                フォームアーカイブ
              </GuardedLink>
              <GuardedLink to="/world" hash="top" assets={[]}>
                Deception World 本編へ ←
              </GuardedLink>
            </div>
            <div className="exd-footer-brand">
              <span>EX-SD11 Monograph · Dead&apos;s Laboratory / REALMS Archive</span>
            </div>
          </footer>
        </main>
      </div>
    </>
  );
}
