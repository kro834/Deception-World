import type { CSSProperties } from "react";
import type { TeloborosForm } from "@/lib/teloboros-artwork";

import {
  type TeloborosArchiveBlock,
  TELOBOROS_ARCHIVE_SECTIONS,
  TELOBOROS_SPEC_HEADERS,
  TELOBOROS_SPEC_NOTES,
  TELOBOROS_SPEC_ROWS,
} from "./teloboros-record";

// Consecutive ・ bullets read as one list; every other line is its own paragraph.
function groupBlocks(blocks: readonly TeloborosArchiveBlock[]) {
  const groups: { kind: TeloborosArchiveBlock["kind"]; lines: string[] }[] = [];
  for (const block of blocks) {
    const last = groups.at(-1);
    if (block.kind === "bullet" && last?.kind === "bullet") last.lines.push(block.text);
    else groups.push({ kind: block.kind, lines: [block.text] });
  }
  return groups;
}

const SPEC_FORMS = ["max", "ultra"] as const satisfies readonly TeloborosForm[];

// The table as an instrument (2026-12-03): under each pair of values a streak
// drawn to scale from the owner's own numbers, the larger of the pair the full
// run. A time over a distance (走力, s／100m) is read as its speed. Values
// that are not numbers (測定不能, 無制限) run off the scale. Decoration only:
// no text is added and the cells keep their whole text.
const leadingNumber = (text: string) => {
  const match = text.match(/^\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : null;
};
function gauges(normal: string, ultra: string): readonly [number | "open", number | "open"] {
  const a = leadingNumber(normal);
  const b = leadingNumber(ultra);
  if (a === null || b === null || a <= 0 || b <= 0) return ["open", "open"];
  const pace = /s／/.test(normal);
  const [x, y] = pace ? [1 / a, 1 / b] : [a, b];
  const top = Math.max(x, y);
  return [Number((x / top).toFixed(4)), Number((y / top).toFixed(4))];
}
const gaugeProps = (value: number | "open") =>
  value === "open"
    ? { "data-gauge": "open" }
    : { "data-gauge": "", style: { "--tb-gauge": value } as CSSProperties };
const SPECS_TITLE = "性能比較";
const ARCHIVE_TITLE = "設定資料";

export function TeloborosSpecs({ form }: { form: TeloborosForm }) {
  return (
    <section id="performance" className="teloboros-specs" data-form={form} aria-labelledby="teloboros-specs-title">
      <header className="teloboros-specs__header">
        <h2 id="teloboros-specs-title">{SPECS_TITLE}</h2>
      </header>
      <figure className="teloboros-specs__figure">
        <div className="teloboros-specs__table-scroll" tabIndex={0}>
          <table>
            <caption className="teloboros-specs__caption">{SPECS_TITLE}</caption>
            <thead>
              <tr>
                <th aria-hidden="true" />
                {TELOBOROS_SPEC_HEADERS.map((header, index) => (
                  <th key={header} scope="col" aria-current={form === SPEC_FORMS[index] ? "true" : undefined}>
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {TELOBOROS_SPEC_ROWS.map((row) => (
                <tr key={row.label}>
                  <th scope="row">{row.label}</th>
                  {row.ultra === null ? (
                    <td colSpan={2}>{row.normal}</td>
                  ) : (
                    <>
                      <td {...gaugeProps(gauges(row.normal, row.ultra)[0])}>{row.normal}</td>
                      <td {...gaugeProps(gauges(row.normal, row.ultra)[1])}>{row.ultra}</td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <figcaption className="teloboros-specs__notes">
          {TELOBOROS_SPEC_NOTES.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </figcaption>
      </figure>
    </section>
  );
}

export function TeloborosArchive() {
  return (
    <section id="record" className="teloboros-archive" aria-labelledby="teloboros-record-title">
      <header className="teloboros-archive__header">
        <h2 id="teloboros-record-title">{ARCHIVE_TITLE}</h2>
      </header>
      <div className="teloboros-archive__chapters">
        {TELOBOROS_ARCHIVE_SECTIONS.map((section) => (
          <details className="teloboros-archive__chapter" key={section.id}>
            <summary>
              <h3>{section.heading}</h3>
            </summary>
            <div className="teloboros-archive__body">
              {section.entries.map((entry, index) => (
                <div className="teloboros-archive__entry" key={`${section.id}-${index}`}>
                  {entry.title ? <h4>{entry.title}</h4> : null}
                  {entry.items ? (
                    <p className="teloboros-archive__items">{entry.items.join("／")}</p>
                  ) : null}
                  {entry.calls.map((call) => (
                    <p className="teloboros-archive__call" key={call}>
                      {call}
                    </p>
                  ))}
                  {groupBlocks(entry.blocks).map((group, groupIndex) =>
                    group.kind === "bullet" ? (
                      <ul className="teloboros-archive__list" key={`${section.id}-${index}-${groupIndex}`}>
                        {group.lines.map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                    ) : (
                      <p key={`${section.id}-${index}-${groupIndex}`}>{group.lines[0]}</p>
                    ),
                  )}
                </div>
              ))}
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}
