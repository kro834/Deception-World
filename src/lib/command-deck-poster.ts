// The dashboard and its document preload must ask for the same poster candidate.
// The 1024 px copy is the deck's own (webp q60 of the same print, 191 KB for
// 314): it is fetched beside the stylesheets, and the first paint waits for them. This module has no catalogue
// imports, so the route head can use it without pulling all the poster data in.
const prints = [
  ["/work-posters/world-1-384.webp", 384],
  ["/deception-world-poster-delivery-640.webp", 640],
  ["/deception-world-poster-delivery-720.webp", 720],
  ["/work-posters/world-1-1024.webp", 1024],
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
      'img[data-world-entry]',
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
    const need = Math.min(width, Math.ceil(slot * view.devicePixelRatio));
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

// The aperture is bounded by the column and by the height of the bay, branch
// for branch with the last blocks of styles-command-deck-works.css
// (--stage-art-height). Account for both, so a portrait on a phone does not
// request the same width as a landscape print.
// The document preload is always World. Other scenes can share its pixel dimensions.
export function commandDeckArtworkSizes(width: number, height: number, worldPrint = true) {
  const ratio = width / height;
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
    `(min-width: 1000px) and (orientation: landscape) and (pointer: fine) and (min-height: 560px) ${wide}`,
    `(min-width: 660px) and (orientation: portrait) ${upright}`,
    `(max-width: 359px) ${phone("calc(100vw - 24px)", 504, `min(${withReserve(212)}, ${px(234)})`, 60)}`,
    `(max-width: 659px) ${phone("92vw", 382, `min(${withReserve(162)}, calc(${px(595)} - ${svh(14)}))`)}`,
    `min(46vw, clamp(${px(240)}, ${svh(56)}, ${px(570)}))`,
  ].join(", ");
}

// Also embedded in the cacheable document. Keep this function self-contained.
export function drawWorldPoster(count: number, previous = -1, random = Math.random) {
  const skip = count > 1 && Number.isInteger(previous) && previous >= 0 && previous < count;
  const index = Math.floor(random() * (skip ? count - 1 : count));
  return skip && index >= previous ? index + 1 : index;
}

type WorldPrint = { alt: string; width: number; height: number; src: string; srcSet?: string; sizes: string };

// Run once in the document head, before the dashboard chunk is available.
// The CDN can serve the same public HTML to everyone. Neither a cookie nor
// a second request for the default print is needed for a fresh draw.
export function buildWorldPosterScript(prints: WorldPrint[]) {
  const sizes = [...new Set(prints.map((print) => print.sizes))];
  const candidates = prints.map((print) => ({ ...print, sizes: sizes.indexOf(print.sizes) }));
  const data = JSON.stringify({ candidates, sizes }).replaceAll("<", "\\u003c");
  return `(function (data, draw) {
    if (document.readyState !== "loading" || window.__dwPoster !== undefined) return;
    var last;
    try { last = JSON.parse(sessionStorage.getItem("dw-command-deck-selection-v1")); } catch {}
    var navigation = performance.getEntriesByType("navigation")[0];
    var back = navigation && navigation.type === "back_forward";
    if (last && (last.scene === 1 || last.scene === 2) &&
        (back || navigation?.type === "reload" || new URL(location.href).searchParams.get("view") === "works")) {
      window.__dwPoster = -1;
      return;
    }
    var previous = last && last.scene === 0 ? last.artwork : last && last.lastWorld;
    var count = data.candidates.length;
    var index = back && Number.isInteger(previous) && previous >= 0 && previous < count
      ? previous : draw(count, previous);
    window.__dwPoster = index;
    var print = data.candidates[index];
    var sizes = data.sizes[print.sizes];
    var preload = document.createElement("link");
    preload.rel = "preload";
    preload.as = "image";
    preload.fetchPriority = "low";
    preload.imageSizes = sizes;
    preload.imageSrcset = print.srcSet || print.src;
    document.head.appendChild(preload);
    function paint() {
      var image = document.querySelector("img[data-world-entry]");
      if (!image) return;
      observer.disconnect();
      if (image.hasAttribute("src")) return;
      // Give the frame the selected aspect ratio before the first paint.
      var panel = image.closest(".command-deck-work-panel");
      if (panel) panel.style.setProperty("--deck-art-ratio", (print.width / print.height).toFixed(4));
      image.width = print.width;
      image.height = print.height;
      image.alt = print.alt;
      image.sizes = sizes;
      image.srcset = print.srcSet || print.src;
      image.src = print.src;
    }
    var observer = new MutationObserver(paint);
    observer.observe(document, { childList: true, subtree: true });
    document.addEventListener("DOMContentLoaded", function () { observer.disconnect(); }, { once: true });
    paint();
  })(${data}, ${drawWorldPoster.toString()});`;
}
