import { SagaSectionHeading } from "@/components/special/saga-section-heading";
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { GuardedLink } from "@/components/load-gate";
import { FormSlider } from "@/components/special/form-slider";
import { SideMenuLayer } from "@/components/world/world-chrome";
import { useWorldMode } from "@/components/world/use-world-mode";
import {
  FAR_FROM_SAGA_ENTER_ASSETS,
  REXONANCE_SAGA_ENTER_ASSETS,
  WORLD_ENTER_ASSETS,
} from "@/lib/asset-loader";
import { initRail } from "@/lib/liquid/boot.js";
import { SagaChapterHeader } from "@/components/special/saga-chapter-header";
import {
  META_UNITAS_ARTWORK,
  META_UNITAS_KEY_VISUAL,
  META_UNITAS_STAGE_ORDER,
  metaUnitasImage,
  type MetaUnitasStageKey,
} from "@/lib/meta-unitas-saga-artwork";
import { warmRexonanceStages } from "@/lib/warm-rexonance-stages";
import { META_UNITAS_PERFORMANCE, META_UNITAS_SAGA } from "./meta-unitas-data";
import { Articles, Bracketed, CallLine, FinisherCalls, Lead } from "./meta-unitas-parts";
import { FORM_ACCENTS, FORM_LABELS, jp } from "./meta-unitas-helpers";
import { MetaUnitasPerformance } from "./meta-unitas-performance";
import { MetaUnitasSuitUp } from "./meta-unitas-suitup";
import { MetaUnitasIgnition } from "./meta-unitas-ignition";
import { META_UNITAS_CALL_LINES } from "@/lib/meta-unitas-assembly";
import { getMetaUnitasStage, setMetaUnitasStage } from "@/lib/saga-form-selection";
import { useSceneLeft } from "@/components/illusionculum-saga/use-scene-left";

/** The name as jp() sets it, with メタ・ウニタス held as one run, so a title
 * never leaves 「メタ・」 alone on its line. The words are unchanged. */
function heldName(text: string): ReactNode {
  const parts = text.split(/(メタ・ウニタス)/u).filter(Boolean);
  if (parts.length < 2) return jp(text);
  return parts.map((part, index) => (
    <Fragment key={index}>
      {index > 0 ? <wbr /> : null}
      {part === "メタ・ウニタス" ? <span className="mus-unit">{part}</span> : jp(part)}
    </Fragment>
  ));
}

/* META UNITAS SAGA special site (owner's record of 2026-10-23).

   The special sites' structure (/rexonance-saga, /far-from-saga): the local
   bar with five numbered chapters, a split hero (the key visual in its
   frame, the names and the five calls beside it), then the chapters —
   01 概要 (the record's overview, its specs side by side for ミドル and
   ウルトラ, and the comparison as its sub-chapters), 02 変身 (the scroll
   suit-up and the form it ends on), 03 機構 (基幹システム, 固有能力,
   装甲・支援機構), 04 形態段階, 05 武装 (専用武装, 必殺技) — and the end card.

   Every word of record is the owner's (meta-unitas-data.ts is generated from
   the owner's own texts). No kicker, caption or counter is added: the
   layout carries the structure (LABELS.md, 2026-10-23). The motif is the
   form's ability, separation without destruction: hairline boundaries,
   halos, a whole that holds as independent parts — the key visual's frame
   is partitioned into bands along orange seams, the plates of the articles
   are independent cells of one grid.

   Motion is granted (data-motion-ready) only without reduced motion, forced
   colours, economy rendering or a saving connection; the reveals are one
   IntersectionObserver, armed after paint; everything else rests drawn. */

function motionAllowed() {
  if (typeof window === "undefined") return false;
  return !(
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
    window.matchMedia("(forced-colors: active)").matches ||
    document.documentElement.dataset.worldEffects === "economy"
  );
}

const STAGE_LINK = /^#stages-(middle|ultra)$/;

/** The spec sheet as /illusionculum-saga sets its own (2026-11-20): open
 * rows on hairlines, the label small over the figures, the first rows (the
 * body and the blows) forged large. A ミドル／ウルトラ value stands as its two
 * figures under the forms' names, set once over the sheet; a value of both
 * forms spans the row. */
function Specs() {
  return (
    <div className="mus-specs-sheet rxs-reveal">
      <p className="mus-spec-forms" aria-hidden="true">
        <span>{FORM_LABELS.middle}</span>
        <span>{FORM_LABELS.ultra}</span>
      </p>
      <dl className="mus-specs" aria-labelledby="mus-specs-title">
        {META_UNITAS_SAGA.specs.map((row) => (
          <div
            key={row.key}
            data-dual={"middle" in row || undefined}
            data-lead={["身長", "体重", "パンチ力", "キック力"].includes(row.key) || undefined}
          >
            <dt>{row.key}</dt>
            {"middle" in row ? (
              <>
                <dd data-form="middle">
                  <span className="visually-hidden">{FORM_LABELS.middle}</span>
                  <b>{jp(row.middle)}</b>
                </dd>
                <dd data-form="ultra">
                  <span className="visually-hidden">{FORM_LABELS.ultra}</span>
                  <b>{jp(row.ultra)}</b>
                </dd>
              </>
            ) : (
              <dd>
                <b>{jp(row.value)}</b>
              </dd>
            )}
          </div>
        ))}
      </dl>
    </div>
  );
}

/** The key visual, whole; thin orange boundaries trace across it once. */
function HeroVisual() {
  const image = metaUnitasImage("middle");
  return (
    <div className="mus-hero-visual" aria-hidden="true">
      <i className="mus-hero-halo" />
      <div className="mus-hero-bands">
        <img
          className="mus-hero-art"
          src={META_UNITAS_KEY_VISUAL.src}
          srcSet={image.srcSet}
          sizes={image.sizes}
          alt=""
          width={META_UNITAS_KEY_VISUAL.width}
          height={META_UNITAS_KEY_VISUAL.height}
          decoding="async"
          fetchPriority="high"
        />
        {[1, 2, 3].map((seam) => (
          <i key={seam} className="mus-hero-seam" style={{ ["--seam" as string]: seam }} />
        ))}
      </div>
    </div>
  );
}

export function MetaUnitasSaga() {
  useWorldMode();
  const [menuOpen, setMenuOpen] = useState(false);
  // The page's one form state: the selector after the runway and #stages'
  // rail both choose it, and the runway ends on it.
  const [stage, setStageState] = useState<MetaUnitasStageKey>(getMetaUnitasStage);
  const [entrance, setEntrance] = useState(0);
  // #stages' switch into ウルトラ burns in white fire (owner, 2026-11-20);
  // ウルトラ back to ミドル keeps the plates' entrance.
  // `ignited`: the entrance that burned (its plates never play after it);
  // `burning`: the fire is over the panel.
  const [ignited, setIgnited] = useState(0);
  const [burning, setBurning] = useState(false);
  const entranceCount = useRef(0);
  const stageArtRef = useRef<HTMLImageElement | null>(null);
  const endIgnition = useCallback(() => setBurning(false), []);
  const [motionReady, setMotionReady] = useState(false);
  const pageRef = useRef<HTMLElement | null>(null);
  const stageTabsRef = useRef<HTMLDivElement | null>(null);
  const stagePanelRef = useRef<HTMLDivElement | null>(null);
  const latestStageRef = useRef<MetaUnitasStageKey>(getMetaUnitasStage());
  const panelAnchor = useRef<number | null>(null);
  // Chosen on #stages' own selector, under the panel: the selector stays
  // under the finger instead (one form's words are longer than the other's).
  const tabsAnchor = useRef<number | null>(null);

  const selectStage = useCallback((next: MetaUnitasStageKey, animate = true) => {
    if (latestStageRef.current === next) return;
    latestStageRef.current = next;
    setMetaUnitasStage(next);
    // No switch moves the page: note where #stages' panel stands.
    const panel = stagePanelRef.current?.getBoundingClientRect();
    panelAnchor.current =
      panel && panel.bottom > 0 && panel.top < window.innerHeight ? panel.top : null;
    setStageState(next);
    const animated = animate && motionAllowed();
    if (animated) entranceCount.current += 1;
    const burn = animated && next === "ultra";
    setBurning(burn);
    setIgnited(burn ? entranceCount.current : 0);
    // A quiet choice (the selector after the runway, #performance's pick, a
    // deep link) plays no plates, even after an earlier animated switch.
    setEntrance(animated ? entranceCount.current : 0);
  }, []);
  const chooseQuietly = useCallback(
    (next: MetaUnitasStageKey) => selectStage(next, false),
    [selectStage],
  );
  const chooseHere = useCallback(
    (next: MetaUnitasStageKey) => {
      tabsAnchor.current =
        next === latestStageRef.current
          ? null
          : (stageTabsRef.current?.getBoundingClientRect().top ?? null);
      selectStage(next);
    },
    [selectStage],
  );

  useLayoutEffect(() => {
    const own = tabsAnchor.current;
    const before = own ?? panelAnchor.current;
    const held = own === null ? stagePanelRef.current : stageTabsRef.current;
    panelAnchor.current = tabsAnchor.current = null;
    if (before === null || !held) return;
    const delta = held.getBoundingClientRect().top - before;
    if (Math.abs(delta) >= 1) window.scrollBy({ top: delta, left: 0, behavior: "instant" });
  }, [stage]);

  useSceneLeft(pageRef);

  // #stages-ultra / #stages-middle select the form and open #stages.
  useEffect(() => {
    let frame = 0;
    const follow = () => {
      window.cancelAnimationFrame(frame);
      const match = STAGE_LINK.exec(window.location.hash);
      if (!match) return;
      selectStage(match[1] as MetaUnitasStageKey, false);
      frame = window.requestAnimationFrame(() =>
        pageRef.current?.querySelector("#stages")?.scrollIntoView({ block: "start" }),
      );
    };
    follow();
    window.addEventListener("hashchange", follow);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", follow);
    };
  }, [selectStage]);

  // ウルトラ's key visual, decoded in idle time once #stages is near. The
  // panel's lazy images choose with `sizes="auto, …"`, i.e. by the laid-out
  // width of the panel's art (the same box for either form). A detached Image
  // cannot use auto, so give it that width: it picks the file the panel paints.
  useEffect(() => {
    const target = document.getElementById("stages");
    if (!target) return;
    return warmRexonanceStages(target, [META_UNITAS_ARTWORK.ultra.src], () => {
      const image = metaUnitasImage("ultra");
      const art = stageArtRef.current;
      const width = art ? Number.parseFloat(window.getComputedStyle(art).width) : 0;
      return width > 0 ? { ...image, sizes: `${width}px` } : image;
    });
  }, []);

  // #stages' rail (tap, long-press, drag, arrow keys: the liquid rail).
  useEffect(() => {
    const rail = stageTabsRef.current;
    if (!rail) return;
    const onSelect = (event: Event) => {
      const index = (event as CustomEvent<{ index?: number }>).detail?.index;
      const next = typeof index === "number" ? META_UNITAS_STAGE_ORDER[index] : undefined;
      if (next) chooseHere(next);
    };
    rail.addEventListener("railselect", onSelect);
    const dispose = initRail(rail);
    return () => {
      rail.removeEventListener("railselect", onSelect);
      dispose?.();
    };
  }, [chooseHere]);
  useEffect(() => {
    stageTabsRef.current?.dispatchEvent(new Event("liquidrelayout"));
  }, [stage]);

  // The reveals, armed after paint and only where motion is allowed.
  useEffect(() => {
    const page = pageRef.current;
    if (!page) return;
    const reveals = [...page.querySelectorAll<HTMLElement>(".rxs-reveal")];
    if (!motionAllowed() || !("IntersectionObserver" in window)) {
      reveals.forEach((element) => element.classList.add("is-visible"));
      return;
    }
    setMotionReady(true);
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          (entry.target as HTMLElement).classList.add("is-visible");
          observer.unobserve(entry.target);
        });
      },
      { rootMargin: "0px 0px -8%", threshold: 0 },
    );
    reveals.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, []);

  const [riderName, ultraName] = META_UNITAS_SAGA.names;
  const activeStage = META_UNITAS_SAGA.stages[stage];
  const activeArt = META_UNITAS_ARTWORK[stage];
  const stageImage = metaUnitasImage(stage, stage !== "middle");

  return (
    <main
      ref={pageRef}
      id="top"
      className="rxs-page mus-page dg-focus-scope"
      data-command-special=""
      data-motion-ready={motionReady ? "true" : "false"}
    >
      <SagaChapterHeader
        site="meta-unitas"
        brand={<b>メタ・ウニタスサーガ</b>}
        open={menuOpen}
        onOpenChange={setMenuOpen}
      />

      <SideMenuLayer context="meta-unitas" open={menuOpen} onOpenChange={setMenuOpen} />

      <section className="mus-hero" aria-labelledby="mus-title">
        <HeroVisual />
        <div className="mus-hero-copy">
          <h1 id="mus-title" tabIndex={-1} data-skip-native-target="">
            <span className="mus-hero-rider">仮面ライダー</span>
            <span className="mus-hero-name">{heldName(riderName.replace(/^仮面ライダー/, ""))}</span>
          </h1>
          <p className="mus-hero-ultra">{heldName(ultraName)}</p>
          <ol className="mus-calls" aria-label="変身音声">
            {META_UNITAS_CALL_LINES.map((units, index) => (
              <li key={index} data-chant={units.length > 1 || undefined}>
                <CallLine units={units} />
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* 01 — the overview, the specs and the comparison. */}
      <div className="mus-rail">
        {/* The art rail stays pinned beside 01's record while it reads (the
          Rexonance site's pinned key visual; decorative). */}
        <figure className="mus-overview-art" aria-hidden="true">
          <img
            src={META_UNITAS_ARTWORK.ultra.src}
            srcSet={metaUnitasImage("ultra").srcSet}
            sizes="(max-width: 1099px) 0px, 38vw"
            alt=""
            width={META_UNITAS_ARTWORK.ultra.width}
            height={META_UNITAS_ARTWORK.ultra.height}
            loading="lazy"
            decoding="async"
          />
          <i className="mus-hero-seam" style={{ ["--seam" as string]: 1 }} />
          <i className="mus-hero-seam" style={{ ["--seam" as string]: 2 }} />
          <i className="mus-hero-seam" style={{ ["--seam" as string]: 3 }} />
        </figure>
        <div className="mus-rail-flow">
          <section
            id="overview"
            className="mus-chapter mus-overview"
            aria-labelledby="mus-overview-title"
          >
            <SagaSectionHeading variant="meta-unitas">
              <h2 id="mus-overview-title">概要</h2>
            </SagaSectionHeading>
            <div className="mus-overview-body">
              <Lead body={META_UNITAS_SAGA.overview} className="mus-overview-copy rxs-reveal" />
            </div>
          </section>

          <section
            id="specs"
            className="mus-chapter mus-sub mus-specs-section"
            aria-labelledby="mus-specs-title"
          >
            <h2 id="mus-specs-title" className="visually-hidden">
              スペック
            </h2>
            <Specs />
          </section>

          <section
            id="performance"
            className="mus-chapter mus-sub mus-performance-section"
            aria-labelledby="mus-performance-title"
          >
            <SagaSectionHeading variant="meta-unitas">
              <h2 id="mus-performance-title">{jp(META_UNITAS_PERFORMANCE.title)}</h2>
            </SagaSectionHeading>
            <MetaUnitasPerformance stage={stage} onChoose={chooseQuietly} />
          </section>
        </div>
      </div>

      {/* 02 — the scroll suit-up and the form it ends on. */}
      <MetaUnitasSuitUp stage={stage} onChoose={chooseQuietly} />

      {/* 03 — 形態: the two forms (the white-fire switch into ウルトラ). */}
      <section id="stages" className="mus-chapter mus-stages" aria-labelledby="mus-stages-title">
        <SagaSectionHeading variant="meta-unitas">
          <h2 id="mus-stages-title">形態段階</h2>
        </SagaSectionHeading>
        <div
          className="mus-stage-switcher rxs-reveal"
          style={{ ["--mus-accent" as string]: FORM_ACCENTS[stage] }}
        >
          <div
            ref={stagePanelRef}
            id="mus-stage-panel"
            className="mus-stage-panel"
            role="tabpanel"
            aria-labelledby={`mus-stage-tab-${stage}`}
            data-stage={stage}
          >
            <figure
              key={`${stage}-${entrance}`}
              data-entrance={(entrance > 0 && ignited !== entrance) || undefined}
            >
              <img
                className="mus-stage-backdrop"
                src={activeArt.src}
                srcSet={stageImage.srcSet}
                sizes={stageImage.sizes}
                alt=""
                aria-hidden="true"
                width={activeArt.width}
                height={activeArt.height}
                loading={stage === "middle" ? "eager" : "lazy"}
                decoding="async"
              />
              {[0, 1, 2, 3].map((band) => (
                <span key={band} className="mus-stage-band" style={{ ["--band" as string]: band }}>
                  <img
                    ref={band === 0 ? stageArtRef : undefined}
                    src={activeArt.src}
                    srcSet={stageImage.srcSet}
                    sizes={stageImage.sizes}
                    alt={band === 0 ? activeStage.title : ""}
                    aria-hidden={band === 0 ? undefined : true}
                    width={activeArt.width}
                    height={activeArt.height}
                    loading={stage === "middle" ? "eager" : "lazy"}
                    decoding="async"
                  />
                </span>
              ))}
              {burning && stage === "ultra" ? (
                <MetaUnitasIgnition destinationRef={stageArtRef} onDone={endIgnition} />
              ) : null}
            </figure>
            <div key={`${stage}-copy`} className="mus-stage-copy">
              {/* The plate names its form large, as /illusionculum-saga's
                  #forms; the ghost is the form's name, drawn (decorative). */}
              <span className="mus-stage-mark" aria-hidden="true">
                {FORM_LABELS[stage]}
              </span>
              <h3>
                <Bracketed text={`《 ${activeStage.title} 》`} />
              </h3>
              <Lead body={activeStage.body} />
            </div>
          </div>
          {/* Under the picture and its words, as /illusionculum-saga's: the
              suit-up closes on the same two forms, and the two selectors
              never share a window. */}
          <FormSlider
            ref={stageTabsRef}
            className="mus-tabs"
            items={META_UNITAS_STAGE_ORDER.map((key) => ({
              key,
              label: FORM_LABELS[key],
              accent: FORM_ACCENTS[key],
            }))}
            value={stage}
            onSelect={chooseHere}
            idPrefix="mus-stage-tab"
            panelId="mus-stage-panel"
            ariaLabel="メタ・ウニタスサーガの形態段階"
          />
        </div>
      </section>

      {/* 04 — 装甲: the armour and support mechanisms. */}
      <section id="armor" className="mus-chapter mus-armor" aria-labelledby="mus-armor-title">
        <SagaSectionHeading variant="meta-unitas">
          <h2 id="mus-armor-title">装甲・多腕支援機構</h2>
        </SagaSectionHeading>
        <Articles items={META_UNITAS_SAGA.armor} label="装甲・多腕支援機構" variant="armor" />
      </section>

      {/* 05 — 武装: the armaments. */}
      <section id="arsenal" className="mus-chapter mus-arsenal" aria-labelledby="mus-arsenal-title">
        <SagaSectionHeading variant="meta-unitas">
          <h2 id="mus-arsenal-title">追加武装</h2>
        </SagaSectionHeading>
        <ul className="mus-weapons rxs-reveal" aria-label="追加武装">
          {META_UNITAS_SAGA.arsenal.map((weapon) => (
            <li key={weapon}>
              {/* One flex item: the name breaks only between its phrases. */}
              <span>{jp(weapon)}</span>
            </li>
          ))}
        </ul>
        <Lead body={META_UNITAS_SAGA.arsenalNote} className="mus-arsenal-note rxs-reveal" />
      </section>
      {/* 06 — 能力: the abilities, then the systems they run on and the
          finishers (sub-chapters keep the chapter's number). */}
      <section
        id="abilities"
        className="mus-chapter mus-abilities"
        aria-labelledby="mus-abilities-title"
      >
        <SagaSectionHeading variant="meta-unitas">
          <h2 id="mus-abilities-title">固有能力</h2>
        </SagaSectionHeading>
        <Articles items={META_UNITAS_SAGA.abilities} label="固有能力" variant="ability" />
      </section>
      <section
        id="system"
        className="mus-chapter mus-sub mus-system"
        aria-labelledby="mus-system-title"
      >
        <SagaSectionHeading variant="meta-unitas">
          <h2 id="mus-system-title">基幹システム</h2>
        </SagaSectionHeading>
        <Articles items={META_UNITAS_SAGA.systems} label="基幹システム" variant="system" />
      </section>
      <section
        id="finishers"
        className="mus-chapter mus-sub mus-finishers"
        aria-labelledby="mus-finishers-title"
      >
        <SagaSectionHeading variant="meta-unitas">
          <h2 id="mus-finishers-title">必殺技</h2>
        </SagaSectionHeading>
        <div className="mus-finisher-list">
          {META_UNITAS_SAGA.finishers.map((finisher, index) => (
            <article key={finisher.name} className="mus-finisher rxs-reveal" data-tier={index}>
              <span className="mus-article-no" aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
              <h3>{jp(finisher.name)}</h3>
              <FinisherCalls name={finisher.name} calls={finisher.calls} />
              <Lead body={finisher.body} />
            </article>
          ))}
        </div>
      </section>

      <footer className="mus-footer" role="contentinfo">
        {/* The name as the end card's watermark (the Extreme site's; decorative). */}
        <span className="mus-end-mark" aria-hidden="true">
          META UNITAS
        </span>
        <img
          className="mus-end-figure"
          src={META_UNITAS_ARTWORK.ultra.src}
          srcSet={metaUnitasImage("ultra").srcSet}
          sizes="(max-width: 760px) 80vw, 40vw"
          alt=""
          aria-hidden="true"
          width={META_UNITAS_ARTWORK.ultra.width}
          height={META_UNITAS_ARTWORK.ultra.height}
          loading="lazy"
          decoding="async"
        />
        <nav className="mus-end-doors" aria-label="ほかのページへ">
          <a href="#top">
            <span>ページの先頭へ</span>
            <i aria-hidden="true">↑</i>
          </a>
          <GuardedLink to="/far-from-saga" hash="top" assets={FAR_FROM_SAGA_ENTER_ASSETS}>
            <span>ファーフロムサーガ</span>
            <i aria-hidden="true">↗</i>
          </GuardedLink>
          <GuardedLink to="/rexonance-saga" hash="top" assets={REXONANCE_SAGA_ENTER_ASSETS}>
            <span>レクソナンスサーガ</span>
            <i aria-hidden="true">↗</i>
          </GuardedLink>
          <GuardedLink to="/riders/saga" assets={[]}>
            <span>仮面ライダーサーガのページへ</span>
            <i aria-hidden="true">↗</i>
          </GuardedLink>
          <GuardedLink to="/world" hash="top" assets={WORLD_ENTER_ASSETS} className="is-return">
            <span>メインサイトへ戻る</span>
            <i aria-hidden="true">←</i>
          </GuardedLink>
        </nav>
      </footer>
    </main>
  );
}
