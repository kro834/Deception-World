import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { RingCopy } from "@/components/turn-card/ring-copy";
import { STILL_OPUS_PRELOADS } from "@/lib/still-pictures";
import loginStyles from "@/styles-account-login.css?url";

const loadRegistration = createServerFn({ method: "GET" }).handler(async () => {
  const { getRequest, setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Cache-Control", "private, no-store");
  const { operatorRegistrationState } = await import("@/lib/site-operator.server");
  return operatorRegistrationState(getRequest());
});

export const Route = createFileRoute("/staff-registration")({
  loader: () => loadRegistration(),
  // Per-account state that changes on this page (and on sign-in): never serve
  // it from the router's 30 s default cache on a return visit.
  staleTime: 0,
  headers: () => ({ "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" }),
  head: () => ({
    meta: [
      { title: "スタッフ登録 | ディセプションワールド" },
      { name: "robots", content: "noindex, nofollow" },
    ],
    links: [{ rel: "stylesheet", href: loginStyles }, ...STILL_OPUS_PRELOADS],
  }),
  component: StaffRegistration,
});

const endpoint = "/api/staff-registration";

function StaffRegistration() {
  const initialState = Route.useLoaderData();
  const codeInput = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [registered, setRegistered] = useState(false);
  const [message, setMessage] = useState("");
  // The disabled field drops its focus to the page; after a failed attempt
  // (the field is emptied for a fresh code), put the reader back in it.
  const refocusCode = useRef(false);
  useEffect(() => {
    if (pending || !refocusCode.current) return;
    refocusCode.current = false;
    const active = document.activeElement;
    if (!registered && (!active || active === document.body)) {
      codeInput.current?.focus({ preventScroll: true });
    }
  }, [pending, registered]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !codeInput.current) return;
    // A pasted code often carries a trailing space; the code itself never does.
    const code = codeInput.current.value.trim();
    codeInput.current.value = "";
    refocusCode.current = true;
    setPending(true);
    setMessage("");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        credentials: "same-origin",
        redirect: "error",
        cache: "no-store",
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
        body: code,
      });
      if (response.status === 204) {
        setRegistered(true);
      } else if (response.status === 401) {
        setMessage("ログインの有効期限が切れました。再度ログインしてください。");
      } else if (response.status === 403 || response.status === 409) {
        setMessage("このコードは使用できません。コードと登録状況を確認してください。");
      } else {
        setMessage("登録できませんでした。時間をおいてお試しください。");
      }
    } catch {
      setMessage("通信に失敗しました。時間をおいてお試しください。");
    } finally {
      setPending(false);
    }
  }

  const isRegistered = initialState.status === "registered" || registered;
  const isSignedIn = initialState.status === "signed-in" || isRegistered;

  return (
    <>
      <header className="still-bar">
        <a href="/world">DECEPTION WORLD</a>
      </header>
      <main className="dw-account">
        <i className="dw-account-plate" aria-hidden="true" />
        <section className="dw-account-card" aria-labelledby="staff-registration-title">
          <div className="dw-account-head">
            <a className="dw-account-back" href="/?view=works">
              <ArrowLeft size={16} aria-hidden="true" /> ホームに戻る
            </a>
          </div>
          <h1 id="staff-registration-title" tabIndex={-1} data-skip-native-target="">スタッフ登録</h1>
          {initialState.status === "unavailable" && (
            <p className="dw-account-status">現在、スタッフ登録は利用できません。</p>
          )}
          {initialState.status === "signed-out" && (
            <div className="dw-account-actions">
              <p className="dw-account-status">
                <RingCopy text="スタッフ登録には会員アカウントでのログインが必要です。" />
              </p>
              <a
                className="dw-account-action-link is-primary"
                href="/login?returnTo=%2Fstaff-registration"
              >
                <span>ログインする</span>
                <ArrowRight size={17} aria-hidden="true" />
              </a>
            </div>
          )}
          {initialState.status === "signed-in" && !registered && (
            <form
              className="dw-account-actions dw-account-form"
              action={endpoint}
              method="post"
              autoComplete="off"
              aria-busy={pending}
              onSubmit={submit}
            >
              <p className="dw-account-status" id="staff-enrollment-account">
                登録するアカウント {initialState.email}
              </p>
              <label htmlFor="staff-enrollment-code">
                登録コード
                <input
                  id="staff-enrollment-code"
                  type="password"
                  aria-describedby="staff-enrollment-account"
                  required
                  minLength={48}
                  maxLength={256}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  ref={codeInput}
                  disabled={pending}
                />
              </label>
              <button type="submit" className="is-primary" disabled={pending}>
                <span>{pending ? "登録中…" : "登録する"}</span>
                <ArrowRight size={17} aria-hidden="true" />
              </button>
            </form>
          )}
          <p className="dw-account-status" role="status">
            {isRegistered ? "スタッフとして登録済みです。" : ""}
          </p>
          {message && (
            <p className="dw-account-error" role="alert">
              <RingCopy text={message} />
            </p>
          )}
          <nav className="dw-account-destinations" aria-label="サイト内の移動">
            <a
              className={`dw-account-action-link${isRegistered ? " is-primary" : ""}`}
              href="/?view=works"
            >
              <span>ホームへ戻る</span>
              <ArrowRight size={16} aria-hidden="true" />
            </a>
            <a className="dw-account-action-link" href="/world">
              <span>Deception World 本編へ</span>
              <ArrowRight size={16} aria-hidden="true" />
            </a>
            {isSignedIn && (
              <a className="dw-account-action-link" href="/login?returnTo=%2Fstaff-registration">
                <span>アカウントを確認</span>
                <ArrowRight size={16} aria-hidden="true" />
              </a>
            )}
          </nav>
        </section>
      </main>
    </>
  );
}
