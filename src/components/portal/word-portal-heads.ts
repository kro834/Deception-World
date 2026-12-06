// 言葉の覗き穴: what the window shows — the opening of the person's own record,
// read from the dossier's own data (the fields its #dossier-profile renders),
// never text written for the window. The dossiers' modules are loaded only
// here, by dynamic import, on the reader's intent (they are the destination
// route's own chunks, which the route preload fetches anyway).
// A place or a glossary term has no picture: its window is the site's plate
// for a record without one (its name set as type), then its own text (batch 2).
import { keepRetriedImport } from "@/lib/chunk-retry.js";
import { dossierImage } from "@/lib/dossier-images";
import { pathArt } from "@/lib/record-art";
import { wordPortalRouteHash, type WordPortalTerm } from "@/lib/word-portal-terms";
import { FORM_RECORD_IMAGES } from "@/lib/record-form-images";
import { WORLD_GLOSSARY, WORLD_LOCATIONS } from "@/components/world/world-annex-data";

export type WordPortalHeadArt = { src: string; srcSet?: string; sizes?: string; pos: string };
export type WordPortalHead = {
  key: string;
  /** The file numeral (decorative outline), as the dossier draws it. */
  numeral?: string;
  art?: WordPortalHeadArt;
  name: string;
  title?: string;
  tag?: string;
  quotes: readonly string[];
  /** The part of the dossier the record is filed in, when not its top. */
  hash?: string;
  /** The dossier's own colour (rider tone, manager accent), as "r g b". */
  tone?: string;
  /** True for the stand-in shown while the record's head is still loading. */
  pending?: boolean;
  /** A record without a picture: the name is set as the card's plate. */
  plate?: true;
  /** The record's own text, word for word (a place's text, a term's first paragraph). */
  text?: string;
  /** A form: the archive's thumbnail as its card, its name under it. */
  form?: true;
};
export type WordPortalHeadTerm = WordPortalTerm;

/** /world's own light: the world edition's tint (styles-stage.css --dx-edition-rgb). */
const WORLD_TONE = "122 232 255";

/** A place's or a glossary term's plate and text, or a form's archive picture
 * and name: the site's own data, at once. */
function plateHead(term: WordPortalHeadTerm): WordPortalHead | undefined {
  if (term.kind === "form") {
    if (!term.thumb) return undefined;
    // A desktop's form card is a person card's width (202 px): the catalogue's
    // own larger rendition where it has one, for a sharp card at DPR 2. A
    // phone's card (120 px) keeps the archive's 240 px thumbnail at any
    // density, as before (the 80 px slot picks it up to DPR 3).
    const large = FORM_RECORD_IMAGES[term.key.replace(/^form:/, "")]?.variants.find(
      (variant) => variant.width >= 404,
    );
    return {
      key: term.key,
      name: term.name,
      form: true,
      art: {
        src: term.thumb.src,
        pos: term.thumb.pos,
        ...(large
          ? {
              srcSet: `${term.thumb.src} 240w, ${large.path} ${large.width}w`,
              sizes: "(min-width: 900px) 202px, 80px",
            }
          : {}),
      },
      quotes: [],
      tone: WORLD_TONE,
    };
  }
  const text =
    term.kind === "place"
      ? WORLD_LOCATIONS.find((place) => place.name === term.name)?.text
      : term.kind === "term"
        ? WORLD_GLOSSARY.find((entry) => entry.term === term.name)?.body[0]
        : undefined;
  if (!text) return undefined;
  return { key: term.key, name: term.name, plate: true, text, quotes: [], tone: WORLD_TONE };
}

const bare = (value: string) => value.replace(/\s+/g, "");
const rgb = (hex?: string) => {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex ?? "");
  if (!match) return undefined;
  const n = parseInt(match[1], 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
};
const picture = (src: string, pos: string | undefined, srcSet?: string): WordPortalHeadArt => {
  const image = dossierImage(src);
  return {
    src,
    srcSet: srcSet ?? image.srcSet,
    sizes: image.sizes ? "260px" : undefined,
    pos: pos ?? "50% 12%",
  };
};

/** The light head: the record's own picture and the name, for pages that export no head. */
export function lightWordPortalHead(term: WordPortalHeadTerm, pending = false): WordPortalHead {
  // A character page's own picture is the person; a rider's or manager's
  // path art is the suit, so those fall back to the name alone.
  const art = pending || !term.to.startsWith("/characters/") ? undefined : pathArt(term.to);
  return {
    key: term.key,
    name: term.name,
    quotes: [],
    pending,
    hash: wordPortalRouteHash(term.to),
    art: art?.src ? { src: art.src, pos: art.pos ?? "50% 12%" } : undefined,
  };
}

// A dropped chunk stays failed under its URL in the browser's module map, so
// the "read again on the next intent" below only works through chunk-retry
// (a fresh URL); one quick retry, then the light head (no deadline: a slow
// chunk is waited for, as before). The module a retry brought is kept for
// the other names' heads.
const HEAD_RETRY = { attempts: 2, delays: [400], timeoutMs: 0 } as const;
const riderDossiers = keepRetriedImport(() => import("@/components/world/rider-page"));
const managerProfiles = keepRetriedImport(() => import("@/components/world/manager-stub"));

async function readHead(term: WordPortalHeadTerm): Promise<WordPortalHead> {
  if (term.kind !== "person") return plateHead(term) ?? lightWordPortalHead(term);
  const [, section, id] = term.to.split("/");
  if (section === "riders") {
    const { RIDER_DOSSIERS } = await riderDossiers(HEAD_RETRY);
    const rider = RIDER_DOSSIERS.find((entry) => entry.id === id);
    if (rider && bare(rider.civilian.name) === bare(term.name))
      return {
        key: term.key,
        numeral: rider.no,
        art: picture(
          rider.civilianImg,
          rider.civilianPos,
          // The dossier's own exception: James's hero is one WebP (rider-page.tsx).
          rider.id === "over-zeztz" ? "/character-james-20260829.webp" : undefined,
        ),
        name: rider.civilian.name,
        title: `# ${rider.epithet}`,
        quotes: rider.quotes,
        tone: rgb(rider.tone),
      };
    const partner = rider?.partner;
    if (rider && partner && bare(partner.name) === bare(term.name))
      return {
        key: term.key,
        numeral: rider.no,
        art: picture(partner.image, partner.pos),
        name: partner.name,
        title: partner.kicker,
        tag: partner.tag,
        // The partner's call stays on the dossier: 千桐's names レディック, which
        // the records tell of him only in EP.04, and his name is marked from
        // EP.01 on. Held back from the window until the owner rules.
        quotes: [],
        hash: "identity-records",
        tone: rgb(rider.tone),
      };
  }
  if (section === "managers") {
    const { REX_LOI, REEMU, SHUZA, OPUS, ZEUS } = await managerProfiles(HEAD_RETRY);
    const profile = [REX_LOI, REEMU, SHUZA, OPUS, ZEUS].find((entry) => entry.id === id);
    if (profile && bare(profile.name) === bare(term.name))
      return {
        key: term.key,
        numeral: profile.numeral,
        art: picture(profile.image, profile.pos),
        name: profile.name,
        title: `# ${profile.title}`,
        quotes: profile.quotes,
        hash: wordPortalRouteHash(term.to),
        tone: rgb(profile.accent),
      };
  }
  return lightWordPortalHead(term);
}

const heads = new Map<string, Promise<WordPortalHead>>();
const settled = new Map<string, WordPortalHead>();

/** The record's head (cached per name). A failed load falls back to the light head, silently,
    and is not kept: a dropped chunk is read again on the next intent (a partner's head also
    carries the part of the dossier the go opens on). */
export function loadWordPortalHead(term: WordPortalHeadTerm): Promise<WordPortalHead> {
  let head = heads.get(term.key);
  if (!head) {
    const loading: Promise<WordPortalHead> = readHead(term).then(
      (value) => {
        settled.set(term.key, value);
        return value;
      },
      () => {
        if (heads.get(term.key) === loading) heads.delete(term.key);
        return lightWordPortalHead(term);
      },
    );
    head = loading;
    heads.set(term.key, head);
  }
  return head;
}

/** The head if it has already arrived (a plate is there at once). */
export function wordPortalHeadNow(term: WordPortalHeadTerm): WordPortalHead | undefined {
  const head = settled.get(term.key);
  if (head || term.kind === "person") return head;
  const plate = plateHead(term);
  if (plate) settled.set(term.key, plate);
  return plate;
}
