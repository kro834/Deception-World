// Executed inside the browser by Playwright. Images remain eligible when a
// failed print is hidden over its fallback but still occupies the viewport.
export async function settleVisibleArtwork(timeoutMs = 5000) {
  async function within(promise, ms) {
    let timer;
    try {
      return await Promise.race([
        promise.then(
          () => true,
          () => false,
        ),
        new Promise((resolve) => {
          timer = setTimeout(() => resolve(false), ms);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }
  const visibleImages = () =>
    [...document.images].filter((img) => {
      const r = img.getBoundingClientRect();
      return (
        r.width &&
        r.height &&
        r.bottom > 0 &&
        r.right > 0 &&
        r.top < innerHeight &&
        r.left < innerWidth
      );
    });
  const fontsReady = document.fonts ? await within(document.fonts.ready, timeoutMs) : null;
  const deadline = performance.now() + timeoutMs;
  let visible = visibleImages();
  let decoded = false;
  while (performance.now() < deadline) {
    // A painted SSR placeholder is complete even before its ref assigns src.
    if (visible.every((img) => img.currentSrc && img.complete)) {
      const sources = visible.map((img) => img.currentSrc);
      const ready = await within(
        Promise.all(visible.map((img) => img.decode())),
        Math.max(1, deadline - performance.now()),
      );
      const current = visibleImages();
      if (
        current.length === visible.length &&
        current.every((img, i) => img === visible[i] && img.currentSrc === sources[i])
      ) {
        decoded = ready;
        break;
      }
    }
    await new Promise((resolve) =>
      setTimeout(resolve, Math.min(40, Math.max(1, deadline - performance.now()))),
    );
    visible = visibleImages();
  }
  const failures = visible.filter(
    (img) => img.currentSrc && img.complete && !img.naturalWidth,
  ).length;
  return {
    fontsReady,
    visibleImagesSettled: decoded && failures === 0,
    visibleImageCount: visible.length,
    visibleImageFailures: failures,
    visibleImagesAwaitingSource: visible.filter((img) => !img.currentSrc).length,
  };
}
