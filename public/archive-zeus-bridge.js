/* Zeus bridge. The form archive runs in a sandboxed frame the page cannot
   read, so the page's floating Zeus button could not see its titles and sat
   on them. The archive reports where its own words and controls are,
   and the button keeps off them as it does on every other page
   (src/components/zeus-button.tsx reads "deception-world:frame-avoid").

   Only boxes inside the frame's viewport are sent: once scrolling settles,
   on resize, after a tap changes the record, and when the page asks. The
   selectors mirror the button's own: titles and control labels always,
   display figures from 24px, and any text once the archive is scrolled to
   its end (nothing more scrolls out from under the button there). */
(() => {
  if (window.parent === window) return;

  // Mirrors ZEUS_AVOID_TEXT_SELECTOR (zeus-button.tsx); the P14 read-outs
  // never occur in an archive, so the two last entries match nothing here.
  const WORDS = 'h1, h2, h3, h4, [role="heading"], a[href], button, [role="tab"], summary, label, .rxs-p14-values strong, .rxs-p14-values b';
  // The archive's own words (as ZEUS_AVOID_PAGE_TEXT_SELECTOR is the page's):
  // the hero's lead line, which the button sat on at first paint at 360
  // (2026-10-26 phone sweep).
  const PAGE_WORDS = ".hero-lead, .compare-diff-name, .compare-diff-value, .compare-diff-delta";
  const DISPLAY = "strong, b";
  const DISPLAY_MIN_PX = 24;
  const END = "p, li, dt, dd, small, span, em, q, blockquote, figcaption, time";
  // Send full hit areas for the dock, dialogs and comparison controls. The
  // comparison sliders and native selectors have little or no visible text.
  const CONTROLS = [
    ".mobile-dock button",
    "dialog[open] button",
    '[aria-modal="true"] button',
    ".compare-native-select",
    ".compare-range",
    ".compare-swap",
    // A picture's comment mark has no words of its own (2026-12-24).
    ".archive-discussion-mark",
    // A quick scroll can put the zoom target under Ciel before the next
    // settled report. Keep its starting position off the cover as well.
    ".cover-gallery img",
    ".detail-toolbar",
    // The whole picture opens the lightbox, even if its image has failed.
    ".form-detail.is-active .art-trigger",
  ].join(",");
  const MAX_BOXES = 480;

  let timer = 0;
  let pendingReason = "load";

  const box = (rect) => [
    Math.round(rect.left * 10) / 10,
    Math.round(rect.top * 10) / 10,
    Math.round(rect.right * 10) / 10,
    Math.round(rect.bottom * 10) / 10,
  ];
  const inView = (rect, width, height) =>
    rect.width > 0 &&
    rect.height > 0 &&
    rect.right > 0 &&
    rect.bottom > 0 &&
    rect.left < width &&
    rect.top < height;
  const shown = (element) => {
    const style = window.getComputedStyle(element);
    return style.visibility !== "hidden" && style.opacity !== "0";
  };
  const drawn = (element) =>
    typeof element.checkVisibility !== "function" ||
    element.checkVisibility({ contentVisibilityAuto: true });

  const report = () => {
    timer = 0;
    const reason = pendingReason;
    pendingReason = "change";
    if (document.hidden) return;
    const width = window.innerWidth;
    const height = window.innerHeight;
    const words = [];
    const controls = [];
    const walked = new Set();
    const range = document.createRange();
    const collect = (selector, accept) => {
      for (const element of document.querySelectorAll(selector)) {
        if (words.length >= MAX_BOXES) return;
        // Closed/content-visibility-skipped records must not be laid out
        // merely to decide where the parent's floating button can rest.
        if (!drawn(element)) continue;
        if (!inView(element.getBoundingClientRect(), width, height)) continue;
        // A title inside a card link is walked once, with the link.
        if (walked.has(element) || element.parentElement?.closest(selector)) continue;
        if (!shown(element) || (accept && !accept(element))) continue;
        walked.add(element);
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          if (!node.nodeValue?.trim()) continue;
          if (node.parentElement && !drawn(node.parentElement)) continue;
          // Words kept for screen readers only overflow a clipped 1px box.
          const holder = node.parentElement?.getBoundingClientRect();
          if (holder && (holder.width < 2 || holder.height < 2)) continue;
          range.selectNodeContents(node);
          for (const rect of Array.from(range.getClientRects())) {
            if (words.length < MAX_BOXES && inView(rect, width, height)) words.push(box(rect));
          }
        }
      }
    };
    collect(WORDS);
    collect(PAGE_WORDS);
    collect(
      DISPLAY,
      (element) => Number.parseFloat(window.getComputedStyle(element).fontSize) >= DISPLAY_MIN_PX,
    );
    const scroller = document.scrollingElement ?? document.documentElement;
    if (scroller.scrollTop + height >= scroller.scrollHeight - 2) collect(END);
    for (const control of document.querySelectorAll(CONTROLS)) {
      if (!drawn(control)) continue;
      const rect = control.getBoundingClientRect();
      if (controls.length < MAX_BOXES && inView(rect, width, height) && shown(control)) {
        controls.push(box(rect));
      }
    }
    window.parent.postMessage(
      { type: "deception-world:frame-avoid", reason, words, controls },
      "*",
    );
  };

  const schedule = (reason, delay) => {
    // A scroll outranks a tap or a resize: it lets words count again.
    if (reason === "scroll" || pendingReason !== "scroll") pendingReason = reason;
    if (timer) window.clearTimeout(timer);
    timer = window.setTimeout(report, delay);
  };

  window.addEventListener("scroll", () => schedule("scroll", 90), { capture: true, passive: true });
  window.addEventListener("resize", () => schedule("resize", 120), { passive: true });
  window.addEventListener("click", () => schedule("change", 260), { capture: true, passive: true });
  window.addEventListener("pageshow", () => schedule("load", 0), { passive: true });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) schedule("change", 0);
  });
  window.addEventListener("message", (event) => {
    if (
      event.source === window.parent &&
      event.data?.type === "deception-world:frame-avoid-request"
    ) {
      schedule("change", 0);
    }
  });
  // The hero's words cascade in for about 1.3s after load and are skipped
  // while still transparent, so the archive reports again once they rest
  // (2026-10-26 phone sweep: the button sat on the hero lead at 360).
  const onLoad = () => {
    schedule("load", 300);
    window.setTimeout(() => schedule("change", 0), 1050);
    window.setTimeout(() => schedule("change", 0), 1600);
  };
  if (document.readyState === "complete") onLoad();
  else window.addEventListener("load", onLoad, { once: true });
})();
