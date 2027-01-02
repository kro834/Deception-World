// Right-sized candidates for small image slots: the World episode cards, the
// six-manager cards and the Zeus button. The smaller files are made by
// scripts/build-thumbnail-variants.mjs (`build: true`); the largest candidate
// of each set is the file the slot loaded before.
//
// `sizes` is the CSS width each image needs in its slot at every layout
// (measured at 320-1920 px). The slots crop with object-fit: cover, so an
// image wider than its slot needs the slot's height times its aspect ratio,
// not the slot's width; max() says so. An engine that cannot read max() in
// `sizes` falls back to 100vw and the largest candidate, the file it loaded
// before. A 360 px Galaxy (DPR 3) now decodes an episode at 900 px wide
// instead of 1086-1448 px, and a manager card at 480 px instead of 640 px.

// `from`: a larger supplied file of the same picture to draw the variant from
// (the card's own source is narrower than the step it serves).
type Variant = { path: string; width: number; build?: boolean; from?: string; quality?: number };
type ImageSet = { source: string; variants: Variant[]; fallback?: string };
type EpisodeImageSet = Omit<ImageSet, "variants"> & { heroAspect?: number; variants: (Variant & { heroOnly?: true })[] };

const launcher = (stem: string, source = `${stem}.webp`): ImageSet => ({
  source,
  variants: [240, 400].map((width) => ({ path: `${stem}-${width}.webp`, width, build: true })),
});
export const LAUNCHER_TILE_IMAGES: Record<string, ImageSet> = {
  // The owner's portrait of 2026-12-23 stands for サーガ wherever a rider is picked.
  "/riders/saga": launcher("/rider-saga-portrait-20261223"),
  "/riders/realm": launcher("/rider-realm"),
  "/riders/lore": launcher("/rider-loa"),
  "/riders/vandal": launcher("/rider-vandal-thumbnail-20260827"),
  "/riders/leddic": launcher("/rider-leddic-home"),
  "/riders/argenome": launcher("/rider-algenome"),
  "/riders/over-zeztz": launcher("/rider-over-zeztz-thumbnail-20260829"),
  "/riders/cipher": launcher("/rider-cipher-thumbnail-20260825"),
  ...Object.fromEntries(
    [
      ["/managers/zeus", "/manager-zeus-detail"],
      ["/managers/rex-loi", "/manager-rex-loi"],
      ["/managers/shuza", "/manager-shuza"],
      ["/managers/lejas", "/manager-lejas"],
      ["/managers/opus", "/manager-opus"],
      ["/managers/reemu", "/manager-reemu"],
      ["/characters/terra", "/character-terra"],
      ["/characters/luna", "/character-luna"],
      ["/characters/yoake-mamori", "/character-yoake-mamori-delivery"],
    ].map(([route, stem]) => [
      route,
      {
        source: `${stem}.webp`,
        variants: [{ path: `${stem}-240.webp`, width: 240, build: true }],
      },
    ]),
  ),
};

export function launcherTile(route: string | null) {
  return route ? LAUNCHER_TILE_IMAGES[route]?.variants[0].path : undefined;
}

// 02 RIDERS and its warm-up share these files. On phones the panel is at
// most 470px tall. Portraits cover it with at most 470 × 4/5 = 376px of
// width or the panel width (inside the page gutters). Keep the 720px WebP
// for Lore's square art (it covers the full height) and for Realm's detail.
const riderPanelSets = new Map<string, { small: string; srcSet: string }>();
for (const id of ["saga", "vandal", "leddic", "argenome", "over-zeztz", "cipher"]) {
  const { source, variants } = LAUNCHER_TILE_IMAGES[`/riders/${id}`];
  const small = variants.find((variant) => variant.width === 400);
  if (small) {
    riderPanelSets.set(source, {
      small: small.path,
      srcSet: `${small.path} 400w, ${source} 720w`,
    });
  }
}

const riderWebp = (source: string) => source.replace(/\.jpe?g$/i, ".webp");

export function riderArtCandidates(source: string) {
  const full = riderWebp(source);
  const srcSet = riderPanelSets.get(full)?.srcSet;
  return srcSet ? { srcSet, sizes: "(max-width: 560px) max(380px, 94vw), 100vw" } : { srcSet: full };
}

// Retry only a failed 400w selection on the visible panel. Switching to its
// single WebP prevents a retry loop and preserves the JPEG src for the crop.
export function recoverRiderArt(image: HTMLImageElement) {
  const full = riderWebp(image.getAttribute("src") ?? "");
  const set = riderPanelSets.get(full);
  if (!set || image.srcset !== set.srcSet || image.currentSrc !== new URL(set.small, image.baseURI).href)
    return;
  image.srcset = full;
  image.removeAttribute("sizes");
}

const episode = (
  source: string,
  full: string,
  fullWidth: number,
  heroHeight?: number,
  hero?: { path: string; width: number; quality: number },
): EpisodeImageSet => {
  const stem = full.replace(/\.webp$/, "");
  return {
    source,
    heroAspect: heroHeight === undefined ? undefined : fullWidth / heroHeight,
    variants: [
      { path: `${stem}-600.webp`, width: 600, build: true },
      { path: `${stem}-900.webp`, width: 900, build: true },
      ...(hero ? [{ ...hero, build: true, heroOnly: true as const }] : []),
      { path: full, width: fullWidth },
    ],
  };
};

export const EPISODE_THUMBNAILS: Record<string, EpisodeImageSet> = {
  "/episode-01-hide-and-seek.jpeg": episode(
    "/episode-01-hide-and-seek.jpeg",
    "/episode-01-hide-and-seek-delivery.webp",
    1086,
    1448,
  ),
  "/episode-02-legends.jpeg": episode(
    "/episode-02-legends.jpeg",
    "/episode-02-legends-delivery.webp",
    1448,
    1086,
  ),
  "/episode-03-deception-world.jpeg": episode(
    "/episode-03-deception-world.jpeg",
    "/episode-03-deception-world-delivery.webp",
    1086,
    1448,
  ),
  "/episode-04-kill.jpeg": episode("/episode-04-kill.jpeg", "/episode-04-kill-delivery.webp", 1122, 1402),
  "/episode-05-farce.jpeg": episode(
    "/episode-05-farce.jpeg",
    "/episode-05-farce-delivery.webp",
    1200,
  ),
  // 2026-11-28: the owner's EP5 and EP6 thumbnails (EP6 is REXONANCE); the
  // unused EP6 DEUS file takes no slot here any more.
  "/episode-05-arrival.webp": episode("/episode-05-arrival.webp", "/episode-05-arrival.webp", 1536, 1024),
  "/episode-06-rexonance.webp": episode(
    "/episode-06-rexonance.webp",
    "/episode-06-rexonance.webp",
    1672,
    941,
    { path: "/episodes/06/cover-1344.webp", width: 1344, quality: 0.81 },
  ),
  "/episode-07-ragnarok.webp": episode(
    "/episode-07-ragnarok.webp",
    "/episode-07-ragnarok.webp",
    1536,
    1024,
    { path: "/episodes/07/cover-1344.webp", width: 1344, quality: 0.8 },
  ),
  "/manager-rex-loi.webp": {
    source: "/manager-rex-loi.webp",
    heroAspect: 1024 / 1536,
    variants: [
      { path: "/manager-rex-loi-240.webp", width: 240 },
      { path: "/manager-rex-loi-720.webp", width: 720 },
      { path: "/manager-rex-loi.webp", width: 1024 },
    ],
  },
};

// Card slots: phones calc(100vw - 84px) by 169-181 px; 561-700 px about
// 240 x 180; wider layouts up to 853 x 639 (landscape artwork is
// height-bound there).
export const EPISODE_THUMBNAIL_SIZES =
  "(max-width: 560px) calc(100vw - 84px), (max-width: 700px) 280px, min(76vw, 960px)";

const manager = (stem: string, fullWidth: number): ImageSet => ({
  source: `${stem}.jpeg`,
  variants: [
    { path: `${stem}-480.webp`, width: 480, build: true },
    { path: `${stem}.webp`, width: fullWidth, build: true },
  ],
});

// Zeus's landscape art covers the ring by height. Keep the 960px step from
// the larger supplied picture for high-density screens.
const zeusCard = manager("/manager-zeus-thumb", 640);
zeusCard.variants.push({
  path: "/manager-zeus-thumb-960.webp",
  width: 960,
  build: true,
  from: "/manager-zeus.jpeg",
});

// Opus's launcher is the same artwork. Reuse its 240px file without
// rebuilding it from the card's smaller JPEG.
const opusCard = manager("/manager-opus-thumb", 640);
const opusTile = LAUNCHER_TILE_IMAGES["/managers/opus"].variants[0];
opusCard.variants.unshift({ path: opusTile.path, width: opusTile.width });

export const MANAGER_THUMBNAILS: Record<string, ImageSet & { aspect: number }> = {
  zeus: { ...zeusCard, aspect: 640 / 497 },
  "rex-loi": { ...manager("/manager-rex-loi-thumb", 640), aspect: 640 / 960 },
  shuza: { ...manager("/manager-shuza-thumb", 640), aspect: 640 / 913 },
  "lejas-portrait": { ...manager("/manager-lejas-portrait-thumb", 640), aspect: 640 / 799 },
  opus: { ...opusCard, aspect: 640 / 851 },
  reemu: { ...manager("/manager-reemu-thumb", 540), aspect: 540 / 960 },
};

// A portrait hero's sizes (phones 92vw, then 46vw, at most 520 px). Named for
// シエル's former page (removed 2026-11-30); the partner and related portraits
// still use it (dossier-images.ts).
export const CIEL_PORTRAIT_SIZES = "(max-width: 760px) 92vw, (max-width: 1120px) 46vw, 520px";

// The World cast wall (04 CAST FILES) shares its portrait selection with
// the quote chips and the 05 ID photo. scripts/build-card-variants.mjs
// draws the 360 and 720px steps from the supplied pictures. Keep the full
// files available for high-density displays.
// A source without a delivery copy gets one at its own width (`build`).
// `sourceWidth`: a supplied file wider than its delivery copy adds a step at
// its own width (a WebP re-encode of the supplied pixels).
const portrait = (
  source: string,
  full: string,
  fullWidth: number,
  buildFull = false,
  sourceWidth = 0,
): ImageSet => {
  const stem = full.replace(/\.webp$/, "");
  return {
    source,
    variants: [
      { path: `${stem}-360.webp`, width: 360, build: true },
      // A source not much wider than 720 px serves that step itself.
      ...(fullWidth >= 840 ? [{ path: `${stem}-720.webp`, width: 720, build: true }] : []),
      { path: full, width: fullWidth, ...(buildFull ? { build: true } : null) },
      ...(sourceWidth > fullWidth
        ? [{ path: `${stem}-${sourceWidth}.webp`, width: sourceWidth, build: true }]
        : []),
    ],
  };
};

/* Keyed by the URL the tile's `src` keeps. */
export const PORTRAIT_THUMBNAILS: Record<string, ImageSet> = {
  "/civilian-yuma-20260826.jpeg": portrait(
    "/civilian-yuma-20260826.jpeg",
    "/civilian-yuma-20260826-delivery.webp",
    960,
  ),
  "/civilian-bell-20260826.jpeg": portrait(
    "/civilian-bell-20260826.jpeg",
    "/civilian-bell-20260826-delivery.webp",
    853,
  ),
  "/civilian-lore.jpeg": portrait("/civilian-lore.jpeg", "/civilian-lore-delivery.webp", 1200),
  "/civilian-leddic.jpeg": portrait(
    "/civilian-leddic.jpeg",
    "/civilian-leddic-delivery.webp",
    1086,
  ),
  "/civilian-naikami-chigiri.jpeg": portrait(
    "/civilian-naikami-chigiri.jpeg",
    "/civilian-naikami-chigiri-delivery.webp",
    1050,
    true,
  ),
  "/civilian-argenome.jpeg": portrait(
    "/civilian-argenome.jpeg",
    "/civilian-argenome-delivery.webp",
    1102,
  ),
  "/character-james-20260829.webp": portrait(
    "/character-james-20260829.jpg",
    "/character-james-20260829.webp",
    720,
  ),
  "/character-luna.webp": portrait("/character-luna.jpeg", "/character-luna.webp", 1028),
  // テラ's supplied JPEG is 1470 px wide; her delivery file was drawn at 1080, which
  // her dossier hero (662 px at 1440 x 900) enlarges 1.3 times at DPR 2.
  "/character-terra.webp": portrait(
    "/character-terra.jpeg",
    "/character-terra.webp",
    1080,
    false,
    1470,
  ),
  "/character-yoake-mamori.jpeg": portrait(
    "/character-yoake-mamori.jpeg",
    "/character-yoake-mamori-delivery.webp",
    736,
    true,
  ),
};

// The 04 rings (styles-ring-world.css) are 82% of their column, at most
// 260px even with PROFILE open. After the 7px inset on each side and up to
// 1.3× zoom, the largest face is 320px. At 320px an open profile spans
// the row (221–287px of image). Keep 2x phones above the 360w cutoff
// even where 56vw alone gives 179.2px. Quotes and the ID reuse this file.
export const PORTRAIT_THUMBNAIL_SIZES =
  "(max-width: 559px) max(56vw, 184px), (max-width: 899px) 37vw, (max-width: 1099px) 29vw, min(28.3vw, 340px)";

export function portraitThumbnail(source: string) {
  const set = PORTRAIT_THUMBNAILS[source];
  return set ? { srcSet: srcSet(set), sizes: PORTRAIT_THUMBNAIL_SIZES } : {};
}

// The console fits the entire drawing, so delivery also needs the height.
// Keep the Dream page's copy and other route data out of this shared module.
const DREAM_POSTER_SOURCES = [
  ["/dream-chapter-poster-01.jpeg", 1126, 1397],
  ["/dream-chapter-poster-02.jpeg", 1024, 1536],
  ["/dream-chapter-poster-03.jpeg", 1448, 1086],
  ["/dream-chapter-poster-04.jpeg", 1448, 1086],
  ["/dream-chapter-poster-05.jpeg", 1448, 1086],
  ["/dream-chapter-poster-06.jpeg", 1086, 1448],
  ["/dream-chapter-poster-07.jpeg", 1024, 1535],
  ["/dream-chapter-poster-08.jpeg", 1086, 1448],
  ["/dream-chapter-poster-09.jpeg", 1024, 1280],
  ["/dream-chapter-poster-10.jpeg", 1280, 720],
  ["/dream-chapter-poster-11.jpeg", 1280, 960],
  ["/dream-chapter-poster-12.jpeg", 1254, 1254],
  ["/dream-chapter-poster-13.jpeg", 1280, 853],
  ["/dream-chapter-poster-14.jpeg", 1280, 723],
  ["/dream-chapter-poster-15.jpeg", 1280, 720],
] as const;

// The World hero's poster deck turns every 5.2s and fetches the next poster:
// 32 supplied JPEGs of 225-800 KB (11.9 MB for the round). The same file
// fills the full-bleed hero backdrop, so each poster is fetched once, at its
// own width. It gains a WebP delivery copy of the same pixels (a re-encode by
// scripts/build-card-variants.mjs, 3-5 times smaller), used for both src and
// the 1x srcset so warmups and DOM updates select the same resource. The first
// poster keeps its delivery file, which the opening's handoff and the route
// preload share, and the two rider key visuals reuse the rider panel's WebPs.
const POSTER_SOURCES: readonly (readonly [string, number, number?])[] = [
  ["/poster-card-03.jpeg", 1086],
  ["/poster-card-04.jpeg", 1023],
  ["/poster-card-05.jpeg", 1086],
  ["/poster-card-06.jpeg", 1086],
  ["/poster-card-07.jpeg", 1254],
  ["/poster-card-08.jpeg", 1254],
  ["/poster-card-10.jpeg", 1122],
  ["/poster-card-11.jpeg", 1122],
  ["/poster-card-12.jpeg", 1122],
  ["/poster-card-13.jpeg", 1086],
  ["/poster-card-14.jpeg", 1086],
  ["/poster-card-15.jpeg", 1536],
  ["/poster-card-16.jpeg", 1672],
  ["/poster-card-17.jpeg", 960],
  ["/poster-card-19.jpeg", 1280],
  ["/poster-card-20.jpeg", 1024],
  ["/poster-card-21.jpeg", 1280],
  ["/poster-card-22.jpeg", 853],
  ["/poster-card-23.jpeg", 1024],
  ["/poster-card-24.jpeg", 960],
  ["/poster-card-25.jpeg", 861],
  ["/poster-card-26.jpeg", 1024],
  ["/poster-card-27.jpeg", 1122],
  ["/poster-card-28.jpeg", 1024],
  ["/poster-card-29.jpeg", 1024],
  ["/poster-card-30.jpeg", 1023],
  ["/poster-card-31.jpeg", 1122],
  ["/poster-card-32-20260825.jpeg", 1122],
  ["/poster-card-33.jpeg", 1122],
  ...DREAM_POSTER_SOURCES,
];

export const POSTER_IMAGES: Record<string, ImageSet> = {
  "/deception-world-poster-delivery.webp": {
    // Derive each delivery directly from the supplied master so regeneration
    // does not resize or encode a previously lossy delivery image.
    source: "/deception-world-poster.webp",
    variants: [
      { path: "/deception-world-poster-delivery-640.webp", width: 640, build: true, quality: 0.78 },
      { path: "/deception-world-poster-delivery-720.webp", width: 720, build: true, quality: 0.78 },
      { path: "/deception-world-poster-delivery.webp", width: 1024, build: true },
    ],
  },
  ...Object.fromEntries(
    POSTER_SOURCES.map(([source, width]) => [
      source,
      {
        source,
        variants: [{ path: source.replace(/\.jpe?g$/, "-delivery.webp"), width, build: true }],
      },
    ]),
  ),
  "/rider-saga-rexonance-thumbnail-20260827.jpeg": {
    source: "/rider-saga-rexonance-thumbnail-20260827.jpeg",
    variants: [{ path: "/rider-saga-rexonance-thumbnail-20260827.webp", width: 680 }],
  },
  "/rider-vandal-thumbnail-20260827.jpeg": {
    source: "/rider-vandal-thumbnail-20260827.jpeg",
    variants: [{ path: "/rider-vandal-thumbnail-20260827.webp", width: 720 }],
  },
};

// The largest delivered logo is the fallback for the programme's width set.
export const TITLE_LOGO_IMAGES: Record<string, ImageSet> = {
  "/dream-chapter-logo.jpeg": {
    source: "/dream-chapter-logo.jpeg",
    variants: [{ path: "/dream-chapter-logo-delivery.webp", width: 960, build: true }],
  },
};

// Width sets are used by the Dream programme only. The screening room keeps
// the full delivery image for zoom. New files are derived from the supplied
// masters by scripts/build-card-variants.mjs.
const dreamPrint = (number: string, width: number, steps: number[] = []): ImageSet => {
  const stem = `/dream-chapter-poster-${number}`;
  return {
    source: `${stem}.jpeg`,
    variants: [
      { path: `/dream-chapter-poster-thumb-${number}.jpeg`, width: number === "09" ? 256 : 320 },
      ...steps.map((step) => ({ path: `${stem}-${step}.webp`, width: step, build: true })),
      { path: `${stem}-delivery.webp`, width },
    ],
  };
};

// The Gallery already delivers these same uncropped illustrations. Reuse its
// verified reprints rather than storing or encoding the artwork a second time.
// The last candidate stays the exact file used in the full-resolution viewer.
function galleryDreamPrint(
  number: string,
  width: number,
  gallery: string,
  steps: number[],
  localSteps?: number[],
): ImageSet {
  const set = dreamPrint(number, width, localSteps);
  return {
    source: set.source,
    variants: [
      ...steps.map((step) => ({ path: `/gallery/${gallery}-${step}.webp`, width: step })),
      ...(localSteps ? set.variants : [set.variants.at(-1)!]),
    ].sort((a, b) => a.width - b.width),
  };
}

export const DREAM_PROGRAMME_PRINTS: Record<string, ImageSet> = {
  "/dream-chapter-poster-01.jpeg": {
    source: "/dream-chapter-poster-01.jpeg",
    variants: [
      { path: "/dream-chapter-poster-thumb-01-480.webp", width: 480 },
      { path: "/dream-chapter-poster-thumb-01-720.webp", width: 720 },
      { path: "/dream-chapter-poster-01-delivery.webp", width: 1126 },
    ],
  },
  "/dream-chapter-poster-02.jpeg": galleryDreamPrint("02", 1024, "g48", [288, 480, 853]),
  "/dream-chapter-poster-03.jpeg": galleryDreamPrint("03", 1448, "g54", [288, 480, 900, 1280]),
  "/dream-chapter-poster-04.jpeg": dreamPrint("04", 1448, [768]),
  "/dream-chapter-poster-05.jpeg": {
    source: "/dream-chapter-poster-05.jpeg",
    variants: [
      { path: "/work-posters/dream-1-384.webp", width: 384 },
      { path: "/dream-chapter-poster-05-768.webp", width: 768, build: true },
      { path: "/dream-chapter-poster-05-1088.webp", width: 1088, build: true },
      { path: "/dream-chapter-poster-05-delivery.webp", width: 1448 },
    ],
  },
  "/dream-chapter-poster-06.jpeg": galleryDreamPrint("06", 1086, "g64", [288, 480, 900, 960]),
  // g61-853 has a slightly different aspect ratio; keep the original at that density.
  "/dream-chapter-poster-07.jpeg": galleryDreamPrint("07", 1024, "g61", [288, 480]),
  "/dream-chapter-poster-08.jpeg": dreamPrint("08", 1086),
  "/dream-chapter-poster-09.jpeg": dreamPrint("09", 1024),
  // g65 and g49 were printed from the exact supplied JPEGs. Keep the local
  // 320/768 steps between Gallery reprints, and the original zoom delivery.
  "/dream-chapter-poster-10.jpeg": galleryDreamPrint("10", 1280, "g65", [480, 900], [768]),
  "/dream-chapter-poster-11.jpeg": dreamPrint("11", 1280),
  "/dream-chapter-poster-12.jpeg": dreamPrint("12", 1254),
  "/dream-chapter-poster-13.jpeg": dreamPrint("13", 1280, [768]),
  "/dream-chapter-poster-14.jpeg": galleryDreamPrint("14", 1280, "g49", [480, 900], [768]),
  "/dream-chapter-poster-15.jpeg": dreamPrint("15", 1280),
};
export const DREAM_PROGRAMME_LOGO: ImageSet = {
  source: "/dream-chapter-logo.jpeg",
  variants: [
    ...[256, 480, 640].map((width) => ({ path: `/dream-chapter-logo-${width}.webp`, width, build: true })),
    { path: "/dream-chapter-logo-delivery.webp", width: 960 },
  ],
};
export const DREAM_PROGRAMME_TABS = Array.from({ length: 15 }, (_, index) => {
  const number = String(index + 1).padStart(2, "0");
  const source = `/dream-chapter-poster-${number}.jpeg`;
  const stem = `/dream-chapter-poster-thumb-${number}`;
  const fallback = `${stem}.jpeg`;
  // The three widescreen posters are cropped to tall tabs. At 390px
  // and DPR 3 the painted width exceeds 520px. Reuse the programme's
  // existing medium prints, keeping full zoom deliveries out of the rail.
  const wide = number === "10" || number === "14"
    ? DREAM_PROGRAMME_PRINTS[source].variants
        .filter(({ width }) => width === 480 || width === 768)
        .map(({ path, width }) => ({ path, width }))
    : number === "15" ? [{ path: `${stem}-768.webp`, width: 768, build: true }] : [];
  return {
    source,
    fallback,
    variants: [
      { path: `${stem}-192.webp`, width: 192, build: true },
      // The cover's 384px print is both smaller and sharper than its 320px JPEG.
      number === "05"
        ? DREAM_PROGRAMME_PRINTS[source].variants[0]
        : { path: fallback, width: number === "09" ? 256 : 320 },
      ...wide,
    ],
  };
}) satisfies ImageSet[];

// Cover and preload sizes match the 4:3 printed spread and the painted
// logo (its outer box is wider than its ink on compact and tablet layouts).
export const DREAM_COVER_IMAGE = {
  srcSet: srcSet(DREAM_PROGRAMME_PRINTS["/dream-chapter-poster-05.jpeg"]),
  sizes: "(min-width: 1488px) 784px, (min-width: 801px) 52.7vw, (min-width: 373px) 91.4vw, calc(100vw - 32px)",
};
export const DREAM_COVER_LOGO = {
  srcSet: srcSet(DREAM_PROGRAMME_LOGO),
  sizes: "(max-width: 360px) 137px, (max-width: 560px) 190px, (max-width: 800px) 242px, (max-width: 1100px) 210px, 305px",
};

// Account for the height of the shallow, cover-cropped still on phones.
// The projection room omits sizes and retains its full-size zoom image.
export const DREAM_ACT_STILL_SIZES = "(max-width: 560px) max(205px, 42vw), min(51vw, 748px)";

// The print is contained inside the frame. A phone has at most 390px of
// painted height, a stacked tablet 560px. With a side rail the stage is
// 62svh tall (620px max), including caption, border and mat (at least 122px).
export function dreamConsoleSizes(source: string, aspect: number) {
  const cap = (height: number) => `${Math.ceil(height * aspect)}px`;
  // Retain the phone's original quality threshold for the small JPEG.
  const phone = "(max-width: 560px) calc(100vw - 48px)";
  const { variants } = DREAM_PROGRAMME_PRINTS[source];
  if (variants.length === 2 && variants[0].path.endsWith(".jpeg")) {
    // With no intermediate print, keep the old 72vh quality floor. On
    // short landscapes the poster can still fill a 390px-high frame.
    return `${phone}, max(72vh, ${cap(390)})`;
  }
  const ratio = Math.ceil(aspect * 1000) / 1000;
  return [
    phone,
    `(max-width: 640px) min(84vw, ${cap(390)})`,
    `(max-height: 560px) and (orientation: landscape) min(84vw, ${cap(390)})`,
    `(min-width: 981px) and (min-height: 600px) and (orientation: landscape) min(calc(84vw - 218px), calc((min(62svh, 620px) - 121px) * ${ratio}))`,
    `min(84vw, ${cap(560)})`,
  ].join(", ");
}

export const DREAM_CONSOLE_SIZES: Readonly<Record<string, string>> = Object.fromEntries(
  DREAM_POSTER_SOURCES.map(([source, width, height]) => [source, dreamConsoleSizes(source, width / height)]),
);
type PosterSizes = string | typeof DREAM_CONSOLE_SIZES;

export function dreamPosterTab(index: number, aspect: number) {
  const set = DREAM_PROGRAMME_TABS[index];
  // The horizontal rail uses 0.76-ratio buttons with 1px borders. A side
  // rail has two columns and rows capped at 92px. Cover fills both axes.
  // Reserve the release spring from 0.95 to hover (1.06) or rest (1).
  const slot = (width: number, height: number, scale = 1.07) =>
    `${Math.ceil(Math.max(width, height * aspect) * scale)}px`;
  const rail = (width: number, scale?: number) => slot(width - 2, width / 0.76 - 2, scale);
  const hover = "(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)";
  return {
    srcSet: srcSet(set),
    sizes: [
      `(max-width: 640px) ${rail(76)}`,
      `(max-width: 980px) and ${hover} ${rail(92)}`,
      `(max-width: 980px) ${rail(92, 1.005)}`,
      `(min-width: 981px) and (min-height: 600px) and (orientation: landscape) ${slot(85, 90)}`,
      `${hover} ${rail(104)}`,
      rail(104, 1.005),
    ].join(", "),
  };
}

export function dreamScreeningTab(index: number, aspect: number) {
  const set = DREAM_PROGRAMME_TABS[index];
  // Filmstrip buttons are 56px wide with 1px borders and 2px padding.
  // Cover can paint a wider source when a landscape poster fills the height.
  const width = (height: number) => `${Math.ceil(Math.max(50, height * aspect))}px`;
  return {
    src: set.fallback,
    srcSet: srcSet(set),
    sizes: `(max-height: 520px) and (orientation: landscape) ${width(42)}, (max-width: 540px) ${width(56)}, ${width(58)}`,
  };
}

// The dive and finale fill a larger area than the 2:3 print on a direct
// visit. Preserve their resolution and all existing tablet/desktop sizes.
export const WORLD_BACKDROP_SIZES =
  "(max-width: 699px) min(78vw, 440px), (max-width: 900px) and (orientation: portrait) min(40vw, 390px), (max-width: 900px) min(78vw, 440px), (max-width: 1100px) and (orientation: portrait) min(40vw, 430px), (max-width: 1440px) and (orientation: landscape) min(36vw, 440px), (min-width: 1800px) min(24vw, 512px), min(31vw, 430px)";

// The World's ending (styles-world-wall.css) sets the print whole: as wide as
// an upright window, beside its words in a level one.
export const WORLD_FINALE_SIZES = "(orientation: portrait) 100vw, min(50vw, 72vh)";

// The World's first print is the first screen (styles-world-wall.css): as wide
// as an upright window, as high as a level one. A phone's three pixels per point
// are asked for as two, which keeps the 720px file (152 KB) for the first paint.
// As on the command deck, cap svh by vh. The mobile preload scanner can
// otherwise pick a larger file before the small viewport has settled.
const WORLD_FRAME_SIZES = [
  "(max-width: 559px) and (orientation: portrait) 61vw",
  "(orientation: portrait) 100vw",
  "calc(min(67svh, 67vh) - 42px)",
].join(", ");

export function posterImage(source: string, slots?: PosterSizes) {
  const sizes = typeof slots === "string" ? slots : slots?.[source];
  const print = sizes && DREAM_PROGRAMME_PRINTS[source];
  if (print) return { src: print.variants.at(-1)!.path, srcSet: srcSet(print), sizes };
  const set = POSTER_IMAGES[source];
  if (source === "/deception-world-poster-delivery.webp") {
    return {
      src: set.variants[0].path,
      srcSet: srcSet(set),
      sizes: sizes ?? WORLD_FRAME_SIZES,
    };
  }
  // Keep src and srcset identical: WebKit can otherwise start the original
  // JPEG while React changes a keyed poster, invalidating the decoded warmup.
  return set ? { src: set.variants[0].path, srcSet: set.variants[0].path } : {};
}

/* The deck warms and decodes the next poster in a detached Image before it
   turns: it asks for the same file the cards and the backdrop then show. */
export function preparePosterImage(
  image: HTMLImageElement,
  source: string,
  sizes?: PosterSizes,
) {
  const choice = posterImage(source, sizes);
  if (choice.sizes) image.sizes = choice.sizes;
  if (choice.srcSet) image.srcset = choice.srcSet;
  image.src = choice.src ?? source;
}

// Rex, Shuza and Reemu share a file with the 04 CAST FILES portraits.
// On phones the open profile fills the row. The unzoomed image occupies
// 82% of that row (at least 32px of gutters), less the two 7px insets,
// up to 246px. Portrait tablets can show two columns through 699px.
// Preserve the STAGE crop allowance through 860px to avoid dropping a
// quality step, then cover 34% of the row through 899px and 26% beyond.
// 26% × 82% × 91.2% (after gutters) ≈ 19.5vw. The lower bounds also
// cover a hovered 六詠 ring, which switches layouts after 560px.
const managerSizes = (aspect: number) => {
  const k = Math.max(aspect, 0.6);
  const tablet = `calc(${+(46.6 * k).toFixed(1)}vw - ${Math.floor(9 * k)}px)`;
  return `(max-width: 559px) min(246px, calc(82vw - 40px)), (max-width: 699px) and (orientation: portrait) 35vw, (max-width: 860px) max(190px, ${tablet}), (max-width: 899px) 26vw, clamp(180px, calc(19.5vw - 14px), 246px)`;
};

function srcSet(set: ImageSet) {
  return set.variants.map((variant) => `${variant.path} ${variant.width}w`).join(", ");
}

function episodeCardSrcSet(set: EpisodeImageSet) {
  return srcSet({ ...set, variants: set.variants.filter((variant) => !variant.heroOnly) });
}

export function episodeThumbnail(source: string, slot: "card" | "hero" = "card") {
  const set = EPISODE_THUMBNAILS[source];
  if (!set) return {};
  return {
    srcSet: slot === "hero" ? srcSet(set) : episodeCardSrcSet(set),
    sizes: EPISODE_THUMBNAIL_SIZES,
  };
}

export function episodeHeroImage(source: string) {
  const set = EPISODE_THUMBNAILS[source];
  if (!set?.heroAspect) return undefined;
  const aspect = set.heroAspect;
  // The key visual fills an episode's first screen (styles-episode-page.css).
  // Upright: as wide as a phone, as high as a wide window under its 76px bar.
  // Wide: a phone's 4:3 slot crops it, so it needs enough pixels for the
  // slot's height; on a wide window it stops at 1.2 of its own pixels each.
  const [phone, window] =
    aspect < 1
      ? ["100vw", `calc((100vh - 76px) * ${+aspect.toFixed(4)})`]
      : [
          `${Math.ceil(100 * Math.max(1, (aspect * 3) / 4))}vw`,
          `min(100vw, ${Math.round(set.variants[set.variants.length - 1].width / 1.2)}px)`,
        ];
  return { srcSet: srcSet(set), sizes: `(max-width: 899px) ${phone}, ${window}` };
}

// The World brief's art stage (world-brief-art.tsx, 1101 px and up): a sticky
// box min(65vh, 680px) tall and 299-370 px wide that crops with cover, so a
// still needs the box's height times its aspect ratio: 780-907 px for EP2's
// landscape still, which only had its 900 px step before (1.7 times enlarged
// at DPR 2). Every card step is a candidate; src stays the
// 900 px step it loaded before.
export function briefStageArt(source: string, aspect: number) {
  const set = EPISODE_THUMBNAILS[source];
  return {
    src: set.variants[1].path,
    srcSet: episodeCardSrcSet(set),
    sizes: `max(min(27vw, 370px), calc(min(65vh, 680px) * ${+aspect.toFixed(3)}))`,
  };
}

// The remaining three only appear in the 六詠 ring and 05's 44px icons.
// Diameter: 31.5% of the phone panel (inside the page and panel gutters),
// then at most 22.5% of 660px. Allow for Lejas's 1.06 crop and up to 1.2x
// on hover. Zeus needs the diameter times 640/497 to cover the circle.
const ringSizes =
  "(max-width: 560px) and (hover: none) calc(35vw - 12px), (max-width: 560px) calc(38vw - 20px), (hover: none) 160px, 180px";
const zeusRingSizes =
  "(max-width: 560px) and (hover: none) calc(43vw - 17px), (max-width: 560px) calc(48vw - 20px), (hover: none) 196px, 228px";

export function managerThumbnail(name: keyof typeof MANAGER_THUMBNAILS) {
  const set = MANAGER_THUMBNAILS[name];
  const sizes =
    name === "zeus"
      ? zeusRingSizes
      : name === "opus" || name === "lejas-portrait"
        ? ringSizes
        : managerSizes(set.aspect);
  return { srcSet: srcSet(set), sizes };
}


// The button's image box is 48 px on phones (the button is 60 px) and at most
// 80 px elsewhere: 144 px serves DPR 3, 216 px DPR 3.5-4.5.
export const ZEUS_BUTTON_SIZES = "(max-width: 560px) 48px, 80px";

export const ZEUS_BUTTON_IMAGES = {
  default: {
    source: "/zeus-button.png",
    fallback: "/zeus-button-360.webp",
    variants: [
      { path: "/zeus-button-144.webp", width: 144, build: true },
      { path: "/zeus-button-216.webp", width: 216, build: true },
      { path: "/zeus-button-360.webp", width: 360 },
    ],
  },
  returning: {
    source: "/zeus-button-return.jpeg",
    fallback: "/zeus-button-return-360.webp",
    variants: [
      { path: "/zeus-button-return-144.webp", width: 144, build: true },
      { path: "/zeus-button-return-216.webp", width: 216, build: true },
      { path: "/zeus-button-return-360.webp", width: 360 },
    ],
  },
} satisfies Record<string, ImageSet>;


// One supplied illustration serves both resting and return states. Keep the
// legacy Zeus sets above for older assets/build consumers, not runtime loading.
export const CIEL_BUTTON_SIZES = ZEUS_BUTTON_SIZES;
export const CIEL_BUTTON_IMAGE = {
  source: "/ciel-button-20261018.jpeg",
  fallback: "/ciel-button-20261018-360.webp",
  variants: [
    { path: "/ciel-button-20261018-144.webp", width: 144, build: true },
    { path: "/ciel-button-20261018-216.webp", width: 216, build: true },
    { path: "/ciel-button-20261018-360.webp", width: 360, build: true },
  ],
} satisfies ImageSet;
export const CIEL_BUTTON_SRCSET = srcSet(CIEL_BUTTON_IMAGE);
