// 言葉の覗き穴: the few pieces of state the shell, the marked names and the
// lazy host share. Module state only; nothing runs here.

export type WordPortalGo = (opts: {
  to: string;
  hash?: string;
  search?: Readonly<Record<string, string>>;
  assets?: readonly string[];
  focusDestination?: boolean;
}) => Promise<void>;

let wanted = false;
const listeners = new Set<() => void>();

/** A marked name exists in this document: load the host (once). */
export function wantWordPortal() {
  if (wanted) return;
  wanted = true;
  for (const listener of listeners) listener();
}
export function subscribeWordPortal(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
export const getWordPortalWanted = () => wanted;
export const getServerWordPortalWanted = () => false;

type TermListener = (term: HTMLAnchorElement, added: boolean) => void;
const terms = new Set<HTMLAnchorElement>();
const termListeners = new Set<TermListener>();

/** Ref callback body for a marked name; returns its cleanup. */
export function registerWordPortalTerm(term: HTMLAnchorElement): () => void {
  terms.add(term);
  for (const listener of termListeners) listener(term, true);
  wantWordPortal();
  return () => {
    terms.delete(term);
    for (const listener of termListeners) listener(term, false);
  };
}
/** The host's subscription to names mounting and unmounting. */
export function onWordPortalTerms(listener: TermListener) {
  termListeners.add(listener);
  return () => void termListeners.delete(listener);
}
export const wordPortalTerms = (): ReadonlySet<HTMLAnchorElement> => terms;

let go: WordPortalGo | null = null;
/** The shell's navigation (LoadGate's go), set by the gate. */
export function setWordPortalGo(next: WordPortalGo | null) {
  go = next;
}
export const wordPortalGo = () => go;

let hostReady = false;
/** Whether the host's controller owns the names' presses and clicks. */
export function setWordPortalHostReady(ready: boolean) {
  hostReady = ready;
}
export const wordPortalHostReady = () => hostReady;
