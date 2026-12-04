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

// A failed chunk closes the overlay again: no boundary sits between this
// host and the root route's, whose error page would replace the whole page.
function QuickSearchUnavailable({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (open) onClose();
  }, [open, onClose]);
  return <></>;
}
const loadQuickSearch = (): ReturnType<typeof importQuickSearch> =>
  importQuickSearch().catch(() => {
    QuickSearchDialog = lazy(loadQuickSearch); // the next open tries again
    return { default: QuickSearchUnavailable as never };
  });

// The overlay and its index load on first use, never with a route.
let QuickSearchDialog = lazy(loadQuickSearch);

export function QuickSearchHost() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [mounted, setMounted] = useState(false);
  const [openPath, setOpenPath] = useState<string | null>(null);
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
      pendingRef.current ??= "";
      setMounted(true);
      setOpenPath(path);
      return true;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (pendingRef.current !== null) {
        if (document.querySelector("dialog.quick-search[open]")) {
          pendingRef.current = null;
        } else if (
          !event.defaultPrevented &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.altKey &&
          !event.isComposing &&
          event.keyCode !== 229
        ) {
          if (event.key === "Escape") {
            event.preventDefault();
            close();
            return;
          }
          if (event.key === "Enter") {
            // The old link or button still has focus until the chunk paints.
            event.preventDefault();
            pendingSubmitRef.current = Boolean(pendingRef.current.trim());
            return;
          }
          if (event.key === "Backspace" || Array.from(event.key).length === 1) {
            event.preventDefault();
            pendingSubmitRef.current = false;
            if (event.key === "Backspace") {
              pendingRef.current = Array.from(pendingRef.current).slice(0, -1).join("");
            } else if (pendingRef.current.length + event.key.length <= QUICK_SEARCH_QUERY_LIMIT) {
              pendingRef.current += event.key;
            }
            return;
          }
        }
      }
      if (!isQuickSearchShortcut(event) || isTypingTarget(event.target)) return;
      if (show()) event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(QUICK_SEARCH_OPEN_EVENT, show);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(QUICK_SEARCH_OPEN_EVENT, show);
    };
  }, [close]);

  if (!mounted) return null;
  return (
    <Suspense fallback={null}>
      <QuickSearchDialog
        open={openPath === pathname}
        pathname={pathname}
        takeSeed={takeSeed}
        onClose={close}
      />
    </Suspense>
  );
}
