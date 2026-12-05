export const REXONANCE_RESTART_EVENT = "rexonance:assembly-restart";

export function requestAssemblyRestart(runway: HTMLElement | null): boolean {
  return (
    runway !== null &&
    !runway.dispatchEvent(new Event(REXONANCE_RESTART_EVENT, { cancelable: true }))
  );
}
