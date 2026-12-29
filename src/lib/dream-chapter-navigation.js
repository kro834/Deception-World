import { parseDreamReaderHash } from "./dream-reader-hash.js";
import { preserveInitialHashScroll } from "./route-initial-hash-scroll.js";

function decodeFragment(hash) {
  try {
    return decodeURIComponent(hash);
  } catch {
    return "";
  }
}

// A 90% opening scale can put the last paragraph or chronicle entry a
// screen away from the browser's fragment position. Only settle the sheet
// containing a precise destination. Manual chapter openings keep the spring.
function settleReadingPaper(paper) {
  for (const animation of paper?.getAnimations?.() ?? []) {
    if (animation.animationName !== "ring-expand-child" && animation.animationName !== "dream-case-open")
      continue;
    if (animation.playState === "finished") continue;
    try {
      animation.finish();
    } catch {
      // An interrupted animation may no longer have a finite end time.
    }
  }
}

/** Open a chapter before native fragment scrolling measures its position. */
export function mountDreamChapterNavigation(root, onChange, environment = window, router) {
  if (!root) return () => {};
  let focusFrame = 0;
  let readingFrameKey;
  let focusHash = "";
  let focusTarget = null;
  let syncedHash = null;
  let landingTarget = null;
  let returningLink = null;
  let chosenEvent;
  const backLinks = [];
  const forwardLinks = [];
  // Reciprocal links can produce A → B → A with two different history entries for A.
  const entryKey = () =>
    environment.navigation?.currentEntry?.key ?? environment.history?.state?.__TSR_key;
  const navBottom = () =>
    Math.max(0, root.querySelector(".dream-chapter-nav")?.getBoundingClientRect().bottom ?? 0);
  // Hover and press lift the button. The pagination row stays in the text flow.
  const openerTop = (link, rect, pointerChapter) =>
    pointerChapter ? link.closest(".dream-reader-pagination")?.getBoundingClientRect().top ?? rect.top : rect.top;
  let historyKey = entryKey();
  const cancelFocus = () => {
    readingFrameKey = undefined;
    if (focusFrame) environment.cancelAnimationFrame(focusFrame);
    focusFrame = 0;
    landingTarget = null;
    returningLink = null;
    focusHash = "";
    focusTarget = null;
  };
  const scheduleFocus = () => {
    readingFrameKey = undefined;
    if (focusFrame) environment.cancelAnimationFrame(focusFrame);
    focusFrame = environment.requestAnimationFrame(() => {
      focusFrame = 0;
      if (returningLink) {
        const { link, to, departureTop, pointerChapter, keyboardChapter } = returningLink;
        if (
          environment.location.hash !== focusHash ||
          !root.contains(link) ||
          link.getAttribute("href") !== to
        ) {
          cancelFocus();
          return;
        }
        const rect = link.getBoundingClientRect();
        // Keep the whole link and its 2px outline with 3px offset clear of the sticky bar.
        const minTop = navBottom() + 5;
        const bottom = environment.innerHeight - 5;
        const shift = departureTop === null ? 0 : openerTop(link, rect, pointerChapter) - departureTop;
        const moved = (pointerChapter || keyboardChapter) && Math.abs(shift) > 1;
        if (!moved && rect.top >= minTop && rect.bottom <= bottom) {
          landingTarget = null;
        } else if (departureTop !== null && rect.height > 0) {
          // WebKit can retain the destination's scroll offset on same-page Back.
          const top = Math.max(minTop, Math.min(rect.top - shift, bottom - rect.height));
          environment.scrollBy({ top: rect.top - top, behavior: "instant" });
          landingTarget = null;
        }
      }
      if (landingTarget) {
        // Cold links and traversal may have been measured while the case was folded.
        const target = landingTarget;
        landingTarget = null;
        if (environment.location.hash !== focusHash || target.closest("details")?.open === false)
          return;
        target.scrollIntoView({ block: "start", behavior: "instant" });
      }
      focusTarget?.focus({ preventScroll: true });
    });
  };
  const readTarget = (hash) => {
    const fragment = decodeFragment(hash);
    const match = /^#dream-(?:case|case-note|chronicle-case)-([0-6])$/.exec(fragment);
    const paragraph = parseDreamReaderHash(fragment);
    const event = /^#dream-chronicle-event-([1-9]\d*)$/.test(fragment);
    if (!match && !paragraph && !event && fragment !== "#dream-chapter-index") return null;
    // Only the validated fragment shapes above can reach this selector.
    // A hidden streamed copy can precede the live chapter during hydration.
    const target = root.querySelector(fragment);
    if (!target) return null;
    if (
      paragraph &&
      (!target.matches("[data-dream-reading-paragraph]") ||
        target.closest(".dream-story-case")?.dataset.caseNo !== paragraph.caseNo)
    )
      return null;
    const eventCase =
      event && target.matches(".dream-chronicle-item")
        ? /^dream-chronicle-case-([0-6])$/.exec(target.closest("details")?.id || "")?.[1]
        : null;
    if (event && !eventCase) return null;
    return {
      target, paragraph, event,
      chronicle: fragment.startsWith("#dream-chronicle-"),
      no: match?.[1] ?? paragraph?.caseNo ?? eventCase ?? null,
    };
  };
  const sync = (hash = environment.location.hash, openTarget = true) => {
    if (openTarget) syncedHash = hash;
    const location = readTarget(hash);
    if (location && openTarget) {
      const fold = location.target.closest("details");
      if (fold && root.contains(fold)) {
        fold.open = true;
        // Also runs for a second search for the same URL after manual close,
        // where the hash-dependent layout effect does not run again.
        if (location.paragraph) settleReadingPaper(location.target.closest(".dream-story-case-body"));
        else if (location.event) settleReadingPaper(location.target.closest(".dream-chronicle-list"));
      }
    }
    onChange(
      {
        current: location?.no ?? null,
        open: [...root.querySelectorAll(".dream-story-case[open]")].map(
          (fold) => fold.dataset.caseNo,
        ),
      },
      Boolean(openTarget && location?.no != null),
    );
    return location;
  };
  const focusLocation = (location, hash, align = false) => {
    focusHash = hash;
    focusTarget = location.target.matches("details")
      ? location.target.querySelector("summary")
      : location.target;
    if (align) landingTarget = location.target;
    scheduleFocus();
  };
  const restoreChronicle = (location, hash, initial = false) => {
    if (!location?.chronicle) return;
    // The server-rendered chronicle may already be readable. Use the
    // router's original-entry decision only during this initial mount.
    if (initial && preserveInitialHashScroll(environment)) return;
    focusLocation(location, hash, true);
  };
  const onClick = (event) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    const link = event.target.closest?.('a[href^="#"]');
    chosenEvent = link ? undefined : event.target.closest?.(".dream-chronicle-item")?.id;
    if (
      !link ||
      !root.contains(link) ||
      link.hasAttribute("download") ||
      (link.target && link.target !== "_self")
    )
      return;
    cancelFocus();
    const hash = link.getAttribute("href");
    const leavesFragment = environment.location.hash !== hash;
    const entry = leavesFragment && link.closest(".dream-record-explorer, .dream-chronicle-entry");
    const crossLink = leavesFragment && link.closest(
      ".dream-reader-backlinks, .dream-reader-related, .dream-chapter-companion",
    );
    // All chapter links need their departure position. Only keyboard
    // activation moves focus to the chapter and back to the opener.
    const chapterLink = leavesFragment && !entry && !crossLink && Boolean(link.closest(
      ".dream-reader-index, .dream-reader-pagination, .dream-chrono-bridge-primary, .dream-chapter-stage-enter",
    ));
    const opener = entry || crossLink || chapterLink;
    const pointerChapter = chapterLink && event.detail !== 0;
    const departureRect = opener ? link.getBoundingClientRect() : null;
    const departureTop =
      departureRect && departureRect.bottom > 0 && departureRect.top < environment.innerHeight
        ? openerTop(link, departureRect, pointerChapter)
        : null;
    const location = sync(hash);
    if (leavesFragment) {
      backLinks.push({
        from: environment.location.hash,
        fromKey: entryKey(),
        to: hash,
        toKey: undefined,
        link: location && opener ? link : null,
        align: Boolean(entry),
        keyboardChapter: chapterLink && event.detail === 0,
        pointerChapter,
        departureTop,
      });
      forwardLinks.length = 0;
    }
    if (location && (event.detail === 0 || location.chronicle))
      focusLocation(location, hash);
  };
  // A dialog copies the current URL. It is not a new reading destination:
  // keep the underlying key and the reader's choice of expanded chapters.
  const dialogEntry = (state) => typeof state?.dreamDialogEntry === "string";
  const onHistory = () => {
    if (dialogEntry(environment.history?.state)) return;
    const { hash } = environment.location;
    const key = entryKey();
    const previousKey = historyKey;
    if (key) historyKey = key;
    // A fragment emits popstate and then an asynchronous hashchange. The
    // second event must not reopen a fold the reader has already closed.
    const previousHash = syncedHash;
    const changed = hash !== previousHash;
    const keyChanged = Boolean(key && previousKey && key !== previousKey);
    const previousLink = backLinks.at(-1);
    const followedLink =
      keyChanged && !changed && previousLink?.to === hash &&
      !previousLink.toKey && previousLink.fromKey === previousKey;
    if (followedLink) previousLink.toKey = key;
    const traversedEntry = keyChanged && !followedLink;
    // The router may already have queued this entry's correction by the
    // time our native popstate listener runs. Keep processing native links.
    if (hash !== focusHash || (traversedEntry && key !== readingFrameKey)) cancelFocus();
    const location = sync(hash, changed || traversedEntry);
    if (changed || traversedEntry) {
      // Jumping over entries through the browser's history menu can leave
      // the hash unchanged. Match the actual entry before moving either stack.
      const backIndex = key
        ? backLinks.findLastIndex((step) => step.fromKey === key && step.from === hash)
        : -1;
      const forwardIndex = key
        ? forwardLinks.findLastIndex((step) => step.toKey === key && step.to === hash)
        : -1;
      const nextLink = forwardLinks.at(-1);
      const adjacentBack =
        changed && previousLink?.to === previousHash &&
        previousLink.from === hash && (!previousLink.fromKey || previousLink.fromKey === key);
      const adjacentForward =
        changed && nextLink?.from === previousHash && nextLink.to === hash &&
        (!nextLink.toKey || nextLink.toKey === key);
      if (backIndex >= 0 || adjacentBack) {
        const steps = backLinks.splice(backIndex >= 0 ? backIndex : -1);
        const back = steps[0];
        forwardLinks.push(...steps.reverse());
        if (back.link) {
          // The browser restores the reading position. A filtered or replaced
          // link must not redirect this entry to a distant chronicle heading.
          returningLink = back;
          focusHash = hash;
          focusTarget = back.pointerChapter ? null : back.link;
          landingTarget = back.align ? back.link : null;
          scheduleFocus();
          return;
        }
      } else if (forwardIndex >= 0 || adjacentForward) {
        const steps = forwardLinks.splice(forwardIndex >= 0 ? forwardIndex : -1);
        const forward = steps[0];
        backLinks.push(...steps.reverse());
        if (forward.place || forward.pointerChapter) {
          if (forward.place) restorePlace(forward.place, forward.keyboardChapter);
          return;
        }
        if (forward.link && location) {
          focusLocation(location, hash, forward.keyboardChapter || location.chronicle);
          return;
        }
      } else {
        // A fragment entered outside these clicks starts a new traversal chain.
        backLinks.length = 0;
        forwardLinks.length = 0;
      }
      // During search Back the URL can still name the article the reader
      // started on. Let their actual place win in either router/native order.
      if (!readingFrameKey && !readingReturns.has(environment.history?.state?.__TSR_key))
        restoreChronicle(location, hash);
      return;
    }
    // Native fragment focus may run after the click's first animation frame.
    // Finish focus after that navigation, unless a new user input owns it.
    if (focusTarget) scheduleFocus();
  };
  const onToggle = (event) => {
    if (event.target.matches?.(".dream-story-case")) sync(environment.location.hash, false);
  };
  const onFocusIn = (event) => {
    // Search Back has a pending reading correction but no focusTarget. A
    // new control can receive focus without sending a key or pointer event.
    if (readingFrameKey && event.target !== readTarget(focusHash)?.target) {
      cancelFocus();
      return;
    }
    if (!focusTarget || event.target === focusTarget) return;
    // Native fragment navigation can focus the details before its summary.
    if (event.target === focusTarget.parentElement && event.target.matches?.("details")) return;
    // Moving to the next link (including assistive/programmatic focus) owns
    // focus before its keydown. A pending frame must not pull it back.
    cancelFocus();
  };
  // Opening a chapter moves the passages and the entire chronicle below it.
  // Remember the item in the reading band, not a stale absolute scroll offset.
  const readingReturns = new Map();
  const readingPlace = () => {
    const inset = navBottom();
    const middle = (inset + environment.innerHeight) / 2;
    let nearest;
    let heading;
    let visibleEvent;
    const active = root.ownerDocument.activeElement;
    const card = active?.closest?.(".dream-chronicle-item");
    const selected = card && card !== active ? card.id : chosenEvent;
    const sections = root.querySelectorAll(
      ".dream-story-case[open], #dream-record-explorer, .dream-chronicle-cases details[open]",
    );
    for (const chapter of sections) {
      const box = chapter.getBoundingClientRect();
      if (box.top >= environment.innerHeight) break;
      if (box.bottom <= inset) continue;
      if (chapter.id === "dream-record-explorer") {
        // A filter can replace a card during traversal. Store its destination,
        // never a reference to a result that may no longer be in the list.
        let first;
        for (const link of chapter.querySelectorAll(".dream-record-title-link")) {
          const { top, bottom } = link.getBoundingClientRect();
          if (top >= environment.innerHeight) break;
          if (top < inset || bottom <= top || bottom > environment.innerHeight) continue;
          const result = { id: chapter.id, top, resultHref: link.getAttribute("href") };
          if (link === root.ownerDocument.activeElement) return result;
          first ??= result;
        }
        return first ?? { id: chapter.id, top: box.top };
      }
      if (!heading && box.top >= inset) heading = { id: chapter.id, top: box.top };
      const chronicle = chapter.id.startsWith("dream-chronicle-case-");
      const items = chapter.querySelectorAll(chronicle ? ".dream-chronicle-item" : "[data-dream-reading-paragraph]");
      for (const item of items) {
        const { top, bottom } = item.getBoundingClientRect();
        if (top >= environment.innerHeight) break;
        if (bottom <= inset || bottom <= top) continue;
        if (chronicle) {
          // With several events on screen the midpoint may be inside the
          // next title. Prefer a deliberate choice, then the largest visible passage.
          const visible = Math.min(bottom, environment.innerHeight) - Math.max(top, inset);
          if (item.id === selected && visible >= 44) return { id: item.id, top };
          if (!visibleEvent || visible > visibleEvent.visible) visibleEvent = { id: item.id, top, visible };
          continue;
        }
        const gap = Math.max(0, top - middle, middle - bottom);
        if (!nearest || gap < nearest.gap) nearest = { id: item.id, top, gap };
        if (bottom >= middle) return nearest;
      }
    }
    return visibleEvent ?? nearest ?? heading;
  };
  const restorePlace = ({ id, top, resultHref }, focusParagraph = false) => {
    // An explicit native opener takes precedence. Reuse its cancellation
    // path so a gesture or another navigation always wins this last frame.
    if (focusFrame) return;
    // A completed Back keeps its opener for a late hashchange. It must
    // not override native Forward when the router resolves first.
    cancelFocus();
    const key = entryKey();
    const href = environment.location.href;
    readingFrameKey = key;
    focusHash = environment.location.hash;
    focusFrame = environment.requestAnimationFrame(() => {
      focusFrame = 0;
      readingFrameKey = undefined;
      if (
        key !== entryKey() ||
        href !== environment.location.href ||
        focusHash !== environment.location.hash
      ) return;
      const explorer = id === "dream-record-explorer" && root.querySelector("#dream-record-explorer");
      const location = readTarget(`#${id}`);
      if (!explorer && !location?.target.closest("details")?.open) return;
      const target = resultHref
        ? [...explorer.querySelectorAll(".dream-record-title-link")].find(
            (link) => link.getAttribute("href") === resultHref,
          )
        : explorer || location.target;
      if (!target) return;
      const rect = target.getBoundingClientRect();
      if (rect.bottom <= rect.top) return;
      const dy = rect.top - top;
      if (Math.abs(dy) > 1) environment.scrollBy({ top: dy, behavior: "instant" });
      const active = root.ownerDocument.activeElement;
      const chapter = location?.target.closest(".dream-story-case");
      const activeChapter = active?.closest?.(".dream-story-case");
      // A search hit can stay focused after Back moves the viewport to
      // another chapter. Leave a visible paragraph or a new control alone.
      let offscreenSearchHit = false;
      if (chapter && activeChapter && activeChapter !== chapter &&
          active.matches("[data-dream-reading-paragraph]")) {
        const box = active.getBoundingClientRect();
        offscreenSearchHit = box.bottom <= navBottom() || box.top >= environment.innerHeight;
      }
      if (focusParagraph || ((resultHref || location?.event) && activeChapter)) {
        target.focus({ preventScroll: true });
      } else if (chapter && (offscreenSearchHit ||
          active?.matches(".dream-chronicle-item, .dream-record-title-link"))) {
        const focus = target.matches("details") ? target.querySelector("summary") : target;
        focus?.focus({ preventScroll: true });
      }
    });
  };
  // Quick search can select a chapter or paragraph without a native fragment
  // event. Wait for the browser entry key, but reveal the text before the
  // router measures it onRendered. Native traversal keeps its own focus stack.
  let pendingHistory;
  const stopHistory = router?.history.subscribe(({ action, location }) => {
    if (dialogEntry(location.state)) {
      pendingHistory = undefined;
      return;
    }
    pendingHistory = { action, location };
    if (location.pathname !== "/dream-chapter") return;
    // Read before TanStack restores scroll. By window popstate even a
    // capture listener may already see the other chapter. Native fragments
    // can share a router index, so a Back can also arrive as GO(0).
    const step = backLinks.at(-1);
    const leavingChapter = (step?.pointerChapter || step?.keyboardChapter) && step.to === syncedHash &&
      step.to !== location.hash && action.type !== "PUSH" && action.type !== "REPLACE";
    const forward = action.type === "FORWARD" || (action.type === "GO" && action.index > 0);
    const back = action.type === "BACK" || (action.type === "GO" && action.index < 0);
    const fragment = decodeFragment(location.hash);
    const chapter = /^#dream-case-[0-6]$/.test(fragment) || parseDreamReaderHash(fragment);
    const search = ((action.type === "PUSH" || forward) && chapter) ||
      (back && readingReturns.has(location.state.__TSR_key));
    if (!leavingChapter && !search) return;
    const place = readingPlace();
    if (leavingChapter) {
      // Keep the heading as the keyboard destination until the reader scrolls past it.
      const chapter = step.keyboardChapter && readTarget(step.to)?.target;
      const readingChapter = chapter && place?.id.startsWith(`${chapter.id}-paragraph-`);
      const summary = readingChapter && chapter.querySelector("summary");
      const readPastHeading = summary && summary.getBoundingClientRect().bottom <= navBottom();
      // A previous Back can put the pagination opener at the end of the
      // chapter. It is not a new reading choice when Back is pressed again.
      // Actual reading input cancels returningLink; a scrolled-away opener
      // also no longer owns the reading position.
      const restoredOpener = returningLink?.from === step.to &&
        returningLink.link === root.ownerDocument.activeElement
        ? returningLink.link.getBoundingClientRect() : null;
      const openerStillVisible = restoredOpener && restoredOpener.bottom > navBottom() &&
        restoredOpener.top < environment.innerHeight;
      step.place = step.pointerChapter || (readPastHeading && !openerStillVisible) ? place : undefined;
    }
    if (search) pendingHistory.place = place;
  });
  const stopRoute = router?.subscribe("onResolved", ({ fromLocation, toLocation }) => {
    const history = pendingHistory;
    pendingHistory = undefined;
    if (toLocation.pathname !== "/dream-chapter" || dialogEntry(toLocation.state)) return;
    const key = toLocation.state.__TSR_key;
    const sourceKey = fromLocation?.state.__TSR_key;
    if (history) {
      if (history.location.state.__TSR_key !== key) return;
      if (history.place && sourceKey && sourceKey !== key && fromLocation.pathname === "/dream-chapter") {
        readingReturns.set(sourceKey, { href: fromLocation.href, ...history.place });
        if (readingReturns.size > 64) readingReturns.delete(readingReturns.keys().next().value);
      }
      // Dismissing a guide only replaces the query. The reader may already
      // have closed the chapter, and that choice belongs to this entry.
      if (history.action.type === "REPLACE" && fromLocation?.hash === toLocation.hash) {
        historyKey = entryKey();
        return;
      }
      if (history.action.type !== "PUSH" && history.action.type !== "REPLACE") {
        const place = readingReturns.get(key);
        readingReturns.delete(key);
        if (place && place.href === toLocation.href) restorePlace(place);
        return;
      }
    } else {
      // Selecting exactly the current result loads it again without a push.
      if (fromLocation?.href !== toLocation.href || fromLocation.state.__TSR_key !== key) return;
    }
    // The router decodes location.hash. History and focus still use the exact URL fragment.
    const hashStart = toLocation.href.indexOf("#");
    if (hashStart < 0) return;
    const hash = toLocation.href.slice(hashStart);
    if (hash !== environment.location.hash) return;
    const fragment = decodeFragment(hash);
    const chapter = /^#dream-case-([0-6])$/.exec(fragment);
    if (!chapter && !parseDreamReaderHash(fragment)) return;
    const target = readTarget(hash)?.target;
    if (!target || (chapter && (!target.matches("details") || target.dataset.caseNo !== chapter[1])))
      return;
    if (history?.action.type === "PUSH") {
      // Search has no native opener. Preserve the path back through it
      // to earlier chapter links without giving the result link focus.
      if (backLinks.length) {
        backLinks.push({ from: syncedHash, fromKey: historyKey, to: hash, toKey: entryKey(), link: null });
        if (backLinks.length > 64) backLinks.shift();
      }
      forwardLinks.length = 0;
    }
    cancelFocus();
    historyKey = entryKey();
    sync(hash);
  });
  // Capture precedes stable-fragment-navigation's one layout read.
  root.addEventListener("click", onClick, true);
  root.addEventListener("toggle", onToggle, true);
  root.addEventListener("keydown", cancelFocus, true);
  root.addEventListener("pointerdown", cancelFocus, true);
  root.addEventListener("focusin", onFocusIn, true);
  environment.addEventListener("wheel", cancelFocus, { passive: true });
  environment.addEventListener("hashchange", onHistory);
  environment.addEventListener("popstate", onHistory);
  restoreChronicle(sync(), environment.location.hash, true);
  return () => {
    stopHistory?.();
    stopRoute?.();
    root.removeEventListener("click", onClick, true);
    root.removeEventListener("toggle", onToggle, true);
    root.removeEventListener("keydown", cancelFocus, true);
    root.removeEventListener("pointerdown", cancelFocus, true);
    root.removeEventListener("focusin", onFocusIn, true);
    environment.removeEventListener("wheel", cancelFocus);
    environment.removeEventListener("hashchange", onHistory);
    environment.removeEventListener("popstate", onHistory);
    cancelFocus();
  };
}
