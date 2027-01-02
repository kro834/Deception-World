import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { WORLD_MAP_NODES, mapNeighbors } from "../src/lib/world-map-data.ts";
import {
  compactMap,
  dialPlace,
  dialSlots,
  groupRecords,
  layoutWorldMap,
  nameSeams,
} from "../src/components/world-map/world-map-layout.ts";
import { dialDragOffset, sampleDialDrag } from "../src/components/world-map/world-map-motion.ts";

// Wider than the page's fonts set: 12.25-17px Noto Sans JP, measured 2026-12-17.
const em = (text) =>
  Array.from(text.trimEnd()).reduce((sum, c) => sum + (c.charCodeAt(0) < 128 ? 0.675 : 1), 0);
const neighborsOf = (node) => {
  const ids = mapNeighbors(node.id);
  return groupRecords(WORLD_MAP_NODES.filter((n) => ids.has(n.id)));
};
// The canvases of 320, 390 and 430 phones, sideways phones, iPads and desktops.
const PHONES = [
  [286, 360], [356, 422], [396, 460], [334, 310], [504, 310], [426, 491], [478, 560],
  [660, 440], [660, 460], [660, 519],
];
const DESKTOPS = [
  [660, 520], [660, 800], [692, 800],
  [660, 540], [760, 560], [772, 600], [788, 588], [912, 558], [984, 668], [1000, 700], [1100, 600],
  // As built: the first canvas on the server, and the two iPads with a mouse and by touch.
  [984, 644], [788, 564], [788, 800], [772, 800],
];

/** Every centre the graph can take, at every place its dial can rest. */
function* graphs(sizes) {
  for (const [width, height] of sizes)
    for (const centre of WORLD_MAP_NODES) {
      const neighbors = neighborsOf(centre).flatMap((group) => group.nodes);
      const size = { width, height };
      const turns = compactMap(size) ? Math.max(0, neighbors.length - dialSlots(size)) : 0;
      for (let turn = 0; turn <= turns; turn += 1) {
        const layout = layoutWorldMap([centre, ...neighbors], size, turn);
        const shown = layout.points.filter((p) => p.opacity > 0);
        yield { name: `${centre.id} ${width}x${height} @${turn}`, size, layout, shown, neighbors };
      }
    }
}

const boxesOf = (layout, point) => {
  const font = point === layout.points[0] ? layout.hubFont : layout.font;
  const { x, y, anchor, lines, leading } = point.label;
  const width = Math.max(...(lines.length ? lines : [point.no]).map(em)) * font;
  const left = point.x + (anchor === "start" ? x : anchor === "end" ? x - width : x - width / 2);
  const top = point.y + y - font * 1.16;
  return {
    disc: [point.x - point.r, point.y - point.r, point.x + point.r, point.y + point.r],
    name: [left, top, left + width, top + Math.max(0, lines.length - 1) * leading + font * 1.45],
  };
};
const meet = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

test("no name or disc meets another, or leaves the canvas, around any centre", () => {
  for (const { name, size, layout, shown } of graphs([...PHONES, ...DESKTOPS])) {
    const { origin } = layout;
    const boxes = shown.map((p) => boxesOf(layout, p));
    boxes.forEach((a, i) => {
      for (const [l, t, r, b] of [a.disc, a.name])
        assert.ok(
          Math.max(-l - origin.x, r + origin.x) <= size.width / 2 &&
            Math.max(-t - origin.y, b + origin.y) <= size.height / 2,
          `${name}: ${shown[i].id} leaves the canvas`,
        );
      for (const b of boxes.slice(i + 1))
        for (const one of [a.disc, a.name])
          for (const other of [b.disc, b.name])
            assert.ok(!meet(one, other), `${name}: ${shown[i].id} meets another record`);
    });
  }
});

test("a spoke never runs through another record's name", () => {
  for (const { name, layout, shown } of graphs([...PHONES, ...DESKTOPS])) {
    const names = shown.slice(1).map((p) => ({ id: p.id, box: boxesOf(layout, p).name }));
    for (const point of shown.slice(1)) {
      const [x0, y0, ...curve] = point.edge.match(/-?[\d.]+/g).map(Number);
      const [x1, y1, x2, y2, x3, y3] = curve.length === 2 ? [x0, y0, ...curve, ...curve] : curve;
      for (let step = 0; step <= 40; step += 1) {
        const u = step / 40;
        const v = 1 - u;
        const at = (a, b, c, d) => v ** 3 * a + 3 * v * v * u * b + 3 * v * u * u * c + u ** 3 * d;
        const x = at(x0, x1, x2, x3);
        const y = at(y0, y1, y2, y3);
        for (const { id, box } of names)
          if (id !== point.id)
            assert.ok(
              !(x > box[0] + 2 && x < box[2] - 2 && y > box[1] + 3 && y < box[3] - 3),
              `${name}: the spoke to ${point.id} crosses ${id}`,
            );
      }
    }
  }
});

test("every neighbour is on the graph once, whole groups together", () => {
  for (const { name, layout, shown, neighbors, size } of graphs(DESKTOPS)) {
    assert.deepEqual(shown.map((p) => p.id), [layout.points[0].id, ...neighbors.map((n) => n.id)], name);
    if (size.width !== 912) continue;
    const groups = groupRecords(neighbors);
    for (const group of groups) {
      const points = group.nodes.map((n) => shown.find((p) => p.id === n.id));
      // Only a hub's single group is spread over both wings.
      if (groups.length > 1) assert.equal(new Set(points.map((p) => p.side)).size, 1, name);
      for (const point of points.filter((p) => p.kind !== "event"))
        assert.deepEqual(point.label.lines, [point.title], `${name}: names are never cut`);
    }
  }
});

test("the dial reaches every neighbour and shows each name whole", () => {
  for (const [width, height] of PHONES)
    for (const centre of WORLD_MAP_NODES) {
      const neighbors = neighborsOf(centre).flatMap((group) => group.nodes);
      const slots = dialSlots({ width, height });
      const reached = new Set();
      for (let turn = 0; turn <= Math.max(0, neighbors.length - slots); turn += 1) {
        const { points, dial } = layoutWorldMap([centre, ...neighbors], { width, height }, turn);
        const shown = points.slice(1).filter((p) => p.opacity > 0);
        assert.equal(shown.length, Math.min(slots, neighbors.length));
        for (const point of shown) {
          reached.add(point.id);
          assert.equal(point.label.lines.join(""), point.title);
        }
        // At rest a record stands still, at full strength.
        for (const [index] of neighbors.entries())
          assert.ok([0, 1].includes(dialPlace(dial, index, turn).opacity));
      }
      assert.equal(reached.size, neighbors.length, centre.id);
    }
});

test("dial drags keep the tap threshold and the full displacement in either direction", () => {
  assert.equal(dialDragOffset(200, 193), undefined);
  assert.equal(dialDragOffset(200, 207), undefined);
  assert.equal(dialDragOffset(200, 192), 0);
  assert.equal(dialDragOffset(200, 84), 2);
  assert.equal(dialDragOffset(200, 316), -2);
  assert.equal(dialDragOffset(200, 138), 1);
});

function sampleStroke(points) {
  const held = { runX: 200, runTime: 0, last: 200, time: 0, speed: 0 };
  for (const [x, time] of points) sampleDialDrag(held, x, time);
  return held;
}

test("a flick carries the same distance with sparse or frequent events, including after holding", () => {
  for (const distance of [-116, -50, 50, 116]) {
    for (const hold of [0, 600]) {
      const duration = Math.abs(distance) === 50 ? 60 : 200;
      const single = sampleStroke([[200 - distance, hold + duration]]);
      assert.ok(single.speed * distance > 0);
      for (const samples of [2, 3, 6, 12, 24, 48]) {
        const points = Array.from({ length: samples }, (_, i) => [
          200 - (i + 1) * distance / samples,
          hold + (i + 1) * duration / samples,
        ]);
        assert.ok(Math.abs(sampleStroke(points).speed - single.speed) < 1e-12);
      }
      const reversed = sampleStroke([[200 - distance, hold + duration], [200, hold + duration + 100]]);
      assert.ok(reversed.speed * distance < 0, "a reversal changes direction");
    }
  }
  assert.ok(Number.isFinite(sampleStroke([[150, 0]]).speed));
});

test("a release-only coordinate and a repeated stationary point do not change the flick", () => {
  const once = sampleStroke([[84, 200]]);
  assert.equal(once.time, 200);
  assert.equal(Math.round(dialDragOffset(200, 84) + once.speed * 170), 4);
  assert.deepEqual(sampleStroke([[84, 200], [84, 270]]), once);
  assert.deepEqual(sampleStroke([[84, 200], [84, 270], [84, 350]]), once);
  const half = sampleStroke([[142, 100], [84, 200]]);
  assert.ok(Math.abs(half.speed - once.speed) < 1e-12);
});

test("events are grouped by their work, the other kinds by kind", () => {
  const yuma = WORLD_MAP_NODES.find((n) => n.id === "person:yuma");
  assert.deepEqual(
    neighborsOf(yuma).map((group) => group.title),
    ["人物", "形態", "HIDE-AND-SEEK", "DECEPTION WORLD", "来訪", "REXONANCE", "RAGNAROK", "呪詛 Serenade"],
  );
  const latest = neighborsOf(yuma).at(-1);
  assert.equal(latest.key, "event:08-1");
  assert.deepEqual(latest.nodes.map(({ id }) => id), ["event:08-1:0", "event:08-1:2", "event:08-1:4", "event:08-1:8"]);
});

test("desktop targets stay distinct and fully reachable, including shared scene headings", () => {
  for (const { name, size, layout, shown } of graphs(DESKTOPS)) {
    const [hub, ...others] = shown;
    assert.ok(layout.font >= 12 && layout.hubFont >= 12, name);
    const targets = [];
    const { x: ox, y: oy } = layout.origin;
    const check = (id, left, top, right, bottom) => {
      const box = [left, top, right, bottom].map((n) => Number(n.toFixed(3)));
      assert.ok(Math.max(-left - ox, right + ox) <= size.width / 2 + 0.001, name + " " + id);
      assert.ok(Math.max(-top - oy, bottom + oy) <= size.height / 2 + 0.001, name + " " + id);
      for (const prior of targets) assert.ok(!meet(box, prior.box), name + " " + id + " meets " + prior.id);
      targets.push({ id, box });
    };
    check(hub.id, -hub.r, -hub.r, hub.r, hub.r);
    for (const p of others) {
      const reach = p.r + 8 + p.label.width;
      const left = p.cell?.left ?? (p.side > 0 ? -p.r - 8 : -reach - 6);
      const width = p.cell?.width ?? reach + p.r + 14;
      const unit = 1 - 0.5 / Math.min(size.width, size.height);
      assert.ok(Math.min(width, p.row) * unit >= 44, name + " " + p.id);
      check(p.id, p.x + left, p.y - p.row / 2, p.x + left + width, p.y + p.row / 2);
      if (!p.cell) continue;
      if (p.kind === "event") {
        const heading = layout.titles.find((t) => t.key === "event:" + p.id.split(":")[1]);
        assert.equal((heading?.text ?? hub.title) + " · " + p.no, p.title, name);
      } else {
        assert.equal(p.label.lines.join(""), p.title, name);
      }
      assert.ok(p.label.x + p.label.width <= p.cell.width + left, name + " " + p.id);
    }
    for (const title of layout.titles.filter((t) => t.inset)) {
      const width = (em(title.text) + title.text.length * 0.06) * layout.font;
      check(title.key, title.x - 3.5, title.y - 10, title.x + title.inset + width, title.y + 10);
    }
  }
});

test("filtering to forms or later scenes keeps the outermost names in their own cells", () => {
  for (const [id, width, height, keep] of [
    ["person:yuma", 788, 800, (n) => n.kind === "form"],
    ["dossier:cipher", 660, 540, (n) => /^event:(07:3[0-9]$|08-1:)/.test(n.id)],
  ]) {
    const centre = WORLD_MAP_NODES.find((node) => node.id === id);
    const neighbors = neighborsOf(centre).flatMap((group) => group.nodes).filter(keep);
    const { points, origin } = layoutWorldMap([centre, ...neighbors], { width, height });
    assert.deepEqual(points.slice(1).map((p) => p.id), neighbors.map((n) => n.id));
    for (const p of points.slice(1)) {
      assert.ok(p.cell && p.row >= 44 && p.cell.width >= 44, p.id);
      const left = p.x + p.cell.left + origin.x;
      assert.ok(left >= -width / 2 && left + p.cell.width <= width / 2, p.id);
      assert.ok(p.label.x + p.label.width <= p.cell.left + p.cell.width, p.id);
    }
  }
});

test("a name on the dial breaks only at its own seams", () => {
  for (const { name, shown } of graphs(PHONES))
    for (const { title, label } of shown) {
      const seams = new Set();
      let at = 0;
      for (const word of nameSeams(title).split(/\u200b|(?<=\s)/u)) seams.add((at += word.length));
      let end = 0;
      for (const line of label.lines.slice(0, -1)) {
        end += line.length;
        assert.ok(seams.has(end) || /[\s·・]$/u.test(title.slice(0, end)), `${name}: ${label.lines.join("|")}`);
      }
    }
});

test("an event's opening is the owner's text, cut where a phrase ends", () => {
  const count = (text, marks) => Array.from(text).filter((letter) => marks.includes(letter)).length;
  let openings = 0;
  for (const { name, shown } of graphs(DESKTOPS))
    for (const { kind, title, excerpt, label } of shown.slice(1)) {
      if (kind !== "event" || !label.lines.length || label.lines.join("") === title) continue;
      const where = `${name}: ${label.lines.join("|")}`;
      const text = label.lines.join("").replace(/…$/u, "");
      const next = excerpt.slice(text.length);
      openings += 1;
      assert.ok(excerpt.startsWith(text), where);
      assert.equal(count(text, "「『“（("), count(text, "」』”）)"), where);
      assert.ok(!(/[A-Za-z0-9]$/u.test(text) && /^[A-Za-z0-9]/u.test(next)), where);
      assert.ok(!(/[ァ-ヶー]$/u.test(text) && /^[ァ-ヶー]/u.test(next)), where);
      for (const line of label.lines.slice(1))
        assert.doesNotMatch(line, /^[、。」』”）ー々ぁぃぅぇぉっゃゅょァィゥェォッャュョ]/u, where);
    }
  assert.ok(openings > 100);
});

// 2026-12-24: on a tablet held upright the record's panel kept one height and
// hid what ran over it: the end of 121 of the 192 records could not be reached.
test("the record's panel scrolls wherever it has one height", () => {
  const css = readFileSync(new URL("../src/styles-world-map.css", import.meta.url), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "");
  const panels = [...css.matchAll(/([^{}]*\.wm-detail(?::not\([^{}]*\))?)\s*\{([^{}]*)\}/g)];
  assert.ok(panels.some(([, , body]) => /overflow: hidden auto;/.test(body)));
  assert.ok(panels.some(([, , body]) => /\n\s*height: \d+px;/.test(body)));
  for (const [, selector, body] of panels)
    assert.doesNotMatch(body, /overflow(?:-y)?: (?:hidden|clip);/, selector.trim());
  assert.doesNotMatch(css, /\.wm-connections \{[^{}]*overflow/);
});
