// The glints on the Teloboros display lettering are CSS (transform + opacity on
// ::before/::after). This only marks which hosts are on screen, so the
// off-screen ones, and every host in a hidden tab, hold still. No per-glyph work.
export const TELOBOROS_SPARK_HOSTS = [
  ".tb-rider-name", ".tb-wordmark", ".tb-speed strong", ".tb-overview h2", ".tb-finishers h2",
  ".tb-call li:last-child", ".tb-tactic figcaption strong",
  ".teloboros-specs__header h2", ".teloboros-archive__header h2",
].join(",");

/** The signature's moving parts (the hero's orbiting bits, the forms' lens, the
 * finisher's ring line, the closing disk): `data-sq-live` while on screen. The limbs of the
 * section boundaries get `data-sq-seen` once, when first reached. */
export const TELOBOROS_ORBIT_HOSTS = ".tb-hero, .tb-forms__stage, .tb-diagram, .tb-footer";
export const TELOBOROS_LIMBS = ".tb-limb, .tb-chapter-map";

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
  const orbits = root.querySelectorAll<HTMLElement>(TELOBOROS_ORBIT_HOSTS);
  const orbitWatch = new IntersectionObserver((entries) => {
    for (const entry of entries) (entry.target as HTMLElement).toggleAttribute("data-sq-live", entry.isIntersecting);
  });
  orbits.forEach((host) => orbitWatch.observe(host));
  const limbWatch = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      (entry.target as HTMLElement).setAttribute("data-sq-seen", "");
      limbWatch.unobserve(entry.target);
    }
  }, { rootMargin: "0px 0px -12% 0px" });
  root.querySelectorAll<HTMLElement>(TELOBOROS_LIMBS).forEach((limb) => limbWatch.observe(limb));
  return () => {
    orbitWatch.disconnect();
    limbWatch.disconnect();
    orbits.forEach((host) => host.removeAttribute("data-sq-live"));
    watch.disconnect();
    document.removeEventListener("visibilitychange", sync);
    hosts.forEach((host) => host.removeAttribute("data-tb-live"));
  };
}
