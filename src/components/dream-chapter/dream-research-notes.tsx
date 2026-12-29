import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { commitResearchEdit, type ResearchEdit } from "@/lib/dream-research-mutation";
import { DREAM_CASES } from "./dream-chapter-data";
import { selectDreamQuoteRange } from "./dream-quote-range";
import { DREAM_RESEARCH_SOURCES } from "./dream-research-sources";
import {
  emptyResearch,
  readResearch,
  DREAM_RESEARCH_KEY,
  createResearchAnchor,
  resolveResearchQuote,
  type ResearchData,
  type ResearchQuote,
  type ResearchNote,
} from "@/lib/dream-research-store.js";

type Passage = Omit<ResearchQuote, "id">;
const sourceLabel = (q: Passage) =>
  q.source ? `${q.source.title}・${q.paragraph}段落目` : `CASE ${q.caseNo}・${q.paragraph}段落目`;
const newId = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** A quote is captured only when the selected text maps exactly to its source paragraph. */
function selectedDreamPassage(selection: Selection | null): Passage | null {
  if (!selection || selection.isCollapsed || selection.rangeCount !== 1) return null;
  const range = selection.getRangeAt(0);
  const element =
    range.startContainer.nodeType === 1
      ? (range.startContainer as Element)
      : range.startContainer.parentElement;
  const paragraph = element?.closest<HTMLElement>("p[data-dream-reading-paragraph]");
  if (!paragraph || !paragraph.contains(range.endContainer)) return null;
  const kind = paragraph.dataset.sourceKind ?? "case";
  const sourceId = paragraph.dataset.sourceId ?? paragraph.dataset.caseNo;
  const source = DREAM_RESEARCH_SOURCES.find((item) => item.kind === kind && item.id === sourceId);
  const paragraphId =
    paragraph.dataset.paragraphId ??
    `dream-case-${sourceId}-paragraph-${paragraph.dataset.paragraphNo}`;
  const original = source?.paragraphs.find((item) => item.id === paragraphId);
  if (!source || !original) return null;
  const raw = selection.toString();
  const text = raw.trim();
  if (!text || text.length > 4000) return null;
  const before = range.cloneRange();
  before.selectNodeContents(paragraph);
  before.setEnd(range.startContainer, range.startOffset);
  // Number badges are outside the source text. Subtract their text from the prefix.
  const badge = paragraph.querySelector(".dream-reading-paragraph-number");
  const start = before.toString().length - (badge?.textContent?.length ?? 0) + raw.indexOf(text);
  const anchor = createResearchAnchor(original.text, start, start + text.length);
  if (!anchor || anchor.exact !== text) return null;
  return {
    caseNo: source.kind === "case" ? source.id : undefined,
    paragraph: source.paragraphs.indexOf(original) + 1,
    text,
    source: { kind: source.kind, id: source.id, title: source.title, paragraphId: original.id },
    anchor,
  };
}

export function DreamResearchNotes() {
  const [data, setData] = useState<ResearchData>(emptyResearch);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState("");
  const [notice, setNotice] = useState("");
  const [passage, setPassage] = useState<Passage | null>(null);
  const [portalTarget, setPortalTarget] = useState<Element | null>(null);
  const [pair, setPair] = useState<string[]>(["", ""]);
  const [thought, setThought] = useState("");
  const [editing, setEditing] = useState<ResearchNote | null>(null);
  const pendingSave = useRef(false);
  const mounted = useRef(false);
  const [saving, setSaving] = useState(false);
  const applyLatest = (latest: ResearchData) => {
    setData(latest);
    setPair((prior) => prior.map((id) => (latest.quotes.some((q) => q.id === id) ? id : "")));
  };
  useEffect(() => {
    mounted.current = true;
    const refresh = () => {
      try {
        const saved = readResearch(localStorage, DREAM_CASES);
        applyLatest(saved.data);
        if (saved.error) setStatus(saved.error);
      } catch {
        setStatus("このブラウザーでは保存記録を利用できません。");
      }
    };
    const onStorage = (event: StorageEvent) => {
      if (
        (event.key === DREAM_RESEARCH_KEY || event.key === null) &&
        event.storageArea === localStorage
      )
        refresh();
    };
    // A page restored from the back/forward cache received no storage events.
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) refresh();
    };
    refresh();
    window.addEventListener("storage", onStorage);
    window.addEventListener("dream-research-saved", refresh);
    window.addEventListener("pageshow", onPageShow);
    setReady(true);
    const select = () => {
      const selection = window.getSelection();
      const selected = selectedDreamPassage(selection);
      setPassage(selected);
      const node = selection?.anchorNode;
      const element = node?.nodeType === 1 ? (node as Element) : node?.parentElement;
      setPortalTarget(element?.closest("dialog[open]") ?? null);
    };
    document.addEventListener("selectionchange", select);
    return () => {
      mounted.current = false;
      document.removeEventListener("selectionchange", select);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("dream-research-saved", refresh);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 7000);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const persist = async (edit: ResearchEdit, message: string, announce = false) => {
    if (pendingSave.current) return false;
    pendingSave.current = true;
    setSaving(true);
    try {
      const result = await commitResearchEdit(edit, () => localStorage, () => navigator.locks);
      if (!mounted.current) {
        // A new visit in the same tab will not receive a native storage event.
        if (!result.error) window.dispatchEvent(new Event("dream-research-saved"));
        return false;
      }
      if (result.data) applyLatest(result.data);
      if (result.preserveAsNew) setEditing(null);
      setStatus(result.error || message);
      if (announce) setNotice(result.error || message);
      return !result.error;
    } finally {
      pendingSave.current = false;
      setSaving(false);
    }
  };
  const saveQuote = async () => {
    if (!passage) return;
    const quote = { ...passage, id: newId() };
    if (
      await persist({ kind: "addQuote", quote }, "出典とともに引用を端末へ保存しました。", true)
    ) {
      setPair((previous) =>
        previous.includes("")
          ? previous.map((id, i) => (i === previous.indexOf("") ? quote.id : id))
          : previous,
      );
    }
  };
  const jump = (q: ResearchQuote, opener: HTMLButtonElement) => {
    const resolved = resolveResearchQuote(q, DREAM_RESEARCH_SOURCES);
    if (resolved.status !== "resolved") {
      setStatus("現在の本文では引用位置を一意に確認できません。当時の引用と出典を表示しています。");
      return;
    }
    if (resolved.source.kind === "person") {
      opener.dispatchEvent(
        new CustomEvent("dream-research-open-source", {
          bubbles: true,
          detail: {
            kind: "person",
            id: resolved.source.id,
            paragraphId: resolved.paragraph.id,
            start: resolved.start,
            end: resolved.end,
          },
        }),
      );
      return;
    }
    const target = document.getElementById(resolved.paragraph.id);
    if (!target) {
      setStatus("元の段落が見つかりませんでした。");
      return;
    }
    for (let parent = target.parentElement; parent; parent = parent.parentElement)
      if (parent instanceof HTMLDetailsElement) parent.open = true;
    target.scrollIntoView({ block: "center", behavior: "instant" });
    target.focus({ preventScroll: true });
    selectDreamQuoteRange(target, resolved.paragraph.text, resolved.start, resolved.end);
    history.replaceState(history.state, "", `#${target.id}`);
  };
  const renderQuote = (q: ResearchQuote) => {
    const resolved = resolveResearchQuote(q, DREAM_RESEARCH_SOURCES);
    return (
      <>
        <blockquote>{q.text}</blockquote>
        <p className="dream-research-source">保存時の出典：{sourceLabel(q)}</p>
        {resolved.status === "resolved" ? (
          <button
            type="button"
            className="dream-research-jump"
            onClick={(event) => jump(q, event.currentTarget)}
          >
            出典の引用箇所へ戻る
          </button>
        ) : (
          <p className="dream-research-unresolved">
            {resolved.status === "ambiguous"
              ? "引用箇所の候補が複数あるため、現在の位置を確定できません。"
              : "本文が変更されたため、現在の引用箇所を確認できません。"}
            保存時の引用を残しています。
          </p>
        )}
      </>
    );
  };
  return (
    <>
      <section
        className="dream-research-notes"
        id="dream-research-notes"
        aria-labelledby="dream-research-title"
      >
        <header className="dream-research-header">
          <h2 id="dream-research-title">引用と思索</h2>
          <p className="dream-research-lead">
            本文や読書室の人物資料から一節を選択して引用を保存。二つの引用を並べて、考察を残せます。記録はこの端末のブラウザーに保存されます。
          </p>
        </header>
        {passage ? (
          <div className="dream-research-selection">
            <blockquote>{passage.text}</blockquote>
            <p className="dream-research-source">{sourceLabel(passage)}</p>
          </div>
        ) : (
          <p className="dream-research-guide">
            本文の一つの段落内で、保存したい言葉を選択してください。
          </p>
        )}
        {!passage && (
          <button type="button" disabled>
            本文の一節を選択して保存
          </button>
        )}
        <p className="dream-research-status" role="status" aria-live="polite">
          {status}
        </p>
        <details className="dream-research-ledger" open>
          <summary>保存した引用（{data.quotes.length}）</summary>
          {data.quotes.length === 0 && (
            <p className="dream-research-empty">まだ引用はありません。</p>
          )}
          <ol className="dream-research-quotes">
            {data.quotes.map((q) => (
              <li key={q.id} className="dream-research-quote-card">
                {renderQuote(q)}
                <button
                  type="button"
                  className="dream-research-delete"
                  disabled={saving}
                  onClick={async () => {
                    if (
                      await persist(
                        { kind: "deleteQuote", id: q.id, originalNotes: data.notes },
                        "引用と、それを使った考察を削除しました。",
                      )
                    ) {
                      if (editing?.quoteIds.includes(q.id)) setEditing(null);
                    }
                  }}
                >
                  引用を削除（関連する考察も削除）
                </button>
              </li>
            ))}
          </ol>
        </details>
        <h3>{editing ? "考察を再訪" : "二つの引用を読み比べる"}</h3>
        <div className="dream-research-pair">
          {[0, 1].map((slot) => {
            const selectedQuote = data.quotes.find((q) => q.id === pair[slot]);
            return (
              <div key={slot} className="dream-research-slot">
                <label htmlFor={`dream-research-quote-${slot}`}>引用 {slot + 1}</label>
                <select
                  id={`dream-research-quote-${slot}`}
                  disabled={saving}
                  value={pair[slot]}
                  onChange={(e) => setPair(pair.map((id, i) => (i === slot ? e.target.value : id)))}
                >
                  <option value="">引用を選ぶ</option>
                  {data.quotes.map((q) => (
                    <option key={q.id} value={q.id}>
                      {sourceLabel(q)}：{q.text.slice(0, 35)}
                    </option>
                  ))}
                </select>
                {selectedQuote && renderQuote(selectedQuote)}
              </div>
            );
          })}
        </div>
        <label className="dream-research-thought-label" htmlFor="dream-research-thought">
          自分の考察
        </label>
        <textarea
          id="dream-research-thought"
          rows={5}
          readOnly={saving}
          maxLength={8000}
          value={thought}
          onChange={(e) => setThought(e.target.value)}
        />
        <div className="dream-research-form-actions">
          <button
            type="button"
            className="dream-research-submit"
            disabled={
              saving || !ready || !thought.trim() || !pair[0] || !pair[1] || pair[0] === pair[1]
            }
            onClick={async () => {
              const note = {
                id: editing?.id ?? newId(),
                quoteIds: [...pair],
                thought: thought.trim(),
              };
              if (
                await persist(
                  { kind: "saveNote", note, original: editing },
                  "二つの引用と考察を端末へ保存しました。",
                )
              ) {
                setThought("");
                setEditing(null);
              }
            }}
          >
            {editing ? "考察を更新" : "引用と考察を保存"}
          </button>
          {editing && (
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setEditing(null);
                setThought("");
                setPair(["", ""]);
              }}
            >
              新しい考察へ
            </button>
          )}
        </div>
        {pair[0] && pair[0] === pair[1] && (
          <p className="dream-research-pair-hint">読み比べるには別の引用を選んでください。</p>
        )}
        <h3>保存した考察（{data.notes.length}）</h3>
        {data.notes.length === 0 && <p className="dream-research-empty">まだ考察はありません。</p>}
        <ol className="dream-research-saved">
          {data.notes.map((n) => (
            <li key={n.id} className="dream-research-note-card">
              <div className="dream-research-pair">
                {n.quoteIds.map((id) => {
                  const q = data.quotes.find((item) => item.id === id);
                  return q ? (
                    <div key={id} className="dream-research-paired-quote">
                      {renderQuote(q)}
                    </div>
                  ) : null;
                })}
              </div>
              <p className="dream-research-thought">{n.thought}</p>
              <div className="dream-research-note-actions">
                <a
                  href="#dream-research-thought"
                  onClick={() => {
                    if (pendingSave.current) return;
                    setPair([...n.quoteIds]);
                    setThought(n.thought);
                    setEditing(n);
                  }}
                >
                  この考察を再訪・編集
                </a>
                <button
                  type="button"
                  className="dream-research-delete"
                  disabled={saving}
                  onClick={async () => {
                    if (
                      (await persist(
                        { kind: "deleteNote", original: n },
                        "考察を削除しました。",
                      )) &&
                      editing?.id === n.id
                    ) {
                      setEditing(null);
                      setThought("");
                    }
                  }}
                >
                  考察を削除
                </button>
              </div>
            </li>
          ))}
        </ol>
      </section>
      {ready &&
        (passage || notice) &&
        createPortal(
          <aside className="dream-research-floating" aria-label="引用の保存">
            {notice && (
              <p role="status" aria-live="polite">
                {notice}{" "}
                <a
                  href="#dream-research-notes"
                  onClick={() => {
                    setNotice("");
                    setPassage(null);
                  }}
                >
                  引用と思索を開く
                </a>
              </p>
            )}
            {passage && (
              <button
                type="button"
                onPointerDown={(event) => event.preventDefault()}
                disabled={saving}
                onClick={saveQuote}
              >
                選択した一節を保存
              </button>
            )}
          </aside>,
          portalTarget?.isConnected ? portalTarget : document.body,
        )}
    </>
  );
}
