// Resolve the dashboard before React streams the first document. Otherwise
// WebKit can leave the links in a hidden Suspense segment until a slow font
// finishes. The browser still joins loadDashboard() on actual navigation.
export const serverDashboard = import.meta.env.SSR ? await import("./command-deck") : undefined;
