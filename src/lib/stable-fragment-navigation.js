// Native clicks and router/search arrivals can hold the same path concurrently.
// Restore the original inline style only when its last owner releases it.
const fragmentPathHolds = new WeakMap();

/** Lay out every Dream section from the page's top through the one that
 * holds `target` (content-visibility: visible) until scrolling goes quiet,
 * so a jump measures real heights instead of the skipped sections'
 * estimates. One deliberate layout read; returns the release. */
export function holdFragmentPath(root, target, environment = window) {
  const sections = [...root.querySelectorAll(".dream-section, .dream-annex")].filter(
    (section) =>
      section === target ||
      section.contains(target) ||
      Boolean(section.compareDocumentPosition(target) & 4),
  );
  sections.forEach((section) => {
    const hold = fragmentPathHolds.get(section);
    if (hold) hold.owners++;
    else fragmentPathHolds.set(section, { owners: 1, previous: section.style.contentVisibility });
    section.style.contentVisibility = "visible";
  });
  // One deliberate layout read per navigation, never in a scroll frame.
  target.getBoundingClientRect();
  let paintFrame = null;
  let quietTimer = 0;
  let limitTimer = 0;
  let clickFallback = 0;
  let finished = false;
  let pointerPending = false;
  const release = () => {
    if (finished) return;
    finished = true;
    if (paintFrame !== null) environment.cancelAnimationFrame(paintFrame);
    environment.clearTimeout(quietTimer);
    environment.clearTimeout(limitTimer);
    environment.clearTimeout(clickFallback);
    environment.removeEventListener("scroll", onScroll);
    environment.removeEventListener("pointerdown", onPointerDown);
    environment.removeEventListener("pointerup", onPointerUp);
    environment.removeEventListener("pointercancel", release);
    environment.removeEventListener("click", onClick);
    environment.removeEventListener("wheel", finishWhenIdle);
    environment.removeEventListener("blur", release);
    environment.removeEventListener("pagehide", release);
    sections.forEach((section) => {
      const hold = fragmentPathHolds.get(section);
      if (!hold || --hold.owners > 0) return;
      fragmentPathHolds.delete(section);
      if (hold.previous) section.style.contentVisibility = hold.previous;
      else section.style.removeProperty("content-visibility");
    });
  };
  // A synchronous content-visibility release on pointerdown changes WebKit's
  // hit target before pointerup, so the native click misses the tapped button.
  // Keep the path through the bubbling click (when its target is settled).
  const finishWhenIdle = () => {
    if (!pointerPending) release();
  };
  const onPointerDown = () => {
    pointerPending = true;
    environment.clearTimeout(quietTimer);
    environment.clearTimeout(clickFallback);
  };
  const onPointerUp = () => {
    if (!pointerPending) return;
    // A drag may have no click. Do not release on pointerup itself: WebKit's
    // compatibility click has not been targeted yet.
    clickFallback = environment.setTimeout(release, 600);
  };
  const onClick = () => {
    if (pointerPending) release();
  };
  const onScroll = () => {
    environment.clearTimeout(quietTimer);
    if (paintFrame === null) quietTimer = environment.setTimeout(finishWhenIdle, 240);
  };
  environment.addEventListener("scroll", onScroll, { passive: true });
  environment.addEventListener("pointerdown", onPointerDown, { passive: true });
  environment.addEventListener("pointerup", onPointerUp, { passive: true });
  environment.addEventListener("pointercancel", release, { passive: true });
  environment.addEventListener("click", onClick);
  environment.addEventListener("wheel", finishWhenIdle, { passive: true });
  environment.addEventListener("blur", release);
  environment.addEventListener("pagehide", release);
  limitTimer = environment.setTimeout(finishWhenIdle, 3000);
  // On a cold return, hydration can outlast the quiet timer before the
  // browser paints the sections above the reader. Let it remember their
  // actual sizes before restoring content-visibility: auto. Keep the same
  // hard stop, input cancellation and single layout read.
  if (target.closest?.("#cases") && environment.requestAnimationFrame) {
    paintFrame = environment.requestAnimationFrame(() => {
      paintFrame = environment.requestAnimationFrame(() => {
        paintFrame = null;
        onScroll();
      });
    });
  } else onScroll();
  return release;
}

const revisitInterrupts = ["wheel", "pointerdown", "keydown", "popstate", "pagehide", "blur"];

/** Resolve skipped section heights before the browser starts a native hash
 * scroll. After rotation, content-visibility's remembered heights may still
 * belong to the previous width. Do not replace history, focus or scrolling. */
export function mountStableFragmentNavigation(root, environment = window) {
  if (!root) return () => {};
  let release = () => {};
  let revisitFrame = null;
  let revisitGeneration = 0;
  const clearRevisit = () => {
    revisitFrame = null;
    for (const name of revisitInterrupts)
      environment.removeEventListener(name, cancelRevisit, true);
  };
  const cancelRevisit = (event) => {
    // The link itself blurs when keyboard focus moves into the chapter.
    if (event?.type === "blur" && event.target !== environment) return;
    revisitGeneration++;
    if (revisitFrame === null) return;
    environment.cancelAnimationFrame?.(revisitFrame);
    clearRevisit();
  };
  const prepare = (event) => {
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
    if (!link || !root.contains(link)) return;
    let id;
    try {
      id = decodeURIComponent(link.getAttribute("href").slice(1));
    } catch {
      return;
    }
    if (!id) return;
    const target = id === root.id ? root : root.querySelector(`#${environment.CSS.escape(id)}`);
    if (!target) return;
    cancelRevisit();
    release();
    release = holdFragmentPath(root, target, environment);
    // WebKit's default action on the current fragment can cancel an in-flight
    // revisit after rotation. Only this no-history-change case is handled here;
    // new fragments retain native navigation and the router's hash handling.
    if (environment.location?.hash === link.getAttribute("href")) {
      event.preventDefault();
      const href = link.getAttribute("href");
      const generation = revisitGeneration;
      const revisit = () => {
        if (generation !== revisitGeneration) return;
        clearRevisit();
        if (environment.location?.hash !== href || !root.contains(target)) return;
        target.scrollIntoView({ block: "start", behavior: "auto" });
      };
      // WebKit needs a rendering opportunity after materializing the rotated
      // path before it resolves the smooth scroll's destination geometry.
      if (typeof environment.requestAnimationFrame === "function") {
        // Only the pending jump yields to input. Keep the layout hold through
        // pointerup and click so WebKit can still activate the new target.
        for (const name of revisitInterrupts)
          environment.addEventListener(name, cancelRevisit, { capture: true, passive: true });
        revisitFrame = environment.requestAnimationFrame(revisit);
      } else revisit();
    }
  };
  root.addEventListener("click", prepare);
  return () => {
    root.removeEventListener("click", prepare);
    cancelRevisit();
    release();
  };
}

// The router restores absolute pixels. After rotation that can put the reader
// thousands of pixels past the chronicle heading. Only remember exact landings,
// never a reading position further down the same history entry.
export function mountChronicleReturn(root, router, environment = window) {
  if (!root) return () => {};
  const landings = new Map();
  const doc = root.ownerDocument;
  let screening;
  let dismissedAt;
  let transfer;
  let releaseFocus;
  const leave = router.subscribe("onBeforeNavigate", ({ fromLocation, toLocation }) => {
    const key = fromLocation?.state.__TSR_key;
    transfer = undefined;
    const destination = toLocation?.state.__TSR_key;
    // A normal Back first leaves the dialog copy for the underlying poster
    // entry. Only the next departure from that exact entry can use the handoff.
    const justDismissed = dismissedAt;
    dismissedAt = undefined;
    if (
      destination &&
      fromLocation?.state.dreamDialogEntry &&
      fromLocation.hash === "posters" &&
      toLocation.hash === "posters" &&
      doc.querySelector(".dream-screening-dialog[open]")
    ) dismissedAt = destination;
    // A multi-entry traversal can still leave the open room directly.
    // The dialog lives in a portal, outside the chapter root.
    let opener;
    if (
      key &&
      destination &&
      fromLocation.hash === "posters" &&
      toLocation.hash === "chronicle" &&
      (key === justDismissed || doc.querySelector(".dream-screening-dialog[open]"))
    ) {
      // Closing the portal can restore native focus to the now off-screen opener.
      opener = root.querySelector(".dream-screening-trigger:enabled");
      screening = { posters: key, chronicle: destination };
    }
    if (screening) {
      const from = fromLocation?.hash;
      const to = toLocation?.hash;
      if (
        key &&
        destination &&
        from !== to &&
        screening[from] === key &&
        screening[to] === destination
      ) {
        transfer = { destination, previous: doc.activeElement, from, opener };
      } else {
        screening = undefined;
      }
    }
    if (!key || fromLocation.hash !== "chronicle") return;
    landings.delete(key);
    const section = root.querySelector("#chronicle");
    if (!section) return;
    const margin = parseFloat(environment.getComputedStyle(section).scrollMarginTop);
    if (Math.abs(section.getBoundingClientRect().top - margin) <= 1) {
      landings.set(key, { width: environment.innerWidth, y: environment.scrollY });
    }
  });
  // Run synchronously after TanStack's instant restoration. No delayed work
  // should move the page again after the reader starts scrolling.
  const arrive = router.subscribe("onRendered", ({ toLocation }) => {
    const key = toLocation.state.__TSR_key;
    const pending = transfer;
    transfer = undefined;
    const active = doc.activeElement;
    const returning =
      pending &&
      pending.destination === key &&
      (active === doc.body ||
        (pending.opener && active === pending.opener) ||
        (active === pending.previous && root.querySelector("#" + pending.from)?.contains(active)));
    if (toLocation.hash === "posters" && returning) {
      const trigger = root.querySelector(".dream-screening-trigger:enabled");
      const bounds = trigger?.getBoundingClientRect();
      const nav = root.querySelector(".dream-chapter-nav")?.getBoundingClientRect().bottom ?? 0;
      if (bounds?.height && bounds.top >= nav && bounds.bottom <= environment.innerHeight)
        trigger.focus({ preventScroll: true });
      return;
    }
    if (toLocation.hash !== "chronicle") return;
    const saved = landings.get(key);
    landings.delete(key);
    if (!saved || Math.abs(saved.y - environment.scrollY) > 1) return;
    const section = root.querySelector("#chronicle");
    if (!section) return;
    const rotated = saved.width !== environment.innerWidth;
    if (rotated) section.scrollIntoView({ block: "start", behavior: "instant" });
    if ((returning || (rotated && active === doc.body)) && !section.hasAttribute("tabindex")) {
      const top = section.getBoundingClientRect().top;
      if (top < 0 || top >= environment.innerHeight) return;
      section.tabIndex = -1;
      releaseFocus = () => {
        section.removeEventListener("blur", releaseFocus);
        section.removeAttribute("tabindex");
        releaseFocus = undefined;
      };
      section.addEventListener("blur", releaseFocus);
      section.focus({ preventScroll: true });
    }
  });
  return () => {
    leave();
    arrive();
    releaseFocus?.();
    landings.clear();
    transfer = screening = undefined;
  };
}
