import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createElement as h } from "react";
import { renderToString } from "react-dom/server";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterContextProvider,
} from "@tanstack/react-router";
import { createServer } from "vite";
import { WORLD_EPISODE_NOTES } from "../src/components/world/world-annex-data.ts";

test("World serves complete annex chapters and valid tab targets before hydration", async (t) => {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const server = await createServer({
    root,
    configFile: false,
    envDir: false,
    resolve: { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } },
    appType: "custom",
    server: { middlewareMode: true, ws: false, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    const { WorldHome } = await server.ssrLoadModule("/src/components/world/world-home.tsx");
    const { LoadGateProvider } = await server.ssrLoadModule("/src/components/load-gate.tsx");
    const router = createRouter({
      routeTree: createRootRoute({ component: () => null }),
      history: createMemoryHistory({ initialEntries: ["/world"] }),
      isServer: true,
    });
    await router.load();
    const html = renderToString(
      h(RouterContextProvider, { router }, h(LoadGateProvider, null, h(WorldHome))),
    );
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id);
    const controls = [...html.matchAll(/\saria-controls="([^"]+)"/g)].flatMap(([, value]) =>
      value.split(/\s+/),
    );
    assert.ok(controls.includes("manager-panel-0"));
    assert.deepEqual(controls.filter((id) => !ids.includes(id)), []);
    for (const chapter of ["cast-roster", "world-brief", "episode-notes", "glossary", "quotes"]) {
      assert.equal(ids.filter((id) => id === `${chapter}-title`).length, 1, chapter);
    }
    for (const id of [
      "cast-roster",
      "world-brief",
      "episode-notes",
      "glossary",
      "quotes",
      "wa-episode-04",
      "wa-episode-08-1",
      "wa-event-08-1-11",
      "wa-person-bell",
    ]) {
      assert.ok(html.includes(`id="${id}"`), id);
    }
    assert.ok(html.includes("しかし、賞賛と許容は同義ではありません"));
    assert.equal((html.match(/<details class="wa-profile"/g) ?? []).length, 14);
    assert.doesNotMatch(html, /Switched to client rendering|資料の読み込みに失敗/);

    await t.test("each episode exposes its number and title as one heading before the stage", () => {
      const episodeHeading =
        /<div class="wa-episode-head"><h3 id="wa-episode-title-([\d-]+)"><span>EPISODE <b>\1<\/b><\/span><strong(?: lang="(en)")?>([^<]+)<\/strong><\/h3><small id="wa-episode-stage-\1"><i lang="en" class="visually-hidden">STAGE<\/i>[^<]+<\/small><\/div>/g;
      const headings = [...html.matchAll(episodeHeading)].map(([, no, titleLang, title]) => ({
        no,
        titleLang,
        title,
      }));
      assert.deepEqual(
        headings,
        WORLD_EPISODE_NOTES.map(({ no, titleLang, title }) => ({ no, titleLang, title })),
      );
    });

    await t.test("each closed native fold contains its chapter and event fragment targets in SSR", () => {
      const episodeDetails =
        /<details class="wa-episode-disclosure" id="wa-episode-disclosure-([\d-]+)"><summary aria-labelledby="wa-episode-title-\1" aria-describedby="wa-episode-stage-\1">[\s\S]*?<\/summary><div class="wa-episode-body" id="wa-episode-\1" role="group" aria-labelledby="wa-episode-title-\1" tabindex="-1">([\s\S]*?)<\/details>/g;
      assert.deepEqual(
        [...html.matchAll(episodeDetails)].map(([, no, body]) => [
          no,
          [...body.matchAll(/id="(wa-event-[\d-]+)"/g)].map(([, id]) => id),
        ]),
        WORLD_EPISODE_NOTES.map(({ no, synopsis }) => [
          no,
          synopsis.map((_, index) => `wa-event-${no}-${String(index + 1).padStart(2, "0")}`),
        ]),
      );
    });
  } finally {
    await server.close();
  }
});
