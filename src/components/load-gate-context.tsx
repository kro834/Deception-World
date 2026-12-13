import { createContext, useContext } from "react";
import type {
  OpeningHandoffDestination,
  OpeningHandoffSource,
} from "@/components/cinematic/opening-handoff";
import type { GuardedSearch } from "@/lib/guarded-href";

export type GoOptions = {
  to: string;
  hash?: string;
  search?: GuardedSearch;
  assets?: readonly string[];
  transition?: "dream";
  transitionCovered?: boolean;
  focusDestination?: boolean;
};

export type LoadGateApi = {
  go: (opts: GoOptions) => Promise<void>;
  beginOpeningHandoff: (source: OpeningHandoffSource) => boolean;
  notifyOpeningDestination: (destination: OpeningHandoffDestination) => void;
  prepare?: () => true | Promise<boolean>;
};

export const LoadGateContext = createContext<LoadGateApi | null>(null);

export function useLoadGate() {
  const ctx = useContext(LoadGateContext);
  if (!ctx) throw new Error("LoadGateProvider missing");
  return ctx;
}
