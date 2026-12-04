import { useEffect } from "react";

const LEGACY_AI_STORAGE_KEYS = [
  "archive-ai-pending-v1",
  "archive-ai-session-v1",
  "deception-world:archive-ai-health:v1",
  "deception-world:archive-models:v2",
] as const;

export const LEGACY_RETIREMENT_DONE_KEY = "dw_legacy_retirement_v1_done";

function markRetired() {
  try {
    window.localStorage.setItem(LEGACY_RETIREMENT_DONE_KEY, "1");
  } catch {
    // Storage can be unavailable in private browsing.
  }
  try {
    window.sessionStorage.setItem(LEGACY_RETIREMENT_DONE_KEY, "1");
  } catch {
    // Storage can be unavailable in private browsing.
  }
}

/**
 * Removes browser data left by the retired chat feature. Always attempts
 * IndexedDB deletion independently of Web Storage availability, and records
 * completion only when both storage cleanup and IDB deletion confirm success
 * (or when IndexedDB is unsupported), preserving retries on any failure.
 */
export function LegacyDataRetirement() {
  useEffect(() => {
    let storageOk = true;
    for (const key of LEGACY_AI_STORAGE_KEYS) {
      try {
        window.localStorage.removeItem(key);
      } catch {
        storageOk = false;
      }
      try {
        window.sessionStorage.removeItem(key);
      } catch {
        storageOk = false;
      }
    }

    try {
      const idb = window.indexedDB;
      if (!idb || typeof idb.deleteDatabase !== "function") {
        if (storageOk) markRetired();
        return;
      }
      const request = idb.deleteDatabase("deception-world-ai");
      if (!request) {
        if (storageOk) markRetired();
        return;
      }
      request.onsuccess = () => {
        if (storageOk) markRetired();
      };
      // Leave unmarked on error or blocked so the next visit retries cleanup.
    } catch {
      // Leave unmarked on exception so the next visit retries cleanup.
    }
  }, []);

  return null;
}
