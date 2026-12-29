/** Decorative only: the command deck's links, text and focus remain ordinary DOM. */
export type CommandDeckRendererMode = "webgpu" | "2d" | "static";
export type CommandDeckRendererOptions = {
  economy?: boolean;
  maxDpr?: number;
  onRendererChange?: (mode: CommandDeckRendererMode) => void;
};

// Keep the optional WebGPU surface local; older DOM typings do not include it.
type GpuBuffer = { destroy(): void };
type GpuTexture = { createView(): unknown };
type GpuContext = {
  configure(options: object): void;
  getConfiguration?(): { format?: string; colorSpace?: string; toneMapping?: { mode?: string } } | null;
  unconfigure(): void;
  getCurrentTexture(): GpuTexture;
};
type GpuDevice = {
  lost: Promise<unknown>;
  queue: {
    writeBuffer(buffer: GpuBuffer, offset: number, data: Float32Array): void;
    submit(commands: unknown[]): void;
  };
  createBuffer(options: object): GpuBuffer;
  createShaderModule(options: object): unknown;
  createRenderPipelineAsync(
    options: object,
  ): Promise<{ getBindGroupLayout(index: number): unknown }>;
  createBindGroup(options: object): unknown;
  createCommandEncoder(): {
    beginRenderPass(options: object): {
      setPipeline(pipeline: unknown): void;
      setBindGroup(index: number, group: unknown): void;
      draw(count: number): void;
      end(): void;
    };
    finish(): unknown;
  };
  addEventListener(type: string, listener: EventListener): void;
  removeEventListener(type: string, listener: EventListener): void;
  destroy(): void;
};
type GpuApi = {
  requestAdapter(options: object): Promise<{ requestDevice(): Promise<GpuDevice> } | null>;
  getPreferredCanvasFormat(): string;
};
type Backend = { canvas: HTMLCanvasElement; draw(time: number): void; dispose(): void };
const COLORS = [
  [0.467, 0.851, 0.933],
  [0.749, 0.694, 0.949],
  [0.937, 0.557, 0.69],
];
const FINAL_AMBER_RGB = "255,198,116";
const PAINTS = COLORS.map((color, index) => {
  const rgb = color.map((channel) => Math.round(channel * 255)).join(",");
  return {
    rgb,
    grid: `rgba(${rgb},.042)`,
    ribbon: `rgba(${index === 2 ? FINAL_AMBER_RGB : rgb},${index === 2 ? "0.11" : "0.13"})`,
    brightRibbon: `rgba(${rgb},0.32)`,
    p3Ribbon: `color(display-p3 ${color.join(" ")} / .32)`,
  };
});
// A display's colour gamut and luminance range are independent. Only
// use extended samples if the actual surface accepted both settings.
type DeckOutput = "srgb" | "p3" | "extended";
function configureDeck(
  context: GpuContext,
  device: GpuDevice,
  preferred: string,
  requested: DeckOutput,
) {
  const base = { device, format: preferred, alphaMode: "premultiplied" };
  if (requested === "extended" && context.getConfiguration) {
    try {
      context.configure({
        ...base, format: "rgba16float", colorSpace: "display-p3", toneMapping: { mode: "extended" },
      });
      const config = context.getConfiguration();
      if (config?.format === "rgba16float" && config.colorSpace === "display-p3" &&
          config.toneMapping?.mode === "extended") {
        return { format: config.format, extended: true };
      }
    } catch { /* Older contexts may reject half-float canvases. */ }
  }
  if (requested !== "srgb") {
    try {
      context.configure({ ...base, colorSpace: "display-p3" });
      return { format: preferred, extended: false };
    } catch { /* Keep the ordinary canvas format available. */ }
  }
  context.configure(base);
  return { format: preferred, extended: false };
}

const MAX_PIXELS = 1_500_000;
const GPU_DEADLINE = 1800;
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));

const SHADER = /* wgsl */ `
struct Uniforms { size: vec2f, time: f32, scene: f32, pulse: vec2f, age: f32, extended: f32 };
@group(0) @binding(0) var<uniform> u: Uniforms;
struct Vertex { @builtin(position) position: vec4f };
@vertex fn vertex(@builtin(vertex_index) i: u32) -> Vertex {
  var points = array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3));
  var out: Vertex; out.position=vec4f(points[i],0,1); return out;
}
fn hash(p: vec2f) -> f32 { return fract(sin(dot(p,vec2f(127.1,311.7)))*43758.5453); }
@fragment fn fragment(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let uv=p.xy/u.size;
  let aspect=u.size.x/u.size.y;
  let drift=sin(u.time*.11)*.009;
  let q=vec2f((uv.x-.5)*aspect+drift,uv.y-.5);
  var accent=vec3f(.467,.851,.933);
  if (u.scene>.5) { accent=vec3f(.749,.694,.949); }
  if (u.scene>1.5) { accent=vec3f(.937,.557,.690); }
  let secondary=mix(accent,vec3f(1.,.776,.455),step(1.5,u.scene)*.62);
  // Open diagonal sheets and long light ribbons, never a central sphere.
  let sweep=q.y+q.x*.24;
  let ribbon=exp(-abs(sweep-.19-sin(q.x*3.+u.time*.19)*.055)*90.)*.24;
  let ribbon2=exp(-abs(sweep+.27+sin(q.x*2.-u.time*.13)*.04)*150.)*.12;
  let glass=(1.-smoothstep(.2,.65,abs(sweep)))*.016;
  let reflection=exp(-abs(sweep+.02-sin(u.time*.09)*.015)*9.)*.015;
  let edge=exp(-abs(abs(sweep)-.38)*190.)*.12;
  let horizon=exp(-abs(q.y-.27)*38.)*.04;
  // A sparse, slow star flow; fixed intensity avoids flashing.
  let field=vec2f(uv.x*95.+u.time*.32,uv.y*65.);
  let cell=floor(field);
  let distanceToStar=length(fract(field)-.5);
  let seed=hash(cell);
  let star=pow(max(0.,1.-distanceToStar*2.),9.)*step(.991,seed)*.42;
  let floorDepth=uv.y-.48;
  let depth=max(.08,floorDepth);
  let gridUV=vec2f(q.x/depth*2.,1./depth*.8-u.time*.018);
  let gridLine=1.-smoothstep(.0,.025,min(abs(fract(gridUV.x)-.5),abs(fract(gridUV.y)-.5)));
  let grid=gridLine*smoothstep(.08,.4,floorDepth)*.035;
  let delta=(uv-u.pulse)*vec2f(aspect,1.);
  let radius=max(0.,.55-u.age*.42);
  let convergence=exp(-abs(length(delta)-radius)*100.)*max(0.,1.-u.age/1.3)*.2;
  let vignette=clamp(1.-length(q)*.52,.2,1.);
  let silver=vec3f(.72,.76,.82);
  let color=(accent*(ribbon+convergence)+secondary*ribbon2+silver*(edge+glass+reflection)+vec3f(horizon+star+grid))*vignette;
  let alpha=clamp(max(color.r,max(color.g,color.b)),0.,.7);
  let layer=vec4f(min(color,vec3f(alpha)),alpha);
  if (u.extended < .5) { return layer; }
  // The tall print hides most of the sky on a phone. Keep its few
  // specular cores in the margins, away from the reader and the controls.
  // Use backing pixels for their falloff so they stay round on rotation.
  let portrait=1.-smoothstep(.62,.94,aspect);
  let sky=smoothstep(.35,.51,uv.x)*smoothstep(.12,.26,uv.y)*(1.-smoothstep(.55,.72,uv.y));
  let dist=length((fract(field)-.5)*u.size/vec2f(95.,65.));
  let skyLight=(1.-portrait)*step(.994,seed)*sky*(1.-smoothstep(.47,1.65,dist));
  let margin=min(uv.x,1.-uv.x);
  var rim=0.;
  var penumbra=0.;
  if (margin<.065 && uv.y>.18 && uv.y<.7) {
    let side=step(.5,uv.x);
    let row=(uv.y-.18)*6.+side*.31;
    let offset=.022+drift+fract(floor(row)*.618+side*.42)*.012;
    let radial=length(vec2f(margin-offset,(fract(row)-.5)/6.)*u.size);
    let mask=mix(side,1.,portrait)*smoothstep(.18,.205,uv.y)*(1.-smoothstep(.645,.7,uv.y));
    rim=mask*(1.-smoothstep(.50,1.62,radial));
    penumbra=mask*.1*(1.-smoothstep(.8,5.,radial));
  }
  // No global exposure adjustment. Only the core can exceed SDR white,
  // with a gentler shoulder at phone viewing distances.
  let glint=mix(vec3f(1.22-.06*portrait),accent,.13);
  let base=layer*.38;
  let halo=vec4f(accent,1.)*penumbra;
  return mix(base+halo*(1.-base.a),vec4f(glint,1.),max(skyLight,rim));
}`;

export function mountCommandDeckRenderer(
  host: HTMLElement,
  options: CommandDeckRendererOptions = {},
) {
  const defaultView = host.ownerDocument.defaultView;
  if (!defaultView) return { setScene() {}, pulse() {}, setPaused() {}, dispose() {} };
  const win = defaultView;
  const doc = host.ownerDocument;
  const media = win.matchMedia?.("(prefers-reduced-motion: reduce)");
  const gamut = win.matchMedia?.(
    // A visitor on an Adobe RGB monitor can ask for these colours (colour-range.ts).
    `${doc.documentElement?.dataset?.colourRange === "wide" ? "" : "(color-gamut: p3) and "}(forced-colors: none) and (prefers-contrast: no-preference)`,
  );
  const range = win.matchMedia?.("(dynamic-range: high)");
  const output = (): DeckOutput =>
    options.economy || !gamut?.matches ? "srgb" : range?.matches && !media?.matches ? "extended" : "p3";
  let profile = output();
  let disposed = false,
    paused = false,
    intersecting = true,
    scene = 0;
  let width = 1,
    height = 1,
    frame = 0,
    lastTime = 0,
    elapsed = 0;
  let pulseX = 0.5,
    pulseY = 0.5,
    pulseAt = -10;
  let backend: Backend | null = null;
  let pendingCleanup: (() => void) | null = null;
  let rendererMode: CommandDeckRendererMode = "static";
  let gpuRequested = false;
  let gpuExpired = false;
  let gpuTimer = 0;
  const canvases = new Set<HTMLCanvasElement>();
  // WebKit keeps a removed canvas's pixels until the element is collected.
  // Give them back at once: the 2D stage is replaced within a second.
  const discard = (canvas: HTMLCanvasElement) => {
    canvas.remove();
    canvases.delete(canvas);
    canvas.width = canvas.height = 0;
  };
  const isStill = () => !!options.economy || !!media?.matches;
  const active = () => !disposed && !paused && intersecting && !doc.hidden;
  const makeCanvas = () => {
    const canvas = doc.createElement("canvas");
    canvas.className = "command-deck-renderer";
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;display:block";
    canvas.width = width;
    canvas.height = height;
    canvases.add(canvas);
    return canvas;
  };
  const report = (mode: CommandDeckRendererMode) => {
    rendererMode = mode;
    host.dataset.renderer = mode;
    options.onRendererChange?.(mode);
  };
  const stop = () => {
    if (frame) win.cancelAnimationFrame(frame);
    frame = 0;
    lastTime = 0;
  };
  function draw(now: number) {
    frame = 0;
    if (!active() || !backend) return;
    if (lastTime && !isStill()) elapsed += Math.min(64, Math.max(0, now - lastTime)) / 1000;
    lastTime = now;
    try {
      backend.draw(elapsed);
    } catch {
      if (rendererMode === "webgpu") fallback();
      else {
        backend?.dispose();
        backend = null;
        report("static");
      }
    }
    if (active() && backend && !isStill() && !frame) frame = win.requestAnimationFrame(draw);
  }
  function refresh() {
    stop();
    if (disposed) return;
    // The element can disappear before a motion preference event reaches
    // this listener. Also reconcile on pause, resize and resume, never in
    // the draw loop. Only a live GPU can request a replacement device.
    const next = output();
    if (profile !== next) {
      profile = next;
      if (rendererMode === "webgpu") gpuRequested = false;
      fallback();
      return;
    }
    if (!active()) return;
    if (backend) frame = win.requestAnimationFrame(draw);
    if (!gpuRequested && !isStill()) {
      gpuRequested = true;
      void Promise.resolve().then(tryGpu);
    }
  }
  function attachBackend(next: Backend, mode: CommandDeckRendererMode) {
    if (disposed) {
      next.dispose();
      return;
    }
    const old = backend;
    backend = next;
    host.append(next.canvas);
    old?.dispose();
    report(mode);
    refresh();
  }
  function fallback() {
    if (disposed) return;
    stop();
    backend?.dispose();
    backend = null;
    const canvas = makeCanvas();
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      if (profile !== "srgb") {
        try { ctx = canvas.getContext("2d", { alpha: true, colorSpace: "display-p3" }); }
        catch { /* Fall through to the portable canvas. */ }
      }
      ctx ??= canvas.getContext("2d", { alpha: true });
    } catch {
      /* Static CSS remains. */
    }
    if (!ctx) {
      canvas.remove();
      canvases.delete(canvas);
      report("static");
      refresh();
      return;
    }
    const context = ctx;
    const wide = context.getContextAttributes?.().colorSpace === "display-p3";
    // The glass only changes on a new selection or backing-store resize.
    // Retain just one gradient; never allocate a second full-size surface.
    let glass: CanvasGradient | undefined;
    let glassWidth = 0, glassHeight = 0, glassScene = -1;
    attachBackend(
      {
        canvas,
        draw(time) {
          context.clearRect(0, 0, width, height);
          const paint = PAINTS[scene];
          if (!glass || glassScene !== scene || glassWidth !== width || glassHeight !== height) {
            glass = context.createLinearGradient(0, 0, width, height);
            glass.addColorStop(0, `rgba(${paint.rgb},0)`);
            glass.addColorStop(0.5, `rgba(${paint.rgb},.09)`);
            glass.addColorStop(1, `rgba(${scene === 2 ? FINAL_AMBER_RGB : paint.rgb},0)`);
            glassWidth = width;
            glassHeight = height;
            glassScene = scene;
          }
          context.fillStyle = glass;
          context.beginPath();
          context.moveTo(-width * 0.1, height * 0.43);
          context.lineTo(width * 1.1, height * 0.14);
          context.lineTo(width * 1.1, height * 0.61);
          context.lineTo(-width * 0.1, height * 0.9);
          context.closePath();
          context.fill();
          // A silver seam separates the glass layers from the dark metal stage.
          context.beginPath();
          context.moveTo(-width * 0.1, height * 0.43);
          context.lineTo(width * 1.1, height * 0.14);
          context.strokeStyle = "rgba(220,228,238,.14)";
          context.lineWidth = Math.max(1, width / 1400);
          context.stroke();
          context.strokeStyle = paint.grid;
          context.lineWidth = Math.max(0.5, width / 1800);
          for (let i = -6; i <= 6; i++) {
            context.beginPath();
            context.moveTo(width * 0.5 + i * width * 0.012, height * 0.62);
            context.lineTo(width * 0.5 + i * width * 0.19, height);
            context.stroke();
          }
          for (let i = 1; i <= 5; i++) {
            const floorY = height * (0.62 + (i / 5) ** 2 * 0.38);
            context.beginPath();
            context.moveTo(0, floorY);
            context.lineTo(width, floorY);
            context.stroke();
          }
          for (let band = 0; band < 3; band++) {
            context.beginPath();
            for (let n = 0; n <= 48; n++) {
              const x = (n / 48) * width;
              const y =
                height * (0.35 + band * 0.19) -
                x * 0.15 +
                Math.sin((n / 48) * 5 + time * 0.17 + band) * height * 0.025;
              if (n) context.lineTo(x, y);
              else context.moveTo(x, y);
            }
            context.strokeStyle = band === 1 ? (wide ? paint.p3Ribbon : paint.brightRibbon) : paint.ribbon;
            context.lineWidth = Math.max(1, width / 1200);
            context.stroke();
          }
          context.fillStyle = "rgba(224,230,238,.28)";
          for (let i = 0; i < 52; i++) {
            const x = (((i * 137.51 + time * 2.8) % 1000) / 1000) * width;
            const y = (((i * 293.31) % 1000) / 1000) * height;
            context.fillRect(x, y, Math.max(1, width / 1200), Math.max(1, height / 900));
          }
          const age = time - pulseAt;
          if (age >= 0 && age < 1.3) {
            context.beginPath();
            context.arc(
              pulseX * width,
              pulseY * height,
              Math.max(0, 0.55 - age * 0.42) * height,
              0,
              Math.PI * 2,
            );
            context.strokeStyle = `rgba(${paint.rgb},${(1 - age / 1.3) * 0.35})`;
            context.stroke();
          }
        },
        dispose() {
          discard(canvas);
        },
      },
      "2d",
    );
  }
  const resize = () => {
    if (disposed) return;
    const box = host.getBoundingClientRect();
    const dpr = clamp(options.maxDpr ?? 1.5, 0.5, 2);
    const scale = Math.min(
      win.devicePixelRatio || 1,
      dpr,
      Math.sqrt(MAX_PIXELS / Math.max(1, box.width * box.height)),
    );
    const nextWidth = Math.max(1, Math.round(box.width * scale));
    const nextHeight = Math.max(1, Math.round(box.height * scale));
    if (width === nextWidth && height === nextHeight) return;
    width = nextWidth;
    height = nextHeight;
    for (const canvas of canvases) {
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
    }
    refresh();
  };
  const resizeObserver = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
  const intersectionObserver =
    typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver(([entry]) => {
          intersecting = entry?.isIntersecting ?? false;
          refresh();
        })
      : null;
  resizeObserver?.observe(host);
  intersectionObserver?.observe(host);
  win.addEventListener("resize", resize, { passive: true });
  doc.addEventListener("visibilitychange", refresh);
  for (const query of [gamut, range, media]) query?.addEventListener?.("change", refresh);
  resize();
  fallback();

  // The DOM and 2D background are already usable before any adapter work starts.
  async function tryGpu() {
    const gpu = (win!.navigator as Navigator & { gpu?: GpuApi }).gpu;
    // Recheck every asynchronous boundary. Temporary suspension permits a
    // fresh attempt on return. Device loss, errors and timeouts keep 2D.
    const stillNeeded = () => {
      if (disposed || gpuExpired) return false;
      if (active() && !isStill()) return true;
      gpuRequested = false;
      return false;
    };
    if (!gpu || !stillNeeded()) return;
    let candidate: HTMLCanvasElement | null = null;
    let buffer: GpuBuffer | null = null;
    let context: GpuContext | null = null;
    let device: GpuDevice | null = null;
    let activated = false;
    const onError = () => {
      if (activated && !disposed) fallback();
      else {
        gpuExpired = true;
        cleanup();
      }
    };
    const cleanup = () => {
      device?.removeEventListener("uncapturederror", onError);
      try {
        context?.unconfigure();
      } catch {
        /* A lost context may already be unconfigured. */
      }
      buffer?.destroy();
      device?.destroy();
      if (candidate) {
        discard(candidate);
      }
      buffer = null;
      device = null;
      context = null;
      candidate = null;
    };
    pendingCleanup = cleanup;
    gpuTimer = win!.setTimeout(() => {
      gpuExpired = true;
      cleanup();
      pendingCleanup = null;
    }, GPU_DEADLINE);
    try {
      const adapter = await gpu.requestAdapter({ powerPreference: "low-power" });
      if (!adapter || !stillNeeded()) return;
      device = await adapter.requestDevice();
      if (!stillNeeded()) {
        cleanup();
        return;
      }
      device.addEventListener("uncapturederror", onError);
      candidate = makeCanvas();
      context = candidate.getContext("webgpu") as unknown as GpuContext | null;
      if (!context) throw new Error("No GPU canvas context");
      const requested = profile;
      const { format, extended } = configureDeck(context, device, gpu.getPreferredCanvasFormat(), requested);
      if (extended) candidate.dataset.range = "extended";
      buffer = device.createBuffer({ size: 32, usage: 0x40 | 0x08 }); // UNIFORM | COPY_DST
      const module = device.createShaderModule({ code: SHADER });
      const pipeline = await device.createRenderPipelineAsync({
        layout: "auto",
        vertex: { module, entryPoint: "vertex" },
        fragment: { module, entryPoint: "fragment", targets: [{ format }] },
        primitive: { topology: "triangle-list" },
      });
      if (!stillNeeded()) {
        cleanup();
        return;
      }
      if (profile !== requested) {
        cleanup();
        gpuRequested = false;
        refresh();
        return;
      }
      const group = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [{ binding: 0, resource: { buffer } }],
      });
      const gpuDevice = device,
        gpuContext = context,
        uniforms = buffer;
      const data = new Float32Array(8);
      data[7] = extended ? 1 : 0;
      const gpuBackend: Backend = {
        canvas: candidate,
        draw(time) {
          data[0] = width;
          data[1] = height;
          data[2] = time;
          data[3] = scene;
          data[4] = pulseX;
          data[5] = pulseY;
          data[6] = time - pulseAt;
          gpuDevice.queue.writeBuffer(uniforms, 0, data);
          const encoder = gpuDevice.createCommandEncoder();
          const pass = encoder.beginRenderPass({
            colorAttachments: [
              {
                view: gpuContext.getCurrentTexture().createView(),
                clearValue: { r: 0, g: 0, b: 0, a: 0 },
                loadOp: "clear",
                storeOp: "store",
              },
            ],
          });
          pass.setPipeline(pipeline);
          pass.setBindGroup(0, group);
          pass.draw(3);
          pass.end();
          gpuDevice.queue.submit([encoder.finish()]);
        },
        dispose: cleanup,
      };
      gpuBackend.draw(elapsed); // Mark WebGPU only after configuration, compilation and first submission.
      activated = true;
      pendingCleanup = null;
      win!.clearTimeout(gpuTimer);
      gpuTimer = 0;
      attachBackend(gpuBackend, "webgpu");
      void gpuDevice.lost.then(() => {
        if (!disposed && backend === gpuBackend) fallback();
      }, onError);
    } catch {
      cleanup(); /* Existing 2D canvas remains available during initialization failure. */
    } finally {
      if (!activated) {
        pendingCleanup = null;
        win!.clearTimeout(gpuTimer);
        gpuTimer = 0;
      }
    }
  }
  return {
    setScene(index: number) {
      if (disposed) return;
      scene = clamp(Math.round(Number.isFinite(index) ? index : 0), 0, 2);
      refresh();
    },
    pulse(x?: number, y?: number) {
      if (disposed || isStill()) return;
      const box = host.getBoundingClientRect();
      pulseX = clamp((x ?? box.width * 0.5) / Math.max(1, box.width), 0, 1);
      pulseY = clamp((y ?? box.height * 0.5) / Math.max(1, box.height), 0, 1);
      pulseAt = elapsed;
      refresh();
    },
    setPaused(value: boolean) {
      if (disposed) return;
      paused = value;
      refresh();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      gpuExpired = true;
      stop();
      win.clearTimeout(gpuTimer);
      pendingCleanup?.();
      pendingCleanup = null;
      backend?.dispose();
      backend = null;
      for (const canvas of [...canvases]) discard(canvas);
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      win.removeEventListener("resize", resize);
      doc.removeEventListener("visibilitychange", refresh);
      for (const query of [gamut, range, media]) query?.removeEventListener?.("change", refresh);
      delete host.dataset.renderer;
    },
  };
}
