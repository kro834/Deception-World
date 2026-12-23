import { plateRunStyle, plateWords, type RecordArt } from "@/lib/record-art";
import { recordImage, type RecordArtSlot } from "@/lib/record-images";
import { withWordBreaks } from "@/lib/name-breaks";

/** A plate's name as its words (each an inline block,
 * styles-library-zenith.css), so a name too long for one line of its window
 * (マキャベルゴアナイトメア, “犬”と“イサク”の謎 on a phone's row card, the
 * see-all strip) wraps between words: the name seams (仮面ライダー|, ・|) and
 * one after a quoted word's particle (“犬”と|“イサク”の謎), where WebKit
 * split イ|サク. One word longer than its line still breaks inside. */
const plateRun = (words: string) =>
  withWordBreaks(words)
    .replace(/([”」』][とのや])(?=[“「『])/gu, "$1\u200b")
    .split("\u200b")
    .filter(Boolean)
    .map((word, index) => <span key={index}>{word}</span>);

/** One of the pictures that share a frame. */
type Pane = { src: string; srcSet?: string; pos?: string };

const steps = (stem: string, widths: number[], pos?: string): Pane => ({
  src: `${stem}-${widths[0]}.webp`,
  srcSet: widths.map((width) => `${stem}-${width}.webp ${width}w`).join(", "),
  pos,
});

/* /library and /search show a record's picture bare (2026-12-24). What their
   index lacks for that stands here, by the record's address. */

/** Upright. The laboratory and the map take the pictures that the front page
 * pairs with them; ゼウス has an upright portrait beside his wide card. */
const UPRIGHT: Record<string, Pane> = {
  "/transformation-lab": steps("/record-art/saga-rexonance-max-20261221", [480, 960], "50% 12%"),
  "/world-map": { src: "/poster-card-16-delivery.webp", pos: "80% 50%" },
  "/managers/zeus": steps("/manager-zeus-detail", [240, 720], "50% 0%"),
};

/** Lying wide. A page that owns only uprights shows several of its own side by
 * side, each at its whole height. */
const WIDE: Record<string, Pane[]> = {
  "/meta-unitas-saga": ["middle", "ultra"].map((form) =>
    steps(`/meta-unitas-saga-20261023/${form}`, [640, 960], "50% 0%"),
  ),
  "/rexonance-saga-s-quasar": ["max", "ultra"].map((form) =>
    steps(`/teloboros-saga/${form}-portrait`, [640], "50% 0%"),
  ),
  "/saga-cinema": [1, 2, 3, 4].map((part) => ({ src: `/saga-cinema-assets/chapter-${part}.jpg` })),
  "/gallery-tours": [steps("/gallery/g113", [480, 900, 1448], "50% 0%")],
  "/exhibition": [steps("/gallery/g03", [480, 900, 1536])],
  // The records that open the seven groups of /search: the same figure as on
  // the record's own upright, lying wide.
  "/managers/zeus": [
    steps("/manager-zeus-thumb", [960], "42% 16%"),
    steps("/manager-zeus-detail", [240, 720], "50% 0%"),
  ],
  "/riders/saga": [steps("/gallery/g21", [480, 900, 1672], "50% 0%")],
  "/form-archive": ["abyss", "birth", "wrath"].map((form) =>
    steps(`/record-art/realm-royal-${form}`, [480, 960], "50% 0%"),
  ),
  "/dream-chapter": [steps("/gallery/g18", [480, 900, 1672], "50% 0%")],
  "/world": [steps("/gallery/g19", [480, 900, 1672], "50% 0%")],
  "/extreme-saga": [steps("/gallery/g94", [480, 900, 1448], "50% 20%")],
  "/far-from-saga": ["middle", "max", "ultra"].map((mode) =>
    steps(`/far-from-saga-20261022/${mode}`, [640, 960], "50% 0%"),
  ),
  "/world/ep/01": [
    { src: "/episode-01-hide-and-seek-delivery-600.webp" },
    { src: "/episodes/01/still-01.webp" },
  ],
  "/world/ep/03": [
    { src: "/episode-03-deception-world-delivery-600.webp" },
    { src: "/episodes/03/still-02.webp" },
  ],
  "/world/ep/04": [
    { src: "/episode-04-kill-delivery-600.webp" },
    { src: "/episodes/04/still-01.webp" },
  ],
};

/** The width a picture is decoded at. A 3x phone takes the 480px step of the
 * wall; a person's frame is taller than most portraits, so the picture is wider
 * than its frame; `half` and `third` share a wide frame. */
const PLATE_SIZES = {
  tile: "(max-width: 719px) 160px, 240px",
  person: "(max-width: 719px) 60vw, (max-width: 1099px) 40vw, 20vw",
  wide: "(max-width: 719px) 80vw, 50vw",
  half: "(max-width: 719px) 48vw, 25vw",
  third: "(max-width: 719px) 150px, 230px",
  lead: "(max-width: 719px) 75vw, 72vw",
  row: "120px",
  peek: "60px",
};

/** The window's slot (its decode width) from the frame's variant class. */
function slotOf(className?: string): RecordArtSlot {
  if (!className) return "card";
  if (className.includes("is-row")) return "row";
  if (className.includes("is-continue")) return "continue";
  if (className.includes("is-stop")) return "stop";
  return "card";
}

/** The index card's art window (rx10 STAGE): the record's picture, or a
 * typographic plate of its name when it has none, with its HUD code.
 * Decorative: the card's own title and link carry the words. `slot` names
 * the window's size so the picture is decoded at the pixels it paints. */
export function RecordArtFrame({
  art,
  title,
  className,
  eager = false,
  slot,
  sigil,
  of,
  shape = "tile",
}: {
  art: RecordArt;
  title: string;
  className?: string;
  eager?: boolean;
  slot?: RecordArtSlot;
  /** A record without a picture of its own: a crop of its page's key art,
   * set as a glass ring sigil over the plate (opt-in, /search). */
  sigil?: { src?: string; pos?: string };
  /** The record's address, where a page shows its picture bare. */
  of?: string;
  shape?: Exclude<keyof typeof PLATE_SIZES, "half" | "third">;
}) {
  const wide = shape === "wide" || shape === "lead";
  const own = of && ((wide && WIDE[of]) || (UPRIGHT[of] && [UPRIGHT[of]]));
  const panes: Pane[] = own || (of && art.src ? [{ src: art.src, pos: art.pos }] : []);
  if (panes.length)
    return (
      <span
        className="dxl-art"
        data-edition={art.edition}
        data-panes={panes.length}
        aria-hidden="true"
      >
        {panes.map(({ src, srcSet, pos }, index) => (
          <img
            key={src}
            {...(srcSet ? { src, srcSet } : recordImage(src))}
            sizes={PLATE_SIZES[panes.length > 2 ? "third" : panes.length > 1 ? "half" : shape]}
            alt=""
            // A phone shows the first of two and never asks for the second.
            loading={eager && !index ? "eager" : "lazy"}
            fetchPriority={eager && !index ? "high" : undefined}
            decoding="async"
            draggable={false}
            style={pos ? { objectPosition: pos } : undefined}
          />
        ))}
        <i>{art.code}</i>
      </span>
    );
  const ring = !art.src && sigil?.src ? sigil : undefined;
  return (
    <span
      className={className ? `dxl-art ${className}` : "dxl-art"}
      data-edition={art.edition}
      data-plate={art.src ? undefined : "type"}
      data-sigil={ring ? "true" : undefined}
      aria-hidden="true"
    >
      {ring?.src ? (
        <img
          className="dxl-sigil"
          {...recordImage(ring.src, slot ?? slotOf(className))}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          style={ring.pos ? { objectPosition: ring.pos } : undefined}
        />
      ) : null}
      {art.src ? (
        <img
          {...recordImage(art.src, slot ?? slotOf(className))}
          alt=""
          loading={eager ? "eager" : "lazy"}
          // The one eager frame is /library's hero picture, above the fold.
          fetchPriority={eager ? "high" : undefined}
          decoding="async"
          draggable={false}
          style={art.pos ? { objectPosition: art.pos } : undefined}
        />
      ) : (
        // The name's run goes to the sheet, which fits it to the window.
        <b style={plateRunStyle(plateWords(title))}>{plateRun(plateWords(title))}</b>
      )}
      <i>{art.code}</i>
    </span>
  );
}
