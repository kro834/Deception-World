import type { CSSProperties } from "react";
import {
  GALLERY_CURTAIN_STICKER_ITEMS as STICKERS,
  GALLERY_CURTAIN_STICKERS,
  galleryCurtainStickerSrc as stickerSrc,
} from "./gallery-curtain-stickers";

export { GALLERY_CURTAIN_STICKERS };

/** Two weighted velvet panels. Only transforms move; the folds stay on the cloth. */
export function GalleryCurtain({
  phase,
  calm = false,
}: {
  phase: "covering" | "revealing";
  calm?: boolean;
}) {
  return (
    <div
      className={`load-gate gallery-curtain is-${phase}${calm ? " is-calm" : ""}`}
      role="status"
      aria-live="polite"
      aria-label={
        phase === "covering" ? "展示室のカーテンを閉じています" : "展示室のカーテンを開いています"
      }
      aria-busy={phase === "covering"}
    >
      <div className="gallery-curtain-rail" aria-hidden="true" />
      {["left", "right"].map((side) => (
        <div key={side} className={`gallery-curtain-panel is-${side}`} aria-hidden="true">
          <div className="gallery-curtain-cloth">
            {Array.from({ length: 12 }, (_, index) => (
              <i key={index} style={{ "--fold": index } as CSSProperties} />
            ))}
            <span className="gallery-curtain-drape-sheen" />
            <span className="gallery-curtain-seam-edge" />
            <div className="gallery-curtain-stickers">
              {STICKERS.filter((sticker) => sticker.side === side).map((sticker) => (
                <img
                  key={sticker.src}
                  src={stickerSrc(sticker.src)}
                  alt=""
                  // Warmed and decoded ahead (gallery-sticker-warmup.ts): paint
                  // the decoded sticker in the curtain's first frame, never
                  // an empty spot that fills in a moment later.
                  decoding="sync"
                  loading="eager"
                  fetchPriority="high"
                  draggable={false}
                  style={
                    {
                      "--sticker-x": `${sticker.x}%`,
                      "--sticker-y": `${sticker.y}%`,
                      "--sticker-r": `${sticker.r}deg`,
                      "--sticker-h": sticker.h,
                    } as CSSProperties
                  }
                />
              ))}
            </div>
          </div>
          <div className="gallery-curtain-hem" />
        </div>
      ))}
    </div>
  );
}
