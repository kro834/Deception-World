/** Keep a comparison's chosen form below its own sticky bar. */
export function revealSagaFormTab(tabId: string, keyboard: boolean) {
  requestAnimationFrame(() => {
    const tab = document.getElementById(tabId);
    const rail = tab?.closest('[role="tablist"]');
    const header = rail?.closest(".rxs-page")?.querySelector(".rxs-local-nav");
    if (!tab || !rail) return;

    scrollBy({
      top: rail.getBoundingClientRect().top - (header?.getBoundingClientRect().bottom ?? 0) - 12,
      behavior: "instant",
    });
    if (keyboard) tab.focus({ preventScroll: true });
  });
}
