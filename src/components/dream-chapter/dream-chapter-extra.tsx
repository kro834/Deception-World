// Dream Chapter archive: the four new corners (出来事, 舞台, 繋がり, 武装), the VOICES leaf
// inside 名台詞 and the supplements that make the owner's existing parts richer (dossier
// RECORD sections, 人物一覧 profiles, the agent roster, the record sheet, 縫妖師 / 永守組 and
// 用語集 with its INDEX leaf). The archive corners render over
// dream-chapter-extra-data.ts; the record explorer and two indexes add local filters.
// Mounted from dream-chapter.tsx; drawn by
// styles-dream-extra.css. The owner's original text and every archive passage
// stay in the data file; local navigation controls have their own UI labels.
import { useState, type MouseEvent } from "react";
import { DisplayName } from "@/components/name-text";
import { DREAM_CASES } from "./dream-chapter-data";
import { DreamStoryBacklinks } from "./dream-story-navigation";
import { DreamRecordExplorer } from "./dream-record-explorer";
import { DreamSectionFold } from "./dream-section-fold";
import { atlasChronicleCases, relatedArsenalGroups } from "./dream-archive-navigation";
import {
  DREAM_AGENT_ADDITIONS,
  DREAM_AGENT_SUPPLEMENT,
  DREAM_ARCHIVE_CORNERS,
  DREAM_ARCHIVE_LABELS,
  DREAM_ARSENAL,
  DREAM_ATLAS,
  DREAM_CHRONICLE,
  DREAM_DOSSIER_SUPPLEMENT,
  DREAM_FACTION_SUPPLEMENT,
  DREAM_GLOSSARY_INDEX,
  DREAM_GLOSSARY_SUPPLEMENT,
  DREAM_RECORD_SUPPLEMENT,
  DREAM_RELATION_CIRCLES,
  DREAM_RELATIONS,
  DREAM_ROSTER_SUPPLEMENT,
  DREAM_VOICES,
  type DreamArchiveCorner,
  type DreamArchiveCornerId,
  type DreamArchivePassage,
  type DreamArchiveSegment,
} from "./dream-chapter-extra-data";

const CORNERS = Object.fromEntries(
  DREAM_ARCHIVE_CORNERS.map((corner) => [corner.id, corner]),
) as Record<DreamArchiveCornerId, DreamArchiveCorner>;

const KANJI_DIGITS = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"] as const;

/** 1 → 一, 12 → 十二, 119 → 百十九: the seals' numerals. */
function toKanjiNumber(value: number): string {
  if (!Number.isInteger(value) || value < 0 || value > 999) return String(value);
  if (value >= 100) {
    const hundreds = Math.floor(value / 100);
    const rest = value % 100;
    return (hundreds === 1 ? "" : KANJI_DIGITS[hundreds]) + "百" +
      (rest === 0 ? "" : toKanjiNumber(rest));
  }
  if (value < 10) return KANJI_DIGITS[value];
  const tens = Math.floor(value / 10);
  const ones = value % 10;
  return `${tens === 1 ? "" : KANJI_DIGITS[tens]}十${ones ? KANJI_DIGITS[ones] : ""}`;
}

/** "0" → "00"; letters stay as they are (the owner's agent roster rule). */
const agentCode = (code: string) => (/^\d+$/.test(code) ? code.padStart(2, "0") : code);

/** 「…」 around a spoken line unless the source already brackets it. */
const spoken = (text: string) => (/^[「『【❰]/.test(text) ? text : `「${text}」`);

/** A passage's words as one string (an exchange keeps its speakers). */
const passageText = (passage: DreamArchivePassage) =>
  passage.segments
    ? passage.segments
        .map((segment) => (segment.by ? `${segment.by} ${segment.text}` : segment.text))
        .join("\n")
    : passage.text;

const joinClasses = (...names: (string | undefined)[]) =>
  names.filter(Boolean).join(" ") || undefined;

/** Narration: one paragraph per source line. The first may carry the host's lead class. */
function Lines({
  text,
  className,
  leadClassName,
}: {
  text: string;
  className?: string;
  leadClassName?: string;
}) {
  return (
    <>
      {text.split("\n").map((line, index) => (
        <p
          key={`${index}:${line}`}
          className={joinClasses(className, index === 0 ? leadClassName : undefined)}
        >
          {line}
        </p>
      ))}
    </>
  );
}

/** Speech runs: the speaker in bold before the words; narration runs plain. */
function Segments({
  segments,
  className,
  leadClassName,
}: {
  segments: readonly DreamArchiveSegment[];
  className?: string;
  leadClassName?: string;
}) {
  return (
    <>
      {segments.map((segment, index) => (
        <p
          key={`${index}:${segment.text}`}
          className={joinClasses(
            "dream-archive-said",
            className,
            index === 0 ? leadClassName : undefined,
          )}
        >
          {segment.by ? <b>{segment.by}</b> : null}
          {segment.text}
        </p>
      ))}
    </>
  );
}

/** A quoted excerpt: one speaker's words with the caption, or an exchange, or narration. */
function ArchiveQuote({
  passage,
  className,
}: {
  passage: DreamArchivePassage;
  className?: string;
}) {
  return (
    <figure className={joinClasses("dream-annex-quote dream-archive-quote", className)}>
      <blockquote>
        {passage.segments ? (
          <Segments segments={passage.segments} />
        ) : passage.by ? (
          <p>{spoken(passage.text)}</p>
        ) : (
          <Lines text={passage.text} />
        )}
      </blockquote>
      {passage.by && !passage.segments ? <figcaption>{passage.by}</figcaption> : null}
    </figure>
  );
}

/** A passage in a narrative host: paragraphs, or a captioned quote when one person speaks. */
function ArchivePassage({
  passage,
  className,
  leadClassName,
  quoteClassName,
}: {
  passage: DreamArchivePassage;
  className?: string;
  leadClassName?: string;
  quoteClassName?: string;
}) {
  if (passage.segments) {
    return (
      <Segments segments={passage.segments} className={className} leadClassName={leadClassName} />
    );
  }
  if (passage.by)
    return <ArchiveQuote passage={passage} className={quoteClassName ?? leadClassName} />;
  return <Lines text={passage.text} className={className} leadClassName={leadClassName} />;
}

/** A fold's 48px row: its mark (a chapter numeral, or a leaf's name), its title and the
 *  drawn ＋ cell. No tallies (Owner, 2026-10-23). */
function FoldSummary({
  mark,
  title,
  titleId,
}: {
  mark?: string;
  title?: string;
  titleId?: string;
}) {
  return (
    <summary>
      {mark ? (
        <span className="dream-archive-fold-mark" lang="en">
          {mark}
        </span>
      ) : null}
      {title ? (
        <span className="dream-archive-fold-title" id={titleId}>
          {title}
        </span>
      ) : null}
      <i aria-hidden="true" />
    </summary>
  );
}

/* ---------- Corners ---------- */

/** Open a named fold synchronously; the browser retains native hash scrolling/focus. */
function openArchiveFold(id: string, event: MouseEvent<HTMLAnchorElement>) {
  const sameFragment =
    event.currentTarget.getAttribute("href") ===
    event.currentTarget.ownerDocument.defaultView?.location.hash;
  if (
    (event.defaultPrevented && !sameFragment) ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  )
    return;
  const fold = document.getElementById(id);
  if (fold instanceof HTMLDetailsElement) fold.open = true;
}

const relationPeople = [...new Set(DREAM_RELATIONS.flatMap((tie) => [tie.a, tie.b]))];

const chronicleCases = DREAM_CASES.map((episode) => ({
  episode,
  events: DREAM_CHRONICLE.filter((event) => event.case === episode.no),
}));

export function DreamChronicle({ id }: { id: "chronicle" }) {
  const latest = DREAM_CHRONICLE.at(-1);
  const latestCase = DREAM_CASES.find((episode) => episode.no === latest?.case);
  return (
    <section
      id={id}
      className="dream-annex dream-archive dream-chronicle"
      aria-labelledby="chronicle-title"
    >
      <DreamSectionFold id={id} title={CORNERS[id].title.text}>
        <nav className="dream-chronicle-entry" aria-labelledby="chronicle-title">
          {latest && latestCase ? (
            <a className="dream-chronicle-latest" href={`#dream-chronicle-event-${latest.no}`}>
              <span className="dream-chronicle-number">{latest.no}</span>
              <span>
                <small>
                  CASE {latest.case} {latestCase.title}
                </small>
                <strong>{latest.title.text}</strong>
              </span>
              <span className="dream-chronicle-action">
                出来事を読む <i aria-hidden="true">→</i>
              </span>
            </a>
          ) : null}
          <ol className="dream-chronicle-directory">
            {chronicleCases.map(({ episode }) => (
              <li key={episode.no}>
                <a href={`#dream-chronicle-case-${episode.no}`}>
                  <small>CASE {episode.no}</small>
                  <span>{episode.title}</span>
                </a>
              </li>
            ))}
          </ol>
          <a className="dream-chronicle-search-link" href="#dream-record-explorer">
            記録を探す
          </a>
        </nav>
        <DreamRecordExplorer />
        <ol className="dream-chronicle-cases" data-dream-reveal>
          {chronicleCases.map(({ episode, events }, index) => {
            return (
              <li key={episode.no}>
                <details
                  className="dream-archive-fold"
                  id={`dream-chronicle-case-${episode.no}`}
                  open={index === 0}
                >
                  <FoldSummary mark={episode.no} title={episode.title} />
                  <DreamStoryBacklinks no={episode.no} from="chronicle" />
                  <ol className="dream-chronicle-list">
                    {events.map((event) => (
                      <li
                        key={event.no}
                        id={`dream-chronicle-event-${event.no}`}
                        className="dream-chronicle-item"
                        tabIndex={-1}
                        aria-label={`CASE ${episode.no} ${episode.title} · ${event.no} ${event.title.text}`}
                      >
                        <span className="dream-archive-seal" aria-hidden="true">
                          {toKanjiNumber(event.no)}
                        </span>
                        <h3>{event.title.text}</h3>
                        <p className="dream-chronicle-meta">
                          <a
                            className="dream-chronicle-case-link"
                            href={`#dream-chronicle-case-${episode.no}`}
                          >
                            CASE {episode.no} {episode.title}
                          </a>
                          <span className="dream-chronicle-place">{event.place}</span>
                          <span className="dream-chronicle-cast">{event.cast.join("・")}</span>
                        </p>
                        <div className="dream-chronicle-body">
                          <ArchivePassage passage={event} />
                        </div>
                      </li>
                    ))}
                  </ol>
                </details>
              </li>
            );
          })}
        </ol>
      </DreamSectionFold>
    </section>
  );
}

export function DreamAtlas({ id }: { id: "atlas" }) {
  return (
    <section
      id={id}
      className="dream-annex dream-archive dream-atlas"
      aria-labelledby="atlas-title"
    >
      <DreamSectionFold id={id} title={CORNERS[id].title.text}>
        {/* The index is its row of place names (the nav keeps its name). */}
        <nav className="dream-archive-index" aria-label="舞台の索引">
          <ol>
            {DREAM_ATLAS.map((place, index) => (
              <li key={place.name}>
                <a href={`#dream-atlas-${index + 1}`}>{place.name}</a>
              </li>
            ))}
          </ol>
        </nav>
        <ol className="dream-atlas-grid" data-dream-reveal>
          {DREAM_ATLAS.map((place, index) => (
            <li key={place.name}>
              <article
                id={`dream-atlas-${index + 1}`}
                aria-labelledby={`dream-atlas-name-${index + 1}`}
                tabIndex={-1}
              >
                <p className="dream-atlas-kicker" lang="en">
                  {place.kicker}
                </p>
                <h3 id={`dream-atlas-name-${index + 1}`}>{place.name}</h3>
                <div className="dream-atlas-body">
                  {place.passages.map((passage) => (
                    <ArchivePassage key={passage.lines} passage={passage} />
                  ))}
                  {atlasChronicleCases(DREAM_CHRONICLE, place.name).length ? (
                    <div
                      className="dream-archive-related"
                      role="group"
                      aria-label={`${place.name}が登場する出来事`}
                    >
                      <span>この舞台の出来事</span>
                      {atlasChronicleCases(DREAM_CHRONICLE, place.name).map((caseNo) => (
                        <a key={caseNo} href={`#dream-chronicle-case-${caseNo}`}>
                          CASE {caseNo}
                        </a>
                      ))}
                    </div>
                  ) : null}
                </div>
                <i className="dream-atlas-wave" aria-hidden="true" />
              </article>
            </li>
          ))}
        </ol>
      </DreamSectionFold>
    </section>
  );
}

export function DreamRelations({ id }: { id: "relations" }) {
  const [person, setPerson] = useState("");
  const count = person
    ? DREAM_RELATIONS.filter((tie) => tie.a === person || tie.b === person).length
    : DREAM_RELATIONS.length;
  return (
    <section
      id={id}
      className="dream-annex dream-archive dream-relations"
      aria-labelledby="relations-title"
    >
      <DreamSectionFold id={id} title={CORNERS[id].title.text}>
        <div className="dream-archive-explore">
          <label htmlFor="dream-relations-person">人物から繋がりを辿る</label>
          <select
            id="dream-relations-person"
            value={person}
            onChange={(event) => setPerson(event.target.value)}
          >
            <option value="">すべての人物</option>
            {relationPeople.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
          {/* The status speaks only while a person narrows the circles. */}
          <p role="status" aria-live="polite">
            {person ? `${person}を含む繋がり ${count}件` : ""}
          </p>
        </div>
        <nav className="dream-archive-index" aria-label="繋がりの索引">
          <ol>
            {DREAM_RELATION_CIRCLES.map((circle, index) => (
              <li key={circle}>
                <a
                  href={`#dream-relations-circle-${index + 1}`}
                  onClick={(event) => openArchiveFold(`dream-relations-circle-${index + 1}`, event)}
                >
                  {circle}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <div className="dream-relations-circles" data-dream-reveal>
          {DREAM_RELATION_CIRCLES.map((circle, index) => {
            const ties = DREAM_RELATIONS.filter(
              (tie) => tie.circle === circle && (!person || tie.a === person || tie.b === person),
            );
            const titleId = `dream-relations-c${index + 1}`;
            return (
              <details
                key={`${circle}-${person}`}
                id={`dream-relations-circle-${index + 1}`}
                className="dream-archive-fold"
                open={person ? ties.length > 0 : index === 0}
              >
                <FoldSummary title={circle} titleId={titleId} />
                <ol className="dream-relations-list" aria-labelledby={titleId}>
                  {ties.map((tie) => (
                    <li key={`${tie.a}/${tie.b}/${tie.label.lines}`} className="dream-relations-tie">
                      <span className="dream-relations-name">{tie.a}</span>
                      <span className="dream-relations-knot">
                        <i aria-hidden="true" />
                        <b>{tie.label.text}</b>
                        <i aria-hidden="true" />
                      </span>
                      <span className="dream-relations-name">{tie.b}</span>
                      <ArchiveQuote passage={tie.quote} />
                      {relatedArsenalGroups(DREAM_ARSENAL, [tie.a, tie.b]).length ? (
                        <div
                          className="dream-archive-related"
                          role="group"
                          aria-label="関連する武装資料"
                        >
                          <span>関連する武装</span>
                          {relatedArsenalGroups(DREAM_ARSENAL, [tie.a, tie.b]).map(
                            ({ group, index: groupIndex }) => (
                              <a
                                key={group}
                                href={`#dream-arsenal-group-${groupIndex}`}
                                onClick={(event) =>
                                  openArchiveFold(`dream-arsenal-group-${groupIndex}`, event)
                                }
                              >
                                {group}
                              </a>
                            ),
                          )}
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ol>
                {!ties.length ? (
                  <p className="dream-archive-empty">この輪には該当する繋がりがありません。</p>
                ) : null}
              </details>
            );
          })}
        </div>
      </DreamSectionFold>
    </section>
  );
}

export function DreamArsenal({ id }: { id: "arsenal" }) {
  const [query, setQuery] = useState("");
  const clearSearch = () => {
    document.getElementById("dream-arsenal-search")?.focus();
    setQuery("");
  };
  const normalizedQuery = query.trim().normalize("NFKC").toLocaleLowerCase("ja");
  const groupEntries = DREAM_ARSENAL.map((group) =>
    normalizedQuery
      ? group.entries.filter((entry) =>
          [entry.name, entry.owner ?? "", passageText(entry)]
            .join(" ")
            .normalize("NFKC")
            .toLocaleLowerCase("ja")
            .includes(normalizedQuery),
        )
      : group.entries,
  );
  const resultCount = groupEntries.reduce((sum, entries) => sum + entries.length, 0);
  return (
    <section
      id={id}
      className="dream-annex dream-archive dream-arsenal"
      aria-labelledby="arsenal-title"
    >
      <DreamSectionFold id={id} title={CORNERS[id].title.text}>
        <div className="dream-archive-explore">
          <label htmlFor="dream-arsenal-search">武装・使い手・記録の言葉から探す</label>
          <input
            id="dream-arsenal-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="例：アクシスレイカー"
          />
          {/* The status speaks only while a word narrows the groups. */}
          <p role="status" aria-live="polite">
            {query.trim() ? `${resultCount}件が見つかりました` : ""}
          </p>
        </div>
        {normalizedQuery && resultCount === 0 ? (
          <p className="dream-archive-empty dream-archive-no-results">
            該当する武装資料はありません。
            <button type="button" onClick={clearSearch}>
              検索を解除して全件を見る
            </button>
          </p>
        ) : null}
        <nav className="dream-archive-index" aria-label="武装の索引">
          <ol>
            {DREAM_ARSENAL.map((group, index) => (
              <li key={group.group}>
                <a
                  href={`#dream-arsenal-group-${index + 1}`}
                  onClick={(event) => openArchiveFold(`dream-arsenal-group-${index + 1}`, event)}
                >
                  {group.group}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <div className="dream-arsenal-groups" data-dream-reveal>
          {DREAM_ARSENAL.map((group, groupIndex) => (
            <details
              key={`${group.group}-${normalizedQuery}`}
              id={`dream-arsenal-group-${groupIndex + 1}`}
              className="dream-archive-fold"
              open={Boolean(normalizedQuery && groupEntries[groupIndex].length)}
            >
              <FoldSummary title={group.group} />
              <dl className="dream-arsenal-list">
                {groupEntries[groupIndex].map((entry) => (
                  <div key={entry.name}>
                    <dt>
                      {entry.name}
                      {entry.owner ? <small>{entry.owner}</small> : null}
                    </dt>
                    <dd>
                      <ArchivePassage passage={entry} />
                    </dd>
                  </div>
                ))}
              </dl>
              {!groupEntries[groupIndex].length ? (
                <p className="dream-archive-empty">
                  該当する武装資料はありません。
                  <button type="button" onClick={clearSearch}>
                    検索を解除して全件を見る
                  </button>
                </p>
              ) : null}
            </details>
          ))}
        </div>
      </DreamSectionFold>
    </section>
  );
}

/** Inside the owner's #quotes, after the tanzaku band: one fold per speaker, the first open. */
export function VoicesLeaf() {
  return (
    <div className="dream-voices">
      <ol className="dream-voices-grid" data-dream-reveal>
        {DREAM_VOICES.map((voice, index) => (
          <li key={voice.speaker}>
            <details className="dream-archive-fold" open={index === 0}>
              <FoldSummary title={voice.speaker} />
              <ol className="dream-voices-list">
                {voice.quotes.map((quote) => (
                  <li key={quote.lines}>
                    <figure className="dream-annex-quote dream-archive-quote">
                      <blockquote>
                        {quote.segments ? (
                          <Segments segments={quote.segments} />
                        ) : (
                          <p>{spoken(quote.text)}</p>
                        )}
                      </blockquote>
                      {quote.by ? <figcaption>{quote.by}</figcaption> : null}
                    </figure>
                  </li>
                ))}
              </ol>
            </details>
          </li>
        ))}
      </ol>
    </div>
  );
}

/* ---------- Supplements to the owner's parts ---------- */

/** One more numbered section at the end of a dossier: the source's own testimony. */
export function DossierSupplement({ id, after }: { id: string; after: number }) {
  const passages = DREAM_DOSSIER_SUPPLEMENT[id as keyof typeof DREAM_DOSSIER_SUPPLEMENT];
  if (!passages?.length) return null;
  return (
    <section className="dream-archive-record" data-after={after}>
      <header>
        <h3 lang="en">{DREAM_ARCHIVE_LABELS.record}</h3>
      </header>
      {passages.map((passage) => (
        <ArchivePassage key={passage.lines} passage={passage} />
      ))}
    </section>
  );
}

/** After the owner's profile paragraphs inside .dream-roster-body. */
export function RosterSupplement({ id }: { id: string }) {
  const passages = DREAM_ROSTER_SUPPLEMENT[id];
  if (!passages?.length) return null;
  return (
    <div className="dream-archive-add dream-roster-archive">
      {passages.map((passage) => (
        <ArchivePassage key={passage.lines} passage={passage} className="dream-roster-profile" />
      ))}
    </div>
  );
}

/** Rider, device, a note and a line after the owner's row of an existing agent code. */
export function AgentSupplement({ code }: { code: string }) {
  const supplement = DREAM_AGENT_SUPPLEMENT[code];
  if (!supplement) return null;
  return (
    <div className="dream-archive-add dream-agent-archive">
      {supplement.rider ? (
        <p className="dream-agent-rider">
          <span>
            <small lang="en">RIDER</small>
            {/* The site's name seams (after 仮面ライダー, ・ and ／): Safari has no
                auto-phrase and split device names mid-word in a narrow file. */}
            <span>
              <DisplayName value={supplement.rider.text} />
            </span>
          </span>
          {supplement.device ? (
            <span>
              <small lang="en">DEVICE</small>
              <span>
                <DisplayName value={supplement.device.text} />
              </span>
            </span>
          ) : null}
        </p>
      ) : null}
      {supplement.note ? (
        <ArchivePassage passage={supplement.note} className="dream-agent-note" />
      ) : null}
      {supplement.line ? (
        <p className="dream-agent-line dream-archive-line">
          {spoken(passageText(supplement.line))}
        </p>
      ) : null}
    </div>
  );
}

/** Codes the owner's roster does not list yet, in the roster's own grammar, after its list.
 *  A closed fold: twelve more rows would make the phone ledger a third longer again. */
export function AgentAdditions() {
  return (
    <div className="dream-archive-additions" data-dream-reveal>
      <details className="dream-archive-fold is-leaf">
        <FoldSummary mark={DREAM_ARCHIVE_LABELS.additions} />
        <ol className="dream-agent-roster">
          {DREAM_AGENT_ADDITIONS.map((agent) => (
            <li key={agent.code}>
              <span className="dream-agent-code">
                <b className={agent.code.length > 2 ? "is-long" : undefined}>
                  {agentCode(agent.code)}
                </b>
              </span>
              <div className="dream-agent-copy">
                <h5>{agent.name}</h5>
                <p className="dream-agent-rider">
                  <span>
                    <small lang="en">RIDER</small>
                    {agent.rider.text}
                  </span>
                </p>
                <ArchivePassage passage={agent.note} className="dream-agent-note" />
                <p className="dream-agent-line dream-archive-line">
                  {spoken(passageText(agent.line))}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}

/** After the owner's note of a record-sheet row (行動, 目的). */
export function RecordSupplement({ label }: { label: string }) {
  const passages = DREAM_RECORD_SUPPLEMENT[label];
  if (!passages?.length) return null;
  return (
    <>
      {passages.map((passage, index) => (
        <ArchivePassage
          key={passage.lines}
          passage={passage}
          className="dream-record-note"
          leadClassName={index === 0 ? "dream-archive-add" : undefined}
        />
      ))}
    </>
  );
}

/** A second paragraph under a member the owner already lists (inside its dd). */
export function FactionMemberNote({ id, name }: { id: string; name: string }) {
  const note = DREAM_FACTION_SUPPLEMENT[id]?.memberNotes?.[name];
  if (!note) return null;
  return (
    <ArchivePassage
      passage={note}
      className="dream-faction-member-note"
      leadClassName="dream-archive-add"
    />
  );
}

/** The last child of a faction card: statements, members and paragraphs from the source. */
export function FactionSupplement({ id }: { id: string }) {
  const supplement = DREAM_FACTION_SUPPLEMENT[id];
  if (!supplement) return null;
  const { statements, members, paragraphs } = supplement;
  if (!statements?.length && !members?.length && !paragraphs?.length) return null;
  return (
    <div className="dream-archive-add dream-faction-archive">
      {statements?.map((passage) => (
        <ArchivePassage
          key={passage.lines}
          passage={passage}
          className="dream-faction-archive-text"
        />
      ))}
      {members?.length ? (
        <dl className="dream-faction-members">
          {members.map((member) => (
            <div key={member.name}>
              <dt>{member.name}</dt>
              <dd>
                <ArchivePassage passage={member.note} />
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {paragraphs?.map((passage) => (
        <ArchivePassage
          key={passage.lines}
          passage={passage}
          className="dream-faction-archive-text"
        />
      ))}
    </div>
  );
}

/** One more passage inside a glossary term's dd. */
export function GlossarySupplement({ term }: { term: string }) {
  const passage = DREAM_GLOSSARY_SUPPLEMENT[term];
  if (!passage) return null;
  return <ArchivePassage passage={passage} leadClassName="dream-archive-add" />;
}

/** After the owner's list: the source's other words, in the same dt/dd grammar, behind a
 *  closed fold (fifteen open entries doubled 用語集 on phones). */
export function GlossaryIndex() {
  return (
    <div className="dream-glossary-index" data-dream-reveal>
      <details className="dream-archive-fold is-leaf">
        <FoldSummary mark={DREAM_ARCHIVE_LABELS.index} />
        <dl className="dream-glossary">
          {DREAM_GLOSSARY_INDEX.map((entry, index) => (
            <div key={entry.term} id={`dream-index-term-${index + 1}`}>
              <dt>{entry.term}</dt>
              <dd>
                <ArchivePassage passage={entry} />
              </dd>
            </div>
          ))}
        </dl>
      </details>
    </div>
  );
}
