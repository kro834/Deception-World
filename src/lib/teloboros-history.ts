import type { TeloborosForm } from "./teloboros-artwork.ts";

const route = "/rexonance-saga-s-quasar";
const storageKey = "dw:teloboros:history:v1";
export const TELOBOROS_HISTORY_CAPACITY = 12;

export type TeloborosCheckpoint = { form: TeloborosForm; progress: number };
type Entry = { key: string; form?: TeloborosForm; checkpoint?: TeloborosCheckpoint };

function isForm(value: unknown): value is TeloborosForm {
  return value === "max" || value === "ultra";
}

function readEntries(): Entry[] {
  try {
    const entries: unknown = JSON.parse(window.sessionStorage.getItem(storageKey) ?? "[]");
    if (!Array.isArray(entries)) return [];
    return entries.flatMap((entry): Entry[] => {
      if (typeof entry?.key !== "string") return [];
      const { form, checkpoint } = entry;
      return [{
        key: entry.key,
        form: isForm(form) ? form : undefined,
        checkpoint: isForm(checkpoint?.form) && Number.isFinite(checkpoint.progress) &&
          checkpoint.progress >= 0 && checkpoint.progress <= 1
          ? { form: checkpoint.form, progress: checkpoint.progress }
          : undefined,
      }];
    }).slice(-TELOBOROS_HISTORY_CAPACITY);
  } catch {
    return [];
  }
}

export function readTeloborosHistory(key: string | undefined): Entry | undefined {
  if (!key || typeof window === "undefined") return undefined;
  const [navigation] = (window.performance?.getEntriesByType?.("navigation") ?? []) as PerformanceNavigationTiming[];
  if (navigation?.type !== "back_forward" || window.location.pathname !== route ||
      window.history.state?.__TSR_key !== key) return undefined;
  try {
    if (new URL(navigation.name).pathname === route) return readEntries().find((entry) => entry.key === key);
  } catch {
    // No valid document navigation URL, so the entry identity is uncertain.
  }
  return undefined;
}

export function saveTeloborosHistory(key: string | undefined, update: Omit<Entry, "key">) {
  if (!key || typeof window === "undefined") return;
  const entries = readEntries();
  const entry = { ...entries.find((existing) => existing.key === key), ...update, key };
  const retained = entries.filter((existing) => existing.key !== key);
  if (entry.form || entry.checkpoint) retained.push(entry);
  try {
    window.sessionStorage.setItem(storageKey, JSON.stringify(retained.slice(-TELOBOROS_HISTORY_CAPACITY)));
  } catch {
    // Private browsing or blocked storage can leave only the in-memory history.
  }
}
