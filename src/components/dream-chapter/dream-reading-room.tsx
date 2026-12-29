import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { useReadingFit } from "../world/use-reading-fit";
import { acquireViewportScrollLock } from "@/lib/viewport-scroll-lock.js";
import { claimDreamDialogEntry } from "./dream-dialog-history";
import {
  DREAM_READER_DEFAULTS,
  DREAM_READER_STORAGE_KEY,
  readDreamReaderState,
  watchDreamReaderStorage,
  type DreamReaderBookmark,
} from "@/lib/dream-reader-state.js";
import { selectDreamQuoteRange } from "./dream-quote-range";
import { dossierImage } from "@/lib/dossier-images";
import { DREAM_CASES, DREAM_CHARACTERS } from "./dream-chapter-data";

const LATEST_CASE = DREAM_CASES[DREAM_CASES.length - 1];

export type DreamTurnDirection = "next" | "prev";
export type DreamPersonTarget = { id: string; paragraphId: string; start?: number; end?: number };
export type DreamRoomPosition = {
  chapter: string;
  paragraph: number;
  scrollTop: number;
  mark: { paragraph: number; slot: number; offset: number; top: number } | { end: true } | null;
};
type Props = {
  trigger: HTMLButtonElement | null;
  onClose: (position: DreamRoomPosition | null) => void;
  resume?: DreamRoomPosition | null;
  personTarget?: DreamPersonTarget | null;
};

function visibleParagraph(scroller: HTMLDivElement | null) {
  if (!scroller) return 1;
  const paragraphs = scroller.querySelectorAll<HTMLElement>("[data-room-paragraph]");
  // Scrolled to the foot of the sheet, the reader has reached the last
  // paragraph even when its first line never crossed the reading line (a
  // short closing paragraph on a tall screen read "2 / 3" at the end).
  const atEnd =
    scroller.scrollTop > 0 &&
    scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;
  if (atEnd && paragraphs.length)
    return Number(paragraphs[paragraphs.length - 1].dataset.roomParagraph);
  const line = scroller.getBoundingClientRect().top + Math.min(120, scroller.clientHeight * 0.3);
  let current = 1;
  for (const node of paragraphs) {
    if (node.getBoundingClientRect().top <= line) current = Number(node.dataset.roomParagraph);
  }
  return current;
}

type Pin = { no: number; top: number } | null;
type ReadingAnchor = { text: Text; offset: number; top: number } | { end: true } | null;
type ReadingOrigin = { top: number; width: number; height: number; pathname: string } | null;

// Releasing the body lock restores its old scrollY. If the page reflowed
// behind the room, return its opener to the saved screen position instead.
function restoreReadingOrigin(trigger: HTMLButtonElement | null, origin: ReadingOrigin) {
  if (!trigger?.isConnected || !origin || window.location.pathname !== origin.pathname) return;
  if (window.innerWidth === origin.width && window.innerHeight === origin.height) return;
  const rect = trigger.getBoundingClientRect();
  const top = Math.max(16, Math.min(origin.top, window.innerHeight - rect.height - 16));
  const delta = rect.top - top;
  if (Math.abs(delta) > 1) {
    window.scrollTo({
      top: Math.max(0, window.scrollY + delta),
      left: window.scrollX,
      behavior: "instant",
    });
  }
}

// The phrase runtime can split a paragraph into dw-t > dw-u runs. Keep the
// same text order for live changes and reopening, excluding the printed folio.
function readingTextNodes(block: Element): Text[] {
  const texts: Text[] = [];
  for (const node of block.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (node.textContent?.trim()) texts.push(node as Text);
    } else if ((node as Element).matches?.("dw-t, dw-u, button.dream-scene-word")) {
      texts.push(...readingTextNodes(node as Element));
    }
  }
  return texts;
}

// Keep the actual line being read when type size or leading changes. A raw
// scrollTop (or even a paragraph number) loses the reader inside long paragraphs.
function captureReadingAnchor(
  scroller: HTMLDivElement | null,
  includeReference = true,
): ReadingAnchor {
  if (!scroller || scroller.scrollTop < 1) return null;
  if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2) {
    return { end: true };
  }
  const top = scroller.getBoundingClientRect().top;
  const line = top + Math.min(80, scroller.clientHeight * 0.2);
  const reference = includeReference
    ? scroller.querySelector<HTMLElement>("#dream-room-ciel-overview-1")
    : null;
  const referenceBounds = reference?.getBoundingClientRect();
  const paragraph =
    referenceBounds && referenceBounds.top <= line && referenceBounds.bottom > line
      ? reference
      : [...scroller.querySelectorAll<HTMLElement>("[data-room-paragraph]")].find(
          (node) => node.getBoundingClientRect().bottom > line,
        );
  const range = document.createRange();
  // A linked name splits the paragraph into several text nodes. Keep the
  // node on the reading line rather than pinning the opening sentence.
  const candidates = paragraph ? readingTextNodes(paragraph) : [];
  const text =
    candidates.find((node) => {
      range.setStart(node, node.length - 1);
      range.setEnd(node, node.length);
      return range.getBoundingClientRect().bottom > line;
    }) ?? candidates.at(-1);
  if (!text) return null;
  let low = 0;
  let high = text.length - 1;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    range.setStart(text, middle);
    range.setEnd(text, middle + 1);
    if (range.getBoundingClientRect().bottom <= line) low = middle + 1;
    else high = middle;
  }
  range.setStart(text, low);
  range.setEnd(text, low + 1);
  return { text, offset: low, top: range.getBoundingClientRect().top - top };
}

function restoreReadingAnchor(scroller: HTMLDivElement, anchor: ReadingAnchor) {
  if (!anchor) return;
  if ("end" in anchor) scroller.scrollTop = scroller.scrollHeight;
  else {
    if (!anchor.text.isConnected) return;
    const range = document.createRange();
    range.setStart(anchor.text, anchor.offset);
    range.setEnd(anchor.text, anchor.offset + 1);
    scroller.scrollTop +=
      range.getBoundingClientRect().top - scroller.getBoundingClientRect().top - anchor.top;
  }
}

function snapshotRoom(
  scroller: HTMLDivElement,
  chapter: string,
  paragraph: number,
): DreamRoomPosition {
  // A reopened room has its inline artwork closed. Save a story paragraph,
  // while live typography and viewport changes can anchor within the artwork.
  const anchor = captureReadingAnchor(scroller, false);
  let mark: DreamRoomPosition["mark"] = null;
  if (anchor && "end" in anchor) mark = anchor;
  else if (anchor) {
    const text = anchor.text;
    const block = text.parentElement?.closest<HTMLElement>("[data-room-paragraph]");
    if (block) {
      const slot = readingTextNodes(block).indexOf(text);
      if (slot >= 0)
        mark = {
          paragraph: Number(block.dataset.roomParagraph),
          slot,
          offset: anchor.offset,
          top: anchor.top,
        };
    }
  }
  return { chapter, paragraph, scrollTop: scroller.scrollTop, mark };
}

function restoreRoom(scroller: HTMLDivElement, position: DreamRoomPosition) {
  scroller.scrollTop = position.scrollTop;
  const mark = position.mark;
  if (!mark) return;
  if ("end" in mark) {
    restoreReadingAnchor(scroller, mark);
    return;
  }
  const block = scroller.querySelector(`[data-room-paragraph="${mark.paragraph}"]`);
  const text = block && readingTextNodes(block)[mark.slot];
  if (text && mark.offset < text.length) {
    restoreReadingAnchor(scroller, { text, offset: mark.offset, top: mark.top });
  }
}

// ResizeObserver runs after reflow, when reading the old line is already too
// late. Remember it after ordinary scrolling, and restore that text offset
// before refreshing the paragraph count for the new viewport dimensions.
function watchReadingViewport(
  scroller: HTMLDivElement,
  pin: { current: Pin },
  onParagraph: (no: number) => void,
) {
  let frame = 0;
  let disposed = false;
  let width = scroller.clientWidth;
  let height = scroller.clientHeight;
  // The scrollport can stay fixed while text zoom, fonts or phrase fitting
  // change the paper. Keep the original glyph until the reader moves.
  const paper = scroller.querySelector(".dream-reading-paper");
  const sample = scroller.querySelector("[data-room-paragraph]");
  const style = sample && getComputedStyle(sample);
  let fontSize = style?.fontSize;
  let paperHeight = scroller.scrollHeight;
  let top = scroller.scrollTop;
  let anchor = captureReadingAnchor(scroller);
  let settling = 0;
  let resized = false;
  const capture = () => {
    if (top === scroller.scrollTop && (!anchor || "end" in anchor || anchor.text.isConnected))
      return anchor;
    // Typing or tapping a size control can precede the queued scroll frame.
    // Release an obsolete paragraph pin before restoring the new line.
    readParagraph(scroller, pin);
    return captureReadingAnchor(scroller);
  };
  const remember = (next = captureReadingAnchor(scroller)) => {
    settling = 0;
    resized = false;
    width = scroller.clientWidth;
    height = scroller.clientHeight;
    paperHeight = scroller.scrollHeight;
    fontSize = style?.fontSize;
    top = scroller.scrollTop;
    anchor = next;
  };
  const restorePending = () => {
    const viewportChanged = width !== scroller.clientWidth || height !== scroller.clientHeight;
    const reflow = paperHeight !== scroller.scrollHeight || fontSize !== style?.fontSize;
    // A scroll and a late wrap can arrive in the same frame. A shorter
    // paper may clamp the old offset to its foot without any user input.
    const limit = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const clamped = (viewportChanged || reflow) && Math.abs(scroller.scrollTop - limit) <= 1 && top > limit;
    if (scroller.scrollTop !== top && !clamped) {
      remember();
    } else if (viewportChanged || reflow) {
      if (viewportChanged || !settling) settling = 3;
      resized ||= viewportChanged;
      width = scroller.clientWidth;
      height = scroller.clientHeight;
      paperHeight = scroller.scrollHeight;
      fontSize = style?.fontSize;
    }
    if (settling) {
      restoreReadingAnchor(scroller, anchor);
      top = scroller.scrollTop;
      if (pin.current) pin.current.top = top;
      settling -= 1;
      // Rotation gives the reader a new column. Text-only zoom can be
      // reversed without losing a line to the new first word of a row.
      if (!settling && resized) remember();
    }
  };
  // A bookmark or a close can run before the queued frame after text zoom.
  const paragraphNow = () => {
    restorePending();
    return readParagraph(scroller, pin);
  };
  const sync = () => {
    frame = 0;
    if (disposed) return;
    onParagraph(paragraphNow());
    if (settling) queue();
  };
  const queue = () => {
    if (!disposed && !frame) frame = requestAnimationFrame(sync);
  };
  scroller.addEventListener("scroll", queue, { passive: true });
  window.addEventListener("resize", queue, { passive: true });
  const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(queue);
  observer?.observe(scroller);
  if (paper) observer?.observe(paper);
  if (sample) observer?.observe(sample);
  queue();
  return {
    capture,
    remember,
    paragraphNow,
    dispose() {
      disposed = true;
      scroller.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
      observer?.disconnect();
      cancelAnimationFrame(frame);
    },
  };
}

/** An explicit landing (a paragraph pill, the saved bookmark) holds until the
    reader scrolls on: a sheet clamped at its foot could not bring the chosen
    paragraph up to the reading line, and the count fell back a paragraph. */
function readParagraph(scroller: HTMLDivElement | null, pin: { current: Pin }) {
  if (scroller && pin.current && Math.abs(scroller.scrollTop - pin.current.top) < 2) {
    return pin.current.no;
  }
  pin.current = null;
  return visibleParagraph(scroller);
}

export function DreamReadingRoom({ trigger, onClose, personTarget, resume }: Props) {
  const router = useRouter();
  const [saved, setSaved] = useState(() => {
    try {
      return readDreamReaderState(localStorage, DREAM_CASES);
    } catch {
      return { ...DREAM_READER_DEFAULTS };
    }
  });
  const firstPosition = useRef(personTarget ? null : resume);
  const { bookmark } = saved;
  const [chapter, setChapter] = useState(firstPosition.current?.chapter ?? bookmark?.caseNo ?? "0");
  const [turnDirection, setTurnDirection] = useState<DreamTurnDirection | null>(null);
  const [paragraph, setParagraph] = useState(
    firstPosition.current?.paragraph ?? bookmark?.paragraph ?? 1,
  );
  // Only the explicit save commits the room's typography edits. Untouched
  // settings and the bookmark marker can follow another tab while we read.
  const [draftSize, setDraftSize] = useState<typeof saved.size>();
  const [draftSpacing, setDraftSpacing] = useState<typeof saved.spacing>();
  const size = draftSize ?? saved.size;
  const spacing = draftSpacing ?? saved.spacing;
  const [paper, setPaper] = useState(false);
  const [status, setStatus] = useState<string | DreamReaderBookmark>("");
  const [referenceOpen, setReferenceOpen] = useState(false);
  useReadingFit("sceneReference", referenceOpen ? chapter : "");
  const referenceTrigger = useRef<HTMLButtonElement>(null);
  const referenceClose = useRef<HTMLButtonElement>(null);
  const referenceOrigin = useRef(0);
  const referenceLanding = useRef<"word" | "quote" | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const chapterHeading = useRef<HTMLHeadingElement>(null);
  const focusNextHeading = useRef(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef<() => void>(() => undefined);
  const firstLanding = useRef(bookmark?.paragraph ?? 1);
  const pinned = useRef<Pin>(null);
  const readingAnchor = useRef<ReadingAnchor>(null);
  const readingViewport = useRef<ReturnType<typeof watchReadingViewport> | null>(null);
  const closing = useRef(false);
  const saveReadingLine = useCallback(() => {
    readingAnchor.current =
      readingViewport.current?.capture() ?? captureReadingAnchor(viewport.current);
  }, []);
  const applySaved = useCallback(
    (next: typeof saved) => {
      if ((draftSize ?? next.size) !== size || (draftSpacing ?? next.spacing) !== spacing) {
        saveReadingLine();
      }
      setStatus((current) =>
        typeof current === "string" ||
        (current.caseNo === next.bookmark?.caseNo && current.paragraph === next.bookmark.paragraph)
          ? current
          : "",
      );
      setSaved(next);
    },
    [draftSize, draftSpacing, size, spacing, saveReadingLine],
  );
  useLayoutEffect(
    () =>
      watchDreamReaderStorage(() => {
        try {
          applySaved(readDreamReaderState(localStorage, DREAM_CASES));
        } catch {
          // Keep the current sheet and its unsaved edits if reading is denied.
        }
      }),
    [applySaved],
  );
  onCloseRef.current = () => {
    const scroller = viewport.current;
    if (personTarget || !scroller) return onClose(null);
    const paragraph = readingViewport.current?.paragraphNow() ?? readParagraph(scroller, pinned);
    onClose(snapshotRoom(scroller, chapter, paragraph));
  };
  const episode = DREAM_CASES.find((item) => item.no === chapter) ?? DREAM_CASES[0];
  const index = DREAM_CASES.indexOf(episode);
  const ciel = DREAM_CHARACTERS.find((character) => character.id === "ciel")!;
  const cielIntroduction = ciel.sections.find((section) => section.title === "概要")!
    .paragraphs![0];
  const closeReference = () => {
    referenceLanding.current = "word";
    setReferenceOpen(false);
  };
  useLayoutEffect(() => {
    if (referenceOpen) referenceClose.current?.focus({ preventScroll: true });
    else if (referenceLanding.current === "word") {
      // Return as soon as the print is removed. A deferred frame could
      // otherwise pull focus and scroll back after a newer paragraph jump.
      referenceLanding.current = null;
      const scroller = viewport.current;
      const target = referenceTrigger.current;
      if (scroller && target) {
        const bounds = target.getBoundingClientRect();
        const space = Math.max(0, scroller.clientHeight - bounds.height);
        const inset = Math.min(8, space / 2);
        const top = Math.max(inset, Math.min(referenceOrigin.current, space - inset));
        scroller.scrollTop += bounds.top - scroller.getBoundingClientRect().top - top;
        target.focus({ preventScroll: true });
      }
    }
    // Opening or removing a portrait changes the paper intentionally.
    // Discard any old end marker or text node from the previous view.
    readingViewport.current?.remember();
  }, [referenceOpen]);

  useEffect(() => {
    if (
      personTarget?.id !== "ciel" ||
      personTarget.paragraphId !== "dream-person-ciel-section-2-paragraph-1"
    )
      return;
    referenceLanding.current = "quote";
    firstLanding.current = 1;
    setTurnDirection(null);
    setChapter("0");
    setReferenceOpen(true);
  }, [personTarget]);

  const cancelQuoteLanding = () => {
    if (referenceLanding.current === "quote") referenceLanding.current = null;
  };
  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    onCloseRef.current();
  }, []);

  useLayoutEffect(() => {
    const modal = dialog.current;
    if (!modal) return;
    const html = document.documentElement;
    const previousFlag = html.dataset.dreamDialogOpen;
    const origin: ReadingOrigin = trigger?.isConnected
      ? {
          top: trigger.getBoundingClientRect().top,
          width: window.innerWidth,
          height: window.innerHeight,
          pathname: window.location.pathname,
        }
      : null;
    // Back closes only the room (owner, 2026-12-12); claimed before the lock.
    const releaseEntry = claimDreamDialogEntry(router, trigger);
    const releaseScroll = acquireViewportScrollLock({ freezeBody: true });
    html.dataset.dreamDialogOpen = "true";
    modal.showModal();
    html.dataset.dreamReadingOpen = "true";
    closeButton.current?.focus({ preventScroll: true });
    let released = false;
    let historyDismissed = false;
    const release = () => {
      if (released) return;
      released = true;
      if (modal.open) modal.close();
      releaseScroll();
      delete html.dataset.dreamReadingOpen;
      if (previousFlag === undefined) delete html.dataset.dreamDialogOpen;
      else html.dataset.dreamDialogOpen = previousFlag;
      if (closing.current && !historyDismissed) restoreReadingOrigin(trigger, origin);
    };
    let followedAnchor = false;
    const dismissForAnchor = () => {
      followedAnchor = true;
      historyDismissed = true;
      close();
      release();
    };
    const onAnchorClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link =
        event.target instanceof Element
          ? event.target.closest<HTMLAnchorElement>('a[href^="#"]')
          : null;
      if (!link || link.getAttribute("href") === "#") return;
      dismissForAnchor();
    };
    modal.addEventListener("click", onAnchorClick);
    window.addEventListener("hashchange", dismissForAnchor);
    const stopHistory = router.history.subscribe(({ action }) => {
      if (!["BACK", "FORWARD", "GO"].includes(action.type)) return;
      historyDismissed = true;
      close();
      release();
    });
    return () => {
      stopHistory();
      release();
      modal.removeEventListener("click", onAnchorClick);
      window.removeEventListener("hashchange", dismissForAnchor);
      if (followedAnchor) releaseEntry("navigation");
      else if (closing.current && !historyDismissed) releaseEntry("retain-focus");
      else releaseEntry();
      if (window.location.pathname === origin?.pathname) {
        if (!historyDismissed && trigger?.isConnected) trigger.focus({ preventScroll: true });
      }
    };
  }, [close, router, trigger]);

  useLayoutEffect(() => {
    const scroller = viewport.current;
    if (!scroller) return;
    const position = firstPosition.current;
    firstPosition.current = null;
    const landing = position?.paragraph ?? firstLanding.current;
    firstLanding.current = 1;
    const target = scroller.querySelector<HTMLElement>(`[data-room-paragraph="${landing}"]`);
    if (position) restoreRoom(scroller, position);
    else if (landing > 1 && target) {
      scroller.scrollTop +=
        target.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 24;
    } else scroller.scrollTop = 0;
    pinned.current = landing > 1 && target ? { no: landing, top: scroller.scrollTop } : null;
    setParagraph(landing);
    if (focusNextHeading.current) {
      focusNextHeading.current = false;
      chapterHeading.current?.focus({ preventScroll: true });
    }
  }, [chapter]);

  // Wait for the material to mount, then snapshot focus and position after
  // our own chapter reset. Never replay a quote over newer reader input.
  useLayoutEffect(() => {
    if (!personTarget || chapter !== "0" || !referenceOpen || referenceLanding.current !== "quote")
      return;
    const focus = document.activeElement;
    const top = viewport.current?.scrollTop ?? 0;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        if (referenceLanding.current !== "quote") return;
        referenceLanding.current = null;
        const scroller = viewport.current;
        if (!scroller || document.activeElement !== focus || scroller.scrollTop !== top) return;
        const paragraph = dialog.current?.querySelector<HTMLElement>("#dream-room-ciel-overview-1");
        if (!paragraph) return;
        scroller.scrollTop +=
          paragraph.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 24;
        paragraph.focus({ preventScroll: true });
        readingViewport.current?.remember();
        referenceOrigin.current = 24;
        const { start, end } = personTarget;
        if (start !== undefined && end !== undefined)
          selectDreamQuoteRange(paragraph, cielIntroduction, start, end);
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [personTarget, chapter, referenceOpen, cielIntroduction]);

  useLayoutEffect(() => {
    const scroller = viewport.current;
    const anchor = readingAnchor.current;
    readingAnchor.current = null;
    if (!scroller || !anchor) return;
    restoreReadingAnchor(scroller, anchor);
    if (pinned.current) pinned.current.top = scroller.scrollTop;
    readingViewport.current?.remember(anchor);
  }, [size, spacing]);

  useEffect(() => {
    const scroller = viewport.current;
    if (!scroller) return;
    const controller = watchReadingViewport(scroller, pinned, setParagraph);
    readingViewport.current = controller;
    return () => {
      controller.dispose();
      if (readingViewport.current === controller) readingViewport.current = null;
    };
  }, [chapter]);

  const select = (no: string) => {
    referenceLanding.current = null;
    setReferenceOpen(false);
    setStatus("");
    if (no === chapter) return;
    const fromIndex = DREAM_CASES.findIndex((item) => item.no === chapter);
    const toIndex = DREAM_CASES.findIndex((item) => item.no === no);
    if (fromIndex >= 0 && toIndex >= 0) {
      setTurnDirection(toIndex > fromIndex ? "next" : "prev");
    }
    setChapter(no);
  };
  const turnPage = (no: string) => {
    focusNextHeading.current = true;
    select(no);
  };
  const jumpToParagraph = (targetNo: number) => {
    referenceLanding.current = null;
    const scroller = viewport.current;
    const target = scroller?.querySelector<HTMLElement>(`[data-room-paragraph="${targetNo}"]`);
    if (scroller && target) {
      scroller.scrollTop +=
        target.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 24;
      target.focus({ preventScroll: true });
      pinned.current = { no: targetNo, top: scroller.scrollTop };
      readingViewport.current?.remember();
    }
    setParagraph(targetNo);
  };
  const save = () => {
    const paragraph =
      readingViewport.current?.paragraphNow() ?? readParagraph(viewport.current, pinned);
    setParagraph(paragraph);
    try {
      const latest = readDreamReaderState(localStorage, DREAM_CASES);
      const size = draftSize ?? latest.size;
      const spacing = draftSpacing ?? latest.spacing;
      localStorage.setItem(
        DREAM_READER_STORAGE_KEY,
        JSON.stringify({ version: 1, size, spacing, bookmark: { caseNo: chapter, paragraph } }),
      );
      applySaved({ size, spacing, bookmark: { caseNo: chapter, paragraph } });
      setDraftSize(undefined);
      setDraftSpacing(undefined);
      window.dispatchEvent(new Event("dream-reader-state-change"));
      setStatus({ caseNo: chapter, paragraph });
    } catch {
      setStatus("このブラウザーでは保存できません。読書室はこのまま利用できます。");
    }
  };

  return (
    <dialog
      ref={dialog}
      className="dream-reading-room"
      data-paper={paper}
      data-size={size}
      data-spacing={spacing}
      data-turn-direction={turnDirection ?? undefined}
      aria-label="ドリームチャプター 読書室"
      onKeyDownCapture={cancelQuoteLanding}
      onPointerDownCapture={cancelQuoteLanding}
      onWheelCapture={cancelQuoteLanding}
      onKeyDown={(event) => {
        if (event.key !== "Tab" || event.ctrlKey || event.metaKey) return;
        const stops = [
          ...event.currentTarget.querySelectorAll<HTMLElement>(
            'button:not(:disabled),select:not(:disabled),summary,a[href],[tabindex="0"]',
          ),
        ].filter(
          (node) =>
            !node.closest("details:not([open]) > :not(summary)") &&
            node.getClientRects().length > 0 &&
            getComputedStyle(node).visibility !== "hidden",
        );
        if (!stops.length) return;
        // WebKit's system keyboard preference can skip buttons after the
        // focusable reading pane. Keep the complete visible control order.
        const active = document.activeElement;
        const current = stops.indexOf(active as HTMLElement);
        let next = (current + (event.shiftKey ? -1 : 1) + stops.length) % stops.length;
        if (current < 0) {
          // Focus rests on a chapter heading or paragraph (a page turn, a
          // paragraph jump): continue from its place, not from the Close button.
          const follows = (node: HTMLElement) =>
            !active || Boolean(active.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING);
          const after = stops.findIndex(follows);
          next = event.shiftKey
            ? (after < 0 ? stops.length : after || stops.length) - 1
            : Math.max(after, 0);
        }
        event.preventDefault();
        stops[next].focus();
      }}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <div className="dream-reading-shell">
        <header className="dream-reading-topbar">
          <div>
            <h2>読書室</h2>
          </div>
          <button ref={closeButton} type="button" onClick={close} aria-label="読書室を閉じる">
            閉じる ×
          </button>
        </header>
        <div className="dream-reading-workspace">
          <aside className="dream-reading-sidebar" aria-label="読書室の章と設定">
            <p className="dream-reading-kicker">章のあらすじ</p>
            <label className="dream-reading-chapter-select">
              章を選ぶ
              <select value={chapter} onChange={(event) => select(event.target.value)}>
                {DREAM_CASES.map((item) => (
                  <option key={item.no} value={item.no}>
                    CASE {item.no}「{item.title}」
                  </option>
                ))}
              </select>
            </label>
            <nav className="dream-reading-chapters" aria-label="読書室の章一覧">
              {DREAM_CASES.map((item) => (
                <button
                  key={item.no}
                  type="button"
                  aria-current={chapter === item.no ? "step" : undefined}
                  onClick={() => select(item.no)}
                >
                  <span>0{item.no}</span>
                  {item.title}
                </button>
              ))}
            </nav>
            <div className="dream-reading-paragraph-jump" role="group" aria-label="段落へ移動">
              <small className="dream-reading-kicker">段落へ移動</small>
              <div className="dream-reading-paragraph-pills">
                {episode.paragraphs.map((_, i) => {
                  const no = i + 1;
                  return (
                    <button
                      key={no}
                      type="button"
                      aria-current={paragraph === no ? "location" : undefined}
                      aria-label={`${no}段落目へ移動`}
                      onClick={() => jumpToParagraph(no)}
                    >
                      {String(no).padStart(2, "0")}
                    </button>
                  );
                })}
              </div>
            </div>
            <details className="dream-reading-options">
              <summary>表示を整える</summary>
              <div>
                <button
                  type="button"
                  aria-pressed={paper}
                  onClick={() => setPaper((value) => !value)}
                >
                  {paper ? "紙色" : "夜色"}
                </button>
                <button
                  type="button"
                  aria-pressed={size === "large"}
                  onClick={() => {
                    saveReadingLine();
                    const next = size === "large" ? "standard" : "large";
                    setDraftSize(next === saved.size ? undefined : next);
                  }}
                >
                  文字を大きく
                </button>
                <button
                  type="button"
                  aria-pressed={spacing === "comfortable"}
                  onClick={() => {
                    saveReadingLine();
                    const next = spacing === "comfortable" ? "standard" : "comfortable";
                    setDraftSpacing(next === saved.spacing ? undefined : next);
                  }}
                >
                  行間を広く
                </button>
              </div>
            </details>
            <p className="dream-reading-disclaimer">
              展開・ネタバレを含みます。CASE 0〜CASE {LATEST_CASE.no}「{LATEST_CASE.motto}」を収録。
            </p>
          </aside>
          <div
            ref={viewport}
            className="dream-reading-scroll"
            tabIndex={0}
            role="region"
            aria-label={`CASE ${chapter}「${episode.title}」の本文`}
          >
            <article
              className="dream-reading-paper"
              key={chapter}
              data-turn-direction={turnDirection ?? undefined}
            >
              <header>
                <p lang="en">CASE 0{chapter}</p>
                <h3 ref={chapterHeading} tabIndex={-1}>
                  {episode.title}
                </h3>
                <span>{episode.lead}</span>
              </header>
              {episode.paragraphs.map((text, i) => (
                <Fragment key={text}>
                  <p
                    key={text}
                    tabIndex={-1}
                    data-room-paragraph={i + 1}
                    data-dream-reading-paragraph
                    data-case-no={chapter}
                    data-paragraph-no={i + 1}
                    data-bookmarked={
                      bookmark?.caseNo === chapter && bookmark?.paragraph === i + 1
                        ? "true"
                        : undefined
                    }
                  >
                    <span className="dream-reading-paragraph-number" aria-hidden="true">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    {chapter === "0" && i === 0 ? (
                      <>
                        {text.slice(0, text.indexOf("シエル"))}
                        <button
                          ref={referenceTrigger}
                          className="dream-scene-word"
                          type="button"
                          aria-expanded={referenceOpen}
                          aria-controls="dream-scene-ciel"
                          aria-label={
                            referenceOpen ? "シエルの人物原画を閉じる" : "シエルの人物原画を開く"
                          }
                          onClick={() => {
                            if (referenceOpen) closeReference();
                            else {
                              const scroller = viewport.current;
                              const trigger = referenceTrigger.current;
                              if (scroller && trigger) {
                                referenceOrigin.current =
                                  trigger.getBoundingClientRect().top -
                                  scroller.getBoundingClientRect().top;
                              }
                              setReferenceOpen(true);
                            }
                          }}
                        >
                          シエル
                        </button>
                        {text.slice(text.indexOf("シエル") + "シエル".length)}
                      </>
                    ) : (
                      text
                    )}
                  </p>
                  {chapter === "0" && i === 0 && referenceOpen ? (
                    <aside
                      id="dream-scene-ciel"
                      className="dream-scene-reference"
                      aria-label="シエルの人物原画"
                      onKeyDown={(event) => {
                        if (event.key === "Escape") {
                          event.preventDefault();
                          event.stopPropagation();
                          closeReference();
                        }
                      }}
                    >
                      <figure>
                        <img
                          src={ciel.portrait}
                          {...dossierImage(ciel.portrait)}
                          alt={ciel.portraitAlt}
                          width={1022}
                          height={1539}
                        />
                        <figcaption>{ciel.name} · 人物原画</figcaption>
                      </figure>
                      <h4>シエル · 概要</h4>
                      <p
                        id="dream-room-ciel-overview-1"
                        tabIndex={-1}
                        data-dream-reading-paragraph
                        data-source-kind="person"
                        data-dream-source-kind="person"
                        data-source-id="ciel"
                        data-dream-source-id="ciel"
                        data-paragraph-id="dream-person-ciel-section-2-paragraph-1"
                      >
                        {cielIntroduction}
                      </p>
                      <button ref={referenceClose} type="button" onClick={closeReference}>
                        原画を閉じて本文に戻る
                      </button>
                    </aside>
                  ) : null}
                </Fragment>
              ))}
              <footer>
                <span aria-hidden="true">◇</span>
                {index === DREAM_CASES.length - 1 ? (
                  <p>公開されているあらすじはここまでです。</p>
                ) : null}
                <div>
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => turnPage(DREAM_CASES[index - 1].no)}
                  >
                    ← 前の章
                  </button>
                  <button
                    type="button"
                    disabled={index === DREAM_CASES.length - 1}
                    onClick={() => turnPage(DREAM_CASES[index + 1].no)}
                  >
                    次の章 →
                  </button>
                </div>
              </footer>
            </article>
          </div>
        </div>
        <footer className="dream-reading-bottom">
          <div>
            <span className="dream-reading-position-text">
              CASE {chapter} · {paragraph} / {episode.paragraphs.length} 段落
            </span>
            <label className="dream-reading-position-select">
              <span>CASE {chapter}</span>
              <select
                aria-label="今読んでいる段落・段落へ移動"
                value={paragraph}
                onChange={(event) => jumpToParagraph(Number(event.target.value))}
              >
                {episode.paragraphs.map((_, i) => (
                  <option key={i + 1} value={i + 1}>
                    {i + 1} / {episode.paragraphs.length} 段落
                  </option>
                ))}
              </select>
            </label>
            <progress
              max={episode.paragraphs.length}
              value={paragraph}
              aria-label="今読んでいる段落"
            />
          </div>
          <button type="button" onClick={save}>
            しおりを保存
          </button>
          <p role="status">
            {typeof status === "string"
              ? status
              : `CASE ${status.caseNo}・${status.paragraph}段落目にしおりを保存しました。`}
          </p>
        </footer>
      </div>
    </dialog>
  );
}
