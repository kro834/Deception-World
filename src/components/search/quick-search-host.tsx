import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import {
  loadQuickSearchForOpen as importQuickSearch,
  QUICK_SEARCH_OPEN_EVENT,
} from "./quick-search-events";
import {
  isQuickSearchShortcut,
  isTypingTarget,
  QUICK_SEARCH_QUERY_LIMIT,
  quickSearchBlocked,
} from "./quick-search-shortcut";
import { acquireQuickSearchViewport, watchQuickSearchDeparture } from "./quick-search-viewport";
import { isSearchCompositionKey, serializeSearchForm } from "./search-ui-helpers";
import { warmQuickSearchCatalogue } from "./use-quick-search-catalogue";

import quickSearchCssUrl from "../../styles-quick-search.css?url";

type QuickSearchProps = Parameters<Awaited<ReturnType<typeof importQuickSearch>>["default"]>[0];

// This form lives with the host so a failed overlay chunk cannot swallow the
// request. A native GET also starts with a fresh module map after reconnection.
function QuickSearchUnavailable({ open, pathname, takeSeed, onClose, session }: QuickSearchProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fieldRef = useRef<HTMLInputElement>(null);
  const composingRef = useRef(false);
  const compositionEndedRef = useRef(-Infinity);
  const isCompositionKey = (event: Parameters<typeof isSearchCompositionKey>[0]) =>
    isSearchCompositionKey(event, composingRef.current, compositionEndedRef.current, performance.now());
  useEffect(() => {
    const dialog = dialogRef.current;
    const field = fieldRef.current;
    if (!open || !dialog || !field) return;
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
    const form = field.form;
    form?.addEventListener("formdata", serializeSearchForm);
    const releaseViewport = acquireQuickSearchViewport(dialog);
    composingRef.current = false;
    compositionEndedRef.current = -Infinity;
    field.value = takeSeed().text;
    field.focus({ preventScroll: true });
    const dispose = () => {
      form?.removeEventListener("formdata", serializeSearchForm);
      releaseViewport();
      if (dialog.open) dialog.close();
    };
    const stop = watchQuickSearchDeparture(window, () => {
      dispose();
      onClose();
    });
    return () => {
      stop();
      dispose();
    };
  }, [onClose, open, pathname, takeSeed, session]);
  return (
    <dialog
      ref={dialogRef}
      className="quick-search"
      aria-labelledby="quick-search-unavailable"
      onCancel={(event) => {
        if (
          event.currentTarget.ownerDocument.activeElement === fieldRef.current &&
          isCompositionKey({ key: "Escape" })
        )
          event.preventDefault();
      }}
      onClose={(event) => {
        if (!event.currentTarget.open) onClose();
      }}
    >
      <link rel="stylesheet" href={quickSearchCssUrl} />
      <form method="get" action="/search" className="quick-search-panel">
        <div className="quick-search-head">
          <p id="quick-search-unavailable">クイック検索</p>
          <button type="button" className="quick-search-close" onClick={onClose}>
            閉じる
          </button>
        </div>
        <div className="quick-search-field">
          <input
            ref={fieldRef}
            type="search"
            name="q"
            aria-label="資料を検索"
            aria-describedby="quick-search-error"
            maxLength={QUICK_SEARCH_QUERY_LIMIT}
            enterKeyHint="search"
            onCompositionStart={() => {
              composingRef.current = true;
            }}
            onCompositionEnd={() => {
              composingRef.current = false;
              compositionEndedRef.current = performance.now();
            }}
            onKeyDown={(event) => {
              if (event.key !== "Escape" && event.key !== "Enter") return;
              if (event.repeat || isCompositionKey(event.nativeEvent)) {
                event.preventDefault();
                return;
              }
              // WebKit can swallow Escape in an empty search field. A fresh
              // Enter still belongs to the browser's native GET form.
              if (event.key === "Escape") {
                event.preventDefault();
                if (event.currentTarget.value) event.currentTarget.value = "";
                else onClose();
              }
            }}
          />
        </div>
        <div className="quick-search-empty">
          <p id="quick-search-error" role="status">
            クイック検索を読み込めませんでした。
          </p>
          <button type="submit">全文検索を開く</button>
        </div>
      </form>
    </dialog>
  );
}

let retryOnOpen = false;
const loadQuickSearch = (): ReturnType<typeof importQuickSearch> =>
  importQuickSearch()
    .then((module) => {
      if (typeof module.default !== "function") throw new Error("Quick search unavailable");
      return module;
    })
    .catch(() => {
      retryOnOpen = true;
      return { default: QuickSearchUnavailable };
    });
let QuickSearchDialog = lazy(loadQuickSearch);

export function QuickSearchHost() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [mounted, setMounted] = useState(false);
  const [openPath, setOpenPath] = useState<string | null>(null);
  const [session, setSession] = useState(0);
  // Buffer keys while the lazy dialog loads. The dialog consumes the buffer once.
  const pendingRef = useRef<string | null>(null);
  const pendingSubmitRef = useRef(false);
  const pathnameRef = useRef(pathname);
  const close = useCallback(() => {
    pendingRef.current = null;
    pendingSubmitRef.current = false;
    setOpenPath(null);
  }, []);
  const takeSeed = useCallback(() => {
    const seed = { text: pendingRef.current ?? "", submitted: pendingSubmitRef.current };
    pendingRef.current = null;
    pendingSubmitRef.current = false;
    return seed;
  }, []);

  useEffect(() => {
    pathnameRef.current = pathname;
    close();
  }, [close, pathname]);

  useEffect(() => {
    const show = () => {
      const path = pathnameRef.current;
      if (quickSearchBlocked(document, path)) return false;
      // The search page has its own field: go there instead of an overlay.
      const field =
        path === "/search" ? document.querySelector<HTMLInputElement>("#record-query") : null;
      if (field) {
        field.focus();
        field.select();
        return true;
      }
      if (retryOnOpen) {
        retryOnOpen = false;
        QuickSearchDialog = lazy(loadQuickSearch);
      }
      // close() removes the native modal synchronously, but React may batch
      // its state update with an immediate reopen on the same route. Give
      // each new opening a generation so the opening effect runs again.
      if (pendingRef.current === null && !document.querySelector("dialog.quick-search[open]"))
        setSession((value) => value + 1);
      pendingRef.current ??= "";
      setMounted(true);
      setOpenPath(path);
      return true;
    };
    const pendingInputBlocked = (target: EventTarget | null) =>
      isTypingTarget(target) || quickSearchBlocked(document, pathnameRef.current);
    const dialogIsOpen = () => document.querySelector("dialog.quick-search[open]") !== null;
    const onFocusIn = (event: FocusEvent) => {
      // An editor or another modal can take focus before the lazy dialog opens.
      if (pendingRef.current !== null && !dialogIsOpen() && pendingInputBlocked(event.target))
        close();
    };
    const onPageClick = (event: MouseEvent) => {
      // Wait for activation. A touch may just scroll, and assistive clicks
      // need no pointer or focus change. Leave the page's own action intact.
      if (
        pendingRef.current === null ||
        !event.isTrusted ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey ||
        !(event.target instanceof Element)
      )
        return;
      const control = event.target.closest(
        'button, a[href], summary, input, select, textarea, [role="button"], [role="link"]',
      );
      if (
        !control ||
        control.matches(":disabled") ||
        control.closest('.side-panel-quick-search, [aria-disabled="true"], [inert]') ||
        dialogIsOpen()
      )
        return;
      close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (pendingRef.current !== null) {
        if (dialogIsOpen()) {
          pendingRef.current = null;
        } else if (pendingInputBlocked(event.target)) {
          close();
          return;
        } else if (
          !event.defaultPrevented &&
          !event.ctrlKey &&
          !event.metaKey &&
          // macOS WebKit uses Option+Tab to reach links and buttons.
          (!event.altKey || event.key === "Tab") &&
          !event.isComposing &&
          event.keyCode !== 229
        ) {
          // Tab hands the next keystroke to another page control. Do not
          // let the delayed dialog steal focus or submit its buffered text.
          if (event.key === "Escape" || event.key === "Tab") {
            if (event.key === "Escape") event.preventDefault();
            close();
            return;
          }
          if (event.key === "Enter") {
            // The old link or button still has focus until the chunk paints.
            event.preventDefault();
            if (!event.repeat) pendingSubmitRef.current = Boolean(pendingRef.current.trim());
            return;
          }
          if (event.key === "Backspace" || Array.from(event.key).length === 1) {
            event.preventDefault();
            pendingSubmitRef.current = false;
            if (event.key === "Backspace") {
              pendingRef.current = Array.from(pendingRef.current).slice(0, -1).join("");
            } else if (pendingRef.current.length + event.key.length <= QUICK_SEARCH_QUERY_LIMIT) {
              const firstSearchCharacter = !pendingRef.current.trim() && Boolean(event.key.trim());
              pendingRef.current += event.key;
              if (firstSearchCharacter) warmQuickSearchCatalogue();
            }
            return;
          }
        }
      }
      // WebKit can briefly leave focus on the just-closed modal's field.
      // That hidden field must not block the shortcut to reopen the palette.
      const inClosedSearch = event.target instanceof Element &&
        Boolean(event.target.closest("dialog.quick-search:not([open])"));
      if (!isQuickSearchShortcut(event) || (!inClosedSearch && isTypingTarget(event.target))) return;
      if (show()) event.preventDefault();
    };
    const stop = watchQuickSearchDeparture(window, () => {
      if (pendingRef.current !== null) close();
    });
    window.addEventListener("focusin", onFocusIn, true);
    window.addEventListener("click", onPageClick, true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(QUICK_SEARCH_OPEN_EVENT, show);
    return () => {
      stop();
      window.removeEventListener("focusin", onFocusIn, true);
      window.removeEventListener("click", onPageClick, true);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(QUICK_SEARCH_OPEN_EVENT, show);
    };
  }, [close]);

  if (!mounted) return null;
  return (
    <Suspense fallback={null}>
      <QuickSearchDialog
        session={session}
        open={openPath === pathname}
        pathname={pathname}
        takeSeed={takeSeed}
        onClose={close}
      />
    </Suspense>
  );
}
