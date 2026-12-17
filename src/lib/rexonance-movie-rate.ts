/* How fast MAX's and ULTRA's changes run on their own clock
   (rexonance-form-play.js) beside the suit-up's movie. While the movie plays,
   and for as long as the page stands where the movie left it, they are the
   movie's: its speed, and held while the reader has paused it (the fire flows
   on, as it does over any paused moment). The reader's own scroll takes them
   back at their own pace. */

type Left = { y: number; held: boolean };
const left = new WeakMap<Element, Left>();

/** The page may settle by this much (px) without the reader scrolling. */
export const MOVIE_LEFT_TOLERANCE = 2;

const speedOf = (control: Element) =>
  Number(
    control.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.dataset.speed,
  ) || 1;

/** Notes where the movie leaves the page, and whether by the reader's press. */
export function watchMovieRate(control: HTMLElement, environment: Window = window) {
  let pressed = false;
  let was = control.dataset.state;
  const press = (event: Event) => {
    pressed = Boolean(
      (event.target as Element | null)?.closest?.(".rzn-movie-play, .rzn-movie-mini"),
    );
  };
  const observer = new MutationObserver(() => {
    const state = control.dataset.state;
    if (was === "playing" && (state === "paused" || state === "ended"))
      left.set(control, { y: environment.scrollY, held: pressed && state === "paused" });
    else if (state !== was) left.delete(control);
    was = state;
    pressed = false;
  });
  control.addEventListener("click", press, true);
  observer.observe(control, { attributes: true, attributeFilter: ["data-state"] });
  return () => {
    control.removeEventListener("click", press, true);
    observer.disconnect();
    left.delete(control);
  };
}

/** The rate now: the movie's speed, 0 while it is held, 1 on the reader's own
 * scroll. */
export function movieRate(control: HTMLElement | null | undefined, scrollY: number) {
  if (!control) return 1;
  if (control.dataset.state === "playing") return speedOf(control);
  const at = left.get(control);
  if (!at) return 1;
  if (Math.abs(scrollY - at.y) > MOVIE_LEFT_TOLERANCE) {
    left.delete(control);
    return 1;
  }
  return at.held ? 0 : speedOf(control);
}
