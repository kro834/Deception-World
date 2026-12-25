import { buildWorldPosterScript } from "@/lib/command-deck-poster";

// Resolve the dashboard before React streams the first document. Otherwise
// WebKit can leave the links in a hidden Suspense segment until a slow font
// finishes. The browser still joins loadDashboard() on actual navigation.
async function serverDeck() {
  const { CommandDeck } = await import("./command-deck");
  const { WORLD_POSTERS, worldPosterImage } = await import("./world-posters");
  const posterScript = buildWorldPosterScript(WORLD_POSTERS.map((art) => ({
    ...worldPosterImage(art), width: art.width, height: art.height, alt: art.alt,
  })));
  return { CommandDeck, posterScript };
}
export const serverDashboard = import.meta.env.SSR ? await serverDeck() : undefined;
