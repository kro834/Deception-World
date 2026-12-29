import { getRouteApi } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, LogOut } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type FormEvent,
} from "react";
import { RingCopy } from "@/components/turn-card/ring-copy";
import { authClient, GROK_PROVIDERS, signIn, signOut } from "@/lib/auth/client";
import { SITE_PASSWORD_MAX, SITE_PASSWORD_MIN } from "@/lib/auth/email-password";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { ZEUS_SURFACE_EVENT } from "@/lib/zeus-surface";

const loginRoute = getRouteApi("/login");

// As on the gallery: the browser's session cache may already have resolved
// while this route hydrates. Keep the server's neutral "checking" state for
// that first render so the markup matches, then show the real session.
const subscribeToHydration = () => () => {};
const isClientSnapshot = () => true;
const isServerSnapshot = () => false;

export function Login() {
  const { returnTo, authError } = loginRoute.useSearch();
  const loginMode = loginRoute.useLoaderData();
  const { user, isPending: sessionPending, sessionError, retrySession } = useCurrentUserState();
  const isPending =
    !useSyncExternalStore(subscribeToHydration, isClientSnapshot, isServerSnapshot) ||
    sessionPending;
  const [registering, setRegistering] = useState(false);
  const [pending, setPending] = useState(false);
  // Submit events can reach the handler twice before the pending render.
  const credentialsRequest = useRef<symbol | null>(null);
  const [error, setError] = useState<string | null>(
    authError ? "ログインが完了しませんでした。もう一度お試しください。" : null,
  );
  const errorId = error ? "dw-login-action-error" : undefined;
  const signedIn = Boolean(!isPending && user && !user.isDevFallback);
  const localForm = loginMode === "local" && !signedIn;
  const sessionBlocked = isPending || Boolean(sessionError);
  const credentialsDisabled = pending || sessionBlocked;
  // A background session check can fail on tab return. Keep the browser's
  // existing fields through the retry, without copying their values into state.
  const [hasShownForm, setHasShownForm] = useState(false);
  useEffect(() => {
    if (!sessionBlocked || !localForm) setHasShownForm(localForm);
  }, [localForm, sessionBlocked]);

  // Disabling the control that sent a request drops its focus to the page;
  // when the request fails (or Back restores the page), give it back.
  const focusAfterPending = useRef<HTMLElement | null>(null);
  const rememberFocus = () => {
    focusAfterPending.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
  };
  useEffect(() => {
    if (pending) return;
    const target = focusAfterPending.current;
    focusAfterPending.current = null;
    const active = document.activeElement;
    if (target?.isConnected && (!active || active === document.body)) {
      target.focus({ preventScroll: true });
    }
  }, [pending]);

  // The card changes in a page that keeps its height, so nothing else tells
  // the Ciel button to look again: it stayed on a choice that had come late.
  useEffect(() => {
    if (!isPending) document.dispatchEvent(new Event(ZEUS_SURFACE_EVENT));
  }, [isPending, registering, error]);

  // Back from the sign-in provider (or from where a sign-out went) restores
  // this page from the back/forward cache with the redirect still pending.
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      credentialsRequest.current = null;
      setPending(false);
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  async function submit(providerId: string) {
    rememberFocus();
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

  async function submitCredentials(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (credentialsDisabled || credentialsRequest.current) return;
    const request = Symbol();
    credentialsRequest.current = request;

    try {
      const form = new FormData(event.currentTarget);
      const email = String(form.get("email") ?? "").trim();
      const password = String(form.get("password") ?? "");

      // Password managers can fill values outside the browser's length constraints.
      if (registering && (password.length < SITE_PASSWORD_MIN || password.length > SITE_PASSWORD_MAX)) {
        setError(`パスワードは${SITE_PASSWORD_MIN}〜${SITE_PASSWORD_MAX}文字で入力してください。`);
        event.currentTarget.querySelector<HTMLInputElement>('input[name="password"]')?.focus();
        credentialsRequest.current = null;
        return;
      }

      rememberFocus();
      setPending(true);
      setError(null);
      const { data, error: failure } = registering
        ? await authClient.signUp.email({
            name: String(form.get("displayName") ?? "").trim(),
            email,
            password,
          })
        : await authClient.signIn.email({ email, password });

      if (credentialsRequest.current !== request) return;
      if (!failure && data) {
        // Refresh session-dependent server reads without leaving the completed login in Back history.
        window.location.replace(returnTo);
        return;
      }
      if (failure?.status === 429) {
        setError("試行回数の上限に達しました。少し待ってからもう一度お試しください。");
      } else if (!registering && failure?.code === "INVALID_EMAIL_OR_PASSWORD") {
        setError("メールアドレスまたはパスワードが正しくありません。");
      } else {
        setError(
          registering
            ? "登録できませんでした。入力内容を確認して、もう一度お試しください。"
            : "ログインできませんでした。もう一度お試しください。",
        );
      }
    } catch {
      if (credentialsRequest.current !== request) return;
      setError("通信に失敗しました。接続を確認して、もう一度お試しください。");
    }
    credentialsRequest.current = null;
    setPending(false);
  }

  async function leave() {
    rememberFocus();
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
    <>
      <header className="still-bar">
        <a href="/world">DECEPTION WORLD</a>
      </header>
      <main className="dw-account" id="main-content" tabIndex={-1} data-skip-native-target="">
        <i className="dw-account-plate" aria-hidden="true" />
        <div className="dw-account-card">
          <div className="dw-account-head">
            <a className="dw-account-back" href={returnTo}>
              <ArrowLeft size={16} aria-hidden="true" /> 元のページに戻る
            </a>
          </div>
          <h1>{signedIn ? "アカウント" : registering ? "会員登録" : "ログイン"}</h1>
          {error && (
            <p id={errorId} className="dw-account-error" role="alert">
              <RingCopy text={error} />
            </p>
          )}
          {loginMode === "unavailable" ? (
            <p className="dw-account-status" role="status">
              この環境ではログインを利用できません。
            </p>
          ) : isPending ? (
            // As tall as the choices that nearly always follow: the card is
            // centred, so it would otherwise grow and move when they arrive.
            <div
              className="dw-account-checking"
              data-login-mode={loginMode}
              style={
                loginMode === "broker"
                  ? ({ "--dw-acc-choices": GROK_PROVIDERS.length } as CSSProperties)
                  : undefined
              }
            >
              <p className="dw-account-status" role="status">
                ログイン状態を確認しています。
              </p>
            </div>
          ) : sessionError ? (
            <div className="dw-account-actions">
              <p className="dw-account-error" role="alert">
                ログイン状態を確認できませんでした。
              </p>
              <button type="button" onClick={() => void retrySession?.()}>
                <span>もう一度確認する</span>
                <ArrowRight size={17} aria-hidden="true" />
              </button>
            </div>
          ) : signedIn ? (
            <div className="dw-account-actions">
              <p className="dw-account-status">ログイン済み</p>
              <a className="dw-account-action-link is-primary" href={returnTo}>
                <span>元のページへ進む</span>
                <ArrowRight size={17} aria-hidden="true" />
              </a>
              <button type="button" disabled={pending} onClick={() => void leave()}>
                <span>ログアウト</span>
                <LogOut size={17} aria-hidden="true" />
              </button>
            </div>
          ) : null}
          {localForm && (!sessionBlocked || hasShownForm) && (
            <form
              className="dw-account-actions dw-account-form"
              style={sessionBlocked ? { display: "none" } : undefined}
              aria-busy={pending}
              onSubmit={submitCredentials}
            >
              {registering && (
                <label>
                  表示名
                  <input
                    name="displayName"
                    autoComplete="nickname"
                    aria-describedby={errorId}
                    required
                    // Sent trimmed: spaces alone (full-width included) would register an empty name.
                    pattern=".*\S.*"
                    maxLength={80}
                    disabled={credentialsDisabled}
                  />
                </label>
              )}
              <label>
                メールアドレス
                <input
                  name="email"
                  type="email"
                  autoComplete="username"
                  aria-describedby={errorId}
                  required
                  maxLength={254}
                  disabled={credentialsDisabled}
                />
              </label>
              <label>
                パスワード{registering && `（${SITE_PASSWORD_MIN}文字以上）`}
                <input
                  name="password"
                  type="password"
                  autoComplete={registering ? "new-password" : "current-password"}
                  aria-describedby={errorId}
                  minLength={registering ? SITE_PASSWORD_MIN : undefined}
                  maxLength={SITE_PASSWORD_MAX}
                  required
                  disabled={credentialsDisabled}
                />
              </label>
              <button
                type="submit"
                className="is-primary"
                aria-describedby={errorId}
                disabled={credentialsDisabled}
              >
                <span>{registering ? "登録してログイン" : "ログイン"}</span>
                <ArrowRight size={17} aria-hidden="true" />
              </button>
              <button
                className="dw-account-mode"
                type="button"
                disabled={credentialsDisabled}
                onClick={() => {
                  setError(null);
                  setRegistering(!registering);
                }}
              >
                {registering ? "ログインに戻る" : "会員登録へ"}
              </button>
              {pending && (
                <p className="dw-account-status" role="status">
                  {registering ? "会員登録を処理しています。" : "ログインしています。"}
                </p>
              )}
            </form>
          )}
          {loginMode === "broker" && !signedIn && !sessionBlocked && (
            <div className="dw-account-actions" aria-busy={pending}>
              {GROK_PROVIDERS.map(({ providerId, label }) => (
                <button
                  type="button"
                  className="is-primary"
                  key={providerId}
                  disabled={pending}
                  onClick={() => void submit(providerId)}
                >
                  <span>{label}でログイン</span>
                  <ArrowRight size={17} aria-hidden="true" />
                </button>
              ))}
              {pending && (
                <p className="dw-account-status" role="status">
                  ログインを待っています。
                </p>
              )}
            </div>
          )}
          <nav className="dw-account-destinations" aria-label="サイト内の移動">
            <a className="dw-account-action-link" href="/">
              <span>ホームへ戻る</span>
              <ArrowRight size={16} aria-hidden="true" />
            </a>
            <a className="dw-account-action-link" href="/world">
              <span>Deception World 本編へ</span>
              <ArrowRight size={16} aria-hidden="true" />
            </a>
          </nav>
        </div>
      </main>
    </>
  );
}
