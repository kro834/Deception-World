import { type CSSProperties, Fragment, type KeyboardEvent, type MouseEvent, useRef, useState } from "react";
import { nameWords } from "@/lib/name-breaks";
import { TELOBOROS_FORMS, type TeloborosForm } from "@/lib/teloboros-artwork";
import { gauges } from "./teloboros-gauge";
import { QuasarLimb } from "./teloboros-quasar";
import { TELOBOROS_ARCHIVE_SECTIONS, TELOBOROS_SPEC_ROWS } from "./teloboros-record";
import { PortraitArmor } from "./teloboros-portrait-armor";
import { PORTRAIT, usePortraitArmor } from "./use-teloboros-portrait-armor";

// 形態段階 (owner, 2026-12-03: 「レクソナンスにあったように、マックスとウルトラの
// 切り替えと説明も追加して」): the two forms, one at a time through a 光輪, with
// the owner's own words for each. Every string here is read from the record:
// the chapter's heading, the two 《\u3000…\u3000》 names (shown without the marks,
// as the page shows names), their paragraphs line for line, and the spec
// values that differ between the forms. The one new string is the drawer's
// bar, a functional label after Rexonance's 「三つの形態を並べて比較」.
const FORM_KEYS = ["max", "ultra"] as const satisfies readonly TeloborosForm[];
const STAGES = TELOBOROS_ARCHIVE_SECTIONS.find((section) => section.title === "形態段階");
if (!STAGES || STAGES.entries.length !== FORM_KEYS.length || !STAGES.entries[1].title.includes("ウルトラ")) {
  throw new Error("記録の形態段階が見つかりません。");
}
const STAGES_HEADING = STAGES.heading;
const FORM_COPY = Object.fromEntries(
  FORM_KEYS.map((key, index) => {
    const entry = STAGES.entries[index];
    return [
      key,
      {
        title: entry.title.replace(/^《\u3000|\u3000》$/g, ""),
        // Lines break only between the name's words; every character stays.
        // A short word stays with the one before it (レクソナンスサーガ,
        // エスクエーサー・ウルトラ), so both names break at the same places.
        words: nameWords(entry.title.replace(/^《\u3000|\u3000》$/g, "")).reduce<string[]>((words, word) => {
          if (word.protected && words.length) words[words.length - 1] += word.text;
          else words.push(word.text);
          return words;
        }, []),
        paragraphs: entry.blocks.map((block) => block.text),
      },
    ];
  }),
) as Record<TeloborosForm, { title: string; words: string[]; paragraphs: string[] }>;
/** The rows whose two values differ, with each form's length on the instrument. */
const FORM_FIGURES = TELOBOROS_SPEC_ROWS.filter((row) => row.ultra !== null && row.ultra !== row.normal).map((row) => {
  const scale = gauges(row.normal, row.ultra as string);
  return {
    label: row.label,
    max: { value: row.normal, gauge: scale[0] },
    ultra: { value: row.ultra as string, gauge: scale[1] },
  };
});
const COMPARE_LABEL = "二つの形態を並べて比較";
const PICK_LABEL = "表示する形態";
const STAGE_SIZES = "(max-width: 700px) 78vw, 440px";

function Figures({ form }: { form: TeloborosForm }) {
  return (
    <dl className="tb-forms__figures">
      {FORM_FIGURES.map((figure, index) => (
        <div
          key={figure.label}
          style={{ "--tb-gauge": figure[form].gauge === "open" ? 1 : figure[form].gauge, "--tb-row": index } as CSSProperties}
        >
          <dt>{figure.label}</dt>
          <dd>{figure[form].value}</dd>
        </div>
      ))}
    </dl>
  );
}

function FormName({ form }: { form: TeloborosForm }) {
  return (
    <>
      {FORM_COPY[form].words.map((word, index) => (
        <Fragment key={word}>
          {index > 0 && <wbr />}
          <span>{word}</span>
        </Fragment>
      ))}
    </>
  );
}

/** The open drawer shows both forms' values, so the panel above puts its own
    away. The bar stays under the finger all the same. */
const holdBar = (event: MouseEvent<HTMLElement>) => {
  const bar = event.currentTarget;
  const { top } = bar.getBoundingClientRect();
  requestAnimationFrame(() => scrollBy({ top: bar.getBoundingClientRect().top - top, behavior: "instant" }));
};

export function TeloborosForms({ form, onFormChange }: { form: TeloborosForm; onFormChange: (form: TeloborosForm) => void }) {
  const [attempts, setAttempts] = useState({ max: 0, ultra: 0 });
  const { stage: lens, portraits, displayed, activeAssembly, settleArmor, unavailable } =
    usePortraitArmor<HTMLSpanElement>(form, attempts[form]);

  const tabs = useRef<Partial<Record<TeloborosForm, HTMLButtonElement | null>>>({});
  const choose = (key: TeloborosForm, byKeyboard: boolean) => {
    if (byKeyboard) tabs.current[key]?.focus({ preventScroll: true });
    lens.current?.scrollIntoView({ block: "nearest", behavior: "instant" });
    onFormChange(key);
  };
  const onKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    const next =
      event.key === "Home"
        ? FORM_KEYS[0]
        : event.key === "End"
          ? FORM_KEYS[FORM_KEYS.length - 1]
          : step
            ? FORM_KEYS[(FORM_KEYS.indexOf(form) + step + FORM_KEYS.length) % FORM_KEYS.length]
            : null;
    if (!next) return;
    event.preventDefault();
    choose(next, true);
  };
  const [comparing, setComparing] = useState(false);

  return (
    <section className="tb-forms" id="forms" data-form={form} aria-labelledby="tb-forms-title">
      <QuasarLimb dip="down" tone="line" />
      <div className="tb-forms__layout tb-inner">
        <h2 id="tb-forms-title">{STAGES_HEADING}</h2>
        <figure className="tb-forms__stage" data-form={displayed}>
          <i className="tb-forms__disk" data-layer="back" aria-hidden="true" />
          <span className="tb-forms__lens" ref={lens}>
            {FORM_KEYS.map((key) => (
              <img
                key={key + attempts[key]}
                ref={(node) => { portraits.current[key] = node; }}
                src={TELOBOROS_FORMS[key].portrait}
                srcSet={TELOBOROS_FORMS[key].srcSet}
                sizes={STAGE_SIZES}
                width={PORTRAIT.width}
                height={PORTRAIT.height}
                alt={TELOBOROS_FORMS[key].alt}
                aria-hidden={key !== displayed}
                data-visible={key === displayed}
                loading="lazy"
                decoding="async"
              />
            ))}
            {activeAssembly && <PortraitArmor form={form} from={displayed} sources={activeAssembly} onSettle={settleArmor} />}
          </span>
          <i className="tb-forms__disk" data-layer="front" aria-hidden="true" />
          <span className="tb-forms__arm" style={{ "--tb-at": "-38deg", "--tb-lap": "46s" } as CSSProperties} aria-hidden="true"><i /></span>
          <span className="tb-forms__arm" style={{ "--tb-at": "152deg", "--tb-lap": "64s" } as CSSProperties} aria-hidden="true"><i /></span>
        </figure>
        <div className="tb-forms__copy">
          <div className="tb-forms__tabs" role="tablist" aria-label={PICK_LABEL}>
            {FORM_KEYS.map((key) => (
              <button
                key={key}
                ref={(node) => { tabs.current[key] = node; }}
                type="button"
                role="tab"
                id={`tb-forms-tab-${key}`}
                aria-selected={form === key}
                aria-controls="tb-forms-panel"
                tabIndex={form === key ? 0 : -1}
                onClick={() => choose(key, false)}
                onKeyDown={onKey}
              >
                {TELOBOROS_FORMS[key].label}
              </button>
            ))}
          </div>
          {unavailable === form && (
            <button type="button" className="tb-art-retry" onClick={(event) => {
              if (document.activeElement === event.currentTarget) tabs.current[form]?.focus({ preventScroll: true });
              setAttempts((previous) => ({ ...previous, [form]: previous[form] + 1 }));
            }}>原画を再読み込み</button>
          )}
          <div className="tb-forms__panel" role="tabpanel" id="tb-forms-panel" aria-labelledby={`tb-forms-tab-${form}`} tabIndex={0} key={form}>
            <h3 className="tb-forms__name"><FormName form={form} /></h3>
            {/* The values come before the words: ウルトラ's longer text no
                longer pushes them under the fold. */}
            <Figures form={form} />
            {FORM_COPY[form].paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          </div>
        </div>
        {/* Opt-in, as on Rexonance: the closed drawer asks for no picture. */}
        <details className="tb-forms__compare" onToggle={(event) => setComparing(event.currentTarget.open)}>
          <summary onClick={holdBar}><strong>{COMPARE_LABEL}</strong></summary>
          {comparing ? (
            <div className="tb-forms__pair" role="group" aria-label={PICK_LABEL}>
              {FORM_KEYS.map((key) => (
                <article key={key} data-selected={form === key} data-key={key}>
                  <span className="tb-forms__mini">
                    <img
                      src={TELOBOROS_FORMS[key].portrait}
                      srcSet={TELOBOROS_FORMS[key].srcSet}
                      sizes="(max-width: 700px) 40vw, 240px"
                      width={PORTRAIT.width}
                      height={PORTRAIT.height}
                      alt={TELOBOROS_FORMS[key].alt}
                      loading="lazy"
                      decoding="async"
                    />
                  </span>
                  <h3><FormName form={key} /></h3>
                  <button type="button" aria-pressed={form === key} onClick={(event) => choose(key, event.detail === 0)}>
                    {TELOBOROS_FORMS[key].label}
                  </button>
                </article>
              ))}
              {/* One table for the pair: each value beside its counterpart. */}
              <dl className="tb-forms__versus">
                {FORM_FIGURES.map((figure) => (
                  <div key={figure.label}>
                    <dt>{figure.label}</dt>
                    {FORM_KEYS.map((key) => (
                      <dd key={key} data-key={key} style={{ "--tb-gauge": figure[key].gauge === "open" ? 1 : figure[key].gauge } as CSSProperties}>
                        {figure[key].value}
                      </dd>
                    ))}
                  </div>
                ))}
              </dl>
            </div>
          ) : null}
        </details>
      </div>
    </section>
  );
}
