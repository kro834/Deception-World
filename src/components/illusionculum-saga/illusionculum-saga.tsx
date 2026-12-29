import { SagaSectionHeading } from "@/components/special/saga-section-heading";
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { withWordBreaks } from "@/lib/name-breaks";
import { GuardedLink } from "@/components/load-gate";
import { DisplayName } from "@/components/name-text";
import { PlateSheet } from "@/components/peak/plate-sheet";
import { FormSlider } from "@/components/special/form-slider";
import { UiVectorIcon } from "@/components/world/ui-vector-icon";
import { SideMenuLayer } from "@/components/world/world-chrome";
import { useWorldMode } from "@/components/world/use-world-mode";
import { WORLD_ENTER_ASSETS } from "@/lib/asset-loader";
import { initRail } from "@/lib/liquid/boot.js";
import { SagaChapterHeader } from "@/components/special/saga-chapter-header";
import {
  ILLUSIONCULUM_ARTWORK,
  ILLUSIONCULUM_ARTWORK_FOLDER,
  ILLUSIONCULUM_ARTWORK_WIDTHS,
  ILLUSIONCULUM_CUTOUT_SIZE,
  ILLUSIONCULUM_FORM_ORDER,
  ILLUSIONCULUM_FORM_STEMS,
  ILLUSIONCULUM_HERO,
  ILLUSIONCULUM_HERO_STEM,
  illusionculumHeroImage,
  illusionculumCutout,
  illusionculumImage,
  type IllusionculumFormKey,
} from "@/lib/illusionculum-saga-artwork";
import { warmRexonanceStages } from "@/lib/warm-rexonance-stages";
import { ILLUSIONCULUM_FORMS, ILLUSIONCULUM_SAGA, type IcArticle } from "./illusionculum-data";
import { IllusionculumComparison } from "./illusionculum-comparison";
import { hasIcDiagram, IcDiagram, IcFinisherCalls, IcLead } from "./illusionculum-parts";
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

/** The two figures the spec sheet sets largest. */
const BLOWS = new Set(["パンチ力", "キック力"]);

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

/** The three details are cut from the key visuals themselves (the stylesheet
 * holds the cuts), which alone have the pixels for them. `sizes` is the width
 * the whole key visual is drawn at: wide window, upright tablet, phone. */
const CUT_SIZES =
  "(min-width: 1100px) 62vw, (min-width: 780px) and (orientation: landscape) 62vw, (min-width: 720px) 100vw, 137vw";
const DETAILS = {
  helm: { stem: ILLUSIONCULUM_HERO_STEM, sizes: CUT_SIZES },
  orb: {
    stem: ILLUSIONCULUM_FORM_STEMS.more,
    sizes:
      "(min-width: 1100px) 45vw, (min-width: 780px) and (orientation: landscape) 45vw, 100vw",
  },
  legs: { stem: ILLUSIONCULUM_HERO_STEM, sizes: CUT_SIZES },
} as const;
const visualFile = (stem: string, width: number) =>
  `${ILLUSIONCULUM_ARTWORK_FOLDER}/${stem}-${width}.webp`;

/** A record's articles (装甲・外観, 専用武装, 能力): the picture where there is
 * one, from the edge of the window; the number and the name; the owner's
 * paragraphs; the mechanism, drawn. */
function Articles({
  items,
  label,
  details = {},
}: {
  items: readonly IcArticle[];
  label: string;
  details?: Partial<Record<number, keyof typeof DETAILS>>;
}) {
  return (
    <div className="im-articles" role="list" aria-label={label}>
      {items.map((item, index) => {
        const detail = details[index];
        const art = detail ? DETAILS[detail] : null;
        return (
          <article
            key={item.title}
            className="im-article rxs-reveal"
            role="listitem"
            data-art={detail}
            data-row={!detail && hasIcDiagram(item.title) ? "drawn" : undefined}
          >
            {art ? (
              <figure className="im-plate" aria-hidden="true" data-ring-chain="off">
                <img
                  src={visualFile(art.stem, 1280)}
                  srcSet={ILLUSIONCULUM_ARTWORK_WIDTHS.map(
                    (width) => `${visualFile(art.stem, width)} ${width}w`,
                  ).join(", ")}
                  sizes={art.sizes}
                  alt=""
                  width={1280}
                  height={1920}
                  loading="lazy"
                  decoding="async"
                />
              </figure>
            ) : null}
            <div className="im-article-name">
              <span className="im-no" aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
              <h3 lang={/^[\x20-\x7e]+$/.test(item.title) ? "en" : undefined}>
                {bracketed(item.title)}
              </h3>
            </div>
            <IcLead body={item.body} />
            <IcDiagram name={item.title} />
          </article>
        );
      })}
    </div>
  );
}

/** The record's calls, in their numbered order (the order is the call's). */
function Calls({ calls, label }: { calls: readonly string[]; label: string }) {
  return (
    <ol className="im-calls" aria-label={label}>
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

  const selectForm = useCallback((next: IllusionculumFormKey, fromTabs = false) => {
    const previous = latestForm.current;
    if (previous === next) return;
    // A railselect and its click can precede the same layout. Only a new
    // choice may replace the position saved for that layout.
    tabsAnchor.current = fromTabs ? (formTabsRef.current?.getBoundingClientRect().top ?? null) : null;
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
    (next: IllusionculumFormKey) => selectForm(next, true),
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

      {/* The opening and 01 share the key visual (owner, 2026-10-24): whole and
          from the edge of the window, nothing on it. On wide screens it stays
          beside the record while 01 reads. */}
      <div className="im-rail">
        <section className="rxs-hero ics-hero" aria-labelledby="ics-title">
          <div className="im-opening">
            <h1 id="ics-title" tabIndex={-1} data-skip-native-target="">
              {/* The owner's two names, unchanged: the prefix set small over
                  the name, ウルトラ in its crimson. */}
              <span className="im-title">
                <span className="im-rider">{RIDER_PREFIX}</span>
                <DisplayName value={ILLUSIONCULUM_SAGA.name.slice(RIDER_PREFIX.length)} />
              </span>
              <span className="im-title-ultra">
                <DisplayName value={ultraStem} />
                <span className="im-ultra-word">{ULTRA_WORD}</span>
              </span>
            </h1>
            <Calls calls={ILLUSIONCULUM_SAGA.calls} label="イリュージョンクルムサーガ 変身音声" />
            {/* The name's outline (decorative). */}
            <span className="im-mark" aria-hidden="true">
              ILLUSIONCULUM
            </span>
            <a className="im-cue" href="#overview" aria-label="概要へ">
              <i aria-hidden="true" />
            </a>
          </div>
        </section>
        <div className="rxs-hero-visual ics-hero-visual" aria-hidden="true" data-ring-chain="off">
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

        {/* 01 — 概要: the owner's overview. */}
        <section
          id="overview"
          className="im-chapter im-overview"
          aria-labelledby="ics-overview-title"
        >
          <SagaSectionHeading variant="illusionculum" number="01">
            <h2 id="ics-overview-title">概要</h2>
          </SagaSectionHeading>
          {/* The owner's first sentence leads; the rest, complete and in
              order, opens under 「詳しく」. The two pictures carry the idea:
              the dream's boundary and the way back, the projection split
              from the real body. */}
          <div className="im-prologue rxs-reveal">
            <IcLead body={ILLUSIONCULUM_SAGA.overview} />
            <IcDiagram name="DREAM" />
          </div>
          <IllusionculumProjection />
        </section>

        {/* 01, continued — the spec sheet. The rows read as specs; its name
            stays for assistive tech. */}
        <section id="specs" className="im-chapter im-sub" aria-labelledby="ics-specs-title">
          <h2 id="ics-specs-title" className="ics-sr">
            スペック
          </h2>
          <dl className="im-specs rxs-reveal" aria-labelledby="ics-specs-title">
            {specs.map((row) => (
              <div
                key={row.dt}
                data-blow={BLOWS.has(row.dt) || undefined}
                // The canon prints the compute and control rows whole (『…』 inside them):
                // they span the sheet.
                data-wide={row.sub.length > 0 || row.dd.includes("『") || undefined}
              >
                <dt>{row.dt}</dt>
                <dd>
                  {/* The value breaks only after its ／, never mid-figure. */}
                  <b>
                    {row.dd.split(/(?<=／)/).map((part) => (
                      <span key={part} className="im-spec-part">
                        {part}
                      </span>
                    ))}
                  </b>
                  {row.sub.length ? (
                    <span className="im-spec-sub">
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
      </div>

      {/* 02 — 変身: the scroll suit-up, ending on the form chosen in the
          selector right after its runway. */}
      <IllusionculumSuitUp form={form} onChoose={selectForm} />

      {/* 03 — 形態: the four key visuals. */}
      <section id="forms" className="im-chapter im-forms" aria-labelledby="ics-forms-title">
        <SagaSectionHeading variant="illusionculum" number="03">
          <h2 id="ics-forms-title">形態段階</h2>
        </SagaSectionHeading>
        <div className="im-form-switcher rxs-reveal">
          <div
            ref={formPanelRef}
            id="ics-form-panel"
            className="rxs-stage-panel ics-form-panel"
            role="tabpanel"
            aria-labelledby={`ics-form-tab-${form}`}
            aria-live="polite"
            data-ignition={ignition?.stage === form ? form : undefined}
            data-ring-chain="off"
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
            <div key={`${form}-copy`} className="im-form-copy">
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
        className="im-chapter im-armour"
        aria-labelledby="ics-armour-title"
      >
        <SagaSectionHeading variant="illusionculum" number="04">
          <h2 id="ics-armour-title">装甲・外観</h2>
        </SagaSectionHeading>
        <Articles items={ILLUSIONCULUM_SAGA.armour} label="装甲・外観" details={{ 0: "helm" }} />
      </section>

      {/* 05 — 専用武装. */}
      <section
        id="arsenal"
        className="im-chapter im-arsenal"
        aria-labelledby="ics-arsenal-title"
      >
        <SagaSectionHeading variant="illusionculum" number="05">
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
        className="im-chapter im-abilities"
        aria-labelledby="ics-abilities-title"
      >
        <SagaSectionHeading variant="illusionculum" number="06">
          <h2 id="ics-abilities-title">固有能力</h2>
        </SagaSectionHeading>
        <Articles items={ILLUSIONCULUM_SAGA.abilities} label="固有能力" />
      </section>

      {/* 06, continued — 必殺技, each with its calls. */}
      <section
        id="finishers"
        className="im-chapter im-sub im-finishers"
        aria-labelledby="ics-finishers-title"
      >
        <SagaSectionHeading variant="illusionculum">
          <h2 id="ics-finishers-title">必殺技</h2>
        </SagaSectionHeading>
        <div className="im-finisher-list">
          {ILLUSIONCULUM_SAGA.finishers.map((finisher, index) => (
            <article key={finisher.name} className="im-finisher rxs-reveal">
              <span className="im-no" aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
              <h3>
                <DisplayName value={finisher.name} />
              </h3>
              <IcFinisherCalls name={finisher.name} calls={finisher.calls} />
              <IcLead body={finisher.body} />
            </article>
          ))}
        </div>
      </section>

      <footer className="im-end" role="contentinfo">
        {/* The end card: ウルトラ with its リアクター・モア, whole (lazy;
            decorative), its name's outline, then the ways on. */}
        <img
          className="im-end-figure"
          src={illusionculumCutout("ultraMore", 960)}
          srcSet={`${illusionculumCutout("ultraMore", 480)} 480w, ${illusionculumCutout("ultraMore", 960)} 960w`}
          sizes="(max-width: 1099px) min(100vw, 62svh), 66svh"
          alt=""
          aria-hidden="true"
          width={ILLUSIONCULUM_CUTOUT_SIZE.width}
          height={ILLUSIONCULUM_CUTOUT_SIZE.height}
          loading="lazy"
          decoding="async"
        />
        <span className="im-end-mark" aria-hidden="true">
          ILLUSIONCULUM
        </span>
        <h2 className="ics-sr">{ILLUSIONCULUM_SAGA.ultraName}</h2>
        <ul className="im-doors">
          <li>
            <GuardedLink to="/riders/saga" assets={[]} className="pk-primary">
              仮面ライダーサーガのページへ
              <UiVectorIcon kind="arrow-right" className="pk-arrow" />
            </GuardedLink>
          </li>
          <li>
            <GuardedLink to="/world" hash="top" assets={WORLD_ENTER_ASSETS} className="pk-text">
              <UiVectorIcon kind="arrow-left" />
              メインサイトへ戻る
            </GuardedLink>
          </li>
          <li>
            <a href="#top" className="pk-text">
              ページの先頭へ
              <i aria-hidden="true">↑</i>
            </a>
          </li>
        </ul>
      </footer>
      <PlateSheet />
    </main>
  );
}
