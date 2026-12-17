import {
  lazy,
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
import { importWithRetry } from "@/lib/chunk-retry.js";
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
   matches SideMenuTrigger (world-chrome.tsx); scripts/home-side-menu.test.mjs
   pins the two. */

/** world-chrome.tsx SIDE_MENU_OPEN_INPUT_EVENT: how the opener and the
 * keyboard/pointer kind reach the menu (pinned by the test above). */
const HOME_SIDE_MENU_OPEN_INPUT_EVENT = "deception-world:side-menu-open-input";

type MenuInput = { keyboard: boolean; opener: HTMLButtonElement };

let menuModule: Promise<typeof import("@/components/world/world-chrome")> | undefined;
function loadMenu() {
  return (menuModule ??= importWithRetry(() => import("@/components/world/world-chrome")).catch(
    (error: unknown) => {
      menuModule = undefined;
      throw error;
    },
  ));
}

// The menu's sheet goes after every sheet of the page, where React puts a
// "default" stylesheet (react-dom insertStylesheet), and React adopts it when
// the layer renders the same link. The menu is shown only once it has loaded.
let menuSheet: Promise<void> | undefined;
function loadMenuSheet() {
  return (menuSheet ??= new Promise<void>((resolve, reject) => {
    let link = document.querySelector<HTMLLinkElement>(
      `link[rel="stylesheet"][href="${homeMenuCssUrl}"]`,
    );
    if (link?.sheet) {
      resolve();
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
    sheet.addEventListener("load", () => resolve(), { once: true });
    sheet.addEventListener(
      "error",
      () => {
        sheet.remove();
        menuSheet = undefined;
        reject(new Error("The menu's stylesheet did not load."));
      },
      { once: true },
    );
  }));
}

const HomeSideMenuLayer = lazy(() =>
  Promise.all([loadMenu(), loadMenuSheet()]).then(([{ SideMenuLayer }]) => ({
    default: function HomeSideMenuLayer({
      open,
      onOpenChange,
      onReady,
    }: {
      open: boolean;
      onOpenChange: (open: boolean) => void;
      onReady: () => void;
    }) {
      // The layer's own listeners (open input, edge swipe) are set in its
      // effects, which run before this one.
      useEffect(() => onReady(), [onReady]);
      return (
        <>
          <link rel="stylesheet" href={homeMenuCssUrl} precedence="default" />
          <SideMenuLayer open={open} onOpenChange={onOpenChange} />
        </>
      );
    },
  })),
);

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
  const [wanted, setWanted] = useState(false);
  const [ready, setReady] = useState(false);
  const pending = useRef<MenuInput | null>(null);

  useEffect(() => {
    if (wanted) return;
    // After the dashboard's first paint, when the browser is idle.
    const idle = window.requestIdleCallback;
    if (typeof idle === "function") {
      const handle = idle(() => setWanted(true), { timeout: 4000 });
      return () => window.cancelIdleCallback?.(handle);
    }
    const timer = window.setTimeout(() => setWanted(true), 1500);
    return () => window.clearTimeout(timer);
  }, [wanted]);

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
      pending.current = input;
      setWanted(true);
    },
    [deliver, ready],
  );

  const onReady = useCallback(() => setReady(true), []);
  useEffect(() => {
    if (!ready) return;
    const input = pending.current;
    pending.current = null;
    if (input?.opener.isConnected && !document.hidden) deliver(input);
  }, [deliver, ready]);

  // A menu that cannot load leaves the dashboard as it is.
  const layer = wanted ? (
    <OptionalPartBoundary>
      <Suspense fallback={null}>
        <HomeSideMenuLayer open={open} onOpenChange={setOpen} onReady={onReady} />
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
