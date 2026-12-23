import { SagaSectionHeading } from "@/components/special/saga-section-heading";
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { withWordBreaks } from "@/lib/name-breaks";
import { GuardedLink } from "@/components/load-gate";
import { DisplayName } from "@/components/name-text";
import { FormSlider } from "@/components/special/form-slider";
import { SideMenuLayer } from "@/components/world/world-chrome";
import { useWorldMode } from "@/components/world/use-world-mode";
import { WORLD_ENTER_ASSETS } from "@/lib/asset-loader";
import { initRail } from "@/lib/liquid/boot.js";
import { SagaChapterHeader } from "@/components/special/saga-chapter-header";
import {
  ILLUSIONCULUM_ARTWORK,
  ILLUSIONCULUM_CUTOUT_SIZE,
  ILLUSIONCULUM_FORM_ORDER,
  ILLUSIONCULUM_HERO,
  illusionculumHeroImage,
  illusionculumCutout,
  illusionculumDetail,
  illusionculumImage,
  type IllusionculumFormKey,
} from "@/lib/illusionculum-saga-artwork";
import { warmRexonanceStages } from "@/lib/warm-rexonance-stages";
import { ILLUSIONCULUM_FORMS, ILLUSIONCULUM_SAGA, type IcArticle } from "./illusionculum-data";
import { IllusionculumComparison } from "./illusionculum-comparison";
import { IcDiagram, IcFinisherCalls, IcLead } from "./illusionculum-parts";
import { IllusionculumRail } from "./illusionculum-rail";
import { withCallBreaks } from "@/components/far-from-saga/far-from-phrase";
import { IllusionculumSuitUp } from "./illusionculum-suitup";
import { IllusionculumEntryTransition } from "./illusionculum-entry-transition";
import { IllusionculumProjection } from "./illusionculum-figures";
import { IllusionculumFormIgnition } from "./illusionculum-form-ignition";
import { getIllusionculumForm, setIllusionculumForm } from "@/lib/saga-form-selection";
import { useSceneLeft } from "./use-scene-left";

/* ILLUSIONCULUM SAGA special site (owner, 2026-10-23: 「イリュージョンクルム
   サーガを追加。レクソナンスを参考に。」).

   The Rexonance site's structure, as /far-from-saga carries it: the local bar
   with numbered chapters, a split hero (the key visual in its stage beside
   the name and the calls), then numbered chapters and the end card. Every
   word of record is the owner's (illusionculum-data.ts, verbatim); the
   shared special-site grammar (styles-rexonance-saga.css and the showcase
   sheets) draws the chrome, and styles-illusionculum-saga.css is this
   page's own composition, palette and motion — black metal, a gold
   skeleton, ice-blue crystal, ultramarine and the pink and violet light
   paths, deep crimson for ウルトラ — around the form's one idea: the
   projection and the real position split apart (ILLUSIONCULUM), with the two
   リアクター・モア in orbit.

   Chapters (the bar): 01 概要 (specs and the comparison as sub-chapters),
   02 変身 (the scroll suit-up, ending on the form chosen right after its
   runway), 03 形態, 04 装甲・外観, 05 専用武装, 06 能力 (必殺技 as its
   sub-chapter). The numerals are CSS counters over the chapters; a
   sub-chapter (.ics-subchapter) keeps its chapter's number.

   Every engine is a lazy chunk mounted after paint, only where motion is
   allowed. The chapter reveals are one IntersectionObserver armed after
   mount; the reduced-motion, forced-colour, economy and saving tiers rest
   everything fully drawn. */

const releaseControlFocus = (control: HTMLElement) => {
  window.requestAnimationFrame(() => {
    if (document.activeElement === control) control.blur();
  });
};

/** Whether the page may move (the Rexonance page's terms). */
function motionAllowed() {
  if (typeof window === "undefined") return false;
  return !(
    document.hidden ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
    window.matchMedia("(forced-colors: active)").matches ||
    document.documentElement.dataset.worldEffects === "economy"
  );
}

/** A deep link to one form: /illusionculum-saga#forms-ultra (and the others). */
const FORM_LINK = /^#forms-(standard|more|ultra|ultraMore)$/;

/** The pictures a switch can call for, warmed after the hero's standard. */
const FORM_WARM_ORDER = ["more", "ultra", "ultraMore"] as const;

const isUltra = (key: IllusionculumFormKey) => key === "ultra" || key === "ultraMore";

/** The names' parts for the type: 「仮面ライダー」 set small over the name, and
 * 「ウルトラ」 in its crimson (the owner's names, never reworded). */
const RIDER_PREFIX = "仮面ライダー";
const ULTRA_WORD = "ウルトラ";
const ultraStem = ILLUSIONCULUM_SAGA.ultraName.slice(0, -ULTRA_WORD.length);

/** An article's title in its 『』, each word whole on its line and the
 * brackets kept with the first and the last word (never a line of their own). */
function bracketed(title: string) {
  const words = title.split(/(?<=・)|(?<= )/u);
  return words.map((word, index) => (
    <Fragment key={index}>
      {index > 0 ? <wbr /> : null}
      <span className="ics-nb">
        {index === 0 ? <i aria-hidden="true">『</i> : null}
        {word}
        {index === words.length - 1 ? <i aria-hidden="true">』</i> : null}
      </span>
    </Fragment>
  ));
}

/** A record's articles (装甲・外観, 専用武装, 能力): the title, then the
 * owner's paragraphs; the first article of a chapter may carry a detail. */
function Articles({
  items,
  label,
  details = {},
}: {
  items: readonly IcArticle[];
  label: string;
  details?: Partial<Record<number, "helm" | "orb" | "legs">>;
}) {
  return (
    <div className="ics-articles" role="list" aria-label={label}>
      {items.map((item, index) => {
        const detail = details[index];
        const art = detail ? illusionculumDetail(detail) : null;
        return (
          <article
            key={item.title}
            className={`ics-article rxs-reveal${art ? " has-detail" : ""}`}
            role="listitem"
            data-detail={detail}
          >
            {art ? (
              <figure className="ics-detail" aria-hidden="true">
                <img
                  src={art.src}
                  alt=""
                  width={art.width}
                  height={art.height}
                  loading="lazy"
                  decoding="async"
                />
                <i />
              </figure>
            ) : null}
            <div className="ics-article-copy">
              <span className="ics-card-no" aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
              <h3 lang={/^[\x20-\x7e]+$/.test(item.title) ? "en" : undefined}>
                {bracketed(item.title)}
              </h3>
              <IcDiagram name={item.title} />
              <IcLead body={item.body} />
            </div>
          </article>
        );
      })}
    </div>
  );
}

/** The record's calls: chips in a numbered sequence (the order is the call's). */
function Calls({
  calls,
  label,
  className = "",
}: {
  calls: readonly string[];
  label: string;
  className?: string;
}) {
  return (
    <ol className={`ics-calls ${className}`.trim()} aria-label={label}>
      {calls.map((call, index) => (
        <li key={`${index}-${call}`} lang="en">
          <b>{withCallBreaks(call)}</b>
        </li>
      ))}
    </ol>
  );
}

/** The four forms as the shared slider's items (each its own light). */
const FORM_ITEMS = ILLUSIONCULUM_FORM_ORDER.map((key) => ({
  key,
  // The name breaks only at its seams (イリュージョン｜クルム), never mid-word.
  label: withWordBreaks(ILLUSIONCULUM_FORMS[key].label),
  accent: ILLUSIONCULUM_FORMS[key].accent,
}));

export function IllusionculumSaga() {
  useWorldMode();
  const [menuOpen, setMenuOpen] = useState(false);
  // The page's one form state: the selector after the suit-up's runway and
  // #forms' rail both choose it, and the runway ends on it.
  const [form, setFormState] = useState<IllusionculumFormKey>(getIllusionculumForm);
  // null until the page has decided (after mount): the motion tier keeps
  // the hero's orbs and projections hidden only while it is undecided.
  const [motionReady, setMotionReady] = useState<boolean | null>(null);
  const [entrance, setEntrance] = useState(0);
  // A switch into ウルトラ seen in the panel burns in red fire (owner,
  // 2026-11-20): the form it burns away from, for the new figure.
  const [ignition, setIgnition] = useState<{
    previous: IllusionculumFormKey;
    stage: IllusionculumFormKey;
  } | null>(null);
  const formArtRef = useRef<HTMLImageElement | null>(null);
  const pageRef = useRef<HTMLElement | null>(null);
  const formTabsRef = useRef<HTMLDivElement | null>(null);
  const formPanelRef = useRef<HTMLDivElement | null>(null);
  const latestForm = useRef<IllusionculumFormKey>(getIllusionculumForm());
  // The panel's place on screen before a switch (null when off screen): the
  // layout effect keeps it there, so no switch moves the page.
  const panelAnchor = useRef<number | null>(null);
  // Chosen on #forms' own selector, under the panel: the selector stays under
  // the finger instead (one form's words are longer than another's).
  const tabsAnchor = useRef<number | null>(null);

  const selectForm = useCallback((next: IllusionculumFormKey) => {
    const previous = latestForm.current;
    if (previous === next) return;
    latestForm.current = next;
    setIllusionculumForm(next);
    const panel = formPanelRef.current?.getBoundingClientRect();
    panelAnchor.current =
      panel && panel.bottom > 0 && panel.top < window.innerHeight ? panel.top : null;
    // Only where it is seen: a choice made in the suit-up or the comparison
    // with the panel off screen just swaps the picture.
    setIgnition(
      panelAnchor.current !== null && motionAllowed() && isUltra(next) && !isUltra(previous)
        ? { previous, stage: next }
        : null,
    );
    setFormState(next);
    if (motionAllowed()) setEntrance((count) => count + 1);
  }, []);
  const chooseHere = useCallback(
    (next: IllusionculumFormKey) => {
      tabsAnchor.current =
        next === latestForm.current
          ? null
          : (formTabsRef.current?.getBoundingClientRect().top ?? null);
      selectForm(next);
    },
    [selectForm],
  );

  useLayoutEffect(() => {
    const own = tabsAnchor.current;
    const before = own ?? panelAnchor.current;
    const held = own === null ? formPanelRef.current : formTabsRef.current;
    panelAnchor.current = tabsAnchor.current = null;
    if (before === null || !held) return;
    const delta = held.getBoundingClientRect().top - before;
    if (Math.abs(delta) >= 1) window.scrollBy({ top: delta, left: 0, behavior: "instant" });
  }, [form]);

  useSceneLeft(pageRef);

  // A deep link to one form selects it and opens #forms.
  useEffect(() => {
    let frame = 0;
    const follow = () => {
      window.cancelAnimationFrame(frame);
      const match = FORM_LINK.exec(window.location.hash);
      if (!match) return;
      selectForm(match[1] as IllusionculumFormKey);
      frame = window.requestAnimationFrame(() =>
        pageRef.current?.querySelector("#forms")?.scrollIntoView({ block: "start" }),
      );
    };
    follow();
    window.addEventListener("hashchange", follow);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", follow);
    };
  }, [selectForm]);

  // The other forms' pictures, decoded in idle time once #forms is near.
  useEffect(() => {
    const target = document.getElementById("forms");
    // Phones fetch a form's picture only when it is chosen (memory margin).
    if (!target || window.matchMedia("(max-width: 767px)").matches) return;
    const sources = FORM_WARM_ORDER.map((key) => ILLUSIONCULUM_ARTWORK[key].src);
    return warmRexonanceStages(target, sources, (source) => {
      const key = FORM_WARM_ORDER.find(
        (candidate) => ILLUSIONCULUM_ARTWORK[candidate].src === source,
      );
      return key ? illusionculumImage(key) : {};
    });
  }, []);

  // The liquid rail owns tap, long-press, drag and keyboard selection; React
  // mirrors the chosen index back into state.
  useEffect(() => {
    const rail = formTabsRef.current;
    if (!rail) return;
    const onSelect = (event: Event) => {
      const index = (event as CustomEvent<{ index?: number }>).detail?.index;
      const next = typeof index === "number" ? ILLUSIONCULUM_FORM_ORDER[index] : undefined;
      if (next) chooseHere(next);
    };
    rail.addEventListener("railselect", onSelect);
    const dispose = initRail(rail);
    return () => {
      rail.removeEventListener("railselect", onSelect);
      dispose?.();
    };
  }, [chooseHere]);

  // A choice made by the other selector moves this rail's lens too.
  useEffect(() => {
    formTabsRef.current?.dispatchEvent(new Event("liquidrelayout"));
  }, [form]);

  // The chapter reveals: armed after paint, only where motion is allowed.
  useEffect(() => {
    const page = pageRef.current;
    if (!page) return;
    const reveals = [...page.querySelectorAll<HTMLElement>(".rxs-reveal")];
    if (!motionAllowed() || !("IntersectionObserver" in window)) {
      reveals.forEach((element) => element.classList.add("is-visible"));
      setMotionReady(false);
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
      { rootMargin: "0px 0px 48px", threshold: 0 },
    );
    reveals.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, []);

  const active = ILLUSIONCULUM_FORMS[form];
  const activeArt = ILLUSIONCULUM_ARTWORK[form];
  const specs = ILLUSIONCULUM_SAGA.specs;

  return (
    <main
      ref={pageRef}
      id="top"
      className="rxs-page ics-page dg-focus-scope"
      data-command-special=""
      data-motion-ready={motionReady === null ? undefined : String(motionReady)}
      data-form={form}
      data-ultra={isUltra(form) ? "true" : undefined}
    >
      {/* Entry transition: prepared, renders nothing, never blocks paint. */}
      <IllusionculumEntryTransition />

      <SagaChapterHeader
        site="illusionculum"
        brand={
          <>
            <span lang="en">ILLUSIONCULUM</span>
            <b><DisplayName value="イリュージョンクルムサーガ" /></b>
          </>
        }
        open={menuOpen}
        onOpenChange={setMenuOpen}
      />

      <SideMenuLayer context="illusionculum" open={menuOpen} onOpenChange={setMenuOpen} />
      <IllusionculumRail />

      <section className="rxs-hero ics-hero" aria-labelledby="ics-title">
        <div className="rxs-hero-ambient" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
        <div className="rxs-hero-copy">
          <h1 id="ics-title" tabIndex={-1} data-skip-native-target="">
            {/* The owner's two names, unchanged: the prefix set small over
                the name, ウルトラ in its crimson (the words stay one text). */}
            <span className="ics-title-name">
              <span className="ics-title-prefix">{RIDER_PREFIX}</span>
              <DisplayName value={ILLUSIONCULUM_SAGA.name.slice(RIDER_PREFIX.length)} />
            </span>
            <span className="ics-title-ultra">
              <DisplayName value={ultraStem} />
              <span className="ics-ultra-word">{ULTRA_WORD}</span>
            </span>
          </h1>
          <Calls
            calls={ILLUSIONCULUM_SAGA.calls}
            label="イリュージョンクルムサーガ 変身音声"
            className="ics-hero-calls"
          />
          {/* The name's ghost behind the copy (decorative). */}
          <span className="ics-mark" aria-hidden="true">
            ILLUSIONCULUM
          </span>
        </div>
        {/* The key visual in its framed stage, as the other special sites
            show theirs (owner, 2026-10-24); the head stays in view. */}
        <div className="rxs-hero-visual ics-hero-visual" aria-hidden="true">
          <img
            className="ics-hero-figure"
            src={ILLUSIONCULUM_HERO.src}
            {...illusionculumHeroImage()}
            alt=""
            width={ILLUSIONCULUM_HERO.width}
            height={ILLUSIONCULUM_HERO.height}
            decoding="async"
            fetchPriority="high"
          />
        </div>
        <a className="rxs-scroll-cue ics-scroll-cue" href="#overview" aria-label="概要へ">
          <i aria-hidden="true" />
        </a>
      </section>

      {/* 01 — 概要: the owner's overview. */}
      <section
        id="overview"
        className="rxs-section ics-chapter ics-overview"
        aria-labelledby="ics-overview-title"
      >
        <SagaSectionHeading variant="illusionculum" number="01" plate="figure">
          <h2 id="ics-overview-title">概要</h2>
        </SagaSectionHeading>
        <div className="ics-overview-body">
          {/* The owner's first sentence leads; the rest, complete and in
              order, opens under 「詳しく」. The two pictures carry the idea:
              the dream's boundary and the way back, the projection split
              from the real body. */}
          <div className="ics-prose ics-lead rxs-reveal">
            <IcLead body={ILLUSIONCULUM_SAGA.overview} />
            <IcDiagram name="DREAM" className="is-wide" />
          </div>
          <IllusionculumProjection />
        </div>
      </section>

      {/* 01, continued — the spec sheet. The grid reads as specs; its name
          stays for assistive tech. */}
      <section
        id="specs"
        className="rxs-section ics-chapter ics-subchapter ics-specs-section"
        aria-labelledby="ics-specs-title"
      >
        <h2 id="ics-specs-title" className="ics-sr">
          スペック
        </h2>
        <dl className="ics-specs rxs-reveal" aria-labelledby="ics-specs-title">
          {specs.map((row) => (
            <div
              key={row.dt}
              // The canon prints the compute and control rows whole (『…』 inside them):
              // they span the sheet.
              data-wide={row.sub.length || row.dd.includes("『") ? "true" : undefined}
              data-long={!row.sub.length && row.dd.length > 11 ? "true" : undefined}
            >
              <dt>{row.dt}</dt>
              <dd>
                {/* The value breaks only after its ／, never mid-figure. */}
                <b>
                  {row.dd.split(/(?<=／)/).map((part) => (
                    <span key={part} className="ics-spec-part">
                      {part}
                    </span>
                  ))}
                </b>
                {row.sub.length ? (
                  <span className="ics-spec-sub">
                    {row.sub.map((item) => (
                      <span key={item} lang="en">
                        {item}
                      </span>
                    ))}
                  </span>
                ) : null}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {/* 01, continued — the comparison (the owner's tables and evaluation). */}
      <IllusionculumComparison form={form} onChoose={selectForm} />

      {/* 02 — 変身: the scroll suit-up, ending on the form chosen in the
          selector right after its runway. */}
      <IllusionculumSuitUp form={form} onChoose={selectForm} />

      {/* 03 — 形態: the four key visuals. */}
      <section
        id="forms"
        className="rxs-stages rxs-section ics-chapter ics-forms"
        aria-labelledby="ics-forms-title"
      >
        {/* The chapter's head over the selector, as every chapter's (the
            Far From and Meta Unitas #stages). */}
        <SagaSectionHeading variant="illusionculum" number="03">
          <h2 id="ics-forms-title">形態段階</h2>
        </SagaSectionHeading>
        <div className="rxs-stage-switcher ics-form-switcher rxs-reveal">
          <div
            ref={formPanelRef}
            id="ics-form-panel"
            className="rxs-stage-panel ics-form-panel"
            role="tabpanel"
            aria-labelledby={`ics-form-tab-${form}`}
            aria-live="polite"
            data-ignition={ignition?.stage === form ? form : undefined}
            style={{ ["--ics-accent" as string]: active.accent }}
          >
            {/* Keyed by form and switch: every switch mounts a fresh figure,
                so its projection resolves again each time. */}
            <figure key={`${form}-${entrance}`} data-entrance={entrance ? "true" : undefined}>
              <img
                className="ics-form-ghost is-a"
                src={activeArt.src}
                alt=""
                aria-hidden="true"
                width={activeArt.width}
                height={activeArt.height}
                {...illusionculumImage(form, true)}
                loading="lazy"
                decoding="async"
              />
              <img
                ref={formArtRef}
                className="ics-form-art"
                src={activeArt.src}
                {...illusionculumImage(form, form !== "standard")}
                alt={`${active.name}${form === "more" || form === "ultraMore" ? "（リアクター・モア展開）" : ""}`}
                width={activeArt.width}
                height={activeArt.height}
                // 04 FORMS is far below the hero, and its standard file is not
                // the hero's (hero-*.webp): eager would fetch a second copy at load.
                loading={ignition?.stage === form ? "eager" : "lazy"}
                decoding="async"
              />
              <i className="ics-form-scan" aria-hidden="true" />
              {ignition?.stage === form ? (
                <IllusionculumFormIgnition
                  previous={ignition.previous}
                  stage={form}
                  destinationRef={formArtRef}
                />
              ) : null}
            </figure>
            <div key={`${form}-copy`} className="ics-form-copy">
              {/* The plate names its form, as the siblings' #stages do; the
                  rider's full name stays for assistive tech. The ghost is the
                  same name, drawn (decorative). */}
              <span className="ics-form-mark" aria-hidden="true">
                {active.label}
              </span>
              <h3>
                <span aria-hidden="true">{withWordBreaks(active.label)}</span>
                <span className="ics-sr">{active.name}</span>
              </h3>
              <IcLead body={active.body} />
            </div>
          </div>

          {/* Under the picture and its words: the suit-up closes on the same
              four forms, and the two selectors never share a window. */}
          <FormSlider
            ref={formTabsRef}
            className="ics-form-tabs"
            items={FORM_ITEMS}
            value={form}
            onSelect={chooseHere}
            idPrefix="ics-form-tab"
            panelId="ics-form-panel"
            ariaLabel="イリュージョンクルムサーガの形態"
            onTabPointerUp={(event) => releaseControlFocus(event.currentTarget)}
          />
        </div>
      </section>

      {/* 04 — 装甲・外観. */}
      <section
        id="armour"
        className="rxs-section ics-chapter ics-armour"
        aria-labelledby="ics-armour-title"
      >
        <SagaSectionHeading variant="illusionculum" number="04" plate="helm">
          <h2 id="ics-armour-title">装甲・外観</h2>
        </SagaSectionHeading>
        <Articles items={ILLUSIONCULUM_SAGA.armour} label="装甲・外観" details={{ 0: "helm" }} />
      </section>

      {/* 05 — 専用武装. */}
      <section
        id="arsenal"
        className="rxs-section ics-chapter ics-arsenal"
        aria-labelledby="ics-arsenal-title"
      >
        <SagaSectionHeading variant="illusionculum" number="05" plate="orb">
          <h2 id="ics-arsenal-title">専用武装</h2>
        </SagaSectionHeading>
        <Articles
          items={ILLUSIONCULUM_SAGA.arsenal}
          label="専用武装"
          details={{ 0: "orb", 1: "legs" }}
        />
      </section>

      {/* 06 — 能力. */}
      <section
        id="abilities"
        className="rxs-section ics-chapter ics-abilities"
        aria-labelledby="ics-abilities-title"
      >
        <SagaSectionHeading variant="illusionculum" number="06" plate="reactor">
          <h2 id="ics-abilities-title">固有能力</h2>
        </SagaSectionHeading>
        <Articles items={ILLUSIONCULUM_SAGA.abilities} label="固有能力" />
      </section>

      {/* 06, continued — 必殺技, each with its calls. */}
      <section
        id="finishers"
        className="rxs-section ics-chapter ics-subchapter ics-finishers"
        aria-labelledby="ics-finishers-title"
      >
        <SagaSectionHeading variant="illusionculum">
          <h2 id="ics-finishers-title">必殺技</h2>
        </SagaSectionHeading>
        <div className="ics-finisher-list">
          {ILLUSIONCULUM_SAGA.finishers.map((finisher, index) => (
            <article key={finisher.name} className="ics-finisher rxs-reveal" data-rank={index + 1}>
              <span className="ics-card-no" aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
              <h3>
                <DisplayName value={finisher.name} />
              </h3>
              <IcFinisherCalls name={finisher.name} calls={finisher.calls} />
              <div className="ics-prose">
                <IcLead body={finisher.body} />
              </div>
            </article>
          ))}
        </div>
      </section>

      <footer className="rxs-footer ics-footer" role="contentinfo">
        {/* The name as the end card's watermark, as the Meta Unitas and
            Extreme end cards set theirs (decorative). */}
        <span className="ics-end-mark" aria-hidden="true">
          ILLUSIONCULUM
        </span>
        {/* The end card: ウルトラ with its リアクター・モア behind the last
            line (lazy; decorative). */}
        <img
          className="ics-end-figure"
          src={illusionculumCutout("ultraMore", 960)}
          srcSet={`${illusionculumCutout("ultraMore", 480)} 480w, ${illusionculumCutout("ultraMore", 960)} 960w`}
          sizes="(max-width: 767px) 160px, 40vw"
          alt=""
          aria-hidden="true"
          width={ILLUSIONCULUM_CUTOUT_SIZE.width}
          height={ILLUSIONCULUM_CUTOUT_SIZE.height}
          loading="lazy"
          decoding="async"
        />
        <p className="ics-footer-top">
          <a href="#top">
            <span>ページの先頭へ</span>
            <i aria-hidden="true">↑</i>
          </a>
        </p>
        {/* The hero carries the names; the end card keeps only its doors. */}
        <h2 className="ics-sr">{ILLUSIONCULUM_SAGA.ultraName}</h2>
        <GuardedLink to="/riders/saga" assets={[]}>
          <span>仮面ライダーサーガのページへ</span>
          <i aria-hidden="true">↗</i>
        </GuardedLink>
        <GuardedLink
          to="/world"
          hash="top"
          assets={WORLD_ENTER_ASSETS}
          className="rxs-footer-return"
        >
          <span>メインサイトへ戻る</span>
          <i aria-hidden="true">←</i>
        </GuardedLink>
      </footer>
    </main>
  );
}
