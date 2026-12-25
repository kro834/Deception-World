import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

function compileStageFile(name) {
  return ts.transpileModule(
    readFileSync(new URL(`../src/components/artwork-stage/${name}`, import.meta.url), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
    },
  ).outputText;
}
const code = compileStageFile("artwork-stage.tsx");
const projection = {};
runInNewContext(compileStageFile("poster-projection.ts"), { exports: projection });
const art = (id) => ({ id, src: `/${id}.webp`, width: 600, height: 900, alt: id });
function harness({ reduced = false, economy = false, media, image, variant = "home", alternateSrc } = {}) {
  const state = [],
    effects = [],
    timers = new Map(),
    listeners = new Set();
  let index = 0,
    dirty = false,
    sequence = 0,
    props = { artwork: { ...art("a"), alternateSrc, srcSet: image?.srcset }, variant, media },
    tree;
  const query = {
    matches: reduced,
    addEventListener: (_, fn) => listeners.add(fn),
    removeEventListener: (_, fn) => listeners.delete(fn),
  };
  const exports = {},
    jsx = (type, props) => ({ type, props });
  runInNewContext(code, {
    exports,
    document: { documentElement: { dataset: economy ? { worldEffects: "economy" } : {} } },
    window: {
      matchMedia: () => query,
      setTimeout: (fn, ms) => {
        const id = ++sequence;
        timers.set(id, { fn, ms });
        return id;
      },
      clearTimeout: (id) => timers.delete(id),
    },
    require: (name) => {
      if (name === "./poster-projection") return projection;
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
      assert.equal(name, "react", `Unregistered ArtworkStage import: ${name}`);
      return {
        useState(initial) {
          const at = index++;
          if (!(at in state)) state[at] = initial;
          return [
            state[at],
            (value) => {
              const next = typeof value === "function" ? value(state[at]) : value;
              if (next !== state[at]) {
                state[at] = next;
                dirty = true;
              }
            },
          ];
        },
        useRef(initial) {
          const at = index++;
          if (!(at in state)) state[at] = { current: initial };
          return state[at];
        },
        useEffect(fn, deps) {
          const at = index++;
          const previous = effects[at];
          if (!previous || deps.some((value, i) => value !== previous.deps[i]))
            effects[at] = { fn, deps, pending: true, cleanup: previous?.cleanup };
        },
      };
    },
  });
  const nodes = (node) =>
    !node || typeof node !== "object"
      ? []
      : [node, ...[node.props?.children].flat(Infinity).flatMap(nodes)];
  const dom = new Map();
  function render() {
    let attempts = 0;
    do {
      if (++attempts > 20) throw new Error("render did not settle");
      dirty = false;
      index = 0;
      tree = exports.ArtworkStage(props);
      if (dirty) continue;
      for (const node of nodes(tree))
        if (node.props?.ref) {
          const key = node.props.className + props.artwork.id;
          if (!dom.has(key))
            dom.set(key, { querySelector: () => image ?? { complete: false, naturalWidth: 0 } });
          node.props.ref.current = dom.get(key);
        }
      for (const effect of effects)
        if (effect?.pending) {
          effect.pending = false;
          effect.cleanup?.();
          effect.cleanup = effect.fn();
        }
    } while (dirty);
    return tree;
  }
  render();
  const capture = () => {
    const node = nodes(tree).find((node) => node.props?.onLoadCapture);
    const target = node?.props.ref.current;
    return {
      load: () => {
        node?.props.onLoadCapture({ currentTarget: target, target: image });
        render();
      },
      error: (image) => {
        node?.props.onErrorCapture({ currentTarget: target, target: image });
        render();
      },
    };
  };
  return {
    capture,
    load() {
      capture().load();
    },
    error() {
      capture().error();
    },
    waiting: () => tree.props["data-waiting"],
    failed: () => tree.props["data-failed"],
    alerts: () => nodes(tree).filter((node) => node.props?.role === "alert").length,
    render,
    updateMedia(media, mediaMoving) {
      props = { ...props, media, mediaMoving };
      return render();
    },
    select(id, sources = {}) {
      props = { ...props, artwork: { ...art(id), ...sources } };
      return render();
    },
    prints: () => nodes(tree).filter((node) => node.type === "img").map((node) => node.props),
    images: () =>
      nodes(tree)
        .filter((node) => node.type === "img")
        .map((node) => node.props.src),
    timers,
    finish() {
      const pending = [...timers.values()];
      timers.clear();
      pending.forEach(({ fn }) => fn());
      render();
    },
    reduce() {
      query.matches = true;
      listeners.forEach((fn) => fn());
      render();
    },
    dispose() {
      effects.forEach((effect) => effect?.cleanup?.());
    },
    listeners,
  };
}

test("slow loading retains the last visible artwork until successful load, then exits in 560ms", () => {
  const stage = harness();
  stage.load();
  stage.select("b");
  assert.deepEqual(stage.images(), ["/a.webp", "/b.webp"]);
  assert.equal(stage.waiting(), true);
  assert.equal(stage.timers.size, 0);
  stage.finish();
  assert.deepEqual(stage.images(), ["/a.webp", "/b.webp"]);
  stage.load();
  assert.equal(stage.waiting(), false);
  assert.equal([...stage.timers.values()][0].ms, 560);
  stage.finish();
  assert.deepEqual(stage.images(), ["/b.webp"]);
});
test("rapid pending selections retain the last loaded image and ignore stale load and error events", () => {
  const stage = harness();
  stage.load();
  stage.select("b");
  const stale = stage.capture();
  stage.select("c");
  assert.deepEqual(stage.images(), ["/a.webp", "/c.webp"]);
  stale.load();
  stale.error();
  assert.equal(stage.waiting(), true);
  assert.equal(stage.failed(), false);
  assert.equal(stage.timers.size, 0);
  stage.load();
  const timer = [...stage.timers.keys()][0];
  const staleCompletion = stage.timers.get(timer).fn;
  stage.select("d");
  staleCompletion();
  stage.render();
  assert.equal(stage.timers.has(timer), false);
  assert.deepEqual(stage.images(), ["/c.webp", "/d.webp"]);
  stage.load();
  stage.finish();
  assert.deepEqual(stage.images(), ["/d.webp"]);
  stage.dispose();
  assert.equal(stage.listeners.size, 0);
});
test("failed images keep the last visible artwork with an alert and never start an exit timer", () => {
  const stage = harness();
  stage.load();
  stage.select("b");
  stage.error();
  assert.equal(stage.alerts(), 1);
  assert.equal(stage.failed(), true);
  assert.deepEqual(stage.images(), ["/a.webp"]);
  stage.finish();
  assert.deepEqual(stage.images(), ["/a.webp"]);
  stage.select("c");
  stage.load();
  stage.finish();
  assert.deepEqual(stage.images(), ["/c.webp"]);
  assert.equal(stage.alerts(), 0);
});
test("a failed catalogue selection keeps only its own image and alert until it recovers", () => {
  const stage = harness({ variant: "gallery" });
  stage.load();
  stage.select("b", { retryInPlace: true });
  assert.deepEqual(stage.images(), ["/a.webp", "/b.webp"], "normal pending crossfade");
  const selection = stage.capture();
  selection.error();
  assert.equal(stage.alerts(), 1);
  assert.deepEqual(stage.images(), ["/b.webp"]);
  assert.equal(stage.timers.size, 0);
  selection.load();
  assert.equal(stage.alerts(), 0);
  assert.deepEqual(stage.images(), ["/b.webp"], "do not fade the old work back in");
  stage.select("c", { retryInPlace: true });
  const stale = stage.capture();
  stale.error();
  stage.select("d", { retryInPlace: true });
  assert.deepEqual(stage.images(), ["/d.webp"], "a later pending selection must not revive the old work");
  assert.equal(stage.timers.size, 0);
  stage.load();
  stale.error();
  stage.finish();
  assert.equal(stage.alerts(), 0);
  assert.deepEqual(stage.images(), ["/d.webp"]);
});

test("returning to a retired gallery print waits for its new request without a duplicate frame", () => {
  const stage = harness({ variant: "gallery" });
  stage.load();
  stage.select("b", { retryInPlace: true });
  stage.error();
  stage.select("a", { retryInPlace: true });
  assert.deepEqual(stage.images(), ["/a.webp"]);
  assert.equal(stage.timers.size, 0);
  stage.select("c", { retryInPlace: true });
  assert.deepEqual(stage.images(), ["/c.webp"]);
  stage.load();
  stage.select("d", { retryInPlace: true });
  assert.deepEqual(stage.images(), ["/c.webp", "/d.webp"]);
});

test("a recovering print survives both the initial broken-image check and error capture", () => {
  const image = {
    complete: true,
    currentSrc: "/failed.webp",
    naturalWidth: 0,
    dataset: { artworkFallback: "true" },
  };
  const stage = harness({ image });
  assert.equal(stage.alerts(), 0);
  stage.capture().error(image);
  assert.equal(stage.failed(), false);
  image.naturalWidth = 480;
  stage.load();
  assert.deepEqual(stage.images(), ["/a.webp"]);
  image.naturalWidth = 0;
  image.dataset = {};
  stage.capture().error(image);
  assert.equal(stage.alerts(), 1);
  assert.equal(harness({ image }).alerts(), 1);
});
test("gallery retries a fresh signature or a new selection, never an unchanged failure", () => {
  const stage = harness({ variant: "gallery" });
  stage.load();
  stage.select("post", { srcSet: "/post.webp?sig=1 480w" });
  stage.error();
  stage.select("post", { srcSet: "/post.webp?sig=1 480w" });
  assert.equal(stage.alerts(), 1);
  stage.select("post", { srcSet: "/post.webp?sig=2 480w" });
  assert.equal(stage.alerts(), 0);
  assert.deepEqual(stage.images(), ["/a.webp", "/post.webp"]);
  stage.error();
  const originalOnly = { src: "/post.webp?sig=3", srcSet: "/post.webp?sig=2 480w" };
  stage.select("post", originalOnly);
  assert.equal(stage.alerts(), 0);
  stage.error();
  stage.select("pending");
  stage.select("post", originalOnly);
  assert.equal(stage.failed(), false);
  stage.load();
  stage.finish();
  assert.deepEqual(stage.images(), ["/post.webp?sig=3"]);
});
test("a new gallery signature waits for its own load even during an earlier transition", () => {
  const stage = harness({ variant: "gallery" });
  const select = (sig) => stage.select("post", { srcSet: `/post.webp?sig=${sig} 480w` });
  stage.load();
  select(1);
  stage.load();
  const earlier = [...stage.timers.values()][0];
  assert.equal(earlier.ms, 560);
  select(2);
  stage.error();
  select(3);
  assert.equal(stage.waiting(), true);
  assert.equal(stage.timers.size, 0);
  earlier.fn();
  stage.finish();
  assert.deepEqual(stage.images(), ["/a.webp", "/post.webp"]);
  stage.load();
  assert.equal(stage.waiting(), false);
  assert.equal(stage.timers.size, 1);
  stage.finish();
  assert.deepEqual(stage.images(), ["/post.webp"]);
});
test("reduced motion preserves slow-loading fallback then swaps immediately without timers", () => {
  const stage = harness({ reduced: true });
  stage.load();
  stage.select("b");
  assert.deepEqual(stage.images(), ["/a.webp", "/b.webp"]);
  stage.load();
  assert.deepEqual(stage.images(), ["/b.webp"]);
  assert.equal(stage.timers.size, 0);
  const active = harness();
  active.load();
  active.select("b");
  active.load();
  active.reduce();
  assert.deepEqual(active.images(), ["/b.webp"]);
  assert.equal(active.timers.size, 0);
});
test("economy waits for load then exits briefly; unmount and caller-owned media cancel work", () => {
  const stage = harness({ economy: true });
  stage.load();
  stage.select("b");
  assert.equal(stage.timers.size, 0);
  stage.load();
  assert.equal([...stage.timers.values()][0].ms, 180);
  stage.dispose();
  assert.equal(stage.timers.size, 0);
  const custom = harness({ media: { type: "img", props: { src: "/owned.webp" } } });
  custom.select("b");
  assert.deepEqual(custom.images(), ["/owned.webp"]);
  assert.equal(custom.waiting(), false);
});

function featuredPrint() {
  const exports = {};
  let failed = [];
  const settled = [];
  const code = ts.transpileModule(
    readFileSync(
      new URL("../src/components/gallery/gallery-community-image.tsx", import.meta.url),
      "utf8",
    ),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
    },
  ).outputText;
  runInNewContext(code, {
    exports,
    URL,
    require(name) {
      if (name === "react/jsx-runtime")
        return { jsx: (type, props, key) => ({ type, ...props, key }) };
      assert.equal(name, "react");
      return {
        useState: () => [
          failed,
          (update) => {
            failed = update(failed);
          },
        ],
        useCallback: (fn) => fn,
      };
    },
  });
  return {
    settled,
    print(sig = 1) {
      return exports.GalleryCommunityImage({
        work: {
          full: "/original.png",
          communityVariants: [288, 900].map((width) => ({ width, url: `/${width}.webp?s=${sig}` })),
        },
        responsive: true,
        onSettled: (value) => settled.push(value),
      });
    },
  };
}

test("a featured post skips broken derivatives, including one already broken at mount", () => {
  const { print, settled } = featuredPrint();
  const image = {
    complete: true,
    naturalWidth: 0,
    baseURI: "https://local.invalid/",
    currentSrc: "https://local.invalid/900.webp?s=1",
  };
  const first = print();
  first.ref(image);
  first.onError({ currentTarget: image });
  const second = print();
  assert.notEqual(second.key, first.key);
  assert.equal(second.srcSet, "/288.webp?s=1 288w");
  assert.equal(second["data-artwork-fallback"], "true");
  assert.deepEqual(settled, []);
  second.onError({ currentTarget: { ...image, currentSrc: "https://local.invalid/288.webp?s=1" } });
  const original = print();
  assert.equal(original.src, "/original.png");
  assert.equal(original["data-artwork-fallback"], undefined);
  assert.deepEqual(settled, []);
  original.onError({
    currentTarget: { ...image, currentSrc: "https://local.invalid/original.png" },
  });
  assert.deepEqual(settled, [true]);
  const renewed = print(2);
  assert.match(renewed.srcSet, /900.webp\?s=2 900w/);
  assert.notEqual(renewed.key, first.key);
  renewed.onLoad({});
  assert.deepEqual(settled, [true, true]);
});

test("re-rendering the same poster with fresh JSX does not restart the exit timer", () => {
  const stage = harness({ media: { type: "img", props: { src: "/a.webp" } } });
  stage.select("b");
  const [timer] = stage.timers.keys();
  assert.equal(stage.timers.get(timer).ms, 560);
  for (let i = 0; i < 10; i++) {
    stage.updateMedia({ type: "img", props: { src: "/b.webp" } });
    assert.deepEqual([...stage.timers.keys()], [timer]);
  }
  stage.finish();
  assert.equal(stage.render().props["data-moving"], false);
  stage.dispose();
});

function catalogueImage(candidate, complete = false) {
  return {
    src: "https://example.test/a.webp",
    srcset: "/a-small.webp 480w, /a.webp 900w, /a-large.webp 1440w",
    sizes: "50vw",
    currentSrc: candidate ? "https://example.test/" + candidate : "",
    complete,
    dataset: {},
    naturalWidth: 0,
    removeAttribute(name) {
      this[name] = "";
      if (name === "srcset") this.complete = false;
    },
  };
}

test("the gallery keeps its own public print when a responsive candidate fails", () => {
  for (const [candidate, expected] of [
    ["a-large.webp", "https://example.test/a.webp"],
    ["a-small.webp", "https://example.test/a.webp"],
    ["a.webp", "/a-small.webp"],
  ]) {
    const image = catalogueImage(candidate);
    const stage = harness({ variant: "gallery", image, alternateSrc: "/a-small.webp" });
    stage.capture().error(image);
    assert.equal(image.srcset, "");
    assert.equal(image.sizes, "");
    assert.equal(image.src, expected);
    assert.equal(stage.alerts(), 0);
    image.naturalWidth = 480;
    image.complete = true;
    stage.load();
    assert.equal(stage.failed(), false);
    image.complete = false;
    stage.select("b");
    assert.equal(stage.waiting(), true);
    const [outgoing] = stage.prints();
    assert.equal(outgoing.srcSet, undefined, "the outgoing frame cannot request the failed candidate again");
    assert.equal(outgoing.src, expected, "the last visible print survives a slow replacement");
    stage.dispose();
  }
});

test("a failed parser print can recover once, while signed images keep their own handler", () => {
  const image = catalogueImage("a-large.webp", true);
  const stage = harness({ variant: "gallery", image, alternateSrc: "/a-small.webp" });
  assert.equal(stage.alerts(), 0, "a failure before hydration still selects a fallback");
  assert.equal(image.srcset, "");
  image.complete = true;
  image.currentSrc = image.src;
  stage.capture().error(image);
  assert.equal(stage.alerts(), 1, "no loop or repeated request after the fallback");
  const post = catalogueImage("a-large.webp");
  post.dataset.artworkFallback = "true";
  const signed = harness({ variant: "gallery", image: post });
  signed.capture().error(post);
  assert.notEqual(post.srcset, "");
  assert.equal(signed.alerts(), 0);
  signed.dispose();
  stage.dispose();
});

test("an unknown failed candidate can exhaust the regular and smaller prints only once each", () => {
  const unknown = catalogueImage("", true);
  const stage = harness({ variant: "gallery", image: unknown, alternateSrc: "/a-small.webp" });
  assert.equal(stage.alerts(), 0);
  assert.equal(unknown.srcset, "");
  assert.equal(unknown.src, "https://example.test/a.webp", "prefer the regular file when the candidate is unknown");
  stage.capture().error(unknown);
  assert.equal(stage.alerts(), 0);
  assert.equal(unknown.src, "/a-small.webp");
  stage.capture().error(unknown);
  assert.equal(stage.alerts(), 1);
  assert.equal(stage.failed(), true);
  stage.dispose();
});

test("the initial World draw has no outgoing frame, but a real poster turn still animates", () => {
  const media = { type: "img", props: { src: "/owned.webp" } };
  const stage = harness({ media });
  stage.updateMedia(media, false);
  assert.equal(stage.select("world-9").props["data-moving"], false);
  assert.equal(stage.timers.size, 0);
  stage.updateMedia(media, true);
  assert.equal(stage.select("world-10").props["data-moving"], true);
  assert.equal(stage.timers.size, 1);
});
