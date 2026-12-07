// The server renders the complete, readable annex. Its buttons can be pressed
// while the optional client module is still in flight, even before the router
// starts. Native links and disclosures already work during that time.
type Chapter = "cast-roster" | "quotes";
type EarlyControls = { claim: (chapter: Chapter) => void; dispose: () => void };
declare global {
  interface Window {
    __dwWorldAnnexControls?: EarlyControls;
  }
}

function installWorldAnnexControls() {
  if (
    document.readyState !== "loading" ||
    location.pathname !== "/world" ||
    window.__dwWorldAnnexControls
  )
    return;
  const waiting = new Set(["cast-roster", "quotes"]);
  let pending: { chapter: string; button: HTMLButtonElement; href: string }[] = [];
  const clear = () => {
    pending = [];
  };
  const visibility = () => {
    if (document.hidden) clear();
  };
  const capture = (event: MouseEvent) => {
    if (
      !event.isTrusted ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      document.hidden
    )
      return;
    const button = (event.target as Element | null)?.closest?.<HTMLButtonElement>(
      ".wa-directory-controls button, .wa-quote-controls button, .wa-transcript-toolbar button",
    );
    const chapter = button?.closest("section.world-annex")?.id;
    if (
      !button ||
      !chapter ||
      !waiting.has(chapter) ||
      button.disabled ||
      button.closest("[inert], [hidden]")
    )
      return;
    // React must not replay the same activation again when a boundary attaches.
    event.preventDefault();
    event.stopImmediatePropagation();
    if (chapter === "cast-roster") {
      // Keep only the last requested facet.
      pending = pending.filter((item) => item.chapter !== chapter);
    } else if (button.hasAttribute("aria-pressed")) {
      // While the label is still 全文を表示, repeated presses ask for the
      // same state; replaying it twice would turn the effect back on.
      if (pending.some((input) => input.button === button)) return;
    } else {
      // The rail has a finite number of stops even if its module never
      // arrives. Holding Enter cannot build a queue beyond the last quote.
      const stops = button.closest("section")?.querySelectorAll(".wa-quote-band > li").length ?? 0;
      if (pending.filter((input) => input.button === button).length >= stops - 1) return;
    }
    pending.push({ chapter, button, href: location.href });
  };
  const stop = () => {
    window.removeEventListener("click", capture, true);
    window.removeEventListener("popstate", clear);
    window.removeEventListener("hashchange", clear);
    window.removeEventListener("pagehide", dispose);
    document.removeEventListener("visibilitychange", visibility);
    delete window.__dwWorldAnnexControls;
  };
  const dispose = () => {
    clear();
    stop();
  };
  window.__dwWorldAnnexControls = {
    dispose,
    claim(chapter) {
      if (!waiting.delete(chapter)) return;
      const inputs = pending.filter((item) => item.chapter === chapter);
      pending = pending.filter((item) => item.chapter !== chapter);
      if (!waiting.size) stop();
      // Re-enter the original button only after React has installed its handler.
      // A different URL, backgrounding or an unmounted chapter cancels the input.
      for (const { button, href } of inputs) {
        if (
          !document.hidden &&
          button.isConnected &&
          location.href === href &&
          !button.disabled &&
          !button.closest("[inert], [hidden]")
        )
          button.click();
      }
    },
  };
  window.addEventListener("click", capture, true);
  window.addEventListener("popstate", clear);
  window.addEventListener("hashchange", clear);
  window.addEventListener("pagehide", dispose);
  document.addEventListener("visibilitychange", visibility);
}

export const WORLD_ANNEX_EARLY_INPUT_SCRIPT = `(${installWorldAnnexControls.toString()})();`;
