import { createEntryPlayback } from "./entry-playback.ts";
import type { TeloborosForm } from "./teloboros-artwork.ts";
import { TELOBOROS_HISTORY_CAPACITY, readTeloborosHistory, saveTeloborosHistory } from "./teloboros-history.ts";

// New visits in the same tab keep the reader's current form. Back/Forward
// restores the visited entry's own form, which also identifies its paused pose.
// A fresh document starts with マックス unless it restores that history entry.
const recentForms = new Map<string, TeloborosForm>();
let selected: TeloborosForm = "max";
let playbackId = 0;
let restoredEntry = false;

export function getTeloborosForm(): TeloborosForm {
  return selected;
}

export function restoreTeloborosForm(entryKey: string | undefined): TeloborosForm {
  if (!entryKey) return selected;
  const remembered = recentForms.get(entryKey);
  if (!restoredEntry) {
    restoredEntry = true;
    selected = remembered ?? readTeloborosHistory(entryKey)?.form ?? selected;
  } else if (remembered) {
    selected = remembered;
  }
  return selected;
}

export function selectTeloborosForm(form: TeloborosForm, entryKey?: string) {
  selected = form;
  if (entryKey) {
    recentForms.delete(entryKey);
    recentForms.set(entryKey, form);
    if (recentForms.size > TELOBOROS_HISTORY_CAPACITY) {
      const oldest = recentForms.keys().next().value;
      if (oldest !== undefined) recentForms.delete(oldest);
    }
  }
  saveTeloborosHistory(entryKey, { form });
}

export function createTeloborosEntryPlayback() {
  return Object.assign(createEntryPlayback(), { id: ++playbackId, form: getTeloborosForm() });
}

export type TeloborosEntryPlayback = ReturnType<typeof createTeloborosEntryPlayback>;
