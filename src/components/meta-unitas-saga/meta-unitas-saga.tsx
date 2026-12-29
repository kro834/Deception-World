import { SagaSectionHeading } from "@/components/special/saga-section-heading";
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { GuardedLink } from "@/components/load-gate";
import { PlateSheet } from "@/components/peak/plate-sheet";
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
  metaUnitasStageImage,
  type MetaUnitasStageKey,
} from "@/lib/meta-unitas-saga-artwork";
import { warmRexonanceStages } from "@/lib/warm-rexonance-stages";
import { META_UNITAS_PERFORMANCE, META_UNITAS_SAGA } from "./meta-unitas-data";
import { Articles, CallLine, FinisherCalls, Lead } from "./meta-unitas-parts";
import { FORM_ACCENTS, FORM_LABELS, jp } from "./meta-unitas-helpers";
import { MetaUnitasPerformance } from "./meta-unitas-performance";
import { MetaUnitasSuitUp } from "./meta-unitas-suitup";
import { MetaUnitasIgnition } from "./meta-unitas-ignition";
import { META_UNITAS_CALL_LINES } from "@/lib/meta-unitas-assembly";
import { getMetaUnitasStage, setMetaUnitasStage } from "@/lib/saga-form-selection";
import { useSceneLeft } from "@/components/illusionculum-saga/use-scene-left";

/** The ending's two arrows, in the strokes of the shared icon set: its module is
 * bundled with the dossiers' navigation (3 KB), which nothing else here needs. */
function Arrow({ back = false }: { back?: boolean }) {
  return (
    <svg
      className={back ? "ui-vector-icon" : "ui-vector-icon pk-arrow"}
      viewBox="0 0 24 24"
      width="18"
      height="18"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d={back ? "M19 12H5m6-6-6 6 6 6" : "M5 12h14m-6-6 6 6-6 6"}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** The name as jp() sets it, with メタ・ウニタス (and the 「／」 after it) held as
 * one run, so a title never leaves 「メタ・」 alone on its line. The words are
 * unchanged. */
function heldName(text: string): ReactNode {
  const parts = text.split(/(メタ・ウニタス／?)/u).filter(Boolean);
  if (parts.length < 2) return jp(text);
  return parts.map((part, index) => (
    <Fragment key={index}>
      {index > 0 ? <wbr /> : null}
      {part.startsWith("メタ・ウニタス") ? <span className="mus-unit">{part}</span> : jp(part)}
    </Fragment>
  ));
}

/* META UNITAS SAGA special site (owner's record of 2026-10-23), on the same
   structure as /illusionculum-saga (owner, 2026-11-20: 「イリュージョンクルム
   サーガと同等の構成にして。」).

   An open page since the site-wide redesign (2026-12-24): the pictures stand
   whole and touch the window, the words stand on the ground between
   hairlines. The key visual with its ring, the name and the four calls
   beside it; 01 概要 (the overview, the specs of ミドル and ウルトラ, the
   comparison), 02 変身 (the scroll suit-up and the form it ends on),
   03 形態段階, then on paper 04 装甲・多腕支援機構 and 05 追加武装, 06 固有能力
   with 基幹システム and 必殺技; ウルトラ whole at the end, and the ways on.

   Every word of record is the owner's (meta-unitas-data.ts is generated from
   the owner's own texts). No kicker, caption or counter is added: the
   layout carries the structure (LABELS.md, 2026-10-23).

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
 * rows on hairlines, the label small over the figures, the two blows set
 * largest. A ミドル／ウルトラ value stands as its two figures under the forms'
 * names, set once over the sheet; a value of both forms spans the row. */
function Specs() {
  return (
    <div className="im-specs-sheet rxs-reveal">
      <p className="im-spec-forms" aria-hidden="true">
        <span>{FORM_LABELS.middle}</span>
        <span>{FORM_LABELS.ultra}</span>
      </p>
      <dl className="im-specs" aria-labelledby="mus-specs-title">
        {META_UNITAS_SAGA.specs.map((row) => (
          <div
            key={row.key}
            data-dual={"middle" in row || undefined}
            data-blow={["パンチ力", "キック力"].includes(row.key) || undefined}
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

/** The key visual, whole and from the edge of the window. */
function HeroVisual() {
  const image = metaUnitasImage("middle");
  return (
    <div className="mus-hero-visual" aria-hidden="true" data-ring-chain="off">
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

  const selectStage = useCallback((next: MetaUnitasStageKey, fromTabs: boolean) => {
    if (latestStageRef.current === next) return;
    // A railselect and the following click can share one layout. Ignore
    // the duplicate before changing the position saved by the first event.
    tabsAnchor.current = fromTabs ? (stageTabsRef.current?.getBoundingClientRect().top ?? null) : null;
    latestStageRef.current = next;
    setMetaUnitasStage(next);
    // No switch moves the page: note where #stages' panel stands.
    const panel = stagePanelRef.current?.getBoundingClientRect();
    panelAnchor.current =
      panel && panel.bottom > 0 && panel.top < window.innerHeight ? panel.top : null;
    setStageState(next);
    const animated = fromTabs && motionAllowed();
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
    (next: MetaUnitasStageKey) => selectStage(next, true),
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
  const stageImage = metaUnitasStageImage(stage, stage !== "middle");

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
        <div className="im-opening">
          <h1 id="mus-title" tabIndex={-1} data-skip-native-target="">
            <span className="im-rider">仮面ライダー</span>
            <span className="im-title">{heldName(riderName.replace(/^仮面ライダー/, ""))}</span>
          </h1>
          <p className="im-title-ultra mus-hero-ultra">{heldName(ultraName)}</p>
          <ol className="im-calls mus-calls" aria-label="変身音声">
            {META_UNITAS_CALL_LINES.map((units, index) => (
              <li key={index} data-chant={units.length > 1 || undefined}>
                <CallLine units={units} />
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* 01 — the overview, the specs and the comparison. */}
      <div className="im-rail">
        {/* ウルトラ stays beside 01's record while it reads (wide screens;
            decorative). */}
        <figure className="im-rail-art" aria-hidden="true" data-ring-chain="off">
          <img
            src={META_UNITAS_ARTWORK.ultra.src}
            srcSet={metaUnitasImage("ultra").srcSet}
            sizes="(min-width: 1100px) 46vw, (min-width: 780px) and (orientation: landscape) 46vw, (min-width: 720px) and (max-height: 480px) 46vw, 0px"
            alt=""
            width={META_UNITAS_ARTWORK.ultra.width}
            height={META_UNITAS_ARTWORK.ultra.height}
            loading="lazy"
            decoding="async"
          />
        </figure>
        <div className="im-rail-flow">
          <section
            id="overview"
            className="im-chapter im-overview"
            aria-labelledby="mus-overview-title"
          >
            <SagaSectionHeading variant="meta-unitas">
              <h2 id="mus-overview-title">概要</h2>
            </SagaSectionHeading>
            <div className="im-prologue rxs-reveal">
              <Lead body={META_UNITAS_SAGA.overview} className="mus-overview-copy" />
            </div>
          </section>

          <section id="specs" className="im-chapter im-sub" aria-labelledby="mus-specs-title">
            <h2 id="mus-specs-title" className="visually-hidden">
              スペック
            </h2>
            <Specs />
          </section>

          <section
            id="performance"
            className="im-chapter im-sub im-comparison"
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
      <section id="stages" className="im-chapter im-forms" aria-labelledby="mus-stages-title">
        <SagaSectionHeading variant="meta-unitas">
          <h2 id="mus-stages-title">形態段階</h2>
        </SagaSectionHeading>
        <div
          className="im-form-switcher rxs-reveal"
          style={{ ["--mus-accent" as string]: FORM_ACCENTS[stage] }}
        >
          <div
            ref={stagePanelRef}
            id="mus-stage-panel"
            className="mus-stage-panel"
            role="tabpanel"
            aria-labelledby={`mus-stage-tab-${stage}`}
            data-stage={stage}
            data-ring-chain="off"
          >
            <figure
              key={`${stage}-${entrance}`}
              data-entrance={(entrance > 0 && ignited !== entrance) || undefined}
            >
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
                    // Lazy for ミドル too: across an upright tablet it is a larger
                    // file than the hero's, and eager would fetch it at load.
                    loading="lazy"
                    decoding="async"
                  />
                </span>
              ))}
              {burning && stage === "ultra" ? (
                <MetaUnitasIgnition destinationRef={stageArtRef} onDone={endIgnition} />
              ) : null}
            </figure>
            <div key={`${stage}-copy`} className="im-form-copy">
              <h3>
                <span className="mus-bracket">《 </span>
                {heldName(activeStage.title)}
                <span className="mus-bracket"> 》</span>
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
      <section
        id="armor"
        className="im-chapter im-armour"
        aria-labelledby="mus-armor-title"
        data-ground="paper"
      >
        <SagaSectionHeading variant="meta-unitas">
          <h2 id="mus-armor-title">装甲・多腕支援機構</h2>
        </SagaSectionHeading>
        <Articles items={META_UNITAS_SAGA.armor} label="装甲・多腕支援機構" />
      </section>

      {/* 05 — 武装: the armaments. */}
      <section
        id="arsenal"
        className="im-chapter im-arsenal"
        aria-labelledby="mus-arsenal-title"
        data-ground="paper"
      >
        <SagaSectionHeading variant="meta-unitas">
          <h2 id="mus-arsenal-title">追加武装</h2>
        </SagaSectionHeading>
        <ul className="im-weapons mus-weapons" aria-label="追加武装">
          {META_UNITAS_SAGA.arsenal.map((weapon) => (
            <li key={weapon}>
              {/* One flex item: the name breaks only between its phrases. */}
              <span>{jp(weapon)}</span>
            </li>
          ))}
        </ul>
        <Lead body={META_UNITAS_SAGA.arsenalNote} className="rxs-reveal" />
      </section>

      {/* 06 — 能力: the abilities, then the systems they run on and the
          finishers (sub-chapters keep the chapter's number). */}
      <section
        id="abilities"
        className="im-chapter im-abilities"
        aria-labelledby="mus-abilities-title"
      >
        <SagaSectionHeading variant="meta-unitas">
          <h2 id="mus-abilities-title">固有能力</h2>
        </SagaSectionHeading>
        <Articles items={META_UNITAS_SAGA.abilities} label="固有能力" />
      </section>
      <section
        id="system"
        className="im-chapter im-sub im-system"
        aria-labelledby="mus-system-title"
      >
        <SagaSectionHeading variant="meta-unitas">
          <h2 id="mus-system-title">基幹システム</h2>
        </SagaSectionHeading>
        <Articles items={META_UNITAS_SAGA.systems} label="基幹システム" />
      </section>
      <section
        id="finishers"
        className="im-chapter im-sub im-finishers"
        aria-labelledby="mus-finishers-title"
      >
        <SagaSectionHeading variant="meta-unitas">
          <h2 id="mus-finishers-title">必殺技</h2>
        </SagaSectionHeading>
        <div className="im-finisher-list">
          {META_UNITAS_SAGA.finishers.map((finisher, index) => (
            <article key={finisher.name} className="im-finisher mus-finisher rxs-reveal">
              <span className="im-no" aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
              <h3>{jp(finisher.name)}</h3>
              <FinisherCalls name={finisher.name} calls={finisher.calls} />
              <Lead body={finisher.body} />
            </article>
          ))}
        </div>
      </section>

      <footer className="im-end" role="contentinfo">
        {/* The end card: ウルトラ whole (lazy; decorative), the name, then the
            ways on. */}
        <img
          className="im-end-figure"
          src={META_UNITAS_ARTWORK.ultra.src}
          srcSet={metaUnitasImage("ultra").srcSet}
          sizes="(max-width: 1099px) and (orientation: portrait) min(100vw, 853px), 66svh"
          alt=""
          aria-hidden="true"
          width={META_UNITAS_ARTWORK.ultra.width}
          height={META_UNITAS_ARTWORK.ultra.height}
          loading="lazy"
          decoding="async"
        />
        <span className="im-end-mark" aria-hidden="true">
          META UNITAS
        </span>
        <nav className="im-doors mus-end-doors" aria-label="ほかのページへ">
          <GuardedLink to="/riders/saga" assets={[]} className="pk-primary">
            <span>仮面ライダーサーガのページへ</span>
            <Arrow />
          </GuardedLink>
          <GuardedLink
            to="/far-from-saga"
            hash="top"
            assets={FAR_FROM_SAGA_ENTER_ASSETS}
            className="pk-text"
          >
            <span>ファーフロムサーガ</span>
            <i aria-hidden="true">↗</i>
          </GuardedLink>
          <GuardedLink
            to="/rexonance-saga"
            hash="top"
            assets={REXONANCE_SAGA_ENTER_ASSETS}
            className="pk-text"
          >
            <span>レクソナンスサーガ</span>
            <i aria-hidden="true">↗</i>
          </GuardedLink>
          <GuardedLink to="/world" hash="top" assets={WORLD_ENTER_ASSETS} className="pk-text">
            <Arrow back />
            <span>メインサイトへ戻る</span>
          </GuardedLink>
          <a href="#top" className="pk-text">
            <span>ページの先頭へ</span>
            <i aria-hidden="true">↑</i>
          </a>
        </nav>
      </footer>
      <PlateSheet />
    </main>
  );
}
