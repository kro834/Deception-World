import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { useLoadGate } from "@/components/load-gate";
import { SEARCH_CATEGORIES, SEARCH_DOCUMENTS } from "./search-data";
import {
  groupSearchResults,
  searchDocuments,
  suggestSearchQueries,
  type SearchResult,
} from "./search-engine";
import { clearRecentSearches, rememberSearch, useRecentSearches } from "./search-recent";
import { Highlighted, HighlightedName, ResultOption } from "./search-ui";
import { isSearchCompositionKey, placeLabel, stepActive } from "./search-ui-helpers";
import { ScreeningEndedBadge, isScreeningEnded } from "@/components/screening-ended";
import { useOpenResult } from "./use-open-result";
import { documentArt } from "@/lib/record-art";
import { recordImage } from "@/lib/record-images";
import quickSearchCssUrl from "../../styles-quick-search.css?url";

const PER_GROUP = 3;
const MAX_RESULTS = 9;
const CATEGORY_ORDER = SEARCH_CATEGORIES.slice(1).map((item) => item.id as string);
const categoryLabel = (id: string) => SEARCH_CATEGORIES.find((item) => item.id === id)?.label ?? "";

const SHORTCUTS = [
  { id: "search", to: "/search", label: "全文検索" },
  { id: "library", to: "/library", label: "資料室・しおり" },
  { id: "world", to: "/world", label: "ディセプションワールド" },
  { id: "dream-chapter", to: "/dream-chapter", label: "夢の章" },
] as const;

type Option =
  | { kind: "result"; id: string; result: SearchResult }
  | { kind: "all"; id: string; count: number }
  | { kind: "recent"; id: string; query: string }
  | { kind: "link"; id: string; to: string; label: string };

export default function QuickSearchDialog({
  open,
  seed = "",
  onSeeded,
  onClose,
}: {
  open: boolean;
  /** Keys typed before the overlay first painted (kept by the host). */
  seed?: string;
  onSeeded?: () => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState("");
  const [active, setActive] = useState(-1);
  const [composing, setComposing] = useState(false);
  const compositionEndedRef = useRef(-Infinity);
  const typed = useDeferredValue(draft);
  const trimmed = typed.trim();
  const query = draft.trim();
  const recent = useRecentSearches();
  const [recentNotice, setRecentNotice] = useState("");
  const openResult = useOpenResult();
  const { go } = useLoadGate();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setComposing(false);
      compositionEndedRef.current = -Infinity;
      dialog.showModal();
      inputRef.current?.focus();
      if (seed) {
        setDraft(seed);
        onSeeded?.();
      } else inputRef.current?.select();
    } else if (!open && dialog.open) dialog.close();
    // The seed is read once, as the overlay opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    const viewport = window.visualViewport;
    if (!open || !dialog || !viewport) return;
    let frame = 0;
    const reset = () => {
      dialog.style.removeProperty("--qs-visible-height");
      dialog.style.removeProperty("--qs-visible-top");
      delete dialog.dataset.keyboardViewport;
    };
    const measure = () => {
      frame = 0;
      // Safari can leave dvh unchanged when the software keyboard opens.
      // Pinch zoom keeps its native pan and zoom behavior.
      if (Math.abs(viewport.scale - 1) > 0.01 || window.innerHeight - viewport.height < 88) {
        reset();
        return;
      }
      dialog.style.setProperty("--qs-visible-height", `${Math.floor(viewport.height)}px`);
      dialog.style.setProperty(
        "--qs-visible-top",
        `${Math.max(0, Math.round(viewport.offsetTop))}px`,
      );
      dialog.dataset.keyboardViewport = "true";
    };
    const queue = () => {
      if (!frame) frame = window.requestAnimationFrame(measure);
    };
    measure();
    viewport.addEventListener("resize", queue);
    viewport.addEventListener("scroll", queue);
    window.addEventListener("resize", queue);
    return () => {
      window.cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", queue);
      viewport.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
      reset();
    };
  }, [open]);

  const results = useMemo(
    () => (trimmed ? searchDocuments(SEARCH_DOCUMENTS, trimmed) : []),
    [trimmed],
  );
  const suggestions = useMemo(
    () => (trimmed && !results.length ? suggestSearchQueries(SEARCH_DOCUMENTS, trimmed, 3) : []),
    [results.length, trimmed],
  );

  const { sections, options } = useMemo(() => {
    const list: Option[] = [];
    const parts: { label: string; items: Option[] }[] = [];
    if (trimmed) {
      let left = MAX_RESULTS;
      for (const group of groupSearchResults(results, CATEGORY_ORDER, true)) {
        if (left <= 0) break;
        const items: Option[] = group.results
          .slice(0, Math.min(PER_GROUP, left))
          .map((result) => ({ kind: "result", id: `qs-${result.document.id}`, result }));
        left -= items.length;
        parts.push({
          label: categoryLabel(group.category),
          items,
        });
        list.push(...items);
      }
      if (results.length) {
        const all: Option = { kind: "all", id: "qs-all", count: results.length };
        parts.push({ label: "", items: [all] });
        list.push(all);
      }
    } else {
      if (recent.length) {
        const items: Option[] = recent.map((query, index) => ({
          kind: "recent",
          id: `qs-recent-${index}`,
          query,
        }));
        parts.push({ label: "最近の検索", items });
        list.push(...items);
      }
      const links: Option[] = SHORTCUTS.map((link) => ({
        kind: "link",
        id: `qs-link-${link.id}`,
        to: link.to,
        label: link.label,
      }));
      parts.push({ label: "ページ", items: links });
      list.push(...links);
    }
    return { sections: parts, options: list };
  }, [recent, results, trimmed]);

  useEffect(() => setActive(-1), [query]);
  const visibleCount = options.filter((option) => option.kind === "result").length;
  const activeOption = query === trimmed && active >= 0 ? options[active] : undefined;
  useEffect(() => {
    const list = listRef.current;
    const row = activeOption && list?.ownerDocument.getElementById(activeOption.id);
    if (!list || !row) return;
    const bounds = list.getBoundingClientRect();
    const { top, bottom } = row.getBoundingClientRect();
    if (top < bounds.top) list.scrollTop += top - bounds.top;
    else if (bottom > bounds.bottom)
      list.scrollTop += Math.min(top - bounds.top, bottom - bounds.bottom);
  }, [activeOption]);

  const closeThen = (action: () => void) => {
    onClose();
    // Let the dialog hand focus back before the route changes.
    window.requestAnimationFrame(action);
  };

  const openAllResults = (query: string, fromKeyboard: boolean) => {
    if (query) rememberSearch(query);
    closeThen(
      () => void go({ to: "/search", search: { q: query }, focusDestination: fromKeyboard }),
    );
  };

  const choose = (option: Option, fromKeyboard: boolean) => {
    if (query !== trimmed) return;
    if (option.kind === "recent") {
      setDraft(option.query);
      inputRef.current?.focus();
      return;
    }
    if (option.kind === "result") {
      if (trimmed) rememberSearch(trimmed);
      closeThen(
        () =>
          void openResult(
            option.result,
            fromKeyboard,
            undefined,
            trimmed ? `「${trimmed}」` : undefined,
          ),
      );
    } else if (option.kind === "all") openAllResults(trimmed, fromKeyboard);
    else closeThen(() => void go({ to: option.to, focusDestination: fromKeyboard }));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const native = event.nativeEvent;
    if (isSearchCompositionKey(native, composing, compositionEndedRef.current, performance.now())) {
      if (event.key === "Enter" || event.key === "Escape") event.preventDefault();
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (query !== trimmed) return;
      setActive((current) =>
        stepActive(current, options.length, event.key === "ArrowDown" ? 1 : -1),
      );
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (query !== trimmed) {
        // The selected option can still belong to the prior query during a deferred render.
        if (query && searchDocuments(SEARCH_DOCUMENTS, query).length) openAllResults(query, true);
        return;
      }
      const target = activeOption ?? (trimmed && results.length ? options.at(-1) : undefined);
      if (target) choose(target, true);
    } else if (event.key === "Escape" && draft) {
      // First Escape clears the field; the next one closes.
      event.preventDefault();
      setDraft("");
    }
  };

  const linkClick =
    (activate: (fromKeyboard: boolean) => void) => (event: MouseEvent<HTMLAnchorElement>) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      activate(event.detail === 0);
    };

  return (
    <dialog
      ref={dialogRef}
      className="quick-search dg-dialog"
      aria-labelledby="quick-search-title"
      onClose={onClose}
      onCancel={(event) => {
        if (composing || performance.now() - compositionEndedRef.current < 50) {
          event.preventDefault();
          return;
        }
        if (draft) {
          event.preventDefault();
          setDraft("");
          inputRef.current?.focus();
        }
      }}
      onClick={(event) => {
        // A press on the backdrop (the dialog box itself, outside the panel) closes.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {/* React hoists this into <head> and holds the overlay until it loads. */}
      <link rel="stylesheet" href={quickSearchCssUrl} precedence="default" />
      <div className="quick-search-panel">
        <div className="quick-search-head">
          <p id="quick-search-title">クイック検索</p>
          <button type="button" className="quick-search-close" onClick={onClose}>
            閉じる<kbd aria-hidden="true">Esc</kbd>
          </button>
        </div>
        <div className="quick-search-field">
          <svg viewBox="0 0 24 24" fill="none" width="18" height="18" aria-hidden="true">
            <circle cx="10.5" cy="10.5" r="6.5" stroke="currentColor" strokeWidth="1.6" />
            <path
              d="m15.5 15.5 5 5"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </svg>
          <input
            ref={inputRef}
            type="search"
            role="combobox"
            aria-label="資料を検索"
            aria-expanded={options.length > 0}
            aria-controls="quick-search-list"
            aria-autocomplete="list"
            aria-activedescendant={activeOption?.id}
            aria-describedby="quick-search-hint"
            value={draft}
            maxLength={120}
            placeholder="人物名・ライダー名・用語"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="search"
            onChange={(event) => setDraft(event.target.value)}
            onCompositionStart={() => setComposing(true)}
            onCompositionEnd={(event) => {
              setComposing(false);
              compositionEndedRef.current = performance.now();
              setDraft(event.currentTarget.value);
            }}
            onKeyDown={onKeyDown}
          />
          {draft ? (
            <button
              type="button"
              className="quick-search-clear"
              aria-label="検索語を消す"
              onClick={() => {
                setDraft("");
                inputRef.current?.focus();
              }}
            >
              <span aria-hidden="true">×</span>
            </button>
          ) : null}
        </div>
        <div
          id="quick-search-list"
          ref={listRef}
          role="listbox"
          aria-label={trimmed ? `「${trimmed}」の検索結果` : "最近の検索とページ"}
          className="quick-search-list"
          hidden={!options.length}
        >
          {sections.map((section, index) => (
            <div
              key={section.label || `section-${index}`}
              role="group"
              aria-label={section.label || undefined}
              className="quick-search-group"
              data-kind={section.items[0]?.kind}
            >
              {section.label ? (
                <div className="quick-search-group-label" role="presentation" aria-hidden="true">
                  <span>{section.label}</span>
                </div>
              ) : null}
              {section.items.map((option) => {
                const isActive = activeOption?.id === option.id;
                if (option.kind === "result") {
                  const { result } = option;
                  const art = documentArt(result.document, 0);
                  return (
                    <ResultOption
                      key={option.id}
                      id={option.id}
                      result={result}
                      active={isActive}
                      className="quick-search-option is-record"
                      onOpen={(_, fromKeyboard) => choose(option, fromKeyboard)}
                    >
                      <span
                        className="quick-search-art"
                        aria-hidden="true"
                        data-edition={art.edition}
                      >
                        {art.src ? (
                          <img
                            {...recordImage(art.src, "row")}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            style={art.pos ? { objectPosition: art.pos } : undefined}
                          />
                        ) : (
                          <span>{categoryLabel(result.document.category)}</span>
                        )}
                      </span>
                      <span className="quick-search-option-body">
                        <span className="quick-search-option-title">
                          <HighlightedName
                            text={result.document.title}
                            ranges={result.titleRanges}
                          />
                        </span>
                        <span className="quick-search-option-place">
                          {placeLabel(result.document)}
                          {result.section ? ` · ${result.section}` : ""}
                          {isScreeningEnded(result.document.to) ? (
                            <>
                              {" "}
                              <ScreeningEndedBadge />
                            </>
                          ) : null}
                        </span>
                        <span className="quick-search-option-snippet">
                          <Highlighted text={result.snippet} ranges={result.snippetRanges} />
                        </span>
                      </span>
                    </ResultOption>
                  );
                }
                const href =
                  option.kind === "all"
                    ? `/search?q=${encodeURIComponent(trimmed)}`
                    : option.kind === "link"
                      ? option.to
                      : `/search?q=${encodeURIComponent(option.query)}`;
                return (
                  <a
                    key={option.id}
                    id={option.id}
                    role="option"
                    aria-selected={isActive}
                    data-active={isActive ? "true" : undefined}
                    tabIndex={-1}
                    href={href}
                    className={`quick-search-option is-${option.kind}`}
                    onClick={linkClick((fromKeyboard) => choose(option, fromKeyboard))}
                  >
                    {option.kind === "all" ? (
                      <>
                        <span className="quick-search-option-title">
                          「{trimmed}」の検索結果をすべて見る
                        </span>
                        <span className="quick-search-option-place">{option.count}件</span>
                      </>
                    ) : option.kind === "recent" ? (
                      <span className="quick-search-option-title">{option.query}</span>
                    ) : (
                      <>
                        <span className="quick-search-option-title">
                          {option.label}
                          {isScreeningEnded(option.to) ? (
                            <>
                              {" "}
                              <ScreeningEndedBadge />
                            </>
                          ) : null}
                        </span>
                        <span className="quick-search-option-place" aria-hidden="true">
                          ↗
                        </span>
                      </>
                    )}
                  </a>
                );
              })}
            </div>
          ))}
        </div>
        {trimmed && !results.length ? (
          <div className="quick-search-empty" role="status">
            <p>一致する資料が見つかりませんでした。</p>
            {suggestions.length ? (
              <div>
                <span>もしかして</span>
                {suggestions.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => {
                      setDraft(term);
                      inputRef.current?.focus();
                    }}
                  >
                    {term}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
        <div className="quick-search-foot">
          <p id="quick-search-hint">
            <span className="quick-search-keys">
              <kbd>↑↓</kbd>で選択・<kbd>Enter</kbd>で開く・<kbd>Esc</kbd>で消去、もう一度で閉じる
            </span>
            <span className="quick-search-count" role="status">
              {trimmed
                ? `${results.length}件${results.length > visibleCount ? `・${visibleCount}件を表示` : ""}`
                : ""}
            </span>
          </p>
          <a
            className="quick-search-full"
            href={query ? `/search?q=${encodeURIComponent(query)}` : "/search"}
            onClick={linkClick((fromKeyboard) => openAllResults(query, fromKeyboard))}
          >
            全文検索を開く<span aria-hidden="true">↗</span>
          </a>
          {!trimmed && recent.length ? (
            <button
              type="button"
              onClick={() => {
                const persisted = clearRecentSearches();
                setRecentNotice(
                  persisted
                    ? "検索履歴を消去しました。"
                    : "この画面の履歴を消去しました。保存先を更新できないため、再読み込みすると戻る場合があります。",
                );
                inputRef.current?.focus();
              }}
            >
              検索履歴を消す
            </button>
          ) : null}
          {recentNotice ? (
            <p className="quick-search-recent-notice" role="status">
              {recentNotice}
            </p>
          ) : null}
        </div>
      </div>
    </dialog>
  );
}
