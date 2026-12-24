/* A page that opens on one picture asks for it at once, before its sheet has
   come: a phone for the file it draws (scripts/build-still-phone-pictures.mjs),
   a wide window for the page's own. The sheets name the same files under the
   same two conditions. */
const PHONE = "(max-width: 559px), (max-width: 719px) and (orientation: portrait)";
const WIDE = "(min-width: 720px), (min-width: 560px) and (orientation: landscape)";

export type StillPreload = {
  rel: "preload";
  as: "image";
  type: "image/webp";
  href: string;
  media: string;
  fetchPriority: "high";
};

const first = (href: string, media: string): StillPreload => ({
  rel: "preload",
  as: "image",
  type: "image/webp",
  href,
  media,
  fetchPriority: "high",
});

const pair = (phone: string, wide: string) => [first(phone, PHONE), first(wide, WIDE)];

/** 404, /download: the rider. */
export const STILL_RIDER_PRELOADS = pair(
  "/deception-world-poster-delivery-phone.webp",
  "/deception-world-poster-delivery.webp",
);

/** /login, /staff-registration: オパス. */
export const STILL_OPUS_PRELOADS = pair("/manager-opus-phone.webp", "/manager-opus.webp");
