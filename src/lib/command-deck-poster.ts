// The dashboard and its document preload must ask for the same poster candidate.
// Its source remains the existing delivery asset. This module has no catalogue
// imports, so the route head can use it without pulling all the poster data in.
const prints = [
  ["/work-posters/world-1-384.webp", 384],
  ["/deception-world-poster-delivery-640.webp", 640],
  ["/deception-world-poster-delivery-720.webp", 720],
  ["/deception-world-poster-delivery.webp", 1024],
] as const;

const printSources = (minimum: number) =>
  prints
    .filter(([, width]) => width >= minimum)
    .map(([path, width]) => `${path} ${width}w`)
    .join(", ");

export const COMMAND_DECK_LEAD_POSTER = {
  src: "/deception-world-poster-delivery.webp",
  width: 1024,
  height: 1536,
  fallbackSrc: "/deception-world-poster-delivery-640.webp",
  previewSrc: "/work-posters/world-1-112.webp",
  smallestSrc: prints[0][0],
  srcSet: printSources(0),
} as const;

// Once the lead and the tab share a loaded print, keep it available across
// a smaller aperture. Dropping to a smaller file can make both images
// revalidate the original independently when the viewport grows again.
// Keep every larger candidate available to the size observer.
export function retainCommandDeckLead(image: HTMLImageElement) {
  const source = image.currentSrc || image.src || COMMAND_DECK_LEAD_POSTER.fallbackSrc;
  if (!image.currentSrc || !image.srcset) return source;
  const selected = prints.find(([path]) => source.endsWith(path));
  if (selected === prints[0]) return source;
  if (selected && image.srcset.includes(`${selected[0]} ${selected[1]}w`)) {
    const sources = printSources(selected[1]);
    if (image.srcset !== sources) image.srcset = sources;
    // A rotation can temporarily pair the old viewport width with the new
    // height. Once decoded, let the measured aperture below own upgrades
    // instead of fetching a larger print for that intermediate viewport.
    const view = image.ownerDocument?.defaultView;
    if (view?.ResizeObserver && selected[1] < COMMAND_DECK_LEAD_POSTER.width) {
      const slot = Math.floor(selected[1] / view.devicePixelRatio) + "px";
      if (image.sizes !== slot) image.sizes = slot;
    }
  }
  return source;
}

// Share the document's selected lead while its image cache is still being
// built. Giving the same URL to the cover after window.load can revalidate it.
export function shareCommandDeckDocumentLead(document: Document) {
  if (document.readyState === "complete") return;

  const share = () => {
    const lead = document.querySelector<HTMLImageElement>(
      '[data-artwork-id="world-0"] .artwork-stage__image--current:not([aria-hidden]) img',
    );
    if (!lead?.complete || !lead.naturalWidth || !lead.currentSrc) return;
    const cover = document.querySelector<HTMLImageElement>("#command-deck-tab-world .command-deck-work-cover");
    // The server preview has only src. A client-rendered cover already has
    // its own source handling, and a recovered cover has a different source.
    if (!cover || cover.getAttribute("src") !== COMMAND_DECK_LEAD_POSTER.previewSrc ||
        cover.getAttribute("srcset") !== null) return;
    stop();
    cover.src = retainCommandDeckLead(lead);
  };
  const stop = () => {
    document.removeEventListener("load", share, { capture: true });
    document.defaultView?.removeEventListener("load", stop);
  };
  document.addEventListener("load", share, { capture: true });
  document.defaultView?.addEventListener("load", stop, { once: true });
  share();
}

// WebKit can retain the landscape print after the aperture grows again.
// Keep native selection and the preloaded file unless a completed image is
// actually short of pixels. naturalWidth is density-corrected, so use the
// selected file's descriptor for this comparison.
export function observeCommandDeckLead(image: HTMLImageElement) {
  const view = image.ownerDocument.defaultView;
  if (!view?.ResizeObserver) return;
  const { width, height } = COMMAND_DECK_LEAD_POSTER;
  let slot = 0;
  let timer = 0;
  const upgrade = () => {
    if (!slot || !image.complete || !image.naturalWidth || !image.currentSrc) return;
    const current = prints.find(([path]) => image.currentSrc.endsWith(path));
    // As in the sizes: two pixels to the point are enough on a phone.
    const density = view.innerWidth < 660 ? Math.min(2, view.devicePixelRatio) : view.devicePixelRatio;
    const need = Math.min(width, Math.ceil(slot * density));
    if (!current || current[1] >= need) return;
    const sources = printSources(need);
    if (image.srcset !== sources) image.srcset = sources;
  };
  // Turning a tablet lays the page out with the new height and the old width
  // for a moment. An upgrade is never taken back, so wait for the size to hold.
  const observer = new view.ResizeObserver(([entry]) => {
    const box = entry.contentRect;
    slot = Math.min(box.width, (box.height * width) / height);
    view.clearTimeout(timer);
    timer = view.setTimeout(upgrade, 150);
  });
  // A load can precede the resize notification on rotation. Ask for fresh
  // geometry even if a request was pending at the last measurement.
  const remeasure = () => {
    observer.unobserve(image);
    observer.observe(image);
  };
  observer.observe(image);
  image.addEventListener("load", remeasure);
  return () => {
    observer.disconnect();
    view.clearTimeout(timer);
    image.removeEventListener("load", remeasure);
  };
}

// World's three prints, by their pixel size: that scene has a bay of its own.
const WORLD_PRINTS = ["1024x1536", "1672x941", "960x1280"];

// The aperture is bounded by the column and by the height of the bay, branch
// for branch with the last blocks of styles-command-deck-works.css
// (--stage-art-height). Account for both, so a portrait on a phone does not
// request the same width as a landscape print.
export function commandDeckArtworkSizes(width: number, height: number) {
  const ratio = width / height;
  const worldPrint = WORLD_PRINTS.includes(`${width}x${height}`);
  const px = (value: number) => `${Math.ceil(value * ratio)}px`;
  // Chromium's mobile preload scanner can overestimate svh before layout and
  // fetch a larger candidate too. Once laid out, svh is already at most vh.
  const svh = (value: number) => {
    const scaled = +(value * ratio).toFixed(2);
    return `min(${scaled}svh, ${scaled}vh)`;
  };
  const withReserve = (reserve: number) => `calc(${svh(100)} - ${px(reserve)})`;
  // Phones. World's print takes what the tabs leave of the shortest window, or
  // of a tall one what the title and the links leave.
  const phone = (column: string, words: number, door: string, share = 69) =>
    worldPrint
      ? `min(${column}, max(${withReserve(words)}, ${door}))`
      : `min(${column}, ${+(share * ratio).toFixed(2)}vw, clamp(${px(145)}, ${withReserve(396)}, ${px(325)}))`;
  // A sharp phone shows no more of a print past two pixels to the point; this
  // keeps an iPhone on the 640 px copy.
  const sharp = (query: string, size: string) => [
    `${query} and (min-resolution: 2.6dppx) calc(${size} * 0.62)`,
    `${query} ${size}`,
  ];
  // The wide stage and the upright tablet. World's bay is 2:3.
  const bayRatio = Math.min(ratio, 2 / 3);
  const wide = worldPrint
    ? `min(44vw, calc(${+(100 * bayRatio).toFixed(2)}svh - ${Math.floor(77 * bayRatio)}px))`
    : `min(52.8vw, 1028px, calc(${+(100 * ratio).toFixed(2)}svh - ${px(336)}))`;
  const upright = worldPrint
    ? `min(54vw, calc(${+(100 * bayRatio).toFixed(2)}svh - ${Math.floor(330 * bayRatio)}px))`
    : `min(92vw, ${+(69 * ratio).toFixed(2)}vw, clamp(${px(240)}, ${withReserve(562)}, ${px(700)}))`;
  return [
    `(min-width: 560px) and (orientation: landscape) and (max-height: 500px) min(44vw, clamp(${px(96)}, ${svh(32)}, ${px(150)}))`,
    `(min-width: 1000px) and (orientation: landscape) and (min-height: 660px) ${wide}`,
    `(min-width: 660px) and (orientation: portrait) ${upright}`,
    ...sharp("(max-width: 359px)", phone("calc(100vw - 24px)", 504, `min(${withReserve(212)}, ${px(234)})`, 60)),
    ...sharp("(max-width: 659px)", phone("92vw", 382, `min(${withReserve(162)}, calc(${px(595)} - ${svh(14)}))`)),
    `min(46vw, clamp(${px(240)}, ${svh(56)}, ${px(570)}))`,
  ].join(", ");
}
