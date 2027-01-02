import { withWordBreaks } from "../../lib/name-breaks.ts";
import { MAP_KINDS, type MapKind, type MapNode } from "../../lib/world-map-data.ts";

type GraphSize = { width: number; height: number };
type Anchor = "start" | "end" | "middle";
export type MapLabel = {
  x: number;
  y: number;
  anchor: Anchor;
  lines: string[];
  /** From one line's baseline to the next. */
  leading: number;
  width: number;
};
export type MapPoint = MapNode & {
  x: number;
  y: number;
  r: number;
  label: MapLabel;
  /** The spoke from the hub, which is always at 0,0. Empty for the hub. */
  edge: string;
  side: number;
  /** A row's own height on the desktop: its pointer target. */
  row: number;
  /** A cell in a crowded graph includes its own disc and name, or a scene number. */
  cell?: { left: number; width: number };
  /** An event's record number, drawn in its disc beside its opening words. */
  no?: string;
  /** Dial only: 0-1, and 0 once a record is off the dial. */
  opacity: number;
};
/** Neighbours that belong together: one kind, or one work's events. */
export type MapGroup = { key: string; kind: MapKind; title: string; nodes: MapNode[] };

// Compact pages keep the neighbours readable in a short landscape viewport too.
export const compactMap = ({ width, height }: GraphSize) => width < 660 || height < 520;

/** An event's work and number, from its stored title (来訪 · 05). */
export function sceneOf(node: MapNode) {
  if (node.kind !== "event") return undefined;
  const cut = node.title.lastIndexOf(" · ");
  return {
    work: node.id.split(":")[1],
    title: node.title.slice(0, cut),
    no: node.title.slice(cut + 3),
  };
}

/** One order for the graph, its dial and the connection list: kind by kind,
 * each work's events together, archive order inside a group. */
export function groupRecords(nodes: readonly MapNode[]): MapGroup[] {
  const groups = new Map<string, MapGroup>();
  for (const kind of Object.keys(MAP_KINDS) as MapKind[])
    for (const node of nodes) {
      if (node.kind !== kind) continue;
      const scene = sceneOf(node);
      const key = scene ? `event:${scene.work}` : kind;
      const group = groups.get(key);
      if (group) group.nodes.push(node);
      else groups.set(key, { key, kind, title: scene?.title ?? MAP_KINDS[kind], nodes: [node] });
    }
  return [...groups.values()];
}

/** Where a title may break: the archive's name seams, those the records need
 * beside them, and hyphens. */
export const nameSeams = (title: string) =>
  withWordBreaks(title)
    .replace(
      /フォーム|(?<=ラスト)ヴィンクルム|(?<=レルム)(?:レジェンズ|ロイヤル)|(?<=傷を)負った|(?<=負った)者共/gu,
      "\u200b$&",
    )
    .replace(/-/g, "-\u200b");
/** A label's words. Each keeps its trailing space, so joining them gives the
 * title back; an event's dot stays with its number (REXONANCE / · 03). */
const labelWords = (title: string) =>
  nameSeams(title).match(/· \d+|[^\s\u200b]+\s*|\s+/gu) ?? [];

const labelMeasure = (text: string) =>
  Array.from(text.trimEnd()).reduce(
    (total, letter) => total + (letter.charCodeAt(0) < 128 ? 0.675 : 1),
    0,
  );

/** One line when the title fits its budget, else the two-line split at a word
 * seam whose longer line is shortest. A title with no seam stays on one line;
 * a word is never split. */
function balancedLabel(title: string, perLine: number) {
  const words = labelWords(title);
  if (words.length < 2 || labelMeasure(title) <= perLine) return [title];
  let best = [title];
  let bestWidth = Infinity;
  for (let cut = 1; cut < words.length; cut += 1) {
    const head = words.slice(0, cut).join("");
    const tail = words.slice(cut).join("");
    if (!head.trim() || !tail.trim()) continue;
    // A Latin name (DECEPTION WORLD) holds together over a shorter line.
    const latinJoin = /[A-Za-z]\s+$/.test(head) && /^[A-Za-z]/.test(tail);
    const width = Math.max(labelMeasure(head), labelMeasure(tail)) + (latinJoin ? 4 : 0);
    if (width <= bestWidth) {
      bestWidth = width;
      best = [head, tail];
    }
  }
  return best;
}

/** Wrap at the name seams. A 中黒 hangs past the line's end only where its word
 * fills the line by itself. Only a word with no seam of its own, wider than
 * the line, is split. */
function wrappedLabel(title: string, perLine: number) {
  const whole = (word: string) => labelMeasure(word.replace(/[・\s]+$/u, "")) <= perLine;
  const lines: string[] = [];
  let line = "";
  for (const word of labelWords(title)) {
    for (const part of whole(word) ? [word] : Array.from(word)) {
      if (line && labelMeasure(line + part) > perLine) {
        lines.push(line);
        line = "";
      }
      line += part;
    }
  }
  return [...lines, line];
}

const OPENING = "「『“‘（(《【";
const CLOSING = "」』”’）)》】";
const HIRAGANA = /[ぁ-ゖ]/u;
// A compound verb's joint (引き止める, 斬り伏せる) is no place to stop.
const VERB_JOINT = /\p{Script=Han}[いきぎしちびみりえけげせねべめれ]\p{Script=Han}/u;

/** Where a phrase of prose ends: after its punctuation, or where the next
 * phrase's kanji, katakana, Latin or bracket follows its last kana. Never in a
 * name, a Latin or katakana word, a compound or a compound verb, and never
 * where a line would open on ー, a small kana or a closing mark. */
function phraseEnds(letters: string[], at: number) {
  const before = letters[at - 1];
  const after = letters[at];
  if (!after || "、。！？…ー々".includes(after) || CLOSING.includes(after)) return false;
  if ("、。！？".includes(before)) return true;
  if (HIRAGANA.test(after) || /\s/u.test(before + after)) return false;
  if (CLOSING.includes(before)) return true;
  if (!HIRAGANA.test(before)) return OPENING.includes(after) && !OPENING.includes(before);
  if (/[おご]/u.test(before) && !HIRAGANA.test(letters[at - 2] ?? "")) return false;
  return !VERB_JOINT.test(letters.slice(Math.max(0, at - 2), at + 1).join(""));
}

/** An event's opening words, for as many lines as its row holds: the owner's
 * text up to the last phrase that fits with every bracket closed. Nothing when
 * no phrase fits; the event then shows its own title. */
function openingWords(excerpt: string, perLine: number, rows: number) {
  const letters = Array.from(excerpt);
  const lines: string[] = [];
  let start = 0;
  let depth = 0;
  let cut: { lines: string[] } | undefined;
  while (lines.length < rows && start < letters.length) {
    let end = start;
    for (let at = start + 1; at <= letters.length; at += 1) {
      const line = letters.slice(start, at).join("");
      // The mark after a cut needs its own place; a comma gives it up.
      const bare = line.replace(/[、。\s]+$/u, "");
      if (labelMeasure(bare) + 1 > perLine) break;
      const letter = letters[at - 1];
      if (OPENING.includes(letter)) depth += 1;
      if (CLOSING.includes(letter)) depth -= 1;
      if (at < letters.length && !phraseEnds(letters, at)) continue;
      end = at;
      if (depth === 0) cut = { lines: [...lines, `${bare}…`] };
    }
    if (end === start) break;
    // Brackets opened in the part that did not fit are read again.
    depth = 0;
    for (const letter of letters.slice(0, end)) {
      if (OPENING.includes(letter)) depth += 1;
      if (CLOSING.includes(letter)) depth -= 1;
    }
    lines.push(letters.slice(start, end).join(""));
    start = end;
  }
  return cut?.lines;
}

const fixed = (value: number) => Number(value.toFixed(2));

/* ---------- The desktop: two wings on one orbit ----------
   Records stand one to a row where the orbit passes that row. Spokes run only
   between the hub and the orbit and names only outside it, so neither a name
   nor a spoke can ever meet another name. A group keeps its rows together
   under its title. */
// Allow for half a CSS pixel of rounding when measuring the SVG.
const ROW_MIN = 44.25;
const ROW_MAX = 86;
// A title and the gap above a group stop growing before the rows do, so a
// title stays with its first record in a roomy graph.
const titleRow = (row: number) => Math.min(row, 32);
const groupGap = (row: number) => Math.min(row * 0.5, 34);
const EDGE = 16;

type Wing = { group: MapGroup; titled: boolean }[];
const wingHeight = (wing: Wing, row: number) =>
  wing.reduce(
    (sum, { group, titled }) => sum + group.nodes.length * row + (titled ? titleRow(row) : 0),
    0,
  ) +
  Math.max(0, wing.length - 1) * groupGap(row);
/** The tallest row with which a wing still fits. */
function wingRow(wing: Wing, usable: number) {
  let row = ROW_MAX;
  while (row > ROW_MIN && wingHeight(wing, row) > usable) row -= 0.25;
  return row;
}

function wingsOf(groups: MapGroup[], hubTitle: string): [right: Wing, left: Wing] {
  const titled = (group: MapGroup) => group.title !== hubTitle;
  if (groups.length === 1 && groups[0].nodes.length > 1) {
    // A hub with a single group spreads it over both wings.
    const [group] = groups;
    const half = Math.ceil(group.nodes.length / 2);
    return [
      [{ group: { ...group, nodes: group.nodes.slice(0, half) }, titled: titled(group) }],
      [{ group: { ...group, nodes: group.nodes.slice(half) }, titled: titled(group) }],
    ];
  }
  // Keep every group whole and let the fuller wing be as short as it can.
  let best: [Wing, Wing] = [[], []];
  let bestRows = Infinity;
  for (let mask = 0; mask < 1 << Math.max(0, groups.length - 1); mask += 1) {
    const sides: [Wing, Wing] = [[], []];
    groups.forEach((group, i) => {
      sides[i && (mask >> (i - 1)) & 1 ? 1 : 0].push({ group, titled: titled(group) });
    });
    const [a, b] = sides.map((wing) => wingHeight(wing, 1));
    const rows = Math.max(a, b) + (a < b ? 0.01 : 0);
    if (rows < bestRows) {
      bestRows = rows;
      best = sides;
    }
  }
  return best;
}

export type MapTitle = { key: string; kind: MapKind; text: string; x: number; y: number; anchor: Anchor; inset?: number };
export type MapArc = { key: string; kind: MapKind; d: string };

/** When either wing would run out of full-size targets, share each work's
 * heading across its numbered discs. Names keep their own columns. Both
 * regions grow away from the selected record; tab order stays in archive order. */
function groupedLayout(selected: MapNode, groups: MapGroup[], width: number, height: number) {
  const font = 12.25;
  const hubFont = 18;
  const room = width - 12;
  // A graph made entirely of scenes has room for each opening as well.
  const scenesOnly = groups.every((g) => g.kind === "event");
  const names = scenesOnly ? groups : groups.filter((g) => g.kind !== "event");
  const separateTitle = (g: MapGroup) =>
    g.title !== selected.title && (g.nodes.length > 1 || g.kind === "event");
  const nameCount = names.reduce((n, g) => n + g.nodes.length + Number(separateTitle(g)), 0);
  const step = nameCount > 12 ? ROW_MIN : 64;
  const headingWidth = (title: string) =>
    Math.ceil((labelMeasure(title) + title.length * 0.06) * font) + 14;
  const rows: { items: { node: MapNode; x: number; heading?: MapGroup }[]; used: number }[] = [];
  for (const group of groups.filter((g) => g.kind === "event" && !scenesOnly)) {
    for (const [i, node] of group.nodes.entries()) {
      const heading = i === 0 && group.title !== selected.title ? group : undefined;
      const inset = heading ? headingWidth(group.title) : 0;
      let row = rows.at(-1);
      if (!row || row.used + inset + step > room) {
        row = { items: [], used: 0 };
        rows.push(row);
      }
      row.used += inset;
      row.items.push({ node, x: row.used + step / 2, heading });
      row.used += step;
    }
  }
  const available = Math.floor((height - 68) / ROW_MIN) - rows.length;
  const cols = Math.max(Math.min(3, Math.floor(room / 256)), Math.ceil(nameCount / available));
  const lines = Math.ceil(nameCount / cols);
  const pitch = Math.min(72, (height - 68) / (lines + rows.length));
  const cell = Math.min(320, room / cols);
  const hubWidth = labelMeasure(selected.title) * hubFont;
  const origin = { x: -hubWidth / 2 - 8, y: ((rows.length ? lines - rows.length : -lines) * pitch) / 2 };
  const points: MapPoint[] = [{
    ...selected, x: 0, y: 0, r: 24, row: 0, side: 0, opacity: 1, edge: "",
    label: { x: 44, y: 6, anchor: "start", width: hubWidth, lines: [selected.title], leading: 22 },
  }];
  const titles: MapTitle[] = [];
  const placed = new Map<string, MapPoint>();
  const title = (g: MapGroup, x: number, y: number) =>
    titles.push({ key: g.key, kind: g.kind, text: g.title, x, y, anchor: "start", inset: 9 });
  const slot = (i: number) => ({
    x: -(cell * cols) / 2 - origin.x + Math.floor(i / lines) * cell + 15,
    y: (rows.length ? -34 - lines * pitch : 34) + ((i % lines) + 0.5) * pitch,
  });
  let index = 0;
  for (const group of names) {
    const single = group.nodes.length === 1 && group.kind !== "event";
    const head = slot(index);
    if (group.title !== selected.title) title(group, head.x, head.y);
    if (separateTitle(group)) index++;
    for (const node of group.nodes) {
      const offset = single ? labelMeasure(group.title) * font + 32 : 0;
      const pos = slot(index++);
      const x = pos.x + offset;
      const y = pos.y;
      const perLine = (cell - offset - 33) / font;
      const words = scenesOnly
        ? openingWords(node.excerpt ?? "", perLine, 2) ?? []
        : balancedLabel(node.title, perLine);
      placed.set(node.id, {
        ...node, x, y, r: scenesOnly ? 13 : 11, side: 1, row: pitch, opacity: 1,
        no: sceneOf(node)?.no,
        cell: { left: -15, width: cell - offset },
        edge: `M${x} ${y - pitch / 2}L${x} ${y + pitch / 2}`,
        label: words.length ? {
          x: 17, y: font * 0.36 - (words.length - 1) * 8, anchor: "start", lines: words,
          leading: 16, width: Math.max(...words.map(labelMeasure)) * font,
        } : { x: 0, y: 4.2, anchor: "middle", lines: [], leading: 16, width: 0 },
      });
    }
  }
  rows.forEach(({ items, used }, i) => {
    const y = 34 + pitch * (i + 0.5);
    for (const { node, x: at, heading } of items) {
      const x = at - used / 2 - origin.x;
      if (heading) title(heading, x - step / 2 - headingWidth(heading.title) + 5, y);
      placed.set(node.id, {
        ...node, x, y, r: Math.min(18, step * 0.34), side: 1, row: pitch, opacity: 1,
        no: sceneOf(node)!.no, cell: { left: -step / 2, width: step },
        edge: `M${x - step / 2} ${y}L${x + step / 2} ${y}`,
        label: { x: 0, y: 4.2, anchor: "middle", lines: [], leading: 16, width: 0 },
      });
    }
  });
  for (const group of groups)
    for (const node of group.nodes) points.push(placed.get(node.id)!);
  return {
    compact: false as const, origin, points, titles, arcs: [] as MapArc[],
    orbit: undefined, font, hubFont, dial: undefined,
  };
}

function wingLayout(nodes: readonly MapNode[], { width, height }: GraphSize) {
  const [selected, ...neighbors] = nodes;
  const groups = groupRecords(neighbors);
  const wings = wingsOf(groups, selected.title);
  const usable = height - EDGE * 2;
  if (wings.some((wing) => wingHeight(wing, ROW_MIN) > usable))
    return groupedLayout(selected, groups, width, height);
  const row = Math.min(...wings.map((wing) => wingRow(wing, usable)));
  const r = fixed(Math.max(9.5, Math.min(32, width * 0.035, row * 0.42)));
  const font = fixed(Math.max(12.25, Math.min(15, 12.25 + (row - 34) / 10)));
  const leading = fixed(font * 1.42);
  const openings = row < 47 ? 1 : row < 70 ? 2 : 3;
  const hubR = 66;
  const hubFont = 20;
  const hubLines = balancedLabel(selected.title, 11);
  const hubHalf = Math.max(hubR, (Math.max(...hubLines.map(labelMeasure)) * hubFont) / 2);

  // Names are never cut. An event shows as much of its opening as fits.
  const gap = r + 8;
  const need = wings.map((wing) =>
    Math.max(
      0,
      ...wing.flatMap(({ group, titled }) => [
        titled ? labelMeasure(group.title) * font : 0,
        ...group.nodes.map((n) => (n.kind === "event" ? 150 : labelMeasure(n.title) * font)),
      ]),
    ),
  );
  const free = width - EDGE * 2 - gap * 2 - need[0] - need[1];
  const rx = Math.max(hubHalf + r + 24, Math.min(width * 0.235, 260, free / 2));
  const ry = height * 0.74;
  // The hub stands in the middle unless one wing needs the room.
  const half = width / 2 - EDGE - gap - rx;
  const hubX = Math.max(need[1] - half, Math.min(half - need[0], 0));
  const orbitX = (y: number) => rx * Math.sqrt(1 - (y / ry) ** 2);

  const points: MapPoint[] = [
    {
      ...selected,
      x: 0,
      y: 0,
      r: hubR,
      side: 0,
      row: 0,
      no: sceneOf(selected)?.no,
      edge: "",
      opacity: 1,
      label: {
        x: 0,
        y: hubR + 9 + hubFont * 0.86,
        anchor: "middle",
        lines: hubLines,
        leading: 25,
        width: hubHalf * 2,
      },
    },
  ];
  const titles: MapTitle[] = [];
  const arcs: MapArc[] = [];
  const placed = new Map<string, MapPoint>();
  wings.forEach((wing, w) => {
    const side = w === 0 ? 1 : -1;
    const anchor = side > 0 ? "start" : "end";
    // The lighter wing may breathe a little more than the fuller one.
    const pitch = Math.min(row * 1.3, wingRow(wing, usable));
    let y = -wingHeight(wing, pitch) / 2;
    const room = (x: number) =>
      width / 2 - EDGE - gap - (side > 0 ? hubX : -hubX) - x;
    wing.forEach(({ group, titled }, g) => {
      if (g) y += groupGap(pitch);
      const top = y + (titled ? titleRow(pitch) : pitch) / 2;
      if (titled) {
        titles.push({
          key: `${group.key}:${w}`,
          kind: group.kind,
          text: group.title,
          x: fixed(side * orbitX(top)),
          y: fixed(top),
          anchor,
        });
        y += titleRow(pitch);
      }
      let last = top;
      for (const node of group.nodes) {
        const at = y + pitch / 2;
        const x = orbitX(at);
        const scene = sceneOf(node);
        const lines = (scene && openingWords(node.excerpt ?? "", room(x) / font, openings)) || [
          node.title,
        ];
        placed.set(node.id, {
          ...node,
          x: fixed(side * x),
          y: fixed(at),
          r,
          side,
          row: pitch,
          no: scene?.no,
          opacity: 1,
          edge: spoke(side * x, at, side * rx, (hubR * 0.74 * at) / (height / 2), hubR),
          label: {
            x: side * gap,
            y: fixed(font * 0.36 - ((lines.length - 1) * leading) / 2),
            anchor,
            lines,
            leading,
            width: fixed(Math.max(...lines.map(labelMeasure)) * font),
          },
        });
        last = at;
        y += pitch;
      }
      if (last > top)
        arcs.push({
          key: `${group.key}:${w}`,
          kind: group.kind,
          d: `M${fixed(side * orbitX(top))} ${fixed(top)}A${fixed(rx)} ${fixed(ry)} 0 0 ${side > 0 ? 1 : 0} ${fixed(side * orbitX(last))} ${fixed(last)}`,
        });
    });
  });
  for (const node of neighbors) {
    const point = placed.get(node.id)!;
    // A filter can put long names on both wings, or a scene's fallback title
    // can need more than the opening's budget. Keep the entire hit box in view.
    if (point.side * (point.x + hubX) + gap + point.label.width + 6 > width / 2)
      return groupedLayout(selected, groups, width, height);
    points.push(point);
  }
  return {
    compact: false as const,
    origin: { x: fixed(hubX), y: 0 },
    points,
    titles,
    arcs,
    orbit: { rx: fixed(rx), ry: fixed(ry) },
    font,
    hubFont,
    dial: undefined,
  };
}

/** Leave the hub's rim level, each row's spoke at its own height, then fan out
 * to the row. */
const spoke = (x: number, y: number, reach: number, from: number, hubR: number) =>
  `M${fixed(Math.sign(reach) * Math.sqrt(hubR ** 2 - from ** 2))} ${fixed(from)}C${fixed(reach * 0.9)} ${fixed(from)} ${fixed(x - reach * 0.3)} ${fixed(y)} ${fixed(x)} ${fixed(y)}`;

/* ---------- The phone: a dial around the hub ----------
   Seven records (five on a short screen) stand on a horseshoe that is open at
   the foot, where the dial's buttons sit. Turning it moves every record along
   the horseshoe: one leaves at one end while the next arrives at the other. */
const DIAL_FONT = 12.5;
const DIAL_LINE = 15;

type Slot = { x: number; y: number; above: boolean };
export type MapDial = { slots: Slot[]; seats?: number[]; r: number; count: number };
const SHORT = 350;
export const dialSlots = ({ height }: GraphSize) => (height < SHORT ? 5 : 7);
// Which slots a smaller neighbourhood takes, so that it stays balanced.
const DIAL_SEATS: Record<number, number[][]> = {
  5: [[], [2], [1, 3], [0, 2, 4], [0, 1, 3, 4]],
  7: [[], [3], [1, 5], [1, 3, 5], [0, 2, 4, 6], [0, 1, 3, 5, 6], [0, 1, 2, 4, 5, 6]],
};

function dialOf(count: number, size: GraphSize) {
  const { width, height } = size;
  const short = height < SHORT;
  const r = height >= 520 ? 28 : count <= 4 && !short ? 25 : height < 400 ? 20 : 23;
  const labelWidth = Math.max(92, Math.min(132, width * 0.3));
  // The names beside the hub end this far from the middle.
  const clear = width / 2 - labelWidth - 2;
  const hubR = fixed(Math.min(short ? 36 : height < 400 ? 42 : 66, clear * 0.78));
  // Room for three lines above or below a disc.
  const words = DIAL_LINE * 3 + 14;
  const cx = width / 2 - labelWidth / 2 - 2;
  const top = words + r - height / 2;
  const foot = -top;
  const hubY = short ? top + r + hubR + 14 : Math.max(top + r + hubR + 20, -height * 0.075);
  const shoulder = { x: cx, y: top + height * 0.05, above: true };
  const last = { x: cx, y: foot - height * 0.02, above: false };
  const half: Slot[] = short
    ? [last, shoulder]
    : [last, { x: cx, y: (shoulder.y + last.y) / 2 - words * 0.35, above: false }, shoulder];
  const slots = [
    ...half.map((s) => ({ ...s, x: -s.x })),
    { x: 0, y: top, above: true },
    ...[...half].reverse(),
  ].map((s) => ({ ...s, y: s.y - hubY }));
  return {
    dial: { slots, r, count, seats: DIAL_SEATS[slots.length][count] },
    hubY,
    hubR,
    labelWidth,
  };
}

/** The last turn still fills every slot. */
export const dialEnd = ({ slots, count }: MapDial) => Math.max(0, count - slots.length);

export type DialPlace = { x: number; y: number; opacity: number; above: boolean; words: number };
const OFF_DIAL: DialPlace = { x: 0, y: 0, opacity: 0, above: false, words: 0 };

/** Where a record stands when the dial is turned by `turn` records. */
export function dialPlace(dial: MapDial, index: number, turn: number): DialPlace {
  const { slots, seats } = dial;
  const at = seats ? seats[index] : index - turn;
  if (at <= -1 || at >= slots.length) return OFF_DIAL;
  // Past either end the horseshoe closes towards its open foot.
  const point = (i: number): Slot => {
    if (slots[i]) return slots[i];
    const end = slots[i < 0 ? 0 : slots.length - 1];
    return { x: end.x * 0.62, y: end.y + 30, above: false };
  };
  const from = Math.floor(at);
  const part = at - from;
  const a = point(from);
  const b = point(from + 1);
  const outside = Math.max(0, -at, at - slots.length + 1);
  return {
    x: fixed(a.x + (b.x - a.x) * part),
    y: fixed(a.y + (b.y - a.y) * part),
    opacity: fixed(Math.max(0, 1 - outside * 1.8)),
    above: part < 0.5 ? a.above : b.above,
    // The name changes sides half way between the two slots, unseen.
    words: a.above === b.above ? 1 : fixed(Math.min(1, Math.abs(part - 0.5) * 2.6)),
  };
}

export const dialLabelY = (r: number, lines: number, above: boolean) =>
  fixed(above ? -r - 9 - (lines - 1) * DIAL_LINE : r + 7 + DIAL_FONT * 0.86);

/** The dial's spoke passes between the hub's name and the records' names. */
export const dialSpoke = (x: number, y: number) =>
  y <= 20
    ? `M0 0L${x} ${y}`
    : `M0 0C${fixed(x * 0.8)} ${fixed(y * 0.05)} ${fixed(x * 0.2)} ${fixed(y * 0.85)} ${x} ${y}`;

function dialLayout(nodes: readonly MapNode[], size: GraphSize, turn: number) {
  const [selected, ...neighbors] = nodes;
  const { dial, hubY, hubR, labelWidth } = dialOf(neighbors.length, size);
  const hubFont = size.width < 340 ? 14 : 15;
  const points: MapPoint[] = [
    {
      ...selected,
      x: 0,
      y: 0,
      r: hubR,
      side: 0,
      row: 0,
      no: sceneOf(selected)?.no,
      edge: "",
      opacity: 1,
      label: {
        x: 0,
        y: hubR + 7 + hubFont * 0.86,
        anchor: "middle",
        lines: wrappedLabel(selected.title, Math.max(7.05, labelWidth / hubFont)),
        leading: 17,
        width: labelWidth,
      },
    },
    ...neighbors.map((node, i): MapPoint => {
      const { x, y, opacity, above } = dialPlace(dial, i, turn);
      const lines = wrappedLabel(node.title, labelWidth / DIAL_FONT);
      return {
        ...node,
        x,
        y,
        r: dial.r,
        side: Math.sign(x),
        row: 0,
        no: sceneOf(node)?.no,
        opacity,
        edge: dialSpoke(x, y),
        label: {
          x: 0,
          y: dialLabelY(dial.r, lines.length, above),
          anchor: "middle",
          lines,
          leading: DIAL_LINE,
          width: labelWidth,
        },
      };
    }),
  ];
  return {
    compact: true as const,
    origin: { x: 0, y: fixed(hubY) },
    points,
    titles: [] as MapTitle[],
    arcs: [] as MapArc[],
    orbit: undefined,
    font: DIAL_FONT,
    hubFont,
    dial,
  };
}

/** `nodes` is the selected record and its neighbours in the groups' order.
 * One unit is one CSS pixel and the hub stands at 0,0. */
export function layoutWorldMap(nodes: readonly MapNode[], size: GraphSize, turn = 0) {
  return compactMap(size) ? dialLayout(nodes, size, turn) : wingLayout(nodes, size);
}
