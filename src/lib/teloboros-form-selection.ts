import { createEntryPlayback } from "./entry-playback.ts";
import type { TeloborosForm } from "./teloboros-artwork.ts";
import { readTeloborosHistory, saveTeloborosHistory } from "./teloboros-history.ts";

// Keep the reader's choice across navigation within the current tab.
// The server and fresh documents start with マックス. A document recreated
// by Back/Forward recovers the choice attached to that specific history entry.
let selected: TeloborosForm = "max";
let playbackId = 0;
let restoredEntry = false;

export function getTeloborosForm(): TeloborosForm {
  return selected;
}

export function restoreTeloborosForm(entryKey: string | undefined): TeloborosForm {
  if (entryKey && !restoredEntry) {
    restoredEntry = true;
    selected = readTeloborosHistory(entryKey)?.form ?? selected;
  }
  return selected;
}

export function selectTeloborosForm(form: TeloborosForm, entryKey?: string) {
  selected = form;
  saveTeloborosHistory(entryKey, { form });
}

export function createTeloborosEntryPlayback() {
  return Object.assign(createEntryPlayback(), { id: ++playbackId, form: getTeloborosForm() });
}

export type TeloborosEntryPlayback = ReturnType<typeof createTeloborosEntryPlayback>;
