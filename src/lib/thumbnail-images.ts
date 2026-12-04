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

const launcher = (stem: string, source = `${stem}.webp`): ImageSet => ({
  source,
  variants: [240, 400].map((width) => ({ path: `${stem}-${width}.webp`, width, build: true })),
});
export const LAUNCHER_TILE_IMAGES: Record<string, ImageSet> = {
  "/riders/saga": launcher("/rider-saga-rexonance-thumbnail-20260827"),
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

const episode = (source: string, full: string, fullWidth: number): ImageSet => {
  const stem = full.replace(/\.webp$/, "");
  return {
    source,
    variants: [
      { path: `${stem}-600.webp`, width: 600, build: true },
      { path: `${stem}-900.webp`, width: 900, build: true },
      { path: full, width: fullWidth },
    ],
  };
};

export const EPISODE_THUMBNAILS: Record<string, ImageSet> = {
  "/episode-01-hide-and-seek.jpeg": episode(
    "/episode-01-hide-and-seek.jpeg",
    "/episode-01-hide-and-seek-delivery.webp",
    1086,
  ),
  "/episode-02-legends.jpeg": episode(
    "/episode-02-legends.jpeg",
    "/episode-02-legends-delivery.webp",
    1448,
  ),
  "/episode-03-deception-world.jpeg": episode(
    "/episode-03-deception-world.jpeg",
    "/episode-03-deception-world-delivery.webp",
    1086,
  ),
  "/episode-04-kill.jpeg": episode("/episode-04-kill.jpeg", "/episode-04-kill-delivery.webp", 1122),
  "/episode-05-farce.jpeg": episode(
    "/episode-05-farce.jpeg",
    "/episode-05-farce-delivery.webp",
    1200,
  ),
  // 2026-11-28: the owner's EP5 and EP6 thumbnails (EP6 is REXONANCE); the
  // unused EP6 DEUS file takes no slot here any more.
  "/episode-05-arrival.webp": episode("/episode-05-arrival.webp", "/episode-05-arrival.webp", 1536),
  "/episode-06-rexonance.webp": episode(
    "/episode-06-rexonance.webp",
    "/episode-06-rexonance.webp",
    1672,
  ),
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

// Zeus's art is landscape in a portrait slot, so it covers the slot's height:
// 383 px wide at 1366 px and up, 479 px at 820 (iPad portrait). At DPR 2 that
// is more than its 640 px card file holds; the card is a plain downscale of
// /manager-zeus.jpeg (1424 px), so a 960 px step is drawn from that file.
const zeusCard = manager("/manager-zeus-thumb", 640);
zeusCard.variants.push({
  path: "/manager-zeus-thumb-960.webp",
  width: 960,
  build: true,
  from: "/manager-zeus.jpeg",
});

export const MANAGER_THUMBNAILS: Record<string, ImageSet & { aspect: number }> = {
  zeus: { ...zeusCard, aspect: 640 / 497 },
  "rex-loi": { ...manager("/manager-rex-loi-thumb", 640), aspect: 640 / 960 },
  shuza: { ...manager("/manager-shuza-thumb", 640), aspect: 640 / 913 },
  "lejas-portrait": { ...manager("/manager-lejas-portrait-thumb", 640), aspect: 640 / 799 },
  opus: { ...manager("/manager-opus-thumb", 640), aspect: 640 / 851 },
  reemu: { ...manager("/manager-reemu-thumb", 540), aspect: 540 / 960 },
};

// A portrait hero's sizes (phones 92vw, then 46vw, at most 520 px). Named for
// シエル's former page (removed 2026-11-30); the partner and related portraits
// still use it (dossier-images.ts).
export const CIEL_PORTRAIT_SIZES = "(max-width: 760px) 92vw, (max-width: 1120px) 46vw, 520px";

// The World cast wall (04 CAST FILES) shows the dossiers' own portraits in
// 4:5 tiles, and its quote chips and the 05 ID photo show the same crops.
// They loaded the full files (up to 1200 px, 248-456 KB) for tiles of 103-345
// px; 360 and 720 px candidates are drawn from the files as supplied by
// scripts/build-portrait-variants.mjs, and the full file stays the largest
// candidate (for a 3x landscape phone or a 2x desktop with a profile open).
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

// Tiles, measured at 320-1920 px with their crop zoom (up to 1.3): two
// columns under 560 px, three to 899 px, four to 1099 px, then five, and an
// opened profile's face at about 28% of the row (at most 480 px).
export const PORTRAIT_THUMBNAIL_SIZES =
  "(max-width: 559px) 56vw, (max-width: 899px) 37vw, (max-width: 1099px) 29vw, min(28.3vw, 480px)";

export function portraitThumbnail(source: string) {
  const set = PORTRAIT_THUMBNAILS[source];
  return set ? { srcSet: srcSet(set), sizes: PORTRAIT_THUMBNAIL_SIZES } : {};
}

// The World hero's poster deck turns every 5.2s and fetches the next poster:
// 32 supplied JPEGs of 225-800 KB (11.9 MB for the round). The same file
// fills the full-bleed hero backdrop, so each poster is fetched once, at its
// own width. It gains a WebP delivery copy of the same pixels (a re-encode by
// scripts/build-card-variants.mjs, 3-5 times smaller), used for both src and
// the 1x srcset so warmups and DOM updates select the same resource. The first
// poster keeps its delivery file, which the opening's handoff and the route
// preload share, and the two rider key visuals reuse the rider panel's WebPs.
const POSTER_SOURCES: readonly (readonly [string, number])[] = [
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
  ["/poster-card-18.jpeg", 876],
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
  // The Dream Chapter's poster console turns the same way (15 JPEGs of
  // 190-700 KB). Poster 05's full zoom image also serves as the fallback
  // for the responsive cover and its preload.
  ["/dream-chapter-poster-01.jpeg", 1126],
  ["/dream-chapter-poster-02.jpeg", 1024],
  ["/dream-chapter-poster-03.jpeg", 1448],
  ["/dream-chapter-poster-04.jpeg", 1448],
  ["/dream-chapter-poster-05.jpeg", 1448],
  ["/dream-chapter-poster-06.jpeg", 1086],
  ["/dream-chapter-poster-07.jpeg", 1024],
  ["/dream-chapter-poster-08.jpeg", 1086],
  ["/dream-chapter-poster-09.jpeg", 1024],
  ["/dream-chapter-poster-10.jpeg", 1280],
  ["/dream-chapter-poster-11.jpeg", 1280],
  ["/dream-chapter-poster-12.jpeg", 1254],
  ["/dream-chapter-poster-13.jpeg", 1280],
  ["/dream-chapter-poster-14.jpeg", 1280],
  ["/dream-chapter-poster-15.jpeg", 1280],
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
function galleryDreamPrint(number: string, width: number, gallery: string, steps: number[]): ImageSet {
  const set = dreamPrint(number, width);
  return {
    source: set.source,
    variants: [
      ...steps.map((step) => ({ path: `/gallery/${gallery}-${step}.webp`, width: step })),
      set.variants.at(-1)!,
    ],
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
  "/dream-chapter-poster-10.jpeg": dreamPrint("10", 1280, [768]),
  "/dream-chapter-poster-11.jpeg": dreamPrint("11", 1280),
  "/dream-chapter-poster-12.jpeg": dreamPrint("12", 1254),
  "/dream-chapter-poster-13.jpeg": dreamPrint("13", 1280, [768]),
  "/dream-chapter-poster-14.jpeg": dreamPrint("14", 1280, [768]),
  "/dream-chapter-poster-15.jpeg": dreamPrint("15", 1280),
};
export const DREAM_PROGRAMME_LOGO: ImageSet = {
  source: "/dream-chapter-logo.jpeg",
  variants: [
    ...[256, 480, 640].map((width) => ({ path: `/dream-chapter-logo-${width}.webp`, width, build: true })),
    { path: "/dream-chapter-logo-delivery.webp", width: 960 },
  ],
};
export const DREAM_PROGRAMME_TABS: ImageSet[] = Array.from({ length: 15 }, (_, index) => {
  const number = String(index + 1).padStart(2, "0");
  const stem = `/dream-chapter-poster-thumb-${number}`;
  return {
    source: `/dream-chapter-poster-${number}.jpeg`,
    variants: [
      { path: `${stem}-192.webp`, width: 192, build: true },
      { path: `${stem}.jpeg`, width: number === "09" ? 256 : 320 },
    ],
  };
});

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
export const DREAM_CONSOLE_SIZES = "(max-width: 560px) calc(100vw - 48px), min(75vw, 72vh, 960px)";

export function dreamPosterTab(index: number, aspect: number) {
  const set = DREAM_PROGRAMME_TABS[index];
  return { srcSet: srcSet(set), sizes: `${Math.ceil(100 * Math.max(1, aspect))}px` };
}

export function posterImage(source: string, sizes?: string) {
  const print = sizes && DREAM_PROGRAMME_PRINTS[source];
  if (print) return { src: print.variants.at(-1)!.path, srcSet: srcSet(print), sizes };
  const set = POSTER_IMAGES[source];
  if (source === "/deception-world-poster-delivery.webp") {
    // The print's CSS width at each title-stage layout (styles-stage-world
    // and styles-world-zenith): one column to 699 px and on small
    // landscapes, two columns on portrait tablets, the viewport-resolved
    // print on landscape tablets, the desktop stage above 1440 (larger from
    // 1800).
    return {
      src: set.variants[0].path,
      srcSet: srcSet(set),
      sizes:
        "(max-width: 699px) min(78vw, 440px), (max-width: 900px) and (orientation: portrait) min(40vw, 390px), (max-width: 900px) min(78vw, 440px), (max-width: 1100px) and (orientation: portrait) min(40vw, 430px), (max-width: 1440px) and (orientation: landscape) min(36vw, 440px), (min-width: 1800px) min(24vw, 512px), min(31vw, 430px)",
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
  sizes?: string,
) {
  const choice = posterImage(source, sizes);
  if (choice.sizes) image.sizes = choice.sizes;
  if (choice.srcSet) image.srcset = choice.srcSet;
  image.src = choice.src ?? source;
}

// Card slots (measured 2026-10-15 at 320-2560 px; the STAGE grid): 0.6 as
// wide as tall, and tall by viewport width: about 82vw - 62 px to 359 px,
// 51vw - 33 px to 559, 47vw - 9 px to 860, 22vw - 2 px to 1365, then 297 px.
// The art crops with cover, so it needs the slot's height times its aspect
// ratio (or the slot's width, for art narrower than the slot).
const managerSizes = (aspect: number) => {
  const k = Math.max(aspect, 0.6);
  const slot = (vw: number, px: number) =>
    `calc(${+(vw * k).toFixed(1)}vw - ${Math.floor(px * k)}px)`;
  return `(max-width: 359px) ${slot(82.1, 62)}, (max-width: 559px) ${slot(50.9, 33)}, (max-width: 860px) ${slot(46.6, 9)}, (max-width: 1365px) ${slot(22.1, 2)}, ${Math.ceil(298 * k)}px`;
};

function srcSet(set: ImageSet) {
  return set.variants.map((variant) => `${variant.path} ${variant.width}w`).join(", ");
}

export function episodeThumbnail(source: string) {
  const set = EPISODE_THUMBNAILS[source];
  return set ? { srcSet: srcSet(set), sizes: EPISODE_THUMBNAIL_SIZES } : {};
}

// The World brief's art stage (world-brief-art.tsx, 1101 px and up): a sticky
// box min(65vh, 680px) tall and 299-370 px wide that crops with cover, so a
// still needs the box's height times its aspect ratio: 780-907 px for EP2's
// landscape still, which only had its 900 px step before (1.7 times enlarged
// at DPR 2). Every step of the episode's set is a candidate; src stays the
// 900 px step it loaded before.
export function briefStageArt(source: string, aspect: number) {
  const set = EPISODE_THUMBNAILS[source];
  return {
    src: set.variants[1].path,
    srcSet: srcSet(set),
    sizes: `max(min(27vw, 370px), calc(min(65vh, 680px) * ${+aspect.toFixed(3)}))`,
  };
}

export function managerThumbnail(name: keyof typeof MANAGER_THUMBNAILS) {
  const set = MANAGER_THUMBNAILS[name];
  return { srcSet: srcSet(set), sizes: managerSizes(set.aspect) };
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
