// Chrome on Linux sometimes loses a tap after the window changed size: the page
// is idle and drawing, but the touch never reaches it. On GitHub, 2026-12-27,
// that was 5 of 1153 taps sent at once and 2 of 2672 sent after this wait, so
// it makes the loss rarer, not impossible. No reader turns a phone and taps
// within a third of a second.
export async function setSettledSize(page, size) {
  await page.setViewportSize(size);
  await page.waitForFunction(
    ({ width, height }) => innerWidth === width && innerHeight === height,
    size,
  );
  await page.waitForFunction(() => {
    const frames = (window.__settledFrames ??= { seen: 0 });
    if (++frames.seen < 3) return false;
    delete window.__settledFrames;
    return true;
  });
  await page.waitForTimeout(300);
}

// A wait that ran out names no cause. Say which part of the page still
// answers; printed only after a failure, which stays one.
export async function describeStall(page) {
  const within = (work) =>
    Promise.race([
      Promise.resolve(work).catch((error) => `failed: ${String(error.message).split("\n")[0]}`),
      new Promise((resolve) => setTimeout(resolve, 2000, "no answer in 2 s")),
    ]);
  const [state, timer, frame] = await Promise.all([
    within(
      page.evaluate(() => ({
        path: location.pathname,
        size: [innerWidth, innerHeight],
        visibility: document.visibilityState,
        menuOpen: document.documentElement.hasAttribute("data-side-menu-open"),
        focus: document.activeElement?.className || document.activeElement?.tagName,
        uptimeMs: Math.round(performance.now()),
      })),
    ),
    within(page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 50, "runs")))),
    within(page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve("runs"))))),
  ]);
  console.error("Page after the failure:", JSON.stringify({ state, timer, frame }));
}
