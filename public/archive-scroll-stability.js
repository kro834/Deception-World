(() => {
  "use strict";

  if (document.documentElement.dataset.embeddedArchive !== "true") return;

  const isEditableTarget = (target) => {
    if (target instanceof HTMLInputElement) {
      return (
        !target.matches(":disabled") &&
        !target.readOnly &&
        ["text", "search", "email", "url", "tel", "password", "number"].includes(target.type)
      );
    }
    if (target instanceof HTMLTextAreaElement)
      return !target.matches(":disabled") && !target.readOnly;
    return target instanceof HTMLElement && target.isContentEditable;
  };
  const blockClipboardAction = (event) => {
    // A user's search text is editable input, not protected archive content.
    if (event.type !== "dragstart" && isEditableTarget(event.target)) return;
    event.preventDefault();
  };
  const blockClipboardShortcut = (event) => {
    if (isEditableTarget(event.target)) return;
    const key = event.key.toLowerCase();
    const isClipboardShortcut =
      ((event.ctrlKey || event.metaKey) && ["c", "x", "v"].includes(key)) ||
      (key === "insert" && (event.ctrlKey || event.shiftKey));
    if (!isClipboardShortcut) return;
    event.preventDefault();
    event.stopPropagation();
  };

  document.addEventListener("copy", blockClipboardAction, true);
  document.addEventListener("cut", blockClipboardAction, true);
  document.addEventListener("paste", blockClipboardAction, true);
  document.addEventListener("contextmenu", blockClipboardAction, true);
  document.addEventListener("dragstart", blockClipboardAction, true);
  // CSS prevents selection without cancelling the browser's native text pan.
  document.addEventListener("keydown", blockClipboardShortcut, true);

  const rootSelector = '[id$="saga-forms-performance-v5"]';
  const lockProperties = ["overflow", "overflow-x", "overflow-y", "touch-action"];
  let observer;
  let recoveryFrame = 0;
  let closeFallback = 0;

  const archiveKind = document.documentElement.dataset.archiveKind;
  const isActiveArchiveRoot = (root) => {
    if (!(root instanceof HTMLElement)) return false;
    if (archiveKind === "realm") return root.id.startsWith("realm--");
    if (archiveKind === "saga") return !root.id.startsWith("realm--");
    return !root.closest("[hidden], [aria-hidden='true']");
  };
  const archiveRoots = () =>
    [...document.querySelectorAll(rootSelector)].filter(isActiveArchiveRoot);
  if (window.parent !== window) {
    let fragmentArrival;
    let lastScrollTop = window.scrollY;
    window.addEventListener("scroll", () => {
      lastScrollTop = window.scrollY;
    }, { passive: true });

    // WebKit can align a section at popstate, then reset the frame to the top
    // before hashchange. Keep that one native alignment; leave other positions alone.
    window.addEventListener("popstate", () => {
      fragmentArrival = null;
      const { hash, href } = window.location;
      const top = window.scrollY;
      if (top <= 0 || top === lastScrollTop) return;
      const target = document.getElementById(hash.slice(1));
      const root = target?.closest(rootSelector);
      if (
        !isActiveArchiveRoot(root) ||
        ![...root.querySelectorAll(".archive-nav a")].some((link) => link.hash === hash)
      ) return;
      const padding = parseFloat(window.getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      const margin = parseFloat(window.getComputedStyle(target).scrollMarginTop) || 0;
      if (Math.abs(target.getBoundingClientRect().top - padding - margin) <= 2) {
        fragmentArrival = { href, top };
      }
    });
    window.addEventListener("hashchange", (event) => {
      const arrival = fragmentArrival;
      fragmentArrival = null;
      if (
        arrival &&
        arrival.href === event.newURL &&
        arrival.href === window.location.href &&
        window.scrollY === 0
      ) {
        window.scrollTo({ top: arrival.top, behavior: "instant" });
      }
    });
  }

  const notifyReady = (port) => {
    if (window.parent === window) return;
    const message = {
      type: "saga-archive:ready",
      kind: document.documentElement.dataset.archiveKind,
    };
    if (port && typeof port.postMessage === "function") {
      port.postMessage(message);
      port.close();
    } else {
      window.parent.postMessage(message, "*");
    }
  };

  const selectorState = (root) => {
    const selector = root?.querySelector('[id$="form-selector"]');
    const scrim = root?.querySelector(".selector-sheet-scrim");
    const open = Boolean(
      root?.classList.contains("is-selector-sheet-open") &&
      selector?.getAttribute("aria-modal") === "true" &&
      scrim instanceof HTMLElement &&
      !scrim.hidden,
    );
    return { root, selector, scrim, open };
  };

  const selectorStates = () => archiveRoots().map(selectorState);

  const dialogIsOpen = () => Boolean(document.querySelector("dialog[open], .image-lightbox[open]"));

  const clearDocumentLock = () => {
    for (const property of lockProperties) {
      document.documentElement.style.removeProperty(property);
      document.body?.style.removeProperty(property);
    }
  };

  const clearStaleInert = (root) => {
    root?.querySelectorAll("[inert]").forEach((element) => {
      if (element instanceof HTMLElement) element.inert = false;
    });
  };

  // Only a real difference is written. Writing the same class, hidden or
  // aria-expanded value again still counts as a mutation: the observer below
  // answered its own writes once a frame for as long as the archive was open,
  // and each answer woke the phrase-fit pass over 2,000 words (2026-12-24).
  const closeSelector = ({ root, selector, scrim }) => {
    if (["is-selector-sheet-open", "is-selector-sheet-closing"].some((name) => root?.classList.contains(name))) {
      root.classList.remove("is-selector-sheet-open", "is-selector-sheet-closing");
    }
    selector?.removeAttribute("aria-modal");
    selector?.removeAttribute("role");
    if (scrim?.hidden === false && scrim instanceof HTMLElement) scrim.hidden = true;
    const current = root?.querySelector(".mobile-dock .dock-current");
    if (current && current.getAttribute("aria-expanded") !== "false") {
      current.setAttribute("aria-expanded", "false");
    }
    clearStaleInert(root);
  };

  const releaseStaleScrollLock = () => {
    const states = selectorStates();
    if (states.some(({ open }) => open) || dialogIsOpen()) return false;
    clearDocumentLock();
    states.forEach(closeSelector);
    return true;
  };

  const forceResetTransientUi = () => {
    selectorStates().forEach(closeSelector);
    document.querySelectorAll("dialog[open]").forEach((dialog) => {
      if (dialog instanceof HTMLDialogElement) dialog.close("archive-reset");
    });
    clearDocumentLock();
  };

  const scheduleRecovery = () => {
    window.cancelAnimationFrame(recoveryFrame);
    recoveryFrame = window.requestAnimationFrame(() => {
      recoveryFrame = 0;
      releaseStaleScrollLock();
    });
  };

  const armClosingFallback = () => {
    if (!archiveRoots().some((root) => root.classList.contains("is-selector-sheet-closing")))
      return;
    window.clearTimeout(closeFallback);
    closeFallback = window.setTimeout(() => {
      closeFallback = 0;
      if (archiveRoots().some((root) => root.classList.contains("is-selector-sheet-closing"))) {
        forceResetTransientUi();
      }
    }, 420);
  };

  const observeArchiveState = () => {
    observer?.disconnect();
    observer = new MutationObserver(() => {
      armClosingFallback();
      scheduleRecovery();
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style"],
    });
    if (document.body) {
      observer.observe(document.body, {
        attributes: true,
        attributeFilter: ["class", "style"],
      });
    }
    selectorStates().forEach(({ root, selector, scrim }) => {
      observer.observe(root, { attributes: true, attributeFilter: ["class"] });
      if (selector) {
        observer.observe(selector, { attributes: true, attributeFilter: ["aria-modal", "role"] });
      }
      if (scrim) {
        observer.observe(scrim, { attributes: true, attributeFilter: ["hidden"] });
      }
    });
  };

  forceResetTransientUi();
  observeArchiveState();
  window.requestAnimationFrame(notifyReady);
  [120, 480, 1200].forEach((delay) => window.setTimeout(scheduleRecovery, delay));

  window.addEventListener("pageshow", forceResetTransientUi);
  window.addEventListener("message", (event) => {
    if (event.data?.type === "saga-archive:close-transients") {
      forceResetTransientUi();
      window.requestAnimationFrame(notifyReady);
    } else if (event.data?.type === "saga-archive:status-request") {
      notifyReady(event.ports?.[0]);
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) scheduleRecovery();
  });
  for (const eventName of [
    "pointerup",
    "pointercancel",
    "touchend",
    "touchcancel",
    "transitionend",
    "animationend",
  ]) {
    document.addEventListener(eventName, scheduleRecovery, { passive: true, capture: true });
  }
})();
