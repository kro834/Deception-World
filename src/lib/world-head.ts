import worldCommonCssUrl from "@/styles-world-common.css?url";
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
];

// The record viewers (form, nightmare, episode and column pickups): linked
// last among the dossier sheets and, on /world, just before its last sheet.
export const PICKUP_CINEMA_STYLESHEET_LINK: RouteStylesheetLink = {
  rel: "stylesheet",
  href: pickupCinemaCssUrl,
};

// The character files (riders, managers, characters) in the World page's
// projection grammar: its HUD face (the same capitals-and-digits Michroma
// subset as /world, so a file opened from there reuses it) and the dossier
// edition sheet, after the World sheets, then the cinema sheet (the hero's
// arrival and scroll depth) and the record viewers. Page sheets go after
// these.
export const DOSSIER_HUD_FONTS_URL =
  "https://fonts.googleapis.com/css2?family=Michroma&display=swap&text=ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789%2F-.%3A%2B%23%25%26%C2%B7%7C%3C%3E%20";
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
  { rel: "stylesheet", href: DOSSIER_HUD_FONTS_URL },
  { rel: "stylesheet", href: dossierEditionCssUrl },
  { rel: "stylesheet", href: dossierCinemaCssUrl },
  PICKUP_CINEMA_STYLESHEET_LINK,
  { rel: "stylesheet", href: personReadingCssUrl },
  RING_DOSSIER_STYLESHEET_LINK,
  { rel: "stylesheet", href: dossierReadingCssUrl },
  STAGE_DOSSIER_STYLESHEET_LINK,
  TABLET_DOSSIER_STYLESHEET_LINK,
  DOSSIER_ZENITH_STYLESHEET_LINK,
];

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
  stylesheetLinks = WORLD_STYLESHEET_LINKS,
}: WorldHeadInput) {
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
  saga: { name: "サーガ", image: "/rider-saga-rexonance-thumbnail-20260827.jpeg" },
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
    // Only an unknown id reaches here, and its route throws notFound().
    return createWorldHead({
      title: "記録が見つかりません｜Deception World",
      description: "Deception Worldのライダー資料アーカイブ。",
      stylesheetLinks: DOSSIER_STYLESHEET_LINKS,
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
