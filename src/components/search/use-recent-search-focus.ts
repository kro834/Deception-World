import { useCallback, useLayoutEffect, useRef } from "react";

/** Another tab can remove a history action while it has keyboard focus. */
export function useRecentSearchFocus(focusInput: () => void) {
  const lostFocus = useRef<HTMLButtonElement | null>(null);

  useLayoutEffect(() => {
    const button = lostFocus.current;
    lostFocus.current = null;
    if (!button || button.isConnected) return;
    const doc = button.ownerDocument;
    if (doc.activeElement === doc.body) focusInput();
  });

  return useCallback((button: HTMLButtonElement | null) => {
    if (!button) return;
    // React detaches the ref before removing the node. After removal the
    // browser may have silently moved focus to the start of the document.
    return () => {
      if (button.ownerDocument.activeElement === button) lostFocus.current = button;
    };
  }, []);
}
