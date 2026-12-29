export const DREAM_RECORD_COLLECTION_KEY: string;
export type DreamRecordCollectionState = {
  ids: number[];
  available: boolean;
  pendingIds?: number[];
};
export function validateDreamRecordCollection(
  value: unknown,
  canonicalIds: readonly number[],
): number[];
export function dreamRecordCollectionFocus(ids: readonly number[], removed: number): number | null;
export function createDreamRecordCollection(
  canonicalIds: readonly number[],
  environment?: {
    readonly localStorage?: Pick<Storage, "getItem" | "setItem">;
    readonly navigator?: { readonly locks?: Pick<LockManager, "request"> };
    readonly sessionStorage?: Pick<Storage, "getItem" | "setItem" | "removeItem">;
    readonly history?: Pick<History, "state">;
    readonly performance?: Pick<Performance, "getEntriesByType" | "timeOrigin">;
    addEventListener?: Window["addEventListener"];
    dispatchEvent?: Window["dispatchEvent"];
  },
  onRecovered?: (state: DreamRecordCollectionState) => void,
): {
  snapshot(): DreamRecordCollectionState;
  refresh(): DreamRecordCollectionState;
  setSaved(
    id: number,
    saved: boolean,
    onSettled?: (state: DreamRecordCollectionState) => void,
  ): DreamRecordCollectionState;
};
export function watchDreamRecordCollection(
  collection: ReturnType<typeof createDreamRecordCollection>,
  onChange: (state: DreamRecordCollectionState) => void,
  environment?: Pick<Window, "addEventListener" | "removeEventListener">,
): () => void;
