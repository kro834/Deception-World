import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Link } from "@tanstack/react-router";
import { GuardedLink } from "@/components/load-gate";
import { DisplayName } from "@/components/name-text";
import { LIBRARY_ENTRIES, LIBRARY_KINDS } from "@/lib/library-data";
import { pathArt, titleRunStyle } from "@/lib/record-art";
import { RECENT_LIMIT, type LibrarySaved } from "@/lib/library-storage";
import {
  buildLibraryExport,
  continueReading,
  formatVisitClock,
  formatVisitTime,
  groupVisits,
} from "@/lib/library-hub";
import {
  clearRecentSearches,
  readRecentSearches,
  useRecentSearches,
} from "@/components/search/search-recent";
import {
  clearLibraryAll,
  clearLibraryBookmarks,
  clearLibraryRecent,
  setBookmark,
} from "./library-store";
import { RecordArtFrame } from "./record-art";

const byId = new Map(LIBRARY_ENTRIES.map((entry) => [entry.id, entry]));
const SAVED_PREVIEW_LIMIT = 6;

/** The address of a page whose index entry names no picture (the map, the
 * laboratory): the frame takes the one its card shows. */
const bareAddress = ({ path, hash }: { path: string; hash?: string }) =>
  !hash && !pathArt(path).src ? path : undefined;

function downloadExport(saved: LibrarySaved) {
  const data = buildLibraryExport(saved, readRecentSearches(), Date.now());
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  // exportedAt is UTC; name the file by the visitor's own date (YYYY-MM-DD).
  link.download = `deception-world-library-${new Date(data.exportedAt).toLocaleDateString("sv-SE")}.json`;
  document.body.append(link);
  try {
    link.click();
  } finally {
    // A refused start (the caller reports it) must not leave the link or URL behind.
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

const PLACES_KEY = "dw-library-places";
type Place = { top: number; height: number };
/** Where this shelf stood in the window at the last press, by history entry. */
function readPlaces(): Partial<Record<string, Place>> {
  try {
    return JSON.parse(window.sessionStorage.getItem(PLACES_KEY) || "{}") ?? {};
  } catch {
    return {};
  }
}

/** The record just opened makes this shelf taller, and Back puts back an offset
 * from before that: whoever read below the shelf finds the cards where they
 * were. Once, in the frame in which the offset returns. */
function useKeptPlace(shelf: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const element = shelf.current;
    if (!element || typeof window === "undefined") return;
    const entry = () => String(window.history.state?.__TSR_key ?? "");
    // Before the press does anything: opening a record scrolls and records at once.
    const keep = () => {
      const { top, height } = element.getBoundingClientRect();
      try {
        window.sessionStorage.setItem(
          PLACES_KEY,
          JSON.stringify({ ...readPlaces(), [entry()]: { top, height } }),
        );
      } catch {
        // Without storage Back keeps the plain offset.
      }
    };
    const left = readPlaces()[entry()];
    const settle = () => {
      const { top, height } = element.getBoundingClientRect();
      if (!left || Math.abs(top - left.top) >= 2) return;
      stop();
      window.scrollBy({ top: height - left.height, behavior: "instant" });
    };
    const stop = () => window.removeEventListener("scroll", settle);
    document.addEventListener("click", keep, true);
    let waited = 0;
    if (left && left.height > 0 && left.top + left.height <= 0) {
      window.addEventListener("scroll", settle, { passive: true });
      waited = window.setTimeout(stop, 2000);
    }
    return () => {
      document.removeEventListener("click", keep, true);
      window.clearTimeout(waited);
      stop();
    };
  }, [shelf]);
}

/** The reader's own shelf: where they left off, saved records, history, searches. */
export function LibraryHub({
  saved,
  ready,
  error = "",
  canClearUnreadable = false,
  onBrowseSaved,
  onInPageJump,
}: {
  saved: LibrarySaved;
  ready: boolean;
  error?: string;
  canClearUnreadable?: boolean;
  onBrowseSaved?: () => void;
  /** Lets the page keep pending typing before an in-page link moves away. */
  onInPageJump?: () => void;
}) {
  const searches = useRecentSearches();
  const [now, setNow] = useState<number | null>(null);
  const [confirming, setConfirming] = useState<"all" | "bookmarks" | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [clearIncomplete, setClearIncomplete] = useState(false);
  const [notice, setNotice] = useState("");
  const hubRef = useRef<HTMLElement>(null);
  useKeptPlace(hubRef);
  const shelfTitleRef = useRef<HTMLHeadingElement>(null);
  const hubTitleRef = useRef<HTMLHeadingElement>(null);
  const returnFocusRef = useRef<HTMLButtonElement | null>(null);
  const removedRef = useRef<{ id: string; candidates: string[] } | null>(null);
  const completedFocusRef = useRef<"all" | "bookmarks" | null>(null);
  // Before paint: coming Back to a page whose data is already known, the shelf
  // has its height when the router puts the reader's place back.
  useLayoutEffect(() => {
    if (ready) setNow(Date.now());
  }, [ready, saved]);

  const resume = continueReading(saved);
  const groups = now === null ? [] : groupVisits(saved.recent, now);
  const bookmarks = saved.bookmarks.flatMap((id) => byId.get(id) ?? []);
  const shownBookmarks = expanded ? bookmarks : bookmarks.slice(0, SAVED_PREVIEW_LIMIT);
  const recentCount = groups.reduce((total, group) => total + group.visits.length, 0);
  const visibleEmpty = !recentCount && !bookmarks.length && !searches.length;
  const empty = !saved.recent.length && !saved.bookmarks.length && !searches.length;
  const hasUnavailable = saved.recent.length > recentCount || saved.bookmarks.length > bookmarks.length;
  // Nothing kept yet, and nothing to say: a short list stands for the boxes.
  // Once they were drawn, they stay, so that clearing them does not pull the
  // page up.
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    if (ready && !empty) setDrawn(true);
  }, [ready, empty]);
  const quiet =
    empty &&
    !drawn &&
    !error &&
    !notice &&
    !confirming &&
    !hasUnavailable &&
    !canClearUnreadable &&
    !clearIncomplete;

  useLayoutEffect(() => {
    if (confirming) {
      document
        .getElementById(`library-confirm-clear-${confirming}`)
        ?.focus({ preventScroll: true });
      return;
    }
    if (completedFocusRef.current) {
      (completedFocusRef.current === "bookmarks" ? shelfTitleRef : hubTitleRef).current?.focus({
        preventScroll: true,
      });
      completedFocusRef.current = null;
    } else if (returnFocusRef.current) {
      // The clear-all opener is unmounted while its confirmation shows; its
      // replacement keeps the same id.
      const opener = returnFocusRef.current.isConnected
        ? returnFocusRef.current
        : returnFocusRef.current.id
          ? (document.getElementById(returnFocusRef.current.id) as HTMLButtonElement | null)
          : null;
      (opener && !opener.disabled ? opener : hubTitleRef.current)?.focus({
        preventScroll: true,
      });
    }
    returnFocusRef.current = null;
  }, [confirming]);

  useLayoutEffect(() => {
    const removed = removedRef.current;
    if (!removed) return;
    removedRef.current = null;
    // The store keeps its old snapshot on refusal; leave focus on that button.
    if (saved.bookmarks.includes(removed.id)) return;
    const next = removed.candidates
      .map((id) => document.getElementById(`library-saved-${id}`)?.querySelector("button"))
      .find((button) => button instanceof HTMLElement);
    (next || shelfTitleRef.current)?.focus({ preventScroll: true });
  }, [saved.bookmarks, error]);

  const beginClear = (kind: "all" | "bookmarks", button: HTMLButtonElement) => {
    returnFocusRef.current = button;
    setNotice("");
    setConfirming(kind);
  };
  const finishClear = () => {
    const kind = confirming;
    if (!kind) return;
    const libraryCleared = kind === "all" ? clearLibraryAll() : clearLibraryBookmarks();
    if (kind === "all") {
      const searchesCleared = clearRecentSearches();
      setClearIncomplete(!libraryCleared || !searchesCleared);
      setNotice(
        libraryCleared && searchesCleared
          ? "しおり・閲覧履歴・検索履歴をすべて消去しました。"
          : "一部の保存データを消去できませんでした。ブラウザーの保存設定を確認して、もう一度お試しください。",
      );
    } else {
      setNotice(libraryCleared ? "しおりをすべて解除しました。" : "しおりを解除できませんでした。");
    }
    // A successful clear removes or disables the initiating button.
    if (libraryCleared) completedFocusRef.current = kind;
    setConfirming(null);
  };

  return (
    <section
      className="library-hub"
      id="my-library"
      ref={hubRef}
      aria-labelledby="library-hub-title"
      data-quiet={quiet ? "" : undefined}
      onKeyDown={(event) => {
        // Focus can move to a confirmation or the next remove button before
        // Enter is released. Require a fresh press to activate that button.
        if (event.key === "Enter" && event.repeat && event.target instanceof HTMLButtonElement) {
          event.preventDefault();
          return;
        }
        if (event.key === "Escape" && confirming) {
          event.preventDefault();
          setConfirming(null);
        }
      }}
    >
      <header className="library-hub-heading">
        <h2 id="library-hub-title" ref={hubTitleRef} tabIndex={-1}>
          マイライブラリー
        </h2>
        <p>しおり・閲覧履歴・検索履歴は、このブラウザーにだけ保存されます。</p>
      </header>
      {ready && now !== null && !visibleEmpty ? (
        <nav className="library-shelf-overview" aria-label="マイライブラリー内の移動">
          <a href="#library-shelf-title" onClick={onInPageJump}>
            しおり <b>{bookmarks.length}</b>
          </a>
          <a href="#library-history-title" onClick={onInPageJump}>
            閲覧履歴 <b>{recentCount}</b>
          </a>
          <a href="#library-searches-title" onClick={onInPageJump}>
            最近の検索 <b>{searches.length}</b>
          </a>
        </nav>
      ) : null}
      {error ? <p className="library-error">{error}</p> : null}
      {!ready || now === null ? (
        <p className="library-hub-loading" role="status">
          保存データを確認しています…
        </p>
      ) : (
        <div className="library-hub-grid">
          <article
            className="library-continue"
            data-has-resume={resume ? "true" : "false"}
            aria-labelledby="library-continue-title"
          >
            <h3 id="library-continue-title">続きから</h3>
            {resume ? (
              <>
                <RecordArtFrame
                  art={pathArt(resume.entry.path, resume.entry.hash)}
                  title={resume.entry.title}
                  of={bareAddress(resume.entry)}
                  shape="resume"
                  className="is-continue"
                />
                <div className="library-continue-caption">
                  <p className="library-continue-kind">
                    {LIBRARY_KINDS[resume.entry.kind]}
                    <span>{formatVisitTime(resume.at, now)}に開いた資料</span>
                  </p>
                  <p className="library-continue-title" style={titleRunStyle(resume.entry.title)}>
                    <DisplayName value={resume.entry.title} />
                  </p>
                  <div className="library-continue-actions">
                    <GuardedLink
                      to={resume.entry.path}
                      hash={resume.entry.hash}
                      assets={[]}
                      className="library-primary-link"
                    >
                      続きを読む <span aria-hidden="true">↗</span>
                    </GuardedLink>
                    {resume.next ? (
                      <GuardedLink to={resume.next.path} hash={resume.next.hash} assets={[]}>
                        次の章：{resume.next.title} <span aria-hidden="true">→</span>
                      </GuardedLink>
                    ) : null}
                  </div>
                </div>
              </>
            ) : (
              <div className="library-start-reading">
                <p className="library-hub-empty">
                  {error
                    ? "保存データを確認できないため、続きから読む資料を表示できません。"
                    : "人物資料や章のページを開くと、ここから続きを読めます。"}
                </p>
                <a href="#library-browser" onClick={onInPageJump}>
                  資料を探す <span aria-hidden="true">↗</span>
                </a>
              </div>
            )}
          </article>

          <section className="library-shelf" aria-labelledby="library-shelf-title">
            <div className="library-hub-subhead">
              <h3 id="library-shelf-title" ref={shelfTitleRef} tabIndex={-1}>
                しおり
              </h3>
              <b aria-hidden="true">{bookmarks.length}</b>
            </div>
            {bookmarks.length ? (
              <ul className="library-rows" id="library-saved-list">
                {shownBookmarks.map((entry, index) => (
                  <li key={entry.id} id={`library-saved-${entry.id}`} data-kind={entry.kind}>
                    <GuardedLink to={entry.path} hash={entry.hash} assets={[]}>
                      <RecordArtFrame
                        art={pathArt(entry.path, entry.hash)}
                        title={entry.title}
                        of={bareAddress(entry)}
                        shape="row"
                        className="is-row"
                      />
                      <small>{LIBRARY_KINDS[entry.kind]}</small>
                      <span>
                        <DisplayName value={entry.title} />
                      </span>
                    </GuardedLink>
                    <button
                      type="button"
                      aria-label={`${entry.title}のしおりを解除`}
                      onClick={() => {
                        removedRef.current = {
                          id: entry.id,
                          candidates: [
                            ...bookmarks.slice(index + 1),
                            ...bookmarks.slice(0, index).reverse(),
                          ].map((item) => item.id),
                        };
                        // Repeated write failures can leave every effect dependency unchanged.
                        if (!setBookmark(entry.id, false)) removedRef.current = null;
                      }}
                    >
                      解除
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="library-hub-empty">
                {error
                  ? "しおりを確認できません。すべての資料は引き続き探せます。"
                  : "下の資料カードの「しおり ＋」や、メニューの「資料を保存」から追加できます。"}
              </p>
            )}
            <div className="library-shelf-tools">
              {bookmarks.length > SAVED_PREVIEW_LIMIT ? (
                <button
                  type="button"
                  aria-expanded={expanded}
                  aria-controls="library-saved-list"
                  onClick={() => setExpanded((value) => !value)}
                >
                  {expanded
                    ? "最初の6件に戻す"
                    : `残り${bookmarks.length - SAVED_PREVIEW_LIMIT}件を表示`}
                </button>
              ) : null}
              {bookmarks.length > 0 && onBrowseSaved ? (
                <button type="button" onClick={onBrowseSaved}>
                  しおりを絞り込む
                </button>
              ) : null}
              {bookmarks.length > 1 ? (
                <button
                  type="button"
                  className="library-text-button"
                  onClick={(event) => beginClear("bookmarks", event.currentTarget)}
                >
                  しおりをすべて解除
                </button>
              ) : null}
            </div>
            {confirming === "bookmarks" ? (
              <div
                className="library-clear-confirmation"
                role="group"
                aria-label="しおりの一括解除"
              >
                <p>しおりをすべて解除します。元に戻せません。</p>
                <button
                  type="button"
                  id="library-confirm-clear-bookmarks"
                  className="library-danger"
                  onClick={finishClear}
                >
                  すべて解除する
                </button>
                <button type="button" onClick={() => setConfirming(null)}>
                  やめる
                </button>
              </div>
            ) : null}
          </section>

          <section className="library-history" aria-labelledby="library-history-title">
            <div className="library-hub-subhead">
              <h3 id="library-history-title">閲覧履歴</h3>
              <b aria-hidden="true">{recentCount}</b>
            </div>
            {groups.length ? (
              <div
                className="library-history-scroll"
                role="region"
                aria-labelledby="library-history-title"
                tabIndex={0}
              >
                {groups.map((group) => (
                  <div key={group.label} className="library-history-day">
                    <p>{group.label}</p>
                    <ul className="library-rows">
                      {group.visits.map(({ entry, at }) => (
                        <li key={entry.id} data-kind={entry.kind}>
                          <GuardedLink to={entry.path} hash={entry.hash} assets={[]}>
                            <RecordArtFrame
                              art={pathArt(entry.path, entry.hash)}
                              title={entry.title}
                              of={bareAddress(entry)}
                              shape="row"
                              className="is-row"
                            />
                            <small>{formatVisitClock(at, now)}</small>
                            <span>
                              <DisplayName value={entry.title} />
                            </span>
                          </GuardedLink>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            ) : (
              <p className="library-hub-empty">
                {error
                  ? "閲覧履歴を確認できません。"
                  : saved.recent.length
                    ? "表示できる閲覧履歴はありません。"
                    : "閲覧履歴はまだありません。"}
              </p>
            )}
            <p className="library-hub-note">
              直近{RECENT_LIMIT}件まで。読了を示すものではありません。
            </p>
            {saved.recent.length ? (
              <button
                type="button"
                className="library-text-button"
                onClick={() => {
                  const cleared = clearLibraryRecent();
                  setNotice(
                    cleared ? "閲覧履歴を消去しました。" : "閲覧履歴を消去できませんでした。",
                  );
                  if (cleared) hubTitleRef.current?.focus({ preventScroll: true });
                }}
              >
                履歴を消去
              </button>
            ) : null}
          </section>

          <section className="library-searches" aria-labelledby="library-searches-title">
            <div className="library-hub-subhead">
              <h3 id="library-searches-title">最近の検索</h3>
              <b aria-hidden="true">{searches.length}</b>
            </div>
            {searches.length ? (
              <ul className="library-search-chips">
                {searches.map((query) => (
                  <li key={query}>
                    <Link to="/search" search={{ q: query }}>
                      {query}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="library-hub-empty">
                資料検索やクイック検索（「/」キー）で探した言葉が、ここに残ります。
              </p>
            )}
            {searches.length ? (
              <button
                type="button"
                className="library-text-button"
                onClick={() => {
                  const cleared = clearRecentSearches();
                  setNotice(
                    cleared
                      ? "検索履歴を消去しました。"
                      : "検索履歴をこのページの表示から削除しましたが、ブラウザーの保存データは消去できませんでした。",
                  );
                  hubTitleRef.current?.focus({ preventScroll: true });
                }}
              >
                検索履歴を消す
              </button>
            ) : null}
          </section>

          <div className="library-data-controls">
            <p>保存データ</p>
            {hasUnavailable ? (
              <p className="library-hub-note">公開を終了した資料は表示されませんが、保存データには残っています。</p>
            ) : null}
            <button
              type="button"
              disabled={empty}
              onClick={() => {
                try {
                  downloadExport(saved);
                  setNotice("保存データの書き出しを開始しました。");
                } catch {
                  setNotice("書き出しを開始できませんでした。もう一度お試しください。");
                }
              }}
            >
              書き出す（JSON）
            </button>
            {confirming === "all" ? (
              <>
                <button
                  type="button"
                  id="library-confirm-clear-all"
                  className="library-danger"
                  onClick={finishClear}
                >
                  本当に消去する
                </button>
                <button type="button" onClick={() => setConfirming(null)}>
                  やめる
                </button>
              </>
            ) : (
              <button
                type="button"
                id="library-clear-all"
                disabled={empty && !canClearUnreadable && !clearIncomplete}
                onClick={(event) => beginClear("all", event.currentTarget)}
              >
                すべて消去
              </button>
            )}
            <p className="library-hub-note" role="status">
              {confirming === "all"
                ? "しおり・閲覧履歴・検索履歴を消去します。元に戻せません。"
                : notice}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
