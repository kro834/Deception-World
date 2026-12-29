import {
  DREAM_RESEARCH_KEY,
  readResearchForEdit,
  removeResearchQuote,
  writeResearch,
  type ResearchData,
  type ResearchNote,
  type ResearchQuote,
} from "./dream-research-store.js";

/** Represent the user's one operation, never an entire tab's old collection. */
export type ResearchEdit =
  | { kind: "addQuote"; quote: ResearchQuote }
  | { kind: "deleteQuote"; id: string; originalNotes: readonly ResearchNote[] }
  | { kind: "saveNote"; note: ResearchNote; original: ResearchNote | null }
  | { kind: "deleteNote"; original: ResearchNote };

type EditResult = {
  data?: ResearchData;
  error?: string;
  preserveAsNew?: boolean;
};
const failure =
  "端末に保存できませんでした。入力内容を残しています。空き容量や保存設定をご確認ください。";
const deleteConflict =
  "別のタブで更新されたため削除しませんでした。最新の考察を確認してください。";

function sameNote(a: ResearchNote | undefined, b: ResearchNote) {
  return (
    a?.thought === b.thought && a.quoteIds[0] === b.quoteIds[0] && a.quoteIds[1] === b.quoteIds[1]
  );
}

export function applyResearchEdit(data: ResearchData, edit: ResearchEdit): EditResult {
  if (edit.kind === "addQuote") {
    const q = edit.quote;
    if (
      data.quotes.some(
        (x) =>
          x.id === q.id ||
          ((x.source?.kind ?? "case") === (q.source?.kind ?? "case") &&
            (x.source?.id ?? x.caseNo) === (q.source?.id ?? q.caseNo) &&
            x.paragraph === q.paragraph &&
            x.text === q.text &&
            x.anchor?.prefix === q.anchor?.prefix &&
            x.anchor?.suffix === q.anchor?.suffix),
      )
    )
      return { data, error: "この一節は保存済みです。" };
    if (data.quotes.length >= 100)
      return { data, error: "引用は100件まで保存できます。不要な引用を削除してください。" };
    return { data: { ...data, quotes: [...data.quotes, q] } };
  }
  if (edit.kind === "deleteQuote") {
    // The reader agreed to remove the related notes visible at the time of
    // the click. A different tab may have added or revised one before our lock.
    for (const note of data.notes) {
      if (
        note.quoteIds.includes(edit.id) &&
        !sameNote(edit.originalNotes.find((prior) => prior.id === note.id), note)
      )
        return { data, error: deleteConflict };
    }
    return { data: removeResearchQuote(data, edit.id) };
  }
  if (edit.kind === "deleteNote") {
    const current = data.notes.find((n) => n.id === edit.original.id);
    if (current && !sameNote(current, edit.original))
      return { data, error: deleteConflict };
    return { data: { ...data, notes: data.notes.filter((n) => n.id !== edit.original.id) } };
  }
  const { note, original } = edit;
  if (
    original &&
    !sameNote(
      data.notes.find((n) => n.id === original.id),
      original,
    )
  ) {
    return {
      data,
      preserveAsNew: true,
      error:
        "元の考察が別のタブで変更されました。入力は残っています。新しい考察として保存できます。",
    };
  }
  if (!note.quoteIds.every((id) => data.quotes.some((q) => q.id === id))) {
    return {
      data,
      error: "選んだ引用が別のタブで削除されました。入力は残っています。引用を選び直してください。",
    };
  }
  if (!original && data.notes.length >= 100)
    return { data, error: "考察は100件まで保存できます。" };
  return {
    data: {
      ...data,
      notes: original
        ? data.notes.map((n) => (n.id === original.id ? note : n))
        : [...data.notes, note],
    },
  };
}

/** Re-read inside the origin-wide lock: two visible tabs can save in the
 * same frame before either receives a storage event. Older engines without
 * Web Locks still re-read immediately before the synchronous write. */
export async function commitResearchEdit(
  edit: ResearchEdit,
  getStorage: () => Pick<Storage, "getItem" | "setItem">,
  locks?: Pick<LockManager, "request"> | (() => Pick<LockManager, "request"> | undefined),
): Promise<EditResult> {
  const apply = () => {
    const storage = getStorage();
    const latest = readResearchForEdit(storage);
    if (latest.fatal) return { error: latest.error };
    const next = applyResearchEdit(latest.data, edit);
    if (next.error || !next.data) return next;
    // Entries this version cannot show stay in storage untouched: one bad
    // entry must neither block every later save nor be discarded by one.
    return writeResearch(storage, latest.preserve(next.data))
      ? next
      : { data: latest.data, error: failure };
  };
  try {
    // The getter itself can throw in a storage-restricted window.
    const manager = typeof locks === "function" ? locks() : locks;
    return manager ? await manager.request(DREAM_RESEARCH_KEY, apply) : apply();
  } catch {
    return { error: failure };
  }
}
