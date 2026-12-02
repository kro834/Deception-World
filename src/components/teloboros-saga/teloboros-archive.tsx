import {
  TELOBOROS_ARCHIVE_SECTIONS,
  TELOBOROS_SPEC_HEADERS,
  TELOBOROS_SPEC_NOTES,
  TELOBOROS_SPEC_ROWS,
} from "./teloboros-record";

const SPECS_TITLE = "性能比較";
const ARCHIVE_TITLE = "設定資料";

export function TeloborosSpecs() {
  return (
    <section id="performance" className="teloboros-specs" aria-labelledby="teloboros-specs-title">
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
                {TELOBOROS_SPEC_HEADERS.map((header) => (
                  <th key={header} scope="col">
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
                      <td>{row.normal}</td>
                      <td>{row.ultra}</td>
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
                  {entry.paragraphs.map((paragraph, paragraphIndex) => (
                    <p key={`${section.id}-${index}-${paragraphIndex}`}>{paragraph}</p>
                  ))}
                </div>
              ))}
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}
