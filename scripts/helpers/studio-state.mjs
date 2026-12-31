// What the /exhibition 3D room was doing when a check gave up waiting for it.
// It listens only, prints only after a wait has failed, and always hands the
// check its own error back: nothing here decides whether a check passes.
const LINE_MAX = 1500; // ci-browser-checks prints the last 4000 characters of a log
const ANSWER_MS = 3000;
const LATE_MS = 10000;

const cut = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** One line per report. The room's state comes first, so a long list is what gets cut. */
export function studioLine(label, state, seen) {
  return cut(`exhibition studio, ${label}: ${JSON.stringify(state)} ${JSON.stringify(seen)}`, LINE_MAX);
}

/** Runs in the page: times of context events, of the room's own changes and of long tasks. */
function watchRoom() {
  if (window.__studioSeen) return;
  const seen = (window.__studioSeen = { events: [], longest: 0, busy: 0 });
  const note = (what) => {
    seen.events.push(`${Math.round(performance.now())} ${what}`);
    if (seen.events.length > 12) seen.events.shift();
  };
  for (const type of ["webglcontextlost", "webglcontextrestored", "webglcontextcreationerror"])
    window.addEventListener(
      type,
      (event) => note(`${type.slice(12)}${event.isTrusted ? "" : " by the check"}`),
      { capture: true, passive: true },
    );
  const room = document.querySelector(".exhibition-studio");
  let before;
  const read = () => {
    const stage = room.querySelector(".exhibition-studio-stage");
    const notice = room.querySelector(".exhibition-studio-notice");
    const now = stage?.dataset.studioReady === "true"
      ? "ready"
      : notice ? (notice.querySelector("button") ? "unavailable" : "loading") : "original";
    if (now !== before) note((before = now));
  };
  if (room) {
    read();
    new MutationObserver(read).observe(room, { attributes: true, childList: true, subtree: true });
  }
  try {
    new PerformanceObserver((list) => {
      for (const { duration } of list.getEntries()) {
        seen.busy += duration;
        seen.longest = Math.max(seen.longest, duration);
      }
    }).observe({ type: "longtask" });
  } catch {
    // Long tasks are not reported by every engine.
  }
}

/** Runs in the page. It never touches the canvas: asking for a context could make one. */
async function readRoom() {
  const drawn = await new Promise((resolve) => {
    requestAnimationFrame(() => resolve(true));
    setTimeout(() => resolve(false), 500);
  });
  const root = document.documentElement;
  const stage = document.querySelector(".exhibition-studio-stage");
  const box = stage?.getBoundingClientRect();
  const canvas = stage?.querySelector("canvas");
  const seen = window.__studioSeen;
  return {
    ms: Math.round(performance.now()),
    ready: stage?.dataset.studioReady,
    busy: stage?.getAttribute("aria-busy"),
    light: stage?.dataset.studioEnvironment,
    canvas: canvas ? `${canvas.width}x${canvas.height}` : null,
    box: box && [box.top, box.bottom, innerHeight].map(Math.round),
    hidden: document.hidden,
    root: [...root.attributes]
      .filter(({ name }) => /^data-(loading|route|opening|side-menu|dialog)/.test(name))
      .map(({ name, value }) => (value ? `${name}=${value}` : name)),
    frameIn500ms: drawn,
    longTasks: seen && [Math.round(seen.longest), Math.round(seen.busy)],
    events: seen?.events,
  };
}

/** Create it before the page opens, so that a load which never ends is known by name. */
export function createStudioWatch(page, { print = console.error, answerMs = ANSWER_MS, lateMs = LATE_MS } = {}) {
  const open = new Map();
  const problems = [];
  const problem = (what) => {
    problems.push(cut(what, 200));
    if (problems.length > 4) problems.shift();
  };
  const path = (request) => cut(new URL(request.url()).pathname, 80);
  const listeners = {
    request: (request) => open.set(request, performance.now()),
    requestfinished: (request) => open.delete(request),
    requestfailed: (request) => {
      open.delete(request);
      problem(`${path(request)} ${request.failure()?.errorText}`);
    },
    response: (response) => {
      if (response.status() >= 400) problem(`${path(response.request())} ${response.status()}`);
    },
    console: (message) => {
      if (["error", "warning"].includes(message.type())) problem(message.text());
    },
  };
  for (const [name, listener] of Object.entries(listeners)) page.on(name, listener);

  // Each question has its own answer: a page that was held up replies to the first one late.
  const read = () => {
    let timer;
    return Promise.race([
      page.evaluate(readRoom).then(
        (state) => ({ answered: true, state }),
        (error) => ({ answered: false, state: cut(error.message, 200) }),
      ),
      new Promise((resolve) => {
        const state = `the page gave no answer in ${answerMs / 1000} s`;
        timer = setTimeout(resolve, answerMs, { answered: false, state });
      }),
    ]).finally(() => clearTimeout(timer));
  };
  const seen = () => ({
    problems,
    open: [...open].map(([request, at]) => `${path(request)} ${Math.round(performance.now() - at)}ms`),
  });
  return {
    /** Call it once the room is in the page. The check must not wait for it: a page that
     * does not answer would hold back the start of the check's own time limit. */
    begin() {
      page.evaluate(watchRoom).catch(() => {});
    },
    /** Hands the wait's result or its error straight on; a failed wait is described first. */
    async explain(label, wait) {
      try {
        return await wait;
      } catch (error) {
        // The first line is out before the longer look, in case the time runs out.
        const first = await read();
        print(studioLine(label, first.state, seen()));
        const started = performance.now();
        const late = await page
          .locator('[data-studio-ready="true"]')
          .waitFor({ timeout: lateMs })
          .then(() => `ready ${Math.round(performance.now() - started)} ms after the wait had failed`)
          .catch(() => `still not ready ${lateMs / 1000} s after the wait had failed`);
        // A page that was held up can tell afterwards what held it.
        const again = first.answered ? null : await read();
        const after = again?.answered ? ` ${JSON.stringify(again.state)}` : "";
        print(cut(`exhibition studio, ${label}: ${late}${after}`, 900));
        throw error;
      }
    },
    stop() {
      for (const [name, listener] of Object.entries(listeners)) page.off(name, listener);
    },
  };
}
