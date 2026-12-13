import { EPISODE_ROUTE_META } from "./episode-route-meta.ts";
import { SITE_PAGE_ENTRIES } from "./site-page-registry.ts";
import { EPISODE_THUMBNAILS } from "./thumbnail-images.ts";

/** Pages that used to borrow another page's menu chapters. Only real,
 * existing fragment targets belong here; callers omit currently absent
 * sections (for example the tour catalogue while a tour is playing). */
export type MenuPageContext = {
  title: string;
  image: string;
  episode?: { no: string; title: string };
  sections: readonly (readonly [id: string, label: string, code: string])[];
};

// Also used by the episode's native contents. The menu filters out the
// gallery when the episode does not render one.
export const EPISODE_CHAPTERS = [
  ["ep-story", "あらすじ", "STORY"],
  ["ep-guide", "解説", "GUIDE"],
  ["ep-gallery", "画像集", "GALLERY"],
  ["ep-next", "次回予告", "NEXT EPISODE"],
] as const;

const MENU_PAGE_SECTIONS: Record<string, MenuPageContext> = {
  "/world-map": {
    title: "世界関係図",
    image: "/deception-world-poster-delivery.webp",
    sections: [["world-map-main", "世界関係図", "CONNECTIONS"]],
  },
  "/transformation-lab": {
    title: "変身・フォーム研究室",
    image: "/rider-saga-rexonance-thumbnail-20260827.jpeg",
    sections: [["lab-main", "変身・フォーム研究室", "LAB"]],
  },
  "/ex-saga-driver": {
    title: "エクスサーガドライバー",
    image: "/ex-saga-driver-20261204/menu-thumb.webp",
    sections: [
      ["top", "モデル概要", "00"],
      ["states", "三段階コア装填機構", "01"],
      ["evaluations", "世代間ベンチマーク", "02"],
      ["architecture", "二半球構造・対応コア", "03"],
      ["system-card", "System Card", "04"],
    ],
  },
  "/search": {
    title: "資料検索",
    image: "/episode-03-deception-world-delivery-600.webp",
    sections: [
      ["search-title", "資料検索", "SEARCH"],
      ["record-results-heading", "検索結果", "RESULTS"],
    ],
  },
  "/library": {
    title: "資料室",
    image: "/episode-03-deception-world-delivery-600.webp",
    sections: [
      ["library-main", "資料室", "LIBRARY"],
      ["library-browser", "資料を探す", "SEARCH"],
      ["my-library", "しおり・履歴", "LIBRARY"],
      ["inquiry", "問いから辿る", "INQUIRY"],
    ],
  },
  "/gallery": {
    title: "GALLERY",
    image: "/gallery/g03-480.webp",
    sections: [
      ["gallery-top", "ギャラリートップ", "GALLERY"],
      ["gallery-collection", "作品一覧", "COLLECTION"],
    ],
  },
  "/gallery-tours": {
    title: "展示ツアー",
    image: "/gallery/g03-480.webp",
    sections: [
      ["main", "展示ツアー", "TOURS"],
      ["gallery-tour-catalogue", "コースを選ぶ", "COURSES"],
    ],
  },
  "/exhibition": {
    title: "原画のある展示室",
    image: "/gallery/g03-480.webp",
    sections: [
      ["main", "原画のある、展示室。", "EXHIBITION"],
      ["exhibition-current-work", "展示する原画", "WORK"],
      ["exhibition-shelf-heading", "次に飾る一枚を。", "COLLECTION"],
    ],
  },
  "/form-archive": {
    title: "FORM ARCHIVE",
    image: "/archive-media/thumbs/realm-royal.webp",
    sections: [["archive-switcher", "フォームアーカイブ", "SAGA / REALM"]],
  },
};

// Keep the story and gallery modules out of the shared menu.
for (const { no, title, src } of EPISODE_ROUTE_META) {
  MENU_PAGE_SECTIONS[`/world/ep/${no}`] = {
    title: `EP.${no}「${title}」`,
    episode: { no, title },
    image: EPISODE_THUMBNAILS[src]?.variants[0]?.path ?? src,
    sections: EPISODE_CHAPTERS,
  };
}

// Reuse the published names already used by search/library. The menu keeps
// its own light scene images and local chapters, not another page catalogue.
const MENU_PAGES: Readonly<Record<string, MenuPageContext>> = Object.fromEntries(
  Object.entries(MENU_PAGE_SECTIONS).map(([path, page]) => [
    path,
    {
      ...page,
      title: SITE_PAGE_ENTRIES.find((entry) => entry.path === path)?.title ?? page.title,
    },
  ]),
);

export function getMenuPageContext(pathname: string): MenuPageContext | undefined {
  // Match the router's case-insensitive static segments. Keep the episode
  // parameter verbatim and leave the original pathname for local links.
  const path = pathname.replace(/\/$/, "") || "/";
  const episode = /^\/world\/ep\/([^/]+)$/i.exec(path);
  return MENU_PAGES[episode ? `/world/ep/${episode[1]}` : path.toLowerCase()];
}

function localHash(href: string | null, pathname: string): string | null {
  if (!href) return null;
  try {
    const url = new URL(href, `https://deception.invalid${pathname}`);
    return url.pathname === pathname && url.hash ? decodeURIComponent(url.hash.slice(1)) : null;
  } catch {
    return null;
  }
}

/** Copy the page's existing chapter mark when available. The geometric
 * fallback is read once on menu open, not a new scroll/animation engine. */
export function markCurrentMenuSection(panel: HTMLElement, pathname: string): void {
  const doc = panel.ownerDocument;
  const rows = Array.from(
    panel.querySelectorAll<HTMLAnchorElement>("[data-side-menu-sections] .side-panel-links > a"),
  );
  const targets = rows.flatMap((row) => {
    const id = localHash(row.getAttribute("href"), pathname);
    const section = id ? doc.getElementById(id) : null;
    return id && section ? [{ row, id, section }] : [];
  });
  let current: HTMLAnchorElement | undefined;
  for (const link of doc.querySelectorAll<HTMLAnchorElement>('nav a[aria-current="location"]')) {
    if (panel.contains(link)) continue;
    const id = localHash(link.getAttribute("href"), pathname);
    current = targets.find((target) => target.id === id)?.row;
    if (current) break;
  }
  if (!current) {
    const line = (doc.documentElement.clientHeight || doc.defaultView?.innerHeight || 1) * 0.5;
    let nearestTop = -Infinity;
    let firstVisible: HTMLAnchorElement | undefined;
    for (const { row, section } of targets) {
      const rect = section.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      firstVisible ??= row;
      if (rect.top > line || rect.top < nearestTop) continue;
      nearestTop = rect.top;
      current = row;
    }
    current ??= firstVisible;
  }
  for (const row of rows) {
    if (row === current) row.setAttribute("aria-current", "location");
    else row.removeAttribute("aria-current");
  }
}

export function preferredMenuRow(panel: HTMLElement, preferLocal = true): HTMLElement | null {
  const page = panel.querySelector<HTMLElement>('.side-panel-group a[aria-current="page"]');
  // A newly opened episode is still on its cover. The first chapter is
  // marked as a fallback in its contents, but it isn't being read yet.
  // Prefer the actual story link here. A deep link or scroll into the
  // episode keeps the local chapter, including on the latest release.
  const doc = panel.ownerDocument;
  if (
    page &&
    getMenuPageContext(page.getAttribute("href") ?? "")?.episode &&
    !doc.location?.hash &&
    doc.defaultView?.scrollY === 0
  )
    return page;
  return (
    (preferLocal
      ? panel.querySelector<HTMLElement>(
          '[data-side-menu-sections] .side-panel-links > [aria-current="location"]',
        )
      : null) ??
    page ??
    panel.querySelector<HTMLElement>('.side-panel-links > [aria-current="location"]')
  );
}
