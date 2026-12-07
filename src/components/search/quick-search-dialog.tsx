import {
  useDeferredValue,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { useLoadGate } from "@/components/load-gate";
import { acquireViewportScrollLock } from "@/lib/viewport-scroll-lock.js";
import { QUICK_SEARCH_QUERY_LIMIT, quickSearchBlocked } from "./quick-search-shortcut";
import { SEARCH_CATEGORIES } from "@/lib/search-categories";
import { useQuickSearchCatalogue } from "./use-quick-search-catalogue";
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
  pathname,
  takeSeed,
  onClose,
}: {
  open: boolean;
  pathname: string;
  takeSeed: () => { text: string; submitted: boolean };
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const releaseScrollRef = useRef<(() => void) | null>(null);
  const dismissTimerRef = useRef<number | null>(null);
  const backdropPressRef = useRef(false);
  const [draft, setDraft] = useState("");
  const [active, setActive] = useState(-1);
  const [composing, setComposing] = useState(false);
  const compositionEndedRef = useRef(-Infinity);
  const typed = useDeferredValue(draft);
  const trimmed = typed.trim();
  const query = draft.trim();
  const { documents, failed, retry } = useQuickSearchCatalogue(open && Boolean(query));
  const pendingQuery = useRef<string | null>(null);
  const updateDraft = (next: string) => {
    pendingQuery.current = null;
    setDraft(next);
  };
  const recent = useRecentSearches();
  const [recentNotice, setRecentNotice] = useState("");
  const openResult = useOpenResult();
  const { go } = useLoadGate();

  const closeDialog = useCallback((dialog: HTMLDialogElement) => {
    pendingQuery.current = null;
    if (dismissTimerRef.current !== null) window.clearTimeout(dismissTimerRef.current);
    dismissTimerRef.current = null;
    delete dialog.dataset.closing;
    backdropPressRef.current = false;
    releaseScrollRef.current?.();
    releaseScrollRef.current = null;
    if (dialog.open) dialog.close();
  }, []);

  const closeThen = useCallback(
    (action: () => void) => {
      const dialog = dialogRef.current;
      if (dialog?.dataset.closing === "true") return;
      if (dialog) closeDialog(dialog);
      onClose();
      // Release modal focus and page scroll before starting a navigation.
      window.requestAnimationFrame(action);
    },
    [closeDialog, onClose],
  );

  const openAllResults = useCallback(
    (query: string, fromKeyboard: boolean) => {
      if (query) rememberSearch(query);
      closeThen(
        () => void go({ to: "/search", search: { q: query }, focusDestination: fromKeyboard }),
      );
    },
    [closeThen, go],
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    // While the chunk loads, another dialog or a route transition can take over.
    if (quickSearchBlocked(dialog.ownerDocument, pathname)) {
      onClose();
      return;
    }
    try {
      dialog.showModal();
    } catch {
      onClose();
      return;
    }
    releaseScrollRef.current = acquireViewportScrollLock();
    setComposing(false);
    setActive(-1);
    // A history notice belongs to the visit that cleared it, not to a reopen.
    setRecentNotice("");
    compositionEndedRef.current = -Infinity;
    const { text: seed, submitted } = takeSeed();
    inputRef.current?.focus({ preventScroll: true });
    if (seed) setDraft(seed);
    else inputRef.current?.select();
    if (listRef.current) listRef.current.scrollTop = 0;
    pendingQuery.current = submitted && seed.trim() ? seed.trim() : null;
    return () => closeDialog(dialog);
  }, [closeDialog, onClose, open, pathname, takeSeed]);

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
      if (frame) window.cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", queue);
      viewport.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
      reset();
    };
  }, [open]);

  const results = useMemo(
    () => (documents && trimmed ? searchDocuments(documents, trimmed) : []),
    [documents, trimmed],
  );
  const suggestions = useMemo(
    () =>
      documents && trimmed && !results.length ? suggestSearchQueries(documents, trimmed, 3) : [],
    [documents, results.length, trimmed],
  );

  useEffect(() => {
    if (failed || !open || composing) {
      pendingQuery.current = null;
      return;
    }
    if (!documents || !pendingQuery.current || query !== trimmed || pendingQuery.current !== query)
      return;
    pendingQuery.current = null;
    if (results.length) openAllResults(query, true);
  }, [composing, documents, failed, open, openAllResults, query, results.length, trimmed]);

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

  useEffect(() => {
    setActive(-1);
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [query]);
  // The highlight is an index: when the list changes under the same query
  // (history cleared here or in another tab), it no longer names the option
  // that was picked, so Enter must not open whatever now sits there.
  useEffect(() => setActive(-1), [options]);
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

  const finishClosing = (dialog: HTMLDialogElement) => {
    closeDialog(dialog);
    onClose();
  };

  const dismiss = () => {
    const dialog = dialogRef.current;
    if (!dialog?.open || dialog.dataset.closing === "true") return;
    pendingQuery.current = null;
    if (
      dialog.ownerDocument.hidden ||
      dialog.ownerDocument.documentElement.dataset.worldEffects === "economy" ||
      !window.matchMedia("(prefers-reduced-motion: no-preference) and (forced-colors: none)")
        .matches
    ) {
      finishClosing(dialog);
      return;
    }
    dialog.dataset.closing = "true";
    // Animation events may be cancelled by a display or motion preference change.
    dismissTimerRef.current = window.setTimeout(() => finishClosing(dialog), 180);
  };

  const choose = (option: Option, fromKeyboard: boolean) => {
    if (query !== trimmed) return;
    if (option.kind === "recent") {
      updateDraft(option.query);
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
    if (dialogRef.current?.dataset.closing === "true") {
      event.preventDefault();
      return;
    }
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
      // The same key held through an IME commit is not a new search.
      if (event.repeat) return;
      if (query && !documents) {
        if (!failed) pendingQuery.current = query;
        return;
      }
      if (query !== trimmed) {
        // The selected option can still belong to the prior query during a deferred render.
        if (documents && query && searchDocuments(documents, query).length)
          openAllResults(query, true);
        return;
      }
      const target = activeOption ?? (trimmed && results.length ? options.at(-1) : undefined);
      if (target) choose(target, true);
    } else if (event.key === "Escape" && draft) {
      // First Escape clears the field; the next one closes.
      event.preventDefault();
      updateDraft("");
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
      className="quick-search"
      aria-labelledby="quick-search-title"
      onClose={(event) => {
        // A native close event can arrive after a new open.
        if (open && !event.currentTarget.open) finishClosing(event.currentTarget);
      }}
      onCancel={(event) => {
        event.preventDefault();
        if (event.currentTarget.dataset.closing === "true") return;
        if (composing || performance.now() - compositionEndedRef.current < 50) {
          return;
        }
        if (draft) {
          updateDraft("");
          inputRef.current?.focus();
        } else dismiss();
      }}
      onPointerDown={(event) => {
        backdropPressRef.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        const clickedBackdrop = backdropPressRef.current && event.target === event.currentTarget;
        backdropPressRef.current = false;
        if (clickedBackdrop) dismiss();
      }}
    >
      {/* React hoists this into <head> and holds the overlay until it loads. */}
      <link rel="stylesheet" href={quickSearchCssUrl} precedence="default" />
      <div
        className="quick-search-panel"
        onAnimationEnd={(event) => {
          const dialog = dialogRef.current;
          if (
            event.target === event.currentTarget &&
            event.animationName === "qs-panel-retract" &&
            dialog?.dataset.closing === "true"
          )
            finishClosing(dialog);
        }}
      >
        <div className="quick-search-head">
          <p id="quick-search-title">クイック検索</p>
          <button type="button" className="quick-search-close" onClick={dismiss}>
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
            maxLength={QUICK_SEARCH_QUERY_LIMIT}
            placeholder="人物名・ライダー名・用語"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="search"
            onChange={(event) => updateDraft(event.target.value)}
            onCompositionStart={() => {
              pendingQuery.current = null;
              setComposing(true);
            }}
            onCompositionEnd={(event) => {
              setComposing(false);
              compositionEndedRef.current = performance.now();
              updateDraft(event.currentTarget.value);
            }}
            onKeyDown={onKeyDown}
          />
          {draft ? (
            <button
              type="button"
              className="quick-search-clear"
              aria-label="検索語を消す"
              onClick={() => {
                updateDraft("");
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
        {query && !documents ? (
          <div className="quick-search-empty">
            <p role="status">
              {failed ? "資料を読み込めませんでした。" : "資料を読み込んでいます…"}
            </p>
            {failed ? (
              <button
                type="button"
                onClick={() => {
                  inputRef.current?.focus({ preventScroll: true });
                  retry();
                }}
              >
                再試行
              </button>
            ) : null}
          </div>
        ) : null}
        {documents && trimmed && !results.length ? (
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
                      updateDraft(term);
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
              {documents && trimmed
                ? `${results.length}件${results.length > visibleCount ? `・${visibleCount}件を表示` : ""}`
                : ""}
            </span>
          </p>
          <a
            className="quick-search-full"
            href={query ? `/search?q=${encodeURIComponent(query)}` : "/search"}
            onClick={
              failed ? undefined : linkClick((fromKeyboard) => openAllResults(query, fromKeyboard))
            }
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
