import { LAB_PART_RECORDS } from "./transformation-lab-records.generated.ts";
import type { LabRider, LabZoom } from "./transformation-lab-state.js";

export { LAB_PART_RECORDS };

export type LabPartRecord = { title: string; description: string; href: string };
export const LAB_PART_LABELS: Record<LabZoom, string> = {
  full: "全身",
  head: "頭部",
  reactor: "中枢",
  legs: "脚部",
};

export function labPartRecord(rider: LabRider, zoom: LabZoom): LabPartRecord {
  return LAB_PART_RECORDS[rider][zoom];
}
