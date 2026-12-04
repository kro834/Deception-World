type Write = () => void;

type ArchiveHistoryClock = {
  now: () => number;
  setTimer: (callback: Write, delay: number) => number;
  clearTimer: (timer: number) => void;
};

// At most 6 + 75 writes in any 30s window, leaving room for app navigation.
const BURST = 6;
const REFILL_MS = 400;

export function createArchiveHistoryBudget({
  now = () => performance.now(),
  setTimer = (callback, delay) => window.setTimeout(callback, delay),
  clearTimer = (timer) => window.clearTimeout(timer),
}: Partial<ArchiveHistoryClock> = {}) {
  let tokens = BURST;
  let previousTime: number | undefined;
  let pending: Write | undefined;
  let timer: number | undefined;

  const flush = () => {
    timer = undefined;
    if (!pending) return;

    const time = now();
    tokens = Math.min(BURST, tokens + (time - (previousTime ?? time)) / REFILL_MS);
    previousTime = time;
    if (tokens < 1) {
      timer = setTimer(flush, Math.ceil((1 - tokens) * REFILL_MS));
      return;
    }

    tokens -= 1;
    const write = pending;
    pending = undefined;
    write();
  };

  return {
    schedule(write: Write) {
      // Keep the first ordinary actions immediate, but save only the latest
      // selection during a sustained burst (e.g. holding an arrow key).
      pending = write;
      if (timer === undefined) flush();
    },
    cancel() {
      if (timer !== undefined) clearTimer(timer);
      timer = undefined;
      pending = undefined;
    },
  };
}
