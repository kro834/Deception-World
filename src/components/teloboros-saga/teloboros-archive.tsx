import { Fragment, useRef, useState, type CSSProperties } from "react";
import { dossierImage } from "@/lib/dossier-images";
import type { TeloborosForm } from "@/lib/teloboros-artwork";

import { gauges } from "./teloboros-gauge";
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
// drawn to scale from the owner's own numbers (teloboros-gauge.ts). No text is
// added and the cells keep their whole text.
const gaugeProps = (value: number | "open") =>
  value === "open"
    ? { "data-gauge": "open" }
    : { "data-gauge": "", style: { "--tb-gauge": value } as CSSProperties };
const SPECS_TITLE = "性能比較";
/** The row the page is about: a time over a distance (s／100m). */
const SPEED_ROW = TELOBOROS_SPEC_ROWS.find((row) => row.ultra !== null && /s／/.test(row.normal));
const ARCHIVE_TITLE = "設定資料";

// The owner's pictures in the record (2026-12-04): each follows the line that
// names it, as the owner named it. The pictures are the owner's files as
// supplied; the alt is the owner's name (with the mode, where the owner names
// two), and nothing is written beside them.
type ArchivePicture = { src: string; width: number; height: number; alt: string };
const ARCHIVE_FIGURES: readonly { name: string; pictures: readonly ArchivePicture[] }[] = [
  {
    name: "テルサークセイバー",
    pictures: [{ src: "/weapon-telsark-saber.jpeg", width: 2172, height: 457, alt: "テルサークセイバー" }],
  },
  {
    name: "ユナイトエッジ・マークⅡ＆Ⅲ（ソード／ランサーモード）",
    pictures: [
      {
        src: "/weapon-unite-edge-mk2-3-sword.png",
        width: 1536,
        height: 1024,
        alt: "ユナイトエッジ・マークⅡ＆Ⅲ\u3000ソードモード",
      },
      {
        src: "/weapon-unite-edge-mk2-3-lancer.png",
        width: 1536,
        height: 1024,
        alt: "ユナイトエッジ・マークⅡ＆Ⅲ\u3000ランサーモード",
      },
    ],
  },
];
const figureFor = (text: string) => ARCHIVE_FIGURES.find((figure) => text.includes(`『${figure.name}』`));

function ArchivePictureImage({ picture }: { picture: ArchivePicture }) {
  return (
    <img
      src={picture.src}
      {...dossierImage(picture.src)}
      alt={picture.alt}
      width={picture.width}
      height={picture.height}
      loading="lazy"
      decoding="async"
    />
  );
}

// One picture is a slice of the disk on its own; the two modes of one weapon
// share one figure: a single slice across both on wider screens, a slice each
// when they stack on phones (styles-teloboros-archive.css).
function ArchiveFigure({ text }: { text: string }) {
  const figure = figureFor(text);
  if (!figure) return null;
  if (figure.pictures.length === 1) {
    return (
      <figure className="teloboros-archive__figure">
        <ArchivePictureImage picture={figure.pictures[0]} />
      </figure>
    );
  }
  return (
    <figure className="teloboros-archive__figure is-pair">
      <span className="teloboros-archive__pair">
        {figure.pictures.map((picture) => (
          <span className="teloboros-archive__lens" key={picture.src}>
            <ArchivePictureImage picture={picture} />
          </span>
        ))}
      </span>
    </figure>
  );
}

export function TeloborosSpecs({ form }: { form: TeloborosForm }) {
  return (
    <section id="performance" className="teloboros-specs" data-form={form} aria-labelledby="teloboros-specs-title">
      <header className="teloboros-specs__header">
        <h2 id="teloboros-specs-title">{SPECS_TITLE}</h2>
        {/* The chosen form's 走力, the record's own label and value, as the
            section's one large figure. A second showing of the table's cell,
            so it is kept from assistive tech. */}
        {SPEED_ROW ? (
          <p className="teloboros-specs__dial" aria-hidden="true">
            <span>{SPEED_ROW.label}</span>
            <strong key={form}>{form === "ultra" ? SPEED_ROW.ultra : SPEED_ROW.normal}</strong>
          </p>
        ) : null}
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

/** A narrow row parts a chapter's name after its ・, never inside a word. */
function ChapterName({ name }: { name: string }) {
  return (
    <h3>
      {name.split("・").map((part, at, parts) => (
        <dw-u key={part}>{at < parts.length - 1 ? `${part}・` : part}</dw-u>
      ))}
    </h3>
  );
}

export function TeloborosArchive() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [allExpanded, setAllExpanded] = useState(false);

  const getChapters = () => Array.from(
    containerRef.current?.querySelectorAll<HTMLDetailsElement>("details.teloboros-archive__chapter") ?? [],
  );
  const syncExpanded = () => {
    const chapters = getChapters();
    setAllExpanded(chapters.length > 0 && chapters.every((chapter) => chapter.open));
  };
  const toggleAll = () => {
    const chapters = getChapters();
    if (!chapters.length) return;
    // Native toggles can still be queued when the bulk control is pressed.
    const expand = !chapters.every((chapter) => chapter.open);
    for (const chapter of chapters) chapter.open = expand;
    setAllExpanded(expand);
  };

  const jumpToChapter = (chapterId: string, byKeyboard: boolean) => {
    const root = containerRef.current;
    if (!root) return;
    const target = root.querySelector<HTMLDetailsElement>(`details[data-chapter-id="${chapterId}"]`);
    if (!target) return;
    target.open = true;
    if (byKeyboard) target.querySelector<HTMLElement>("summary")?.focus({ preventScroll: true });
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: reduceMotion ? "instant" : "smooth", block: "start" });
  };

  return (
    <section id="record" className="teloboros-archive" aria-labelledby="teloboros-record-title">
      <header className="teloboros-archive__header">
        <h2 id="teloboros-record-title">{ARCHIVE_TITLE}</h2>
        <div className="teloboros-archive__actions">
          <button
            type="button"
            className="teloboros-archive__toggle-all"
            onClick={toggleAll}
          >
            {allExpanded ? "全8章を折りたたむ" : "全8章をすべて開く"}
          </button>
        </div>
      </header>
      <nav className="teloboros-archive__index" aria-label="設定資料の章目次">
        {TELOBOROS_ARCHIVE_SECTIONS.map((section, idx) => (
          <button
            key={section.id}
            type="button"
            className="teloboros-archive__chip"
            onClick={(event) => jumpToChapter(section.id, event.detail === 0)}
          >
            <span lang="en">0{idx + 1}</span>
            <span>{section.title}</span>
          </button>
        ))}
      </nav>
      <div className="teloboros-archive__chapters" ref={containerRef}>
        {TELOBOROS_ARCHIVE_SECTIONS.map((section, idx) => (
          <details className="teloboros-archive__chapter" key={section.id} data-chapter-id={section.id} onToggle={syncExpanded}>
            <summary>
              <span className="teloboros-archive__chapter-num" lang="en" aria-hidden="true">
                0{idx + 1}
              </span>
              <ChapterName name={section.heading} />
              <span className="teloboros-archive__chapter-count">{section.entries.length}項目</span>
            </summary>
            <div className="teloboros-archive__body">
              {section.entries.map((entry, index) => (
                <div className="teloboros-archive__entry" key={`${section.id}-${index}`}>
                  {entry.title ? <h4>{entry.title}</h4> : null}
                  {entry.items ? (
                    <>
                      <p className="teloboros-archive__items">{entry.items.join("／")}</p>
                      <ArchiveFigure text={entry.items.join("／")} />
                    </>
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
                      <Fragment key={`${section.id}-${index}-${groupIndex}`}>
                        <p>{group.lines[0]}</p>
                        <ArchiveFigure text={group.lines[0]} />
                      </Fragment>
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
