import stylesheet from "@/styles-teloboros-entry.css?url";

let ready: Promise<boolean> | null = null;
let loaded = false;

/** Whether the sheet is in already (read on the entry's first render: the
 * cover's arrival is designed only when it is; otherwise the cover is simply
 * there, as before). */
export function teloborosEntryStyleReady(): boolean {
  return loaded;
}

export function prepareTeloborosEntryStyle(): Promise<boolean> {
  if (ready) return ready;
  ready = new Promise<boolean>((resolve) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = stylesheet;
    const finish = (done: boolean) => {
      window.clearTimeout(timer);
      link.onload = null;
      link.onerror = null;
      if (!done) {
        link.remove();
        ready = null;
      }
      loaded = done;
      // The calls' face, ahead of the first call (the ring is laid out with
      // its measured advances).
      if (done) void document.fonts?.load?.('760 40px "Teloboros Display"').catch(() => undefined);
      resolve(done);
    };
    const timer = window.setTimeout(() => finish(false), 12_000);
    link.onload = () => finish(true);
    link.onerror = () => finish(false);
    document.head.append(link);
  });
  return ready;
}
