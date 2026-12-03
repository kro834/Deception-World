import { createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, LogOut } from "lucide-react";
import { useState } from "react";
import { authEnabled, GROK_PROVIDERS, signIn, signOut } from "@/lib/auth/client";
import { accountReturnLocation } from "@/lib/auth/account-return";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import loginStyles from "@/styles-account-login.css?url";

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>) => ({
    returnTo: accountReturnLocation(search.returnTo),
    authError: search.authError === "failed" ? ("failed" as const) : undefined,
  }),
  head: () => ({
    meta: [
      { title: "アカウント | ディセプションワールド" },
      { name: "robots", content: "noindex" },
    ],
    links: [{ rel: "stylesheet", href: loginStyles }],
  }),
  component: Login,
});

function Login() {
  const { returnTo, authError } = Route.useSearch();
  const { user, isPending } = useCurrentUserState();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(
    authError ? "ログインが完了しませんでした。もう一度お試しください。" : null,
  );
  const signedIn = Boolean(user && !user.isDevFallback);

  async function submit(providerId: string) {
    setPending(true);
    setError(null);
    const errorSearch = new URLSearchParams({ returnTo, authError: "failed" });
    try {
      await signIn(providerId, {
        callbackURL: returnTo,
        errorCallbackURL: "/login?" + errorSearch.toString(),
      });
    } catch {
      setPending(false);
      setError("ログインが完了しませんでした。もう一度お試しください。");
    }
  }

  async function leave() {
    setPending(true);
    setError(null);
    try {
      await signOut(returnTo);
    } catch {
      setPending(false);
      setError("ログアウトが完了しませんでした。もう一度お試しください。");
    }
  }

  return (
    <main className="dw-account" id="main-content">
      <div className="dw-account-card">
        <a className="dw-account-back" href={returnTo}>
          <ArrowLeft size={17} aria-hidden="true" /> 元のページに戻る
        </a>
        <h1>{signedIn ? "アカウント" : "ログイン"}</h1>
        {error && (
          <p className="dw-account-error" role="alert">
            {error}
          </p>
        )}
        {isPending ? (
          <p className="dw-account-status" role="status">
            ログイン状態を確認しています。
          </p>
        ) : signedIn ? (
          <div className="dw-account-actions">
            <p className="dw-account-status">ログイン済み</p>
            <button type="button" disabled={pending} onClick={() => void leave()}>
              <span>ログアウト</span>
              <LogOut size={18} aria-hidden="true" />
            </button>
          </div>
        ) : authEnabled ? (
          <div className="dw-account-actions" aria-busy={pending}>
            {GROK_PROVIDERS.map(({ providerId, label }) => (
              <button
                type="button"
                key={providerId}
                disabled={pending}
                onClick={() => void submit(providerId)}
              >
                <span>{label}でログイン</span>
                <ArrowRight size={18} aria-hidden="true" />
              </button>
            ))}
            {pending && (
              <p className="dw-account-status" role="status">
                ログインを待っています。
              </p>
            )}
          </div>
        ) : (
          <p className="dw-account-status" role="status">
            この環境ではログインを利用できません。
          </p>
        )}
      </div>
    </main>
  );
}
