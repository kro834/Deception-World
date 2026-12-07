import { importWithRetry } from "@/lib/chunk-retry.js";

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
