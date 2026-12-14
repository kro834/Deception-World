import { createEntryPlayback } from "./entry-playback.ts";
import type { TeloborosForm } from "./teloboros-artwork.ts";
import { TELOBOROS_HISTORY_CAPACITY, readTeloborosHistory, saveTeloborosHistory, type TeloborosCheckpoint } from "./teloboros-history.ts";

export type TeloborosVisit = { key: string; form: TeloborosForm; checkpoint?: TeloborosCheckpoint };

// Chapter entries share their visit's controls. The browser history menu can
// jump directly to another visit without unmounting the route in between.
const visitsByEntry = new Map<string, TeloborosVisit>();
let selected: TeloborosForm = "max";
let playbackId = 0;
let restoredEntry = false;

export function getTeloborosForm(): TeloborosForm {
  return selected;
}

export function restoreTeloborosVisit(entryKey: string, active?: TeloborosVisit): TeloborosVisit {
  const saved = restoredEntry ? undefined : readTeloborosHistory(entryKey);
  restoredEntry = true;
  const visit = visitsByEntry.get(entryKey) ?? active ?? {
    key: entryKey,
    form: saved?.form ?? selected,
    checkpoint: saved?.checkpoint,
  };
  visitsByEntry.delete(entryKey);
  visitsByEntry.set(entryKey, visit);
  if (visitsByEntry.size > TELOBOROS_HISTORY_CAPACITY) {
    const oldest = visitsByEntry.keys().next().value;
    if (oldest !== undefined) visitsByEntry.delete(oldest);
  }
  return visit;
}

export function selectTeloborosForm(form: TeloborosForm, entryKey?: string, visit?: TeloborosVisit) {
  selected = form;
  if (visit) visit.form = form;
  saveTeloborosHistory(entryKey, { form });
}

export function createTeloborosEntryPlayback() {
  return Object.assign(createEntryPlayback(), { id: ++playbackId, form: getTeloborosForm() });
}

export type TeloborosEntryPlayback = ReturnType<typeof createTeloborosEntryPlayback>;
