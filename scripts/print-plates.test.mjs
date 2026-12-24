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
import { EPISODE_PLATE_ROWS, episodePlate, episodePlateStyle } from "../src/lib/episode-plates.ts";
import { FILM_PLATE_ROWS, filmPlate, filmPlateStyle } from "../src/lib/film-plates.ts";
import { GALLERY_PLATE_ROWS, galleryPlate } from "../src/lib/gallery-plates.ts";
import { pageGround } from "../src/lib/page-grounds.ts";
import { contrast, fieldOn, INK, inkOn, wordsOn } from "../src/lib/plate.ts";
import { plate, plateStyle, PRINT_PLATE_ROWS } from "../src/lib/print-plates.ts";

// The grounds of the owner's pictures are committed constants (src/lib/*-plates.ts). A picture stands
// on the colour of its own edge, so a wrong constant shows as a box around the original: every file is
// measured again here.
const root = fileURLToPath(new URL("../", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const lines = (rows) => rows.trim().split("\n");
const channels = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
const apart = (hex, colour) => Math.max(...channels(hex).map((v, i) => Math.abs(v - colour[i])));

/** Mean colour of the outer 4% at each edge; the median too for the top. And the light along the left
 * and the right side: the outer 8% in each quarter of the height, smoothed 1-2-1. */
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
  const lit = (x0, x1) => {
    const cut = (quarter) => Math.round((height * quarter) / 4);
    const quarters = [0, 1, 2, 3].map((at) => mean(x0, cut(at), x1, cut(at + 1)));
    return quarters.map((colour, at) =>
      colour.map((value, i) => (quarters[Math.max(0, at - 1)][i] + 2 * value + quarters[Math.min(3, at + 1)][i]) / 4),
    );
  };
  const wide = Math.max(1, Math.round(width * 0.08));
  return {
    width,
    height,
    median,
    sides: { l: lit(0, wide), r: lit(width - wide, width) },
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

const hexOf = (colour) => `#${colour.map((value) => Math.round(value).toString(16).padStart(2, "0")).join("")}`;
/** Four samples as a row carries them (`sideOf` in plate.ts reads them back). */
const digitsOf = (samples) =>
  samples.flat().map((value) => Math.round(35 * (value / 255) ** (1 / 1.4)).toString(36)).join("");

/** An edge that changes from top to foot carries its light; a flat one is its one colour. */
function litAsMeasured(name, row, found, file) {
  for (const [side, cell] of [["r", 3], ["l", 5]]) {
    const samples = file.sides[side];
    const spread = Math.max(
      ...[0, 1, 2].map((i) => Math.max(...samples.map((c) => c[i])) - Math.min(...samples.map((c) => c[i]))),
    );
    const written = `${name}: ${side} should be ${row[cell].slice(0, 6)}${spread > 8 ? digitsOf(samples) : ""}`;
    assert.match(row[cell], /^[\da-f]{6}(?:[\da-z]{12})?$/, written);
    if (row[cell].length === 6) {
      assert.ok(spread <= 9, `${written}, it changes by ${spread.toFixed(1)}`);
      assert.deepEqual(found.sides[side], Array(4).fill(found.edges[side]), name);
    } else {
      assert.ok(spread > 7, `${written}, it is flat`);
      found.sides[side].forEach((colour, at) =>
        assert.ok(apart(colour, samples[at]) <= 6, `${written}: ${colour} is ${hexOf(samples[at])} in the file`),
      );
    }
  }
}

test("people, episodes and films: each row is its file's size, its four edges and its light", async () => {
  for (const [rows, find] of [
    [PRINT_PLATE_ROWS, plate],
    [EPISODE_PLATE_ROWS, episodePlate],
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
      litAsMeasured(name, row.split(" "), found, file);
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
  assert.equal(episodePlate("/episode-02-legends.jpeg").cap, 1207);
  assert.equal(episodePlate("/episode-06-rexonance.webp").cap, 1393);
  assert.equal(galleryPlate(GALLERY_ASSETS[67]).cap, 1493);
});

test("what a page writes on its field: a picture's grounds, its measures and its light", () => {
  const yuma = plate("/civilian-yuma-20260826.jpeg");
  const flat = "#f2f2f2 12.5%,#f2f2f2 37.5%,#f2f2f2 62.5%,#f2f2f2 87.5%";
  assert.deepEqual(plateStyle("/civilian-yuma-20260826.jpeg"), {
    "--pl-t": "#efefef",
    "--pl-r": "#f2f2f2",
    "--pl-b": "#929199",
    "--pl-l": "#f2f2f2",
    "--pl-a": 0.75,
    "--pl-cap": "640px",
    ...Object.fromEntries([1, 2, 3, 4].flatMap((at) => [[`--pl-l${at}`, "#f2f2f2"], [`--pl-r${at}`, "#f2f2f2"]])),
    "--pl-ls": flat,
    "--pl-rs": flat,
    "--pl-tm": "#f1f1f1",
    "--pl-ink": "#0b1220",
  });
  // A sleeve that leaves the picture on the right is not its wall.
  for (const file of ["/character-terra.jpeg", "/character-james-20260829.jpeg"]) {
    const style = plateStyle(file);
    assert.notEqual(plate(file).edges.r, plate(file).edges.l);
    assert.deepEqual([style["--pl-r"], style["--pl-r4"]], [plate(file).edges.l, plate(file).sides.l[3]]);
  }
  // Where a ground changes from top to foot the numeral's ink follows the light at the upper left.
  const ink = (file) => plateStyle(file)["--pl-ink"];
  assert.deepEqual(["/character-luna.jpeg", "/civilian-argenome.jpeg"].map(ink), ["#0b1220", "#f3f8ff"]);
  assert.deepEqual(yuma.sides, { l: Array(4).fill("#f2f2f2"), r: Array(4).fill("#f2f2f2") });

  // A painted ground: the four samples, evenly down the picture; above it, the mean of its top edge and of
  // the two colours it lies between.
  for (const [found, style] of [
    [plate("/character-luna.jpeg"), plateStyle("/character-luna.jpeg")],
    [episodePlate("/episode-05-arrival.webp"), episodePlateStyle("/episode-05-arrival.webp")],
    [filmPlate("/realm-royal-selected-20261007.webp"), filmPlateStyle("/realm-royal-selected-20261007.webp")],
  ]) {
    assert.ok(new Set([...found.sides.l, ...found.sides.r]).size > 4, "a light that changes");
    for (const side of ["l", "r"]) {
      const stops = found.sides[side];
      assert.equal(stops.length, 4);
      stops.forEach((colour, at) => assert.equal(style[`--pl-${side}${at + 1}`], colour));
      assert.equal(style[`--pl-${side}s`], stops.map((colour, at) => `${colour} ${[12.5, 37.5, 62.5, 87.5][at]}%`).join());
    }
    const middle = [found.edges.t, found.sides.l[0], found.sides.r[0]].map(channels);
    assert.ok(apart(style["--pl-tm"], [0, 1, 2].map((i) => middle.reduce((sum, colour) => sum + colour[i], 0) / 3)) <= 0.5);
  }
  // The gallery's walls stay flat: its table carries no light.
  assert.ok(!("sides" in galleryPlate(GALLERY_ASSETS[0])));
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
  for (const [, src] of KEY_ART) episodePlate(src);
  const stills = [...read("src/components/world/episode-pages-data.ts").matchAll(/"(\/episodes\/\d\d\/still-\d\d\.webp)"/g)];
  assert.equal(new Set(stills.map(([, src]) => src)).size, 24);
  for (const [, src] of stills) episodePlate(src);
  for (const [, src] of read("src/components/saga-cinema/saga-cinema-data.ts").matchAll(/image: "([^"]+)"/g))
    filmPlate(src);
  const stage = read("src/components/final-stage/final-stage-data.ts");
  const cast = [...stage.slice(0, stage.indexOf("FAR_FROM_SAGA")).matchAll(/image: "([^"]+)"/g)].map(([, src]) => src);
  assert.equal(cast.length, 8);
  for (const src of cast) filmPlate(src);
  // Five of them have a page of their own and stand in both tables: one picture, one ground.
  const people = new Set(Object.values(PORTRAITS).map((src) => src.split("?")[0]));
  const both = cast.filter((src) => people.has(src));
  assert.equal(both.length, 5);
  for (const src of both)
    for (const part of ["edges", "sides"]) assert.deepEqual(filmPlate(src)[part], plate(src)[part], src);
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
    ...KEY_ART.map(([, src]) => episodePlate(src).edges.l),
  ]) {
    assert.ok(contrast(inkOn(colour), colour) >= 4.5, colour);
    assert.deepEqual(wordsOn(colour), { ground: colour, ink: inkOn(colour) });
  }
  // Neither ink reads on 夜明護尊's left edge.
  const between = plate("/character-yoake-mamori.jpeg").edges.l;
  assert.ok(contrast(inkOn(between), between) < 4.5);
  assert.deepEqual(wordsOn(between), { ground: "#05080f", ink: "#f3f8ff" });

  // A band of light carries words only where one ink reads on all of it.
  assert.deepEqual(wordsOn("#f2f2f2", "#e0e0e0"), { ground: "#f2f2f2", ink: "#0b1220" });
  assert.deepEqual(wordsOn("#f2f2f2", "#101018"), { ground: "#05080f", ink: "#f3f8ff" });
  const luna = plate("/character-luna.jpeg").sides;
  for (const side of [luna.l, luna.r, plate("/manager-shuza.webp").sides.l]) {
    const { ground, ink } = wordsOn(...side);
    if (ground === INK) assert.ok(side.some((colour) => contrast(inkOn(side[0]), colour) < 4.5));
    else for (const colour of side) assert.ok(contrast(ink, colour) >= 4.5, colour);
  }

  for (const colour of ["#ffffff", "#a9a6a8", "#784e7a", "#5b59b3", between, "#05080f"]) {
    const field = fieldOn(colour);
    const { ground, ink } = wordsOn(colour);
    assert.equal(field["data-ground"], ink === "#0b1220" ? "paper" : "ink", colour);
    assert.equal(field.style["--pk-ground"], ground);
    assert.ok(contrast(field.style["--pk-muted"], ground) >= 4.5, colour);
  }
});

test("a way out stands on the next page's own ground, and an ending can be read", () => {
  for (const [route, src] of Object.entries(PORTRAITS))
    assert.deepEqual(pageGround(route), { door: plate(src).edges.r, end: "#05080f" }, route);
  // The seven pages' own last colours, measured on the screen above the comments (2026-12-24).
  const ends = {
    "01": "#070810",
    "02": "#0b070d",
    "03": "#060c13",
    "04": "#0b0c13",
    "05": "#0b070e",
    "06": "#0b0b0d",
    "07": "#0b0811",
  };
  for (const [no, src] of KEY_ART)
    assert.deepEqual(pageGround(`/world/ep/${no}`), { door: episodePlate(src).edges.l, end: ends[no] }, no);
  assert.deepEqual(pageGround("/library"), { door: "#05080f", end: "#05080f" });
  assert.deepEqual(pageGround("/"), { door: "#05080f", end: "#04070d" });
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
