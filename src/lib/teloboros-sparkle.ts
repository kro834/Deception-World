// The glints on the Teloboros display lettering are CSS (transform + opacity on
// ::before/::after). This only marks which hosts are on screen, so the
// off-screen ones, and every host in a hidden tab, hold still. No per-glyph work.
export const TELOBOROS_SPARK_HOSTS = [
  ".tb-rider-name", ".tb-wordmark", ".tb-speed strong", ".tb-overview h2", ".tb-finishers h2",
  ".tb-call li:last-child", ".tb-tactic figcaption strong",
  ".teloboros-specs__header h2", ".teloboros-archive__header h2",
].join(",");

export function mountTeloborosSparkle(root: HTMLElement): () => void {
  const sync = () => root.toggleAttribute("data-tb-paused", document.hidden);
  sync();
  document.addEventListener("visibilitychange", sync);
  if (typeof IntersectionObserver === "undefined") return () => document.removeEventListener("visibilitychange", sync);
  const hosts = root.querySelectorAll<HTMLElement>(TELOBOROS_SPARK_HOSTS);
  const watch = new IntersectionObserver((entries) => {
    for (const entry of entries) (entry.target as HTMLElement).toggleAttribute("data-tb-live", entry.isIntersecting);
  }, { rootMargin: "80px 0px" });
  hosts.forEach((host) => watch.observe(host));
  return () => {
    watch.disconnect();
    document.removeEventListener("visibilitychange", sync);
    hosts.forEach((host) => host.removeAttribute("data-tb-live"));
  };
}
