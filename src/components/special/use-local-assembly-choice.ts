import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { requestAssemblyRestart } from "@/lib/rexonance-assembly-replay";

export function useLocalAssemblyChoice<Form extends string>(
  runwayRef: RefObject<HTMLElement | null>,
  form: Form,
  onChoose: (form: Form) => void,
  direct: (form: Form) => boolean,
) {
  const requested = useRef<Form | null>(null);
  const chosen = useRef(form);
  useLayoutEffect(() => {
    chosen.current = form;
  }, [form]);
  const chooseLocally = useCallback(
    (next: Form) => {
      if (next === chosen.current) return;
      chosen.current = next;
      requested.current = direct(next) ? next : null;
      onChoose(next);
    },
    [direct, onChoose],
  );
  useEffect(() => {
    const replay = requested.current === form;
    requested.current = null;
    if (replay) requestAssemblyRestart(runwayRef.current);
  }, [form, runwayRef]);
  return chooseLocally;
}
