import {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { OptionalPartBoundary } from "@/components/optional-part-boundary";
import { useLoadGate } from "@/components/shared-navigation-context";
import { isQuickSearchShortcut } from "@/components/search/quick-search-shortcut";
import {
  CHUNK_RETRY_TIMEOUT_MS,
  importWithRetry,
  loaderChunkExport,
  loaderChunkUrl,
} from "@/lib/chunk-retry.js";
import {
  claimSideMenuEarlyInput,
  isSideMenuEarlyInputValid,
} from "@/lib/side-menu-early-input.js";
import homeMenuCssUrl from "@/styles-home-menu.css?url";

/* Owner (2026-12-17, O3): "/" carries the site's side menu. The dashboard's
   bar takes the same 48px trigger in the same place as every other page
   (2026-11-20, 「メニューボタンの位置とヘッダーの高さをページ間でそろえる」), and
   the same SideMenuLayer opens from it (トップ current, the iPhone edge swipe,
   Escape and Back). The opening plays first and is not touched: nothing here
   mounts while the title is on screen.

   First paint stays as it was: the trigger is plain markup in the dashboard's
   bar (its look is in the dashboard's own sheet), and the menu itself
   (world-chrome and its sheet, src/styles-home-menu.css, generated from the
   shared menu cascade by scripts/home-menu-css.mjs) is fetched once the
   dashboard has painted and the browser is idle, or at the first press,
   whichever comes first. A press before then (even before hydration, which
   the head's early input script keeps) is held and delivered once, when the
   menu can open.

   The trigger stays one element for its whole life, so the menu's focus
   return and the early input's opener both keep pointing at it. Its markup
   matches SideMenuTrigger (world-chrome.tsx); scripts/home-menu-css.test.mjs
   pins the two. */

/** world-chrome.tsx SIDE_MENU_OPEN_INPUT_EVENT: how the opener and the
 * keyboard/pointer kind reach the menu (pinned by the test above). */
const HOME_SIDE_MENU_OPEN_INPUT_EVENT = "deception-world:side-menu-open-input";

type MenuInput = { keyboard: boolean; opener: HTMLButtonElement };

type MenuModule = typeof import("@/components/world/world-chrome");
type LoadedMenu = { module: MenuModule; href: string };

// A timed-out import normally rejoins the original browser request. Only
// another press after the shared deadline may bypass that pending request,
// and only for an unadorned, same-origin asset named by the build itself.
function retryHref(href: string | null) {
  if (!href) return null;
  const url = new URL(href, document.baseURI);
  if (url.origin !== location.origin || url.search || url.hash) return null;
  url.searchParams.set("retry", Date.now().toString(36));
  return url.href;
}

const importMenu = () => import("@/components/world/world-chrome");
let menuModule: Promise<MenuModule> | undefined;
let moduleRetryAt = Infinity;
function loadMenu(pressed: boolean) {
  const now = performance.now();
  const href = pressed && now >= moduleRetryAt ? retryHref(loaderChunkUrl(importMenu)) : null;
  if (!href && menuModule) return menuModule;

  moduleRetryAt = now + CHUNK_RETRY_TIMEOUT_MS;
  const next = href
    ? importWithRetry(async () => {
        // Vite can place the menu in one export of a shared chunk.
        const chunk = await import(/* @vite-ignore */ href);
        const name = loaderChunkExport(importMenu);
        const module = (name ? chunk[name] : chunk) as MenuModule;
        if (!module?.SideMenuLayer) throw new Error("The menu module is unavailable.");
        return module;
      }, { attempts: 1 })
    : importWithRetry(importMenu, { isCancelled: () => moduleRetryAt === Infinity });
  // A slow original can still win. A late failure cannot clear its replacement.
  const request = menuModule ? Promise.any([menuModule, next]) : next;
  menuModule = request;
  void request.then(
    () => { if (menuModule === request) moduleRetryAt = Infinity; },
    () => { if (menuModule === request) menuModule = undefined; },
  );
  return request;
}

// The menu's sheet goes after every sheet of the page, where React puts a
// "default" stylesheet (react-dom insertStylesheet), and React adopts it when
// the layer renders the same link. The menu is shown only once it has loaded.
let menuSheet: Promise<string> | undefined;
let retrySheet: (() => void) | undefined;
function loadMenuSheet(pressed: boolean) {
  if (pressed) retrySheet?.();
  return (menuSheet ??= new Promise<string>((resolve, reject) => {
    let link = document.querySelector<HTMLLinkElement>(
      `link[rel="stylesheet"][href="${homeMenuCssUrl}"]`,
    );
    if (link?.sheet) {
      resolve(homeMenuCssUrl);
      return;
    }
    if (!link) {
      link = document.createElement("link");
      link.rel = "stylesheet";
      link.setAttribute("data-precedence", "default");
      link.setAttribute("href", homeMenuCssUrl);
      const sheets = document.head.querySelectorAll(
        'link[rel="stylesheet"][data-precedence],style[data-precedence]',
      );
      const last = sheets[sheets.length - 1];
      if (last?.parentNode) last.parentNode.insertBefore(link, last.nextSibling);
      else document.head.append(link);
    }
    const sheet = link;
    let retryAt = performance.now() + CHUNK_RETRY_TIMEOUT_MS;
    retrySheet = () => {
      if (performance.now() < retryAt || sheet.sheet) return;
      const href = retryHref(homeMenuCssUrl);
      if (!href) return;
      retryAt = performance.now() + CHUNK_RETRY_TIMEOUT_MS;
      // Keep its position in the cascade and let React adopt the final URL.
      sheet.href = href;
    };
    sheet.addEventListener("load", () => {
      retrySheet = undefined;
      resolve(sheet.getAttribute("href") ?? homeMenuCssUrl);
    }, { once: true });
    sheet.addEventListener(
      "error",
      () => {
        retrySheet = undefined;
        sheet.remove();
        menuSheet = undefined;
        reject(new Error("The menu's stylesheet did not load."));
      },
      { once: true },
    );
  }));
}

// React may suspend while it adopts the preloaded stylesheet. Keep that
// boundary around just the menu so the dashboard never hides or loses focus.
function HomeMenuLayer({
  menu: { module: { SideMenuLayer }, href },
  open,
  onOpenChange,
  onReady,
}: {
  menu: LoadedMenu;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onReady: () => void;
}) {
  // SideMenuLayer installs its input listeners before this effect.
  useEffect(onReady, [onReady]);
  return (
    <>
      <link rel="stylesheet" href={href} precedence="default" />
      <SideMenuLayer open={open} onOpenChange={onOpenChange} />
    </>
  );
}

// Held Enter or Escape acts once (world-chrome.tsx preventRepeatedMenuAction).
function preventRepeatedMenuAction(event: KeyboardEvent<HTMLElement>) {
  if (!event.repeat || (event.key !== "Enter" && event.key !== "Escape")) return;
  event.preventDefault();
  event.stopPropagation();
}

/** The dashboard's menu state: the trigger's activation and the lazy layer. */
function useHomeSideMenu(): {
  open: boolean;
  activate: (input: MenuInput) => void;
  layer: ReactNode;
} {
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState<"idle" | "loading" | "failed" | LoadedMenu>("idle");
  const [ready, setReady] = useState(false);
  const onReady = useCallback(() => setReady(true), []);
  const [pending, setPending] = useState<MenuInput | null>(null);
  const { prepare } = useLoadGate();

  // A real open (including an edge swipe) arms the same entry observers as
  // every other page. Never wait for the controller to display the menu.
  useEffect(() => {
    if (open) void prepare?.();
  }, [open, prepare]);

  useEffect(() => {
    if (menu !== "idle") return;
    // After the dashboard's first paint, when the browser is idle.
    const idle = window.requestIdleCallback;
    if (typeof idle === "function") {
      const handle = idle(() => setMenu("loading"), { timeout: 4000 });
      return () => window.cancelIdleCallback?.(handle);
    }
    const timer = window.setTimeout(() => setMenu("loading"), 1500);
    return () => window.clearTimeout(timer);
  }, [menu]);

  // React.lazy caches a rejection, even after the failed sheet was removed.
  // Keep successful work, drop only the failed press and retry on the next
  // activation. An idle failure must not start a background retry loop.
  useEffect(() => {
    if (menu !== "loading") return;
    let active = true;
    const pressed = pending !== null;
    void Promise.all([loadMenu(pressed), loadMenuSheet(pressed)]).then(
      ([module, href]) => {
        if (active) setMenu({ module, href });
      },
      () => {
        if (!active) return;
        setPending(null);
        setMenu("failed");
      },
    );
    return () => {
      active = false;
    };
  }, [menu, pending]);

  const deliver = useCallback((input: MenuInput) => {
    window.dispatchEvent(
      new CustomEvent(HOME_SIDE_MENU_OPEN_INPUT_EVENT, {
        detail: { keyboard: input.keyboard, opener: input.opener },
      }),
    );
    if (!input.keyboard) input.opener.blur();
    setOpen(true);
  }, []);

  const activate = useCallback(
    (input: MenuInput) => {
      if (ready) {
        deliver(input);
        return;
      }
      setPending(input);
      setMenu((current) => typeof current === "string" ? "loading" : current);
    },
    [deliver, ready],
  );

  useEffect(() => {
    if (!pending) return;
    if (ready) {
      setPending(null);
      if (pending.opener.isConnected && !document.hidden) deliver(pending);
      return;
    }
    // While the sheet loads, a new control or search can take over. Never
    // cover it later with a menu the reader has already left.
    const cancel = () => setPending(null);
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (!event.isTrusted || event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
      if (isQuickSearchShortcut(event) || (
        event.key === "Escape" && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey
      )) cancel();
    };
    const onFocus = (event: FocusEvent) => {
      // A tap on the artwork can focus the main landmark (tabIndex -1).
      // WebKit can also focus that same landmark when tapping a real button.
      if (event.target instanceof Element && event.target.id !== "command-deck-main" &&
          !pending.opener.contains(event.target)) cancel();
    };
    const onClick = (event: MouseEvent) => {
      if (!event.isTrusted || event.defaultPrevented || event.button !== 0 ||
          event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          !(event.target instanceof Element)) return;
      const control = event.target.closest('button, a[href], summary, input, select, textarea, [role="button"], [role="link"]');
      if (control && control !== pending.opener &&
          !control.closest(':disabled, [aria-disabled="true"], [inert]')) cancel();
    };
    const onVisibility = () => {
      if (document.hidden) cancel();
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("focusin", onFocus, true);
    window.addEventListener("click", onClick, true);
    document.addEventListener("deception-world:deck-poster-swipe", cancel);
    window.addEventListener("popstate", cancel);
    window.addEventListener("pagehide", cancel);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("focusin", onFocus, true);
      window.removeEventListener("click", onClick, true);
      document.removeEventListener("deception-world:deck-poster-swipe", cancel);
      window.removeEventListener("popstate", cancel);
      window.removeEventListener("pagehide", cancel);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [deliver, pending, ready]);

  const layer = typeof menu !== "string" ? (
    <OptionalPartBoundary>
      <Suspense fallback={null}>
        <HomeMenuLayer menu={menu} open={open} onOpenChange={setOpen} onReady={onReady} />
      </Suspense>
    </OptionalPartBoundary>
  ) : null;
  return { open, activate, layer };
}

/** The bar's trigger on "/": SideMenuTrigger's markup, without its module. */
function HomeMenuTrigger({
  open,
  onActivate,
}: {
  open: boolean;
  onActivate: (input: MenuInput) => void;
}) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const earlyInputRef = useRef<ReturnType<typeof claimSideMenuEarlyInput> | undefined>(undefined);
  useLayoutEffect(() => {
    const opener = triggerRef.current;
    if (!opener) return;
    // As SideMenuTrigger: the ring registers once React owns the button.
    opener.setAttribute("data-ring-scroll", "");
    return () => opener.removeAttribute("data-ring-scroll");
  }, []);
  useLayoutEffect(() => {
    const opener = triggerRef.current;
    if (opener && earlyInputRef.current === undefined)
      earlyInputRef.current = claimSideMenuEarlyInput(opener);
  }, []);
  useEffect(() => {
    let cancelled = false;
    const input = earlyInputRef.current;
    if (input) {
      // After every mount effect, once; StrictMode's first pass is cancelled.
      queueMicrotask(() => {
        if (cancelled || earlyInputRef.current !== input) return;
        earlyInputRef.current = null;
        if (!isSideMenuEarlyInputValid(input)) return;
        onActivate({ keyboard: input.keyboard, opener: input.opener });
      });
    }
    return () => {
      cancelled = true;
    };
  }, [onActivate]);
  return (
    <button
      ref={triggerRef}
      className="side-panel-trigger ios26-glass"
      data-liquid-pointer="true"
      type="button"
      aria-expanded={open}
      aria-controls="site-side-panel"
      aria-haspopup="dialog"
      aria-label="メニューを開く"
      onKeyDownCapture={preventRepeatedMenuAction}
      onClick={(event) => {
        earlyInputRef.current = null;
        onActivate({ keyboard: event.detail === 0, opener: event.currentTarget });
      }}
    >
      <span className="liquid-pointer-glow" aria-hidden="true" />
      <span className="side-panel-trigger-convergence" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span className="side-panel-trigger-ring" aria-hidden="true" />
      <span className="side-panel-trigger-glyph" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    </button>
  );
}

/** The dashboard with the site's menu: `children` places the trigger in the
 * dashboard's bar; the menu's layer follows the dashboard. */
export function HomeSideMenu({ children }: { children: (trigger: ReactNode) => ReactNode }) {
  const menu = useHomeSideMenu();
  return (
    <>
      {children(<HomeMenuTrigger open={menu.open} onActivate={menu.activate} />)}
      {menu.layer}
    </>
  );
}
