import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import { defaultStringifySearch, useRouter } from "@tanstack/react-router";
import { watchMapHistory, type MapView } from "./world-map-history";
import { withWordBreaks } from "@/lib/name-breaks";
import { SideMenuLayer, SideMenuTrigger } from "@/components/world/world-chrome";
import { GuardedLink } from "@/components/load-gate";
import { useWorldMode } from "@/components/world/use-world-mode";
import { documentArt, pathArt } from "@/lib/record-art";
import { recordImage } from "@/lib/record-images";
import {
  MAP_KINDS,
  WORLD_MAP_CHRONO_PRESETS,
  WORLD_MAP_EDGES,
  WORLD_MAP_NODES,
  WORLD_MAP_TIMELINE_ERAS,
  filterMapNodes,
  mapNeighbors,
  validateMapSearch,
  worldMapEpisodeHref,
  worldMapLabHref,
  type ChronoPreset,
  type MapKind,
  type MapNode,
} from "@/lib/world-map-data";

export type MapViewMode = "map" | "list" | "timeline";
type State = { q: string; kind: MapKind | "all"; node: string };
const DISPLAY_MODES = [
  ["map", "関係図"],
  ["list", "接続一覧"],
  ["timeline", "正史時系列"],
] as const;

// Until React attaches, native GETs pick up edits at submission. Keep Enter
// in the search field separate from them and quote JSON-like strings as the
// router does. The script contains no interpolated query or record data.
const EARLY_MAP_CONTROLS = `{
  const tools = document.currentScript?.closest(".wm-tools");
  const field = tools?.querySelector(".wm-search input");
  if (field) {
    const early = new AbortController();
    const options = { signal: early.signal };
    let beforeComposition = null;
    field.addEventListener("compositionstart", () => { beforeComposition = field.value; }, options);
    field.addEventListener("compositionend", () => { beforeComposition = null; }, options);
    field.addEventListener("wm-ready", (event) => {
      event.detail.beforeComposition = beforeComposition;
      early.abort();
    }, { once: true });
    tools.addEventListener("formdata", ({ formData }) => {
      if (!formData.has("q") || field.value === field.defaultValue) return;
      let value = field.value;
      try {
        JSON.parse(value);
        value = JSON.stringify(value);
      } catch {}
      formData.set("q", value);
    }, { ...options, capture: true });
    tools.addEventListener("submit", (event) => {
      if (event.target.id !== "wm-record" || event.submitter?.getAttribute("aria-pressed") !== "true") return;
      const record = document.getElementById("wm-selected-record");
      if (!record) return;
      event.preventDefault();
      record.scrollTop = 0;
      record.focus({ preventScroll: true });
      record.scrollIntoView({ block: record.clientHeight > innerHeight ? "start" : "nearest" });
    }, options);
    tools.addEventListener("click", (event) => {
      const button = event.target.closest("button");
      if (button?.matches(".wm-search-clear")) {
        beforeComposition = null;
        field.value = "";
        field.focus();
      } else if (button?.dataset.currentEra) {
        event.preventDefault();
        beforeComposition = null;
        field.value = "";
        const era = document.getElementById(button.dataset.currentEra);
        era?.focus({ preventScroll: true });
        era?.scrollIntoView({ block: "start", inline: "nearest" });
      }
    }, options);
  }
}`;

type LabelPlace = {
  x: number;
  y: number;
  anchor: "start" | "end" | "middle" | "above" | "below";
  lines: string[];
};
const CENTER: MapView = { x: 0, y: 0, zoom: 1 };
const COMPACT_PAGE_SIZE = 4;
const COMPACT_WIDTH = 660;

// Search inputs strip line breaks. Preserve word boundaries in shared queries
// and don't mistake that presentation change for an edit during hydration.
const fieldQuery = (q: string) => q.replace(/[\r\n]+/g, " ");

// At fit scale on a narrow screen a touch scrolls the document instead of
// panning. Don't leave a previously panned graph outside the new viewBox.
function fitToWidth(view: MapView, width: number) {
  return width < COMPACT_WIDTH && view.zoom <= 1 && (view.x || view.y)
    ? { ...CENTER, zoom: view.zoom }
    : view;
}

// Prefer the disc and its label together. In a short landscape viewport a
// wrapped name may not fit at maximum zoom, so keep the focus ring in view.
function focusShift(
  bounds: DOMRect,
  disc: DOMRect,
  label: DOMRect,
  low: "left" | "top",
  high: "right" | "bottom",
) {
  const start = Math.min(disc[low], label[low]);
  const end = Math.max(disc[high], label[high]);
  if (end - start > bounds[high] - bounds[low] - 8) {
    const middle = (bounds[low] + bounds[high] - start - end) / 2;
    return Math.min(bounds[high] - 4 - disc[high], Math.max(bounds[low] + 4 - disc[low], middle));
  }
  return Math.max(0, bounds[low] + 4 - start) + Math.min(0, bounds[high] - 4 - end);
}

function jumpToEra(eraId: string) {
  const target = document.getElementById(eraId);
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: "start", inline: "nearest" });
}

/** A label's words: the archive's name seams, the フォーム seam and hyphens.
 * Each word keeps its trailing space, so joining them gives the title back. */
function labelWords(title: string) {
  return (
    withWordBreaks(title)
      .replace(/フォーム/gu, "\u200bフォーム")
      .replace(/-/g, "-\u200b")
      .match(/[^\s\u200b]+\s*|\s+/gu) ?? []
  );
}

const labelMeasure = (text: string) =>
  Array.from(text.trimEnd()).reduce(
    (total, letter) => total + (letter.charCodeAt(0) < 128 ? 0.62 : 1),
    0,
  );

/** Desktop labels (2026-12-03): one line when the title fits its budget, else
 * the two-line split at a word seam whose longer line is shortest. A title
 * with no seam stays on one line; a word is never split. */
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
      best = [head.trimEnd(), tail];
    }
  }
  return best;
}

/** `width` is the graph's width on a phone, or a desktop line's budget in ems. */
function mapLabel(title: string, width: number, compact: boolean) {
  if (!compact) return balancedLabel(title, width);
  const perLine = Math.max(4, Math.floor((width / 2 - 18) / 15));
  // Wrap at the same name boundaries as the archive; keep record numbers and
  // form suffixes readable at fit scale. Only oversized words need splitting.
  const lines: string[] = [];
  let line = "";
  let used = 0;
  const measure = (word: string) =>
    Array.from(word).reduce((total, letter) => total + (letter.charCodeAt(0) < 128 ? 0.7 : 1), 0);
  const words = withWordBreaks(title)
    .replace(/フォーム/gu, "\u200bフォーム")
    .replace(/-/g, "-\u200b");
  for (const word of words.match(/[^\s\u200b]+\s*|\s+/gu) ?? []) {
    for (const part of measure(word.trimEnd()) <= perLine ? [word] : Array.from(word)) {
      if (line && used + measure(part.trimEnd()) > perLine) {
        lines.push(line);
        line = "";
        used = 0;
      }
      line += part;
      used += measure(part);
    }
  }
  return [...lines, line];
}

/** A row's small portrait (people, forms and chapters) from the art the index
 * pages already publish; other kinds wear the graph's own glyph instead. */
function rowPortrait(node: MapNode) {
  const [prefix, a, b] = node.id.split(":");
  if (node.kind === "form" && a && b)
    return documentArt(
      { id: `form-${b}`, category: "forms", to: "/form-archive", search: { archive: a, form: b } },
      0,
    );
  if (prefix === "dossier") return pathArt(node.href);
  if (prefix === "dream-person")
    return documentArt({ id: `dream-dossier-${a}`, category: "people", to: "/dream-chapter" }, 0);
  if (prefix === "dream-dolminence")
    return documentArt({ id: `dream-dolminence-${a}`, category: "forms", to: "/dream-chapter" }, 0);
  if (prefix === "dream-chapter" && a) return pathArt("/dream-chapter", `dream-case-${a}`);
  if (prefix === "chapter" && a) return pathArt(`/world/ep/${a}`);
  if (prefix === "person")
    return documentArt({ id: `person-${a}`, category: "people", to: "/world" }, 0);
  return undefined;
}

/** An event's work (its episode), so a work's records read as one run. */
const workOf = (node: MapNode) => (node.kind === "event" ? node.id.split(":")[1] : undefined);

/** A connection's tone, by its kind of link. */
const LINK_TONE: Record<string, string> = {
  変身者: "form",
  所属: "belong",
  陣営: "belong",
  旧所属: "belong",
  六詠: "rikuei",
  章に登場: "appear",
  記録に登場: "appear",
  本文で言及: "appear",
  記録に収録: "record",
  時代横断: "bridge",
};

function IndexSigil({ node }: { node: MapNode }) {
  const art = rowPortrait(node)?.src;
  return (
    <i className="wm-index-sigil" data-kind={node.kind} aria-hidden="true">
      {art ? (
        <img
          {...recordImage(art, "row")}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
        />
      ) : null}
    </i>
  );
}

const KIND_OPTICS: Record<MapKind, { stroke: string; hi: string }> = {
  person: { stroke: "#7ae8ff", hi: "#d8f8ff" },
  organization: { stroke: "#f0c488", hi: "#ffecd0" },
  form: { stroke: "#c6b2ff", hi: "#ece4ff" },
  event: { stroke: "#8ec5ff", hi: "#dceeff" },
  chapter: { stroke: "#e6cfa4", hi: "#fff3dc" },
};

function hexPoints(radius: number): string {
  return Array.from({ length: 6 }, (_, idx) => {
    const angle = (idx * Math.PI) / 3 - Math.PI / 6;
    return `${(Math.cos(angle) * radius).toFixed(2)},${(Math.sin(angle) * radius).toFixed(2)}`;
  }).join(" ");
}

function renderNodeGlyph(kind: MapKind, isCenter: boolean) {
  if (kind === "person") {
    return (
      <g className="wm-node-glyph" aria-hidden="true">
        <circle className="wm-node-pip" r={isCenter ? 4.5 : 2.6} />
      </g>
    );
  }
  if (kind === "organization") {
    const outer = isCenter ? 15 : 6;
    return (
      <g className="wm-node-glyph" aria-hidden="true">
        <polygon className="wm-node-plate" points={hexPoints(outer)} />
      </g>
    );
  }
  if (kind === "form") {
    const s = isCenter ? 15 : 6;
    return (
      <g className="wm-node-glyph" aria-hidden="true">
        <polygon className="wm-node-plate" points={`0,${-s} ${s},0 0,${s} ${-s},0`} />
      </g>
    );
  }
  if (kind === "chapter") {
    const w = isCenter ? 10.5 : 4.4;
    const h = isCenter ? 12.5 : 5.2;
    return (
      <g className="wm-node-glyph" aria-hidden="true">
        <rect className="wm-node-plate" x={-w} y={-h} width={w * 2} height={h * 2} rx="1.5" />
      </g>
    );
  }
  const tick = isCenter ? 11 : 4.8;
  return (
    <g className="wm-node-glyph" aria-hidden="true">
      <path className="wm-node-tick" d={`M0 ${-tick}V${tick}M${-tick} 0H${tick}`} />
    </g>
  );
}

function focusRecord(panel: HTMLElement | null) {
  if (!panel) return;
  // The desktop panel scrolls independently. On a phone the record itself
  // can be taller than the screen, so show its heading and return control.
  panel.scrollTop = 0;
  panel.focus({ preventScroll: true });
  panel.scrollIntoView({
    block: panel.clientHeight > window.innerHeight ? "start" : "nearest",
    inline: "nearest",
  });
}

export function WorldMap({
  q,
  kind,
  node,
  listView,
  viewMode,
  onChange,
}: State & {
  listView?: boolean;
  viewMode?: MapViewMode;
  onChange: (patch: Partial<State> & { view?: "list" | "timeline" }) => void;
}) {
  useWorldMode();
  const router = useRouter();
  const mode: MapViewMode = viewMode ?? (listView ? "list" : "map");
  const isList = mode === "list";
  const isTimeline = mode === "timeline";
  const isMap = mode === "map";
  const [menuOpen, setMenuOpen] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  // The field shows its own draft: ?q= arrives only after the router's async
  // navigation, and a controlled value that lags its keystrokes is reset by
  // React (the caret jumps, and an IME conversion in progress is broken). A
  // conversion in progress reaches ?q= once, when it is confirmed.
  const [draft, setDraft] = useState(() => fieldQuery(q));
  const matchedQuery = useRef(q);
  const initialEdit = useRef<string | null | undefined>(undefined);
  const pendingQueries = useRef<string[]>([]);
  const composingQuery = useRef(false);
  // An edit and a button activation can share a browser task. Preserve the
  // search as the Back destination before the router batches the next push.
  const commitQuery = () => {
    if (pendingQueries.current.length) router.history.flush();
  };
  const writeQuery = (value: string) => {
    setDraft(value);
    if (composingQuery.current) return;
    const pending = pendingQueries.current;
    if ((pending.length ? pending[pending.length - 1] : q) === value) return;
    pending.push(value);
    onChange({ q: value });
  };
  useEffect(() => {
    if (matchedQuery.current === q) return;
    matchedQuery.current = q;
    // Keep newer keystrokes while the router catches up to earlier ones.
    const pending = pendingQueries.current;
    const at = pending.indexOf(q);
    if (at >= 0) {
      pending.splice(0, at + 1);
      return;
    }
    pending.length = 0;
    setDraft(fieldQuery(q));
  }, [q]);
  useLayoutEffect(() => {
    // Adopt the native value (including an empty string) before the first
    // controlled render. Publish it only after the router has attached.
    const field = searchInput.current;
    if (!field || initialEdit.current !== undefined) return;
    // A conversion begun before hydration has no React compositionstart.
    // Keep the candidate in the input but only publish the preceding text.
    const detail = { beforeComposition: null as string | null };
    field.dispatchEvent(new CustomEvent("wm-ready", { detail }));
    composingQuery.current = detail.beforeComposition !== null;
    const value = detail.beforeComposition ?? field.value;
    const original = fieldQuery(matchedQuery.current);
    initialEdit.current = value === original ? null : value;
    if (field.value !== original) setDraft(field.value);
  }, []);
  useEffect(() => {
    const value = initialEdit.current;
    if (value == null) return;
    initialEdit.current = null;
    pendingQueries.current.push(value);
    onChange({ q: value });
  }, [onChange]);
  const svgRef = useRef<SVGSVGElement>(null);
  const plot = useRef<SVGGElement>(null);
  const detail = useRef<HTMLElement>(null);
  const indexRef = useRef<HTMLElement>(null);
  const timelineRef = useRef<HTMLElement>(null);
  const [recordOrigin, setRecordOrigin] = useState({ node: "", occurrence: 0 });
  const graphFocus = useRef<Element | null>(null);
  const requestedFocus = useRef<string | null>(null);
  const requestedEraJump = useRef<ChronoPreset | null>(null);
  const selected = WORLD_MAP_NODES.find((n) => n.id === node) ?? WORLD_MAP_NODES[0];
  useEffect(() => {
    const pending = requestedFocus.current;
    requestedFocus.current = null;
    if (pending === selected.id) focusRecord(detail.current);
  }, [selected.id]);
  useEffect(() => {
    const preset = requestedEraJump.current;
    requestedEraJump.current = null;
    if (isTimeline && preset?.node === selected.id && kind === "all" && !q) {
      if (composingQuery.current || pendingQueries.current.at(-1)) return;
      jumpToEra(preset.eraId);
    }
  }, [isTimeline, selected.id, kind, q]);
  const neighbors = useMemo(() => mapNeighbors(selected.id), [selected.id]);
  const queryMatches = useMemo(() => filterMapNodes(q, "all"), [q]);
  const results = useMemo(
    () => (kind === "all" ? queryMatches : queryMatches.filter((n) => n.kind === kind)),
    [kind, queryMatches],
  );
  const kindCounts = useMemo(() => {
    const counts: Record<string, number> = { all: queryMatches.length };
    for (const key of Object.keys(MAP_KINDS)) counts[key] = 0;
    for (const item of queryMatches) counts[item.kind] = (counts[item.kind] ?? 0) + 1;
    return counts;
  }, [queryMatches]);
  // Keep the archive order even when a search ranks its results differently.
  const neighborhood = useMemo(() => {
    const matches = new Set(results.map((item) => item.id));
    return WORLD_MAP_NODES.filter((item) => neighbors.has(item.id) && matches.has(item.id));
  }, [neighbors, results]);
  const [camera, setCamera] = useState({ node: selected.id, view: CENTER });
  const view = camera.node === selected.id ? camera.view : CENTER;
  const [size, setSize] = useState({ width: 1000, height: 720 });
  const compact = size.width < COMPACT_WIDTH;
  const [shelf, setShelf] = useState({ node: selected.id, q, kind, page: 0 });
  const pageCount = Math.ceil(neighborhood.length / COMPACT_PAGE_SIZE);
  const page =
    shelf.node === selected.id && shelf.q === q && shelf.kind === kind
      ? Math.min(shelf.page, Math.max(0, pageCount - 1))
      : 0;

  // Snapshot the rendered graph, never the transient transform of a drag.
  const graph = useRef({ node: selected.id, q, kind, page, view, size, recordOrigin });
  useLayoutEffect(() => {
    // Reset a new selection's page after it commits. Dropping the old page
    // earlier unmounts its focused node before React can move it to the centre.
    if (shelf.page > 0 && graph.current.node !== selected.id && shelf.node !== selected.id)
      setShelf({ node: selected.id, q, kind, page: 0 });
    graph.current = { node: selected.id, q, kind, page, view, size, recordOrigin };
  }, [selected.id, q, kind, page, view, size, recordOrigin, shelf.node, shelf.page]);
  useLayoutEffect(
    () =>
      watchMapHistory(router, {
        graph,
        svgRef,
        graphFocus,
        pendingQuery: () => pendingQueries.current.at(-1),
        cancelRequests() {
          requestedEraJump.current = null;
          requestedFocus.current = null;
          // Back can revisit a value skipped during rapid typing, even the same q.
          if (pendingQueries.current.length) {
            pendingQueries.current.length = 0;
            if (!composingQuery.current) setDraft(fieldQuery(graph.current.q));
          }
        },
        apply({ node, q, kind, page, view, size, recordOrigin }) {
          const box = svgRef.current?.getBoundingClientRect() ?? graph.current.size;
          const width = Math.round(box.width);
          const resized = size.width !== width || size.height !== Math.round(box.height);
          setCamera({ node, view: resized ? fitToWidth(view, width) : view });
          setShelf({ node, q, kind, page });
          setRecordOrigin(recordOrigin);
        },
      }),
    [router],
  );

  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const measure = () => {
      const box = svg.getBoundingClientRect();
      const width = Math.round(box.width);
      const height = Math.round(box.height);
      const { size: last, node, q, kind, view } = graph.current;
      if (!width || !height || (last.width === width && last.height === height)) return;
      const fit = fitToWidth(view, width);
      if (fit !== view) setCamera({ node, view: fit });
      const active = document.activeElement;
      if (active && svg.parentElement?.contains(active) && active.matches(":focus-visible")) {
        graphFocus.current = active;
        // Keep the same keyed SVG node mounted when its ring becomes pages.
        if (last.width >= COMPACT_WIDTH && width < COMPACT_WIDTH && svg.contains(active)) {
          const index = [...svg.querySelectorAll(".wm-node")].indexOf(active) - 1;
          if (index >= 0) setShelf({ node, q, kind, page: Math.floor(index / COMPACT_PAGE_SIZE) });
        }
      }
      setSize({ width, height });
    };
    measure();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    observer?.observe(svg);
    if (!observer) window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      if (!observer) window.removeEventListener("resize", measure);
    };
  }, [isMap]);
  const pageScroll = compact && view.zoom <= 1;
  const graphWidth = compact ? size.width : 1000;
  const graphHeight = compact ? size.height : 720;
  const unitPx = Math.min(size.width / graphWidth, size.height / graphHeight);
  const start = page * COMPACT_PAGE_SIZE;
  const visibleNeighbors = compact
    ? neighborhood.slice(start, start + COMPACT_PAGE_SIZE)
    : neighborhood;
  const nodes = [selected, ...visibleNeighbors];
  const drag = useRef<{
    pointerId: number;
    start: DOMPoint;
    origin: MapView;
    next: MapView;
    inverse: DOMMatrix;
  } | null>(null);
  // A pan previews a particular graph, camera and screen transform. A second
  // input can replace any of them before pointerup, even by centring an
  // already centred camera. Discard the preview when that happens.
  const viewTransform = `translate(${view.x} ${view.y}) scale(${view.zoom})`;
  const cancelPan = useCallback(() => {
    const active = drag.current;
    if (!active) return;
    drag.current = null;
    plot.current?.setAttribute("transform", viewTransform);
    const svg = svgRef.current;
    if (svg?.hasPointerCapture(active.pointerId)) svg.releasePointerCapture(active.pointerId);
  }, [viewTransform]);
  useLayoutEffect(cancelPan, [
    camera,
    cancelPan,
    isMap,
    kind,
    menuOpen,
    page,
    q,
    selected.id,
    size,
  ]);

  const totalNeighbors = nodes.length - 1;
  const orbitTracks =
    totalNeighbors > 14
      ? [
          [175, 130],
          [305, 215],
          [425, 292],
        ]
      : totalNeighbors > 7
        ? [
            [215, 155],
            [355, 255],
          ]
        : [[265, 195]];
  const ringCount = orbitTracks.length;
  const angularSlots = Math.max(1, Math.ceil(totalNeighbors / ringCount) * ringCount);

  const points = nodes.map((n, i) => {
    if (i === 0) return { ...n, x: 0, y: 0 };
    const slot = i - 1;
    if (compact) {
      const bottom = slot >= 2;
      const centered = (slot === 0 && totalNeighbors === 1) || (slot === 2 && totalNeighbors === 3);
      return {
        ...n,
        x: centered ? 0 : (slot % 2 === 0 ? -1 : 1) * graphWidth * 0.25,
        y: bottom ? graphHeight * 0.28 : -graphHeight * 0.34,
      };
    }
    const angle = (slot / angularSlots) * Math.PI * 2 - Math.PI / 2;
    const tier = slot % ringCount;
    const [rx, ry] = orbitTracks[tier];
    return {
      ...n,
      x: Number((Math.cos(angle) * rx).toFixed(3)),
      y: Number((Math.sin(angle) * ry).toFixed(3)),
    };
  });

  const pointById = useMemo(() => new Map(points.map((p) => [p.id, p])), [points]);
  const labelPx = (chosen: boolean) => (chosen ? 17 : 12.25) / unitPx;
  const labelPlan = (() => {
    if (compact || !isMap) return new Map<string, LabelPlace>();
    type Box = { l: number; t: number; r: number; b: number };
    const halfWidth = size.width / unitPx / 2;
    const halfHeight = size.height / unitPx / 2;
    const viewport = { l: -halfWidth, t: -halfHeight, r: halfWidth, b: halfHeight };
    const overlap = (p: Box, q: Box) =>
      Math.max(0, Math.min(p.r, q.r) - Math.max(p.l, q.l)) *
      Math.max(0, Math.min(p.b, q.b) - Math.max(p.t, q.t));
    const disc = (x: number, y: number, chosen: boolean): Box => {
      const r = chosen ? 28 : 10;
      return { l: x - r, t: y - r, r: x + r, b: y + r };
    };
    const plan = new Map<string, LabelPlace>();
    const placed = new Map<string, Box>();
    const pending = new Map(points.map((p, i) => [p.id, disc(p.x, p.y, i === 0)]));
    const placeOne = (p: (typeof points)[number], i: number) => {
      const chosen = i === 0;
      const font = labelPx(chosen);
      const step = font * 1.22;
      const gap = (chosen ? 28 : 10) + (chosen ? 9 : 6) / unitPx;
      const own = disc(p.x, p.y, chosen);
      pending.delete(p.id);
      const settings = chosen
        ? [mapLabel(p.title, 11, false)]
        : [mapLabel(p.title, 8.5, false), mapLabel(p.title, 5, false)];
      const length = Math.hypot(p.x, p.y * 1.35) || 1;
      const across = p.x / length;
      const sides: LabelPlace["anchor"][] = chosen
        ? ["middle"]
        : Math.abs(across) >= 0.5
          ? [
              across > 0 ? "start" : "end",
              p.y > 0 ? "below" : "above",
              p.y > 0 ? "above" : "below",
              across > 0 ? "end" : "start",
            ]
          : [
              p.y > 0 ? "below" : "above",
              across >= 0 ? "start" : "end",
              across >= 0 ? "end" : "start",
              p.y > 0 ? "above" : "below",
            ];
      let best: { place: LabelPlace; clipping: number; cost: number; box: Box } | undefined;
      for (const lines of settings) {
        const width = Math.max(...lines.map(labelMeasure)) * font * 1.06;
        const height = (lines.length - 1) * step + font * 1.45;
        const shifts = [0, -0.62, 0.62];
        const tries: [LabelPlace["anchor"], number][] = sides.flatMap((side) =>
          side === "start" || side === "end"
            ? shifts.map((shift): [LabelPlace["anchor"], number] => [side, shift])
            : [
                [side, 0],
                [side, -0.5],
                [side, 0.5],
              ],
        );
        for (const [side, shift] of tries) {
          const below = side === "middle" || side === "below";
          const y = below
            ? gap + font * 0.86
            : side === "above"
              ? -gap - (lines.length - 1) * step - font * 0.22
              : font * 0.34 - ((lines.length - 1) * step) / 2 + shift * (height + 12);
          const x =
            side === "start"
              ? gap
              : side === "end"
                ? -gap
                : below || side === "above"
                  ? shift * width
                  : 0;
          const left = side === "start" ? x : side === "end" ? x - width : x - width / 2;
          const text = {
            l: p.x + left,
            t: p.y + y - font * 1.12,
            r: p.x + left + width,
            b: p.y + y - font * 1.12 + height,
          };
          const pad = 4 / unitPx;
          const paintedText = {
            l: text.l - pad,
            t: text.t - pad,
            r: text.r + pad,
            b: text.b + pad,
          };
          const clipping =
            (paintedText.r - paintedText.l) * (paintedText.b - paintedText.t) -
            overlap(paintedText, viewport);
          const box = {
            l: Math.min(own.l, text.l) - pad,
            t: Math.min(own.t, text.t) - pad,
            r: Math.max(own.r, text.r) + pad,
            b: Math.max(own.b, text.b) + pad,
          };
          let cost = 0;
          for (const [id, other] of placed) if (id !== p.id) cost += overlap(box, other);
          for (const other of pending.values()) cost += overlap(box, other);
          if (!best || clipping < best.clipping || (clipping === best.clipping && cost < best.cost))
            best = { place: { x, y, anchor: side, lines }, clipping, cost, box };
          if (clipping === 0 && cost === 0) break;
        }
        if (best?.clipping === 0 && best.cost === 0) break;
      }
      if (best) {
        plan.set(p.id, best.place);
        placed.set(p.id, best.box);
      }
    };
    points.forEach(placeOne);
    for (let round = 0; round < 3; round += 1) points.forEach((p, i) => i > 0 && placeOne(p, i));
    return plan;
  })();
  // The viewBox uses rounded measurements. Allow for the half pixel lost at
  // either dimension so the transparent tap target is at least 44 CSS px.
  const hitUnit = Math.min((size.width - 0.5) / graphWidth, (size.height - 0.5) / graphHeight);
  const hitRadius = (base: number) => Math.max(base, 22 / (hitUnit * view.zoom));
  const nearestNodeId = (
    event: { clientX: number; clientY: number; detail: number; target: EventTarget },
    own: string,
  ) => {
    if (event.detail === 0 || !(event.target as Element).classList?.contains("wm-node-hit")) {
      return own;
    }
    let best = own;
    let bestDistance = Infinity;
    for (const node of svgRef.current?.querySelectorAll<SVGGElement>(".wm-node") ?? []) {
      const disc = node.querySelector(".wm-node-disc")?.getBoundingClientRect();
      if (!disc) continue;
      const distance = Math.hypot(
        event.clientX - (disc.left + disc.width / 2),
        event.clientY - (disc.top + disc.height / 2),
      );
      if (distance < bestDistance) {
        bestDistance = distance;
        best = node.getAttribute("data-node-id") ?? own;
      }
    }
    return best;
  };

  const crossEdges = useMemo(
    () =>
      WORLD_MAP_EDGES.filter(
        (e) =>
          e.from !== selected.id &&
          e.to !== selected.id &&
          pointById.has(e.from) &&
          pointById.has(e.to),
      ),
    [pointById, selected.id],
  );

  const connections = WORLD_MAP_EDGES.filter((e) => e.from === selected.id || e.to === selected.id);
  const choose = (id: string, focusDetail = false) => {
    commitQuery();
    requestedEraJump.current = null;
    requestedFocus.current = focusDetail && id !== selected.id ? id : null;
    if (focusDetail && id === selected.id) focusRecord(detail.current);
    setCamera({ node: id, view: CENTER });
    onChange({ node: id });
  };
  const recordButton = {
    type: "submit",
    form: "wm-record",
    name: "node",
    onClick(event: MouseEvent<HTMLButtonElement>) {
      event.preventDefault();
      const trigger = event.currentTarget;
      const timeline = timelineRef.current;
      if (timeline?.contains(trigger)) {
        // One record can appear in several eras and under individual fronts.
        // Keep an ordinal rather than a DOM element across history visits.
        const copies = [...timeline.querySelectorAll<HTMLButtonElement>(".wm-timeline-node")];
        const occurrence = copies.filter((b) => b.value === trigger.value).indexOf(trigger);
        setRecordOrigin({ node: trigger.value, occurrence });
      }
      choose(trigger.value, true);
    },
  } as const;
  const prepareRecordJump = (event: MouseEvent<HTMLAnchorElement>) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.shiftKey
    )
      return;
    // Keep native fragment navigation and history, but show the panel's start.
    if (detail.current) detail.current.scrollTop = 0;
  };
  const inPreset = (preset: ChronoPreset) =>
    isTimeline && selected.id === preset.node && kind === "all" && !q;
  const activatePreset = (preset: ChronoPreset) => {
    requestedFocus.current = null;
    setCamera({ node: preset.node, view: CENTER });
    // Clearing a filter can mount the era even if the selection stays the same.
    // Only an unchanged timeline can jump now without waiting for navigation.
    const ready = inPreset(preset);
    requestedEraJump.current = ready ? null : preset;
    // The last keystroke may already be in history but not in q. Its value now
    // belongs to Back, so don't mistake a return to it for a pending edit.
    const raw = router.options.parseSearch(router.history.location.search);
    const latestQuery =
      pendingQueries.current.at(-1) ??
      (typeof raw.q === "number" ? String(raw.q) : validateMapSearch(raw).q);
    commitQuery();
    composingQuery.current = false;
    setDraft("");
    pendingQueries.current = q ? [""] : [];
    onChange({
      view: "timeline",
      node: preset.node,
      kind: "all",
      ...(latestQuery ? { q: "" } : {}),
    });
    if (ready) jumpToEra(preset.eraId);
  };
  const changePage = (next: number) => {
    if (next < 0 || next >= pageCount) return;
    setShelf({ node: selected.id, q, kind, page: next });
    setCamera({ node: selected.id, view: CENTER });
  };
  const returnToWorkspace = () => {
    const host = isTimeline ? timelineRef.current : indexRef.current;
    const copies = host?.querySelectorAll<HTMLElement>('button[aria-pressed="true"]');
    const index = isTimeline && recordOrigin.node === selected.id ? recordOrigin.occurrence : 0;
    const target = copies?.[index] ?? copies?.[0] ?? host?.querySelector<HTMLElement>("h2");
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };
  const zoom = (by: number) => {
    const next = Math.max(0.45, Math.min(2, Math.round((view.zoom + by) * 100) / 100));
    if (next !== view.zoom)
      setCamera({ node: selected.id, view: fitToWidth({ ...view, zoom: next }, size.width) });
  };
  const revealNode = (target: SVGGElement) => {
    cancelPan();
    const svg = svgRef.current;
    const scale = svg?.getScreenCTM()?.a;
    if (!svg || !scale) return;
    const bounds = svg.getBoundingClientRect();
    const disc = target.querySelector(".wm-node-disc")?.getBoundingClientRect();
    const label = target.querySelector("text")?.getBoundingClientRect();
    if (!disc || !label) return;
    const dx = focusShift(bounds, disc, label, "left", "right");
    const dy = focusShift(bounds, disc, label, "top", "bottom");
    if (
      Math.min(disc.top, label.top) + dy < 0 ||
      Math.max(disc.bottom, label.bottom) + dy > window.innerHeight
    ) {
      svg.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    // The diagram translates in viewBox units before applying its zoom.
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
    setCamera({
      node: selected.id,
      view: { ...view, x: view.x + dx / scale, y: view.y + dy / scale },
    });
  };
  useLayoutEffect(() => {
    const active = graphFocus.current;
    if (!active) return;
    graphFocus.current = null;
    const svg = svgRef.current;
    if (!svg || menuOpen) return;
    if (!active.isConnected && document.activeElement === document.body) {
      svg.querySelector<SVGGElement>(".wm-node.is-selected")?.focus({ preventScroll: true });
      return;
    }
    if (active instanceof SVGGElement && active === document.activeElement) revealNode(active);
  });
  const moveNodeFocus = (index: number) => {
    const list = svgRef.current?.querySelectorAll<SVGGElement>(".wm-node");
    if (!list?.length) return;
    const wrapped = (index + list.length) % list.length;
    const target = list[wrapped];
    if (target === document.activeElement) revealNode(target);
    else target.focus({ preventScroll: true });
  };
  const selectedOptic = KIND_OPTICS[selected.kind];
  const isFiltering = Boolean(q.trim()) || kind !== "all";
  const nodeById = useMemo(() => new Map(WORLD_MAP_NODES.map((n) => [n.id, n])), []);
  const matchedIds = useMemo(() => new Set(results.map((n) => n.id)), [results]);

  const visibleEras = useMemo(() => {
    if (!isTimeline) return [];
    const resolveNodes = (ids: readonly string[]) => {
      const seen = new Set<string>();
      const list: MapNode[] = [];
      for (const id of ids) {
        if (seen.has(id)) continue;
        seen.add(id);
        const found = nodeById.get(id);
        if (!found) continue;
        if (isFiltering && !matchedIds.has(id)) continue;
        list.push(found);
      }
      return list;
    };
    const needle = q.normalize("NFKC").toLocaleLowerCase("ja").trim();
    return WORLD_MAP_TIMELINE_ERAS.map((era) => {
      const eraTextHit =
        !needle ||
        `${era.period} ${era.title} ${era.summary}`
          .normalize("NFKC")
          .toLocaleLowerCase("ja")
          .includes(needle);
      const eraNodes = resolveNodes(era.nodeIds);
      const fronts = era.fronts
        ?.map((front) => ({
          ...front,
          nodes: resolveNodes(front.nodeIds),
        }))
        .filter((front) => !isFiltering || front.nodes.length > 0);
      const keep =
        !isFiltering ||
        eraNodes.length > 0 ||
        (fronts?.length ?? 0) > 0 ||
        (kind === "all" && eraTextHit);
      return { ...era, nodes: eraNodes, fronts, keep };
    }).filter((era) => era.keep);
  }, [isFiltering, isTimeline, kind, matchedIds, nodeById, q]);

  // Without a query the shelf is grouped by kind under its own heads; a
  // query keeps its ranked order in one list.
  const indexGroups: { kind: MapKind | ""; nodes: typeof results }[] = q.trim()
    ? [{ kind: "", nodes: results }]
    : (Object.keys(MAP_KINDS) as MapKind[])
        .map((k) => ({ kind: k, nodes: results.filter((n) => n.kind === k) }))
        .filter((group) => group.nodes.length > 0);
  const directory = !isTimeline && (
    <section
      ref={indexRef}
      className="wm-index"
      data-filtered={isFiltering}
      aria-labelledby="wm-index-title"
    >
      <div className="wm-index-heading">
        <h2 id="wm-index-title" tabIndex={-1}>
          資料から選ぶ
        </h2>
        <span role="status">{results.length} 件</span>
        {(isFiltering || isList) && (
          <a href="#wm-selected-record" onClick={prepareRecordJump}>
            選択中の資料へ ↓
          </a>
        )}
      </div>
      {indexGroups.map((group) => (
        <div className="wm-index-group" data-kind={group.kind} key={group.kind || "ranked"}>
          {group.kind && (
            <h3 className="wm-index-group-head">
              {MAP_KINDS[group.kind]}
              <span>{group.nodes.length}</span>
            </h3>
          )}
          <div className="wm-index-grid">
            {group.nodes.map((n, index) => (
              <button
                key={n.id}
                {...recordButton}
                value={n.id}
                data-kind={n.kind}
                data-work={workOf(n)}
                data-work-start={
                  workOf(n) && workOf(n) !== workOf(group.nodes[index - 1] ?? n)
                    ? "true"
                    : undefined
                }
                aria-pressed={n.id === selected.id}
              >
                <IndexSigil node={n} />
                <small>{MAP_KINDS[n.kind]}</small>
                {/* Names break at their own seams (仮面ライダー／サイファー), not
                    wherever the column ends. Zero-width seams only: the title's
                    own spaces and spelling render as stored. */}
                <span>{withWordBreaks(n.title)}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
      {!results.length && <p>該当する資料がありません。検索語や種類を変えてください。</p>}
    </section>
  );

  const timelineNode = (n: MapNode) => (
    <button
      key={n.id}
      {...recordButton}
      value={n.id}
      className="wm-timeline-node"
      data-kind={n.kind}
      aria-pressed={n.id === selected.id}
    >
      <IndexSigil node={n} />
      <small>{MAP_KINDS[n.kind]}</small>
      <span>{withWordBreaks(n.title)}</span>
    </button>
  );
  const timelinePanel = isTimeline && (
    <section ref={timelineRef} className="wm-timeline" aria-labelledby="wm-timeline-title">
      <div className="wm-timeline-head">
        <div>
          <span className="wm-eyebrow">CANONICAL CHRONOLOGY</span>
          <h2 id="wm-timeline-title" tabIndex={-1}>
            正史時系列アーカイブ
          </h2>
        </div>
        <span className="wm-timeline-status" role="status">
          {visibleEras.length} 時代区分
        </span>
        <a
          className="wm-timeline-selected-jump"
          href="#wm-selected-record"
          onClick={prepareRecordJump}
        >
          選択中の資料へ ↓
        </a>
      </div>

      {visibleEras.length > 0 ? (
        <>
          <nav className="wm-timeline-nav" aria-label="時代区分へ移動">
            {visibleEras.map((era) => (
              <a key={era.id} href={`#${era.id}`} data-accent={era.accent}>
                <small>{era.order}</small>
                <span>{era.period}</span>
              </a>
            ))}
          </nav>

          <ol className="wm-timeline-list">
            {visibleEras.map((era) => {
              const hasSelected =
                era.nodes.some((n) => n.id === selected.id) ||
                Boolean(era.fronts?.some((f) => f.nodes.some((n) => n.id === selected.id)));
              return (
                <li
                  key={era.id}
                  id={era.id}
                  tabIndex={-1}
                  className="wm-timeline-era"
                  data-accent={era.accent}
                  data-active={hasSelected ? "true" : undefined}
                >
                  <div className="wm-timeline-era-meta">
                    <span className="wm-timeline-order">{era.order}</span>
                    <span className="wm-timeline-period">{era.period}</span>
                    <span className="wm-timeline-kicker">{era.kicker}</span>
                  </div>
                  <h3>{withWordBreaks(era.title)}</h3>
                  <p className="wm-timeline-summary">{era.summary}</p>
                  <div className="wm-timeline-era-links">
                    <a href={era.sourceHref}>
                      <span>{era.sourceLabel}</span>
                      <b aria-hidden="true">↗</b>
                    </a>
                    {era.episodeHref && (
                      <a className="is-episode-direct" href={era.episodeHref}>
                        <span>EP特設ページ</span>
                        <b aria-hidden="true">↗</b>
                      </a>
                    )}
                  </div>

                  {era.nodes.length > 0 && (
                    <div
                      className="wm-timeline-nodes"
                      role="group"
                      aria-label={`${era.period}の主要資料`}
                    >
                      {era.nodes.map(timelineNode)}
                    </div>
                  )}

                  {era.fronts && era.fronts.length > 0 && (
                    <div className="wm-timeline-fronts">
                      {era.fronts.map((front) => (
                        <article key={front.id} className="wm-timeline-front">
                          <div className="wm-timeline-front-head">
                            <div>
                              <h4>{withWordBreaks(front.label)}</h4>
                              <p className="wm-timeline-front-stage">{front.stage}</p>
                            </div>
                            <div className="wm-timeline-front-links">
                              {front.episodeHref && (
                                <a
                                  className="is-episode-direct"
                                  href={front.episodeHref}
                                  aria-label={`${front.label}の特設ページへ`}
                                >
                                  特設 ↗
                                </a>
                              )}
                              <a href={front.sourceHref} aria-label={`${front.label}の出典へ`}>
                                出典 ↗
                              </a>
                            </div>
                          </div>
                          <p className="wm-timeline-front-body">{front.summary}</p>
                          {front.nodes.length > 0 && (
                            <div className="wm-timeline-nodes is-compact">
                              {front.nodes.map(timelineNode)}
                            </div>
                          )}
                        </article>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </>
      ) : (
        <p className="wm-timeline-empty">
          該当する時系列記録がありません。検索語や種類フィルタを変えてください。
        </p>
      )}
    </section>
  );

  const episodeDirectHref = worldMapEpisodeHref(selected.id);
  const formQuery = new URLSearchParams(defaultStringifySearch({ q })).get("q") ?? "";

  return (
    <>
      <SideMenuLayer open={menuOpen} onOpenChange={setMenuOpen} />
      <main id="world-map-main" className="world wm-page">
        <header className="wm-header">
          <GuardedLink to="/world" assets={[]} className="wm-back">
            ← WORLD
          </GuardedLink>
          <div className="wm-header-actions">
            <GuardedLink to="/transformation-lab" assets={[]} className="wm-lab-link">
              変身ラボ ↗
            </GuardedLink>
            <SideMenuTrigger open={menuOpen} onOpenChange={setMenuOpen} />
          </div>
        </header>
        <div className="wm-intro">
          <div>
            <h1 id="world-map-title" tabIndex={-1} data-skip-native-target="">
              世界関係図<span>記録の、その先へ。</span>
            </h1>
          </div>
          <p>
            人物から形態へ。出来事から正史の流れへ。
            <br />
            ひとつの接続を選び、世界を辿る。
          </p>
        </div>
        <div className="wm-tools">
          <div className="wm-search-shell">
            <label className="wm-search">
              <span className="wm-search-label">検索</span>
              <input
                ref={searchInput}
                type="search"
                value={draft}
                maxLength={120}
                onChange={(e) => writeQuery(e.target.value)}
                onCompositionStart={() => {
                  composingQuery.current = true;
                }}
                onCompositionEnd={(e) => {
                  composingQuery.current = false;
                  writeQuery(e.currentTarget.value);
                }}
                placeholder="人物・形態・章を探す"
              />
            </label>
            <button
              type="button"
              className="wm-search-clear"
              aria-label="検索語をクリア"
              onClick={() => {
                composingQuery.current = false;
                writeQuery("");
                searchInput.current?.focus();
              }}
            >
              ×
            </button>
          </div>
          {/* The clicked submitter supplies the one field that changes. */}
          <script dangerouslySetInnerHTML={{ __html: EARLY_MAP_CONTROLS }} />
          <form id="wm-record" action="/world-map#wm-selected-record" method="get" hidden>
            <input type="hidden" name="q" value={formQuery} />
            <input type="hidden" name="kind" value={kind} />
            {!isMap && <input type="hidden" name="view" value={mode} />}
          </form>
          <form id="wm-preset" action="/world-map" method="get" hidden>
            <input type="hidden" name="view" value="timeline" />
          </form>
          <form
            className="wm-filters"
            role="group"
            aria-label="種類で絞り込み"
            action="/world-map"
            method="get"
          >
            <input type="hidden" name="q" value={formQuery} />
            <input type="hidden" name="node" value={node} />
            {!isMap && <input type="hidden" name="view" value={mode} />}
            {([["all", "すべて"], ...Object.entries(MAP_KINDS)] as [string, string][]).map(
              ([key, label]) => (
                <button
                  key={key}
                  type={kind === key ? "button" : "submit"}
                  name="kind"
                  value={key}
                  data-kind={key}
                  aria-pressed={kind === key}
                  onClick={(event) => {
                    event.preventDefault();
                    commitQuery();
                    onChange({ kind: key as State["kind"] });
                  }}
                >
                  <span>{label}</span>
                  <em className="wm-filter-count" aria-hidden="true">
                    {kindCounts[key] ?? 0}
                  </em>
                </button>
              ),
            )}
          </form>
          <form
            className="wm-display-mode"
            role="group"
            aria-label="表示形式"
            action="/world-map"
            method="get"
          >
            <input type="hidden" name="q" value={formQuery} />
            <input type="hidden" name="kind" value={kind} />
            <input type="hidden" name="node" value={node} />
            {DISPLAY_MODES.map(([target, label]) => {
              const view = target === "map" ? undefined : target;
              return (
                <button
                  key={target}
                  type={mode === target ? "button" : "submit"}
                  name={view ? "view" : undefined}
                  value={view}
                  aria-pressed={mode === target}
                  onClick={(event) => {
                    event.preventDefault();
                    commitQuery();
                    onChange({ view });
                  }}
                >
                  {label}
                </button>
              );
            })}
          </form>
          <nav className="wm-chrono-presets" aria-label="正史時代クイックバー">
            {WORLD_MAP_CHRONO_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="submit"
                form="wm-preset"
                formAction={`/world-map#${preset.eraId}`}
                name="node"
                value={preset.node}
                data-current-era={inPreset(preset) ? preset.eraId : undefined}
                data-accent={preset.accent}
                aria-pressed={isTimeline && selected.id === preset.node}
                onClick={(event) => {
                  event.preventDefault();
                  activatePreset(preset);
                }}
              >
                <small>{preset.order}</small>
                <span>{preset.label}</span>
              </button>
            ))}
          </nav>
        </div>
        {isFiltering && isMap && directory}
        <div className="wm-workspace" data-view={mode}>
          {isList ? (
            directory
          ) : isTimeline ? (
            timelinePanel
          ) : (
            <section
              className="wm-canvas"
              data-selected-kind={selected.kind}
              data-compact={compact}
              aria-label={`${selected.title}を中心とした相関図`}
            >
              <svg
                ref={svgRef}
                viewBox={`${-graphWidth / 2} ${-graphHeight / 2} ${graphWidth} ${graphHeight}`}
                data-page-scroll={pageScroll}
                role="group"
                aria-label="選択した項目の直接の接続。下の一覧でも同じ項目を選択できます。"
                onPointerDown={(e) => {
                  if (!e.isPrimary || e.button !== 0 || drag.current) return;
                  if (e.pointerType === "touch" && pageScroll) return;
                  if ((e.target as Element).closest("[data-node]")) return;
                  const matrix = e.currentTarget.getScreenCTM();
                  if (!matrix) return;
                  const inverse = matrix.inverse();
                  const start = new DOMPoint(e.clientX, e.clientY).matrixTransform(inverse);
                  if (!Number.isFinite(start.x + start.y)) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  drag.current = {
                    pointerId: e.pointerId,
                    start,
                    origin: view,
                    next: view,
                    inverse,
                  };
                }}
                onPointerMove={(e) => {
                  const active = drag.current;
                  if (!active || active.pointerId !== e.pointerId) return;
                  const current = new DOMPoint(e.clientX, e.clientY).matrixTransform(
                    active.inverse,
                  );
                  const { origin, start } = active;
                  const x = Math.max(-800, Math.min(800, origin.x + current.x - start.x));
                  const y = Math.max(-520, Math.min(520, origin.y + current.y - start.y));
                  active.next = { ...origin, x, y };
                  plot.current?.setAttribute(
                    "transform",
                    `translate(${x} ${y}) scale(${origin.zoom})`,
                  );
                }}
                onPointerUp={(e) => {
                  const active = drag.current;
                  if (active?.pointerId !== e.pointerId) return;
                  drag.current = null;
                  setCamera({ node: selected.id, view: active.next });
                }}
                onPointerCancel={(e) => {
                  if (drag.current?.pointerId !== e.pointerId) return;
                  drag.current = null;
                  plot.current?.setAttribute("transform", viewTransform);
                }}
                onLostPointerCapture={(e) => {
                  if (drag.current?.pointerId !== e.pointerId) return;
                  drag.current = null;
                  plot.current?.setAttribute("transform", viewTransform);
                }}
              >
                <defs>
                  <radialGradient id="wm-core">
                    <stop offset="0%" stopColor={selectedOptic.stroke} stopOpacity=".22" />
                    <stop offset="45%" stopColor="#7ae8ff" stopOpacity=".07" />
                    <stop offset="100%" stopColor="#7ae8ff" stopOpacity="0" />
                  </radialGradient>
                  <radialGradient id="wm-inner-corona">
                    <stop offset="0%" stopColor={selectedOptic.hi} stopOpacity=".18" />
                    <stop offset="68%" stopColor={selectedOptic.stroke} stopOpacity=".04" />
                    <stop offset="100%" stopColor={selectedOptic.stroke} stopOpacity="0" />
                  </radialGradient>
                  {points.slice(1).map((p, idx) => {
                    const targetOptic = KIND_OPTICS[p.kind];
                    return (
                      <linearGradient
                        key={p.id}
                        id={`wm-edge-grad-${idx}`}
                        gradientUnits="userSpaceOnUse"
                        x1="0"
                        y1="0"
                        x2={p.x}
                        y2={p.y}
                      >
                        <stop offset="0%" stopColor={selectedOptic.hi} stopOpacity="0.92" />
                        <stop offset="48%" stopColor="#7ae8ff" stopOpacity="0.58" />
                        <stop offset="100%" stopColor={targetOptic.stroke} stopOpacity="0.94" />
                      </linearGradient>
                    );
                  })}
                </defs>
                <g ref={plot} transform={viewTransform}>
                  {!compact && (
                    <g className="wm-astrolabe" aria-hidden="true">
                      <ellipse rx="430" ry="300" fill="url(#wm-core)" />
                      <circle r="120" fill="url(#wm-inner-corona)" />
                      <path
                        className="wm-sighting-axis"
                        d="M-440 0H-48M48 0H440M0 -308V-48M0 48V308"
                      />
                      <ellipse rx="105" ry="78" className="wm-rangefinder-ring" />
                      {orbitTracks.map(([rx, ry], idx) => (
                        <ellipse
                          key={`${rx}-${ry}`}
                          rx={rx}
                          ry={ry}
                          className={idx % 2 === 0 ? "wm-orbit" : "wm-orbit is-outer-track"}
                        />
                      ))}
                    </g>
                  )}

                  <g className="wm-constellation" aria-hidden="true">
                    {crossEdges.map((edge) => {
                      const a = pointById.get(edge.from);
                      const b = pointById.get(edge.to);
                      if (!a || !b) return null;
                      return (
                        <line
                          key={`cross-${edge.from}-${edge.to}`}
                          x1={a.x}
                          y1={a.y}
                          x2={b.x}
                          y2={b.y}
                          className="wm-line is-secondary-edge"
                        />
                      );
                    })}
                  </g>

                  {points.slice(1).map((p, idx) => (
                    <g key={`edge-${p.id}`} className="wm-edge-group" aria-hidden="true">
                      <line
                        x1="0"
                        y1="0"
                        x2={p.x}
                        y2={p.y}
                        className={`wm-line-glow wm-kind-${p.kind}`}
                      />
                      <line
                        x1="0"
                        y1="0"
                        x2={p.x}
                        y2={p.y}
                        stroke={`url(#wm-edge-grad-${idx})`}
                        className={`wm-line is-active-edge wm-kind-${p.kind}`}
                      />
                    </g>
                  ))}

                  {points.map((p, i) => (
                    <g
                      key={p.id}
                      data-node="true"
                      data-node-id={p.id}
                      data-kind={p.kind}
                      className={`wm-node wm-kind-${p.kind} ${i === 0 ? "is-selected" : ""}`}
                      transform={`translate(${p.x} ${p.y})`}
                      role="button"
                      tabIndex={i === 0 ? 0 : -1}
                      aria-label={`${p.title}、${MAP_KINDS[p.kind]}`}
                      aria-pressed={i === 0}
                      onFocus={(e) => {
                        if (e.currentTarget.matches(":focus-visible")) revealNode(e.currentTarget);
                      }}
                      onClick={(e) => choose(nearestNodeId(e, p.id))}
                      onKeyDown={(e) => {
                        if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey)
                          return;
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          choose(p.id);
                        } else if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                          e.preventDefault();
                          moveNodeFocus(i + 1);
                        } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                          e.preventDefault();
                          moveNodeFocus(i - 1);
                        } else if (e.key === "Home") {
                          e.preventDefault();
                          moveNodeFocus(0);
                        } else if (e.key === "End") {
                          e.preventDefault();
                          moveNodeFocus(points.length - 1);
                        }
                      }}
                    >
                      <circle className="wm-node-hit" r={hitRadius(i === 0 ? 36 : 22)} />
                      <circle className="wm-node-disc" r={i === 0 ? (compact ? 20 : 28) : 10} />
                      {renderNodeGlyph(p.kind, i === 0)}
                      {compact ? (
                        <text y={i === 0 ? 39 : 27} textAnchor="middle">
                          {mapLabel(p.title, graphWidth, compact).map((line, index) => (
                            <tspan key={index} x="0" dy={index === 0 ? 0 : 17}>
                              {line}
                            </tspan>
                          ))}
                        </text>
                      ) : (
                        (() => {
                          const place = labelPlan.get(p.id) ?? {
                            x: 0,
                            y: 0,
                            anchor: "middle" as const,
                            lines: [p.title],
                          };
                          return (
                            <text
                              className="wm-node-label"
                              y={place.y}
                              textAnchor={
                                place.anchor === "start" || place.anchor === "end"
                                  ? place.anchor
                                  : "middle"
                              }
                              style={{ fontSize: `${labelPx(i === 0).toFixed(2)}px` }}
                            >
                              {place.lines.map((line, index) => (
                                <tspan key={index} x={place.x} dy={index === 0 ? 0 : "1.22em"}>
                                  {line}
                                </tspan>
                              ))}
                            </text>
                          );
                        })()
                      )}
                    </g>
                  ))}
                </g>
              </svg>
              {compact && pageCount > 1 && (
                <div className="wm-neighbor-pages" role="group" aria-label="図に表示する接続">
                  <button
                    type="button"
                    aria-label="前の接続"
                    aria-disabled={page === 0}
                    onClick={() => changePage(page - 1)}
                  >
                    ‹
                  </button>
                  <span role="status">
                    接続 {start + 1}–{start + visibleNeighbors.length} / {neighborhood.length}
                  </span>
                  <button
                    type="button"
                    aria-label="次の接続"
                    aria-disabled={page + 1 === pageCount}
                    onClick={() => changePage(page + 1)}
                  >
                    ›
                  </button>
                </div>
              )}
              <div className="wm-map-toolbar">
                <div className="wm-legend" aria-hidden="true">
                  {(Object.entries(MAP_KINDS) as [MapKind, string][]).map(([k, label]) => (
                    <span key={k} data-kind={k}>
                      <i />
                      {label}
                    </span>
                  ))}
                </div>
                <div className="wm-view-controls">
                  <button
                    type="button"
                    aria-label="縮小"
                    aria-disabled={view.zoom <= 0.45}
                    onClick={() => zoom(-0.15)}
                  >
                    −
                  </button>
                  <output>{Math.round(view.zoom * 100)}%</output>
                  <button
                    type="button"
                    aria-label="拡大"
                    aria-disabled={view.zoom >= 2}
                    onClick={() => zoom(0.15)}
                  >
                    ＋
                  </button>
                  <button
                    type="button"
                    onClick={() => setCamera({ node: selected.id, view: CENTER })}
                  >
                    中央へ
                  </button>
                </div>
              </div>
              <a className="wm-detail-jump" href="#wm-selected-record" onClick={prepareRecordJump}>
                選択中の資料と接続へ <span aria-hidden="true">↓</span>
              </a>
            </section>
          )}
          <aside
            ref={detail}
            className="wm-detail"
            id="wm-selected-record"
            tabIndex={-1}
            data-kind={selected.kind}
            aria-label="選択中の資料"
          >
            {(isList || isTimeline) && (
              <button
                type="submit"
                form="wm-record"
                formAction={
                  isTimeline ? "/world-map#wm-timeline-title" : "/world-map#wm-index-title"
                }
                name="node"
                value={selected.id}
                className="wm-index-return"
                onClick={(event) => {
                  event.preventDefault();
                  returnToWorkspace();
                }}
              >
                <span aria-hidden="true">↑ </span>
                {isTimeline ? "正史時系列へ戻る" : "資料一覧へ戻る"}
              </button>
            )}
            {/* Keyed by the node (ring system, 2026-11-23): each newly chosen
                record's heading mounts again, so it unfolds on the bounce. */}
            <div className="wm-detail-head" key={selected.id}>
              <span className="wm-eyebrow" data-kind={selected.kind}>
                {MAP_KINDS[selected.kind]}
              </span>
              <h2>{selected.title}</h2>
              <p className="wm-detail-subtitle">{selected.subtitle}</p>
            </div>
            {selected.excerpt && <p className="wm-event-excerpt">{selected.excerpt}</p>}
            <div className="wm-detail-actions">
              <a className="wm-source" href={selected.href}>
                <span>元の資料を読む</span>
                <b aria-hidden="true">↗</b>
              </a>
              {episodeDirectHref && (
                <a className="wm-source is-episode" href={episodeDirectHref}>
                  <span>この章の特設ページを開く</span>
                  <b aria-hidden="true">↗</b>
                </a>
              )}
              {worldMapLabHref(selected.id) && (
                <a className="wm-source is-lab" href={worldMapLabHref(selected.id)}>
                  <span>この形態を変身ラボで開く</span>
                  <b aria-hidden="true">↗</b>
                </a>
              )}
            </div>
            <h3>
              直接の接続 <span>{connections.length}</span>
            </h3>
            <ul>
              {connections.map((e) => {
                const other = WORLD_MAP_NODES.find(
                  (n) => n.id === (e.from === selected.id ? e.to : e.from),
                );
                return other ? (
                  <li
                    key={`${e.from}-${e.to}`}
                    data-kind={other.kind}
                    data-link={LINK_TONE[e.label]}
                  >
                    <button {...recordButton} value={other.id}>
                      <IndexSigil node={other} />
                      <small>
                        {e.label} / {MAP_KINDS[other.kind]}
                      </small>
                      <span>
                        {other.title} <b aria-hidden="true">→</b>
                      </span>
                    </button>
                    <a href={e.evidence} aria-label={`${other.title}との接続の出典`}>
                      出典 ↗
                    </a>
                  </li>
                ) : null;
              })}
            </ul>
            {!connections.length && <p>公開記録から確定できる接続はありません。</p>}
          </aside>
        </div>
        {!isFiltering && isMap && directory}
        <footer className="wm-footer">
          <p>
            接続は公開資料で確認できるもののみを掲載。登場記録は所属・敵対・因果関係を意味しません。
          </p>
          <GuardedLink to="/library" assets={[]}>
            資料室 ↗
          </GuardedLink>
        </footer>
      </main>
    </>
  );
}
