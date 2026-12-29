import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { GuardedLink } from "@/components/load-gate";
import { RecordArtFrame } from "@/components/library/record-art";
import { documentArt, pathArt, titleRunStyle } from "@/lib/record-art";
import { SideMenuLayer, SideMenuTrigger } from "@/components/world/world-chrome";
import { useWorldMode } from "@/components/world/use-world-mode";
import { SEARCH_ART_GROUNDS } from "./search-art-grounds.generated";
import { SEARCH_CATEGORIES, SEARCH_DOCUMENTS } from "./search-data";
import {
  groupSearchResults,
  searchDocuments,
  suggestSearchQueries,
  type SearchResult,
} from "./search-engine";
import {
  clearRecentSearches,
  forgetSearch,
  rememberSearch,
  useRecentSearches,
} from "./search-recent";
import { Highlighted, HighlightedName, ResultOption } from "./search-ui";
import { isSearchCompositionKey, placeLabel, stepActive } from "./search-ui-helpers";
import { ScreeningEndedBadge, isScreeningEnded } from "@/components/screening-ended";
import { useOpenResult } from "./use-open-result";
import { useRecentSearchFocus } from "./use-recent-search-focus";
import { recordReturnCardId } from "@/lib/record-return-state";
import { ZEUS_SEARCH_RING_EVENT } from "@/lib/zeus-surface";

const PAGE_SIZE = 24;
const GROUP_PREVIEW = 4;
const BROWSE_PREVIEW = 6;
// The see-all tile shows the art of the next few records it holds.
const MORE_PEEK = 4;
const URL_DELAY_MS = 280;
const STARTING_QUERIES = ["ゼウス", "月城悠真", "六詠", "エクスプリーム", "Dream"];
const CATEGORY_ORDER = SEARCH_CATEGORIES.slice(1).map((item) => item.id as string);

// Each record's place in the index, used to resolve deterministic plate editions.
const RECORD_NUMBER = new Map(SEARCH_DOCUMENTS.map((document, index) => [document.id, index + 1]));

/** A record without its own picture wears a crop of its page's key art, each
 * record at its own place in the picture, so neighbours never repeat. */
function recordSigil({ to, hash }: SearchResult["document"], number: number) {
  const { src } = pathArt(to, hash);
  return src ? { src, pos: `${(number * 37) % 100}% ${18 + ((number * 23) % 64)}%` } : undefined;
}

const categoryLabel = (id: string) => SEARCH_CATEGORIES.find((item) => item.id === id)?.label ?? "";

type Option =
  | { kind: "result"; id: string; result: SearchResult }
  | {
      kind: "more";
      id: string;
      category: string;
      count: number;
      peek: readonly SearchResult["document"][];
    };

function SearchGlyph() {
  return (
    <svg viewBox="0 0 24 24" fill="none" width="18" height="18" aria-hidden="true">
      <circle cx="10.5" cy="10.5" r="6.5" stroke="currentColor" strokeWidth="1.6" />
      <path d="m15.5 15.5 5 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function SearchPage({
  query,
  category,
  shown,
  onQueryChange,
  onCategoryChange,
  onShownChange,
}: {
  query: string;
  category: string;
  shown: number;
  onQueryChange: (value: string, clearCategory?: boolean) => void;
  onCategoryChange: (value: string, query?: string) => void;
  onShownChange: (count: number, query: string) => void;
}) {
  useWorldMode();
  const [menuOpen, setMenuOpen] = useState(false);
  const [draft, setDraft] = useState(query);
  const [selection, setSelection] = useState<{
    draft: string;
    category: string;
    index: number;
  } | null>(null);
  const [composing, setComposing] = useState(false);
  const compositionEndedRef = useRef(-Infinity);
  const writtenRef = useRef(query);
  const queryTimerRef = useRef<number | undefined>(undefined);
  const inputRef = useRef<HTMLInputElement>(null);
  const adoptedInputRef = useRef(false);
  const resultsRef = useRef<HTMLHeadingElement>(null);
  const pendingResultsFocus = useRef<{ draft: string; category: string } | null>(null);
  const listboxId = useId().replace(/:/g, "") + "-records";
  const recent = useRecentSearches();
  const [recentNotice, setRecentNotice] = useState("");
  const openResult = useOpenResult();
  const onQueryChangeRef = useRef(onQueryChange);
  useLayoutEffect(() => {
    if (adoptedInputRef.current) return;
    adoptedInputRef.current = true;
    // Read the server-rendered field before recent searches can re-render it.
    const value = inputRef.current?.value;
    if (value !== undefined) setDraft(value);
  }, []);
  useEffect(() => {
    onQueryChangeRef.current = onQueryChange;
  });

  // Results follow the field as it is typed; React may skip stale renders.
  const typed = useDeferredValue(draft);
  const resultsCurrent = typed === draft;
  const trimmed = typed.trim();
  // A blank draft is still the index. Keep spacing in actual search terms.
  const urlDraft = draft.trim() ? draft : "";
  const all = useMemo(() => searchDocuments(SEARCH_DOCUMENTS, typed), [typed]);
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const result of all)
      map.set(result.document.category, (map.get(result.document.category) ?? 0) + 1);
    return map;
  }, [all]);
  const filtered = category === "all" ? all : all.filter((r) => r.document.category === category);
  // Keep the selected category available even when it has no matches.
  const shownCategories = SEARCH_CATEGORIES.filter(
    (item) => !trimmed || item.id === "all" || item.id === category || counts.has(item.id),
  );
  // Recheck the floating button when the displayed controls change.
  const ringLayout = trimmed
    ? `find ${category} ${shownCategories.map((item) => item.id).join(" ")}`
    : `browse ${category}`;
  const previousRingLayout = useRef(ringLayout);
  useLayoutEffect(() => {
    if (previousRingLayout.current === ringLayout) return;
    previousRingLayout.current = ringLayout;
    document.dispatchEvent(new Event(ZEUS_SEARCH_RING_EVENT));
  }, [ringLayout]);
  const suggestions = useMemo(
    () => (trimmed && !all.length ? suggestSearchQueries(SEARCH_DOCUMENTS, trimmed) : []),
    [all.length, trimmed],
  );

  const { groups, options } = useMemo(() => {
    const list: Option[] = [];
    const sections: { category: string; total: number; items: Option[] }[] = [];
    if (category === "all") {
      for (const group of groupSearchResults(all, CATEGORY_ORDER, Boolean(trimmed))) {
        const limit = trimmed ? GROUP_PREVIEW : BROWSE_PREVIEW;
        const items: Option[] = group.results.slice(0, limit).map((result) => ({
          kind: "result",
          id: recordReturnCardId("search", result.document.id),
          result,
        }));
        if (group.results.length > limit)
          items.push({
            kind: "more",
            id: `${listboxId}-more-${group.category}`,
            category: group.category,
            count: group.results.length,
            peek: group.results.slice(limit, limit + MORE_PEEK).map((result) => result.document),
          });
        sections.push({ category: group.category, total: group.results.length, items });
        list.push(...items);
      }
    } else {
      const items: Option[] = filtered.slice(0, shown).map((result) => ({
        kind: "result",
        id: recordReturnCardId("search", result.document.id),
        result,
      }));
      if (items.length) sections.push({ category, total: filtered.length, items });
      list.push(...items);
    }
    return { groups: sections, options: list };
  }, [all, category, filtered, listboxId, shown, trimmed]);

  // Before effects run, an old index could already name a different card.
  const active =
    selection?.draft === draft && selection.category === category ? selection.index : -1;
  useEffect(() => setSelection(null), [draft, category]);

  // Back/Forward or a link changed ?q=: show it. Our own writes are skipped.
  useEffect(() => {
    if (query === writtenRef.current) return;
    writtenRef.current = query;
    setDraft(query);
  }, [query]);

  // Keep ?q= in step with the field, after a pause in typing.
  useEffect(() => {
    if (composing || urlDraft === writtenRef.current) return;
    const timer = window.setTimeout(() => {
      queryTimerRef.current = undefined;
      writtenRef.current = urlDraft;
      onQueryChangeRef.current(urlDraft);
    }, URL_DELAY_MS);
    queryTimerRef.current = timer;
    return () => window.clearTimeout(timer);
  }, [composing, urlDraft]);

  const flushQuery = () => {
    window.clearTimeout(queryTimerRef.current);
    queryTimerRef.current = undefined;
    if (urlDraft !== writtenRef.current) {
      writtenRef.current = urlDraft;
      onQueryChange(urlDraft);
    }
  };

  const changeCategory = (next: string) => {
    if (composing) {
      onCategoryChange(next);
      return;
    }
    // Save the displayed query with the category before Back can cancel typing's URL update.
    window.clearTimeout(queryTimerRef.current);
    queryTimerRef.current = undefined;
    writtenRef.current = urlDraft;
    onCategoryChange(next, urlDraft);
  };

  const activeOption = resultsCurrent && active >= 0 ? options[active] : undefined;
  const activeId = activeOption?.id;
  useEffect(() => {
    if (!activeId) return;
    document.getElementById(activeId)?.scrollIntoView({ block: "nearest" });
  }, [activeId]);

  const revealInput = () =>
    inputRef.current?.scrollIntoView({ block: "nearest", behavior: "instant" });

  // The last recent-search controls can be a full screen below the field.
  // Its scroll margin keeps the caret clear of the fixed header.
  const focusInput = () => {
    inputRef.current?.focus({ preventScroll: true });
    revealInput();
  };
  const recentControlRef = useRecentSearchFocus(focusInput);

  const editDraft = (value: string) => {
    pendingResultsFocus.current = null;
    if (activeOption && value !== draft) revealInput();
    setDraft(value);
  };

  const setQuery = (value: string, clearCategory = false) => {
    pendingResultsFocus.current = null;
    window.clearTimeout(queryTimerRef.current);
    queryTimerRef.current = undefined;
    setDraft(value);
    const normalized = value.trim() ? value : "";
    if (normalized || writtenRef.current || clearCategory) {
      writtenRef.current = normalized;
      onQueryChange(normalized, clearCategory);
    }
    focusInput();
  };

  const focusResults = useCallback(() => {
    resultsRef.current?.focus({ preventScroll: true });
    resultsRef.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, []);
  useLayoutEffect(() => {
    const requested = pendingResultsFocus.current;
    if (!requested || !resultsCurrent || requested.draft !== draft || requested.category !== category)
      return;
    pendingResultsFocus.current = null;
    focusResults();
  }, [category, draft, focusResults, resultsCurrent]);

  // The last "show more" removes its own button: hand focus to the first
  // record it added instead of dropping it on the page.
  const revealedFromRef = useRef(-1);
  useEffect(() => {
    const from = revealedFromRef.current;
    // Other renders can come first; wait for the URL's larger count.
    if (from < 0 || shown <= from) return;
    revealedFromRef.current = -1;
    if (shown < filtered.length) return;
    const option = options[from];
    if (option) document.getElementById(option.id)?.focus();
  }, [filtered.length, options, shown]);

  const open = useCallback(
    (result: SearchResult, fromKeyboard: boolean) => {
      // A visible card can still belong to the previous draft. Its saved return
      // location must contain the card that was opened.
      if (!resultsCurrent) return;
      if (urlDraft) rememberSearch(urlDraft);
      window.clearTimeout(queryTimerRef.current);
      queryTimerRef.current = undefined;
      writtenRef.current = urlDraft;
      void openResult(
        result,
        fromKeyboard,
        {
          pathname: "/search",
          search: { q: urlDraft, category, shown },
          cardId: recordReturnCardId("search", result.document.id),
        },
        urlDraft ? `「${urlDraft.trim()}」` : undefined,
      );
    },
    [category, openResult, resultsCurrent, shown, urlDraft],
  );

  const choose = (option: Option, fromKeyboard: boolean) => {
    if (option.kind === "result") open(option.result, fromKeyboard);
    else if (resultsCurrent) {
      setSelection(null);
      changeCategory(option.category);
      inputRef.current?.focus({ preventScroll: true });
      if (fromKeyboard) revealInput();
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // A held key must not submit after IME confirmation or clear the
    // query after deselecting a result.
    if (event.repeat && (event.key === "Enter" || event.key === "Escape")) {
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
      if (!resultsCurrent) return;
      const index = stepActive(active, options.length, event.key === "ArrowDown" ? 1 : -1);
      setSelection(index < 0 ? null : { draft, category, index });
      if (index < 0 && active >= 0) revealInput();
    } else if (event.key === "Enter" && activeOption) {
      event.preventDefault();
      choose(activeOption, true);
    } else if (event.key === "Escape") {
      if (activeOption) {
        event.preventDefault();
        setSelection(null);
        revealInput();
      } else if (draft) {
        event.preventDefault();
        setQuery("");
      }
    }
  };

  const searchMode = trimmed ? "find" : "browse";
  const selectedLabel = categoryLabel(category) || "すべて";
  const total = category === "all" ? all.length : filtered.length;
  const visibleCount = options.filter((option) => option.kind === "result").length;

  return (
    <div
      className="world search-page search-observatory search-archive"
      data-search-page="true"
      data-search-mode={searchMode}
    >
      <header className="search-topbar">
        <GuardedLink to="/world" assets={[]} className="search-brand" beforeNavigate={flushQuery}>
          DECEPTION WORLD<span>全文検索</span>
        </GuardedLink>
        <SideMenuTrigger open={menuOpen} onOpenChange={setMenuOpen} />
      </header>
      <main className="search-main dg-focus-scope">
        <div className="search-observatory-desk">
          <section className="search-intro" aria-labelledby="search-title">
            <div>
              <h1 id="search-title" tabIndex={-1} data-skip-native-target="">記録の先へ。</h1>
              <p className="search-lede">
                名前から、物語から、気になる言葉から。散らばる記録をつなぎ、読みたい場所へ。
              </p>
              <GuardedLink to="/library" assets={[]} className="search-library-door" beforeNavigate={flushQuery}>
                <span>
                  資料室へ<span>しおり・最近読んだ資料</span>
                </span>
                <span aria-hidden="true">↗</span>
              </GuardedLink>
            </div>
          </section>

          <section className="search-workbench" aria-label="資料を絞り込む">
            <form
              className="search-form"
              role="search"
              action="/search"
              method="get"
              onSubmit={(event) => {
                event.preventDefault();
                // Clicking the button can commit the IME as focus leaves the field.
                if (
                  composing ||
                  (performance.now() - compositionEndedRef.current < 50 &&
                    event.currentTarget.ownerDocument.activeElement === inputRef.current)
                )
                  return;
                if (urlDraft) rememberSearch(urlDraft);
                flushQuery();
                if (resultsCurrent) focusResults();
                else pendingResultsFocus.current = { draft, category };
              }}
            >
              <label htmlFor="record-query">どの記録を探しますか？</label>
              <div className="search-input-row">
                <SearchGlyph />
                <input
                  ref={inputRef}
                  id="record-query"
                  name="q"
                  type="search"
                  role="combobox"
                  aria-expanded={options.length > 0}
                  aria-controls={listboxId}
                  aria-autocomplete="list"
                  aria-activedescendant={activeOption?.id}
                  value={draft}
                  maxLength={120}
                  placeholder="人物名・ライダー名・用語を入力"
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  enterKeyHint="search"
                  aria-describedby="record-query-help"
                  onBlur={() => setSelection(null)}
                  onChange={(event) => editDraft(event.target.value)}
                  onCompositionStart={() => setComposing(true)}
                  onCompositionEnd={(event) => {
                    setComposing(false);
                    compositionEndedRef.current = performance.now();
                    editDraft(event.currentTarget.value);
                  }}
                  onKeyDown={onKeyDown}
                />
                {draft && (
                  <button
                    className="search-clear"
                    type="button"
                    aria-label="検索語を消す"
                    onClick={() => setQuery("")}
                  >
                    ×
                  </button>
                )}
                <button className="search-submit" type="submit">
                  検索<span aria-hidden="true">↗</span>
                </button>
              </div>
              {category !== "all" && <input type="hidden" name="category" value={category} />}
              <p id="record-query-help">
                ひらがな・カタカナ・ローマ字でも検索できます。複数の言葉はスペースで区切ってください。
                <span className="search-key-hint">↑↓で選んでEnterで開く。Escで消去。</span>
              </p>
            </form>
            {recent.length ? (
              <div className="search-suggestions search-recent" aria-label="最近の検索">
                <span>最近の検索</span>
                {recent.map((term) => (
                  <div key={term} className="search-recent-term">
                    <button ref={recentControlRef} type="button" onClick={() => setQuery(term)}>
                      {term}
                    </button>
                    <button
                      ref={recentControlRef}
                      type="button"
                      className="search-recent-remove"
                      aria-label={`最近の検索から「${term}」を削除`}
                      onClick={() => {
                        const persisted = forgetSearch(term);
                        setRecentNotice(
                          persisted
                            ? `最近の検索から「${term}」を削除しました。`
                            : "この画面の履歴から削除しました。保存先を更新できないため、再読み込みすると戻る場合があります。",
                        );
                        focusInput();
                      }}
                    >
                      <span aria-hidden="true">×</span>
                    </button>
                  </div>
                ))}
                <button
                  ref={recentControlRef}
                  type="button"
                  className="search-recent-clear"
                  onClick={() => {
                    const persisted = clearRecentSearches();
                    setRecentNotice(
                      persisted
                        ? "検索履歴を消去しました。"
                        : "この画面の履歴を消去しました。保存先を更新できないため、再読み込みすると戻る場合があります。",
                    );
                    focusInput();
                  }}
                >
                  履歴を消す
                </button>
              </div>
            ) : (
              <div className="search-suggestions" aria-label="検索のヒント">
                <span>例えば</span>
                {STARTING_QUERIES.map((term) => (
                  <button key={term} type="button" onClick={() => setQuery(term)}>
                    {term}
                    <span aria-hidden="true">↗</span>
                  </button>
                ))}
              </div>
            )}
            {recentNotice ? (
              <p className="search-recent-notice" role="status">
                {recentNotice}
              </p>
            ) : null}
            <div
              className={`search-ring search-archive-filters${trimmed ? " is-compact" : ""}`}
              role="group"
              aria-label="資料の分類"
            >
              {shownCategories.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  data-category-id={item.id}
                  aria-pressed={category === item.id}
                  onClick={() => {
                    pendingResultsFocus.current = null;
                    changeCategory(item.id);
                  }}
                >
                  {item.label}
                  <span>{item.id === "all" ? all.length : (counts.get(item.id) ?? 0)}</span>
                </button>
              ))}
            </div>
            {category !== "all" ? (
              <div className="search-active-filter">
                <button
                  type="button"
                  aria-label={`${selectedLabel}の絞り込みを解除`}
                  onClick={(event) => {
                    // This button leaves with the filter; keep focus on its first control.
                    event.currentTarget
                      .closest(".search-workbench")
                      ?.querySelector<HTMLElement>('[data-category-id="all"]')
                      ?.focus({ preventScroll: true });
                    pendingResultsFocus.current = null;
                    changeCategory("all");
                  }}
                >
                  {selectedLabel}
                  <span aria-hidden="true">×</span>
                </button>
              </div>
            ) : null}
          </section>
        </div>

        <section className="search-results" aria-labelledby="record-results-heading" aria-busy={!resultsCurrent}>
          <div className="search-results-heading">
            <h2 id="record-results-heading" ref={resultsRef} tabIndex={-1}>
              {trimmed ? "検索結果" : "公開資料の索引"}
            </h2>
            <p role="status" aria-live="polite" aria-atomic="true">
              <strong>{total}</strong> 件{trimmed && <span>「{trimmed}」</span>}
            </p>
          </div>
          {visibleCount < total ? (
            <p className="search-display-summary">
              {visibleCount} / {total} 件を表示。
            </p>
          ) : null}
          {groups.length > 1 ? (
            <nav className="search-section-nav" aria-label="結果の分類へ移動">
              {groups.map((group) => (
                <a
                  key={group.category}
                  href={`#${listboxId}-${group.category}-label`}
                  onClick={(event) => {
                    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                    event.preventDefault();
                    const heading = document.getElementById(`${listboxId}-${group.category}-label`);
                    heading?.focus({ preventScroll: true });
                    heading?.scrollIntoView({ block: "start", behavior: "instant" });
                  }}
                >
                  {categoryLabel(group.category)}
                  <span aria-hidden="true">↓</span>
                </a>
              ))}
            </nav>
          ) : null}
          <div
            id={listboxId}
            role="listbox"
            aria-label={trimmed ? `「${trimmed}」の検索結果` : "公開資料の索引"}
            className="search-groups"
            hidden={!options.length}
            data-fx-skip=""
          >
            {groups.map((group, order) => (
              <div
                key={group.category}
                role="group"
                aria-labelledby={`${listboxId}-${group.category}-label`}
                className="search-group"
                data-category={group.category}
              >
                <div className="search-group-head" role="presentation">
                  <span id={`${listboxId}-${group.category}-label`} tabIndex={-1}>
                    {categoryLabel(group.category)}
                  </span>
                  <b>{group.total}</b>
                </div>
                <div className="search-result-grid" role="presentation">
                  {group.items.map((option, index) =>
                    option.kind === "more" ? (
                      <a
                        key={option.id}
                        id={option.id}
                        role="option"
                        aria-selected={activeOption?.id === option.id}
                        data-active={activeOption?.id === option.id ? "true" : undefined}
                        tabIndex={0}
                        href={`/search?${new URLSearchParams({
                          ...(trimmed ? { q: trimmed } : {}),
                          category: option.category,
                        })}`}
                        className="search-more-option"
                        onClick={(event) => {
                          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
                            return;
                          event.preventDefault();
                          if (!resultsCurrent) return;
                          pendingResultsFocus.current = { draft, category: option.category };
                          setSelection(null);
                          changeCategory(option.category);
                        }}
                      >
                        <span className="search-more-peek" aria-hidden="true">
                          {option.peek.map((document) => (
                            <RecordArtFrame
                              key={document.id}
                              art={documentArt(document, RECORD_NUMBER.get(document.id) ?? 0)}
                              title={document.title}
                              slot="row"
                              sigil={recordSigil(document, RECORD_NUMBER.get(document.id) ?? 0)}
                              of={document.to}
                              shape="peek"
                              grounds={SEARCH_ART_GROUNDS}
                            />
                          ))}
                        </span>
                        <span>{categoryLabel(option.category)}をすべて見る</span>
                        <b>{option.count}件</b>
                      </a>
                    ) : (
                      <ResultCard
                        key={option.id}
                        option={option}
                        active={activeOption?.id === option.id}
                        onOpen={open}
                        lead={!trimmed && !index}
                        eager={!trimmed && !index && !order}
                      />
                    ),
                  )}
                </div>
              </div>
            ))}
          </div>
          {category !== "all" && shown < filtered.length ? (
            <button
              type="button"
              className="search-more"
              onClick={() => {
                if (!resultsCurrent || composing) return;
                // Save the draft and this expansion as one URL change. The
                // delayed query-only write would reset the page size to 24.
                window.clearTimeout(queryTimerRef.current);
                queryTimerRef.current = undefined;
                writtenRef.current = urlDraft;
                revealedFromRef.current = shown;
                onShownChange(shown + PAGE_SIZE, urlDraft);
              }}
            >
              さらに {Math.min(PAGE_SIZE, filtered.length - shown)} 件を表示
              <span>
                {Math.min(shown, filtered.length)} / {filtered.length}
              </span>
            </button>
          ) : null}
          {!options.length ? (
            <EmptyState
              query={trimmed}
              filtered={category !== "all"}
              elsewhere={all.length}
              elsewhereByCategory={CATEGORY_ORDER.flatMap((id) =>
                id !== category && counts.get(id) ? [[id, counts.get(id) ?? 0] as const] : [],
              )}
              suggestions={suggestions}
              onSuggest={(term) => {
                const matches = category === "all" ? [] : searchDocuments(SEARCH_DOCUMENTS, term);
                // Widen only when the correction leads to results outside the selected category.
                const clearCategory =
                  matches.length > 0 &&
                  !matches.some((result) => result.document.category === category);
                setQuery(term, clearCategory);
              }}
              onCategory={(id) => {
                // The empty state (and the pressed button) leaves with the change.
                changeCategory(id);
                focusResults();
              }}
              onClearCategory={() => {
                changeCategory("all");
                focusResults();
              }}
              onClearQuery={() => setQuery("")}
            />
          ) : null}
        </section>
        <p className="search-scope-note">
          公開資料の見出し・紹介文・本文・用語を検索しています。ギャラリーの公開タイトルは、展示室内の検索から探せます。
        </p>
        <div className="search-map-door">
          <RecordArtFrame
            art={{ ...pathArt("/world-map"), code: "" }}
            title=""
            of="/world-map"
            grounds={SEARCH_ART_GROUNDS}
          />
          <GuardedLink
            className="search-map-link"
            to="/world-map"
            search={{ q: draft.trim(), view: "list" }}
            assets={[]}
            beforeNavigate={flushQuery}
          >
            関係図で探す <span aria-hidden="true">↗</span>
          </GuardedLink>
        </div>
      </main>
      <SideMenuLayer open={menuOpen} onOpenChange={setMenuOpen} />
    </div>
  );
}

const ResultCard = memo(function ResultCard({
  option,
  active,
  onOpen,
  lead,
  eager,
}: {
  option: Extract<Option, { kind: "result" }>;
  active: boolean;
  onOpen: (result: SearchResult, fromKeyboard: boolean) => void;
  /** Opens its group in the index with one wide picture. */
  lead: boolean;
  eager: boolean;
}) {
  const { result } = option;
  const { document } = result;
  const place = placeLabel(document);
  const recordNo = RECORD_NUMBER.get(document.id) ?? 0;
  return (
    <ResultOption
      result={result}
      id={option.id}
      active={active}
      className="search-result-card"
      tabbable
      onOpen={onOpen}
    >
      <RecordArtFrame
        art={documentArt(document, recordNo)}
        title={document.title}
        slot="continue"
        sigil={recordSigil(document, recordNo)}
        of={document.to}
        shape={lead ? "lead" : "row"}
        eager={eager}
        grounds={SEARCH_ART_GROUNDS}
      />
      <span className="search-result-body">
        <span className="search-result-meta">
          <span>{categoryLabel(document.category)}</span>
          {place ? <span>{place}</span> : null}
          {isScreeningEnded(document.to) ? <ScreeningEndedBadge /> : null}
        </span>
        <span className="search-result-title" style={titleRunStyle(document.title)}>
          <HighlightedName text={document.title} ranges={result.titleRanges} />
        </span>
        {result.via ? <span className="search-result-via">{result.via}</span> : null}
        {result.section ? <span className="search-result-section">{result.section}</span> : null}
        <span className="search-result-snippet">
          <Highlighted text={result.snippet} ranges={result.snippetRanges} />
        </span>
        <span className="search-result-open">
          {result.passage
            ? "この箇所を読む"
            : result.section ? "この章を読む" : result.hash ? "該当箇所を読む" : "資料を読む"}
          <span aria-hidden="true">↗</span>
        </span>
      </span>
    </ResultOption>
  );
});

function EmptyState({
  query,
  filtered,
  elsewhere,
  elsewhereByCategory,
  suggestions,
  onSuggest,
  onCategory,
  onClearCategory,
  onClearQuery,
}: {
  query: string;
  filtered: boolean;
  elsewhere: number;
  elsewhereByCategory: readonly (readonly [string, number])[];
  suggestions: readonly string[];
  onSuggest: (value: string) => void;
  onCategory: (value: string) => void;
  onClearCategory: () => void;
  onClearQuery: () => void;
}) {
  return (
    <div className="search-empty">
      <SearchGlyph />
      <h3>一致する資料が見つかりませんでした。</h3>
      {suggestions.length ? (
        <div className="search-close-matches">
          <p>もしかして</p>
          <div>
            {suggestions.map((term) => (
              <button key={term} type="button" onClick={() => onSuggest(term)}>
                {term}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <p>名前の一部や短い言葉で探してみてください。分類を解除すると、ほかの資料も検索できます。</p>
      {filtered && elsewhereByCategory.length ? (
        <div className="search-empty-kinds" role="group" aria-label="ほかの分類にある資料">
          {elsewhereByCategory.map(([id, count]) => (
            <button key={id} type="button" onClick={() => onCategory(id)}>
              {categoryLabel(id)} <span>{count}</span>
            </button>
          ))}
        </div>
      ) : null}
      <div>
        {filtered && elsewhere ? (
          <button type="button" onClick={onClearCategory}>
            すべての分類で探す（{elsewhere}件）
          </button>
        ) : filtered ? (
          <button type="button" onClick={onClearCategory}>
            すべての分類で探す
          </button>
        ) : null}
        {query ? (
          <button type="button" onClick={onClearQuery}>
            検索語を消す
          </button>
        ) : null}
      </div>
    </div>
  );
}
