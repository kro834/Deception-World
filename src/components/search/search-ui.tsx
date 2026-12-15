import { Fragment, type MouseEvent, type ReactNode } from "react";
import { useRouter } from "@tanstack/react-router";
import { nameWords } from "@/lib/name-breaks";
import { isConstrainedConnection } from "@/lib/asset-loader";
import type { MatchRange, SearchResult } from "./search-engine";
import { quickSnippetStart, resultHref } from "./search-ui-helpers";

/** Text with its matched ranges marked. */
export function Highlighted({
  text,
  ranges,
  compact = false,
}: {
  text: string;
  ranges: readonly MatchRange[];
  compact?: boolean;
}) {
  if (!ranges.length) return <>{text}</>;
  const parts: ReactNode[] = [];
  // A second, distant match can otherwise be outside the two-line palette.
  // Preserve source order and mark gaps with an ellipsis, just as in search.
  let shown = ranges;
  if (compact && ranges.length > 1 && ranges[ranges.length - 1][1] - ranges[0][0] > 16) {
    const seen = new Set<string>();
    const distinct = ranges.filter(([from, to]) => {
      const match = text.slice(from, to);
      if (seen.has(match)) return false;
      seen.add(match);
      return true;
    });
    if (distinct.length > 1) shown = distinct;
  }
  let at = compact ? (shown === ranges ? quickSnippetStart(text, ranges[0][0]) : shown[0][0]) : 0;
  if (at > 0) parts.push("…");
  for (const [start, end] of shown) {
    if (start > at) parts.push(shown !== ranges && start - at > 3 ? "…" : text.slice(at, start));
    parts.push(
      <mark key={start} className="search-spectrum-mark">
        {text.slice(start, end)}
      </mark>,
    );
    at = end;
  }
  if (at < text.length) parts.push(text.slice(at));
  return <>{parts}</>;
}

/** A display name broken at its seams (as DisplayName) with matches marked. */
export function HighlightedName({ text, ranges }: { text: string; ranges: readonly MatchRange[] }) {
  let offset = 0;
  return (
    <>
      {nameWords(text).map((word, index) => {
        const start = offset;
        offset += word.text.length;
        const local = ranges
          .filter(([from, to]) => to > start && from < offset)
          .map(([from, to]): MatchRange => [
            Math.max(from, start) - start,
            Math.min(to, offset) - start,
          ]);
        return (
          <Fragment key={`${index}-${word.text}`}>
            {index > 0 ? <wbr /> : null}
            <span className={`name-word${word.protected ? " name-word--protected" : ""}`}>
              <Highlighted text={word.text} ranges={local} />
            </span>
          </Fragment>
        );
      })}
    </>
  );
}

/** A result as a listbox option that is also a real link (new tab, copy link). */
export function ResultOption({
  result,
  id,
  active,
  className,
  tabbable = false,
  onOpen,
  children,
}: {
  result: SearchResult;
  id: string;
  active: boolean;
  className?: string;
  tabbable?: boolean;
  onOpen: (result: SearchResult, fromKeyboard: boolean) => void;
  children: ReactNode;
}) {
  const router = useRouter();
  const preload = () => {
    if (document.hidden || document.documentElement.hasAttribute("data-loading") || isConstrainedConnection()) return;
    void router.preloadRoute({ to: result.document.to as never }).catch(() => undefined);
  };
  return (
    <a
      id={id}
      role="option"
      aria-selected={active}
      tabIndex={tabbable ? 0 : -1}
      data-record-id={result.document.id}
      href={resultHref(result)}
      className={className}
      data-active={active ? "true" : undefined}
      onPointerEnter={(event) => { if (event.pointerType !== "touch") preload(); }}
      onFocus={preload}
      onClick={(event: MouseEvent<HTMLAnchorElement>) => {
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        event.preventDefault();
        onOpen(result, event.detail === 0);
      }}
    >
      {children}
    </a>
  );
}
