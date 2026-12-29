import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { defaultParseSearch, Link } from "@tanstack/react-router";
import { LibraryInquiry } from "./library-inquiry";
import { GuardedLink, useLoadGate } from "@/components/load-gate";
import { DisplayName } from "@/components/name-text";
import { useWorldMode } from "@/components/world/use-world-mode";
import { SideMenuLayer, SideMenuTrigger } from "@/components/world/world-chrome";
import {
  LIBRARY_ENTRIES,
  LIBRARY_KINDS,
  searchLibrary,
  type LibraryEntry,
  type LibraryKind,
} from "@/lib/library-data";
import { pathArt, RIDER_ART, titleRunStyle } from "@/lib/record-art";
import { recordImage } from "@/lib/record-images";
import { watchRecordArrival } from "@/lib/record-arrival";
import landingCssUrl from "@/styles-record-landing.css?url";
import {
  captureRecordReturn,
  finishRecordReturnOpening,
  recordReturnCardId,
  type RecordReturnContext,
} from "@/lib/record-return-state";
import {
  libraryBrowseKey,
  LIBRARY_QUERY_DELAY,
  LIBRARY_QUERY_LIMIT,
  validateLibraryBrowseSearch,
  type LibraryBrowseScope,
  type LibraryBrowseSelection,
} from "@/lib/library-browse-state";
import { filterLibraryBrowse } from "@/lib/library-browse-filter";
import { isSearchCompositionKey } from "@/components/search/search-ui-helpers";
import { setBookmark, useLibraryStore } from "./library-store";
import { LibraryHub } from "./library-hub";
import { RecordArtFrame } from "./record-art";
import { ScreeningEndedBadge, isScreeningEnded } from "@/components/screening-ended";

const byPath = new Map(LIBRARY_ENTRIES.map((entry) => [entry.path, entry]));
const LIBRARY_KIND_IDS = Object.keys(LIBRARY_KINDS) as LibraryKind[];
// The eight riders' files, in the World's order.
const CAST = RIDER_ART.flatMap((rider) => {
  const entry = byPath.get(`/riders/${rider.id}`);
  return entry ? [{ ...rider, entry }] : [];
});
const CAST_BY_PATH = new Map<string, (typeof RIDER_ART)[number]>(
  RIDER_ART.map((rider) => [`/riders/${rider.id}`, rider]),
);
const URL_COMMIT_MS = LIBRARY_QUERY_DELAY;
/** The first exhibits stand as the first screen's wall: twelve fill its last
 * row at four, three and two across. The others lie wide on their shelf. */
const WALL = 12;

/** Where an exhibit lies on that shelf: two between the window's edges, the
 * four films in a row of their own, one left over across the whole width. */
function cellOf(entries: readonly LibraryEntry[], index: number) {
  const films = entries.findIndex((entry) => entry.id === "saga-cinema");
  if (index === films) return "row";
  const start = index > films ? films + 1 : 0;
  const end = index < films ? films : entries.length;
  if ((index - start) % 2) return "end";
  return index + 1 === end ? "alone" : "start";
}

/** The size a card's picture is fetched at (record-art.tsx). */
function shapeOf(entry: LibraryEntry, index: number, cell?: ReturnType<typeof cellOf>) {
  if (cell === "row") return "films";
  if (cell === "alone") return "lead";
  if (cell) return entry.id.startsWith("world-ep-") ? "still" : "wide";
  if (entry.kind === "chapter" && !index) return "poster";
  return entry.kind === "person" ? "person" : "tile";
}

// Keep the short actions with their separator in a two-column tile. These
// are ordinary words elsewhere, so keep their wrapping local to this copy.
function cardDescription(entry: LibraryEntry) {
  const { id, description } = entry;
  if (id !== "transformation-lab" && id !== "ex-saga-driver") return description;
  return description.split(/(装填・|逆再生|再生・)/u).map((part, index) =>
    index % 2 ? <dw-u key={index}>{part}</dw-u> : part,
  );
}

function EntryCard({
  entry,
  query,
  shape,
  cell,
  eager,
  bookmarked,
  ready,
  beforeOpen,
  onBookmark,
}: {
  entry: LibraryEntry;
  /** The field's words, for the landing reticle's tag. */
  query: string;
  shape: ReturnType<typeof shapeOf>;
  cell?: ReturnType<typeof cellOf>;
  eager?: boolean;
  bookmarked: boolean;
  ready: boolean;
  beforeOpen: (entry: LibraryEntry) => Promise<(() => RecordReturnContext | null) | undefined>;
  onBookmark: (id: string, active: boolean) => void;
}) {
  const { go } = useLoadGate();
  const cast = CAST_BY_PATH.get(entry.path);
  return (
    <article
      id={recordReturnCardId("library", entry.id)}
      className="library-card"
      data-kind={entry.kind}
      data-library-entry={entry.id}
      data-cell={cell}
      data-record-saved={bookmarked ? "true" : undefined}
      data-cast-card={cast ? "true" : undefined}
      style={cast ? ({ "--cast-tone": cast.tone } as ReturnType<typeof titleRunStyle>) : undefined}
      onKeyDown={(event) => {
        // Removing a saved card moves focus to another card's link before keyup.
        if (event.key === "Enter" && event.repeat) event.preventDefault();
      }}
      onClickCapture={(event) => {
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        const link = (event.target as Element).closest<HTMLAnchorElement>("a[data-library-open]");
        if (!link || !event.currentTarget.contains(link)) return;
        event.preventDefault();
        event.stopPropagation();
        const fromKeyboard = event.detail === 0;
        // GuardedLink's beforeNavigate is synchronous. Keep its native link
        // and intent warmers, but await the source URL before leaving it.
        void beforeOpen(entry)
          .then(async (commit) => {
            const captured = commit?.();
            if (!captured) return;
            try {
              watchRecordArrival(entry.path, entry.hash, {
                stylesheet: landingCssUrl,
                code: "FILE",
                label: query ? `「${query}」` : entry.title,
              });
              await go({
                to: entry.path,
                hash: entry.hash,
                assets: [],
                focusDestination: fromKeyboard,
              });
            } finally {
              finishRecordReturnOpening(captured, {
                pathname: window.location.pathname,
                search: defaultParseSearch(window.location.search),
                hash: window.location.hash,
              });
            }
          })
          .catch(() => link.focus({ preventScroll: true }));
      }}
    >
      {/* The whole picture is the link; its words stay for whoever listens. */}
      <GuardedLink
        to={entry.path}
        hash={entry.hash}
        assets={[]}
        className="library-card-picture"
        data-library-open="true"
      >
        <RecordArtFrame
          art={pathArt(entry.path, entry.hash)}
          title={entry.title}
          of={entry.path}
          shape={shape}
          eager={eager}
        />
        <span className="library-card-open">
          資料を開く <span aria-hidden="true">↗</span>
        </span>
      </GuardedLink>
      <h3 style={titleRunStyle(entry.title)}>
        <GuardedLink to={entry.path} hash={entry.hash} assets={[]} data-library-open="true">
          <DisplayName value={entry.title} />
        </GuardedLink>
      </h3>
      <p className="library-card-kind">
        <span>{LIBRARY_KINDS[entry.kind]}</span>
        {isScreeningEnded(entry.path) ? <ScreeningEndedBadge /> : null}
      </p>
      <p className="library-card-description">{cardDescription(entry)}</p>
      <div className="library-card-actions">
        <button
          type="button"
          disabled={!ready}
          aria-pressed={bookmarked}
          aria-label={`${entry.title}のしおり${bookmarked ? "を解除" : "を保存"}`}
          onClick={() => onBookmark(entry.id, !bookmarked)}
        >
          {bookmarked ? "保存済み ✓" : "しおり ＋"}
        </button>
      </div>
    </article>
  );
}

// During document teardown Chromium can drop a font and wrap the filters onto
// another line. By pagehide the browser has already anchored to the taller
// layout and the router saves that offset. Keep anchoring for ordinary reads.
function watchLibraryTraversal() {
  const navigation = (window as Window & { navigation?: EventTarget }).navigation;
  if (!navigation?.addEventListener) return;
  const root = document.documentElement;
  const flag = "data-library-traversal";
  let release: (() => void) | undefined;
  const start = (event: Event) => {
    release?.();
    const { navigationType, destination, signal } = event as Event & {
      navigationType?: string;
      destination?: { sameDocument: boolean };
      signal?: AbortSignal;
    };
    if (
      navigationType !== "traverse" ||
      destination?.sameDocument !== false ||
      event.defaultPrevented ||
      !signal ||
      signal.aborted ||
      window.location.pathname !== "/library" ||
      window.location.hash !== "#library-browser" ||
      root.hasAttribute(flag)
    )
      return;

    root.setAttribute(flag, "");
    const pending = new AbortController();
    const stop = () => {
      if (release !== stop) return;
      release = undefined;
      pending.abort();
      if (root.getAttribute(flag) === "") root.removeAttribute(flag);
    };
    release = stop;
    const options = { signal: pending.signal };
    signal.addEventListener("abort", stop, options);
    navigation.addEventListener("navigateerror", stop, options);
    navigation.addEventListener("navigatesuccess", stop, options);
    window.addEventListener("pageshow", stop, options);
    queueMicrotask(() => {
      if (event.defaultPrevented) stop();
    });
  };
  navigation.addEventListener("navigate", start);
  return () => {
    release?.();
    navigation.removeEventListener("navigate", start);
  };
}

export function LibraryPage({
  guide,
  query,
  kind,
  scope,
  onBrowseChange,
  onGuideChange,
}: {
  guide?: string;
  query: string;
  kind: LibraryKind | "all";
  scope: LibraryBrowseScope;
  onBrowseChange: (next: LibraryBrowseSelection, options?: { replace?: boolean }) => Promise<void>;
  onGuideChange: (id: string) => void;
}) {
  useWorldMode();
  useEffect(watchLibraryTraversal, []);
  const { go } = useLoadGate();
  const [draft, setDraft] = useState(query);
  const [menuOpen, setMenuOpen] = useState(false);
  const [composing, setComposing] = useState(false);
  const [browseError, setBrowseError] = useState("");
  const draftRef = useRef(query);
  const composingRef = useRef(false);
  const compositionEndedRef = useRef(-Infinity);
  const timerRef = useRef<number | undefined>(undefined);
  const inputRef = useRef<HTMLInputElement>(null);
  const adoptedInputRef = useRef(false);
  const resultsRef = useRef<HTMLParagraphElement>(null);
  const facetsRef = useRef<HTMLDivElement>(null);
  const bookmarkFocusRef = useRef<{ id: string; candidates: string[] } | undefined>(undefined);
  const bookmarkScrollCommitRef = useRef(false);
  const onBrowseChangeRef = useRef(onBrowseChange);
  // Route matches can lag behind input and facets. Compose the next action
  // with the most recent requested filters until history replaces them.
  const requestedBrowseRef = useRef<LibraryBrowseSelection>({ q: query, kind, scope });
  const ownWritesRef = useRef(new Set<string>());
  const pendingWriteRef = useRef<{ key: string; promise: Promise<void> } | undefined>(undefined);
  const openSequenceRef = useRef(0);
  const mountedRef = useRef(true);
  // Match-owned search values advance together. A global router history key
  // can advance before this match and must not produce an old-query/new-key
  // tuple that falsely cancels an in-flight source URL write.
  const sourceKey = JSON.stringify([query, kind, scope, guide]);
  const sourceRef = useRef(sourceKey);
  const { saved, ready, error, canClearUnreadable } = useLibraryStore();

  useLayoutEffect(() => {
    if (adoptedInputRef.current) return;
    adoptedInputRef.current = true;
    // Hydration preserves the native value initially. Adopt an early edit
    // before restoring the saved shelf triggers a controlled-input update.
    const value = inputRef.current?.value;
    if (value === undefined || value === draftRef.current) return;
    draftRef.current = value;
    setDraft(value);
  }, []);

  useLayoutEffect(() => {
    if (!bookmarkScrollCommitRef.current) return;
    bookmarkScrollCommitRef.current = false;
    if (!window.location.hash) return;
    const scroller = document.scrollingElement;
    if (!scroller) return;
    const maxX = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
    const maxY = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const { scrollX: left, scrollY: top } = window;
    // A same-position instant scroll clears WebKit's pending native fragment
    // adjustment after the personal shelf changes height. Otherwise its next
    // press can move a filter before click. Do this once after our own save,
    // never during input or scroll, and do not clamp Safari rubber-band offsets.
    if (left < 0 || top < 0 || left > maxX || top > maxY) return;
    window.scrollTo({ left, top, behavior: "instant" });
  });

  // On a phone the filters are one row to swipe: the chosen one is in sight.
  useEffect(() => {
    const row = facetsRef.current;
    if (!row || (kind === "all" && scope === "all")) return;
    const chosen = row.querySelector(
      `.library-${scope === "saved" ? "scope" : "filter"}-row [aria-pressed="true"]`,
    );
    if (!chosen) return;
    const from = row.getBoundingClientRect();
    const at = chosen.getBoundingClientRect();
    if (at.right > from.right) row.scrollLeft += at.right - from.right + 24;
    else if (at.left < from.left) row.scrollLeft -= from.left - at.left + 24;
  }, [kind, scope]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      openSequenceRef.current += 1;
    };
  }, []);

  useEffect(() => {
    onBrowseChangeRef.current = onBrowseChange;
  });

  const cancelQueryWrite = () => {
    window.clearTimeout(timerRef.current);
    timerRef.current = undefined;
  };

  const writeBrowse = useCallback((next: LibraryBrowseSelection, replace = true): Promise<void> => {
    window.clearTimeout(timerRef.current);
    timerRef.current = undefined;
    const key = libraryBrowseKey(next);
    const previous = requestedBrowseRef.current;
    if (key === libraryBrowseKey(previous))
      return pendingWriteRef.current?.key === key
        ? pendingWriteRef.current.promise
        : Promise.resolve();
    requestedBrowseRef.current = next;
    ownWritesRef.current.add(key);
    setBrowseError("");
    const promise = Promise.resolve(onBrowseChangeRef.current(next, { replace }))
      .catch((reason: unknown) => {
        if (pendingWriteRef.current?.promise === promise) {
          requestedBrowseRef.current = previous;
          ownWritesRef.current.delete(key);
          if (mountedRef.current)
            setBrowseError("検索条件を保存できませんでした。もう一度お試しください。");
        }
        throw reason;
      })
      .finally(() => {
        if (pendingWriteRef.current?.promise === promise) pendingWriteRef.current = undefined;
      });
    pendingWriteRef.current = { key, promise };
    return promise;
  }, []);

  // Our own debounced URL acknowledgement must not erase newer typing. A
  // different matched search is authoritative; popstate below also restores
  // Back/Forward entries whose query and filters happen to be identical.
  useEffect(() => {
    if (sourceRef.current === sourceKey) return;
    sourceRef.current = sourceKey;
    const key = libraryBrowseKey({ q: query, kind, scope });
    if (ownWritesRef.current.delete(key)) return;
    requestedBrowseRef.current = { q: query, kind, scope };
    pendingWriteRef.current = undefined;
    ownWritesRef.current.clear();
    openSequenceRef.current += 1;
    window.clearTimeout(timerRef.current);
    timerRef.current = undefined;
    composingRef.current = false;
    setComposing(false);
    draftRef.current = query;
    setDraft(query);
  }, [sourceKey, query, kind, scope]);

  useEffect(() => {
    const restore = () => {
      openSequenceRef.current += 1;
      window.clearTimeout(timerRef.current);
      timerRef.current = undefined;
      ownWritesRef.current.clear();
      pendingWriteRef.current = undefined;
      if (window.location.pathname !== "/library") return;
      const next = validateLibraryBrowseSearch(defaultParseSearch(window.location.search));
      const q = next.q ?? "";
      requestedBrowseRef.current = { q, kind: next.kind ?? "all", scope: next.scope ?? "all" };
      composingRef.current = false;
      setComposing(false);
      draftRef.current = q;
      setDraft(q);
    };
    window.addEventListener("popstate", restore);
    return () => {
      window.removeEventListener("popstate", restore);
      window.clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    const requested = requestedBrowseRef.current;
    if (composing || libraryBrowseKey({ ...requested, q: draft }) === libraryBrowseKey(requested))
      return;
    const timer = window.setTimeout(() => {
      if (composingRef.current) return;
      void writeBrowse({ ...requestedBrowseRef.current, q: draftRef.current }).catch(() => undefined);
    }, URL_COMMIT_MS);
    timerRef.current = timer;
    return () => window.clearTimeout(timer);
  }, [draft, composing, writeBrowse]);

  const { counts, entries: visible } = useMemo(
    () => filterLibraryBrowse({ q: draft, kind, scope }, saved.bookmarks),
    [draft, kind, scope, saved.bookmarks],
  );
  const savedCount = filterLibraryBrowse({ q: draft, kind, scope: "saved" }, saved.bookmarks)
    .entries.length;
  const allCount = searchLibrary(draft, kind).length;
  // A kind with nothing: the other kinds that do hold the query (in scope).
  const otherKinds =
    kind === "all"
      ? []
      : LIBRARY_KIND_IDS
          .filter((id) => id !== kind && counts[id] > 0)
          .map((id) => [id, counts[id]] as const);
  const savedKnown = ready && (!error || saved.bookmarks.length > 0);
  const savedUnavailable = scope === "saved" && !savedKnown;
  const filtersActive = Boolean(draft.trim()) || kind !== "all" || scope !== "all";
  const selection = () => ({ ...requestedBrowseRef.current, q: draftRef.current });
  const flushQuery = () => writeBrowse(selection());
  const quietFlush = () => {
    openSequenceRef.current += 1;
    void flushQuery().catch(() => undefined);
  };
  const beforeOpen = async (entry: LibraryEntry) => {
    // GuardedLink calls this only for an unmodified same-tab activation.
    // Commit before capturing so the return shelf includes the latest field.
    const request = ++openSequenceRef.current;
    const source = selection();
    try {
      await writeBrowse(source);
    } catch (reason) {
      if (
        !mountedRef.current ||
        request !== openSequenceRef.current ||
        window.location.pathname !== "/library"
      )
        return;
      throw reason;
    }
    const isCurrent = () => {
      if (
        !mountedRef.current ||
        request !== openSequenceRef.current ||
        window.location.pathname !== "/library"
      )
        return false;
      const actual = validateLibraryBrowseSearch(defaultParseSearch(window.location.search));
      return (
        libraryBrowseKey({
          q: actual.q ?? "",
          kind: actual.kind ?? "all",
          scope: actual.scope ?? "all",
        }) === libraryBrowseKey(source) && actual.guide === guide
      );
    };
    if (!isCurrent()) return;
    // Capture and the caller's go() happen in the same synchronous turn after
    // this final guard; a newer click, Back, or unmount cannot revive an old A.
    return () => {
      if (!isCurrent()) return null;
      return captureRecordReturn(
        {
          source: {
            pathname: "/library",
            search: { ...source, guide },
            cardId: recordReturnCardId("library", entry.id),
          },
          target: { pathname: entry.path, hash: entry.hash },
        },
        true,
      );
    };
  };
  const setQuery = (value: string) => {
    openSequenceRef.current += 1;
    draftRef.current = value;
    setDraft(value);
  };
  const clearFilters = () => {
    composingRef.current = false;
    setComposing(false);
    setQuery("");
    void writeBrowse({ q: "", kind: "all", scope: "all" }).catch(() => undefined);
    inputRef.current?.focus({ preventScroll: true });
    inputRef.current?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
  };
  const focusResultsAfterLayout = () => {
    const sequence = openSequenceRef.current;
    const from = document.activeElement;
    window.requestAnimationFrame(() => {
      // An edit, Back, or a deliberate move elsewhere supersedes this jump.
      if (!mountedRef.current || sequence !== openSequenceRef.current ||
          (document.activeElement !== from && document.activeElement !== document.body)) return;
      resultsRef.current?.focus({ preventScroll: true });
      resultsRef.current?.scrollIntoView({ block: "nearest", behavior: "instant" });
    });
  };
  const changeKind = (next: LibraryKind | "all", revealResults = false) => {
    openSequenceRef.current += 1;
    void writeBrowse({ ...selection(), kind: next }, false).catch(() => undefined);
    if (revealResults && resultsRef.current) focusResultsAfterLayout();
  };
  const changeScope = (next: LibraryBrowseScope) => {
    openSequenceRef.current += 1;
    void writeBrowse({ ...selection(), scope: next }, false).catch(() => undefined);
  };
  // The empty state's own buttons leave with it; keep keyboard focus on the
  // read-out that stays, rather than dropping it to the page.
  const leaveEmptyState = (action: () => void) => {
    action();
    resultsRef.current?.focus({ preventScroll: true });
  };
  const onBookmark = (id: string, active: boolean) => {
    bookmarkScrollCommitRef.current = true;
    if (scope === "saved") {
      const index = visible.findIndex((entry) => entry.id === id);
      bookmarkFocusRef.current = {
        id,
        candidates: [visible[index + 1]?.id, visible[index - 1]?.id].filter(
          (value): value is string => Boolean(value),
        ),
      };
    }
    if (!setBookmark(id, active)) {
      // A second identical failure may not rerun the focus effect. A later
      // storage change from another tab must never complete this request.
      bookmarkFocusRef.current = undefined;
      bookmarkScrollCommitRef.current = false;
    }
  };
  useEffect(() => {
    const pending = bookmarkFocusRef.current;
    if (!pending) return;
    if (scope !== "saved") {
      bookmarkFocusRef.current = undefined;
      return;
    }
    if (saved.bookmarks.includes(pending.id)) {
      if (error) bookmarkFocusRef.current = undefined;
      return;
    }
    bookmarkFocusRef.current = undefined;
    const next =
      !error &&
      pending.candidates
        .map((id) =>
          document
            .getElementById(recordReturnCardId("library", id))
            ?.querySelector<HTMLAnchorElement>("a[href]"),
        )
        .find(Boolean);
    (next || resultsRef.current)?.focus({ preventScroll: true });
  }, [saved.bookmarks, scope, error]);

  // Browsing everything reads best shelved by kind; a search or filter is one list.
  const showShelves = kind === "all" && !draft.trim() && scope === "all";
  const cards = (entries: readonly LibraryEntry[], lying = false, eager = 0) =>
    entries.map((entry, index) => {
      const cell = lying ? cellOf(entries, index) : undefined;
      return (
        <EntryCard
          key={entry.id}
          entry={entry}
          query={draft.trim()}
          shape={shapeOf(entry, index, cell)}
          cell={cell}
          eager={index < eager}
          bookmarked={saved.bookmarks.includes(entry.id)}
          ready={ready}
          beforeOpen={beforeOpen}
          onBookmark={onBookmark}
        />
      );
    });
  return (
    <>
      <SideMenuLayer open={menuOpen} onOpenChange={setMenuOpen} />
      <div className="world command-records library-page library-atelier library-screening-room">
        <header className="library-topbar">
          <GuardedLink to="/world" assets={[]}>
            DECEPTION WORLD
          </GuardedLink>
          <div className="library-topbar-actions">
            <span>資料室</span>
            <SideMenuTrigger open={menuOpen} onOpenChange={setMenuOpen} />
          </div>
        </header>
        <main id="library-main" className="dg-focus-scope" tabIndex={-1} data-skip-native-target="">
          {/* The search, then the first shelf itself as a wall of pictures
              (2026-12-24). On phones the words and the links come after it. */}
          <div className="library-front">
            <section
              className="library-archive-intro"
              aria-labelledby="library-title"
            >
              <h1 id="library-title">
                世界を辿る、
                <br />
                資料を
                <wbr />
                見つける。
              </h1>
              <form
                className="library-browse-controls"
                role="search"
                action="/library#library-browser"
                method="get"
                aria-label="資料室の絞り込み"
                onSubmit={(event) => {
                  event.preventDefault();
                  // Clicking the button can commit the IME as focus leaves the field.
                  if (
                    composingRef.current ||
                    (performance.now() - compositionEndedRef.current < 50 &&
                      event.currentTarget.ownerDocument.activeElement === inputRef.current)
                  )
                    return;
                  quietFlush();
                  resultsRef.current?.focus({ preventScroll: true });
                  resultsRef.current?.scrollIntoView({ block: "nearest" });
                }}
              >
                <label className="library-search-label" htmlFor="library-search">
                  資料名・人物名・キーワード
                </label>
                <div className="library-query-row">
                  <div className="library-search">
                    <span aria-hidden="true">⌕</span>
                    <input
                      ref={inputRef}
                      id="library-search"
                      name="q"
                      type="search"
                      value={draft}
                      maxLength={LIBRARY_QUERY_LIMIT}
                      aria-describedby="library-query-help"
                      aria-controls="library-browse-results"
                      placeholder="例：シエル、saga、CASE 2"
                      autoComplete="off"
                      enterKeyHint="search"
                      onChange={(event) => setQuery(event.target.value)}
                      onCompositionStart={() => {
                        cancelQueryWrite();
                        composingRef.current = true;
                        setComposing(true);
                      }}
                      onCompositionEnd={(event) => {
                        composingRef.current = false;
                        compositionEndedRef.current = performance.now();
                        setComposing(false);
                        setQuery(event.currentTarget.value);
                      }}
                      onKeyDown={(event) => {
                        if (event.key !== "Enter" && (event.key !== "Escape" || !draft)) return;
                        // The IME's final key can arrive after compositionend. Keep
                        // a held key from submitting or clearing the committed text.
                        if (
                          event.repeat ||
                          isSearchCompositionKey(
                            event.nativeEvent,
                            composingRef.current,
                            compositionEndedRef.current,
                            performance.now(),
                          )
                        ) {
                          event.preventDefault();
                          return;
                        }
                        if (event.key === "Escape") {
                          event.preventDefault();
                          setQuery("");
                          void writeBrowse({ ...selection(), q: "" }).catch(() => undefined);
                        }
                      }}
                    />
                    {draft ? (
                      <button
                        className="library-query-clear"
                        type="button"
                        aria-label="資料の検索語を消す"
                        onClick={() => {
                          setQuery("");
                          void writeBrowse({ ...selection(), q: "" }).catch(() => undefined);
                          inputRef.current?.focus({ preventScroll: true });
                        }}
                      >
                        ×
                      </button>
                    ) : null}
                  </div>
                  <button type="submit" className="library-browse-submit">
                    絞り込む <span aria-hidden="true">↗</span>
                  </button>
                </div>
                {kind !== "all" ? <input type="hidden" name="kind" value={kind} /> : null}
                {scope === "saved" ? <input type="hidden" name="scope" value="saved" /> : null}
                {guide ? <input type="hidden" name="guide" value={guide} /> : null}
                <p className="library-search-note" id="library-query-help">
                  ひらがな・カタカナ、全角・半角に対応。複数の語はスペースで区切れます。
                </p>
              </form>
              <p className="library-hero-lede">
                人物の記録、ドリームチャプター、展示と世界観アーカイブを横断し、しおりや問いの道標から何度でも再訪できます。
              </p>
              <nav className="library-archive-links" aria-label="資料室内の移動">
                <a href="#library-browser" onClick={quietFlush}>
                  資料を探す
                </a>
                <a href="#my-library" onClick={quietFlush}>
                  しおり・履歴
                </a>
                <a href="#inquiry" onClick={quietFlush}>
                  問いから辿る
                </a>
                <span
                  onClickCapture={(event) => {
                    if (
                      event.defaultPrevented ||
                      event.button !== 0 ||
                      event.metaKey ||
                      event.ctrlKey ||
                      event.shiftKey ||
                      event.altKey
                    )
                      return;
                    const link = (event.target as Element).closest<HTMLAnchorElement>(
                      'a[href="/search"]',
                    );
                    if (!link || !event.currentTarget.contains(link)) return;
                    event.preventDefault();
                    event.stopPropagation();
                    const request = ++openSequenceRef.current;
                    const source = selection();
                    const fromKeyboard = event.detail === 0;
                    void writeBrowse(source)
                      .then(() => {
                        if (
                          !mountedRef.current ||
                          request !== openSequenceRef.current ||
                          window.location.pathname !== "/library"
                        )
                          return;
                        const actual = validateLibraryBrowseSearch(
                          defaultParseSearch(window.location.search),
                        );
                        if (
                          libraryBrowseKey({
                            q: actual.q ?? "",
                            kind: actual.kind ?? "all",
                            scope: actual.scope ?? "all",
                          }) !== libraryBrowseKey(source)
                        )
                          return;
                        return go({ to: "/search", assets: [], focusDestination: fromKeyboard });
                      })
                      .catch(() => link.focus({ preventScroll: true }));
                  }}
                >
                  <GuardedLink to="/search" assets={[]} className="library-fulltext-link">
                    全文検索 <span aria-hidden="true">↗</span>
                  </GuardedLink>
                </span>
                <GuardedLink
                  to="/world-map"
                  search={{ q: draft.trim(), view: "list" }}
                  assets={[]}
                  beforeNavigate={flushQuery}
                  className="library-fulltext-link"
                >
                  世界関係図 <span aria-hidden="true">↗</span>
                </GuardedLink>
              </nav>
            </section>
            <section
              className="library-browser library-archive-browser"
              id="library-browser"
              tabIndex={-1}
              aria-labelledby="library-browser-title"
              data-shelves={showShelves ? "" : undefined}
            >
              <h2 id="library-browser-title">資料を探す</h2>
              <div className="library-facets" ref={facetsRef}>
                <div className="library-filter-row" role="group" aria-label="種類から探す">
                  <button
                    type="button"
                    aria-pressed={kind === "all"}
                    onClick={() => changeKind("all")}
                  >
                    <span className="library-facet-label">すべて</span>
                    <span className="library-facet-count">
                      {savedUnavailable ? "—" : counts.all}
                    </span>
                  </button>
                  {LIBRARY_KIND_IDS.map((id) => (
                    <button
                      key={id}
                      type="button"
                      className="ring-kind"
                      data-kind={id}
                      aria-pressed={kind === id}
                      onClick={() => changeKind(id, true)}
                    >
                      <span className="library-facet-label">{LIBRARY_KINDS[id]}</span>
                      <span className="library-facet-count">
                        {savedUnavailable ? "—" : counts[id]}
                      </span>
                    </button>
                  ))}
                </div>
                <div className="library-scope-row" role="group" aria-label="探す資料の範囲">
                  <button
                    type="button"
                    aria-pressed={scope === "all"}
                    onClick={() => changeScope("all")}
                  >
                    すべての資料 <span>{allCount}</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={scope === "saved"}
                    onClick={() => changeScope("saved")}
                  >
                    しおりのみ{" "}
                    <span
                      aria-label={
                        !savedKnown
                          ? !ready
                            ? "保存データを確認中"
                            : "保存データを確認できません"
                          : undefined
                      }
                    >
                      {!savedKnown ? "—" : savedCount}
                    </span>
                  </button>
                </div>
              </div>
              {error ? (
                <p className="library-error" role="status">
                  {error}
                </p>
              ) : null}
              {browseError ? (
                <p className="library-error" role="status">
                  {browseError}
                </p>
              ) : null}
              <div
                className="library-results-heading"
                id="library-browse-results"
                aria-busy={savedUnavailable && !ready}
              >
                <p
                  ref={resultsRef}
                  tabIndex={-1}
                  role="status"
                  aria-live="polite"
                  aria-atomic="true"
                >
                  {savedUnavailable ? (
                    !ready ? (
                      "しおりを確認しています…"
                    ) : (
                      "しおりを確認できません"
                    )
                  ) : (
                    <>
                      <strong>{visible.length}</strong>件の資料
                    </>
                  )}
                </p>
                {filtersActive ? (
                  <div className="library-active-filters">
                    <button type="button" onClick={clearFilters}>
                      条件をリセット <span aria-hidden="true">×</span>
                    </button>
                  </div>
                ) : null}
                {draft.trim() && visible.length ? (
                  <Link
                    to="/search"
                    search={{ q: draft.trim() }}
                    className="library-fulltext-inline"
                    onClick={quietFlush}
                  >
                    「{draft.trim()}」を全文検索 <span aria-hidden="true">↗</span>
                  </Link>
                ) : null}
              </div>
              {savedUnavailable ? (
                <div className="library-empty library-saved-state">
                  <h3>{!ready ? "保存データを確認しています" : "保存データを利用できません"}</h3>
                  <p>
                    {!ready
                      ? "このブラウザーのしおりを読み込んでいます。"
                      : "保存の確認ができないため、しおりの検索結果は表示していません。すべての資料は引き続き探せます。"}
                  </p>
                  <button type="button" onClick={() => leaveEmptyState(() => changeScope("all"))}>
                    すべての資料から探す
                  </button>
                </div>
              ) : visible.length ? (
                <div className="library-grid" data-shelf={showShelves ? "wall" : "list"}>
                  {cards(showShelves ? visible.slice(0, WALL) : visible, false, 4)}
                </div>
              ) : (
                <div className="library-empty">
                  <h3>条件に合う資料が見つかりません</h3>
                  <p>
                    {scope === "saved" && !saved.bookmarks.length
                      ? "「すべての資料」に切り替え、資料カードや人物資料のメニューからしおりを保存してください。"
                      : "短い名前や別の表記で検索するか、資料の種類・範囲を戻してください。"}
                  </p>
                  {otherKinds.length ? (
                    <div
                      className="library-empty-kinds"
                      role="group"
                      aria-label="ほかの種類にある資料"
                    >
                      {otherKinds.map(([id, count]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => leaveEmptyState(() => changeKind(id))}
                        >
                          {LIBRARY_KINDS[id]} <span>{count}</span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                  <div className="library-empty-actions">
                    {scope === "saved" && allCount ? (
                      <button
                        type="button"
                        onClick={() => leaveEmptyState(() => changeScope("all"))}
                      >
                        すべての資料から探す <span>{allCount}</span>
                      </button>
                    ) : null}
                    <button type="button" onClick={clearFilters}>
                      検索条件をクリア
                    </button>
                    {draft.trim() ? (
                      <Link
                        to="/search"
                        search={{ q: draft.trim() }}
                        className="library-fulltext-inline"
                        onClick={quietFlush}
                      >
                        「{draft.trim()}」を全文検索 <span aria-hidden="true">↗</span>
                      </Link>
                    ) : null}
                  </div>
                </div>
              )}
              {showShelves ? (
                <nav className="library-result-links" aria-label="資料の棚へ移動">
                  {LIBRARY_KIND_IDS.filter((id) => counts[id] > 0).map((id) => (
                    <a
                      key={id}
                      href={`#library-shelf-${id}`}
                      onClick={(event) => {
                        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
                          return;
                        event.preventDefault();
                        const href = event.currentTarget.hash;
                        const heading = document.getElementById(href.slice(1));
                        heading?.focus({ preventScroll: true });
                        heading?.scrollIntoView({ block: "start", behavior: "instant" });
                      }}
                    >
                      {LIBRARY_KINDS[id]} <span aria-hidden="true">↓</span>
                    </a>
                  ))}
                </nav>
              ) : null}
            </section>
          </div>
          <LibraryHub
            saved={saved}
            ready={ready}
            error={error}
            canClearUnreadable={canClearUnreadable}
            onInPageJump={quietFlush}
            onBrowseSaved={() => {
              changeScope("saved");
              focusResultsAfterLayout();
            }}
          />
          {showShelves
            ? LIBRARY_KIND_IDS.map((id) => (
                <section
                  key={id}
                  className="library-shelf-section"
                  data-shelf={id}
                  aria-labelledby={`library-shelf-${id}`}
                >
                  <h2 className="library-shelf-title" id={`library-shelf-${id}`} tabIndex={-1}>
                    {LIBRARY_KINDS[id]}
                  </h2>
                  <div className="library-grid" data-shelf={id}>
                    {id === "page"
                      ? cards(
                          visible.slice(WALL).filter((entry) => entry.kind === id),
                          true,
                        )
                      : cards(visible.filter((entry) => entry.kind === id))}
                  </div>
                </section>
              ))
            : null}
          <LibraryInquiry
            guide={guide}
            onGuideChange={(id) => {
              const request = ++openSequenceRef.current;
              void flushQuery()
                .then(() => {
                  if (
                    mountedRef.current &&
                    request === openSequenceRef.current &&
                    window.location.pathname === "/library"
                  )
                    onGuideChange(id);
                })
                .catch(() => undefined);
            }}
            onInPageJump={quietFlush}
          />
          {/* Ring system (2026-11-23): the eight riders on one orbit around
              their heading, as on the home dashboard. */}
          <section className="library-cast-directory ring-cast" aria-label="ライダーの人物資料">
            <h2>八人のライダー</h2>
            <nav
              className="ring-cast-orbit ring-orbit ring-orbit-keep ring-enter"
              aria-label="ライダーの人物資料"
              style={{ "--ring-n": CAST.length } as CSSProperties}
              onFocus={(event) => {
                // Keep a keyboard-selected file fully visible on short screens.
                const tile = event.target;
                if (tile instanceof HTMLElement && tile.matches(":focus-visible"))
                  tile.scrollIntoView({ block: "nearest", inline: "nearest" });
              }}
            >
              <span className="ring-orbit-track" aria-hidden="true" />
              {CAST.map(({ entry, tone, src, pos }, index) => (
                <span
                  key={entry.id}
                  className="ring-orbit-item"
                  style={{ "--ring-i": index } as CSSProperties}
                >
                  <GuardedLink
                    to={entry.path}
                    assets={[]}
                    className="ring-cast-node"
                    data-cast-card="true"
                    style={{ "--cast-tone": tone } as ReturnType<typeof titleRunStyle>}
                    beforeNavigate={quietFlush}
                  >
                    <span className="ring-cast-art ring-frame" aria-hidden="true">
                      {/* Reuse published delivery variants; later rows load lazily. */}
                      <img
                        {...recordImage(src, "cast")}
                        sizes="(max-width: 719px) 60px, 220px"
                        alt=""
                        loading="lazy"
                        decoding="async"
                        draggable={false}
                        style={{ objectPosition: pos }}
                      />
                    </span>
                    <span className="ring-cast-name">
                      <DisplayName value={entry.title} />
                    </span>
                  </GuardedLink>
                </span>
              ))}
            </nav>
          </section>
        </main>
        <footer className="library-footer">
          <p>物語の続きは、公開されている資料の中へ。</p>
          <GuardedLink to="/world" assets={[]}>
            世界へ戻る →
          </GuardedLink>
        </footer>
      </div>
    </>
  );
}
