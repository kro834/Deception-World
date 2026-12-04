import { keepRetriedImport } from "@/lib/chunk-retry.js";

/* The opening dive's engine after a failed fetch (title-sequence.tsx
   prepares the dive, opening-handoff.tsx runs it, and both must hold the
   same module instance: the prepared scene lives in the module).

   Both ask with a plain import("./opening-dive") first (the browser's module
   map answers a loaded chunk, and gives the two the same instance). A fetch
   that failed stays failed under that URL for the document, so the plain
   import could never load it again: after a failure both come here, where
   the chunk is taken once more at once under a fresh URL (chunk-retry) and
   the module that brings is kept, one instance for the two of them. This
   module is itself imported only after a failure (its own small chunk). */
const DIVE_RETRY = { attempts: 2, delays: [0], timeoutMs: 0 } as const;
const retried = keepRetriedImport(() => import("./opening-dive"));

export const retryOpeningDive = () => retried(DIVE_RETRY);
