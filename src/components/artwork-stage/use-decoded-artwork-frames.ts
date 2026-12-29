import { useCallback, useEffect, useRef, useState } from "react";

type PosterFrame = { index: number; key: number; transition?: string; retryAt?: number };
type PosterFrames = {
  current: PosterFrame;
  previous: PosterFrame | null;
  pending: PosterFrame | null;
};

type PosterRequest = {
  frame: PosterFrame;
  timeout: number;
  decodeId: number;
  resolve: (ready: boolean) => void;
  canShow?: () => boolean;
};

/** Keep the actual decoded element mounted when it moves into view. */
export function useDecodedArtworkFrames(followExitAnimation = false, initialIndex = 0) {
  const [frames, setFrames] = useState<PosterFrames>({
    current: { index: initialIndex, key: 0 },
    previous: null,
    pending: null,
  });
  const current = useRef(frames.current);
  const sequence = useRef(0);
  const request = useRef<PosterRequest | null>(null);

  const settle = useCallback((frame: PosterFrame, ready: boolean) => {
    const pending = request.current;
    if (pending?.frame !== frame) return;

    request.current = null;
    window.clearTimeout(pending.timeout);
    ready &&= pending.canShow?.() ?? true;
    if (ready) {
      const previous = current.current;
      current.current = frame;
      setFrames({ current: frame, previous, pending: null });
    } else {
      setFrames((value) => ({ ...value, pending: null }));
    }
    pending.resolve(ready);
  }, []);

  const cancel = useCallback(() => {
    const pending = request.current;
    if (pending) settle(pending.frame, false);
  }, [settle]);

  const show = useCallback(
    (
      index: number,
      {
        retry = false,
        retryAt,
        canShow,
        transition,
      }: { retry?: boolean; retryAt?: number; canShow?: () => boolean; transition?: string } = {},
    ) => {
      cancel();
      if (current.current.index === index && !retry) return Promise.resolve(true);

      const frame = { index, key: ++sequence.current, transition, retryAt };
      return new Promise<boolean>((resolve) => {
        request.current = {
          frame,
          decodeId: 0,
          timeout: window.setTimeout(() => settle(frame, false), 8000),
          resolve,
          canShow,
        };
        setFrames((value) => ({ ...value, pending: frame }));
      });
    },
    [cancel, settle],
  );

  const load = useCallback(
    async (frame: PosterFrame, image: HTMLImageElement) => {
      const pending = request.current;
      if (pending?.frame !== frame) return;
      // A viewport change can select A → B → A on the same pending element.
      // The first A must not publish or reject the last A while it decodes.
      const decodeId = ++pending.decodeId;
      const source = image.currentSrc;
      let decoded = true;
      try {
        await image.decode?.();
      } catch {
        decoded = false;
      }
      if (pending.decodeId === decodeId && image.currentSrc === source && image.complete) {
        settle(frame, decoded && image.naturalWidth > 0);
      }
    },
    [settle],
  );

  const finishPrevious = useCallback((frame: PosterFrame) => {
    setFrames((value) => (value.previous === frame ? { ...value, previous: null } : value));
  }, []);

  useEffect(() => {
    if (!frames.previous) return;
    const frame = frames.previous;
    // The dashboard retires the outgoing element on animationend. Keep
    // a fallback for cancelled animations and a direct swap for reduced motion.
    if (followExitAnimation && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finishPrevious(frame);
      return;
    }
    const timeout = window.setTimeout(() => finishPrevious(frame), followExitAnimation ? 800 : 480);
    return () => window.clearTimeout(timeout);
  }, [frames.previous, finishPrevious, followExitAnimation]);

  useEffect(
    () => () => {
      const pending = request.current;
      if (!pending) return;
      request.current = null;
      window.clearTimeout(pending.timeout);
      pending.resolve(false);
    },
    [],
  );

  return { frames, show, cancel, load, settle, finishPrevious };
}
