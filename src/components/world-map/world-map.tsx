import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type SyntheticEvent,
} from "react";
import { preload } from "react-dom";
import { defaultStringifySearch, useRouter } from "@tanstack/react-router";
import { watchMapHistory, type MapView } from "./world-map-history";
import {
  compactMap,
  dialEnd,
  dialLabelY,
  dialPlace,
  dialSlots,
  dialSpoke,
  groupRecords,
  layoutWorldMap,
  nameSeams,
  sceneOf,
  type MapGroup,
} from "./world-map-layout";
import { ARCHIVE_FILES, FACES, WIDE } from "./world-map-art";
import {
  dialDragOffset,
  sampleDialDrag,
  flyToCentre,
  landMap,
  stillMap,
  turnDial,
  type MapScene,
} from "./world-map-motion";
import { withWordBreaks } from "@/lib/name-breaks";
import { SideMenuLayer, SideMenuTrigger } from "@/components/world/world-chrome";
import { GuardedLink } from "@/components/load-gate";
import { PlateSheet } from "@/components/peak/plate-sheet";
import { useWorldMode } from "@/components/world/use-world-mode";
import { documentArt, pathArt } from "@/lib/record-art";
import { recordImage } from "@/lib/record-images";
import {
  MAP_KINDS,
  WORLD_MAP_CHRONO_PRESETS,
  WORLD_MAP_EDGES,
  WORLD_MAP_NODES,
  filterMapNodes,
  filterMapTimelineEras,
  mapNeighbors,
  validateMapSearch,
  worldMapEpisodeHref,
  worldMapLabHref,
  type ChronoPreset,
  type MapEdge,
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
  const page = document.currentScript?.closest(".wm-page");
  const field = page?.querySelector(".wm-search input");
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
    page.addEventListener("formdata", ({ formData }) => {
      if (!formData.has("q") || field.value === field.defaultValue) return;
      let value = field.value;
      try {
        JSON.parse(value);
        value = JSON.stringify(value);
      } catch {}
      formData.set("q", value);
    }, { ...options, capture: true });
    page.addEventListener("submit", (event) => {
      if (event.target.id !== "wm-record" || event.submitter?.getAttribute("aria-pressed") !== "true") return;
      const record = document.getElementById("wm-selected-record");
      if (!record) return;
      event.preventDefault();
      record.scrollTop = 0;
      record.focus({ preventScroll: true });
      record.scrollIntoView({ block: record.clientHeight > innerHeight ? "start" : "nearest" });
    }, options);
    page.addEventListener("click", (event) => {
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

const CENTER: MapView = { x: 0, y: 0, zoom: 1 };
// The canvas of a 1440px window, so the first render there is already in place.
const FIRST_SIZE = { width: 984, height: 644 };
// A record leaving the dial is no longer a tap or keyboard destination.
const canChooseNode = (node: Element) =>
  node.getAttribute("visibility") !== "hidden" && Number(node.getAttribute("opacity") ?? 1) >= 0.5;

// Search inputs strip line breaks. Preserve word boundaries in shared queries
// and don't mistake that presentation change for an edit during hydration.
const fieldQuery = (q: string) => q.replace(/[\r\n]+/g, " ");

// At fit scale on a narrow screen a touch scrolls the document instead of
// panning. Don't leave a previously panned graph outside the new viewBox.
function fitToCanvas(view: MapView, size: { width: number; height: number }) {
  return compactMap(size) && view.zoom <= 1 && (view.x || view.y)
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

// Keep the quoted title and each location together when space permits.
// A soft wrap inside a long English name must not change copied text.
function continuationHeading(title: string) {
  return withWordBreaks(title).replace("：", "：\u200b").split("\u200b").map((part, i) => {
    const heading = part.match(/^(.+?)(『[A-Z]{4})([A-Z]{4,}』：)$/u);
    // The phrase pass otherwise binds all of ストーンヘンジ in a nowrap
    // unit and leaves its trailing middle dot on a line of its own.
    const joint = part.startsWith("ストーンヘンジ") ? "ストーン".length : part.indexOf("の") + 1;
    return (
      <span className="wm-era-phrase" key={i}>
        {heading ? (
          <>
            <span>{heading[1]}</span>
            <span className="wm-era-name">{heading[2]}<wbr />{heading[3]}</span>
          </>
        ) : joint ? (
          <>
            <span>{part.slice(0, joint)}</span>
            <span>{part.slice(joint)}</span>
          </>
        ) : part}
      </span>
    );
  });
}

function jumpToEra(eraId: string) {
  const target = document.getElementById(eraId);
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: "start", inline: "nearest" });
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

type LinkGroup = MapGroup & { links: { edge: MapEdge; other: MapNode }[] };

/** The picture a small disc needs. The forms have the archive's own 240px
 * chips; a 480px card file would weigh five times as much here. */
function discImage(node: MapNode) {
  const art = rowPortrait(node)?.src;
  if (!art) return undefined;
  return art.startsWith("/archive-media/thumbs/") ? { src: art } : recordImage(art, "row");
}

/** The first of a picture's files at least `width` pixels wide, or its widest. */
function fileOf(image: ReturnType<typeof discImage>, width = 0) {
  if (!image || !("srcSet" in image) || !image.srcSet) return { file: image?.src, width: Infinity };
  const steps = image.srcSet.split(",").map((step) => {
    const [file, w] = step.trim().split(" ");
    return { file, width: parseInt(w) || Infinity };
  });
  return steps.find((step) => step.width >= width) ?? steps[steps.length - 1];
}

/** An SVG image takes one file: the one the lists load for the same record. */
const discFile = (node: MapNode) => fileOf(discImage(node)).file;

/** The picture over the chosen record: its own, or the poster of the chapter an
 * event belongs to. An upright is never drawn past 2/3 of the file's own
 * pixels, a wide one never past 5/6. */
function recordPlate(node: MapNode) {
  const work = node.kind === "event" && sceneOf(node)?.work;
  const owner = work ? WORLD_MAP_NODES.find((n) => n.id === `chapter:${work}`) : node;
  const art = owner && rowPortrait(owner)?.src;
  if (!art) return undefined;
  const own = ARCHIVE_FILES[owner.id];
  const { file, width } = own ? { file: own, width: 960 } : fileOf(recordImage(art), 540);
  const wide = WIDE[owner.id];
  return {
    file,
    under: discFile(owner),
    wide,
    cap: width < Infinity ? `${Math.round(width / (wide ? 1.2 : 1.5))}px` : undefined,
  };
}

/** An era's name on two lines: 神話・/イサク, EP5/『来訪』, 本編/EP1–4. */
function eraName(label: string) {
  const [, first, rest] =
    label.match(/^(.+)(『.+)$/u) ?? label.match(/^(.+・)(.+)$/u) ?? label.match(/^(\S+ )(.+)$/u) ?? [];
  return rest ? (
    <>
      {first}
      <span>{rest}</span>
    </>
  ) : (
    label
  );
}

const hideImage = (event: SyntheticEvent<SVGImageElement>) => {
  event.currentTarget.style.display = "none";
};
/** The id of the pattern a person's face fills their disc from. */
const faceId = (id: string) => `wm-face-${id.replace(":", "-")}`;

/** A title whose work already stands over its group: 来訪 · 05 shows 05 and
 * keeps the rest for assistive technology. */
function GroupedTitle({ node }: { node: MapNode }) {
  const scene = sceneOf(node);
  if (!scene) return nameSeams(node.title);
  return (
    <>
      <span className="wm-unseen">{scene.title} · </span>
      {scene.no}
    </>
  );
}

/** Events stand work by work, people first with their faces and then by name;
 * every other shelf is one untitled run. */
type IndexRun = { key: string; title?: string; nodes: MapNode[] };
const worksOf = (kind: string, nodes: MapNode[]): IndexRun[] =>
  kind === "event"
    ? groupRecords(nodes)
    : kind === "person"
      ? [
          { key: "faces", nodes: nodes.filter((n) => FACES[n.id]) },
          { key: "names", nodes: nodes.filter((n) => !FACES[n.id]) },
        ].filter((run) => run.nodes.length)
      : [{ key: "all", nodes }];

/** The picture of the work an event belongs to. */
function WorkSigil({ node }: { node: MapNode }) {
  const work = sceneOf(node)?.work;
  const chapter = WORLD_MAP_NODES.find((n) => n.id === `chapter:${work}`);
  return chapter ? <IndexSigil node={chapter} /> : null;
}

/** A record's small round picture, `size` pixels across: a person's face, or the
 * upper part of any other picture. */
function IndexSigil({ node, size = 40 }: { node: MapNode; size?: number }) {
  const art = discImage(node);
  const [left, top, side] = FACES[node.id] ?? [0, 0, 0];
  const face = side && {
    sizes: `${Math.round((size * 90) / side)}px`,
    style: { width: `${1e4 / side}%`, left: `${(-100 * left) / side}%`, top: `${(-100 * top) / side}%` },
  };
  return (
    <i
      className="wm-index-sigil"
      data-kind={node.kind}
      data-bare={art ? undefined : ""}
      aria-hidden="true"
    >
      {art ? (
        <img
          {...art}
          {...face}
          data-face={side ? "" : undefined}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
        />
      ) : null}
    </i>
  );
}

const KIND_LIGHT: Record<MapKind, string> = {
  person: "#7ae8ff",
  organization: "#f0c488",
  form: "#c6b2ff",
  event: "#8ec5ff",
  chapter: "#e6cfa4",
};

/** A ring round the hub, open at its foot where the name stands. */
function openRing(r: number, foot: number) {
  const x = Math.sqrt(r ** 2 - foot ** 2).toFixed(2);
  return `M-${x} ${foot}A${r} ${r} 0 1 1 ${x} ${foot}`;
}

function hexPoints(radius: number): string {
  return Array.from({ length: 6 }, (_, idx) => {
    const angle = (idx * Math.PI) / 3 - Math.PI / 6;
    return `${(Math.cos(angle) * radius).toFixed(2)},${(Math.sin(angle) * radius).toFixed(2)}`;
  }).join(" ");
}

/** The kind's own mark, for a record without a picture. */
function renderNodeGlyph(kind: MapKind, radius: number) {
  const s = Number((radius * 0.44).toFixed(2));
  const mark =
    kind === "person" ? (
      <circle className="wm-node-pip" r={s * 0.62} />
    ) : kind === "organization" ? (
      <polygon className="wm-node-plate" points={hexPoints(s)} />
    ) : kind === "form" ? (
      <polygon className="wm-node-plate" points={`0,${-s} ${s},0 0,${s} ${-s},0`} />
    ) : kind === "chapter" ? (
      <rect
        className="wm-node-plate"
        x={-s * 0.76}
        y={-s * 0.9}
        width={s * 1.52}
        height={s * 1.8}
        rx="1.5"
      />
    ) : (
      <path className="wm-node-tick" d={`M0 ${-s}V${s}M${-s} 0H${s}`} />
    );
  return (
    <g className="wm-node-glyph" aria-hidden="true">
      {mark}
    </g>
  );
}

/** A record's connections among the matches: group by group, in the archive's
 * order inside each, even when a search ranks its results differently. */
function groupsAround(neighbors: ReadonlySet<string>, matches: readonly MapNode[]) {
  const ids = new Set(matches.map((item) => item.id));
  return groupRecords(
    WORLD_MAP_NODES.filter((item) => neighbors.has(item.id) && ids.has(item.id)),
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
  const groups = useMemo(() => groupsAround(neighbors, results), [neighbors, results]);
  const neighborhood = useMemo(() => groups.flatMap((group) => group.nodes), [groups]);
  // A kind empties places in the dial's row of groups and closes none of them.
  const places = useMemo(
    () => (kind === "all" ? groups : groupsAround(neighbors, queryMatches)),
    [kind, groups, neighbors, queryMatches],
  );
  const placed = places.reduce((sum, group) => sum + group.nodes.length, 0);
  const [camera, setCamera] = useState({ node: selected.id, view: CENTER });
  const view = camera.node === selected.id ? camera.view : CENTER;
  const [size, setSize] = useState(FIRST_SIZE);
  const [low, setLow] = useState(false);
  const compact = compactMap(size);
  const early = size === FIRST_SIZE;
  // `page` is how far the phone's dial is turned: the first record on it.
  const [shelf, setShelf] = useState({ node: selected.id, q, kind, page: 0 });
  const slots = dialSlots(size);
  const lastPage = Math.max(0, neighborhood.length - slots);
  const page =
    shelf.node === selected.id && shelf.q === q && shelf.kind === kind
      ? Math.min(shelf.page, lastPage)
      : 0;

  // Snapshot the rendered graph, never the transient transform of a drag.
  const graph = useRef({ node: selected.id, q, kind, page, view, size, recordOrigin });
  useLayoutEffect(() => {
    // Reset a new selection's page after it commits. Dropping the old page
    // earlier unmounts its focused node before React can move it to the centre.
    if (shelf.page > 0 && graph.current.node !== selected.id && shelf.node !== selected.id)
      setShelf({ node: selected.id, q, kind, page: 0 });
    // A record opens at its beginning, also when the last one was read to its end.
    if (graph.current.node !== selected.id && detail.current) detail.current.scrollTop = 0;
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
          const height = Math.round(box.height);
          const resized = size.width !== width || size.height !== height;
          setCamera({ node, view: resized ? fitToCanvas(view, { width, height }) : view });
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
      if (!width || !height) return;
      if (last !== FIRST_SIZE && last.width === width && last.height === height) return;
      // A flight under way is aimed at the old size's places.
      landMap(svg);
      const fit = fitToCanvas(view, { width, height });
      if (fit !== view) setCamera({ node, view: fit });
      const active = document.activeElement;
      if (active && svg.parentElement?.contains(active) && active.matches(":focus-visible")) {
        graphFocus.current = active;
        // Keep the same keyed SVG node mounted when its ring becomes pages.
        if (!compactMap(last) && compactMap({ width, height }) && svg.contains(active)) {
          const index = [...svg.querySelectorAll(".wm-node")].indexOf(active) - 1;
          const step = dialSlots({ width, height });
          if (index >= 0) setShelf({ node, q, kind, page: index - (index % step) });
        }
      }
      setSize({ width, height });
      setLow(window.matchMedia("(min-width: 501px) and (max-height: 500px)").matches);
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
  // At fit scale a finger scrolls the page past the graph, in both layouts.
  const pageScroll = view.zoom <= 1;
  const layout = useMemo(
    () => layoutWorldMap([selected, ...neighborhood], size, page),
    [neighborhood, page, selected, size],
  );
  const { origin, dial } = layout;

  // While the dial turns every neighbour is mounted and moved directly; at
  // rest only the records on it are. `to` is missing while a finger holds it.
  const dialKey = [selected.id, kind, q, size.width, size.height].join("|");
  const [turn, setTurn] = useState<{ key: string; to?: number } | null>(null);
  const turning = turn?.key === dialKey && dial && pageScroll ? turn : null;
  const dialAt = useRef(0);
  const dialParts = useRef<{ node: Element; edge: Element; text: Element | null; lines: number }[]>(
    [],
  );
  const points = useMemo(
    () => (turning ? layout.points : layout.points.filter((p) => p.opacity > 0)),
    [layout, turning],
  );
  const pointById = useMemo(() => new Map(points.map((p) => [p.id, p])), [points]);
  const paintDial = useCallback(
    (at: number) => {
      dialAt.current = at;
      if (!dial) return;
      dialParts.current.forEach(({ node, edge, text, lines }, index) => {
        const place = dialPlace(dial, index, at);
        const visibility = place.opacity ? "visible" : "hidden";
        node.setAttribute("visibility", visibility);
        edge.setAttribute("visibility", visibility);
        if (!place.opacity) return;
        node.setAttribute("transform", `translate(${place.x} ${place.y})`);
        node.setAttribute("opacity", String(place.opacity));
        edge.setAttribute("d", dialSpoke(place.x, place.y));
        edge.setAttribute("opacity", String(place.opacity));
        text?.setAttribute("y", String(dialLabelY(dial.r, lines, place.above)));
        text?.setAttribute("opacity", String(place.words));
      });
    },
    [dial],
  );
  const settleDial = useCallback((to: number) => {
    if (svgRef.current?.contains(document.activeElement)) graphFocus.current = document.activeElement;
    setShelf({ node: selected.id, q, kind, page: to });
    setTurn(null);
  }, [kind, q, selected.id]);
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!turning || !svg) return;
    const edges = svg.querySelectorAll(".wm-edge");
    dialParts.current = Array.from(svg.querySelectorAll(".wm-node:not(.is-selected)"), (node, i) => {
      const text = node.querySelector("text");
      return { node, edge: edges[i], text, lines: text?.childElementCount ?? 1 };
    });
    paintDial(dialAt.current);
    const { to } = turning;
    if (to === undefined) return;
    const rest = () => settleDial(to);
    if (stillMap()) rest();
    else return turnDial(dialAt.current, to, paintDial, rest);
  }, [paintDial, settleDial, turning]);
  useLayoutEffect(() => {
    // React only writes what changed since its own last render. After a turn,
    // finished or not, put every record exactly where this render has it.
    if (turning || !dialParts.current.length) return;
    dialParts.current = [];
    const nodes = svgRef.current?.querySelectorAll(".wm-node");
    const edges = svgRef.current?.querySelectorAll(".wm-edge");
    points.forEach((p, i) => {
      const text = nodes?.[i]?.querySelector("text");
      nodes?.[i]?.setAttribute("transform", `translate(${p.x} ${p.y})`);
      text?.setAttribute("y", String(p.label.y));
      if (i) edges?.[i - 1]?.setAttribute("d", p.edge);
      for (const part of [nodes?.[i], text, i ? edges?.[i - 1] : undefined]) {
        part?.removeAttribute("opacity");
        part?.removeAttribute("visibility");
      }
    });
  }, [points, turning]);
  const spin = useRef<{
    pointerId: number;
    x: number;
    from: number;
    moved: boolean;
    runX: number;
    runTime: number;
    last: number;
    time: number;
    speed: number;
  } | null>(null);
  const suppressClick = useRef(false);
  // A turn belongs to one neighbourhood at one size.
  useEffect(
    () => () => {
      spin.current = null;
      setTurn(null);
    },
    [dialKey],
  );

  // The neighbours' pictures wait until the graph is in view and the page has
  // settled; until then their discs wear the kinds' marks, as they do before
  // hydration.
  const [pictured, setPictured] = useState(false);
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || pictured) return;
    let timer = 0;
    const seen = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      seen.disconnect();
      timer = window.setTimeout(() => setPictured(true), 250);
    });
    seen.observe(svg);
    return () => {
      seen.disconnect();
      window.clearTimeout(timer);
    };
  }, [isMap, pictured]);

  // One change of centre, played once over the committed graph.
  const scene = useRef<MapScene | null>(null);
  useLayoutEffect(() => {
    const before = scene.current;
    const now = { centre: selected.id, view, layout };
    scene.current = isMap && svgRef.current ? now : null;
    if (before && svgRef.current && before.centre !== selected.id)
      flyToCentre(svgRef.current, before, now);
  }, [isMap, layout, selected.id, view]);

  const drag = useRef<{
    pointerId: number;
    start: DOMPoint;
    pending: { x: number; y: number } | null;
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

  // The viewBox uses rounded measurements. Allow for the half pixel lost at
  // either dimension so the transparent tap target is at least 44 CSS px.
  const hitUnit = Math.min((size.width - 0.5) / size.width, (size.height - 0.5) / size.height);
  const hitRadius = (base: number) => Math.max(base, 22 / (hitUnit * view.zoom));
  const nearestNodeId = (
    event: MouseEvent<SVGGElement>,
    own: string,
  ) => {
    // Only the dial's round targets can overlap. A desktop row is its own
    // record's from end to end, however close another row's disc may be.
    if (event.detail === 0 || !(event.target as Element).matches("circle.wm-node-hit"))
      return canChooseNode(event.currentTarget) ? own : null;
    let best = own;
    let bestDistance = Infinity;
    landMap(svgRef.current);
    for (const node of svgRef.current?.querySelectorAll<SVGGElement>(".wm-node") ?? []) {
      if (!canChooseNode(node)) continue;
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
  // The graph's own groups and order, whatever the filters leave on the graph.
  // Groups of one kind and one relation share the line that says so.
  const linkRuns: { relation?: string; kind: MapKind; groups: LinkGroup[] }[] = [];
  for (const group of groupRecords(WORLD_MAP_NODES.filter((n) => neighbors.has(n.id)))) {
    const links = group.nodes.flatMap((other) =>
      connections
        .filter((edge) => edge.from === other.id || edge.to === other.id)
        .map((edge) => ({ edge, other })),
    );
    const relation = links.every(({ edge }) => edge.label === links[0].edge.label)
      ? links[0].edge.label
      : undefined;
    const run = linkRuns.at(-1);
    if (run && relation && run.relation === relation && run.kind === group.kind)
      run.groups.push({ ...group, links });
    else linkRuns.push({ relation, kind: group.kind, groups: [{ ...group, links }] });
  }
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
    const to = Math.max(0, Math.min(lastPage, next));
    if (!turning && to === page) return;
    if (!turning) dialAt.current = page;
    setTurn({ key: dialKey, to });
    setCamera({ node: selected.id, view: CENTER });
  };
  const moveDial = (x: number, now: number, svg?: SVGSVGElement) => {
    const held = spin.current;
    if (!held || !dial) return;
    const offset = dialDragOffset(held.x, x);
    if (!held.moved) {
      if (offset === undefined) return;
      held.moved = true;
      suppressClick.current = true;
      held.from = turning ? dialAt.current : page;
      // A final position delivered only on pointerup needs no capture.
      if (svg) {
        svg.setPointerCapture(held.pointerId);
        setTurn({ key: dialKey });
      }
    }
    sampleDialDrag(held, x, now);
    const at = held.from + (offset ?? 0);
    const end = dialEnd(dial);
    // Past either end the dial gives a little, then holds.
    paintDial(at < 0 ? at / 4 : at > end ? end + (at - end) / 4 : at);
  };
  const releaseDial = (now?: number) => {
    const held = spin.current;
    spin.current = null;
    if (!held?.moved || !dial) return;
    const svg = svgRef.current;
    if (svg?.hasPointerCapture(held.pointerId)) svg.releasePointerCapture(held.pointerId);
    // A flick carries on for a moment in its own direction.
    const carry = now !== undefined && now - held.time < 90 ? held.speed * 170 : 0;
    const to = Math.max(0, Math.min(dialEnd(dial), Math.round(dialAt.current + carry)));
    setTurn({ key: dialKey, to });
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
      setCamera({ node: selected.id, view: fitToCanvas({ ...view, zoom: next }, size) });
  };
  const revealNode = (target: SVGGElement) => {
    cancelPan();
    const svg = svgRef.current;
    landMap(svg);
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
  const moveNodeFocus = (index: number, step = 1) => {
    const list = svgRef.current?.querySelectorAll<SVGGElement>(".wm-node");
    if (!list?.length) return;
    // A keyboard step supersedes the automatic turn. Focus a record on the
    // destination page, not a departing node that React is about to remove.
    if (turning?.to !== undefined) {
      paintDial(turning.to);
      settleDial(turning.to);
    }
    for (let count = 0; count < list.length; count++, index += step) {
      const target = list[(index + list.length) % list.length];
      if (!canChooseNode(target)) continue;
      if (target === document.activeElement) revealNode(target);
      else target.focus({ preventScroll: true });
      return;
    }
  };
  // A record's own spoke answers when its row does.
  const lightEdge = (node: SVGGElement, on: boolean) =>
    svgRef.current
      ?.querySelector(`.wm-edge[data-edge="${CSS.escape(node.dataset.nodeId ?? "")}"]`)
      ?.classList.toggle("is-lit", on);
  const light = KIND_LIGHT[selected.kind];
  const hub = layout.points[0];
  const plate = recordPlate(selected);
  const hubFile = isMap && discFile(selected);
  if (hubFile) preload(hubFile, { as: "image", fetchPriority: "high" });
  const spokeReach = layout.orbit?.rx ?? size.width * 0.4;
  const isFiltering = Boolean(q.trim()) || kind !== "all";
  // A search shows what it found over the graph.
  const found = isMap && Boolean(q.trim());
  const visibleEras = useMemo(
    () => (isTimeline ? filterMapTimelineEras(q, kind, results) : []),
    [isTimeline, q, kind, results],
  );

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
        {(found || isList) && (
          <a href="#wm-selected-record" onClick={prepareRecordJump}>
            選択中の資料へ ↓
          </a>
        )}
      </div>
      {indexGroups.map((shelf) => (
        <div className="wm-index-group" data-kind={shelf.kind} key={shelf.kind || "ranked"}>
          {shelf.kind && (
            <h3 className="wm-index-group-head">
              {MAP_KINDS[shelf.kind]}
              <span>{shelf.nodes.length}</span>
            </h3>
          )}
          {/* A work's events stand under its own name and picture: each is a
              key with its number. */}
          {worksOf(shelf.kind, shelf.nodes).map((group) => (
            <div className="wm-index-work" data-run={group.key} key={group.key}>
              {group.title && (
                <h4 className="wm-index-work-head">
                  <WorkSigil node={group.nodes[0]} />
                  {withWordBreaks(group.title)}
                </h4>
              )}
              <div className="wm-index-grid">
                {group.nodes.map((n) => (
                  <button
                    key={n.id}
                    {...recordButton}
                    value={n.id}
                    data-kind={n.kind}
                    data-scene={group.title ? "" : undefined}
                    aria-pressed={n.id === selected.id}
                  >
                    {!group.title && (
                      <IndexSigil node={n} size={group.key === "faces" ? 96 : undefined} />
                    )}
                    <small>{MAP_KINDS[n.kind]}</small>
                    {/* Names break at their own seams (仮面ライダー／サイファー), not
                        wherever the column ends. Zero-width seams only: the title's
                        own spaces and spelling render as stored. */}
                    <span>{shelf.kind ? <GroupedTitle node={n} /> : withWordBreaks(n.title)}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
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
        <h2 id="wm-timeline-title" tabIndex={-1}>
          正史時系列アーカイブ
        </h2>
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
              const showPeriodAndKicker = !["main", "arrival", "continuation"].includes(era.accent);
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
                    {era !== visibleEras[0] && (
                      <a className="wm-timeline-up" href="#wm-timeline-title">
                        <span aria-hidden="true">↑</span> 時代一覧へ
                      </a>
                    )}
                    {/* Owner (2026-10-23): 不要なセカンダリラベルを削除（レイアウトで説明） */}
                    {showPeriodAndKicker && (
                      <>
                        <span className="wm-timeline-period">{era.period}</span>
                        <span className="wm-timeline-kicker">{era.kicker}</span>
                      </>
                    )}
                  </div>
                  <h3 aria-label={era.accent === "continuation" ? era.title : undefined}>
                    {era.accent === "continuation"
                      ? continuationHeading(era.title)
                      : withWordBreaks(era.title)}
                  </h3>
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
  // Over the dial they turn, away from the kinds under it. On a phone on its
  // side they stay under it: over it they would push the graph off the first
  // screen. An upright phone is as low while its keyboard is open: nothing moves.
  const groupRow = (compact || early) && (
    <div
      className="wm-neighbor-pages wm-neighbor-groups"
      role="group"
      aria-label="直接の接続"
      data-early={early ? "" : undefined}
      data-out={lastPage > 0 && groups.length > 1 ? undefined : ""}
    >
      {places.length > 1 &&
        placed > slots &&
        places.map((group) => {
          const first = neighborhood.indexOf(group.nodes[0]);
          return (
            <button
              key={group.key}
              type="button"
              data-kind={group.kind}
              data-out={first < 0 ? "" : undefined}
              aria-pressed={
                first >= 0 && first < page + slots && first + group.nodes.length > page
              }
              onClick={() => changePage(first)}
            >
              <i aria-hidden="true" />
              {group.title}
            </button>
          );
        })}
    </div>
  );
  // The kinds are the graph's own legend: they stand at its foot, and over the
  // two lists.
  const filters = (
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
  );
  const eras = (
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
          <small>{preset.order}</small> <span>{eraName(preset.label)}</span>
        </button>
      ))}
    </nav>
  );

  return (
    <>
      <SideMenuLayer open={menuOpen} onOpenChange={setMenuOpen} />
      <main id="world-map-main" className="world wm-page">
        <PlateSheet />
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
        <div className="wm-tools">
          {/* Only the h1 names the page. */}
          <div className="wm-title">
            <h1 id="world-map-title" tabIndex={-1} data-skip-native-target="">
              世界関係図
            </h1>
            <span>記録の、その先へ。</span>
          </div>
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
        </div>
        <div className="wm-workspace" data-view={mode}>
          {/* The eras stay mounted from view to view: Back returns to the button
              that was pressed. */}
          {eras}
          {!isMap && filters}
          {found && directory}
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
              {!low && groupRow}
              <svg
                ref={svgRef}
                viewBox={`${-size.width / 2 - origin.x} ${-size.height / 2 - origin.y} ${size.width} ${size.height}`}
                data-page-scroll={pageScroll}
                data-turning={turning ? "" : undefined}
                role="group"
                aria-label="選択した項目の直接の接続。下の一覧でも同じ項目を選択できます。"
                onClickCapture={(e) => {
                  // A completed pan or dial turn must not select a record.
                  if (!suppressClick.current || e.detail === 0) return;
                  suppressClick.current = false;
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onPointerDown={(e) => {
                  if (!e.isPrimary || e.button !== 0 || drag.current) return;
                  suppressClick.current = false;
                  if (pageScroll && dial && dialEnd(dial)) {
                    spin.current = {
                      pointerId: e.pointerId,
                      x: e.clientX,
                      from: 0,
                      moved: false,
                      runX: e.clientX,
                      runTime: e.timeStamp,
                      last: e.clientX,
                      time: e.timeStamp,
                      speed: 0,
                    };
                    return;
                  }
                  if (e.pointerType === "touch" && pageScroll) return;
                  // In a magnified graph a finger or pen can pan from a record.
                  // Wait for movement before taking capture away from a tap.
                  const directPan =
                    !pageScroll && (e.pointerType === "touch" || e.pointerType === "pen");
                  if (!directPan && (e.target as Element).closest("[data-node]")) return;
                  const matrix = e.currentTarget.getScreenCTM();
                  if (!matrix) return;
                  const inverse = matrix.inverse();
                  const start = new DOMPoint(e.clientX, e.clientY).matrixTransform(inverse);
                  if (!Number.isFinite(start.x + start.y)) return;
                  if (!directPan) e.currentTarget.setPointerCapture(e.pointerId);
                  drag.current = {
                    pointerId: e.pointerId,
                    start,
                    pending: directPan ? { x: e.clientX, y: e.clientY } : null,
                    origin: view,
                    next: view,
                    inverse,
                  };
                }}
                onPointerMove={(e) => {
                  const held = spin.current;
                  if (held?.pointerId === e.pointerId && dial)
                    return moveDial(e.clientX, e.timeStamp, e.currentTarget);
                  const active = drag.current;
                  if (!active || active.pointerId !== e.pointerId) return;
                  if (active.pending) {
                    const { x, y } = active.pending;
                    if (Math.hypot(e.clientX - x, e.clientY - y) < 8) return;
                    active.pending = null;
                    suppressClick.current = true;
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }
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
                  if (spin.current?.pointerId === e.pointerId) {
                    moveDial(e.clientX, e.timeStamp);
                    return releaseDial(e.timeStamp);
                  }
                  const active = drag.current;
                  if (active?.pointerId !== e.pointerId) return;
                  drag.current = null;
                  if (!active.pending) setCamera({ node: selected.id, view: active.next });
                }}
                onPointerCancel={(e) => {
                  if (spin.current?.pointerId === e.pointerId) return releaseDial();
                  if (drag.current?.pointerId !== e.pointerId) return;
                  drag.current = null;
                  plot.current?.setAttribute("transform", viewTransform);
                }}
                onLostPointerCapture={(e) => {
                  // A finger's first target holds it until the dial takes over.
                  if (e.target !== e.currentTarget) return;
                  if (spin.current?.pointerId === e.pointerId) return releaseDial();
                  if (drag.current?.pointerId !== e.pointerId) return;
                  drag.current = null;
                  plot.current?.setAttribute("transform", viewTransform);
                }}
              >
                <defs>
                  <clipPath id="wm-portrait" clipPathUnits="objectBoundingBox">
                    <circle cx=".5" cy=".5" r=".5" />
                  </clipPath>
                  {/* A person's disc shows the face, not the whole figure. The
                      hub's larger file lies over the one already on the page.
                      A browser takes a pattern's own units for the picture's
                      size: only the hub's stand for a large one. */}
                  {points.map((p, i) => {
                    const face = FACES[p.id];
                    if (!face || (i > 0 && !pictured)) return null;
                    const [left, top, side, height] = face.map((v) => (i ? +(v / 10).toFixed(2) : v));
                    const files = new Set([discFile(p), i ? undefined : plate?.file]);
                    return (
                      <pattern
                        key={p.id}
                        id={faceId(p.id)}
                        width="1"
                        height="1"
                        viewBox={`${left} ${top} ${side} ${side}`}
                      >
                        {[...files].map(
                          (file) =>
                            file && (
                              <image
                                key={file}
                                href={file}
                                width={i ? 10 : 100}
                                height={height}
                                preserveAspectRatio="none"
                                onError={hideImage}
                              />
                            ),
                        )}
                      </pattern>
                    );
                  })}
                  {/* Each spoke starts in the hub's light and ends in its kind's. */}
                  {(Object.entries(KIND_LIGHT) as [MapKind, string][]).map(([k, colour]) => (
                    <radialGradient
                      key={k}
                      id={`wm-spoke-${k}`}
                      gradientUnits="userSpaceOnUse"
                      cx="0"
                      cy="0"
                      r={spokeReach}
                    >
                      <stop offset={hub.r / spokeReach} stopColor={light} stopOpacity=".95" />
                      <stop offset="100%" stopColor={colour} stopOpacity=".62" />
                    </radialGradient>
                  ))}
                </defs>
                <g ref={plot} transform={viewTransform}>
                  <g className="wm-astrolabe" aria-hidden="true">
                    <circle r={hub.r + 5} className="wm-hub-ring" />
                    <path d={openRing(hub.r + 16, hub.r + 9)} className="wm-rangefinder-ring" />
                    {layout.orbit && (
                      <ellipse {...layout.orbit} className="wm-orbit" />
                    )}
                  </g>

                  {!turning && (
                    <g className="wm-constellation wm-late" aria-hidden="true">
                      {crossEdges.map((edge) => {
                        const a = pointById.get(edge.from);
                        const b = pointById.get(edge.to);
                        if (!a || !b) return null;
                        return (
                          <path
                            key={`cross-${edge.from}-${edge.to}`}
                            d={`M${a.x} ${a.y}C${a.x * 0.45} ${a.y * 0.8} ${b.x * 0.45} ${b.y * 0.8} ${b.x} ${b.y}`}
                            className="wm-line is-secondary-edge"
                          />
                        );
                      })}
                    </g>
                  )}

                  <g className="wm-edges" aria-hidden="true">
                    {points.slice(1).map((p) => (
                      <path
                        key={p.id}
                        d={p.edge}
                        data-edge={p.id}
                        stroke={`url(#wm-spoke-${p.kind})`}
                        className={`wm-edge wm-kind-${p.kind}`}
                      />
                    ))}
                  </g>

                  <g className="wm-late" aria-hidden="true">
                    {layout.arcs.map((arc) => (
                      <path key={arc.key} d={arc.d} className={`wm-arc wm-kind-${arc.kind}`} />
                    ))}
                    {layout.titles.map((title) => (
                      <g
                        key={title.key}
                        className={`wm-group-title wm-kind-${title.kind}`}
                        transform={`translate(${title.x} ${title.y})`}
                      >
                        <circle r="3.5" />
                        <text
                          x={title.inset ?? (title.anchor === "start" ? points[1].r + 8 : -points[1].r - 8)}
                          y={layout.font * 0.36}
                          textAnchor={title.anchor}
                          style={{ fontSize: `${layout.font}px` }}
                        >
                          {title.text}
                        </text>
                      </g>
                    ))}
                  </g>

                  {points.map((p, i) => {
                    const { label } = p;
                    const shown = i === 0 || pictured;
                    const face = shown && FACES[p.id];
                    const art = shown && !face ? discFile(p) : undefined;
                    const row = !compact && i > 0;
                    const reach = p.r + 8 + label.width;
                    return (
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
                        onPointerEnter={(e) => lightEdge(e.currentTarget, true)}
                        onPointerLeave={(e) => lightEdge(e.currentTarget, false)}
                        onBlur={(e) => lightEdge(e.currentTarget, false)}
                        onFocus={(e) => {
                          if (!e.currentTarget.matches(":focus-visible")) return;
                          lightEdge(e.currentTarget, true);
                          revealNode(e.currentTarget);
                        }}
                        onClick={(e) => {
                          const id = nearestNodeId(e, p.id);
                          if (id !== null) choose(id);
                        }}
                        onKeyDown={(e) => {
                          if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey)
                            return;
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            if (canChooseNode(e.currentTarget)) choose(p.id);
                            else moveNodeFocus(0);
                          } else if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                            e.preventDefault();
                            moveNodeFocus(i + 1);
                          } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                            e.preventDefault();
                            moveNodeFocus(i - 1, -1);
                          } else if (e.key === "Home") {
                            e.preventDefault();
                            moveNodeFocus(0);
                          } else if (e.key === "End") {
                            e.preventDefault();
                            moveNodeFocus(points.length - 1, -1);
                          }
                        }}
                      >
                        {row ? (
                          <rect
                            className="wm-node-hit"
                            x={p.cell?.left ?? (p.side > 0 ? -p.r - 8 : -reach - 6)}
                            y={-p.row / 2}
                            width={p.cell?.width ?? reach + p.r + 14}
                            height={p.row}
                          />
                        ) : (
                          <circle className="wm-node-hit" r={hitRadius(p.r)} />
                        )}
                        <circle className="wm-node-disc" r={p.r} />
                        {!p.no && renderNodeGlyph(p.kind, p.r)}
                        {face && (
                          <circle
                            className="wm-node-art"
                            aria-hidden="true"
                            pointerEvents="none"
                            r={p.r - 1.5}
                            fill={`url(#${faceId(p.id)})`}
                          />
                        )}
                        {art && (
                          <image
                            key={art}
                            className="wm-node-art"
                            aria-hidden="true"
                            pointerEvents="none"
                            href={art}
                            x={1.5 - p.r}
                            y={1.5 - p.r}
                            width={p.r * 2 - 3}
                            height={p.r * 2 - 3}
                            preserveAspectRatio="xMidYMin slice"
                            clipPath="url(#wm-portrait)"
                            onError={hideImage}
                          />
                        )}
                        {label.lines.length > 0 && <text
                          className="wm-node-label"
                          y={label.y}
                          textAnchor={label.anchor}
                          style={{ fontSize: `${i ? layout.font : layout.hubFont}px` }}
                        >
                          {label.lines.map((line, index) => (
                            <tspan key={index} x={label.x} dy={index === 0 ? 0 : label.leading}>
                              {line}
                            </tspan>
                          ))}
                        </text>}
                        {p.no && (
                          <text
                            className="wm-node-no"
                            y={p.r < 22 ? 4.2 : p.r * 0.19}
                            textAnchor="middle"
                            style={{ fontSize: `${Math.max(12, p.r * 0.54)}px` }}
                          >
                            {p.no}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </g>
              </svg>
              {(compact || early) && lastPage > 0 && (
                <div
                  className="wm-neighbor-pages"
                  role="group"
                  aria-label="図に表示する接続"
                  data-early={early ? "" : undefined}
                  data-turning={turning ? "" : undefined}
                >
                  <button
                    type="button"
                    aria-label="前の接続"
                    aria-disabled={page === 0}
                    onClick={() => changePage((turning?.to ?? page) - slots)}
                  >
                    ‹
                  </button>
                  <span role="status">
                    接続 {page + 1}–{page + slots} / {neighborhood.length}
                  </span>
                  <button
                    type="button"
                    aria-label="次の接続"
                    aria-disabled={page === lastPage}
                    onClick={() => changePage((turning?.to ?? page) + slots)}
                  >
                    ›
                  </button>
                </div>
              )}
              {low && groupRow}
              <div className="wm-map-toolbar">
                {filters}
                <a className="wm-detail-jump" href="#wm-selected-record" onClick={prepareRecordJump}>
                  選択中の資料と接続へ <span aria-hidden="true">↓</span>
                </a>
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
            {plate && (
              <div
                className="wm-plate pk-plate"
                key={`plate-${selected.id}`}
                aria-hidden="true"
                data-wide={plate.wide ? "" : undefined}
                style={
                  {
                    "--wm-wide": plate.wide,
                    "--wm-cap": plate.cap,
                    backgroundImage: `url("${plate.under}")`,
                  } as CSSProperties
                }
              >
                {/* Decoded with its frame: on a layer of its own it could stay unpainted in Chrome. */}
                <img src={plate.file} alt="" decoding="sync" draggable={false} />
              </div>
            )}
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
              <a className="wm-source pk-primary" href={selected.href}>
                <span>元の資料を読む</span>
                <b aria-hidden="true">↗</b>
              </a>
              {episodeDirectHref && (
                <a className="wm-source pk-text is-episode" href={episodeDirectHref}>
                  <span>この章の特設ページを開く</span>
                  <b aria-hidden="true">↗</b>
                </a>
              )}
              {worldMapLabHref(selected.id) && (
                <a className="wm-source pk-text is-lab" href={worldMapLabHref(selected.id)}>
                  <span>この形態を変身ラボで開く</span>
                  <b aria-hidden="true">↗</b>
                </a>
              )}
            </div>
            <div className="wm-connections">
              <h3>
                直接の接続 <span>{connections.length}</span>
              </h3>
              {linkRuns.map(({ relation, kind: runKind, groups: runGroups }) => (
                <div
                  className="wm-links"
                  key={runGroups[0].key}
                  data-kind={runKind}
                  data-scenes={runKind === "event" ? "" : undefined}
                >
                  {relation && (
                    <h4 className="wm-links-relation">
                      {relation} / {MAP_KINDS[runKind]}
                    </h4>
                  )}
                  {runGroups.map((group) => (
                    <div className="wm-link-group" key={group.key}>
                      {runKind === "event" && group.title !== selected.title && (
                        <h5>{group.title}</h5>
                      )}
                      <ul>
                        {group.links.map(({ edge, other }) => (
                          <li
                            key={`${edge.from}-${edge.to}`}
                            data-kind={other.kind}
                          >
                            <button {...recordButton} value={other.id}>
                              {runKind !== "event" && <IndexSigil node={other} />}
                              {/* Said once over the run when it holds for all of it. */}
                              <small className={relation ? "wm-unseen" : undefined}>
                                {edge.label} / {MAP_KINDS[other.kind]}
                              </small>
                              <span>
                                <span>
                                  <GroupedTitle node={other} />
                                </span>{" "}
                                <b aria-hidden="true">→</b>
                              </span>
                            </button>
                            <a href={edge.evidence} aria-label={`${other.title}との接続の出典`}>
                              出典 ↗
                            </a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              ))}
              {!connections.length && <p>公開記録から確定できる接続はありません。</p>}
            </div>
          </aside>
        </div>
        <p className="wm-lead">
          人物から形態へ。出来事から正史の流れへ。
          <br />
          ひとつの接続を選び、世界を辿る。
        </p>
        {isMap && !found && directory}
        <footer className="wm-footer">
          <p>
            接続は公開資料で確認できるもののみを掲載。登場記録は所属・敵対・因果関係を意味しません。
          </p>
          <GuardedLink to="/library" assets={[]} className="wm-door">
            資料室 ↗
          </GuardedLink>
        </footer>
      </main>
    </>
  );
}
