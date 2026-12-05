import { prepareFittedUndersuit } from "./fitted-undersuit.ts";
import { TELOBOROS_RX_PIECES } from "./teloboros-rx-suit.ts";

export function* prepareTeloborosEntryUndersuit(
  document: Document,
  undersuit: CanvasImageSource,
  armour: CanvasImageSource,
  size: { readonly width: number; readonly height: number },
  field: Parameters<typeof prepareFittedUndersuit>[4],
  atlas?: CanvasImageSource | null,
) {
  const limbs = [
    { prefix: "arm-l-", group: "arms", x: 120, y: 431, w: 101, h: 140 },
    { prefix: "arm-r-", group: "arms", x: 480, y: 431, w: 102, h: 140 },
    { prefix: "leg-l-", group: "legs", x: 0, y: 666, w: 346, h: size.height - 666 },
    { prefix: "leg-r-", group: "legs", x: 346, y: 666, w: size.width - 346, h: size.height - 666 },
  ] as const;
  return yield* prepareFittedUndersuit(
    document,
    undersuit,
    armour,
    size,
    field,
    atlas
      ? {
          atlas,
          limbs: limbs.map((limb) => ({
            ...limb,
            pieces: TELOBOROS_RX_PIECES.filter((p) => p.id.startsWith(limb.prefix)),
          })),
        }
      : undefined,
  );
}
