import { useEffect, useRef, useSyncExternalStore } from "react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { GuardedLink } from "@/components/load-gate";
import { getInquiryGuide, getInquiryStop } from "@/lib/inquiry-guides";
import {
  beginRecordReturn,
  cancelRecordReturn,
  clearRecordReturn,
  expireRecordReturn,
  getRecordReturn,
  getServerRecordReturn,
  matchesRecordReturnTarget,
  reconcileRecordReturn,
  recordReturnExpiresAt,
  subscribeRecordReturn,
} from "@/lib/record-return-state";
import { watchRecordReturnArrival } from "@/lib/record-return-arrival";
import cssUrl from "@/styles-record-return.css?url";

export function RecordReturnNavigation() {
  const router = useRouter();
  const traversed = useRef<string | undefined>(undefined);
  const location = useRouterState({ select: (state) => state.location });
  const context = useSyncExternalStore(
    subscribeRecordReturn,
    getRecordReturn,
    getServerRecordReturn,
  );
  const source = context?.source;
  const phase = context?.phase;

  // Forward to an existing results entry and a fresh menu visit both
  // increase the index. The history action tells them apart before commit.
  useEffect(() => router.history.subscribe(({ action, location: next }) => {
    traversed.current =
      action.type === "BACK" || action.type === "FORWARD" || action.type === "GO"
        ? next.state.__TSR_key
        : undefined;
  }), [router]);

  useEffect(() => {
    const restore = reconcileRecordReturn(location, traversed.current);
    return restore ? watchRecordReturnArrival(restore.source, restore.scroll) : undefined;
  }, [location, source]);

  useEffect(() => {
    if (!context) return;
    // GuardedLink can abandon a return while the reader stays on the
    // record. The next unrelated visit must not steal its scroll or focus.
    const cancel = () => cancelRecordReturn(context);
    const cancelEvent = "deception-world:cancel-route-transition";
    if (context.phase === "returning") document.addEventListener(cancelEvent, cancel);
    const timer = window.setTimeout(
      () => expireRecordReturn(context),
      Math.max(0, recordReturnExpiresAt(context) - Date.now()),
    );
    return () => {
      window.clearTimeout(timer);
      if (context.phase === "returning") document.removeEventListener(cancelEvent, cancel);
    };
  }, [context]);

  const guide = getInquiryGuide((location.search as Record<string, unknown>).guide);
  if (
    !context ||
    (phase !== "reading" && phase !== "returning") ||
    !matchesRecordReturnTarget(context, location) ||
    getInquiryStop(guide, location.pathname)
  )
    return null;

  const isSearch = context.source.pathname === "/search";
  const label = isSearch ? "検索結果へ戻る" : "資料一覧へ戻る";
  return (
    <>
      <link rel="stylesheet" href={cssUrl} precedence="default" />
      <nav
        className="record-return-navigation"
        aria-label="開いた資料の一覧に戻る"
        data-return-source={isSearch ? "search" : "library"}
        data-return-phase={phase}
      >
        <GuardedLink
          to={context.source.pathname}
          search={context.source.search}
          hash={context.source.cardId}
          assets={[]}
          beforeNavigate={beginRecordReturn}
          aria-label={context.source.search.q ? `${label}：${context.source.search.q}` : label}
        >
          <span className="record-return-glyph" aria-hidden="true">
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none">
              <path
                d="M12.5 8H3.5M7 4.5 3.5 8 7 11.5"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          {label}
        </GuardedLink>
        <button type="button" aria-label="一覧への戻る案内を閉じる" onClick={clearRecordReturn}>
          <span aria-hidden="true">×</span>
        </button>
      </nav>
    </>
  );
}
