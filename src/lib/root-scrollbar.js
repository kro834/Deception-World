// html[data-root-scrollbar] says the page's scrollbar takes room of its own.
// Its gutter then stays open for good (styles.css); where the bar takes none,
// no route cover opens one (styles-transition-cinema.css). Either way the page
// keeps its width under a cover, and Back returns to the exact place.
// A root resize is where the bar's room shows, and layout is clean there.
export function watchRootScrollbar() {
  if (typeof ResizeObserver === "undefined") return () => {};
  const root = document.documentElement;
  const observer = new ResizeObserver(() => {
    if (window.innerWidth - root.clientWidth >= 1) root.dataset.rootScrollbar = "";
  });
  observer.observe(root);
  return () => observer.disconnect();
}
