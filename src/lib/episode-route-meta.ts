// What the /world/ep/$no route needs before its page loads: the number check
// and the head's title and image. TanStack keeps a route's beforeLoad and head
// in the entry bundle, so importing episode-pages-data.ts here pulled the whole
// World annex (every episode's story text) into the first load of every page.
// Kept in step with EPISODE_PAGE_RECORDS by scripts/episode-pages.test.mjs.
export const EPISODE_ROUTE_META: readonly { no: string; title: string; src: string }[] = [
  {
    no: "01",
    title: "HIDE-AND-SEEK",
    src: "/episode-01-hide-and-seek.jpeg",
  },
  {
    no: "02",
    title: "LEGENDS",
    src: "/episode-02-legends.jpeg",
  },
  {
    no: "03",
    title: "DECEPTION WORLD",
    src: "/episode-03-deception-world.jpeg",
  },
  {
    no: "04",
    title: "癒えぬ傷を負った者共",
    src: "/episode-04-kill.jpeg",
  },
  {
    no: "05",
    title: "来訪",
    src: "/episode-05-arrival.webp",
  },
  {
    no: "06",
    title: "REXONANCE",
    src: "/episode-06-rexonance.webp",
  },
  {
    no: "07",
    title: "RAGNAROK",
    src: "/episode-07-ragnarok.webp",
  },
  {
    no: "08-1",
    title: "呪詛 Serenade",
    src: "/manager-rex-loi.webp",
  },
];

const latest = EPISODE_ROUTE_META[EPISODE_ROUTE_META.length - 1];
export const LATEST_PUBLISHED_EPISODE = {
  ...latest,
  href: `/world/ep/${latest.no}`,
  label: `EP.${latest.no}「${latest.title}」`,
};

export function episodeRouteMeta(no: string) {
  return EPISODE_ROUTE_META.find((page) => page.no === no);
}

export function isEpisodePageNo(no: string): boolean {
  return episodeRouteMeta(no) !== undefined;
}
