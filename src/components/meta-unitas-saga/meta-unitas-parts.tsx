import { Fragment, useState, type ReactNode } from "react";
import type { MetaUnitasArticle } from "./meta-unitas-data";
import { jp, splitLead } from "./meta-unitas-helpers";

/* META UNITAS SAGA — small shared pieces of the page (2026-10-23). Every
   word they print is the owner's (meta-unitas-data.ts, generated from the
   record); these only lay it out. */

/** A bracketed call or name (【…】, 『…』): the brackets stay in the text, drawn
 * as the page's light marks. */
export function Bracketed({ text }: { text: string }) {
  const match = /^([【『《]\s?)(.*?)(\s?[】』》])$/u.exec(text);
  if (!match) return <>{text}</>;
  return (
    <>
      <span className="mus-bracket">{match[1]}</span>
      {jp(match[2])}
      <span className="mus-bracket">{match[3]}</span>
    </>
  );
}

/** A call line, its chant split into its chips: a line breaks between two of
 * them (WebKit needs the <wbr>), never inside one. */
export function CallLine({ units }: { units: readonly string[] }) {
  if (units.length === 1)
    return (
      <span className="mus-call-text">
        <Bracketed text={`【${units[0]}】`} />
      </span>
    );
  return (
    <span className="mus-call-text">
      <span className="mus-bracket">【</span>
      {units.map((unit, index) => (
        <Fragment key={`${index}-${unit}`}>
          {index > 0 ? <wbr /> : null}
          <span className="mus-call-chip">{unit}</span>
        </Fragment>
      ))}
      <span className="mus-bracket">】</span>
    </span>
  );
}

/** A name made of several (「A 』／『 B」) keeps each of them, brackets and 「／」
 * included, on one line, and breaks only after a 「／」; its inner brackets are
 * drawn as the outer pair. */
function phrase(text: string): ReactNode {
  const parts = text.split(/(?<=／)/u);
  if (parts.length === 1) return text;
  return parts.map((part, index) => (
    <Fragment key={index}>
      {index > 0 ? <wbr /> : null}
      <span className="im-part">
        {part.split(/(『 ?| ?』)/u).map((piece, at) =>
          at % 2 ? (
            <span key={at} className="mus-bracket">
              {piece}
            </span>
          ) : (
            piece
          ),
        )}
      </span>
    </Fragment>
  ));
}

/** The record's articles (armour, abilities, systems) as /illusionculum-saga
 * sets its record (owner, 2026-11-20: 「イリュージョンクルムサーガと同等の構成
 * にして。」): the number and the name, the owner's prose, the mechanism
 * drawn, on hairlines. */
export function Articles({
  items,
  label,
}: {
  items: readonly MetaUnitasArticle[];
  label: string;
}) {
  return (
    <div className="im-articles" role="list" aria-label={label}>
      {items.map((item, index) => (
        <article key={item.title} className="im-article rxs-reveal" role="listitem">
          <div className="im-article-name">
            <span className="im-no" aria-hidden="true">
              {String(index + 1).padStart(2, "0")}
            </span>
            <h3>
              <span className="im-name" lang="en">
                <span className="mus-bracket">『 </span>
                {phrase(item.name)}
                <span className="mus-bracket"> 』</span>
              </span>
              {item.reading ? <span className="im-reading">（{item.reading}）</span> : null}
            </h3>
          </div>
          <Lead body={item.body} />
          <ArticleDiagram name={item.name} />
        </article>
      ))}
    </div>
  );
}

export function Lead({ body, className = "" }: { body: readonly string[]; className?: string }) {
  const { lead, rest } = splitLead(body);
  return (
    <div className={`im-lead ${className}`.trim()}>
      <p className="im-line mus-lead">{lead}</p>
      {rest.length ? (
        <details className="im-more">
          <summary>
            <span>詳しく</span>
            <i aria-hidden="true" />
          </summary>
          <div className="im-more-body">
            {rest.map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
          </div>
        </details>
      ) : null}
    </div>
  );
}

/** Small drawn diagrams of the mechanisms (no text; decorative). */
export function ArticleDiagram({ name }: { name: string }) {
  // The canon's one article of UNITAS HELIX 』／『 REGALIA LINER 』／『 UNITAS
  // HALO keeps the HALO's drawing.
  const art = DIAGRAMS[name] ?? DIAGRAMS[name.split(" 』／『 ").at(-1) ?? name];
  if (!art) return null;
  return (
    <svg className="im-diagram mus-diagram" viewBox="0 0 240 96" aria-hidden="true" focusable="false">
      {art}
    </svg>
  );
}

const DIAGRAMS: Record<string, ReactNode> = {
  // 識別 → 維持 → 形成 → 安定化: four steps as a flow.
  "METAPARTITION ENGINE": (
    <g>
      {[0, 1, 2, 3].map((step) => (
        <g key={step} style={{ ["--d" as string]: step }} className="mus-dg-step">
          <rect x={14 + step * 58} y={34} width={36} height={28} rx={4} />
          {step < 3 ? (
            <path d={`M${54 + step * 58} 48h14m-5-4 5 4-5 4`} className="mus-dg-link" />
          ) : null}
        </g>
      ))}
    </g>
  ),
  // One whole, made divisible into independent parts.
  "DIVISIBILITY GRANT": (
    <g>
      <circle cx={60} cy={48} r={30} />
      <path d="M100 48h22m-5-4 5 4-5 4" className="mus-dg-link" />
      {[0, 1, 2, 3].map((part) => (
        <path
          key={part}
          className="mus-dg-step"
          style={{ ["--d" as string]: part }}
          transform={`translate(${172 + (part % 2 ? 8 : -8)} ${48 + (part < 2 ? -8 : 8)}) rotate(${part * 90})`}
          d="M0 -28A28 28 0 0 1 28 0L4 0A4 4 0 0 0 0 -4Z"
        />
      ))}
    </g>
  ),
  // The halo's orbits and the bits riding them.
  "UNITAS HALO": (
    <g>
      <ellipse cx={120} cy={48} rx={92} ry={20} />
      <ellipse cx={120} cy={48} rx={60} ry={34} className="mus-dg-alt" />
      <circle cx={120} cy={48} r={6} className="mus-dg-core" />
    </g>
  ),
  "META UNITAS BIT": (
    <g>
      <ellipse cx={120} cy={48} rx={96} ry={30} className="mus-dg-alt" />
      {[0, 1, 2, 3, 4, 5].map((bit) => {
        const a = (bit / 6) * Math.PI * 2;
        return (
          <path
            key={bit}
            className="mus-dg-step mus-dg-core"
            style={{ ["--d" as string]: bit }}
            transform={`translate(${(120 + Math.cos(a) * 96).toFixed(1)} ${(48 + Math.sin(a) * 30).toFixed(1)})`}
            d="M0 -7 5 0 0 7 -5 0Z"
          />
        );
      })}
    </g>
  ),
  // The arms deployed around one body.
  "TETRA MANUS": (
    <g>
      <circle cx={120} cy={48} r={12} className="mus-dg-core" />
      {[-150, -110, -70, -30].map((deg, arm) => {
        const r = (deg * Math.PI) / 180;
        const x = 120 + Math.cos(r) * 90;
        const y = 70 + Math.sin(r) * 60;
        return (
          <path
            key={arm}
            className="mus-dg-step"
            style={{ ["--d" as string]: arm }}
            d={`M120 48Q${((120 + x) / 2).toFixed(1)} ${(y - 10).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`}
          />
        );
      })}
    </g>
  ),
  // Independent zones held inside one field.
  "ULTRA PARTITION FIELD": (
    <g>
      <ellipse cx={120} cy={48} rx={104} ry={40} />
      {[
        [70, 44, 20],
        [126, 36, 16],
        [172, 54, 18],
        [112, 66, 10],
      ].map(([cx, cy, r], zone) => (
        <circle
          key={zone}
          className="mus-dg-step mus-dg-alt"
          style={{ ["--d" as string]: zone }}
          cx={cx}
          cy={cy}
          r={r}
        />
      ))}
    </g>
  ),
};

/** A finisher's calls as a sequence: each call steps it on, the calls up to
 * the chosen one stay lit (owner's words only; the calls are the buttons). */
export function FinisherCalls({ name, calls }: { name: string; calls: readonly string[] }) {
  const [step, setStep] = useState(-1);
  return (
    <ol className="im-step-calls mus-finisher-calls" aria-label={`${name} 発動音声`} data-step={step}>
      {calls.map((call, index) => (
        <li key={call} data-lit={index <= step || undefined}>
          <button
            type="button"
            aria-pressed={index <= step}
            onClick={() => setStep(index === step ? index - 1 : index)}
          >
            <Bracketed text={call} />
          </button>
        </li>
      ))}
    </ol>
  );
}
