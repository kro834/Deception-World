import type { CSSProperties } from "react";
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

/** One of the pictures that share a frame. `fill`: a picture of a wider shape
 * than its pane fills the pane's height, so it is this many times as wide. */
type Pane = { src: string; srcSet?: string; pos?: string; fill?: number };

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
  "/world-map": { ...steps("/record-art/tile-map", [768, 1200], "80% 50%"), fill: 2.1 },
  "/ex-saga-driver": { ...steps("/record-art/tile-driver", [768, 1200]), fill: 2.1 },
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
  "/saga-cinema": [1, 2, 3, 4].map((part) => steps(`/record-art/tile-cinema-${part}`, [360, 720])),
  "/gallery-tours": [steps("/gallery/g84", [480, 900, 1536], "50% 0%")],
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
  "/far-from-saga": ["middle", "max", "ultra"].map((mode) => ({
    ...steps(`/far-from-saga-20261022/${mode}`, [640, 960], "50% 0%"),
    fill: 1.4,
  })),
  "/world/ep/01": [
    { src: "/episode-01-hide-and-seek-delivery-600.webp" },
    steps("/record-art/tile-episode-01", [360, 720]),
  ],
  "/world/ep/03": [
    { src: "/episode-03-deception-world-delivery-600.webp" },
    steps("/record-art/tile-episode-03", [360, 720]),
  ],
  "/world/ep/04": [
    { src: "/episode-04-kill-delivery-600.webp" },
    steps("/record-art/tile-episode-04", [360, 720]),
  ],
};

/** The smaller file of a picture, by the file it is asked for: a phone's tile
 * (scripts/build-library-tiles.mjs), a 120px row (the World launcher's 240px
 * portraits). A picture of one size only names that here as well. */
const tile = (name: string) => `/record-art/tile-${name}-360.webp 360w`;
const SMALLER: Record<string, string> = {
  "/record-art/saga-rexonance-max-20261221-480.webp": tile("rexonance-max"),
  "/archive-media/thumbs/saga-rexonance-ultra-20261221.webp": tile("rexonance-ultra"),
  "/archive-media/thumbs/saga-extreme-ultra.webp": tile("extreme-ultra"),
  "/archive-media/thumbs/realm-royal.webp": tile("realm-royal"),
  "/poster-card-03-delivery.webp": `${tile("world")}, /record-art/tile-world-720.webp 720w, /poster-card-03-delivery.webp 1086w`,
  "/dream-chapter-poster-thumb-01.jpeg": tile("dream"),
  "/gallery/g01-480.webp": tile("gallery"),
  "/far-from-saga-20261022/middle-640.webp": `${tile("far-from")}, /far-from-saga-20261022/middle-tile-400.webp 400w`,
  "/illusionculum-saga-20261023/hero-tile-400.webp": `${tile("illusionculum")}, /illusionculum-saga-20261023/hero-tile-640.webp 640w`,
  "/rider-far-from-saga-max-delivery-640.webp": tile("final"),
  "/meta-unitas-saga-20261023/middle-640.webp": tile("meta-middle"),
  "/meta-unitas-saga-20261023/ultra-640.webp": tile("meta-ultra"),
  "/teloboros-saga/max-portrait-640.webp": tile("s-quasar-max"),
  "/teloboros-saga/ultra-portrait-640.webp": tile("s-quasar-ultra"),
  "/manager-rex-loi-thumb-480.webp": "/manager-rex-loi-240.webp 240w",
  "/manager-shuza-thumb-480.webp": "/manager-shuza-240.webp 240w",
  "/manager-lejas-portrait-thumb-480.webp": "/manager-lejas-240.webp 240w",
  "/manager-opus-thumb-480.webp": "/manager-opus-240.webp 240w",
  "/manager-reemu-thumb-480.webp": "/manager-reemu-240.webp 240w",
  "/character-terra-360.webp": "/character-terra-240.webp 240w",
  "/character-luna-360.webp": "/character-luna-240.webp 240w",
  "/character-yoake-mamori-delivery-360.webp": "/character-yoake-mamori-delivery-240.webp 240w",
};

/** The Dream Chapter's people own one full file each (up to 1254 x 1254, 6 MB
 * decoded) for a phone's 112px row and 169px frame. `row`: the step for a row;
 * `card`: the step for a frame, where the full file is wider than it needs. */
const people = (name: string, width: number, card?: number) => ({
  row: `/record-art/tile-${name}-480.webp 480w`,
  card: card ? `/record-art/tile-${name}-${card}.webp ${card}w` : "",
  full: `/dream-chapter-${name}-delivery.webp ${width}w`,
});
const PEOPLE: Record<string, ReturnType<typeof people>> = {
  "/dream-chapter-ciel.jpeg": people("ciel", 1022, 720),
  "/dream-chapter-keiya.jpeg": people("keiya", 736),
  "/dream-chapter-kaisaku.jpeg": people("kaisaku", 638),
  "/dream-chapter-nihil.jpeg": people("nihil", 1731, 960),
  "/dream-chapter-lord-knight.jpeg": people("lord-knight", 1024, 720),
  "/dream-chapter-lord-chaos.jpeg": people("lord-chaos", 960, 720),
  "/dream-chapter-dread.jpeg": people("dread", 1024, 720),
  "/dream-chapter-lupin.jpeg": people("lupin", 1254, 960),
};

/** A pane's candidates, the smaller file first. It also stands for a 320px file
 * of its own picture: the Dream poster's weighs three times as much. */
function paneImage({ src, srcSet }: Pane, shape: keyof typeof PLATE_SIZES) {
  const person = PEOPLE[src];
  if (person) {
    const step = shape === "row" || shape === "peek" ? person.row : person.card;
    return { src, srcSet: [step, person.full].filter(Boolean).join(", ") };
  }
  const image = srcSet ? { src, srcSet } : recordImage(src);
  const smaller = SMALLER[src];
  const larger = ("srcSet" in image && image.srcSet) || "";
  const wider = larger.split(", ").filter((step) => step && !(smaller && step.endsWith(" 320w")));
  return { ...image, srcSet: [smaller, ...wider].filter(Boolean).join(", ") || undefined };
}

/** The width a frame's picture is decoded at: near two source pixels for each
 * of a phone's CSS pixels, 1.2 to 1.5 elsewhere. The panes share their frame. */
const PLATE_SIZES = {
  // Three, four, then six in a row: 216 to 365px wide up to a window of 2600px.
  tile: [
    "(max-width: 719px) 27vw",
    "(min-width: 2600px) 15vw",
    "(min-resolution: 1.5dppx) 240px",
    "360px",
  ],
  // A person's frame is taller than most portraits: the picture is wider than it.
  person: ["(max-width: 719px) 27vw", "(max-width: 1099px) 40vw", "20vw"],
  poster: ["(max-width: 719px) 60vw", "640px"],
  wide: ["(max-width: 719px) 60vw", "54vw"],
  // An episode: two in a phone's row. The films: one frame across the window.
  still: ["(max-width: 719px) 38vw", "54vw"],
  films: ["(max-width: 719px) 60vw", "110vw"],
  lead: ["(max-width: 719px) 75vw", "72vw"],
  row: ["80px"],
  resume: ["(max-width: 719px) 100vw", "(max-width: 1099px) 55vw", "35vw"],
  peek: ["60px"],
};
const sizesOf = (shape: keyof typeof PLATE_SIZES, share: number) =>
  PLATE_SIZES[shape]
    .map((size) =>
      share === 1 ? size : size.replace(/\S+$/, (width) => `calc(${width} * ${share})`),
    )
    .join(", ");
const LYING = new Set<string>(["wide", "still", "films", "lead"]);

/** The window's slot (its decode width) from the frame's variant class. */
function slotOf(className?: string): RecordArtSlot {
  if (!className) return "card";
  if (className.includes("is-row")) return "row";
  if (className.includes("is-continue")) return "continue";
  if (className.includes("is-stop")) return "stop";
  return "card";
}

/** Where /search's sheet sets a picture that names no place of its own. */
const GROUND_POSITION = "50% 18%";

/** A picture's place and, where the page gives one, the small copy of itself
 * that stands in its box until the file is there. */
function paneStyle(pos?: string, ground?: string): CSSProperties | undefined {
  if (!ground) return pos ? { objectPosition: pos } : undefined;
  return {
    objectPosition: pos,
    background: `url("data:image/webp;base64,${ground}") ${pos ?? GROUND_POSITION} / cover no-repeat`,
  };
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
  grounds,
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
  shape?: keyof typeof PLATE_SIZES;
  /** Small copies of the pictures, by address (search-art-grounds.generated.ts). */
  grounds?: Readonly<Record<string, string>>;
}) {
  const own = of && ((LYING.has(shape) && WIDE[of]) || (UPRIGHT[of] && [UPRIGHT[of]]));
  const panes: Pane[] = own || (of && art.src ? [{ src: art.src, pos: art.pos }] : []);
  if (panes.length)
    return (
      <span
        className={className ? `dxl-art ${className}` : "dxl-art"}
        data-edition={art.edition}
        data-panes={panes.length}
        aria-hidden="true"
      >
        {panes.map((pane, index) => {
          const image = paneImage(pane, shape);
          return (
            <img
              key={pane.src}
              {...image}
              sizes={sizesOf(shape, (pane.fill ?? 1) / panes.length)}
              alt=""
              // A phone shows the first of two and never asks for the second.
              loading={eager && !index ? "eager" : "lazy"}
              fetchPriority={eager && !index ? "high" : undefined}
              decoding="async"
              draggable={false}
              style={paneStyle(pane.pos, grounds?.[image.src])}
            />
          );
        })}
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
