const KEY = "dw-command-deck-selection-v1";
export type DeckSelection = { scene: number; artwork: number; lastWorld?: number; lastDream?: number; lastFinal?: number };
export function readDeckSelection(storage: Pick<Storage, "getItem">, counts: readonly number[]): DeckSelection | null {
  try {
    const value = JSON.parse(storage.getItem(KEY) ?? "null");
    if (!value || !Number.isInteger(value.scene) || value.scene < 0 || value.scene >= counts.length || !Number.isInteger(value.artwork)) return null;

    // The third work used to have three prints. Its saved indices now share the single logo.
    const isRetiredPrint = (index: unknown) => counts[2] === 1 && (index === 1 || index === 2);
    const artwork = value.scene === 2 && isRetiredPrint(value.artwork) ? 0 : value.artwork;
    if (artwork < 0 || artwork >= counts[value.scene]) return null;

    const { lastWorld, lastDream } = value;
    const lastFinal = isRetiredPrint(value.lastFinal) ? 0 : value.lastFinal;
    return {
      scene: value.scene,
      artwork,
      ...(Number.isInteger(lastDream) && lastDream >= 0 && lastDream < counts[1] ? { lastDream } : {}),
      ...(Number.isInteger(lastFinal) && lastFinal >= 0 && lastFinal < counts[2] ? { lastFinal } : {}),
      ...(Number.isInteger(lastWorld) && lastWorld >= 0 && lastWorld < counts[0] ? { lastWorld } : {}),
    };
  } catch { return null; }
}
export function saveDeckSelection(storage: Pick<Storage, "setItem">, selection: DeckSelection) {
  try { storage.setItem(KEY, JSON.stringify(selection)); } catch { /* Browsing remains available with storage disabled. */ }
}
