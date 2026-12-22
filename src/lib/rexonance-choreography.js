/**
 * KINETIC (rxk, 2026-10-21): the Rexonance page's reading rail.
 *
 * A rail at the right edge of wide screens shows which chapter holds the
 * screen: its ticks stand where each chapter really falls in the scroll and
 * the ones behind the reader stay lit. The rail's fill is the sheet's scroll
 * timeline; this script only places the ticks and names the chapter. Every
 * width already has the shell's reading line under the local navigation.
 *
 * (2026-12-23) The chapters' one-shot arrivals this script used to play (the
 * titles through their masks, the lettered calls, the end card's links) are
 * gone: the page now builds itself with the scroll
 * (src/lib/rexonance-page-matter.ts).
 *
 * Rules (the page's, kept): no scrolling is read per frame and nothing
 * scrolls the page. Reduced motion, economy rendering and Save-Data leave
 * the page at rest. Paired with src/styles-rexonance-motion-20261021.css.
 */

const CHAPTERS = ["performance", "p14", "assembly", "stages", "system"];

export function mountRexonanceChoreography(page, environment = globalThis) {
  const media = environment.matchMedia?.("(prefers-reduced-motion: reduce)");
  if (!page || !environment.IntersectionObserver || !media) return () => {};
  const document = page.ownerDocument;
  const root = document.documentElement;
  if (media.matches || root.dataset.worldEffects === "economy") {
    return () => {};
  }
  let disposed = false;

  // The reading rail: built at every width, so a turned tablet finds it;
  // the sheet shows it on wide screens only and fills it on the scroll.
  const rail = document.createElement("aside");
  rail.className = "rxk-rail";
  rail.setAttribute("aria-hidden", "true");
  rail.innerHTML =
    '<i class="rxk-rail-track"><b class="rxk-rail-fill"></b><b class="rxk-rail-head"></b></i>' +
    CHAPTERS.map(
      (id, index) => `<span class="rxk-rail-tick" data-chapter="${id}"><b>0${index + 1}</b></span>`,
    ).join("");
  page.appendChild(rail);
  const ticks = [...rail.querySelectorAll(".rxk-rail-tick")];

  // Each tick stands where its chapter takes the middle of the screen (where
  // it is lit), as a share of the whole scroll: the fill reaches the tick
  // as the chapter is named. Measured once the chapters stand and again
  // when the page changes size; never per frame.
  // Under the side menu or a dialog the page's scroll is locked and its
  // measures are not the reader's: the ticks wait, and are placed once the
  // overlay closes (a turn or a resize under it would leave them stale).
  const overlaid = () => root.matches("[data-side-menu-open], [data-dialog-open]");
  let placeWaiting = false;
  const place = () => {
    if (disposed) return;
    placeWaiting = overlaid();
    if (placeWaiting) return;
    const view = environment.innerHeight || 800;
    const max = root.scrollHeight - view;
    if (max <= 0) return;
    const scrolled = environment.scrollY || 0;
    for (const tick of ticks) {
      const section = document.getElementById(tick.dataset.chapter || "");
      if (!section) continue;
      const share = (section.getBoundingClientRect().top + scrolled - view * 0.5) / max;
      tick.style.setProperty("--rxk-at", `${(Math.min(1, Math.max(0, share)) * 100).toFixed(2)}%`);
    }
  };
  let placeTimer = 0;
  const placeSoon = () => {
    environment.clearTimeout?.(placeTimer);
    placeTimer = environment.setTimeout?.(place, 240) ?? 0;
  };
  const resize = environment.ResizeObserver ? new environment.ResizeObserver(placeSoon) : null;
  resize?.observe(page);
  environment.addEventListener?.("resize", placeSoon);

  const seen = new Map();
  // The chapters behind the reader stay lit on the rail (passed), the one
  // that holds the screen is current; ahead, the ticks wait unlit. Past the
  // last chapter (the end card) every tick is behind the reader.
  const mark = (current) => {
    let at = CHAPTERS.indexOf(current ?? "");
    if (at < 0) {
      const last = document.getElementById(CHAPTERS[CHAPTERS.length - 1]);
      const middle = (environment.innerHeight || 800) * 0.5;
      if (last && last.getBoundingClientRect().bottom < middle) at = CHAPTERS.length;
    }
    ticks.forEach((tick, index) => {
      if (index < at) tick.dataset.state = "passed";
      else if (index === at) tick.dataset.state = "current";
      else delete tick.dataset.state;
    });
  };
  const chapterObserver = new environment.IntersectionObserver(
    (entries) => {
      for (const entry of entries) seen.set(entry.target.id, entry.isIntersecting);
      const current = CHAPTERS.filter((id) => seen.get(id)).pop();
      if (current) page.dataset.rxkChapter = current;
      else if (!CHAPTERS.some((id) => seen.get(id))) delete page.dataset.rxkChapter;
      mark(page.dataset.rxkChapter);
    },
    { rootMargin: "-45% 0px -45% 0px", threshold: 0 },
  );
  const watchChapters = () => {
    for (const id of CHAPTERS) {
      const section = document.getElementById(id);
      if (section && !seen.has(id)) {
        seen.set(id, false);
        chapterObserver.observe(section);
      }
    }
    placeSoon();
  };
  watchChapters();
  // Later chapters render in an idle slot after the hand-over.
  const later = environment.setTimeout?.(watchChapters, 1500);

  const effects = new environment.MutationObserver(() => {
    if (placeWaiting && !overlaid()) placeSoon();
  });
  effects.observe(root, {
    attributes: true,
    attributeFilter: ["data-side-menu-open", "data-dialog-open"],
  });

  return () => {
    disposed = true;
    effects.disconnect();
    chapterObserver.disconnect();
    resize?.disconnect();
    environment.removeEventListener?.("resize", placeSoon);
    environment.clearTimeout?.(later);
    environment.clearTimeout?.(placeTimer);
    rail.remove();
    delete page.dataset.rxkChapter;
  };
}
