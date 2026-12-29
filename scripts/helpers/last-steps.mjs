// The last things a check did to its pages, kept in memory and printed only
// when the check fails. Nothing here decides whether a check passes.
const KEEP = 14;
const LINE_MAX = 1000; // ci-browser-checks prints the last 4000 characters of a log

export function createLastSteps(now = () => Math.round(performance.now())) {
  const steps = [];
  return {
    note(what) {
      steps.push(`${now()} ${what}`);
      if (steps.length > KEEP) steps.shift();
    },
    /** One line, newest steps last. Older ones go first when it is too long. */
    line(exitCode) {
      if (!exitCode || !steps.length) return null;
      const kept = [...steps];
      const text = () => `webkit last steps (ms): ${kept.join(" | ")}`;
      while (kept.length > 1 && text().length > LINE_MAX) kept.shift();
      return text().slice(0, LINE_MAX);
    },
  };
}

/** Runs in the page: names each press, what it hit, whether React had already
 * given that control its handlers, and where the page stood. It only listens. */
export function reportPresses(binding) {
  for (const type of ["pointerdown", "pointerup", "click"]) {
    window.addEventListener(
      type,
      (event) => {
        const hit = event.target instanceof Element ? event.target : null;
        const control = hit?.closest("button,a,input,select,summary,label");
        const node = control ?? hit;
        const name = (control?.getAttribute("aria-label") ?? control?.textContent ?? "").trim();
        const ready = node && Object.keys(node).some((key) => key.startsWith("__reactProps"));
        window[binding]?.(
          `${type} ${node?.localName ?? "?"} "${name.slice(0, 24)}" ready=${Boolean(ready)} y=${Math.round(scrollY)}`,
        );
      },
      { capture: true, passive: true },
    );
  }
}
