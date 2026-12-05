import type { FarFromEntryPiece } from "@/lib/far-from-entry-suit";
import { NANITE_SKIN, NANITE_SKIN_GROUP_BEAT, type NaniteSkinLayer } from "@/lib/nanite-skin";

type Box = { x: number; y: number; w: number; h: number };
type Size = { width: number; height: number };

function smooth(value: number) {
  const u = Math.max(0, Math.min(1, value));
  return u * u * (3 - 2 * u);
}

/** Use the latest arrival belonging to this arm or leg in its authored box.
 * The wireframe path has no skin field and supplies its plate seat instead. */
function armourArrival(piece: FarFromEntryPiece, field: NaniteSkinLayer["field"]) {
  const grid = NANITE_SKIN.grid;
  const group = NANITE_SKIN_GROUP_BEAT[piece.group];
  let last = -Infinity;
  const x1 = Math.min(field.width, Math.ceil((piece.x + piece.w) / grid));
  const y1 = Math.min(field.height, Math.ceil((piece.y + piece.h) / grid));
  for (let y = Math.max(0, Math.floor(piece.y / grid)); y < y1; y += 1) {
    for (let x = Math.max(0, Math.floor(piece.x / grid)); x < x1; x += 1) {
      const index = y * field.width + x;
      if (field.region && field.region[index] !== group) continue;
      if (Number.isFinite(field.time[index])) last = Math.max(last, field.time[index]);
    }
  }
  const front = NANITE_SKIN.front;
  return last + front.lag + front.click + front.pop;
}

export function mountFarFromEntryWearer(
  slot: HTMLElement,
  size: Size,
  placement: Box,
  under: CanvasImageSource,
  atlas: CanvasImageSource,
  pieces: readonly FarFromEntryPiece[],
  fit: ArrayLike<number>,
) {
  const { width, height } = size;
  const make = () => Object.assign(slot.ownerDocument.createElement("canvas"), { width, height });
  const canvas = make();
  const excess = make();
  const paint = canvas.getContext("2d");
  const matte = excess.getContext("2d");
  if (!paint || !matte) {
    canvas.width = canvas.height = excess.width = excess.height = 0;
    return null;
  }
  const limbs = pieces.flatMap((piece, index) => {
    if (!/^(?:arm-(?:fist|bracer)|boot|shin)-[lr]$/.test(piece.id)) return [];
    const side = piece.id.endsWith("-l");
    const margin = Math.ceil(width * 0.055);
    const x = Math.max(side ? 0 : width / 2, piece.x - margin);
    const y = Math.max(0, piece.y - margin);
    const right = Math.min(side ? width / 2 : width, piece.x + piece.w + margin);
    return [
      {
        piece,
        fit: fit[index],
        x,
        y,
        w: right - x,
        h: Math.min(height, piece.y + piece.h + margin) - y,
        arrival: -Infinity,
        shown: 0,
      },
    ];
  });
  matte.drawImage(under, placement.x, placement.y, placement.w, placement.h);
  matte.globalCompositeOperation = "destination-out";
  // The arm and leg atlas excludes the ribbons and tail crossing these
  // boxes. Their opacity would otherwise hide the protruding wearer.
  for (const piece of pieces) {
    if (piece.group !== "arms" && piece.group !== "legs") continue;
    matte.drawImage(
      atlas,
      piece.ax,
      piece.ay,
      piece.w,
      piece.h,
      piece.x,
      piece.y,
      piece.w,
      piece.h,
    );
  }

  const background = slot.style.backgroundImage;
  Object.assign(canvas.style, {
    position: "absolute",
    inset: "0",
    width: "100%",
    height: "100%",
    pointerEvents: "none",
  });
  canvas.setAttribute("aria-hidden", "true");
  let shown = false;
  const restore = () => {
    if (!shown) return;
    shown = false;
    canvas.remove();
    slot.style.backgroundImage = background;
  };
  return {
    setField(field: NaniteSkinLayer["field"]) {
      for (const limb of limbs) limb.arrival = armourArrival(limb.piece, field);
    },
    draw(ms: number, progress: number | null) {
      let changed = false;
      let visible = false;
      for (const limb of limbs) {
        const alpha =
          progress !== null && Number.isFinite(limb.arrival)
            ? smooth((progress - limb.arrival + 0.014) / 0.017)
            : smooth((ms - limb.fit + 28) / 40);
        changed ||= alpha !== limb.shown;
        limb.shown = alpha;
        visible ||= alpha > 0;
      }
      if (!visible) {
        restore();
        return;
      }
      if (!changed) return;
      paint.clearRect(0, 0, width, height);
      paint.drawImage(under, placement.x, placement.y, placement.w, placement.h);
      paint.globalCompositeOperation = "destination-out";
      for (const { x, y, w, h, shown: alpha } of limbs) {
        if (!alpha) continue;
        paint.globalAlpha = alpha;
        paint.drawImage(excess, x, y, w, h, x, y, w, h);
      }
      paint.globalAlpha = 1;
      paint.globalCompositeOperation = "source-over";
      if (!shown) {
        shown = true;
        slot.append(canvas);
        slot.style.backgroundImage = "none";
      }
    },
    release() {
      restore();
      canvas.width = canvas.height = excess.width = excess.height = 0;
    },
  };
}
