import { TELOBOROS_OWNER_TEXT } from "./teloboros-record-text.ts";

// Everything below is read from the owner's text (teloboros-record-text.ts) by
// its own marks: 【\u3000】 chapters, 『\u3000』 / 《\u3000》 entries on a line of their own,
// ⬛︎ finishers and their 『』 calls, ・ bullets, ※ notes. One source line is
// one paragraph; nothing is joined, shortened or reworded.

export type TeloborosSpecRow = {
  label: string;
  normal: string;
  ultra: string | null;
};

export type TeloborosArchiveBlock = {
  kind: "paragraph" | "bullet";
  text: string;
};

export type TeloborosArchiveEntry = {
  title: string;
  calls: readonly string[];
  items?: readonly string[];
  blocks: readonly TeloborosArchiveBlock[];
};

export type TeloborosArchiveSection = {
  id: string;
  title: string;
  heading: string;
  entries: readonly TeloborosArchiveEntry[];
};

const OWNER_LINES = TELOBOROS_OWNER_TEXT.split("\n");

function bracketHeading(line: string): string | null {
  return line.trim().match(/^【[\u3000 ]*(.+?)[\u3000 ]*】$/)?.[1]?.trim() ?? null;
}

const ENTRY_TITLE = /^(?:《[^《》]+》|『[^『』]+』)$/;
const ITEM_LIST = /^『[^『』]+』(?:／『[^『』]+』)+$/;
const FINISHER = /^⬛︎/u;

const overviewStart = OWNER_LINES.findIndex((line) => bracketHeading(line) === "概要");
const firstChapter = OWNER_LINES.findIndex(
  (line, index) => index > overviewStart && bracketHeading(line) !== null,
);

if (overviewStart < 0 || firstChapter < 0) {
  throw new Error("記録の概要または記録章が見つかりません。");
}

/** The decorative rule that opens the record (✦・┈…・✦), kept as written. */
export const TELOBOROS_RULE: string = OWNER_LINES.find((line) => line.trim())!.trim();

/** The record's two names, as written: 《\u3000仮面ライダーレクソナンスサーガ\u3000エスクエーサー\u3000》 … */
export const TELOBOROS_NAMES: readonly string[] = Object.freeze(
  OWNER_LINES.slice(0, overviewStart)
    .map((line) => line.trim())
    .filter((line) => /^《.+》$/.test(line)),
);

/** The call lines as written, 【…】 included. */
export const TRANSFORMATION_CALL_LINES: readonly string[] = Object.freeze(
  OWNER_LINES.slice(0, overviewStart)
    .map((line) => line.trim())
    .filter((line) => /^【.+】$/.test(line)),
);

/** The same calls without the decorative 【】, as the call list shows them. */
export const TRANSFORMATION_CALL: readonly string[] = Object.freeze(
  TRANSFORMATION_CALL_LINES.map((line) => line.slice(1, -1)),
);

/** The overview chapter's heading as written: 【\u3000概要\u3000】 */
export const OVERVIEW_HEADING: string = OWNER_LINES[overviewStart].trim();

export const OVERVIEW: readonly string[] = Object.freeze(
  OWNER_LINES.slice(overviewStart + 1, firstChapter)
    .filter((line) => line.trim())
    .map((line) => line.trim()),
);

const specHeaderIndex = OWNER_LINES.findIndex((line) => line.includes("＜通常形態＞"));
const specHeader = OWNER_LINES[specHeaderIndex]?.match(/＜(.+?)＞[\s\u3000]+＜(.+?)＞/);
const firstSpecNote = OWNER_LINES.findIndex((line, index) => index > specHeaderIndex && line.startsWith("※"));

if (!specHeader || firstSpecNote < 0 || specHeaderIndex < 0) {
  throw new Error("記録の性能表が見つかりません。");
}

/** The table's two column names as the owner wrote them (＜通常形態＞, ＜ウルトラ＞). */
export const TELOBOROS_SPEC_COLUMNS: readonly string[] = Object.freeze([specHeader[1], specHeader[2]]);

// The table's column names exactly as the owner wrote them (＜通常形態＞ ＜ウルトラ＞).
export const TELOBOROS_SPEC_HEADERS = Object.freeze([specHeader[1], specHeader[2]]);

export const TELOBOROS_SPEC_ROWS: readonly TeloborosSpecRow[] = Object.freeze(
  OWNER_LINES.slice(specHeaderIndex + 1, firstSpecNote)
    .filter((line) => line.startsWith("■"))
    .map((line) => {
      const match = line.match(/^■(.+?)：\s*(.*)$/);
      if (!match) throw new Error(`性能行を読み取れません: ${line}`);
      const values = match[2].split(/[ \u3000]{2,}/).map((value) => value.trim()).filter(Boolean);
      if (values.length === 1) return Object.freeze({ label: match[1].trim(), normal: values[0], ultra: null });
      if (values.length === 2) {
        return Object.freeze({ label: match[1].trim(), normal: values[0], ultra: values[1] });
      }
      throw new Error(`性能値の列数が想定外です: ${line}`);
    }),
);

export const TELOBOROS_SPEC_NOTES: readonly string[] = Object.freeze(
  OWNER_LINES.slice(firstSpecNote, overviewStart)
    .map((line) => line.trim())
    .filter((line) => line.startsWith("※")),
);

type MutableEntry = {
  title: string;
  calls: string[];
  items?: string[];
  blocks: TeloborosArchiveBlock[];
};

type MutableSection = {
  id: string;
  title: string;
  heading: string;
  entries: MutableEntry[];
};

function parseArchive(): readonly TeloborosArchiveSection[] {
  const sections: MutableSection[] = [];
  let section: MutableSection | null = null;
  let entry: MutableEntry | null = null;

  const startEntry = (title: string) => {
    if (!section) throw new Error(`章の外に項目があります: ${title}`);
    entry = { title, calls: [], blocks: [] };
    section.entries.push(entry);
    return entry;
  };

  for (let index = firstChapter; index < OWNER_LINES.length; index += 1) {
    const text = OWNER_LINES[index].trim();
    if (!text) continue;

    const chapterTitle = bracketHeading(text);
    if (chapterTitle) {
      section = {
        id: `record-${String(sections.length + 1).padStart(2, "0")}`,
        title: chapterTitle,
        heading: text,
        entries: [],
      };
      sections.push(section);
      entry = null;
      continue;
    }

    if (FINISHER.test(text)) {
      startEntry(text);
      continue;
    }

    const current = entry as MutableEntry | null;
    if (
      current &&
      FINISHER.test(current.title) &&
      !current.blocks.length &&
      /^『[^『』]+』$/.test(text)
    ) {
      current.calls.push(text);
      continue;
    }

    if (ENTRY_TITLE.test(text)) {
      startEntry(text);
      continue;
    }

    if (ITEM_LIST.test(text)) {
      const list = startEntry("");
      list.items = text.match(/『[^『』]+』/g) ?? [];
      continue;
    }

    const target = (entry as MutableEntry | null) ?? startEntry("");
    target.blocks.push({ kind: text.startsWith("・") ? "bullet" : "paragraph", text });
  }

  return Object.freeze(
    sections.map((item) =>
      Object.freeze({
        ...item,
        entries: Object.freeze(
          item.entries.map((archiveEntry) =>
            Object.freeze({
              ...archiveEntry,
              calls: Object.freeze([...archiveEntry.calls]),
              items: archiveEntry.items ? Object.freeze([...archiveEntry.items]) : undefined,
              blocks: Object.freeze(archiveEntry.blocks.map((block) => Object.freeze({ ...block }))),
            }),
          ),
        ),
      }),
    ),
  );
}

export const TELOBOROS_ARCHIVE_SECTIONS = parseArchive();
