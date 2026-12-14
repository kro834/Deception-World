import { useEffect, useId, useLayoutEffect, useRef } from "react";
import { useRouterState } from "@tanstack/react-router";
import { ASSEMBLY_FORMS, ASSEMBLY_PHASES, mountTeloborosAssembly, type AssemblyCheckpoint, type AssemblyForm } from "./teloboros-assembly-engine";
import { TELOBOROS_HISTORY_CAPACITY, readTeloborosHistory, saveTeloborosHistory } from "@/lib/teloboros-history";
import { TELOBOROS_RX_DRIVER_STANDIN, TELOBOROS_RX_SIZE, TELOBOROS_RX_UNDERSUIT } from "@/lib/teloboros-rx-suit";

// The page's short name (2026-12-03), the owner's full-width space kept.
const RIDER_NAME = "レクソナンスサーガ　エスクエーサー";

// A SPA return remounts this section. The session checkpoint also covers a
// Back/Forward return where the browser had to recreate the document.
const checkpoints = new Map<string, AssemblyCheckpoint>();

export function TeloborosAssembly({ form, formReady, onFormChange }: {
  form: AssemblyForm;
  formReady: boolean;
  onFormChange: (form: AssemblyForm) => void;
}) {
  const ref = useRef<HTMLElement>(null);
  const controller = useRef<ReturnType<typeof mountTeloborosAssembly> | null>(null);
  const initialForm = useRef(form);
  const currentForm = useRef(form);
  const onChange = useRef(onFormChange);
  const historyKey = useRouterState({ select: ({ location }) =>
    location.pathname === "/rexonance-saga-s-quasar" ? location.state.__TSR_key : undefined,
  });
  const lastEntry = useRef(historyKey);
  const id = useId();
  const alternate = ASSEMBLY_FORMS[initialForm.current === "max" ? "ultra" : "max"];
  useEffect(() => { onChange.current = onFormChange; }, [onFormChange]);
  useLayoutEffect(() => {
    if (historyKey) lastEntry.current = historyKey;
    currentForm.current = form;
  }, [form, historyKey]);
  useEffect(() => {
    if (!formReady || !ref.current) return;
    const key = lastEntry.current;
    const mounted = mountTeloborosAssembly(ref.current, {
      form: currentForm.current,
      onFormChange: (next) => onChange.current(next),
      checkpoint: (key ? checkpoints.get(key) : undefined) ?? readTeloborosHistory(key)?.checkpoint,
    });
    controller.current = mounted;
    const remember = () => {
      const currentKey = lastEntry.current;
      if (currentKey) {
        const checkpoint = mounted.checkpoint();
        saveTeloborosHistory(currentKey, { checkpoint });
        checkpoints.delete(currentKey);
        if (checkpoint) checkpoints.set(currentKey, checkpoint);
        if (checkpoints.size > TELOBOROS_HISTORY_CAPACITY) {
          const oldest = checkpoints.keys().next().value;
          if (oldest) checkpoints.delete(oldest);
        }
      }
    };
    window.addEventListener("pagehide", remember);
    return () => {
      window.removeEventListener("pagehide", remember);
      remember();
      mounted.dispose();
      controller.current = null;
    };
  }, [formReady]);
  useEffect(() => { controller.current?.setForm(form); }, [form]);

  return (
    <section id="assembly" className="tb-assembly" ref={ref} aria-labelledby={`${id}-title`} data-form={initialForm.current}>
      <div className="tb-assembly__sticky">
        <div className="tb-assembly__atmosphere" aria-hidden="true" />
        <div className="tb-assembly__copy">
          <p className="tb-assembly__eyebrow">ASTRA-18 ULTRA</p>
          <h2 id={`${id}-title`}>ナノマシン<br /><span>装着</span></h2>
          <div className="tb-assembly__forms" role="group" aria-label="装着する形態">
            <button type="button" data-assembly-form="max" aria-pressed={initialForm.current === "max"} disabled>マックス</button>
            <button type="button" data-assembly-form="ultra" aria-pressed={initialForm.current === "ultra"} disabled>ウルトラ</button>
          </div>
          <ol className="tb-assembly__phases" aria-label="装着工程">
            {ASSEMBLY_PHASES.map((phase, i) => (
              <li key={phase.label}>
                <button type="button" data-assembly-phase={i} data-active={i === 4 ? "true" : "false"} aria-pressed={i === 4} disabled>
                  <span aria-hidden="true">0{i + 1}</span><span>{phase.label}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>

        <div className="tb-assembly__visual">
          <div className="tb-assembly__halo" aria-hidden="true" />
          <div className="tb-assembly__figure">
            <div className="tb-assembly__stage">
              <img className="tb-assembly__still" src={ASSEMBLY_FORMS[initialForm.current].src} width="1024" height="1536" alt={`${RIDER_NAME}・${ASSEMBLY_FORMS[initialForm.current].label}の全身装甲`} loading="lazy" decoding="async" />
              {/* Rexonance's suit-up engine (src/lib/teloboros-rx-engine.ts): the
                  undersuit and the driver stand in until its canvas is drawn. */}
              <div className="tb-assembly__engine" aria-hidden="true" data-form={initialForm.current === "max" ? "standard" : initialForm.current}>
                <div className="rzn-frame">
                  {/* S-Quasar's surge and crescendo (teloboros-suit-surge.ts): behind the figure… */}
                  <canvas className="tbs-surge is-back" width={0} height={0} />
                  <img className="rzn-under" src={TELOBOROS_RX_UNDERSUIT} alt="" width={TELOBOROS_RX_SIZE.width} height={TELOBOROS_RX_SIZE.height} loading="lazy" decoding="async" />
                  <img className="rzn-driver-standin" src={TELOBOROS_RX_DRIVER_STANDIN} alt="" width={TELOBOROS_RX_SIZE.width} height={TELOBOROS_RX_SIZE.height} loading="lazy" decoding="async" />
                  <canvas id={`${id}-canvas`} className="rzn-canvas" width={0} height={0} />
                  {/* The armour grown as the skin (teloboros-suit-skin.ts), over the engine's canvas. */}
                  <canvas className="tbs-skin" width={0} height={0} />
                  {/* …and in front of it. */}
                  <canvas className="tbs-surge is-front" width={0} height={0} />
                </div>
              </div>
            </div>
          </div>
          <div className="tb-assembly__ground" aria-hidden="true" />
          <button className="tb-assembly__zoom" type="button" data-assembly-zoom aria-controls={`${id}-canvas`} disabled>接合を拡大</button>
        </div>

        <div className="tb-assembly__console">
          <div className="tb-assembly__readout">
            <p data-assembly-description>{ASSEMBLY_PHASES[4].detail}</p>
            <span className="tb-assembly__percent" aria-hidden="true"><output htmlFor={`${id}-progress`}>100</output><span>%</span></span>
          </div>
          <div className="tb-assembly__controls">
            <label className="tb-assembly__seek" htmlFor={`${id}-progress`}>
              <span className="tb-assembly__sr-only">装着の進捗</span>
              <input id={`${id}-progress`} type="range" min="0" max="1000" step="1" defaultValue="1000" aria-valuetext="100%、全系同期" disabled />
            </label>
            <div className="tb-assembly__actions">
              <button type="button" data-assembly-play aria-pressed="false" disabled>もう一度再生</button>
              <button type="button" data-assembly-link hidden>スクロールに戻す</button>
              <span className="tb-assembly__scroll-hint">スクロールで装着</span>
            </div>
          </div>
          <p className="tb-assembly__status" data-assembly-status role="status" aria-live="polite" />
        </div>
      </div>
      <noscript>
        <div className="tb-assembly__static">
          <details>
            <summary>装着工程</summary>
            <ol>{ASSEMBLY_PHASES.map((phase) => <li key={phase.label}><strong>{phase.label}</strong><p>{phase.detail}</p></li>)}</ol>
          </details>
          <details>
            <summary>{alternate.label}の完成姿</summary>
            <img src={alternate.src} width="1024" height="1536" alt={`${RIDER_NAME}・${alternate.label}の全身装甲`} loading="lazy" />
          </details>
        </div>
      </noscript>
    </section>
  );
}
