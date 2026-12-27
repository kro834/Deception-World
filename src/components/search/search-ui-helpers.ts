import { defaultStringifySearch } from "@tanstack/react-router";
import { isFinalStageRecord } from "../../lib/sweet-war.ts";
import type { SearchDocument, SearchResult } from "./search-engine";

// TanStack interprets JSON-looking values when opening a URL. Use its
// string escaping for native links and the fallback GET, just like navigate().
export function fullSearchHref(q: string): string {
  return q ? "/search" + defaultStringifySearch({ q }) : "/search";
}

export function serializeSearchForm({ formData }: FormDataEvent): void {
  const q = formData.get("q");
  if (typeof q !== "string") return;
  // A native GET applies percent encoding itself. Keep the visible input intact.
  const value = new URLSearchParams(defaultStringifySearch({ q })).get("q");
  if (value !== null) formData.set("q", value);
}

/** The quick palette shows two lines. Retain nearby punctuation when
 * possible, but never let a long lead-in push the hit past the clamp.
 * Use source offsets throughout, including half-width voiced kana. */
export function quickSnippetStart(text: string, first: number): number {
  if (first <= 7) return 0;
  const lead = text.slice(first - 7, first);
  const boundary = lead.search(/[^。！？、\n]*$/);
  if (boundary > 0) return first - lead.length + boundary;
  return /[「『（(【]$/.test(lead) ? first - 1 : first;
}

/** Where a record lives, as a short label beside its kind. */
export function placeLabel(document: SearchDocument): string {
  const { to } = document;
  if (to.startsWith("/riders/")) return "ライダー資料";
  if (to.startsWith("/managers/")) return "六詠資料";
  if (to.startsWith("/characters/")) return "人物資料";
  if (to === "/world") return "WORLD";
  if (to === "/dream-chapter") return "ドリームチャプター";
  if (to === "/final-stage")
    return isFinalStageRecord(document.hash ?? "") ? "FINAL STAGE" : "SWEET WAR";
  if (to === "/form-archive")
    return document.search?.archive === "realm" ? "アーカイブ / レルム" : "アーカイブ / サーガ";
  if (to === "/extreme-saga") return "EXTREME SAGA";
  if (to === "/far-from-saga") return "FAR FROM SAGA";
  if (to === "/illusionculum-saga") return "ILLUSIONCULUM SAGA";
  if (to === "/meta-unitas-saga") return "META UNITAS SAGA";
  if (to === "/rexonance-saga-s-quasar") return "REXONANCE SAGA S-QUASAR";
  if (to === "/rexonance-saga") return "REXONANCE SAGA";
  if (to === "/ex-saga-driver") return "EX-SAGA DRIVER";
  if (to === "/gallery") return "GALLERY";
  return "";
}

export function resultHref(result: Pick<SearchResult, "document" | "hash">): string {
  const { document } = result;
  const query = document.search ? `?${new URLSearchParams(document.search)}` : "";
  const hash = result.hash ?? document.hash;
  return `${document.to}${query}${hash ? `#${hash}` : ""}`;
}

/** ↑/↓ over a listbox's options. Down from the field enters at the first
 * option, up from the first returns to the field (-1), and the ends wrap. */
export function stepActive(current: number, count: number, step: 1 | -1): number {
  if (!count) return -1;
  if (current < 0) return step > 0 ? 0 : count - 1;
  if (step < 0 && current === 0) return -1;
  return (current + step + count) % count;
}

/** Safari may end composition just before delivering its confirmation key. */
export function isSearchCompositionKey(
  event: { key: string; isComposing?: boolean; keyCode?: number },
  composing: boolean,
  endedAt: number,
  now: number,
): boolean {
  return (
    composing ||
    Boolean(event.isComposing) ||
    event.keyCode === 229 ||
    ((event.key === "Enter" || event.key === "Escape") && now - endedAt < 50)
  );
}
