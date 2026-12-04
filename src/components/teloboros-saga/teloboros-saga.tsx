import { Fragment, useEffect, useRef, useState } from "react";
import { GuardedLink } from "@/components/load-gate";
import { SagaChapterToggle } from "@/components/special/saga-chapter-header";
import { SagaChapterMap } from "@/components/special/saga-chapter-map";
import { SideMenuLayer, SideMenuTrigger } from "@/components/world/world-chrome";
import { useWorldMode } from "@/components/world/use-world-mode";
import { WORLD_ENTER_ASSETS } from "@/lib/asset-loader";
import { mountLocalNavCurrent } from "@/lib/local-nav-current";
import { nameWords } from "@/lib/name-breaks";
import { mountTeloborosSparkle } from "@/lib/teloboros-sparkle";
import { ultraStarsAllowed, useUltraStars } from "./teloboros-ultra";
import { SPECIAL_SITE_SECTIONS } from "@/lib/special-site-sections";
import { TELOBOROS_FORMS, TELOBOROS_PORTRAIT_SIZES, TELOBOROS_TRIO_ID, type TeloborosForm } from "@/lib/teloboros-artwork";
import { TeloborosAssembly } from "./teloboros-assembly";
import { TeloborosArchive, TeloborosSpecs } from "./teloboros-archive";
import { TeloborosFinishers } from "./teloboros-finishers";
import { TeloborosForms } from "./teloboros-forms";
import { TeloborosTrio } from "./teloboros-trio";
import { QuasarDisk, QuasarLimb } from "./teloboros-quasar";
import { OVERVIEW, OVERVIEW_HEADING, TELOBOROS_NAMES, TRANSFORMATION_CALL } from "./teloboros-record";

const formKeys = ["max", "ultra"] as const;
const sections = SPECIAL_SITE_SECTIONS.teloboros.filter(([id]) => id !== "top");
const chapters = sections.map(([id, label], index) => ({
  href: `#${id}`,
  label,
  number: String(index + 1).padStart(2, "0"),
}));
// The forms chapter runs on through the block that follows it (the two other
// wearers, 2026-12-04): the bar keeps that chapter circled there, instead of
// circling none (the shared rule of local-nav-current.ts).
const CHAPTER_THROUGH: Partial<Record<string, string>> = { "#forms": TELOBOROS_TRIO_ID };

// The name as the owner wrote it in the record's first 《\u3000…\u3000》 line
// (2026-12-03), its full-width space kept.
const SERIES = "仮面ライダー";
const FULL_NAME = TELOBOROS_NAMES[0].replace(/^《\u3000|\u3000》$/g, "");
const RIDER_NAME = FULL_NAME.slice(SERIES.length);
// Lines break only between the name's words (the site's shared name rule),
// never inside one; the words keep every character, the space included.
const RIDER_NAME_WORDS = nameWords(RIDER_NAME).map((word) => word.text);
const RIDER_LINEAGE = RIDER_NAME_WORDS.slice(0, -1);
const FORM_NAME = RIDER_NAME_WORDS.at(-1);

function Hero({ form, choose }: { form: TeloborosForm; choose: (form: TeloborosForm) => void }) {
  const [displayed, setDisplayed] = useState<TeloborosForm>("max");
  const [failed, setFailed] = useState<TeloborosForm | null>(null);
  const [attempt, setAttempt] = useState(0);
  const artRef = useRef<HTMLElement>(null);
  const [leaving, setLeaving] = useState<TeloborosForm | null>(null);
  const leaveTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(leaveTimer.current), []);
  // マックス's portrait is in the server HTML. If it fails before hydration,
  // React attaches onError too late to hear it and the hero keeps a broken
  // image with no retry; read the element once instead.
  useEffect(() => {
    const image = artRef.current?.querySelector<HTMLImageElement>("img");
    if (image?.complete && image.naturalWidth === 0 && image.getAttribute("src")) setFailed("max");
  }, []);
  const shownRef = useRef<TeloborosForm>("max");
  // The change into ウルトラ: the stars of the universe gather on the
  // figure (owner, 2026-12-03); back to マックス they disperse, calmly.
  const stars = useUltraStars();
  const wanted = useRef<TeloborosForm>(form);
  useEffect(() => {
    wanted.current = form;
    // Chosen back before the change landed: it stops, nothing swaps.
    if (form === displayed && shownRef.current !== form) {
      shownRef.current = form;
      stars.stop();
    } else if (form !== displayed && form === leaving && shownRef.current !== form) {
      // Chosen back while the old picture is still fading out: that <img>
      // stays mounted and loaded, so no load event will come to show it.
      show(form);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `show` reads refs only
  }, [form, displayed, leaving, stars]);
  // The new form fades in over the old one, which stays under it until then.
  const commit = (key: TeloborosForm, from: TeloborosForm) => {
    if (from !== key) setLeaving(from);
    setDisplayed(key);
    window.clearTimeout(leaveTimer.current);
    leaveTimer.current = window.setTimeout(() => setLeaving(null), 520);
  };
  const show = (key: TeloborosForm) => {
    const from = shownRef.current;
    shownRef.current = key;
    const figure = artRef.current;
    if (from === key || !figure || !ultraStarsAllowed()) {
      commit(key, from);
      return;
    }
    stars.play({
      kind: key === "ultra" ? "gather" : "disperse",
      figure,
      fit: "cover",
      positionY: 0,
      natural: { width: 1086, height: 1448 },
      target: TELOBOROS_FORMS.ultra.portrait,
      core: [0.52, 0.31],
      swap: () => {
        if (wanted.current === key) commit(key, from);
      },
    });
  };
  const art = TELOBOROS_FORMS[displayed];
  return (
    <section className="tb-hero" aria-labelledby="main" data-form={displayed}>
      <div className="tb-hero-layout tb-inner">
        <div className="tb-hero-copy">
          <h1 id="main" tabIndex={-1}>
            <span className="tb-ja-name">
              <span className="tb-rider-series">{SERIES}</span>
              <span className="tb-rider-name">
                <span className="tb-lineage">
                  {RIDER_LINEAGE.map((word, index) => (
                    <Fragment key={word}>{index > 0 && <wbr />}<span className="tb-name-word">{word}</span></Fragment>
                  ))}
                </span>
                <span className="tb-form-name">{FORM_NAME}</span>
              </span>
            </span>
            <span className="tb-wordmark" lang="en" aria-hidden="true"><span>REXONANCE SAGA</span>{" "}<i>S-QUASAR</i></span>
          </h1>
          <p className="tb-lead">「限界なき<wbr />純粋速度」と<wbr />「戦場全域の<wbr />{/* the closing 」。 stays with its phrase: WebKit may otherwise start a line with 。 */}<span className="tb-keep">同時制御」。</span></p>
        </div>
        <QuasarDisk layer="back" form={displayed} />
        <figure className="tb-hero-art" ref={artRef}>
          {formKeys.filter(key => key === displayed || key === form || key === leaving).map(key => {
            const source = TELOBOROS_FORMS[key];
            return (
              <img key={key + (key === form ? attempt : 0)} src={source.portrait}
                srcSet={source.srcSet} sizes={TELOBOROS_PORTRAIT_SIZES}
                width={1086} height={1448} decoding="async" fetchPriority="high"
                alt={source.alt} aria-hidden={key !== displayed} data-visible={key === displayed}
                data-leaving={key === leaving && key !== displayed ? "" : undefined}
                onLoad={() => { if (key === form) { show(key); setFailed(null); } }}
                onError={() => { if (key === form) setFailed(key); }} />
            );
          })}
        </figure>
        <QuasarDisk layer="front" form={displayed} />
        <div className="tb-hero-controls">
          <div className="tb-hero-selection">
            <div className="tb-form-pick" role="group" aria-label="表示する形態">
              {formKeys.map(key => <button key={key} type="button" aria-pressed={form === key}
                onClick={() => choose(key)}><i aria-hidden="true" />{TELOBOROS_FORMS[key].label}</button>)}
            </div>
            <div className="tb-speed" aria-live="polite">
              <span>100 m</span><strong>{art.sprint}</strong><span>秒</span>
            </div>
          </div>
          {failed === form && <button className="tb-art-retry" type="button" onClick={(event) => {
            // The retry leaves with the failure: keep a keyboard reader's focus
            // on the form it retried, not on the page body.
            if (document.activeElement === event.currentTarget)
              event.currentTarget.parentElement
                ?.querySelector<HTMLButtonElement>('.tb-form-pick [aria-pressed="true"]')
                ?.focus({ preventScroll: true });
            setFailed(null); setAttempt(value => value + 1);
          }}>原画を再読み込み</button>}
          <div className="tb-hero-actions">
            <a className="tb-hero-link" href="#assembly">ナノマシン装着を操作 <span aria-hidden="true">↓</span></a>
            <a className="tb-hero-compare" href="#performance">性能比較 <span aria-hidden="true">↘</span></a>
          </div>
        </div>
      </div>
    </section>
  );
}

export function TeloborosSaga() {
  useWorldMode();
  const [menuOpen, setMenuOpen] = useState(false);
  const [form, setForm] = useState<TeloborosForm>("max");
  const nav = useRef<HTMLElement>(null);
  useEffect(() => mountLocalNavCurrent(nav.current), []);
  const page = useRef<HTMLElement>(null);
  useEffect(() => (page.current ? mountTeloborosSparkle(page.current) : undefined), []);
  return (
    <main id="top" ref={page} className="tb-page dg-focus-scope">
      <header className="tb-nav-shell">
        <div className="tb-nav-bar">
          <GuardedLink className="tb-world-back" to="/world" hash="top" assets={WORLD_ENTER_ASSETS}
            aria-label="ディセプションワールドへ戻る"><span aria-hidden="true">←</span> Deception World</GuardedLink>
          <nav ref={nav} id="tb-chapters" className="tb-chapters" aria-label={RIDER_NAME + "の章"}>
            {chapters.map(({ href, label }) => (
              <a href={href} key={href} data-local-nav-through={CHAPTER_THROUGH[href]}>{label}</a>
            ))}
          </nav>
          {/* Under 340 px six chapter names no longer stand apart: the bar then
              shows the chapter in view and this opens the list (the sister bars' pattern). */}
          <SagaChapterToggle navId="tb-chapters" compact="(max-width: 339.98px)" />
          <SideMenuTrigger open={menuOpen} onOpenChange={setMenuOpen} />
        </div>
        <i className="tb-trail" aria-hidden="true"><i /></i>
      </header>
      <SideMenuLayer context="teloboros" open={menuOpen} onOpenChange={setMenuOpen} />
      <Hero form={form} choose={setForm} />
      <div className="tb-reading-band">
        <QuasarLimb dip="down" tone="night" />
        <SagaChapterMap className="tb-chapter-map tb-inner" label="エスクエーサーの章案内" chapters={chapters} />
        <section className="tb-overview tb-inner" id="overview" aria-labelledby="tb-overview-title">
          <div className="tb-overview-intro">
            <h2 id="tb-overview-title">{OVERVIEW_HEADING}</h2>
            <p>{OVERVIEW[0]}</p>
            <details><summary>形態の成り立ちを読む</summary>
              {OVERVIEW.slice(1).map(text => <p key={text}>{text}</p>)}
            </details>
          </div>
          <div className="tb-call">
            <img className="tb-call-art" src="/teloboros-saga/bit.webp" width={112} height={112} alt="" loading="lazy" decoding="async" />
            <h3>変身コール</h3>
            <ol lang="en">{TRANSFORMATION_CALL.map(call => <li key={call}>{call}</li>)}</ol>
          </div>
        </section>
        <QuasarLimb dip="up" tone="night" />
      </div>
      <TeloborosAssembly form={form} onFormChange={setForm} />
      <TeloborosForms form={form} onFormChange={setForm} />
      <TeloborosTrio />
      <div className="tb-instrument-band">
        <QuasarLimb dip="down" tone="line" />
        <TeloborosSpecs form={form} />
      </div>
      <TeloborosFinishers form={form} />
      <div className="tb-reading-band">
        <QuasarLimb dip="down" tone="night" />
        <TeloborosArchive />
        <QuasarLimb dip="up" tone="night" />
      </div>
      <footer className="tb-footer tb-inner">
        <span className="tb-footer-figure" aria-hidden="true">
          {/* The closing figure is the chosen form too. */}
          <img className="tb-footer-art" src={form === "ultra" ? "/teloboros-saga/ultra-armor.webp" : "/teloboros-saga/armor.webp"} width={1024} height={1536} alt=""
            loading="lazy" decoding="async" />
        </span>
        <GuardedLink to="/riders/saga" assets={[]} className="tb-dossier-link">
          月城悠真の人物資料へ <span aria-hidden="true">↗</span>
        </GuardedLink>
        <GuardedLink to="/world" hash="top" assets={WORLD_ENTER_ASSETS}>ディセプションワールドへ戻る</GuardedLink>
        <a href="#top">ページの先頭へ ↑</a>
      </footer>
    </main>
  );
}
