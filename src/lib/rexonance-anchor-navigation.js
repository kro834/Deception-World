/** Re-resolve a clicked chapter against the current layout. WebKit can
 * retain pre-rotation fragment geometry even after the focus scroll settles.
 * Native navigation owns the URL, history and focus. A long chapter may
 * opt specific headings into realignment when late fonts reflow the page. */
export function mountRexonanceAnchorNavigation(root, environment = window, resizeSelector) {
  if (!root || typeof environment.requestAnimationFrame !== "function") return () => {};
  let frame = null;
  let retry = null;
  let sizeObserver = null;
  let disposed = false;
  let observedHash = null;
  const checkHash = () => {
    if (environment.location.hash !== observedHash) cancel();
  };
  const cancel = () => {
    if (frame !== null) environment.cancelAnimationFrame(frame);
    frame = null;
    if (retry !== null) environment.clearTimeout(retry);
    retry = null;
    if (sizeObserver) {
      sizeObserver.disconnect();
      sizeObserver = null;
      delete root.dataset.fragmentRealigning;
      observedHash = null;
      environment.removeEventListener("hashchange", checkHash);
    }
  };
  const followResize = (target) => {
    if (!resizeSelector || !target?.matches(resizeSelector) || !environment.ResizeObserver) return;
    observedHash = environment.location.hash;
    root.dataset.fragmentRealigning = "true";
    sizeObserver = new environment.ResizeObserver(() => {
      if (disposed || environment.location.hash !== observedHash || !root.contains(target)) return cancel();
      const margin = parseFloat(environment.getComputedStyle(target).scrollMarginTop) || 0;
      const drift = target.getBoundingClientRect().top - margin;
      if (Math.abs(drift) > 1) environment.scrollBy({ top: drift, behavior: "instant" });
    });
    sizeObserver.observe(root);
    environment.addEventListener("hashchange", checkHash, { passive: true });
  };
  const click = (event) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    const link = event.target?.closest?.('a[href^="#"]');
    if (!link || !root.contains(link) || link.hasAttribute("download")) return;
    const targetWindow = link.getAttribute("target");
    if (targetWindow && targetWindow !== "_self") return;
    let id;
    try {
      id = decodeURIComponent(link.getAttribute("href").slice(1));
    } catch {
      return;
    }
    if (!id) return;
    cancel();
    const align = (final) => {
      if (disposed || event.defaultPrevented || root.isConnected === false) return;
      try {
        if (decodeURIComponent(environment.location.hash.slice(1)) !== id) return;
      } catch {
        return;
      }
      const target = root.ownerDocument.getElementById(id);
      if (!target || !root.contains(target)) return;
      const margin = parseFloat(environment.getComputedStyle(target).scrollMarginTop) || 0;
      const drift = target.getBoundingClientRect().top - margin;
      if (final && Math.abs(drift) <= 1) return;
      environment.scrollTo({
        top: environment.scrollY + drift,
        left: environment.scrollX,
        behavior: final ? "instant" : "auto",
      });
      followResize(target);
    };
    frame = environment.requestAnimationFrame(() => {
      frame = null;
      align(false);
    });
    // WebKit can commit the fragment after the first frame or abort its
    // jump at the previous chapter. Check once, only for this native click.
    if (root.classList?.contains("rxs-rexonance-page")) {
      retry = environment.setTimeout(() => {
        retry = null;
        if (frame !== null) environment.cancelAnimationFrame(frame);
        frame = null;
        align(true);
      }, 300);
    }
  };
  const interrupts = ["wheel", "touchmove", "pointerdown", "keydown", "blur", "pagehide"];
  // A native fragment can receive focus before the route hydrates.
  const focused = root.ownerDocument.activeElement;
  if (resizeSelector && focused?.id && environment.location.hash === "#" + focused.id && root.contains(focused))
    followResize(focused);
  root.addEventListener("click", click, { capture: true, passive: true });
  for (const name of interrupts) environment.addEventListener(name, cancel, { passive: true });
  return () => {
    disposed = true;
    cancel();
    root.removeEventListener("click", click, true);
    for (const name of interrupts) environment.removeEventListener(name, cancel);
  };
}
