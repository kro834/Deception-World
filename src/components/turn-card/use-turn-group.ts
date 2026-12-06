import { useCallback, useEffect, useRef } from "react";
import { registerTurnGroup } from "@/lib/turn-card-engine";

/** Registers an element as a group of turning cards with the engine. */
export function useTurnGroup<T extends HTMLElement>() {
  const release = useRef<(() => void) | null>(null);
  useEffect(() => () => release.current?.(), []);
  return useCallback((node: T | null) => {
    release.current?.();
    release.current = node ? registerTurnGroup(node) : null;
  }, []);
}
