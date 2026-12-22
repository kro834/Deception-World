import { importWithRetry } from "@/lib/chunk-retry.js";
import { shareCommandDeckDocumentLead } from "@/lib/command-deck-poster";

// The route loads this module ahead of the lazy dashboard and its hydration.
if (typeof document !== "undefined" && window.location.pathname === "/") {
  shareCommandDeckDocumentLead(document);
}

// Start the dashboard as soon as its route resolves. React joins the same
// promise on hydration instead of starting a second turn of module requests.
const importDashboard = () => import("./command-deck");
let dashboardModule: ReturnType<typeof importDashboard> | undefined;
export function loadDashboard() {
  return (dashboardModule ??= importWithRetry(importDashboard).catch((error) => {
    dashboardModule = undefined;
    throw error;
  }));
}
