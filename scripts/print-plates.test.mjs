import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { GALLERY_ASSETS } from "../src/components/gallery/gallery-assets.ts";
import {
  CAST_SIDE_MANAGERS,
  CAST_SIDE_RIDERS,
} from "../src/lib/cast-side-pairs.generated.ts";
import { FILM_PLATE_ROWS, filmPlate } from "../src/lib/film-plates.ts";
import { GALLERY_PLATE_ROWS, galleryPlate } from "../src/lib/gallery-plates.ts";
import { pageGround } from "../src/lib/page-grounds.ts";
import { contrast, fieldOn, inkOn, wordsOn } from "../src/lib/plate.ts";
import { plate, plateStyle, PRINT_PLATE_ROWS } from "../src/lib/print-plates.ts";

// The grounds of the owner's pictures are committed constants (src/lib/*-plates.ts). A picture stands
// on the colour of its own edge, so a wrong constant shows as a box around the original: every file is
// measured again here.
const root = fileURLToPath(new URL("../", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const lines = (rows) => rows.trim().split("\n");
const channels = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
const apart = (hex, colour) => Math.max(...channels(hex).map((v, i) => Math.abs(v - colour[i])));

/** Mean colour of the outer 4% at each edge; the median too for the top. */
async function measure(path) {
  const { data, info } = await sharp(join(root, "public", path))
    .flatten({ background: "#05080f" })
    .toColourspace("srgb")
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height, channels: size } = info;
  const x = Math.max(1, Math.round(width * 0.04));
  const y = Math.max(1, Math.round(height * 0.04));
  const band = (x0, y0, x1, y1, visit) => {
    for (let row = y0; row < y1; row++)
      for (let at = (row * width + x0) * size, end = (row * width + x1) * size; at < end; at += size)
        visit(data[at], data[at + 1], data[at + 2]);
  };
  const mean = (...area) => {
    let [r, g, b, n] = [0, 0, 0, 0];
    band(...area, (red, green, blue) => {
      r += red;
      g += green;
      b += blue;
      n++;
    });
    return [r / n, g / n, b / n];
  };
  const counts = [0, 1, 2].map(() => new Uint32Array(256));
  band(0, 0, width, y, (...rgb) => rgb.forEach((value, i) => counts[i][value]++));
  const median = counts.map((count) => {
    let seen = 0;
    return count.findIndex((n) => (seen += n) >= (width * y) / 2);
  });
  return {
    width,
    height,
    median,
    t: mean(0, 0, width, y),
    r: mean(width - x, 0, width, height),
    b: mean(0, height - y, width, height),
    l: mean(0, 0, x, height),
  };
}

/** A few pictures at a time: the suite runs beside many others. */
async function each(items, check) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: Math.min(4, availableParallelism()) }, async () => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) await check(item);
    }),
  );
}

function matches(name, { edges }, file, sides = ["t", "r", "b", "l"]) {
  for (const side of sides)
    assert.ok(
      apart(edges[side], file[side]) <= 6,
      `${name}: ${side} is ${edges[side]}, the file's edge is rgb(${file[side].map(Math.round)})`,
    );
}

test("people, riders and films: each row is its file's size and its four edges", async () => {
  for (const [rows, find] of [
    [PRINT_PLATE_ROWS, plate],
    [FILM_PLATE_ROWS, filmPlate],
  ]) {
    assert.equal(new Set(lines(rows).map((row) => row.split(" ")[0])).size, lines(rows).length);
    await each(lines(rows), async (row) => {
      const [name, size, top, , , , ...boxes] = row.split(" ");
      const file = await measure(name);
      const found = find(`/${name}`);
      assert.equal(size, `${file.width}x${file.height}`, name);
      assert.equal(found.aspect, file.width / file.height, name);
      if (top === "=") {
        // White marks stand in this band: its ground is the picture's own colour behind them.
        assert.equal(found.edges.t, found.edges.l, name);
        assert.ok(apart(found.edges.l, file.median) <= 6, `${name}: the top's median`);
        matches(name, found, file, ["r", "b", "l"]);
      } else matches(name, found, file);
      assert.ok(boxes.length === 0 || boxes.length === 4 || boxes.length === 8, name);
      for (const box of [found.face, found.hand])
        if (box) assert.ok(0 <= box[0] && box[0] < box[2] && box[2] <= 100 && 0 <= box[1] && box[1] < box[3] && box[3] <= 100, name);
    });
  }
});

test("the gallery: a ground for every work, in the order of their numbers", async () => {
  assert.equal(lines(GALLERY_PLATE_ROWS).length, GALLERY_ASSETS.length);
  await each(GALLERY_ASSETS.entries(), async ([at, work]) => {
    assert.equal(work.id, `g${String(at + 1).padStart(2, "0")}`);
    const shown = [...work.variants].sort((a, b) => a.width - b.width).find((v) => v.width >= 900);
    matches(work.id, galleryPlate(work), await measure((shown ?? work.variants.at(-1)).path));
  });
  // A visitor's own upload stands on the wall.
  assert.equal(galleryPlate({ id: "community-7", width: 900, height: 1200 }).edges.l, "#0b0b0c");
});

test("the size ceilings: 1.5 source pixels each for an upright, 1.2 for a wide picture", () => {
  assert.equal(plate("/civilian-yuma-20260826.jpeg").cap, 640);
  assert.equal(plate("/character-yoake-mamori.jpeg").cap, 490);
  assert.equal(plate("/rider-profile-lore.jpeg").cap, 1200);
  assert.equal(plate("/manager-zeus.jpeg").cap, 1187);
  assert.equal(filmPlate("/episode-02-legends.jpeg").cap, 1207);
  assert.equal(filmPlate("/episode-06-rexonance.webp").cap, 1393);
  assert.equal(galleryPlate(GALLERY_ASSETS[67]).cap, 1493);
  assert.deepEqual(plateStyle("/civilian-yuma-20260826.jpeg"), {
    "--pl-t": "#efefef",
    "--pl-r": "#f2f2f2",
    "--pl-b": "#929199",
    "--pl-l": "#f2f2f2",
    "--pl-a": 0.75,
    "--pl-cap": "640px",
  });
});

const OTHERS = {
  "/managers/zeus": "/manager-zeus-detail.jpeg?v=20260823-2",
  "/characters/dante": "/character-dante.webp",
  "/characters/luna": "/character-luna.jpeg",
  "/characters/terra": "/character-terra.jpeg",
  "/characters/yoake-mamori": "/character-yoake-mamori.jpeg",
};
const PORTRAITS = {
  ...Object.fromEntries(
    [...Object.values(CAST_SIDE_RIDERS), ...Object.values(CAST_SIDE_MANAGERS)].map(
      ({ route, personImg }) => [route, personImg],
    ),
  ),
  ...OTHERS,
};
const DOORS = [
  ...Object.values(CAST_SIDE_RIDERS).flatMap(({ forms, riderImg }) => forms?.[0].img ?? riderImg),
  ...Object.values(CAST_SIDE_MANAGERS).map(({ riderImg }) => riderImg),
  "/rider-realm-earth.jpeg",
  "/rider-realm-moon.jpeg",
  "/character-varg-20261021-720.webp",
  "/manager-zeus-thumb-960.webp",
];
const KEY_ART = [
  ...read("src/lib/episode-route-meta.ts").matchAll(/no: "(\d\d)",[\s\S]*?src: "([^"]+)"/g),
].map(([, no, src]) => [no, src]);

test("every picture the pages can show large is measured, by any of its file names", (t) => {
  const unknown = t.mock.method(console, "error", () => {});
  assert.equal(Object.keys(PORTRAITS).length, 18);
  for (const src of Object.values(PORTRAITS)) assert.equal(plate(src).face?.length, 4, src);
  for (const src of DOORS) plate(src);
  assert.equal(KEY_ART.length, 7);
  for (const [, src] of KEY_ART) filmPlate(src);
  const stills = [...read("src/components/world/episode-pages-data.ts").matchAll(/"(\/episodes\/\d\d\/still-\d\d\.webp)"/g)];
  assert.equal(new Set(stills.map(([, src]) => src)).size, 24);
  for (const [, src] of stills) filmPlate(src);
  for (const [, src] of read("src/components/saga-cinema/saga-cinema-data.ts").matchAll(/image: "([^"]+)"/g))
    filmPlate(src);
  const stage = read("src/components/final-stage/final-stage-data.ts");
  for (const [, src] of stage.slice(0, stage.indexOf("FAR_FROM_SAGA")).matchAll(/image: "([^"]+)"/g)) plate(src);
  for (const [, src] of stage.matchAll(/image: "(\/(?:realm-|rider-far-from-saga-middle)[^"]+)"/g)) filmPlate(src);
  for (const name of ["", "-delivery", "-360", "-delivery-720"])
    assert.equal(plate(`/civilian-yuma-20260826${name}.webp?v=2`), plate("/civilian-yuma-20260826.jpeg"));
  assert.deepEqual(unknown.mock.calls.map(({ arguments: [message] }) => message), []);

  // A picture nobody measured still gives a page: ink, and a line in the console.
  assert.deepEqual(plate("/somebody-new.webp").edges, { t: "#05080f", r: "#05080f", b: "#05080f", l: "#05080f" });
  assert.equal(unknown.mock.callCount(), 1);
});

test("the seven people on a light ground", () => {
  const light = Object.entries(PORTRAITS).filter(([, src]) => plate(src).light);
  assert.deepEqual(light.map(([route]) => route).sort(), [
    "/characters/dante",
    "/characters/terra",
    "/managers/zeus",
    "/riders/over-zeztz",
    "/riders/realm",
    "/riders/saga",
    "/riders/vandal",
  ]);
});

test("words on a ground can be read, or they stand on ink", () => {
  assert.equal(inkOn("#f2f2f2"), "#0b1220");
  assert.equal(inkOn("#05080f"), "#f3f8ff");
  for (const colour of [
    // Beside a door and beside the next person; under an episode's key art.
    ...DOORS.map((src) => plate(src).edges.r),
    ...Object.values(PORTRAITS).map((src) => plate(src).edges.r),
    ...KEY_ART.map(([, src]) => filmPlate(src).edges.l),
  ]) {
    assert.ok(contrast(inkOn(colour), colour) >= 4.5, colour);
    assert.deepEqual(wordsOn(colour), { ground: colour, ink: inkOn(colour) });
  }
  // Neither ink reads on 夜明護尊's left edge.
  const between = plate("/character-yoake-mamori.jpeg").edges.l;
  assert.ok(contrast(inkOn(between), between) < 4.5);
  assert.deepEqual(wordsOn(between), { ground: "#05080f", ink: "#f3f8ff" });

  for (const colour of ["#ffffff", "#a9a6a8", "#784e7a", "#5b59b3", between, "#05080f"]) {
    const field = fieldOn(colour);
    const { ground, ink } = wordsOn(colour);
    assert.equal(field["data-ground"], ink === "#0b1220" ? "paper" : undefined, colour);
    assert.equal(field.style["--pk-ground"], ground);
    assert.ok(contrast(field.style["--pk-muted"], ground) >= 4.5, colour);
  }
});

test("a way out stands on the next page's own ground, and an ending can be read", () => {
  for (const [route, src] of Object.entries(PORTRAITS))
    assert.deepEqual(pageGround(route), { door: plate(src).edges.r, end: "#05080f" }, route);
  const ink = channels("#05080f");
  for (const [no, src] of KEY_ART) {
    const door = filmPlate(src).edges.l;
    const end = channels(door).map((value, i) => Math.round(value * 0.22 + ink[i] * 0.78));
    assert.deepEqual(
      pageGround(`/world/ep/${no}`),
      { door, end: `#${end.map((value) => value.toString(16).padStart(2, "0")).join("")}` },
      no,
    );
  }
  assert.deepEqual(pageGround("/library"), { door: "#05080f", end: "#05080f" });
  assert.deepEqual(pageGround("/"), { door: "#05080f", end: "#0a1119" });
  assert.deepEqual(pageGround("/world/"), pageGround("/world"));
  assert.deepEqual(pageGround("/dream-chapter/"), { door: "#140812", end: "#140812" });
  const table = read("src/lib/page-grounds.ts");
  const routes = [...table.matchAll(/^ {2}"(\/[^"]*)":/gm)].map(([, route]) => route);
  assert.ok(routes.length > 35);
  for (const route of routes) {
    const { door, end } = pageGround(route);
    assert.ok(contrast("#f3f8ff", end) >= 4.5, `${route}: the comments on ${end}`);
    assert.ok(contrast(inkOn(door), door) >= 4.5, `${route}: a way out on ${door}`);
  }
});
