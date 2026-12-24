// html[data-root-scrollbar] says the page's scrollbar takes room of its own.
// Its gutter then stays open for good (styles.css); where the bar takes none,
// no route cover opens one (styles-transition-cinema.css). Either way the page
// keeps its width under a cover, and Back returns to the exact place.
// A root resize is where the bar's room shows. The flag moves layout itself, so
// it waits for the next frame: set in the callback it would resize the root it
// reports on ("ResizeObserver loop"). The width is the report's own, for the
// same reason: Safari leaves what enters the page while a style sheet is on its
// way without a box, and reading clientWidth in the callback made it lay all of
// that out in the middle of the report.
export function watchRootScrollbar() {
  if (typeof ResizeObserver === "undefined") return () => {};
  const root = document.documentElement;
  let frame = 0;
  const observer = new ResizeObserver((entries) => {
    if (window.innerWidth - entries[entries.length - 1].contentRect.width < 1) return;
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
