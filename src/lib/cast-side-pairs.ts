/* The cast turn's pairing rules (手首で裏返す, owner 2026-12-03: 「案３と案５を
   実装して」). The pairs themselves are generated from the records that
   already show them (scripts/build-cast-side-pairs.mjs); this module only
   decides which card shows which pair. No text or art is written here. */
import {
  CAST_SIDE_MANAGERS,
  CAST_SIDE_RIDERS,
  CAST_SIDE_RING_ORDER,
} from "./cast-side-pairs.generated.ts";

export type CastSideManagerKey = keyof typeof CAST_SIDE_MANAGERS;
export type CastSideRiderKey = keyof typeof CAST_SIDE_RIDERS;
export { CAST_SIDE_MANAGERS, CAST_SIDE_RIDERS, CAST_SIDE_RING_ORDER };

/** The fields of an EP cast row the rule reads (EpisodeGlimpse). */
export type CastRow = { label: string; src: string; to?: string; hash?: string };

export type CastPair = {
  key: string;
  kind: "manager" | "rider";
  person: string;
  personImg: string;
  personPos: string;
  riderName: string;
  /** The cast label split at its "/" when its first part is the person:
      [person, "/" + rider]. null when the label names the rider only. */
  labelParts: readonly [string, string] | null;
};

const isManager = (key: string): key is CastSideManagerKey =>
  Object.prototype.hasOwnProperty.call(CAST_SIDE_MANAGERS, key);
const isRider = (key: string): key is CastSideRiderKey =>
  Object.prototype.hasOwnProperty.call(CAST_SIDE_RIDERS, key);

/** The 六詠 ring's pair (II to VI); ゼウス and anything else: null. */
export function ringPair(key: string) {
  return isManager(key) ? CAST_SIDE_MANAGERS[key] : null;
}

/** The rider file (RIDER_DOSSIERS) whose own art is this manager's rider art,
    if there is one (レックス・ロワ ↔ ヴァンダール). */
export function riderFileFor(key: string): CastSideRiderKey | null {
  const pair = ringPair(key);
  if (!pair) return null;
  for (const id of Object.keys(CAST_SIDE_RIDERS) as CastSideRiderKey[]) {
    if (CAST_SIDE_RIDERS[id].riderImg === pair.riderImg) return id;
  }
  return null;
}

/** The forms a rider file numbers #form-record-1… (rider-page.tsx
    pickupForms: the saga file lists its featured pickups, cipher, leddic and
    over-zeztz every form, the others their first form). */
export function pickupFormImgs(id: CastSideRiderKey): readonly string[] {
  const forms = CAST_SIDE_RIDERS[id].forms as readonly { img: string; featured?: boolean }[] | null;
  if (!forms) return [];
  if (id === "saga") return forms.filter((form) => form.featured).map((form) => form.img);
  if (id === "cipher" || id === "leddic" || id === "over-zeztz") return forms.map((form) => form.img);
  return forms.length ? [forms[0].img] : [];
}

function labelParts(label: string, person: string): readonly [string, string] | null {
  const at = label.indexOf("/");
  if (at <= 0 || label.slice(0, at) !== person) return null;
  return [person, label.slice(at)];
}

/** One mechanical rule: a card pairs with the wearer whose file it opens,
    when its picture is that wearer's own rider art. Everything else (the
    /characters files, the special site, partner forms) has no pair. */
export function castPair(row: CastRow): CastPair | null {
  const to = row.to ?? "";
  const manager = /^\/managers\/([a-z-]+)$/.exec(to);
  if (manager) {
    const key = manager[1];
    if (!isManager(key)) return null;
    if (row.hash && row.hash !== "form-records") return null;
    const pair = CAST_SIDE_MANAGERS[key];
    if (row.src !== pair.riderImg) return null;
    return {
      key,
      kind: "manager",
      person: pair.person,
      personImg: pair.personImg,
      personPos: pair.personPos,
      riderName: pair.riderName,
      labelParts: labelParts(row.label, pair.person),
    };
  }
  const rider = /^\/riders\/([a-z-]+)$/.exec(to);
  if (rider) {
    const key = rider[1];
    if (!isRider(key)) return null;
    const pair = CAST_SIDE_RIDERS[key];
    const forms = (pair.forms as readonly { img: string }[] | null)?.map((form) => form.img) ?? [];
    let own: boolean;
    if (!row.hash) {
      own = row.src === pair.riderImg || forms.includes(row.src);
    } else {
      const record = /^form-record-(\d+)$/.exec(row.hash);
      own = record ? pickupFormImgs(key)[Number(record[1]) - 1] === row.src : false;
    }
    if (!own) return null;
    return {
      key,
      kind: "rider",
      person: pair.person,
      personImg: pair.personImg,
      personPos: pair.personPos,
      riderName: pair.riderName,
      labelParts: labelParts(row.label, pair.person),
    };
  }
  return null;
}

/** Batch 1 (2026-12-03): a card turns only when its own label already names
    both sides (EP.01's two), so no visitor meets a name the owner has not
    seen on that card. castPair stays complete for batch 2. */
export function castTurn(row: CastRow): CastPair | null {
  const pair = castPair(row);
  return pair && pair.labelParts ? pair : null;
}

/** The art a 六詠 file's figure shows on the rider side (the file's own
    rider record), or null for files that keep one side (ゼウス, the rider
    and character files in batch 1). */
export function sideArtFor(pathname: string): string | null {
  const match = /^\/managers\/([a-z-]+)\/?$/.exec(pathname);
  if (!match || !isManager(match[1])) return null;
  return CAST_SIDE_MANAGERS[match[1]].riderImg;
}
