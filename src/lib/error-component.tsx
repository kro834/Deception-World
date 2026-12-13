import notFoundCss from "@/styles-not-found.css?url";
import { RecoveryTiles } from "@/components/library/recovery-tiles";

/* The error page can land after the route's last scroll or toggle: the Zeus
   button would rest where it was placed for the page that failed (on its
   ways out, on short phones). The page's ref tells it to look again once attached; the
   name is ZEUS_SURFACE_EVENT (src/lib/zeus-surface.ts), written out here so
   these pages keep their imports. */
// A module-level ref callback: it runs once when the page is attached.
const cueZeus = (node: HTMLElement | null) => {
  if (node) document.dispatchEvent(new Event("deception-world:zeus-surface"));
};

export function NotFoundComponent() {
  return (
    <main
      ref={cueZeus}
      id="main"
      tabIndex={-1}
      data-skip-native-target=""
      className="app-not-found"
      aria-labelledby="not-found-heading"
      aria-describedby="not-found-description"
    >
      {/* Hoisted by React into <head>, and only where a 404 renders. */}
      <link rel="stylesheet" href={notFoundCss} precedence="default" />
      <i className="app-not-found-plate" aria-hidden="true" />
      <span className="app-not-found-sigil" aria-hidden="true">
        <i>DW</i>
      </span>
      <span aria-hidden="true">404 / LOST RECORD</span>
      <p>DECEPTION WORLD</p>
      <h1 id="not-found-heading">記録が見つかりません。</h1>
      <p id="not-found-description">
        指定された資料は存在しないか、まだ公開されていません。URLを確認するか、下の「全文検索」から検索してください。
      </p>
      <RecoveryTiles />
    </main>
  );
}
