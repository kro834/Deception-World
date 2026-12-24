import type { ReactNode } from "react";
import { dossierImage, riderPortraitImage } from "@/lib/dossier-images";
import {
  ringPair,
  riderFileFor,
  type CastPair,
  type CastRow,
  type CastSideManagerKey,
} from "@/lib/cast-side-pairs";
import { LAUNCHER_TILE_IMAGES } from "@/lib/thumbnail-images";

/* The cast turn's faces (手首で裏返す, owner 2026-12-03). Both sides of a card
   are in the markup; html[data-side] shows one as a still. The 3D layer is
   shown only while the card turns (the engine sets data-turn-live). Its
   halves are filled from the rest faces at that moment, so they carry no
   picture of their own. No text and no art of their own: the names and
   pictures are the records'. */

/** The page that lifts: the person's left half and the rider's right half
    lie under a leaf hinged on the centre line. */
export function TurnLayer({ shape }: { shape: "disc" | "rect" }) {
  // Divs only: the World's older sheets style every span, i and b inside a
  // portrait link (styles-world/04.css), and none of that belongs here.
  return (
    <div className={`turn-3d is-${shape}`} aria-hidden="true">
      <div className="turn-half is-base-l">
        <div className="turn-art" />
        <div className="turn-shade" />
      </div>
      <div className="turn-half is-base-r">
        <div className="turn-art" />
        <div className="turn-shade" />
      </div>
      <div className="turn-leaf">
        <div className="turn-half is-face-f">
          <div className="turn-art" />
        </div>
        <div className="turn-half is-face-b">
          <div className="turn-art" />
        </div>
        <div className="turn-shade" />
      </div>
      <div className="turn-spine" />
    </div>
  );
}

// The medallion is 82-149 px: ヴァンダール's file has its own key visual in
// launcher sizes; the other riders' records have their delivery WebP.
const RING_FACE_SIZES = "(max-width: 560px) 32vw, 150px";
function ringRiderFace(key: CastSideManagerKey, riderImg: string) {
  const file = riderFileFor(key);
  const tile = file ? LAUNCHER_TILE_IMAGES[`/riders/${file}`] : undefined;
  if (tile) {
    return {
      src: tile.variants[tile.variants.length - 1].path,
      srcSet: tile.variants.map((variant) => `${variant.path} ${variant.width}w`).join(", "),
      sizes: RING_FACE_SIZES,
    };
  }
  return { src: riderImg, ...dossierImage(riderImg) };
}

/** A 六詠 portrait's rider side: after the portrait's name inside its link
    (the link's own picture is the person side). */
export function CastTurnFace({ member }: { member: CastSideManagerKey }) {
  const pair = ringPair(member);
  if (!pair) return null;
  const face = ringRiderFace(member, pair.riderImg);
  return (
    <>
      <div className="turn-face is-disc" data-turn-card={member} aria-hidden="true">
        <div className="turn-lit is-human" />
        <div className="turn-lit is-rider" />
        <div className="turn-clip">
          <img
            className="turn-rest"
            data-turn-rest="rider"
            data-turn-crop=""
            src={face.src}
            srcSet={face.srcSet}
            sizes={face.sizes}
            alt=""
            loading="lazy"
            decoding="async"
          />
        </div>
        <TurnLayer shape="disc" />
      </div>
      {/* The rider side's gold rim over the frame's own (approved pictures
          ring-rider.png and desktop.png): above the frame, so outside the
          face (whose arrival makes it a layer of its own). */}
      <div className="turn-rim" aria-hidden="true" />
      <b className="turn-name" id={`turn-name-${member}`} data-turn-name="rider" aria-hidden="true">
        {pair.riderName}
      </b>
    </>
  );
}

// An EP card is two to a row on phones and up to 280 px wide from 720 px on; one
// alone takes the column, up to 480 px (styles-episode-page.css).
const CAST_FACE_SIZES = "(max-width: 719px) 45vw, 280px";
const CAST_FACE_ALONE_SIZES = "(max-width: 511px) calc(100vw - 32px), 480px";

/** An EP cast card with two sides. `rider` is the card's own picture,
    unchanged; the person's face comes from the file the card opens. */
export function CastTurnCard({
  member,
  pair,
  nameId,
  rider,
  alone,
}: {
  member: CastRow;
  pair: CastPair;
  nameId: string;
  rider: ReactNode;
  alone?: boolean;
}) {
  // The civilian portraits have smaller files for small surfaces: a phone's
  // card is 176 px wide, so 528 px at 3x.
  const small = riderPortraitImage(pair.personImg).srcSet;
  const person = small ? { srcSet: small } : dossierImage(pair.personImg);
  const parts = pair.labelParts;
  return (
    <>
      <div className="turn-lit is-human" aria-hidden="true" />
      <div className="turn-lit is-rider" aria-hidden="true" />
      <span className="ep-cast-art" data-turn-card={pair.key}>
        <img
          data-turn-rest="human"
          src={pair.personImg}
          srcSet={person.srcSet}
          sizes={person.srcSet ? (alone ? CAST_FACE_ALONE_SIZES : CAST_FACE_SIZES) : undefined}
          alt=""
          style={{ objectPosition: pair.personPos }}
          loading="lazy"
          decoding="async"
        />
        {rider}
      </span>
      <TurnLayer shape="rect" />
      <span className="ep-cast-name" id={nameId}>
        {parts ? (
          <>
            <span data-turn-part="human">{parts[0]}</span>
            <span data-turn-part="rider">{parts[1]}</span>
          </>
        ) : (
          member.label
        )}
      </span>
    </>
  );
}
