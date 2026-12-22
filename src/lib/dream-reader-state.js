import { parseDreamReaderHash } from "./dream-reader-hash.js";
export { parseDreamReaderHash };

export const DREAM_READER_STORAGE_KEY = "deception-world:dream-reader:v1";
export const DREAM_READER_DEFAULTS = { size: "standard", spacing: "standard", bookmark: null };

export function validateDreamReaderState(value, cases) {
  if (!value || value.version !== 1) return { ...DREAM_READER_DEFAULTS };
  const chapter = cases.find((episode) => episode.no === value.bookmark?.caseNo);
  const paragraph = value.bookmark?.paragraph;
  return {
    size: value.size === "large" ? "large" : "standard",
    spacing: value.spacing === "comfortable" ? "comfortable" : "standard",
    bookmark:
      chapter &&
      Number.isInteger(paragraph) &&
      paragraph > 0 &&
      paragraph <= chapter.paragraphs.length
        ? { caseNo: chapter.no, paragraph }
        : null,
  };
}

/** A denied read must abort a write. Malformed JSON, in contrast, can be
 * replaced on the next deliberate edit. Never repair storage just by reading. */
function readDreamReaderRecord(storage) {
  const raw = storage.getItem(DREAM_READER_STORAGE_KEY);
  if (raw === null) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function readDreamReaderState(storage, cases) {
  return validateDreamReaderState(readDreamReaderRecord(storage), cases);
}

export function watchDreamReaderStorage(refresh, environment = window) {
  const onStorage = (event) => {
    if (event.key !== DREAM_READER_STORAGE_KEY && event.key !== null) return;
    try {
      if (!event.storageArea || event.storageArea !== environment.localStorage) return;
    } catch {
      return;
    }
    refresh();
  };
  const onPageShow = (event) => {
    if (event.persisted) refresh();
  };
  environment.addEventListener("storage", onStorage);
  environment.addEventListener("pageshow", onPageShow);
  return () => {
    environment.removeEventListener("storage", onStorage);
    environment.removeEventListener("pageshow", onPageShow);
  };
}

/** The floating control yields only while an open synopsis paragraph is
 * actually visible below the act bar on a small screen. No scroll polling. */
export function mountDreamReadingVisibility(root, environment = window) {
  const document = root?.ownerDocument;
  const html = document?.documentElement;
  if (!html) return () => {};
  const flag = "data-dream-reading-active";
  html.removeAttribute(flag);
  if (typeof environment.IntersectionObserver !== "function")
    return () => html.removeAttribute(flag);
  const media = environment.matchMedia?.("(max-width: 760px)");
  const small = () => (media ? media.matches : environment.innerWidth <= 760);
  const intersections = new Map();
  let observer = null;
  let disposed = false;
  let pageActive = true;
  let observedTop = -1;
  let generation = 0;
  const clear = () => html.removeAttribute(flag);
  const sync = () => {
    const visible =
      !disposed &&
      pageActive &&
      !document.hidden &&
      small() &&
      [...intersections].some(
        ([paragraph, intersects]) =>
          intersects && root.contains(paragraph) && paragraph.closest(".dream-story-case")?.open,
      );
    if (visible) {
      if (html.getAttribute(flag) !== "true") html.setAttribute(flag, "true");
    } else clear();
  };
  const disconnect = () => {
    generation += 1;
    observer?.disconnect();
    observer = null;
    intersections.clear();
    clear();
  };
  const nav = document.querySelector(".dream-chapter-nav");
  const refresh = (force = false) => {
    if (disposed) return;
    if (!pageActive || document.hidden || !small()) return disconnect();
    const top = Math.ceil(Math.max(0, nav?.getBoundingClientRect().bottom || 0));
    if (top >= environment.innerHeight) return disconnect();
    if (!force && observer && top === observedTop) return sync();
    disconnect();
    observedTop = top;
    const token = generation;
    observer = new environment.IntersectionObserver(
      (entries) => {
        if (disposed || token !== generation) return;
        for (const entry of entries)
          intersections.set(
            entry.target,
            entry.isIntersecting &&
              entry.intersectionRect.width > 0 &&
              entry.intersectionRect.height > 0,
          );
        sync();
      },
      { rootMargin: `-${top}px 0px 0px 0px`, threshold: 0 },
    );
    for (const paragraph of root.querySelectorAll("[data-dream-reading-paragraph]"))
      observer.observe(paragraph);
  };
  const onToggle = (event) => {
    if (event.target.matches?.(".dream-story-case")) refresh(true);
  };
  const onResize = () => refresh();
  const onVisibility = () => refresh(true);
  const onHide = () => {
    pageActive = false;
    disconnect();
  };
  const onShow = () => {
    pageActive = true;
    refresh(true);
  };
  const resizeObserver =
    typeof environment.ResizeObserver === "function"
      ? new environment.ResizeObserver(onResize)
      : null;
  if (nav) resizeObserver?.observe(nav);
  root.addEventListener("toggle", onToggle, true);
  document.addEventListener("visibilitychange", onVisibility);
  environment.addEventListener("resize", onResize);
  environment.addEventListener("pagehide", onHide);
  environment.addEventListener("pageshow", onShow);
  environment.visualViewport?.addEventListener("resize", onResize);
  media?.addEventListener?.("change", onVisibility);
  refresh();
  return () => {
    disposed = true;
    disconnect();
    resizeObserver?.disconnect();
    root.removeEventListener("toggle", onToggle, true);
    document.removeEventListener("visibilitychange", onVisibility);
    environment.removeEventListener("resize", onResize);
    environment.removeEventListener("pagehide", onHide);
    environment.removeEventListener("pageshow", onShow);
    environment.visualViewport?.removeEventListener("resize", onResize);
    media?.removeEventListener?.("change", onVisibility);
  };
}

/** Only a reader's deliberate scroll/open action may update the bookmark.
 * Fragment arrivals and resume jumps never write a position or alter history. */
export function mountDreamReader(root, cases, onChange, environment = window) {
  let state = { ...DREAM_READER_DEFAULTS };
  let available = true;
  let disposed = false;
  // The router can change a fragment without a native hashchange event.
  // Only a gesture at the current address authorises a bookmark write.
  const address = () => environment.location?.href ?? environment.location?.hash ?? "";
  let readingAt = null;
  let timer = 0;
  let unsaved = null;
  const reverted = new Set();
  let removed = null;
  let localCapture = false;
  const samePosition = (a, b) => a?.caseNo === b?.caseNo && a?.paragraph === b?.paragraph;
  // Only the bookmark the reader actually saw may be removed. A newer
  // position in another tab cancels the removal, even before its event arrives.
  const readLatest = (storage, undo) => {
    const record = readDreamReaderRecord(storage);
    const latest = validateDreamReaderState(record, cases);
    // Undo on an empty store still needs a real write or an explicit v1
    // value to dismiss the warning, but yields to another tab's first choice.
    if (record === undefined && undo) reverted.add(undo);
    if (unsaved) {
      for (const key of Object.keys(unsaved)) {
        if (record?.version !== 1 || record[key] !== latest[key]) continue;
        if (record[key] === unsaved[key] || reverted.has(key)) delete unsaved[key];
      }
      if (!Object.keys(unsaved).length) unsaved = null;
    }
    if (removed && samePosition(removed, latest.bookmark)) latest.bookmark = null;
    else removed = null;
    return latest;
  };
  const publish = () => onChange({ ...state, available });
  const oldSize = root?.getAttribute("data-dream-reader-size");
  const oldSpacing = root?.getAttribute("data-dream-reader-spacing");
  const apply = () => {
    if (root && root.getAttribute("data-dream-reader-size") !== state.size)
      root.setAttribute("data-dream-reader-size", state.size);
    if (root && root.getAttribute("data-dream-reader-spacing") !== state.spacing)
      root.setAttribute("data-dream-reader-spacing", state.spacing);
  };
  const persist = (edit) => {
    // A queued tab update may already confirm even the current choice.
    // Only typography can be retried, never a failed position capture.
    let undo;
    if (edit.size || edit.spacing) {
      const key = edit.size ? "size" : "spacing";
      if (edit[key] === "standard" && unsaved?.[key] && unsaved[key] !== "standard") undo = key;
      reverted.delete(key);
      unsaved = { ...unsaved, ...edit };
    }
    try {
      const storage = environment.localStorage;
      const latest = readLatest(storage, undo);
      const next = { ...latest, ...unsaved, ...edit };
      if (removed || unsaved || edit.bookmark) {
        storage.setItem(DREAM_READER_STORAGE_KEY, JSON.stringify({ version: 1, ...next }));
        localCapture = false;
      } else if (localCapture) {
        // A redundant setting click cannot confirm the on-screen position.
        // Keep it for display only, outside the record passed to setItem.
        next.bookmark = state.bookmark;
      }
      state = next;
      removed = null;
      unsaved = null;
      available = !localCapture;
    } catch {
      pause();
      state = { ...state, ...edit };
      if (edit.bookmark) localCapture = true;
      if (removed) state.bookmark = null;
      available = false;
    }
    apply();
    publish();
  };
  const pause = () => {
    readingAt = null;
    environment.clearTimeout(timer);
    timer = 0;
  };
  const modalOpen = () =>
    root?.ownerDocument.documentElement?.getAttribute?.("data-dream-dialog-open") === "true";
  const readingArea = () => {
    const nav = root.ownerDocument.querySelector(".dream-chapter-nav");
    const top = Math.max(0, nav?.getBoundingClientRect().bottom || 0) + 20;
    const bottom = environment.innerHeight;
    return { top, bottom, line: top + (bottom - top) * 0.35 };
  };
  // A different tab can change the synopsis typography while this tab
  // stays on a paragraph. Preserve that paragraph at the bookmark line,
  // even if its short lines rewrap. Never move a dialog or a route landing.
  const keepParagraph = () => {
    if (!root || !environment.scrollBy || modalOpen() ||
        root.ownerDocument.documentElement?.matches?.("[data-loading], [data-route-scroll-settling]"))
      return;
    const { top, bottom, line } = readingArea();
    if (bottom <= top + 44) return;
    for (const paragraph of root.querySelectorAll("[data-dream-reading-paragraph]")) {
      if (!paragraph.closest(".dream-story-case")?.open) continue;
      const box = paragraph.getBoundingClientRect();
      if (box.top > line || box.bottom <= line) continue;
      const fraction = (line - box.top) / (box.bottom - box.top);
      return () => {
        const after = paragraph.getBoundingClientRect();
        const delta = after.top + fraction * (after.bottom - after.top) - line;
        if (after.bottom > after.top && Math.abs(delta) >= 1)
          environment.scrollBy({ top: delta, behavior: "instant" });
      };
    }
  };
  const capture = () => {
    timer = 0;
    if (readingAt === null || disposed || !root || root.ownerDocument.hidden) return;
    if (readingAt !== address() || modalOpen()) return pause();
    const { top, bottom, line } = readingArea();
    if (bottom <= top + 44) return;
    let candidate = null;
    let distance = Infinity;
    for (const paragraph of root.querySelectorAll("[data-dream-reading-paragraph]")) {
      const fold = paragraph.closest(".dream-story-case");
      if (!fold?.open) continue;
      const rect = paragraph.getBoundingClientRect();
      if (rect.bottom <= top || rect.top >= bottom) continue;
      const position = parseDreamReaderHash(`#${paragraph.id}`);
      if (!position || fold.dataset.caseNo !== position.caseNo) continue;
      const checked = validateDreamReaderState({ version: 1, bookmark: position }, cases).bookmark;
      if (!checked) continue;
      const gap = rect.top <= line && rect.bottom >= line ? 0 : Math.abs(rect.top - line);
      if (gap < distance) {
        candidate = checked;
        distance = gap;
      }
    }
    if (!candidate || (available && samePosition(state.bookmark, candidate))) return;
    removed = null;
    persist({ bookmark: candidate });
  };
  const queueCapture = () => {
    environment.clearTimeout(timer);
    if (readingAt !== null && !disposed) timer = environment.setTimeout(capture, 800);
  };
  const onIntent = (event) => {
    if (modalOpen() || event.target?.closest?.("dialog[open]")) {
      pause();
      return;
    }
    if (event.isTrusted === false) return;
    if (event.type === "keydown") {
      if (!/^(ArrowDown|ArrowUp|PageDown|PageUp|Home|End| )$/.test(event.key)) return;
      if (event.target?.closest?.("button,input,textarea,select,[contenteditable]")) return;
    }
    readingAt = address();
    queueCapture();
  };
  const onClick = (event) => {
    // A pointer-only visit can close without wheel/key intent. Cancel the
    // page's previous reading intent before the room restores its scroll.
    if (
      event.target?.closest?.("dialog[open]") ||
      (modalOpen() && event.target?.closest?.(".dream-reading-room"))
    ) {
      pause();
      return;
    }
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey
    )
      return;
    const link = event.target.closest?.('a[href^="#"]');
    if (link && (!link.target || link.target === "_self") && !link.hasAttribute("download")) {
      pause();
      return;
    }
    if (event.target.closest?.(".dream-story-case > summary") && event.isTrusted !== false) {
      readingAt = address();
      queueCapture();
    }
  };
  // Native dialog cancellation can occur without any keyboard or pointer event.
  const onRoomCancel = (event) => {
    if (modalOpen() && event.target?.matches?.(".dream-reading-room")) pause();
  };
  const onVisibility = () => {
    if (root?.ownerDocument.hidden) pause();
  };
  // Refresh without letting a layout change trigger a pending scroll capture.
  let initialized = false;
  const refresh = () => {
    if (disposed) return;
    pause();
    const previous = state;
    try {
      const latest = readLatest(environment.localStorage);
      state = { ...latest, ...unsaved };
      localCapture = false;
      available = unsaved === null && removed === null;
    } catch {
      available = false;
    }
    const changed = previous.size !== state.size || previous.spacing !== state.spacing;
    const restore = initialized && changed ? keepParagraph() : undefined;
    apply();
    restore?.();
    initialized = true;
    publish();
  };
  const onRoomSave = () => {
    removed = null;
    refresh();
  };
  refresh();
  const eventTarget = root?.ownerDocument;
  const releaseReadingVisibility = mountDreamReadingVisibility(root, environment);
  const releaseStorage = root && watchDreamReaderStorage(refresh, environment);
  if (root) {
    eventTarget.addEventListener("click", onClick, true);
    eventTarget.addEventListener("cancel", onRoomCancel, true);
    eventTarget.addEventListener("keydown", onIntent, true);
    environment.addEventListener("wheel", onIntent, { passive: true });
    environment.addEventListener("touchmove", onIntent, { passive: true });
    environment.addEventListener("scroll", queueCapture, { passive: true });
    environment.addEventListener("hashchange", pause);
    environment.addEventListener("popstate", pause);
    environment.addEventListener("pagehide", pause);
    environment.addEventListener("dream-reader-state-change", onRoomSave);
    eventTarget.addEventListener("visibilitychange", onVisibility);
  }
  return {
    setSize(size) {
      if (disposed || !["standard", "large"].includes(size)) return;
      pause();
      persist({ size });
    },
    setSpacing(spacing) {
      if (disposed || !["standard", "comfortable"].includes(spacing)) return;
      pause();
      persist({ spacing });
    },
    clearBookmark() {
      if (disposed || !state.bookmark) return;
      pause();
      localCapture = false;
      removed = state.bookmark;
      persist({});
    },
    dispose() {
      disposed = true;
      pause();
      releaseStorage?.();
      releaseReadingVisibility();
      if (!root) return;
      eventTarget.removeEventListener("click", onClick, true);
      eventTarget.removeEventListener("cancel", onRoomCancel, true);
      eventTarget.removeEventListener("keydown", onIntent, true);
      environment.removeEventListener("wheel", onIntent);
      environment.removeEventListener("touchmove", onIntent);
      environment.removeEventListener("scroll", queueCapture);
      environment.removeEventListener("hashchange", pause);
      environment.removeEventListener("popstate", pause);
      environment.removeEventListener("pagehide", pause);
      environment.removeEventListener("dream-reader-state-change", onRoomSave);
      eventTarget.removeEventListener("visibilitychange", onVisibility);
      for (const [name, value] of [
        ["data-dream-reader-size", oldSize],
        ["data-dream-reader-spacing", oldSpacing],
      ]) {
        if (value === null) root.removeAttribute(name);
        else root.setAttribute(name, value);
      }
    },
  };
}
