import type { CSSProperties, ReactNode } from "react";
import { FileEndContext, type DossierLink } from "./dossier-nav";
import { dossierImage, riderPortraitImage } from "@/lib/dossier-images";
import type { PeakTone } from "@/lib/page-peak";
import { plateTone, quietGround } from "@/lib/plate-tone";
import { fieldOn, INK, plate, plateStyle } from "@/lib/print-plates";

/* The end of a person's file (2026-12-24): person above, power below. The
   form that stands in the ring rises beside the index, as large as the
   window, and the next person stands on the ground of their own file. The
   pages that own a person put this around their <DossierNav/>, which every
   list of the World shares and which knows no picture's colours. */

/** `still`: a picture and nothing else (ゼウス has no form record). */
export type FormDoor = { src: string; srcSet?: string; sizes?: string; still?: boolean };

/** The light a form is built in (src/lib/page-peak.ts): the metal or the glow
 * it wears; ice where nothing is said. */
const FORM_LIGHT: Record<string, PeakTone> = {
  "/saga-extreme-middle-20261006.jpeg": "gold",
  "/rider-profile-leddic.jpeg": "gold",
  "/rider-profile-over-zeztz.jpeg": "gold",
  "/manager-reemu-rider.jpeg": "gold",
  "/rider-realm-moon.jpeg": "gold",
  "/rider-profile-realm.jpeg": "violet",
  "/rider-cipher.jpeg": "violet",
  "/rider-vandal-20260826.jpeg": "violet",
  "/manager-opus-rider.jpeg": "violet",
  "/manager-shuza-rider.jpeg": "violet",
};

/** The ground of words beside or under a picture. Where it had to be mixed
 * (`data-quiet`) the light at the picture's side is gone before the words. */
function groundOf(src: string, style?: CSSProperties) {
  const { r } = plate(src).edges;
  const ground = quietGround(r);
  return { "data-quiet": ground === r ? undefined : "", ...fieldOn(ground, style) };
}

/** The file and its candidates are those of the ring's form (dossier-orbit.tsx),
 * so on a desktop the picture is already here; a phone's door is as wide as the
 * screen, where the ring's 640px file is soft, and asks for the larger one. The
 * bar and the ring hold the same way into 変身記録 for the keyboard. */
function Door({ src, still, ...given }: FormDoor) {
  const { srcSet, sizes } = riderPortraitImage(src);
  const picture = (
    <img
      data-peak={still ? undefined : (FORM_LIGHT[src] ?? "ice")}
      src={src}
      {...dossierImage(src)}
      srcSet={srcSet}
      sizes={sizes && `(max-width: 899px) 100vw, ${sizes}`}
      {...given}
      alt=""
      loading="lazy"
      // On a layer of its own, a picture decoded apart can stay unpainted in Chrome.
      decoding="sync"
    />
  );
  return (
    <div className="pk-door-cell pk-field pk-blend" {...groundOf(src)}>
      {still ? (
        <div className="pk-plate" data-ring-chain="off">
          {picture}
        </div>
      ) : (
        <a
          className="pk-door pk-plate"
          href="#form-records"
          tabIndex={-1}
          aria-labelledby="dossier-reader-link-form-records"
          data-ring-chain="off"
        >
          {picture}
        </a>
      )}
    </div>
  );
}

/** The next person's card: their ground, and their portrait cropped from just
 * above the head. A picture as black as the page runs out into the page's ink. */
function card({ assets: [src] }: DossierLink) {
  const style = {
    ...plateStyle(src),
    "--pl-y": Math.max(0, (plate(src).face?.[1] ?? 0) - 3) / 50,
  } as CSSProperties;
  return plateTone(src) === "black" ? fieldOn(INK, style) : groundOf(src, style);
}

export function FileEnd({ door, children }: { door?: FormDoor; children: ReactNode }) {
  return (
    <FileEndContext
      value={{
        card,
        door: door && <Door {...door} />,
        style: door && groundOf(door.src, plateStyle(door.src)).style,
      }}
    >
      {children}
    </FileEndContext>
  );
}
