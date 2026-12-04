// 言葉の覗き穴: what the window shows — the opening of the person's own record,
// read from the dossier's own data (the fields its #dossier-profile renders),
// never text written for the window. The dossiers' modules are loaded only
// here, by dynamic import, on the reader's intent (they are the destination
// route's own chunks, which the route preload fetches anyway).
import { keepRetriedImport } from "@/lib/chunk-retry.js";
import { dossierImage } from "@/lib/dossier-images";
import { pathArt } from "@/lib/record-art";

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
};
export type WordPortalHeadTerm = { key: string; name: string; to: string };

/** The part a manager's record opens on when the portal goes there: the person
    the window showed, on either side (lead ruling, 2026-12-04: on the rider
    side a 六詠 file opens on 変身記録 by itself). Known from the address, so a
    go never waits for the head to know it. */
export const wordPortalRouteHash = (to: string) =>
  to.startsWith("/managers/") ? "dossier-profile" : undefined;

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
    const { REX_LOI, REEMU, SHUZA } = await managerProfiles(HEAD_RETRY);
    const profile = [REX_LOI, REEMU, SHUZA].find((entry) => entry.id === id);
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

/** The head if it has already arrived. */
export const wordPortalHeadNow = (key: string) => settled.get(key);
