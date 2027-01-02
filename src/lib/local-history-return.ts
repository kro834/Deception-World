// AppGuards gives native fragment entries the same stable keys as routed entries.
// Keep this data for the lifetime of the document so a reload starts fresh.
type LocalReturn = { value: string };
const sources = new Map<string, LocalReturn & { href: string }>();
type ChapterReturn = {
  sourceKey: string;
  destination: string;
  controlIndex: number;
  linkTop: number;
  scrollTop: number;
};
const chapterReturns = new Map<string, ChapterReturn>();

export function rememberLocalHistoryReturn(entry: LocalReturn, environment = window) {
  const key = environment.history.state?.__TSR_key;
  if (typeof key === "string") sources.set(key, { href: environment.location.href, ...entry });
}

export function readLocalHistoryReturn(environment: Window | undefined = globalThis.window) {
  if (!environment) return null;
  const entry = sources.get(environment.history.state?.__TSR_key);
  return entry?.href === environment.location.href ? entry : null;
}

/** Retire the selection of one history entry (by its router key) unless it
 * still belongs to where the reader is going. A ticket kept after leaving by
 * any other way would be applied to a later, unrelated return. */
export function retireLocalHistoryReturn(key: unknown, keep?: (value: string) => boolean) {
  if (typeof key !== "string") return;
  const entry = sources.get(key);
  if (entry && !keep?.(entry.value)) sources.delete(key);
}

export function mountChapterHistoryReturn(
  index: HTMLElement | null,
  bar: HTMLElement | null,
  environment = window,
  chapterLinks = 'a[href^="#"]',
) {
  if (!index) return;
  const indexLinks = [...index.querySelectorAll<HTMLAnchorElement>(chapterLinks)];
  const barLinks = [...(bar?.querySelectorAll<HTMLAnchorElement>('a[href^="#"]') ?? [])];
  const links = [...indexLinks, ...barLinks];
  // Extreme hides its inner nav on phones, but the header still covers the index.
  const header = bar ? bar.closest("header") : index.closest(".site-shell")?.querySelector(".topbar");
  const currentKey = (): string | undefined => environment.history.state?.__TSR_key;
  let previousKey = currentKey();
  let previousHref = environment.location.href;
  let pendingChapter: ChapterReturn | null = null;
  let frame = 0;
  let revision = 0;
  const cancelFocus = () => {
    revision++;
    if (frame) environment.cancelAnimationFrame(frame);
    frame = 0;
  };

  const revealIndexLink = (link: HTMLAnchorElement, savedTop: number) => {
    const rect = link.getBoundingClientRect();
    const viewport = environment.visualViewport;
    const top = viewport?.offsetTop ?? 0;
    const bottom = top + (viewport?.height ?? environment.innerHeight);
    // In iPhone landscape, going back up the page can bring the header
    // back after this frame. Reserve its resting height throughout the slide.
    const barRect = header?.getBoundingClientRect();
    const start = Math.max(
      top,
      barRect?.bottom ?? 0,
      header?.hasAttribute("data-phone-landscape-header") ? (barRect?.height ?? 0) : 0,
    );
    if (bottom <= start || rect.height <= 0) return;
    // A zoomed link may be taller than the reading area. In that case any
    // placement covering the whole area already shows as much as possible.
    const end = bottom - rect.height;
    const min = Math.min(start, end);
    const max = Math.max(start, end);
    if (rect.top >= min - 1 && rect.top <= max + 1) return;
    const target = Math.max(min, Math.min(savedTop, max));
    environment.scrollBy({ top: rect.top - target, behavior: "instant" });
  };

  const remember = (event: MouseEvent) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const target = (event.target as Element | null)?.closest?.("a");
    const controlIndex = links.findIndex((entry) => entry === target);
    const link = links[controlIndex];
    if (!link) return;
    const hash = link.getAttribute("href");
    const sourceKey = currentKey();
    if (sourceKey && hash && hash !== environment.location.hash) {
      previousKey = sourceKey;
      previousHref = environment.location.href;
      pendingChapter = {
        sourceKey,
        destination: link.href,
        controlIndex,
        linkTop: barLinks.includes(link) ? 0 : link.getBoundingClientRect().top,
        scrollTop: environment.scrollY,
      };
    }
  };

  const restore = () => {
    const { hash, href: location } = environment.location;
    const key = currentKey();
    if (key === previousKey && location === previousHref) return;
    const source = previousKey ? chapterReturns.get(previousKey) : undefined;
    previousKey = key;
    previousHref = location;
    cancelFocus();
    if (pendingChapter && location === pendingChapter.destination) {
      // A native fragment acquires a router key on arrival. Also observe
      // hashchange in case the key was still missing at popstate.
      if (key) {
        chapterReturns.set(key, pendingChapter);
        pendingChapter = null;
      }
    } else pendingChapter = null;
    const link = source && source.sourceKey === key ? links[source.controlIndex] : undefined;
    if (!link && !links.some((entry) => entry.getAttribute("href") === hash)) return;
    // Let the browser finish traversal before resetting the sequential Tab position.
    frame = environment.requestAnimationFrame(() => {
      frame = 0;
      if (environment.location.href !== location || currentKey() !== key) return;
      if (link && source) {
        const fixed = barLinks.includes(link);
        if (fixed) {
          // The fixed bar stays visible even when WebKit leaves the reader
          // in the chapter they just left.
          if (Math.abs(environment.scrollY - source.scrollTop) > 4) {
            environment.scrollTo({ top: source.scrollTop, behavior: "instant" });
          }
        } else revealIndexLink(link, source.linkTop);
        link.focus({ preventScroll: true });
        // Focus itself fires focusin. Only a later interruption invalidates
        // this one recheck after pending fonts have settled the index layout.
        const fonts = index.ownerDocument.fonts;
        if (!fixed && fonts?.status === "loading") {
          const focusedRevision = revision;
          void fonts.ready.then(() => {
            if (focusedRevision !== revision || index.ownerDocument.activeElement !== link) return;
            if (environment.location.href !== location || currentKey() !== key) return;
            revealIndexLink(link, source.linkTop);
          });
        }
      } else if (indexLinks.some((entry) => entry === index.ownerDocument.activeElement)) {
        // Chrome can carry the focused index link forward into a distant chapter.
        index.ownerDocument.getElementById(hash.slice(1))?.focus({ preventScroll: true });
      }
    });
  };

  // A restored document can resume the queued frame at exactly the same URL
  // and key. An ongoing touch can likewise outlive the Back gesture.
  const interruptions = ["keydown", "pointerdown", "touchmove", "wheel", "focusin", "pagehide"] as const;
  index.addEventListener("click", remember);
  bar?.addEventListener("click", remember);
  environment.addEventListener("popstate", restore);
  environment.addEventListener("hashchange", restore);
  for (const type of interruptions)
    environment.addEventListener(type, cancelFocus, { capture: true, passive: true });
  return () => {
    index.removeEventListener("click", remember);
    bar?.removeEventListener("click", remember);
    environment.removeEventListener("popstate", restore);
    environment.removeEventListener("hashchange", restore);
    for (const type of interruptions) environment.removeEventListener(type, cancelFocus, true);
    cancelFocus();
  };
}
