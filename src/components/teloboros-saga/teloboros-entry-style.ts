import stylesheet from "@/styles-teloboros-entry.css?url";

let ready: Promise<boolean> | null = null;

export function prepareTeloborosEntryStyle(): Promise<boolean> {
  if (ready) return ready;
  ready = new Promise<boolean>((resolve) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = stylesheet;
    const finish = (loaded: boolean) => {
      window.clearTimeout(timer);
      link.onload = null;
      link.onerror = null;
      if (!loaded) {
        link.remove();
        ready = null;
      }
      resolve(loaded);
    };
    const timer = window.setTimeout(() => finish(false), 12_000);
    link.onload = () => finish(true);
    link.onerror = () => finish(false);
    document.head.append(link);
  });
  return ready;
}
