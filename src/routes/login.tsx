import { createServerFn } from "@tanstack/react-start";
import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { accountReturnLocation } from "@/lib/auth/account-return";
import { importWithRetry } from "@/lib/chunk-retry.js";
import { loadWhileDocumentActive } from "@/lib/load-while-document-active";
import { STILL_OPUS_PRELOADS } from "@/lib/still-pictures";
import loginStyles from "@/styles-account-login.css?url";

const loadLoginMode = createServerFn({ method: "GET" }).handler(async () => {
  const { authConfigured, localSiteAuth } = await import("@/lib/auth/server");
  if (!authConfigured) return "unavailable" as const;
  return localSiteAuth ? ("local" as const) : ("broker" as const);
});

async function loadLoginPage(): Promise<typeof import("@/components/account/login-page")> {
  const load = () => import("@/components/account/login-page");
  if (typeof window === "undefined") return load();

  return loadWhileDocumentActive(window, (isLeaving) =>
    importWithRetry(load, {
      attempts: 2,
      timeoutMs: 0,
      base: import.meta.url,
      isCancelled: isLeaving,
    }),
  );
}

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>) => ({
    returnTo: accountReturnLocation(search.returnTo),
    authError: search.authError === "failed" ? ("failed" as const) : undefined,
  }),
  loader: () => loadLoginMode(),
  head: () => ({
    meta: [
      { title: "アカウント | ディセプションワールド" },
      { name: "robots", content: "noindex" },
    ],
    links: [{ rel: "stylesheet", href: loginStyles }, ...STILL_OPUS_PRELOADS],
  }),
  codeSplitGroupings: [],
  component: lazyRouteComponent(loadLoginPage, "Login"),
});
