import { prepareFittedUndersuit, type FittedLimb } from "./fitted-undersuit.ts";
import type { NaniteSkinLayer } from "./nanite-skin.ts";
import type {
  RexonanceAssemblyGeneration,
  RexonanceAssemblyGenerationLayer,
} from "./rexonance-resonance.js";

type Input = Parameters<RexonanceAssemblyGeneration["prepare"]>[0];
type Generation = {
  prepare(input: Input): Generator<undefined, NaniteSkinLayer | null, unknown>;
};

// These riders share a registered front-facing wearer. In the hand rows its
// fingers lie in the outer thirds, separate from the thighs. A whole-figure
// matte would keep bare toes wherever a cape hangs behind the boot.
function limbWindows({
  pieces,
  size: { width, height },
}: Pick<Input, "pieces" | "size">): FittedLimb[] {
  const windows: FittedLimb[] = [];
  for (const side of ["l", "r"]) {
    for (const group of ["arms", "legs"] as const) {
      const limb = pieces.filter((p) => p.group === group && p.id.endsWith("-" + side));
      if (!limb.length) continue;
      const hand = group === "arms";
      const w = hand ? Math.floor(width * 0.32) : Math.ceil(width / 2);
      const x = side === "l" ? 0 : width - w;
      const top = Math.floor(height * (hand ? 0.4 : 0.67));
      const bottom = hand ? Math.ceil(height * 0.6) : height;
      windows.push({ pieces: limb, group, x, y: top, w, h: bottom - top });
    }
  }
  return windows;
}

/** Keep the base assembly's wearer inside its armour as it seats. On Ultra
 * the rider's existing form effect runs from the buckled wearer to the
 * selected painting, on the full assembly clock. */
export function withFittedFormGeneration(
  base: Generation,
  tone: string,
  intermediateForms: Readonly<Record<string, string>> = {},
): RexonanceAssemblyGeneration {
  return {
    overlay: false,
    *prepare(input) {
      const layer = yield* base.prepare(input);
      if (!layer) return null;
      let fit: { undersuitAt(progress: number): CanvasImageSource; release(): void } | undefined;
      let dressed: HTMLCanvasElement | null = null;
      let dressedReady = false;
      let lastDriver: CanvasImageSource | null | undefined;
      const directForms = [
        "ultra",
        ...Object.keys(intermediateForms).filter((key) => key !== "ultra"),
      ];
      let transferred = false;
      const { width, height } = input.size;
      function release() {
        fit?.release();
        if (dressed) dressed.width = dressed.height = 0;
        dressed = null;
        layer?.release();
      }
      try {
        fit = yield* prepareFittedUndersuit(
          input.document,
          input.undersuit,
          input.unlit,
          input.size,
          layer.field,
          input.atlas ? { atlas: input.atlas, limbs: limbWindows(input) } : undefined,
        );
        const selectedForm: NonNullable<RexonanceAssemblyGenerationLayer["selectedForm"]> = {
          key: directForms,
          intermediateForms,
          draw(ctx, progress, wearer, driver, target, sheets, formKey = "ultra") {
            if (!target || progress < 0.08) {
              ctx.drawImage(wearer, 0, 0, width, height);
              if (driver) ctx.drawImage(driver, 0, 0, width, height);
              return;
            }
            if (progress >= 0.94) {
              ctx.drawImage(target, 0, 0, width, height);
              return;
            }
            if (!dressed || lastDriver !== driver) {
              dressed ??= Object.assign(input.document.createElement("canvas"), { width, height });
              const paint = dressed.getContext("2d");
              dressedReady = Boolean(paint);
              if (paint) {
                paint.clearRect(0, 0, width, height);
                paint.drawImage(wearer, 0, 0, width, height);
                if (driver) paint.drawImage(driver, 0, 0, width, height);
              }
              lastDriver = driver;
            }
            if (!dressedReady) {
              ctx.drawImage(wearer, 0, 0, width, height);
              if (driver) ctx.drawImage(driver, 0, 0, width, height);
              ctx.save();
              ctx.globalAlpha = (progress - 0.08) / (0.94 - 0.08);
              ctx.drawImage(target, 0, 0, width, height);
              ctx.restore();
              return;
            }
            const intermediate = intermediateForms[formKey];
            const body = intermediate && sheets?.[intermediate];
            const interfacePhase = Boolean(body && progress >= 0.72);
            const from = interfacePhase && body ? body : dressed;
            const to = body && !interfacePhase ? body : target;
            const start = interfacePhase ? 0.72 : 0.08;
            const end = body && !interfacePhase ? 0.72 : 0.94;
            const u = Math.min(1, Math.max(0, (progress - start) / (end - start)));
            const key = body && !interfacePhase ? intermediate : formKey;
            const sourceKey = interfacePhase ? intermediate : "undersuit";
            ctx.save();
            if (
              !layer.form(
                ctx,
                from,
                to,
                sourceKey,
                key,
                u,
                tone,
                false,
                ctx.getTransform().a || 1,
                input.document.defaultView?.devicePixelRatio || 1,
              )
            ) {
              ctx.globalAlpha = 1 - u;
              ctx.drawImage(from, 0, 0, width, height);
              ctx.globalAlpha = u;
              ctx.drawImage(to, 0, 0, width, height);
            }
            ctx.restore();
          },
        };
        transferred = true;
        return {
          draw: layer.draw,
          form: layer.form,
          undersuitAt: fit.undersuitAt,
          selectedForm,
          release,
        };
      } finally {
        if (!transferred) release();
      }
    },
  };
}
