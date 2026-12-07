import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { restoreReadingControl } from "./rider-return-state";
import { WORLD_CAST_ROSTER } from "./world-annex-data";
import {
  createCastDirectoryNavigation,
  watchCastDirectoryHash,
  watchCastDirectoryRouter,
  type CastDirectoryFilter,
} from "./world-cast-directory-model";

type CastVisit = {
  href: string;
  filter: CastDirectoryFilter;
  openProfiles: string[];
  opener?: { person: string; viewportFraction: number; keyboard: boolean };
};

// Only a return to the same browser entry restores its reading layout. A link
// to /world#cast-roster from a dossier creates a fresh entry and opens the index.
const visits = new Map<string, CastVisit>();

function readOpener(link: HTMLAnchorElement | null) {
  const person = link
    ?.closest("article")
    ?.getAttribute("aria-labelledby")
    ?.replace(/^wa-person-/, "");
  if (!link || !person) return undefined;
  const viewport = window.visualViewport;
  const rect = link.getBoundingClientRect();
  const top = rect.top - (viewport?.offsetTop ?? 0);
  const height = viewport?.height ?? window.innerHeight;
  if (top + rect.height <= 0 || top >= height) return undefined;
  return {
    person,
    keyboard: link === document.activeElement,
    viewportFraction: top / Math.max(1, height),
  };
}

export function useWorldCastDirectory() {
  const roster = useRef<HTMLOListElement>(null);
  const router = useRouter();
  const [saved] = useState(() => {
    const location = router.state.location;
    const visit = location.state.__TSR_key ? visits.get(location.state.__TSR_key) : undefined;
    return visit?.href === location.href ? visit : undefined;
  });
  const [filter, updateFilter] = useState<CastDirectoryFilter>(saved?.filter ?? "all");
  const filterRef = useRef(filter);
  const opener = useRef<CastVisit["opener"]>(undefined);
  const routerHash = useRouterState({ select: (state) => state.location.hash });
  const navigation = useMemo(
    () =>
      createCastDirectoryNavigation({
        entries: WORLD_CAST_ROSTER,
        getFilter: () => filterRef.current,
        revealAll: () => {
          filterRef.current = "all";
          updateFilter("all");
        },
        getHash: () => window.location.hash,
        getTarget: (id) => document.getElementById(id),
        requestFrame: (callback) => requestAnimationFrame(callback),
        cancelFrame: (frame) => cancelAnimationFrame(frame),
      }),
    [],
  );
  const setFilter = useCallback(
    (next: CastDirectoryFilter) => {
      navigation.cancel();
      filterRef.current = next;
      updateFilter(next);
    },
    [navigation],
  );

  // The saved entry may still have an older person's hash after the reader
  // manually picked a different facet. Replay only subsequent hash navigation.
  const restoredHash = useRef(saved ? routerHash : null);
  useLayoutEffect(() => {
    if (restoredHash.current === routerHash) return;
    restoredHash.current = null;
    navigation.navigate(routerHash);
  }, [navigation, routerHash]);
  useEffect(() => window.__dwWorldAnnexControls?.claim("cast-roster"), []);
  useLayoutEffect(() => {
    // Native details own each later toggle (including find-in-page). Restore
    // only the source entry's open disclosures, before measuring its link.
    for (const id of saved?.openProfiles ?? []) {
      const details = roster.current?.querySelector<HTMLDetailsElement>(
        `article[aria-labelledby="${id}"] .wa-profile`,
      );
      if (details) details.open = true;
    }
    const entry = saved?.opener;
    const control =
      entry &&
      roster.current?.querySelector<HTMLElement>(
        `[aria-labelledby="wa-person-${entry.person}"] .wa-open`,
      );
    if (entry && control) return restoreReadingControl(entry, control);
  }, [saved]);
  useEffect(
    () =>
      router.subscribe("onBeforeNavigate", ({ fromLocation, toLocation }) => {
        const key = fromLocation?.state.__TSR_key;
        if (!key || fromLocation.pathname !== "/world") return;
        // Forward can visit the dossier again without another click. If its link
        // still holds keyboard focus, the next Back returns to that control too.
        const control =
          opener.current ??
          readOpener(roster.current?.querySelector<HTMLAnchorElement>(".wa-open:focus") ?? null);
        opener.current = undefined;
        if (toLocation.pathname === "/world" || !roster.current) return;
        const openProfiles = [...roster.current.querySelectorAll("article[aria-labelledby]")]
          .filter((card) => card.querySelector(".wa-profile[open]"))
          .map((card) => card.getAttribute("aria-labelledby")!);
        const person = WORLD_CAST_ROSTER.find((entry) => entry.id === control?.person);
        const matching = person?.to === toLocation.pathname ? control : undefined;
        visits.delete(key);
        if (!matching && !openProfiles.length && filterRef.current === "all") return;
        visits.set(key, {
          href: fromLocation.href,
          filter: filterRef.current,
          openProfiles,
          opener: matching,
        });
        if (visits.size > 64) visits.delete(visits.keys().next().value!);
      }),
    [router],
  );
  const rememberOpener = (person: string) => {
    opener.current = readOpener(
      roster.current?.querySelector<HTMLAnchorElement>(
        `[aria-labelledby="wa-person-${person}"] .wa-open`,
      ) ?? null,
    );
  };
  useLayoutEffect(() => navigation.afterCommit(), [navigation, filter, routerHash]);
  useEffect(
    () =>
      watchCastDirectoryRouter(
        (navigate) =>
          router.subscribe("onBeforeNavigate", ({ toLocation }) => navigate(toLocation)),
        navigation,
      ),
    [navigation, router],
  );
  useEffect(() => {
    const stop = watchCastDirectoryHash(window, () => navigation.navigate(window.location.hash));
    return () => {
      stop();
      navigation.cancel();
    };
  }, [navigation]);
  return { filter, setFilter, roster, rememberOpener };
}
