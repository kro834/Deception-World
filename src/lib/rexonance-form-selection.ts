import type { RexonanceStage } from "./rexonance-calls";

let selected: RexonanceStage = "standard";

/** A fresh document starts on High. In-app navigation retains the last choice. */
export function getRexonanceStage(): RexonanceStage {
  return selected;
}

export function selectRexonanceStage(stage: RexonanceStage) {
  selected = stage;
}
