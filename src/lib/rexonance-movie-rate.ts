/* How fast MAX's and ULTRA's changes run on their own clock
   (rexonance-form-play.js) beside the suit-up's movie. While the movie plays,
   and for as long as the page stands where the movie left it, they are the
   movie's: its speed, and held while the reader has paused it (the fire flows
   on, as it does over any paused moment). The reader's own scroll takes them
   back at their own pace; the screen turned under it does not. The page has
   one such movie; it is read when it changes, never on a frame. */

/** The page may settle by this much (px) without the reader scrolling. */
export const MOVIE_LEFT_TOLERANCE = 2;
/** The screen turned: the new layout, and the movie putting its frame back
 * under the pin, may move the page for this long (ms, the movie's own grace). */
const TURN_MS = 700;

type Movie = {
  playing: boolean;
  speed: number;
  left: number | null;
  held: boolean;
  turning: number;
};
let movie: Movie | null = null;

/** Follows the movie's control: whether it plays, its speed, where it leaves
 * the page, and whether by the reader's press. */
export function watchMovieRate(control: HTMLElement, environment: Window = window) {
  const speed = () =>
    Number(
      control.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.dataset.speed,
    ) || 1;
  const own: Movie = {
    playing: control.dataset.state === "playing",
    speed: speed(),
    left: null,
    held: false,
    turning: 0,
  };
  movie = own;
  // (A phone's address bar changes the height alone: the reader scrolls.)
  let width = environment.innerWidth;
  const turn = () => {
    if (environment.innerWidth === width) return;
    width = environment.innerWidth;
    own.turning = performance.now() + TURN_MS;
  };
  let pressed = false;
  const press = (event: Event) => {
    pressed = Boolean(
      (event.target as Element | null)?.closest?.(".rzn-movie-play, .rzn-movie-mini"),
    );
  };
  let state = control.dataset.state;
  const observer = new MutationObserver(() => {
    own.speed = speed();
    const now = control.dataset.state;
    if (now === state) return;
    // A phone's turn takes the frame off its pin for a moment, and the
    // control stands down: what the reader paused stays paused.
    if (now === "idle" && own.left !== null && performance.now() < own.turning) {
      state = now;
      return;
    }
    const stopped = state === "playing" && (now === "paused" || now === "ended");
    own.left = stopped ? environment.scrollY : null;
    own.held = stopped && pressed;
    own.playing = now === "playing";
    state = now;
    pressed = false;
  });
  environment.addEventListener("resize", turn);
  control.addEventListener("click", press, true);
  observer.observe(control, {
    attributes: true,
    attributeFilter: ["data-state", "aria-checked"],
    subtree: true,
  });
  return () => {
    environment.removeEventListener("resize", turn);
    control.removeEventListener("click", press, true);
    observer.disconnect();
    if (movie === own) movie = null;
  };
}

/** The rate now: the movie's speed, 0 while it is held, 1 on the reader's own
 * scroll. */
export function movieRate(scrollY: number) {
  if (!movie) return 1;
  if (movie.playing) return movie.speed;
  if (movie.left === null) return 1;
  if (performance.now() < movie.turning) movie.left = scrollY;
  else if (Math.abs(scrollY - movie.left) > MOVIE_LEFT_TOLERANCE) {
    movie.left = null;
    return 1;
  }
  return movie.held ? 0 : movie.speed;
}
