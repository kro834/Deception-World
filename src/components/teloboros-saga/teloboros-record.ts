import { TELOBOROS_OWNER_TEXT } from "./teloboros-record-text.ts";

export type TeloborosSpecRow = {
  label: string;
  normal: string;
  ultra: string | null;
};

export type TeloborosArchiveEntry = {
  title: string;
  paragraphs: readonly string[];
  calls: readonly string[];
  items?: readonly string[];
};

export type TeloborosArchiveSection = {
  id: string;
  title: string;
  heading: string;
  entries: readonly TeloborosArchiveEntry[];
};

const OWNER_LINES = TELOBOROS_OWNER_TEXT.split("\n");

function bracketHeading(line: string): string | null {
  return line.match(/^【[\u3000 ]*(.+?)[\u3000 ]*】$/)?.[1]?.trim() ?? null;
}

const overviewStart = OWNER_LINES.findIndex((line) => bracketHeading(line) === "概要");
const firstChapter = OWNER_LINES.findIndex(
  (line, index) => index > overviewStart && bracketHeading(line) === "変身システム・単方向異相変換機構",
);

if (overviewStart < 0 || firstChapter < 0) {
  throw new Error("テロボロスサーガの概要または記録章が見つかりません。");
}

export const TRANSFORMATION_CALL: readonly string[] = Object.freeze(
  OWNER_LINES.slice(0, overviewStart).flatMap((line) => {
    const call = line.trim().match(/^【(.+?)】$/)?.[1];
    return call ? [call] : [];
  }),
);

export const OVERVIEW: readonly string[] = Object.freeze(
  OWNER_LINES.slice(overviewStart + 1, firstChapter)
    .filter((line) => line.trim())
    .map((line) => line.trim()),
);

const specHeaderIndex = OWNER_LINES.findIndex((line) => line.includes("＜通常形態＞"));
const specHeader = OWNER_LINES[specHeaderIndex]?.match(/＜(.+?)＞\s+＜(.+?)＞/);
const firstSpecNote = OWNER_LINES.findIndex((line, index) => index > specHeaderIndex && line.startsWith("※"));
const overviewHeadingIndex = OWNER_LINES.findIndex((line) => bracketHeading(line) === "概要");

if (!specHeader || firstSpecNote < 0 || specHeaderIndex < 0) {
  throw new Error("テロボロスサーガの性能表が見つかりません。");
}

export const TELOBOROS_SPEC_HEADERS = Object.freeze([
  `${specHeader[1]}（マックス）`,
  specHeader[2],
]);

export const TELOBOROS_SPEC_ROWS: readonly TeloborosSpecRow[] = Object.freeze(
  OWNER_LINES.slice(specHeaderIndex + 1, firstSpecNote)
    .filter((line) => line.startsWith("■"))
    .map((line) => {
      const match = line.match(/^■(.+?)：\s*(.*)$/);
      if (!match) throw new Error(`性能行を読み取れません: ${line}`);
      const values = match[2].split(/[ \u3000]{2,}/).map((value) => value.trim()).filter(Boolean);
      if (values.length === 1) return { label: match[1].trim(), normal: values[0], ultra: null };
      if (values.length === 2) {
        return { label: match[1].trim(), normal: values[0], ultra: values[1] };
      }
      throw new Error(`性能値の列数が想定外です: ${line}`);
    }),
);

export const TELOBOROS_SPEC_NOTES: readonly string[] = Object.freeze(
  OWNER_LINES.slice(firstSpecNote, overviewHeadingIndex).filter((line) => line.startsWith("※")),
);

const CHAPTER_TITLES = [
  "変身システム・単方向異相変換機構",
  "統合演算・第18世代超低遅延制御系",
  "装甲・閉路環流推進デバイス",
  "形態段階",
  "固有能力・武装",
  "追加武装",
  "専用武装",
  "必殺技",
] as const;

type MutableEntry = {
  title: string;
  paragraphs: string[];
  calls: string[];
  items?: string[];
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
  let paragraphLines: string[] = [];

  const flushParagraph = () => {
    if (entry && paragraphLines.length) entry.paragraphs.push(paragraphLines.join(""));
    paragraphLines = [];
  };

  const flushEntry = () => {
    flushParagraph();
    if (section && entry) section.entries.push(entry);
    entry = null;
  };

  for (let index = firstChapter; index < OWNER_LINES.length; index += 1) {
    const line = OWNER_LINES[index];
    const chapterTitle = bracketHeading(line);
    if (chapterTitle && (CHAPTER_TITLES as readonly string[]).includes(chapterTitle)) {
      flushEntry();
      section = {
        id: `record-${String(sections.length + 1).padStart(2, "0")}`,
        title: chapterTitle,
        heading: line.trim(),
        entries: [],
      };
      sections.push(section);
      continue;
    }
    if (!section) continue;

    const text = line.trim();
    if (!text) {
      flushParagraph();
      continue;
    }

    if (section.title === "追加武装" && !entry) {
      entry = {
        title: "",
        paragraphs: [],
        calls: [],
        items: text.match(/『[^』]+』/g) ?? [text],
      };
      continue;
    }

    const weapon = text.match(/^(・『.*?』)：(.*)$/);
    if (weapon) {
      flushEntry();
      entry = { title: `${weapon[1]}：`, paragraphs: [], calls: [] };
      paragraphLines.push(weapon[2]);
      continue;
    }

    if (section.title === "必殺技" && text.startsWith("⬛︎ ")) {
      flushEntry();
      entry = { title: text, paragraphs: [], calls: [] };
      continue;
    }

    if (section.title === "必殺技" && entry?.title.startsWith("⬛︎ ") && /^『.*』$/.test(text)) {
      flushParagraph();
      entry.calls.push(text);
      continue;
    }

    const followsBlankLine = index > firstChapter && !OWNER_LINES[index - 1].trim();
    if (text.startsWith("《") || (followsBlankLine && text.startsWith("『"))) {
      flushEntry();
      entry = { title: text, paragraphs: [], calls: [] };
      continue;
    }

    if (!entry) entry = { title: "", paragraphs: [], calls: [] };
    paragraphLines.push(text);
  }
  flushEntry();

  if (sections.length !== CHAPTER_TITLES.length) {
    throw new Error(`記録章の数が想定外です: ${sections.length}`);
  }
  return Object.freeze(
    sections.map((item) =>
      Object.freeze({
        ...item,
        entries: Object.freeze(
          item.entries.map((archiveEntry) =>
            Object.freeze({
              ...archiveEntry,
              paragraphs: Object.freeze([...archiveEntry.paragraphs]),
              calls: Object.freeze([...archiveEntry.calls]),
              items: archiveEntry.items ? Object.freeze([...archiveEntry.items]) : undefined,
            }),
          ),
        ),
      }),
    ),
  );
}

export const TELOBOROS_ARCHIVE_SECTIONS = parseArchive();
