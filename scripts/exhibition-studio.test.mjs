import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import * as three from "three";
import { normalizeExhibitionSearch } from "../src/lib/gallery-route-search.ts";

const require = createRequire(import.meta.url);
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const compiled = (path) =>
  ts.transpileModule(read(path), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;

function load(path, dependencies = {}, globals = {}) {
  const context = vm.createContext({
    exports: {},
    console,
    AbortController,
    DOMException,
    Uint8Array,
    require: (name) =>
      Object.hasOwn(dependencies, name)
        ? dependencies[name]
        : name === "three"
          ? three
          : name === "@/lib/chunk-retry.js"
            ? { importWithRetry: (loadChunk) => loadChunk() }
            : require(name),
    ...globals,
  });
  vm.runInContext(compiled(path), context, { filename: path });
  return context.exports;
}

const geometry = load("src/lib/exhibition-studio-geometry.ts");
const near = (actual, expected, tolerance = 1e-6) =>
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} ≈ ${expected}`);
const imageSizes = [
  [1536, 1024],
  [1024, 1536],
  [900, 900],
  [4000, 500],
  [500, 4000],
];

test("Cycles production assets and reviewed scene match their generator and unchanged source bytes", () => {
  const hash = (path) =>
    createHash("sha256")
      .update(readFileSync(new URL(`../${path}`, import.meta.url)))
      .digest("hex");
  const runtime = JSON.parse(read("public/exhibition-studio/manifest.json"));
  const review = JSON.parse(read("design/exhibition-studio-v3/manifest.json"));
  assert.equal(runtime.generatorSha256, hash(runtime.generator));
  assert.equal(review.generatorSha256, hash(review.generator));
  assert.equal(runtime.engine, "CYCLES");
  assert.equal(runtime.sourceArtworkUnchanged, true);
  assert.equal(runtime.probe.artworkBakedIntoEnvironment, false);
  assert.ok(runtime.probe.excludedObjects.includes("Original_artwork_on_archival_print"));
  assert.ok(runtime.probe.maximumLinearRadiance > 1);
  assert.equal(runtime.probe.sha256, hash(`public/exhibition-studio/${runtime.probe.file}`));
  for (const [name, asset] of Object.entries(runtime.maps)) {
    assert.equal(asset.sha256, hash(`public/exhibition-studio/${name}`));
    assert.equal(asset.colorSpace, "linear");
  }
  assert.equal(review.sourceArtwork.sha256Before, review.sourceArtwork.sha256After);
  assert.equal(review.sourceArtwork.sha256After, hash(review.sourceArtwork.path));
  for (const output of [...Object.values(review.outputs), review.blend]) {
    assert.equal(output.sha256, hash(`design/exhibition-studio-v3/${output.file}`));
  }
});

test("the immersive room only accepts known artwork IDs, never a supplied texture URL", () => {
  const { Route } = load("src/routes/exhibition.tsx", {
    "@tanstack/react-router": { createFileRoute: () => (config) => config, Link() {} },
    "@/components/gallery/gallery-data": { GALLERY_ARTWORKS: [{ id: "g19" }, { id: "g80" }] },
    "@/components/exhibition/exhibition-studio": { ExhibitionStudio() {} },
    "@/components/exhibition/exhibition-artwork-browser": { ExhibitionArtworkBrowser() {} },
    "@/lib/use-exhibition-artwork-ready": { useExhibitionArtworkReady() {} },
    "@/lib/gallery-route-search": { normalizeExhibitionSearch },
    "@/lib/world-head": { createWorldHead: (head) => head, WORLD_CORE_STYLESHEET_LINKS: [] },
    "@/styles-exhibition-studio.css?url": "studio.css",
    "@/styles-exhibition-room.css?url": "room.css",
    // Owner (2026-10-27): the exhibition command material follows its room sheet.
    "@/styles-command-archive.css?url": "command-archive.css",
    // 2026-11-23 (ring system): the route links its ring sheet last.
    "@/styles-ring-gallery.css?url": "ring-gallery.css",
    // 2026-11-26 (one header grammar): the unified header and its box sheet.
    "@/components/exhibition/exhibition-bar": { ExhibitionBar() {} },
    "@/styles-exhibition-bar.css?url": "exhibition-bar.css",
  });
  assert.equal(Route.validateSearch({ work: "g19" }).work, "g19");
  assert.equal(Route.validateSearch({ work: "g80" }).work, "g80");
  for (const work of [
    undefined,
    "unknown",
    "https://example.com/secret.png",
    "../../secret",
    ["g19"],
  ]) {
    assert.equal(Route.validateSearch({ work }).work, undefined);
  }
});

test("physical print dimensions preserve every source aspect, with consistent metre-scale mount materials", () => {
  for (const [width, height] of imageSizes) {
    const d = geometry.getExhibitionDimensions(width, height);
    near(d.printWidth / d.printHeight, width / height);
    near(Math.max(d.printWidth, d.printHeight), 1.65);
    near(d.innerWidth - d.printWidth, d.matBorder * 2);
    near(d.innerHeight - d.printHeight, d.matBorder * 2);
    near(d.outerWidth - d.innerWidth, d.railWidth * 2);
    near(d.outerHeight - d.innerHeight, d.railWidth * 2);
    assert.ok(d.frameDepth > d.glassThickness && d.wallGap > 0);
    assert.ok(d.frameBevel > 0 && d.frameBevel < d.railWidth);
  }
  for (const [width, height] of [
    [0, 100],
    [100, 0],
    [-1, 100],
    [NaN, 2],
    [2, Infinity],
  ]) {
    assert.throws(
      () => geometry.getExhibitionDimensions(width, height),
      /positive artwork dimensions/,
    );
  }
});

test("frame rails have true extruded depth and keep all original image corners unobstructed", () => {
  const material = new three.MeshBasicMaterial({ side: three.DoubleSide });
  for (const [width, height] of imageSizes) {
    const d = geometry.getExhibitionDimensions(width, height);
    const rails = geometry.createMiteredFrameGeometry(d);
    assert.equal(rails.length, 4);
    const meshes = rails.map((rail) => {
      rail.computeBoundingBox();
      near(rail.boundingBox.max.z - rail.boundingBox.min.z, d.frameDepth);
      assert.ok(
        rail.getAttribute("position").count > 24,
        "a bevelled solid, not one flat rectangle",
      );
      const mesh = new three.Mesh(rail, material);
      mesh.updateMatrixWorld();
      return mesh;
    });
    for (const x of [-d.printWidth / 2, 0, d.printWidth / 2]) {
      for (const y of [-d.printHeight / 2, 0, d.printHeight / 2]) {
        const ray = new three.Raycaster(new three.Vector3(x, y, 1), new three.Vector3(0, 0, -1));
        assert.equal(
          ray.intersectObjects(meshes).length,
          0,
          "rails must not cover any print corner/edge/centre",
        );
      }
    }
    const railRay = new three.Raycaster(
      new three.Vector3(0, (d.innerHeight + d.outerHeight) / 4, 1),
      new three.Vector3(0, 0, -1),
    );
    assert.ok(railRay.intersectObjects(meshes).length > 0, "the top rail is real geometry");
    rails.forEach((rail) => rail.dispose());
  }
  material.dispose();
});

test("cotton mount contains a genuine aperture, including a clearance around the entire original", () => {
  const material = new three.MeshBasicMaterial({ side: three.DoubleSide });
  for (const [width, height] of imageSizes) {
    const d = geometry.getExhibitionDimensions(width, height);
    const mat = geometry.createCottonMatGeometry(d);
    const mesh = new three.Mesh(mat, material);
    mesh.updateMatrixWorld();
    for (const x of [-d.printWidth / 2, 0, d.printWidth / 2]) {
      for (const y of [-d.printHeight / 2, 0, d.printHeight / 2]) {
        const ray = new three.Raycaster(new three.Vector3(x, y, 1), new three.Vector3(0, 0, -1));
        assert.equal(ray.intersectObject(mesh).length, 0, "bevel must not intrude onto print");
      }
    }
    const border = new three.Raycaster(
      new three.Vector3(0, (d.printHeight + d.innerHeight) / 4, 1),
      new three.Vector3(0, 0, -1),
    );
    assert.ok(border.intersectObject(mesh).length > 0);
    mat.dispose();
  }
  material.dispose();
});

test("pure camera fit retains complete portrait, panoramic, square and landscape mounts from both angles", () => {
  for (const [width, height] of imageSizes) {
    const d = geometry.getExhibitionDimensions(width, height);
    for (const [vw, vh] of [
      [400, 800],
      [800, 600],
      [1600, 400],
      [600, 600],
    ]) {
      for (const view of ["front", "oblique", "room"]) {
        const fit = geometry.getExhibitionCamera(d, vw, vh, view);
        const camera = new three.PerspectiveCamera(fit.fov, fit.aspect, 0.025, 40);
        camera.position.fromArray(fit.position);
        camera.lookAt(new three.Vector3(...fit.target));
        camera.updateMatrixWorld();
        for (const x of [-d.outerWidth / 2, d.outerWidth / 2]) {
          for (const y of [
            d.centreHeight - d.outerHeight / 2,
            d.centreHeight + d.outerHeight / 2,
          ]) {
            for (const z of [d.wallGap, d.wallGap + d.frameDepth]) {
              const projected = new three.Vector3(x, y, z).project(camera);
              assert.ok(
                Math.abs(projected.x) < 1 && Math.abs(projected.y) < 1 && Math.abs(projected.z) < 1,
                `${width}×${height}: ${view} fits ${vw}×${vh}`,
              );
            }
          }
        }
      }
    }
  }
});

function runtimeFixture({
  sourceFailure = false,
  mapFailure = false,
  decodeDeferred = false,
  deferredImageUrl = "/unchanged-original.webp",
  lightingDeferred = false,
  renderFailure = false,
  devicePixelRatio = 3,
  quality = "cinema",
} = {}) {
  const calls = {
    fetch: [],
    render: 0,
    dispose: 0,
    contextLoss: 0,
    hdrDecodes: 0,
    targetDispose: 0,
    environmentBuilds: 0,
    sharedDispose: 0,
    closed: 0,
    closedUrls: [],
    startedDecodes: [],
    errors: [],
  };
  const frames = new Map();
  const timers = new Map();
  let now = 0;
  let nextTimer = 0;
  const statuses = [];
  const canvas = new EventTarget();
  const listeners = new Map();
  canvas.addEventListener = (name, fn) => listeners.set(name, fn);
  canvas.removeEventListener = (name, fn) => {
    if (listeners.get(name) === fn) listeners.delete(name);
  };
  let rect = { width: 800, height: 600 };
  canvas.getBoundingClientRect = () => rect;
  let lastScene;
  let lastCamera;
  let resolveDecode;
  const pendingDecode = new Promise((resolve) => {
    resolveDecode = resolve;
  });
  const { promise: pendingLighting, resolve: resolveLighting } = Promise.withResolvers();
  let frameId = 0;
  class Renderer {
    shadowMap = {};
    capabilities = { getMaxAnisotropy: () => 16 };
    info = { memory: { geometries: 0, textures: 0 } };
    setPixelRatio() {}
    setSize() {}
    render(scene, camera) {
      if (renderFailure) throw new Error("fixture draw failed");
      calls.render++;
      scene.updateMatrixWorld();
      camera.updateMatrixWorld();
      lastScene = scene;
      lastCamera = camera;
    }
    dispose() {
      calls.dispose++;
    }
    forceContextLoss() {
      calls.contextLoss++;
    }
  }
  const api = load(
    "src/lib/exhibition-studio-renderer.ts",
    {
      three: {
        ...three,
        WebGLRenderer: Renderer,
        PMREMGenerator: class {
          fromScene() {
            calls.environmentBuilds++;
            return {
              texture: new three.Texture(),
              dispose() {
                calls.targetDispose++;
              },
            };
          }
          fromEquirectangular() {
            calls.environmentBuilds++;
            return {
              texture: new three.Texture(),
              dispose() {
                calls.targetDispose++;
              },
            };
          }
          dispose() {}
        },
      },
      "./exhibition-studio-geometry": geometry,
      "three/examples/jsm/environments/RoomEnvironment.js": {
        RoomEnvironment: class {
          dispose() {}
        },
      },
      "three/examples/jsm/lights/RectAreaLightUniformsLib.js": {
        RectAreaLightUniformsLib: { init() {} },
      },
      // The module-wide LTC tables (2026-11-30): the studio disposes them with its renderer, or a
      // dispose listener on each keeps the removed page alive (heap check: 1095 nodes -> 3).
      "three/examples/jsm/lights/RectAreaLightTexturesLib.js": {
        RectAreaLightTexturesLib: Object.fromEntries(
          ["LTC_FLOAT_1", "LTC_FLOAT_2", "LTC_HALF_1", "LTC_HALF_2"].map((name) => [
            name,
            {
              dispose() {
                calls.sharedDispose++;
              },
            },
          ]),
        ),
      },
      "three/examples/jsm/loaders/HDRLoader.js": {
        HDRLoader: class {
          createDataTexture() {
            calls.hdrDecodes++;
            return new three.Texture();
          }
        },
      },
    },
    {
      console: { error: (...args) => calls.errors.push(args) },
      window: { devicePixelRatio },
      performance: { now: () => now },
      setTimeout(callback, delay) {
        const id = ++nextTimer;
        timers.set(id, { callback, at: now + delay });
        return id;
      },
      clearTimeout(id) {
        timers.delete(id);
      },
      requestAnimationFrame(fn) {
        frames.set(++frameId, fn);
        return frameId;
      },
      cancelAnimationFrame(id) {
        frames.delete(id);
      },
      async fetch(url, options) {
        calls.fetch.push({ url, options });
        if (lightingDeferred && url.endsWith(".hdr")) await pendingLighting;
        return {
          ok: !(url === "/unchanged-original.webp" ? sourceFailure : mapFailure),
          status: 404,
          blob: async () => ({ url }),
          arrayBuffer: async () => new ArrayBuffer(0),
        };
      },
      async createImageBitmap(blob) {
        calls.startedDecodes.push(blob.url);
        if (decodeDeferred && blob.url === deferredImageUrl) await pendingDecode;
        return {
          width: 1536,
          height: 1024,
          close() {
            calls.closed++;
            calls.closedUrls.push(blob.url);
          },
        };
      },
    },
  );
  return {
    calls,
    frames,
    timers,
    statuses,
    listeners,
    canvas,
    resolveDecode,
    resolveLighting,
    scene: () => lastScene,
    camera: () => lastCamera,
    advanceTime(ms) {
      now += ms;
      for (const [id, { at, callback }] of timers) {
        if (at > now) continue;
        timers.delete(id);
        callback();
      }
    },
    setRect(next) {
      rect = next;
    },
    flushFrames() {
      const next = [...frames.values()];
      frames.clear();
      next.forEach((fn) => fn());
    },
    create(
      signal,
      { onStatus, waitForActivation, subscribeToActivity, initialView, artworkUrl = "/unchanged-original.webp" } = {},
    ) {
      return api.createExhibitionStudio(canvas, {
        artworkUrl,
        artworkWidth: 100,
        artworkHeight: 100,
        quality,
        initialView,
        signal,
        waitForActivation,
        subscribeToActivity,
        onStatus(status) {
          statuses.push(status);
          onStatus?.(status);
        },
      });
    },
  };
}

test("a recreated renderer draws its preserved camera on the first frame without a front-view dolly", async () => {
  for (const selected of ["front", "oblique", "room"]) {
    const f = runtimeFixture();
    const renderer = await f.create(undefined, { initialView: selected });
    const diagnostics = renderer.getDiagnostics();
    assert.equal(diagnostics.view, selected);
    assert.equal(diagnostics.renderCount, 1, "first ready already shows the chosen view");
    const expected = geometry.getExhibitionCamera(diagnostics.frame, 800, 600, selected);
    f.camera().position.toArray().forEach((value, index) => near(value, expected.position[index]));
    renderer.setView(selected);
    assert.equal(f.frames.size, 0, "restoring the already selected view does not schedule a dolly");
    assert.equal(f.calls.render, 1);
    renderer.setView(selected === "front" ? "oblique" : "front");
    assert.equal(f.frames.size, 1, "a genuine new angle still schedules its draw");
    renderer.dispose();
  }
});

test("renderer uses the unchanged decoded source with full UVs, real wall contact, glass and physical lighting", async () => {
  const f = runtimeFixture();
  const renderer = await f.create();
  assert.deepEqual(f.statuses, ["loading", "ready"]);
  const scene = f.scene();
  const print = scene.getObjectByName("uncropped-original-artwork-print");
  near(print.geometry.parameters.width / print.geometry.parameters.height, 1.5);
  assert.equal(
    print.material.toneMapped,
    false,
    "source artwork is not re-graded through scene tone mapping",
  );
  assert.equal(print.material.map.colorSpace, three.SRGBColorSpace);
  const uvs = print.geometry.getAttribute("uv");
  assert.deepEqual([...new Set(uvs.array)].sort(), [0, 1]);
  const getZ = (name) => scene.getObjectByName(name).getWorldPosition(new three.Vector3()).z;
  assert.ok(getZ("lime-plaster-wall") < getZ("archival-backing-board"));
  assert.ok(getZ("archival-backing-board") < getZ("uncropped-original-artwork-print"));
  assert.ok(
    getZ("uncropped-original-artwork-print") < getZ("separate-low-reflection-museum-glass"),
  );
  assert.ok(scene.getObjectByName("honed-stone-floor"));
  assert.ok(scene.getObjectByName("ceiling-lighting-track"));
  const all = [];
  scene.traverse((object) => all.push(object));
  assert.ok(all.some((object) => object.isSpotLight && object.castShadow));
  assert.ok(all.some((object) => object.isRectAreaLight));
  const daylight = scene.getObjectByName("window-daylight-shadow");
  const shadowRay = new three.Raycaster(
    daylight.position,
    daylight.target.position.clone().sub(daylight.position).normalize(),
  );
  const firstContact = shadowRay.intersectObjects(
    all.filter((object) => object.isMesh && object.castShadow),
    false,
  )[0];
  assert.ok(
    firstContact &&
      firstContact.object.name !== "plaster-ceiling" &&
      firstContact.object.name !== "plaster-side-wall",
    "the enclosed room must not block the exhibit's main window light",
  );
  assert.equal(all.filter((object) => object.name === "hidden-wall-spacer").length, 4);
  assert.equal(f.calls.fetch[0].url, "/unchanged-original.webp");
  assert.equal(
    renderer.getDiagnostics().artworkAspect,
    1.5,
    "decoded image dimensions override stale caller metadata",
  );
  assert.equal(renderer.getDiagnostics().environment, "blender-studio-hdr");
  renderer.dispose();
  assert.equal(
    f.calls.sharedDispose,
    4,
    "leaving disposes the four module-wide LTC tables so no renderer listener outlives the studio",
  );
});

test("glass supersampling preserves fine artwork on 1x screens while bounding GPU allocations", async () => {
  for (const [quality, expectedRatio, budget] of [
    ["high", 2, 8_000_000],
    ["cinema", 3, 16_000_000],
  ]) {
    const f = runtimeFixture({ devicePixelRatio: 1, quality });
    const renderer = await f.create();
    assert.equal(renderer.getDiagnostics().pixelRatio, expectedRatio);
    f.setRect({ width: 4000, height: 3000 });
    renderer.resize();
    const info = renderer.getDiagnostics();
    assert.ok(info.width * info.height * info.pixelRatio ** 2 <= budget + 1);
    renderer.dispose();
  }
});

test("all camera angles keep all outer frame corners within portrait, square and landscape viewports", async () => {
  const f = runtimeFixture();
  const renderer = await f.create();
  const d = renderer.getDiagnostics().frame;
  for (const rect of [
    { width: 800, height: 600 },
    { width: 400, height: 800 },
    { width: 1600, height: 400 },
    { width: 600, height: 600 },
  ]) {
    f.setRect(rect);
    renderer.resize();
    for (const view of ["front", "oblique", "room"]) {
      renderer.setView(view);
      f.flushFrames();
      for (const x of [-d.outerWidth / 2, d.outerWidth / 2]) {
        for (const y of [d.centreHeight - d.outerHeight / 2, d.centreHeight + d.outerHeight / 2]) {
          for (const z of [d.wallGap, d.wallGap + d.frameDepth]) {
            const projected = new three.Vector3(x, y, z).project(f.camera());
            assert.ok(
              Math.abs(projected.x) < 1 && Math.abs(projected.y) < 1 && Math.abs(projected.z) < 1,
              `${view}: full frame fits ${rect.width}×${rect.height}`,
            );
          }
        }
      }
    }
  }
  renderer.dispose();
});

test("on-demand renderer coalesces changes, pauses, restores context and releases each allocation once", async () => {
  const f = runtimeFixture();
  const renderer = await f.create();
  assert.equal(f.calls.render, 1);
  assert.equal(f.frames.size, 0, "no idle render loop");
  renderer.setView("oblique");
  renderer.resize();
  renderer.resume();
  assert.equal(f.frames.size, 1);
  renderer.pause();
  assert.equal(f.frames.size, 0);
  renderer.resize();
  assert.equal(f.frames.size, 0, "offscreen resize does not schedule drawing");
  renderer.resume();
  f.flushFrames();
  assert.equal(f.calls.render, 2);
  assert.equal(f.frames.size, 0);
  let prevented = false;
  f.listeners.get("webglcontextlost")({
    preventDefault() {
      prevented = true;
    },
  });
  assert.equal(prevented, true);
  assert.equal(f.statuses.at(-1), "context-lost");
  renderer.resume();
  assert.equal(f.frames.size, 0);
  f.listeners.get("webglcontextrestored")();
  f.flushFrames();
  assert.equal(f.statuses.at(-1), "ready");
  renderer.dispose();
  renderer.dispose();
  renderer.resize();
  renderer.resume();
  assert.equal(f.frames.size, 0);
  assert.equal(f.listeners.size, 0);
  assert.equal(f.calls.dispose, 1);
  assert.equal(f.calls.contextLoss, 1);
  assert.equal(
    f.calls.targetDispose,
    2,
    "context restoration replaces and disposes the earlier PMREM target",
  );
  assert.equal(f.calls.closed, f.calls.fetch.filter(({ url }) => !url.endsWith(".hdr")).length);
});

test("lighting and material requests overlap the required artwork decode", async () => {
  const f = runtimeFixture({ decodeDeferred: true });
  const pending = f.create();
  try {
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(f.calls.fetch.map(({ url }) => url), [
      "/unchanged-original.webp",
      "/exhibition-metal/brushed-alloy-normal.png",
      "/exhibition-metal/brushed-alloy-roughness.png",
      "/exhibition-studio/studio-light.hdr",
      "/exhibition-studio/plaster-normal.png",
      "/exhibition-studio/plaster-roughness.png",
    ]);
    assert.equal(f.calls.render, 0);
  } finally {
    f.resolveDecode();
    (await pending).dispose();
  }
});

test("late image decode after abort is closed, never rendered, and never reports readiness", async () => {
  const f = runtimeFixture({ decodeDeferred: true });
  const controller = new AbortController();
  const pending = f.create(controller.signal);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(f.calls.startedDecodes.length, 5);
  controller.abort();
  f.resolveDecode();
  await assert.rejects(pending, { name: "AbortError" });
  assert.equal(f.timers.size, 0);
  assert.deepEqual(
    f.calls.closedUrls.sort(),
    f.calls.fetch.map(({ url }) => url).filter((url) => !url.endsWith(".hdr")).sort(),
    "each bitmap is closed once, including the deferred original",
  );
  assert.equal(f.calls.render, 0);
  assert.equal(f.calls.dispose, 1);
  assert.equal(f.listeners.size, 0);
  assert.equal(f.statuses.includes("ready"), false);
});

test("optional material map failures remain usable; source or draw failures clean up for original-image fallback", async () => {
  const optional = runtimeFixture({ mapFailure: true });
  const rendered = await optional.create();
  assert.equal(optional.statuses.at(-1), "ready");
  assert.equal(rendered.getDiagnostics().environment, "room-fallback");
  assert.equal(optional.timers.size, 0);
  rendered.dispose();
  for (const options of [{ sourceFailure: true }, { renderFailure: true }]) {
    const f = runtimeFixture(options);
    await assert.rejects(f.create());
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(f.calls.fetch.length, 6);
    assert.ok(f.calls.fetch.every(({ options }) => options.signal.aborted));
    // A failed required response cancels sibling assets before they reach decoding.
    const expectedDecodes = options.sourceFailure
      ? []
      : f.calls.fetch.map(({ url }) => url).filter((url) => !url.endsWith(".hdr")).sort();
    assert.deepEqual(f.calls.startedDecodes.sort(), expectedDecodes);
    assert.deepEqual(
      f.calls.closedUrls.sort(),
      expectedDecodes,
    );
    assert.equal(f.statuses.includes("ready"), false);
    assert.equal(f.statuses.at(-1), "error");
    assert.equal(f.calls.dispose, 1);
    assert.equal(f.listeners.size, 0);
    assert.equal(f.frames.size, 0);
    assert.equal(f.timers.size, 0);
  }
});

test("unresolved optional assets time out without delaying the 3D artwork indefinitely", async () => {
  const optionalMap = "/exhibition-studio/plaster-normal.png";
  for (const options of [
    { lightingDeferred: true, environment: "room-fallback" },
    { decodeDeferred: true, deferredImageUrl: optionalMap, environment: "blender-studio-hdr" },
  ]) {
    const f = runtimeFixture(options);
    const controller = new AbortController();
    const pending = f.create(controller.signal);
    try {
      await new Promise((resolve) => setImmediate(resolve));
      assert.equal(f.timers.size, 1, "the ongoing asset requests have a shared deadline");
      f.advanceTime(29_999);
      assert.equal(f.calls.render, 0);
      f.advanceTime(1);
      await new Promise((resolve) => setImmediate(resolve));
      assert.equal(f.statuses.at(-1), "ready");
      const renderer = await pending;
      assert.equal(renderer.getDiagnostics().environment, options.environment);
      assert.equal(f.timers.size, 0);
      assert.equal(f.calls.fetch.every(({ options }) => options.signal.aborted), true);

      f.resolveLighting();
      f.resolveDecode();
      await new Promise((resolve) => setImmediate(resolve));
      assert.equal(f.calls.hdrDecodes, options.lightingDeferred ? 0 : 1);
      assert.equal(f.calls.closedUrls.filter((url) => url === optionalMap).length, options.decodeDeferred ? 1 : 0);
    } finally {
      controller.abort();
      f.resolveLighting();
      f.resolveDecode();
      await pending.catch(() => {});
    }
  }
});

test("SSR and non-immersive/unready rooms preserve the original link without loading Three or reading browser globals", () => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  for (const state of [
    { immersive: false, artworkReady: true },
    { immersive: true, artworkReady: true },
    { immersive: true, artworkReady: false },
  ]) {
    const module = load("src/components/exhibition/exhibition-studio.tsx");
    const html = renderToStaticMarkup(
      React.createElement(
        module.ExhibitionStudio,
        {
          artworkUrl: "/unchanged-original.webp",
          artworkWidth: 1536,
          artworkHeight: 1024,
          ...state,
        },
        React.createElement("a", { href: "/unchanged-original.webp" }, "原画を拡大"),
      ),
    );
    const link = '<a href="/unchanged-original.webp">原画を拡大</a>';
    if (!state.immersive) {
      assert.equal(html, link);
      continue;
    }
    // The room's stage and tools hold their place from the first paint.
    assert.ok(html.includes(`<div class="exhibition-studio-original">${link}</div>`));
    assert.match(html, /data-studio-ready="false"/);
    assert.match(html, /class="exhibition-studio-tools"/);
    assert.equal(html.includes("<canvas"), state.artworkReady, "nothing to draw on before the route is ready");
    assert.equal(html.includes("展示空間を準備しています"), state.artworkReady);
  }
});

test("the independent room observes all accessibility preferences without reading retired mode/quality storage", () => {
  const queries = [
    "(prefers-reduced-motion: reduce)",
    "(prefers-reduced-transparency: reduce)",
    "(prefers-contrast: more)",
    "(forced-colors: active)",
  ];
  for (const legacyListeners of [false, true]) {
    let subscribe, snapshot, serverSnapshot;
    const media = new Map(
      queries.map((query) => {
        const listeners = new Set();
        return [
          query,
          {
            matches: false,
            listeners,
            ...(legacyListeners
              ? {
                  addListener: (callback) => listeners.add(callback),
                  removeListener: (callback) => listeners.delete(callback),
                }
              : {
                  addEventListener: (_name, callback) => listeners.add(callback),
                  removeEventListener: (_name, callback) => listeners.delete(callback),
                }),
          },
        ];
      }),
    );
    const module = load(
      "src/components/exhibition/exhibition-studio.tsx",
      {
        react: {
          useSyncExternalStore(first, second, third) {
            [subscribe, snapshot, serverSnapshot] = [first, second, third];
            return second();
          },
        },
        "react/jsx-runtime": { jsx: (type, props) => ({ type, props }) },
      },
      {
        window: {
          matchMedia(query) {
            assert.ok(media.has(query), query);
            return media.get(query);
          },
          get localStorage() {
            return assert.fail("retired preferences must not be read");
          },
        },
      },
    );
    const props = {
      artworkUrl: "/original.webp",
      artworkWidth: 100,
      artworkHeight: 200,
      artworkReady: true,
      immersive: true,
      children: "original-link",
    };
    const outer = module.ExhibitionStudio(props);
    assert.equal(outer.props.quality, "high", "fixed normal-room quality");
    assert.equal(module.ExhibitionStudio({ ...props, immersive: false }), "original-link");
    assert.equal(module.ExhibitionStudio({ ...props, artworkReady: false }).props.artworkReady, false);
    assert.equal(snapshot(), true);
    assert.equal(serverSnapshot(), true, "SSR lays the room out around the original");
    let updates = 0;
    const stop = subscribe(() => updates++);
    for (const query of queries) {
      const entry = media.get(query);
      assert.equal(entry.listeners.size, 1);
      entry.matches = true;
      entry.listeners.forEach((callback) => callback());
      assert.equal(snapshot(), false, query);
      assert.equal(module.ExhibitionStudio(props), "original-link", `${query}: no renderer`);
      entry.matches = false;
      entry.listeners.forEach((callback) => callback());
      assert.equal(snapshot(), true);
    }
    assert.equal(updates, queries.length * 2);
    stop();
    assert.ok([...media.values()].every((entry) => entry.listeners.size === 0));
  }
});

test("unavailable browser media preferences fail closed without activating the room", () => {
  for (const window of [
    {},
    {
      matchMedia() {
        throw new Error("unavailable");
      },
    },
  ]) {
    const module = load(
      "src/components/exhibition/exhibition-studio.tsx",
      {
        react: { useSyncExternalStore: (_subscribe, snapshot) => snapshot() },
      },
      { window },
    );
    assert.equal(
      module.ExhibitionStudio({ immersive: true, artworkReady: true, children: "original-link" }),
      "original-link",
    );
  }
});

const flushPromises = async () => {
  for (let index = 0; index < 12; index++) await Promise.resolve();
};

function componentFixture({
  deferAllocation = false,
  failAllocation = false,
  createRenderer,
  artworkUrl = "/original.webp",
} = {}) {
  let cursor = 0;
  let blocked = false;
  let tree;
  let resolveAllocation;
  const deferred = new Promise((resolve) => {
    resolveAllocation = resolve;
  });
  const state = [];
  const refs = [];
  const effects = [];
  const pending = new Set();
  const observations = [];
  const visibilityListeners = new Set();
  const calls = {
    imported: 0,
    allocated: 0,
    pause: 0,
    resume: 0,
    dispose: 0,
    resize: 0,
    stopVisibility: 0,
    views: [],
  };
  const renderer = {
    pause() {
      calls.pause++;
    },
    resume() {
      calls.resume++;
    },
    dispose() {
      calls.dispose++;
    },
    resize() {
      calls.resize++;
    },
    setView(view) {
      calls.views.push(view);
    },
    getDiagnostics() {
      return { environment: "blender-studio-hdr" };
    },
  };
  let bottom = 400;
  const host = {
    dataset: {},
    getBoundingClientRect() {
      return { top: bottom - 400, bottom, left: 0, right: 320, width: 320, height: 400 };
    },
  };
  const canvas = {};
  let allocatedOptions;
  const jsx = (type, props) => ({ type, props });
  const react = {
    useSyncExternalStore: (_subscribe, snapshot) => snapshot(),
    useState(initial) {
      const index = cursor++;
      if (!(index in state)) state[index] = initial;
      return [
        state[index],
        (value) => {
          state[index] = typeof value === "function" ? value(state[index]) : value;
        },
      ];
    },
    useRef(initial) {
      const index = cursor++;
      return (refs[index] ||= { current: initial });
    },
    useEffect(callback, deps) {
      const index = cursor++;
      if (!effects[index] || deps.some((value, offset) => effects[index].deps[offset] !== value)) {
        effects[index] = { callback, deps, cleanup: effects[index]?.cleanup };
        pending.add(index);
      }
    },
  };
  const observer = () =>
    class {
      disconnected = false;
      observed = 0;
      constructor(callback, options) {
        this.callback = callback;
        this.options = options;
        observations.push(this);
      }
      observe() { this.observed++; }
      unobserve(node) { assert.equal(node, host); }
      takeRecords() { return []; }
      disconnect() {
        this.disconnected = true;
      }
    };
  const module = load(
    "src/components/exhibition/exhibition-studio.tsx",
    {
      react,
      "react/jsx-runtime": { jsx, jsxs: jsx },
      "@/lib/exhibition-studio-renderer": {
        async createExhibitionStudio(_canvas, options) {
          calls.imported++;
          calls.allocated++;
          allocatedOptions = options;
          if (createRenderer) return createRenderer(options.signal, options);
          if (deferAllocation) await deferred;
          if (failAllocation) throw new Error("fixture allocation failed");
          options.onStatus("ready");
          return renderer;
        },
      },
    },
    {
      document: {
        visibilityState: "visible",
        documentElement: {
          getAttribute(name) {
            return name === "data-side-menu-open" && blocked ? "true" : null;
          },
        },
        addEventListener(name, callback) {
          assert.equal(name, "visibilitychange");
          visibilityListeners.add(callback);
        },
        removeEventListener(name, callback) {
          assert.equal(name, "visibilitychange");
          visibilityListeners.delete(callback);
          calls.stopVisibility++;
        },
      },
      window: { innerHeight: 740, innerWidth: 320, matchMedia: () => ({ matches: false }) },
      ResizeObserver: observer(),
      IntersectionObserver: observer(),
      MutationObserver: observer(),
    },
  );
  const walk = (node, visit) => {
    if (!node || typeof node !== "object") return;
    visit(node);
    const children = node.props?.children;
    (Array.isArray(children) ? children : [children]).forEach((child) => walk(child, visit));
  };
  const render = () => {
    const outer = module.ExhibitionStudio({
      artworkUrl,
      artworkWidth: 100,
      artworkHeight: 200,
      artworkReady: true,
      immersive: true,
      children: "original-link",
    });
    cursor = 0;
    tree = outer.type(outer.props);
    walk(tree, (node) => {
      if (node.props?.ref) node.props.ref.current = node.type === "canvas" ? canvas : host;
    });
    for (const index of pending) {
      effects[index].cleanup?.();
      effects[index].cleanup = effects[index].callback();
    }
    pending.clear();
    return tree;
  };
  render();
  return {
    calls,
    observations,
    render,
    resolveAllocation,
    get options() {
      return allocatedOptions;
    },
    moveTo(nextBottom) { bottom = nextBottom; },
    intersect(value, ratio = value ? 1 : 0) {
      observations[1].callback([{ isIntersecting: value, intersectionRatio: ratio }]);
    },
    setBlocked(value) {
      blocked = value;
      observations[2].callback();
    },
    button(label) {
      let found;
      walk(tree, (node) => {
        if (node.type === "button" && node.props.children === label) found = node;
      });
      assert.ok(found, `button ${label}`);
      return found;
    },
    angles() {
      let found;
      walk(tree, (node) => {
        if (node.props?.["aria-label"] === "鑑賞する角度") found = node;
      });
      return found;
    },
    stage() {
      let found;
      walk(tree, (node) => {
        if (node.props?.className === "exhibition-studio-stage") found = node;
      });
      return found;
    },
    cleanup() {
      effects.forEach((effect) => effect?.cleanup?.());
    },
  };
}

test("wrapper allocates only when visible, pauses for original/sidebar mode and preserves independent camera controls", async () => {
  const f = componentFixture();
  await flushPromises();
  assert.equal(f.calls.allocated, 0);
  f.intersect(true);
  f.intersect(true);
  await flushPromises();
  assert.equal(f.calls.allocated, 1);
  f.render();
  assert.equal(f.stage().props["data-studio-ready"], "true");
  f.button("斜めから").props.onClick();
  assert.deepEqual(f.calls.views, ["front", "oblique"]);
  f.button("原画表示").props.onClick();
  f.render();
  assert.equal(f.stage().props["data-studio-ready"], "false");
  assert.ok(f.calls.pause > 0);
  f.button("展示空間に戻す").props.onClick();
  f.render();
  assert.equal(f.stage().props["data-studio-ready"], "true");
  const count = f.calls.pause;
  f.setBlocked(true);
  assert.equal(f.calls.pause, count + 1);
  f.setBlocked(false);
  assert.equal(f.calls.allocated, 1);
  f.cleanup();
  assert.equal(f.options.signal.aborted, true);
  assert.equal(f.calls.dispose, 1);
  assert.equal(f.calls.stopVisibility, 1);
  assert.ok(f.observations.every((entry) => entry.disconnected));
});

test("a delayed first draw waits for the original view, menu, and viewport to release it", async () => {
  for (const blockedBy of ["original", "menu", "viewport"]) {
    const runtime = runtimeFixture({ lightingDeferred: true });
    const room = componentFixture({ createRenderer: runtime.create });
    try {
      room.intersect(true);
      await new Promise((resolve) => setImmediate(resolve));
      assert.equal(runtime.calls.fetch.length, 6);
      if (blockedBy === "original") room.button("原画表示").props.onClick();
      if (blockedBy === "menu") room.setBlocked(true);
      if (blockedBy === "viewport") room.intersect(false);
      runtime.resolveLighting();
      await new Promise((resolve) => setImmediate(resolve));
      room.render();
      assert.equal(runtime.calls.environmentBuilds, 0, blockedBy);
      assert.equal(runtime.calls.render, 0, blockedBy);
      assert.deepEqual(runtime.statuses, ["loading"], blockedBy);
      assert.equal(room.stage().props["data-studio-ready"], "false", blockedBy);
      assert.equal(room.button("斜めから").props.disabled, true, blockedBy);

      if (blockedBy === "original") room.button("展示空間に戻す").props.onClick();
      if (blockedBy === "menu") {
        room.setBlocked(false);
        room.setBlocked(true);
        await new Promise((resolve) => setImmediate(resolve));
        assert.equal(runtime.calls.render, 0, "the menu reopened before the wake-up completed");
        room.setBlocked(false);
      }
      if (blockedBy === "viewport") room.intersect(true);
      await new Promise((resolve) => setImmediate(resolve));
      room.render();
      assert.equal(runtime.calls.environmentBuilds, 1, blockedBy);
      assert.equal(runtime.calls.render, 1, blockedBy);
      assert.equal(runtime.statuses.at(-1), "ready", blockedBy);
      assert.equal(room.stage().props["data-studio-ready"], "true", blockedBy);
      assert.equal(room.button("斜めから").props.disabled, false, blockedBy);
    } finally {
      runtime.resolveLighting();
      room.cleanup();
    }
  }
});

test("a scroll ahead of the visibility notification cannot start a hidden first frame", async () => {
  for (const position of [-2, 0, 1141]) {
    const runtime = runtimeFixture({ lightingDeferred: true });
    const room = componentFixture({ createRenderer: runtime.create });
    const observer = room.observations[1];
    const flush = () => new Promise((resolve) => setImmediate(resolve));
    try {
      room.intersect(true);
      await flush();
      room.moveTo(position);
      runtime.resolveLighting();
      await flush();
      assert.equal(runtime.calls.environmentBuilds, 0);
      assert.equal(runtime.calls.render, 0);
      assert.equal(observer.observed, 2, "refresh once even if the reader scrolls right back");
      if (position === 0) {
        // Edge contact can be reported as intersecting with zero visible area.
        room.intersect(true, 0);
        await flush();
        assert.equal(observer.observed, 2, "do not re-observe on every edge frame");
        assert.ok(observer.options.threshold.some((item) => item > 0));
      }
      assert.equal(runtime.frames.size, 0);
      assert.equal(runtime.timers.size, 0);
      room.moveTo(400);
      room.intersect(true);
      await flush();
      assert.equal(runtime.calls.environmentBuilds, 1);
      assert.equal(runtime.calls.render, 1);
      assert.equal(runtime.statuses.at(-1), "ready");
    } finally {
      room.cleanup();
    }
  }
});

test("leaving a blocked first draw frees the old work before another work starts", async () => {
  const oldRuntime = runtimeFixture({ lightingDeferred: true });
  const oldRoom = componentFixture({ createRenderer: oldRuntime.create });
  oldRoom.intersect(true);
  await new Promise((resolve) => setImmediate(resolve));
  oldRoom.intersect(false);
  oldRuntime.resolveLighting();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(oldRuntime.calls.dispose, 0);
  oldRoom.cleanup();

  const nextArtwork = "/second-original.webp";
  const nextRuntime = runtimeFixture();
  const nextRoom = componentFixture({
    createRenderer: nextRuntime.create,
    artworkUrl: nextArtwork,
  });
  try {
    nextRoom.intersect(true);
    await new Promise((resolve) => setImmediate(resolve));
    nextRoom.render();
    assert.equal(oldRoom.options.signal.aborted, true);
    assert.deepEqual(oldRuntime.statuses, ["loading"]);
    assert.equal(oldRuntime.calls.render, 0);
    assert.equal(oldRuntime.calls.dispose, 1);
    assert.equal(oldRuntime.calls.contextLoss, 1);
    assert.equal(oldRuntime.calls.closed, 5);
    assert.equal(oldRuntime.listeners.size, 0);
    assert.equal(oldRuntime.frames.size, 0);
    assert.equal(nextRuntime.calls.fetch[0].url, nextArtwork);
    assert.equal(nextRoom.stage().props["data-studio-ready"], "true");
  } finally {
    nextRoom.cleanup();
  }
});

test("restoring WebGL before the first draw keeps the original until the lit room is ready", async () => {
  for (const waitingFor of ["artwork", "lighting", "menu"]) {
    const artworkUrl = "/unchanged-original.webp";
    const runtime = runtimeFixture({
      decodeDeferred: waitingFor === "artwork",
      lightingDeferred: waitingFor !== "artwork",
    });
    const room = componentFixture({ createRenderer: runtime.create, artworkUrl });
    try {
      room.intersect(true);
      await new Promise((resolve) => setImmediate(resolve));
      if (waitingFor === "menu") {
        room.setBlocked(true);
        runtime.resolveLighting();
        await new Promise((resolve) => setImmediate(resolve));
      }
      runtime.listeners.get("webglcontextlost")({ preventDefault() {} });
      runtime.listeners.get("webglcontextrestored")();
      runtime.flushFrames();
      room.render();
      assert.equal(runtime.calls.render, 0, waitingFor);
      assert.equal(runtime.calls.environmentBuilds, 0, waitingFor);
      assert.equal(runtime.statuses.at(-1), "loading", waitingFor);
      assert.equal(room.stage().props["data-studio-ready"], "false", waitingFor);
      assert.equal(room.button("斜めから").props.disabled, true, waitingFor);

      runtime.resolveDecode();
      runtime.resolveLighting();
      if (waitingFor === "menu") room.setBlocked(false);
      await new Promise((resolve) => setImmediate(resolve));
      room.render();
      assert.equal(runtime.calls.render, 1, waitingFor);
      assert.equal(runtime.calls.environmentBuilds, 1, waitingFor);
      const print = runtime.scene().getObjectByName("uncropped-original-artwork-print");
      assert.ok(print?.material.map, waitingFor);
      assert.equal(room.stage().props["data-studio-ready"], "true", waitingFor);

      runtime.listeners.get("webglcontextlost")({ preventDefault() {} });
      runtime.listeners.get("webglcontextrestored")();
      runtime.flushFrames();
      room.render();
      assert.equal(runtime.calls.render, 2, waitingFor);
      assert.equal(runtime.calls.environmentBuilds, 2, waitingFor);
      assert.equal(runtime.scene().getObjectByName("uncropped-original-artwork-print"), print);
      assert.equal(room.stage().props["data-studio-ready"], "true", waitingFor);
    } finally {
      runtime.resolveDecode();
      runtime.resolveLighting();
      room.cleanup();
    }
  }
});

test("assets that finish during context loss wait for restoration before drawing", async () => {
  for (const hidden of [false, true]) {
    const runtime = runtimeFixture({ lightingDeferred: true });
    const room = componentFixture({ createRenderer: runtime.create });
    try {
      room.intersect(true);
      await new Promise((resolve) => setImmediate(resolve));
      runtime.listeners.get("webglcontextlost")({ preventDefault() {} });
      if (hidden) room.intersect(false);
      runtime.resolveLighting();
      await new Promise((resolve) => setImmediate(resolve));
      room.render();
      assert.equal(runtime.statuses.at(-1), "context-lost");
      assert.equal(runtime.calls.dispose, 0);
      assert.equal(runtime.calls.environmentBuilds, 0);
      assert.equal(runtime.timers.size, 0);
      assert.equal(room.stage().props["data-studio-ready"], "false");

      runtime.listeners.get("webglcontextrestored")();
      if (hidden) {
        await new Promise((resolve) => setImmediate(resolve));
        assert.equal(runtime.calls.render, 0);
        assert.equal(runtime.calls.environmentBuilds, 0);
        room.intersect(true);
      }
      await new Promise((resolve) => setImmediate(resolve));
      room.render();
      assert.equal(runtime.calls.render, 1);
      assert.equal(runtime.calls.environmentBuilds, 1);
      assert.ok(runtime.scene().getObjectByName("uncropped-original-artwork-print"));
      assert.equal(room.stage().props["data-studio-ready"], "true");
    } finally {
      runtime.resolveLighting();
      room.cleanup();
    }
  }
});

test("leaving while initial assets wait for WebGL restoration settles and frees the scene", async () => {
  const runtime = runtimeFixture({ lightingDeferred: true });
  const controller = new AbortController();
  const pending = runtime.create(controller.signal);
  const cancelled = assert.rejects(pending, { name: "AbortError" });
  await new Promise((resolve) => setImmediate(resolve));
  runtime.listeners.get("webglcontextlost")({ preventDefault() {} });
  runtime.resolveLighting();
  await new Promise((resolve) => setImmediate(resolve));
  controller.abort();
  await cancelled;
  assert.equal(runtime.calls.render, 0);
  assert.equal(runtime.calls.environmentBuilds, 0);
  assert.equal(runtime.calls.dispose, 1);
  assert.equal(runtime.calls.closed, 5);
  assert.equal(runtime.listeners.size, 0);
  assert.equal(runtime.timers.size, 0);
});

test("a failed first draw after resuming keeps the original and exposes the retry", async () => {
  const runtime = runtimeFixture({ lightingDeferred: true, renderFailure: true });
  const room = componentFixture({ createRenderer: runtime.create });
  try {
    room.intersect(true);
    await new Promise((resolve) => setImmediate(resolve));
    room.setBlocked(true);
    runtime.resolveLighting();
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(runtime.statuses, ["loading"]);
    room.setBlocked(false);
    await new Promise((resolve) => setImmediate(resolve));
    room.render();
    assert.equal(runtime.statuses.at(-1), "error");
    assert.equal(runtime.statuses.includes("ready"), false);
    assert.equal(runtime.calls.dispose, 1);
    assert.equal(room.stage().props["data-studio-ready"], "false");
    assert.ok(room.button("3D表示を再試行"));
  } finally {
    runtime.resolveLighting();
    room.cleanup();
  }
});

test("only active waiting counts toward a stuck artwork decode and its late result cannot replace the retry", async () => {
  const artworkUrl = "/unchanged-original.webp";
  const runtime = runtimeFixture({ decodeDeferred: true });
  const room = componentFixture({ createRenderer: runtime.create, artworkUrl });
  try {
    room.intersect(true);
    await new Promise((resolve) => setImmediate(resolve));
    runtime.advanceTime(20_000);
    room.setBlocked(true);
    assert.equal(runtime.timers.size, 0);
    runtime.advanceTime(60_000);
    assert.deepEqual(runtime.statuses, ["loading"]);
    room.setBlocked(false);
    assert.equal(runtime.timers.size, 1);
    runtime.advanceTime(9_999);
    assert.equal(runtime.calls.dispose, 0);
    runtime.advanceTime(1);
    await new Promise((resolve) => setImmediate(resolve));
    room.render();
    assert.equal(runtime.statuses.at(-1), "error");
    assert.equal(runtime.statuses.includes("ready"), false);
    assert.equal(runtime.calls.dispose, 1);
    assert.equal(runtime.calls.contextLoss, 1);
    assert.equal(runtime.timers.size, 0);
    assert.equal(room.stage().props["data-studio-ready"], "false");
    assert.ok(room.button("3D表示を再試行"));

    runtime.resolveDecode();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(runtime.calls.closedUrls.filter((url) => url === artworkUrl).length, 1);
    assert.equal(runtime.statuses.at(-1), "error");
    assert.equal(runtime.calls.render, 0);
    room.button("3D表示を再試行").props.onClick();
    room.render();
    room.observations[4].callback([{ isIntersecting: true, intersectionRatio: 1 }]);
    await new Promise((resolve) => setImmediate(resolve));
    room.render();
    assert.equal(runtime.statuses.at(-1), "ready");
    assert.equal(runtime.calls.render, 1);
    assert.equal(room.stage().props["data-studio-ready"], "true");
    assert.equal(runtime.timers.size, 0);
  } finally {
    runtime.resolveDecode();
    room.cleanup();
  }
});

test("wrapper disposes late allocations after route unmount and retains original on allocation errors", async () => {
  const late = componentFixture({ deferAllocation: true });
  late.intersect(true);
  await flushPromises();
  late.cleanup();
  assert.equal(late.options.signal.aborted, true);
  late.resolveAllocation();
  await flushPromises();
  assert.equal(late.calls.dispose, 1);
  assert.equal(late.calls.resume, 0);
  const failed = componentFixture({ failAllocation: true });
  failed.intersect(true);
  await flushPromises();
  failed.render();
  assert.equal(failed.stage().props["data-studio-ready"], "false");
  assert.equal(failed.button("斜めから").props.disabled, true);
  failed.intersect(true);
  await flushPromises();
  assert.equal(
    failed.calls.allocated,
    1,
    "failed context must not retry endlessly on visibility events",
  );
  failed.cleanup();
});

test("explicit retry rebuilds a failed renderer without visibility-driven retry loops", async () => {
  const f = componentFixture({ failAllocation: true });
  f.intersect(true);
  await flushPromises();
  f.render();
  f.button("3D表示を再試行").props.onClick();
  f.render();
  assert.equal(f.options.signal.aborted, true);
  assert.equal(f.stage().props["aria-busy"], true);
  // A replacement observer must confirm visibility before another allocation.
  f.observations[4].callback([{ isIntersecting: true, intersectionRatio: 1 }]);
  await flushPromises();
  assert.equal(f.calls.allocated, 2);
  f.cleanup();
});

test("context-loss retry retains the selected camera and aborts the superseded scene", async () => {
  const f = componentFixture();
  f.intersect(true);
  await flushPromises();
  f.render();
  f.button("斜めから").props.onClick();
  const previousOptions = f.options;
  assert.equal(previousOptions.initialView, "front");
  previousOptions.onStatus("context-lost");
  f.render();
  assert.equal(f.stage().props["data-studio-ready"], "false");
  f.button("3D表示を再試行").props.onClick();
  f.render();
  assert.equal(previousOptions.signal.aborted, true);
  assert.equal(f.calls.dispose, 1);
  f.observations[4].callback([{ isIntersecting: true, intersectionRatio: 1 }]);
  await flushPromises();
  f.render();
  assert.equal(f.stage().props["data-studio-ready"], "true");
  assert.equal(f.options.initialView, "oblique", "retry creates the preserved view before its first frame");
  assert.deepEqual(f.calls.views, ["front", "oblique", "oblique"]);
  previousOptions.onStatus("error");
  f.render();
  assert.equal(f.stage().props["data-studio-ready"], "true", "disposed scene status is ignored");
  f.cleanup();
});

test("angle keyboard controls wrap, focus the selected button and ignore unrelated keys", async () => {
  const f = componentFixture();
  f.intersect(true);
  await flushPromises();
  f.render();
  const focused = [];
  let prevented = 0;
  const press = (key, { focusedIndex, ...modifiers } = {}) => {
    const buttons = [0, 1, 2].map((index) => ({
      focus() {
        focused.push(index);
      },
    }));
    f.angles().props.onKeyDown({
      key,
      ...modifiers,
      target: buttons[focusedIndex],
      preventDefault() {
        prevented++;
      },
      currentTarget: {
        querySelectorAll: () => buttons,
      },
    });
    f.render();
  };
  press("ArrowLeft");
  press("Home");
  press("ArrowRight");
  press("End");
  press("Tab");
  assert.deepEqual(f.calls.views, ["front", "room", "front", "oblique", "room"]);
  assert.deepEqual(focused, [2, 0, 1, 2]);
  assert.equal(prevented, 4);
  press("ArrowRight", { focusedIndex: 0 });
  assert.equal(
    f.calls.views.at(-1),
    "oblique",
    "arrows start from the focused button after Tab navigation",
  );
  assert.equal(focused.at(-1), 1);
  for (const modifier of ["altKey", "ctrlKey", "metaKey", "shiftKey"]) {
    press("ArrowRight", { focusedIndex: 0, [modifier]: true });
  }
  assert.equal(prevented, 5, "modified keys retain browser and assistive-technology behavior");
  assert.equal(f.calls.views.length, 6);
  f.button("原画表示").props.onClick();
  f.render();
  press("ArrowRight");
  assert.equal(prevented, 5, "original-image mode leaves keyboard navigation untouched");
  f.cleanup();
});

test("component retains fallback and route cleanup contracts while the heavyweight module stays lazy", () => {
  const source = read("src/components/exhibition/exhibition-studio.tsx");
  assert.match(source, /import\("@\/lib\/exhibition-studio-renderer"\)/);
  assert.doesNotMatch(
    source,
    /import\s+(?!type\b)[^;]*\bfrom\s+["'][^"']*(?:three|exhibition-studio-renderer)["']/,
  );
  assert.match(source, /controller\.abort\(\)/);
  assert.match(source, /resize\.disconnect\(\)/);
  assert.match(source, /intersection\.disconnect\(\)/);
  assert.match(source, /stopVisibility\(\)/);
  assert.match(source, /candidate\.dispose\(\)/);
  assert.match(source, /rendererRef\.current\?\.dispose\(\)/);
  assert.doesNotMatch(source, /subscribeUltra|ultra-mode\.js|ultra-quality\.js|localStorage/);
  assert.match(source, /if \(!props\.immersive \|\| !motionAllowed\) return props\.children/);
  assert.match(source, /if \(!host \|\| !canvas \|\| !artworkReady\) return/);
  assert.match(source, /quality="high"/);
  assert.match(source, /className="exhibition-studio-original">\{children\}/);
  const css = read("src/styles-exhibition-studio.css");
  // Until hydration drops the room, the sheet closes it for the same readers.
  for (const query of ["prefers-reduced-motion: reduce", "prefers-reduced-transparency: reduce", "prefers-contrast: more", "forced-colors: active"])
    assert.match(css, new RegExp(`@media [^{]*\\(${query}\\)[^{]*\\{[^}]*\\.exhibition-studio,[^}]*display: contents`));
  assert.match(css, /\.exhibition-studio-notice\.is-loading \{\s*position: absolute/);
  assert.match(css, /\.exhibition-studio-original img\s*\{[^}]*object-fit:\s*contain/);
  assert.match(
    css,
    /\[data-studio-ready="true"\][^{]*\.exhibition-studio-original img\s*\{[^}]*opacity:\s*0/,
  );
});

test("the regular gallery keeps its original enlargement link without a room or mode-readiness wrapper", () => {
  const source = read("src/components/gallery/gallery-page.tsx");
  assert.doesNotMatch(source, /ExhibitionStudio|useUltraArtworkReady|data-ultra-artwork-ready/);
  const link = source.match(/<a\s+className="gallery-feature-open"[\s\S]*?<\/a>/)?.[0];
  assert.ok(link, "the featured work is a native enlargement link");
  assert.match(link, /href=\{print\.full\}/);
  assert.match(link, /onClick=\{\(event\) => openWork\(event, print\)\}/);
  assert.match(link, /aria-haspopup="dialog"\s+aria-controls="gallery-viewer"/);
  // The current frame receives the regular responsive print. The previous
  // one may retain the same work's recovered image without a broken srcset.
  assert.match(source, /src: featured\.category === "community" \? featured\.full : featured\.medium,\s+srcSet: featured\.fullSrcSet \?\? featured\.srcSet,/);
  assert.match(source, /const print = allArtworks\.find\(\(work\) => work\.id === artwork\.id\);\s+if \(!print\) return null;/);
  assert.match(source, /src=\{artwork\.src\}\s+srcSet=\{artwork\.srcSet\}\s+sizes=\{galleryStageSizes\(print\.width, print\.height\)\}/);
  assert.match(source, /width=\{print\.width\}\s+height=\{print\.height\}/);
  assert.match(source, /to="\/exhibition"\s+search=\{\{ work: featured\.id \}\}/);
});

// Geometry/lifecycle tests deliberately do not certify visual photorealism. That
// requires inspection of both actual rendered angles and the deployed browser.
