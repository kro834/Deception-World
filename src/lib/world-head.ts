import worldCommonCssUrl from "@/styles-world-common.css?url";
import galleryWorldCssUrl from "@/styles-world-gallery.css?url";
import sovereignDetailCssUrl from "@/styles-world/20-dossier.css?url";
import partnerDetailCssUrl from "@/styles-world/26.css?url";
import worldAddonCssUrl from "@/styles-world-addon.css?url";
import filmDirectionCssUrl from "@/styles-film-direction.css?url";
import dossierReaderCssUrl from "@/styles-dossier-reader.css?url";
import cinematicEditionCssUrl from "@/styles-cinematic-edition.css?url";
import dossierEditionCssUrl from "@/styles-dossier-edition.css?url";
import dossierCinemaCssUrl from "@/styles-dossier-cinema.css?url";
import pickupCinemaCssUrl from "@/styles-pickup-cinema.css?url";
import dossierReadingCssUrl from "@/styles-dossier-reading.css?url";
import stageDossierCssUrl from "@/styles-stage-dossier.css?url";
import formSignatureCssUrl from "@/styles-form-signature.css?url";
import dossierZenithCssUrl from "@/styles-dossier-zenith.css?url";
import tabletDossierCssUrl from "@/styles-tablet-dossier.css?url";
import personReadingCssUrl from "@/styles-person-reading.css?url";
import ringDossierCssUrl from "@/styles-ring-dossier.css?url";
import peoplePlateCssUrl from "@/styles-people-plate.css?url";

export type RouteStylesheetLink = {
  rel: "stylesheet";
  href: string;
};

export const WORLD_BASE_STYLESHEET_LINK: RouteStylesheetLink = {
  rel: "stylesheet",
  href: worldCommonCssUrl,
};

export const WORLD_ADDON_STYLESHEET_LINK: RouteStylesheetLink = {
  rel: "stylesheet",
  href: worldAddonCssUrl,
};

// Dossiers reuse this exact URL and add only isolated private rules. Rules
// whose order matters remain in the shared sheet at their original position.
export const WORLD_CORE_STYLESHEET_LINKS: RouteStylesheetLink[] = [
  WORLD_BASE_STYLESHEET_LINK,
  WORLD_ADDON_STYLESHEET_LINK,
  { rel: "stylesheet", href: filmDirectionCssUrl },
  { rel: "stylesheet", href: dossierReaderCssUrl },
];

// Gallery substitutes only the World foundation and shares the later URLs.
export const WORLD_SHARED_FINISH_LINKS = WORLD_CORE_STYLESHEET_LINKS.slice(1);

export const CINEMATIC_STYLESHEET_LINK: RouteStylesheetLink = {
  rel: "stylesheet",
  href: cinematicEditionCssUrl,
};
// The ring system on the character files (2026-11-23): the roster orbit at
// the end of a file, ring frames, pill tracks and the bouncing expansions.
// It sits ahead of the pinned tail of each list (reading, stage, tablet,
// zenith; the first-rank file's own sheet), so no "last sheet" pin moves; its
// rules carry their own weight instead of relying on order.
export const RING_DOSSIER_STYLESHEET_LINK: RouteStylesheetLink = {
  rel: "stylesheet",
  href: ringDossierCssUrl,
};
// The people's sheet of the site-wide redesign (2026-12-24), directly after
// the ring's in both lists: the pinned tail does not move.
export const PEOPLE_PLATE_STYLESHEET_LINK: RouteStylesheetLink = {
  rel: "stylesheet",
  href: peoplePlateCssUrl,
};
export const WORLD_STYLESHEET_LINKS: RouteStylesheetLink[] = [
  ...WORLD_CORE_STYLESHEET_LINKS,
  CINEMATIC_STYLESHEET_LINK,
];
// Zeus uses the World edition instead of the dossier edition. Its isolated
// artwork is inserted before the unchanged finish sheets on that route only.
export const SOVEREIGN_STYLESHEET_LINKS: RouteStylesheetLink[] = [
  WORLD_BASE_STYLESHEET_LINK,
  { rel: "stylesheet", href: sovereignDetailCssUrl },
  ...WORLD_CORE_STYLESHEET_LINKS.slice(1),
  CINEMATIC_STYLESHEET_LINK,
  { rel: "stylesheet", href: personReadingCssUrl },
  RING_DOSSIER_STYLESHEET_LINK,
  PEOPLE_PLATE_STYLESHEET_LINK,
];

// The record viewers (form, nightmare, episode and column pickups): linked
// last among the dossier sheets and, on /world, just before its last sheet.
export const PICKUP_CINEMA_STYLESHEET_LINK: RouteStylesheetLink = {
  rel: "stylesheet",
  href: pickupCinemaCssUrl,
};

// The STAGE dossier (rx10): the art stage and its reading column, scoped to
// html[data-family="dossier"]. Last of the dossier sheets, so it sits above
// them; page sheets (シエル's, ダンテ's) still follow it. The first-rank
// file links it on its own, ahead of its own sheet.
export const STAGE_DOSSIER_STYLESHEET_LINK: RouteStylesheetLink = {
  rel: "stylesheet",
  href: stageDossierCssUrl,
};
// ZENITH (2026-10-21): the record strip on the form cards, the roster rail
// at the end of a file and the record viewer's finish, on top of the STAGE
// sheet. Last of the dossier sheets; the first-rank file links it
// after its own sheet.
export const DOSSIER_ZENITH_STYLESHEET_LINK: RouteStylesheetLink = {
  rel: "stylesheet",
  href: dossierZenithCssUrl,
};
export const TABLET_DOSSIER_STYLESHEET_LINK: RouteStylesheetLink = {
  rel: "stylesheet",
  href: tabletDossierCssUrl,
};
export const DOSSIER_STYLESHEET_LINKS: RouteStylesheetLink[] = [
  ...WORLD_STYLESHEET_LINKS,
  { rel: "stylesheet", href: dossierEditionCssUrl },
  { rel: "stylesheet", href: dossierCinemaCssUrl },
  PICKUP_CINEMA_STYLESHEET_LINK,
  { rel: "stylesheet", href: personReadingCssUrl },
  RING_DOSSIER_STYLESHEET_LINK,
  PEOPLE_PLATE_STYLESHEET_LINK,
  { rel: "stylesheet", href: dossierReadingCssUrl },
  STAGE_DOSSIER_STYLESHEET_LINK,
  TABLET_DOSSIER_STYLESHEET_LINK,
  DOSSIER_ZENITH_STYLESHEET_LINK,
];

// Episode feature pages share the dossier header and its chrome. The
// character-file reading sheets and record popups are separate destinations.
// The ring, people, stage, tablet and zenith sheets scope every rule to
// [data-family="dossier"], which an episode page (family "utility") never
// is: they would only delay its first paint. A dossier opened from an
// episode page links them itself, in the dossier's own order.
export const EPISODE_STYLESHEET_LINKS = DOSSIER_STYLESHEET_LINKS.filter(
  ({ href }) =>
    href !== pickupCinemaCssUrl &&
    href !== personReadingCssUrl &&
    href !== dossierReadingCssUrl &&
    href !== ringDossierCssUrl &&
    href !== peoplePlateCssUrl &&
    href !== stageDossierCssUrl &&
    href !== tabletDossierCssUrl &&
    href !== dossierZenithCssUrl,
);

// A stylesheet stays in the document after its route is left, and a new one
// is appended after every sheet already there. Two arrivals would therefore
// put a foundation after the shared finish sheets that must outweigh it:
// the Gallery after a World page (its World foundation is a subset of the
// World sheet), and a World page after a direct Gallery visit. Server
// responses and first loads are untouched: the list is returned as written.
function settleWorldFoundation(links: RouteStylesheetLink[]): RouteStylesheetLink[] {
  if (typeof document === "undefined") return links;
  const loaded = Array.from(
    document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'),
  );
  const hrefOf = (link: HTMLLinkElement) => link.getAttribute("href");
  if (loaded.some((link) => hrefOf(link) === worldCommonCssUrl)) {
    // The whole World sheet is already in its place, ahead of the finish
    // sheets: the Gallery reuses it instead of appending its subset.
    return links.map((link) =>
      link.href === galleryWorldCssUrl ? WORLD_BASE_STYLESHEET_LINK : link,
    );
  }
  const foundation = links.find(
    (link) => link.href === worldCommonCssUrl || link.href === galleryWorldCssUrl,
  );
  if (!foundation || loaded.some((link) => hrefOf(link) === foundation.href)) return links;
  const finish = new Set(WORLD_SHARED_FINISH_LINKS.map((link) => link.href));
  const follower = loaded.find((link) => finish.has(hrefOf(link) ?? ""));
  if (!follower?.parentNode) return links;
  // A finish sheet is already here without this foundation (a World page
  // after a direct Gallery visit). It takes its direct-load place ahead of
  // that sheet, after any foundation already there; React
  // adopts a stylesheet link it finds under the same href and, through the
  // promise below (its own convention for a sheet in flight), still holds
  // the new page until the sheet has arrived.
  const sheet = document.createElement("link") as HTMLLinkElement & { _p?: Promise<unknown> };
  sheet.rel = "stylesheet";
  sheet.setAttribute("data-precedence", "default");
  sheet._p = new Promise((resolve) => {
    sheet.addEventListener("load", resolve, { once: true });
    sheet.addEventListener("error", resolve, { once: true });
  });
  sheet.setAttribute("href", foundation.href);
  follower.parentNode.insertBefore(sheet, follower);
  return links;
}

type WorldHeadInput = {
  title: string;
  description: string;
  image?: string;
  stylesheetLinks?: RouteStylesheetLink[];
};

export function createWorldHead({
  title,
  description,
  image,
  stylesheetLinks: writtenLinks = WORLD_STYLESHEET_LINKS,
}: WorldHeadInput) {
  // The written order is kept; only an arrival from the other family is settled.
  const stylesheetLinks = settleWorldFoundation(writtenLinks);
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      ...(image ? [{ property: "og:image", content: image }] : []),
    ],
    links: stylesheetLinks,
  };
}

export const RIDER_ROUTE_META = {
  saga: { name: "サーガ", image: "/rider-saga-portrait-20261223.jpeg" },
  realm: { name: "レルム", image: "/rider-realm.jpeg" },
  lore: { name: "ローア", image: "/rider-loa.jpeg" },
  vandal: { name: "ヴァンダール", image: "/rider-vandal-thumbnail-20260827.jpeg" },
  leddic: { name: "レディック", image: "/rider-leddic-home.jpeg" },
  argenome: { name: "アルゲノム", image: "/rider-algenome.jpeg" },
  "over-zeztz": { name: "オーバーゼッツ", image: "/rider-over-zeztz-home.jpeg" },
  cipher: { name: "サイファー", image: "/rider-cipher-thumbnail-20260825.jpeg" },
} as const;

export type RiderRouteId = keyof typeof RIDER_ROUTE_META;

export function isRiderRouteId(id: string): id is RiderRouteId {
  return Object.hasOwn(RIDER_ROUTE_META, id);
}

export function createRiderHead(id: string) {
  const rider = isRiderRouteId(id) ? RIDER_ROUTE_META[id] : null;
  if (!rider) {
    // Only an unknown id reaches here, and its route throws notFound(): the
    // 404 brings its own sheet, so no dossier sheet is linked or preloaded.
    return createWorldHead({
      title: "記録が見つかりません｜Deception World",
      description: "Deception Worldのライダー資料アーカイブ。",
      stylesheetLinks: [],
    });
  }
  const dossierLinks =
    id === "leddic"
      ? [
          WORLD_BASE_STYLESHEET_LINK,
          { rel: "stylesheet" as const, href: partnerDetailCssUrl },
          ...DOSSIER_STYLESHEET_LINKS.slice(1),
        ]
      : DOSSIER_STYLESHEET_LINKS;
  return createWorldHead({
    title: `仮面ライダー${rider.name}｜Deception World`,
    description: `仮面ライダー${rider.name}の人物記録、能力、フォーム、装備を収録した公式資料。`,
    image: rider.image,
    stylesheetLinks:
      id === "over-zeztz" || id === "leddic"
        ? [...dossierLinks, { rel: "stylesheet", href: formSignatureCssUrl }]
        : dossierLinks,
  });
}
