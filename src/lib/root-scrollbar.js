// html[data-root-scrollbar] says the page's scrollbar takes room of its own.
// Its gutter then stays open for good (styles.css); where the bar takes none,
// no route cover opens one (styles-transition-cinema.css). Either way the page
// keeps its width under a cover, and Back returns to the exact place.
// A root resize is where the bar's room shows, and layout is clean there. The
// flag moves layout itself, so it waits for the next frame: set in the callback
// it would resize the root it reports on ("ResizeObserver loop").
export function watchRootScrollbar() {
  if (typeof ResizeObserver === "undefined") return () => {};
  const root = document.documentElement;
  let frame = 0;
  const observer = new ResizeObserver(() => {
    if (window.innerWidth - root.clientWidth < 1) return;
    observer.disconnect();
    frame = requestAnimationFrame(() => {
      root.dataset.rootScrollbar = "";
    });
  });
  observer.observe(root);
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
  };
}
