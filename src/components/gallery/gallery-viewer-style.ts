import finishStylesheet from "@/styles-gallery-finish.css?url";
import viewerStylesheet from "@/styles-gallery-viewer.css?url&no-inline";

let delivery: { link: HTMLLinkElement; pending?: Promise<void> } | undefined;

/** The route's existing viewer styles remain usable if the optional sheet fails. */
export function prepareGalleryViewerStyle(): Promise<void> | null {
  const finishLink = Array.from(document.head.querySelectorAll('link[rel="stylesheet"]')).find(
    (link) => link.getAttribute("href") === finishStylesheet,
  );
  const current = delivery?.link.isConnected ? delivery : undefined;
  if (current && (!finishLink || current.link.nextElementSibling === finishLink)) {
    return current.pending ?? null;
  }
  if (current?.pending && finishLink) {
    document.head.insertBefore(current.link, finishLink);
    return current.pending;
  }

  const link = current?.link ?? document.createElement("link");
  if (!current) {
    link.rel = "stylesheet";
    link.href = viewerStylesheet;
  }
  let markLoaded = () => {};
  const pending = new Promise<void>((resolve) => {
    const finish = (loaded: boolean) => {
      window.clearTimeout(timer);
      link.onload = null;
      link.onerror = null;
      if (!loaded) link.remove();
      if (delivery?.link === link) delivery = loaded ? { link } : undefined;
      resolve();
    };
    const timer = window.setTimeout(() => finish(false), 3500);
    markLoaded = () => finish(true);
    link.onload = markLoaded;
    link.onerror = () => finish(false);
  });
  delivery = { link, pending };
  // Reordering a loaded link may temporarily detach its sheet. Observe that
  // load as well so a revisited viewer still waits for its original cascade.
  document.head.insertBefore(link, finishLink ?? null);
  if (link.sheet) {
    markLoaded();
    return null;
  }
  return pending;
}
