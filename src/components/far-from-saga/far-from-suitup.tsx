import { requestAssemblyRestart } from "@/lib/rexonance-assembly-replay";
import { useLocalAssemblyChoice } from "@/components/special/use-local-assembly-choice";
import { AssemblyComparisonLink } from "@/components/special/assembly-comparison-link";
import { memo, useEffect, useRef, useState, type RefObject } from "react";
import { FormSlider } from "@/components/special/form-slider";
import { initRail } from "@/lib/liquid/boot.js";
import {
  FAR_FROM_ASSEMBLY_FORMS,
  FAR_FROM_ASSEMBLY_PARTS,
  FAR_FROM_ASSEMBLY_PHASES,
  FAR_FROM_SUIT_CALLS,
  farFromCallUnits,
  farFromEvolveLabel,
  farFromRunwayForm,
  mountFarFromAssembly,
  type FarFromAssemblyForm,
} from "@/lib/far-from-assembly";
import { FAR_FROM_SUIT_SIZE } from "@/lib/far-from-stage";
import {
  FAR_FROM_SUIT_DRIVER_STANDIN,
  FAR_FROM_SUIT_FIGURE,
  FAR_FROM_SUIT_FORMS,
  FAR_FROM_SUIT_UNDERSUIT,
} from "@/lib/far-from-suit";
import { farFromUltraSrc } from "@/lib/far-from-ultra-art";
import { FAR_FROM_SAGA } from "@/components/final-stage/final-stage-data";
import { AssemblyMovie } from "@/components/rexonance-saga/rexonance-assembly-movie";

/* FAR FROM SAGA — #suitup, the scroll suit-up (2026-10-22).

   The Rexonance runway (rexonance-saga.tsx, .rzn-suitup) on this page: the
   same frame, layers and HUD (the engine reads them by their rzn- classes
   and flags), FAR FROM's call, parts and stamp, styled by
   styles-far-from-suitup.css. src/lib/far-from-assembly.ts mounts the
   scene on the runway under the motion gate; without it the runway is one
   screen with the finished figure and every line lit.

   The form it ends on (owner, 2026-10-23: 「変身スクロールの後にミドルから
   ウルトラまでのセレクターを置いて…レクソナンスの特設ページと同様の仕組み」):
   the selector right after the runway picks ミドル … ウルトラ, the page's
   one stage state (shared with #stages), and the runway's data-form follows
   it as on the Rexonance page. ウルトラ assembles from the undersuit and
   the earlier forms follow their authored chain through ミドル. */

const LOAD_COPY: Record<string, string> = {
  waiting: "表示設定に合わせて変身演出を準備します。",
  loading: "装甲の素材を読み込んでいます。",
  preparing: "装甲とナノマシンの配置を準備しています。",
  ready: "準備完了。下へ進むと装着、上へ戻ると分解します。",
  error: "素材を読み込めませんでした。接続を確認して再試行できます。",
  static:
    "現在は完成図を表示しています。動きを減らす設定や省エネ表示では、変身アニメーションを省略します。",
};
const COMPLETE_COPY = "装着完了。上へ戻ると分解します。";

const assemblyStatus = (load: string, motionShown: boolean) => {
  const key = load === "static" && motionShown ? "waiting" : load;
  return LOAD_COPY[key] || LOAD_COPY.waiting;
};

const SUIT_UP_LINES = FAR_FROM_SUIT_CALLS.map((call) => farFromCallUnits(call));

/** The still tiers' picture: the chosen form, finished (the same frame). */
const STILLS: Record<FarFromAssemblyForm, string> = {
  middle: FAR_FROM_SUIT_FIGURE,
  high: FAR_FROM_SUIT_FORMS.high,
  xhigh: FAR_FROM_SUIT_FORMS.xhigh,
  max: FAR_FROM_SUIT_FORMS.max,
  ultra: farFromUltraSrc("interface", 768),
};

/** Where "watch the change" lands on the runway's progress: just before the
 * seal, so the lock, the ignition and the chosen form's change play next
 * (the engine's ASSEMBLY_BEATS.seal starts at .86). */
const REPLAY_AT = 0.835;

/** The still tiers' crossfade between forms (ms; the sheet's
 * --ffs-still-fade is the same). */
export const STILL_FADE_MS = 240;

const FORM_LABELS = FAR_FROM_ASSEMBLY_FORMS.map((key) => FAR_FROM_SAGA.stages[key].label);

/** The ending's sentence: which forms the end of the scroll runs through. */
function endingLine(form: FarFromAssemblyForm) {
  if (form === "ultra") return "アンダースーツから直接ウルトラを装着します。";
  const index = FAR_FROM_ASSEMBLY_FORMS.indexOf(form);
  if (index <= 0) return `装着の最後は、${FORM_LABELS[0]}で完了します。`;
  const path = FORM_LABELS.slice(1, index + 1).join("、");
  return index === 1
    ? `${FORM_LABELS[0]}の装着後、${path}へ移行して完了します。`
    : `${FORM_LABELS[0]}の装着後、${path}の順に移行して完了します。`;
}

/** Scrolls the page to the runway's last beats (the still tiers: to the
 * runway itself). Smooth only where motion is allowed. */
const isUltra = (form: FarFromAssemblyForm) => form === "ultra";

function watchEnding(runway: HTMLElement | null, form: FarFromAssemblyForm) {
  if (!runway) return;
  if (isUltra(form) && requestAssemblyRestart(runway)) return;
  const frame = runway.querySelector<HTMLElement>(".rzn-frame");
  const smooth =
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches &&
    document.documentElement.dataset.worldEffects !== "economy";
  const behavior: ScrollBehavior = smooth ? "smooth" : "auto";
  const travel = frame ? runway.offsetHeight - frame.offsetHeight : 0;
  if (!frame || travel <= 0) {
    runway.scrollIntoView({ behavior, block: "start" });
    return;
  }
  const pinTop = Number.parseFloat(window.getComputedStyle(frame).top) || 0;
  const top = runway.getBoundingClientRect().top + window.scrollY - pinTop + travel * (isUltra(form) ? 0 : REPLAY_AT);
  window.scrollTo({ top: Math.max(0, Math.round(top)), behavior });
}

/** The runway's script for assistive technology, and its status. */
function FarFromAssemblyGuide({ runwayRef }: { runwayRef: RefObject<HTMLDivElement | null> }) {
  const [load, setLoad] = useState("waiting");
  const [scene, setScene] = useState({ motion: false, complete: false });
  useEffect(() => {
    const runway = runwayRef.current;
    if (!runway) return;
    const update = () => {
      const next = runway.dataset.rznLoad || "waiting";
      const motion = runway.hasAttribute("data-rzn-state");
      const complete =
        next === "ready" && (runway.dataset.rznFormComplete === "true" || false);
      setLoad(next);
      setScene((current) =>
        current.motion === motion && current.complete === complete ? current : { motion, complete },
      );
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(runway, {
      attributes: true,
      attributeFilter: ["data-rzn-load", "data-rzn-state", "data-rzn-phase", "data-rzn-form-complete"],
    });
    return () => observer.disconnect();
  }, [runwayRef]);
  // The retry button leaves with the error: keep a keyboard reader's focus
  // in the chapter (the form chosen after the runway), not on the page.
  const retryFocus = useRef(false);
  useEffect(() => {
    if (load === "error" || !retryFocus.current) return;
    retryFocus.current = false;
    if (document.activeElement && document.activeElement !== document.body) return;
    runwayRef.current
      ?.closest("section")
      ?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
      ?.focus({ preventScroll: true });
  }, [load, runwayRef]);
  const status = assemblyStatus(load, scene.motion);
  // Owner (2026-10-23): no secondary labels. The runway shows its own state
  // (the undersuit while it prepares, the scroll's armour after); the status
  // stays a live region for assistive tech and is seen only when the
  // material fails, beside its retry.
  return (
    <div className="ffs-assembly-guide">
      <p
        className={`ffs-assembly-status${load === "error" ? "" : " visually-hidden"}`}
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {status}
      </p>
      <div className="rxk-sr">
        <ol aria-label="装着の流れ">
          {FAR_FROM_ASSEMBLY_PHASES.map(({ phase, step, label }) => (
            <li key={phase}>
              {step} {label}
            </li>
          ))}
        </ol>
        <ol aria-label="変身音声">
          {/* The call opens and closes on FAR FROM DEUS！: keyed by place. */}
          {FAR_FROM_SAGA.calls.map((call, index) => (
            <li key={`${index}-${call}`}>{call}</li>
          ))}
        </ol>
        <p role="status" aria-live="polite" aria-atomic="true">
          {scene.complete ? COMPLETE_COPY : ""}
        </p>
      </div>
      {load === "error" ? (
        <div className="ffs-assembly-controls">
          <button
            type="button"
            onClick={(event) => {
              retryFocus.current = document.activeElement === event.currentTarget;
              runwayRef.current?.dispatchEvent(new Event("rexonance:assembly-retry"));
            }}
          >
            素材を再読み込み
          </button>
        </div>
      ) : null}
    </div>
  );
}

export const FarFromSuitUp = memo(function FarFromSuitUp({
  stage,
  onChoose,
}: {
  stage: FarFromAssemblyForm;
  onChoose: (stage: FarFromAssemblyForm) => void;
}) {
  const runwayRef = useRef<HTMLDivElement | null>(null);
  const tabsRef = useRef<HTMLDivElement | null>(null);
  const chooseLocally = useLocalAssemblyChoice(runwayRef, stage, onChoose, isUltra);
  useEffect(() => mountFarFromAssembly(runwayRef.current), []);
  // The selector is a liquid rail (tap, long-press, drag, arrow keys), as
  // #stages' rail is; React mirrors the chosen index into the page's state.
  useEffect(() => {
    const rail = tabsRef.current;
    if (!rail) return;
    const onSelect = (event: Event) => {
      const index = (event as CustomEvent<{ index?: number }>).detail?.index;
      const next = typeof index === "number" ? FAR_FROM_ASSEMBLY_FORMS[index] : undefined;
      if (next) chooseLocally(next);
    };
    rail.addEventListener("railselect", onSelect);
    const dispose = initRail(rail);
    return () => {
      rail.removeEventListener("railselect", onSelect);
      dispose?.();
    };
  }, [chooseLocally]);
  // A choice made elsewhere (#stages) moves this rail's lens too.
  useEffect(() => {
    tabsRef.current?.dispatchEvent(new Event("liquidrelayout"));
  }, [stage]);
  // The still tiers' form change (reduced motion, economy, forced colours:
  // no engine, so no dissolve): the form left behind stays over the new one
  // for a quick crossfade (styles-far-from-suitup.css), then goes. Where
  // the engine is live the stills are hidden and it plays the change itself
  // (far-from-form-shift.ts).
  const [left, setLeft] = useState<FarFromAssemblyForm | null>(null);
  const shownStage = useRef(stage);
  useEffect(() => {
    const previous = shownStage.current;
    shownStage.current = stage;
    if (previous === stage) return;
    setLeft(previous);
    const timer = window.setTimeout(() => setLeft(null), STILL_FADE_MS + 80);
    return () => window.clearTimeout(timer);
  }, [stage]);
  const form = FAR_FROM_SAGA.stages[stage];
  const reached = FAR_FROM_ASSEMBLY_FORMS.indexOf(stage);

  return (
    <section id="suitup" className="rxs-section ffs-suitup" aria-labelledby="ffs-suitup-title">
      <header className="rxs-section-heading rxs-reveal">
        <h2 id="ffs-suitup-title">一瞬で、<wbr />果てまで<wbr />纏う。</h2>
        <div className="ffs-armour-section" aria-hidden="true">
          <img src={FAR_FROM_SUIT_UNDERSUIT} alt="" width={693} height={1040} loading="lazy" decoding="async" />
          <img src={FAR_FROM_SUIT_FIGURE} alt="" width={693} height={1040} loading="lazy" decoding="async" />
        </div>
      </header>
      <FarFromAssemblyGuide runwayRef={runwayRef} />
      {/* The auto transformation movie's control (owner, 2026-10-23), the
          Rexonance runway's, in this HUD's grammar (styles-far-from-suitup.css). */}
      <AssemblyMovie runwayRef={runwayRef} site="far-from" />
      <div
        ref={runwayRef}
        className="ffs-runway rzn-suitup"
        aria-hidden="true"
        id="far-from-assembly-runway"
        // The runway ends on the form chosen in the selector below (owner,
        // 2026-10-23; the Rexonance page's data-form={stage}).
        data-form={farFromRunwayForm(stage)}
        style={{
          ["--rzn-aspect" as string]: `${FAR_FROM_SUIT_SIZE.width} / ${FAR_FROM_SUIT_SIZE.height}`,
        }}
      >
        {/* The figure's placement (--rzn-fig-h/w/x/b) is the sheet's, by
            layout tier (src/lib/far-from-stage.ts holds the same numbers for
            the Ultra segment); an inline value would pin every tier to
            the desktop's. */}
        <div className="rzn-frame">
          <i className="rzn-light" />
          <i className="rzn-depth" />
          <i className="rzn-aura" />
          <i className="rzn-crown" />
          <i className="rzn-floor" />
          {/* The still tiers' picture: the chosen form, finished. */}
          <img
            className="rzn-still"
            src={STILLS[stage]}
            alt=""
            width={FAR_FROM_SUIT_SIZE.width}
            height={FAR_FROM_SUIT_SIZE.height}
            loading="lazy"
            decoding="async"
          />
          {left && left !== stage ? (
            <img
              key={left}
              className="rzn-still ffs-still-left"
              src={STILLS[left]}
              alt=""
              width={FAR_FROM_SUIT_SIZE.width}
              height={FAR_FROM_SUIT_SIZE.height}
              decoding="async"
            />
          ) : null}
          {/* While the scene prepares, the undersuit stands in (never the
              finished suit before the scroll). */}
          <img
            className="rzn-under"
            src={FAR_FROM_SUIT_UNDERSUIT}
            alt=""
            width={FAR_FROM_SUIT_SIZE.width}
            height={FAR_FROM_SUIT_SIZE.height}
            loading="lazy"
            decoding="async"
          />
          <img
            className="rzn-driver-standin"
            src={FAR_FROM_SUIT_DRIVER_STANDIN}
            alt=""
            width={FAR_FROM_SUIT_SIZE.width}
            height={FAR_FROM_SUIT_SIZE.height}
            loading="lazy"
            decoding="async"
          />
          <canvas className="rzn-canvas" width={0} height={0} />
          <div className="rzn-call">
            <p className="rzn-kicker">
              <span>SUIT-UP</span>
            </p>
            <p className="rzn-phase">
              {FAR_FROM_ASSEMBLY_PHASES.map(({ phase, step, label }) => (
                <span key={phase} data-phase={phase}>
                  <b>{step}</b>
                  {phase === "evolve"
                    ? stage === "ultra" ? "ウルトラの追加機構を展開" : farFromEvolveLabel(form.label)
                    : label}
                </span>
              ))}
            </p>
            <ol className="rzn-lines">
              {SUIT_UP_LINES.map((units, index) => (
                <li key={FAR_FROM_SUIT_CALLS[index]} className="rzn-line">
                  {units.map((unit, unitIndex) => (
                    <span key={`${unit}-${unitIndex}`} className="rzn-chip">
                      {unit}
                    </span>
                  ))}
                </li>
              ))}
            </ol>
            <p className="rzn-hint">
              <span className="rzn-hint-live">スクロールで装着</span>
              <span className="rzn-hint-wait">装着準備中</span>
            </p>
          </div>
          <div className="rzn-hud">
            <p className="rzn-readout">
              <b className="rzn-percent">100</b>
              <span>%</span>
            </p>
            <ol className="rzn-parts">
              {FAR_FROM_ASSEMBLY_PARTS.map((part) => (
                <li key={part} className="rzn-part">
                  {part}
                </li>
              ))}
            </ol>
            <p className="rzn-stamp">
              <span>FAR FROM SAGA</span>
              <b>{form.label}</b>
            </p>
          </div>
          <i className="rzn-rail">
            <i />
          </i>
        </div>
      </div>
      {/* The selector, right after the runway: the form the scroll ends on. */}
      <div
        className="rxs-stage-switcher ffs-ending"
        data-stage={stage}
        style={{ ["--ffs-accent" as string]: form.accent }}
      >
        {/* The rail right under the figure is the choice of its ending
            (owner, 2026-10-23: no secondary labels — the eyebrow went; the
            rail's name, its hint and the route's sentence speak to
            assistive tech only, while the route of nodes below shows on
            screen the forms the ending runs through). */}
        <h3 id="ffs-ending-title" className="visually-hidden">
          変身後の形態
        </h3>
        <FormSlider
          ref={tabsRef}
          items={FAR_FROM_ASSEMBLY_FORMS.map((key) => ({
            key,
            label: FAR_FROM_SAGA.stages[key].label,
            accent: FAR_FROM_SAGA.stages[key].accent,
          }))}
          value={stage}
          onSelect={chooseLocally}
          idPrefix="ffs-ending-tab"
          panelId="ffs-ending-panel"
          className="ffs-stage-tabs ffs-ending-tabs"
          ariaLabelledBy="ffs-ending-title"
          ariaDescribedBy="ffs-ending-hint"
        />
        <p id="ffs-ending-hint" className="rxs-stage-hint visually-hidden">
          タップ・長押し・左右スライド・矢印キーで切り替え
        </p>
        <div
          id="ffs-ending-panel"
          className="ffs-ending-panel"
          role="tabpanel"
          aria-labelledby={`ffs-ending-tab-${stage}`}
        >
          {/* Forms are named in katakana only (owner, 2026-10-23). */}
          <ol className="ffs-ending-route" aria-label={stage === "ultra" ? "直接装着する形態" : "移行の順序"}>
            {FAR_FROM_ASSEMBLY_FORMS.map((key, index) => (
              <li
                key={key}
                data-reached={(stage === "ultra" ? key === "ultra" : index <= reached) || undefined}
                data-current={index === reached || undefined}
                style={{ ["--ffs-node" as string]: FAR_FROM_SAGA.stages[key].accent }}
              >
                <span>{FAR_FROM_SAGA.stages[key].label}</span>
              </li>
            ))}
          </ol>
          {/* The route says it on screen; the sentence says it to assistive tech. */}
          <p className="ffs-ending-line visually-hidden">{endingLine(stage)}</p>
          {/* ウルトラ's note, only with ウルトラ: the panel is as tall as its
              form's words (a blank reserved for the note stood under every
              other form's one line). A switch made from #stages, below, keeps
              that panel where it was (far-from-saga.tsx measures it across
              the commit), so the page never jumps, with or without scroll
              anchoring. */}
          {stage === "ultra" ? (
            <div className="ffs-ending-ultra">
              <p>
                60秒間の最上位形態。ウルトラ専用のナノマシンがアンダースーツから装甲と追加機構を形成し、腕の外側などに補助インターフェースが展開します。
              </p>
              <p className="ffs-note">補助インターフェースの表示内容はイメージです。</p>
            </div>
          ) : null}
          <div className="ffs-assembly-controls">
            <button type="button" onClick={() => watchEnding(runwayRef.current, stage)}>
              {isUltra(stage) ? `${form.label}の装着を最初から再生` : `${form.label}への変身を見る`}
            </button>
            <a href="#suitup">最初から装着を確認</a>
            <AssemblyComparisonLink rider="far-from" form={farFromRunwayForm(stage)} />
          </div>
        </div>
      </div>
    </section>
  );
});
