import { createContext, useContext } from "react";
import type { OpeningHandoffDestination, OpeningHandoffSource } from "./cinematic/opening-handoff";
import type { GuardedSearch } from "@/lib/guarded-href";

export type GoOptions = {
  to: string;
  hash?: string;
  search?: GuardedSearch;
  assets?: readonly string[];
  transition?: "dream";
  transitionCovered?: boolean;
  focusDestination?: boolean;
  fromRiderControl?: boolean;
};

export type LoadGateApi = {
  prepare?: (intent?: "enter-world") => true | Promise<boolean>;
  go: (opts: GoOptions) => Promise<void>;
  beginOpeningHandoff: (source: OpeningHandoffSource) => boolean;
  notifyOpeningDestination: (destination: OpeningHandoffDestination) => void;
};

export const LoadGateContext = createContext<LoadGateApi | null>(null);

export function useLoadGate() {
  const ctx = useContext(LoadGateContext);
  if (!ctx) throw new Error("LoadGateProvider missing");
  return ctx;
}
