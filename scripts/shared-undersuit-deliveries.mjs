// The five live suit-up figures share one owner drawing, registered to each armor.
import { REXONANCE_SUIT_UNDERSUIT } from "../src/lib/rexonance-suit.ts";
import { FAR_FROM_SUIT_UNDERSUIT } from "../src/lib/far-from-suit.ts";
import { ILLUSIONCULUM_SUIT_UNDERSUIT } from "../src/lib/illusionculum-suit.ts";
import { META_UNITAS_RX_UNDERSUIT } from "../src/lib/meta-unitas-rx-suit.ts";
import { TELOBOROS_RX_UNDERSUIT } from "../src/lib/teloboros-rx-suit.ts";

export const SHARED_UNDERSUIT_DELIVERIES = Object.freeze([
  REXONANCE_SUIT_UNDERSUIT,
  FAR_FROM_SUIT_UNDERSUIT,
  ILLUSIONCULUM_SUIT_UNDERSUIT,
  META_UNITAS_RX_UNDERSUIT,
  TELOBOROS_RX_UNDERSUIT,
]);
