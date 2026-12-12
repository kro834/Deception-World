import { buildNoiseTable, NOISE_SIZE } from "./rexonance-fire/fire-noise.js";
import { buildMaxFireField, MAX_FIRE_FRAGMENT } from "./rexonance-max-fire-shader.js";

const ATTRIBUTES = {
  alpha: true,
  premultipliedAlpha: true,
  antialias: false,
  depth: false,
  stencil: false,
  preserveDrawingBuffer: false,
  powerPreference: "low-power",
};
const TRIANGLE = new Float32Array([-1, -1, 3, -1, -1, 3]);
const VERTEX = `
attribute vec2 position;
varying highp vec2 uv;
void main() {
  uv = vec2(position.x * .5 + .5, .5 - position.y * .5);
  gl_Position = vec4(position, 0., 1.);
}`;

let noise;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("MAX fire shader unavailable");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  gl.deleteShader(shader);
  throw new Error("MAX fire shader could not compile");
}

function link(gl) {
  let vertex;
  let fragment;
  let program;
  try {
    vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
    fragment = compile(gl, gl.FRAGMENT_SHADER, MAX_FIRE_FRAGMENT);
    program = gl.createProgram();
    if (!program) throw new Error("MAX fire program unavailable");
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw new Error("MAX fire program could not link");
    return program;
  } catch (error) {
    if (program) gl.deleteProgram(program);
    throw error;
  } finally {
    if (vertex) gl.deleteShader(vertex);
    if (fragment) gl.deleteShader(fragment);
  }
}

function bindTexture(gl, texture, unit, wrap) {
  gl.activeTexture(unit);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
}

/** A detached, premultiplied surface for the fire alone. The owner of the
 * transformation still draws the armour, floor light and the blast. */
export function createRexonanceMaxFireGL(doc, width, height, coarse) {
  if (typeof doc.defaultView?.HTMLCanvasElement !== "function") return null;
  const left = -0.185 * width;
  const top = -0.095 * height;
  const spanX = 1.37 * width;
  const spanY = 1.12 * height;
  const backingWidth = coarse ? 320 : 512;
  const backingHeight = Math.max(1, Math.round((backingWidth * spanY) / spanX));

  for (const version of ["webgl2", "webgl"]) {
    const canvas = doc.createElement("canvas");
    if (!(canvas instanceof doc.defaultView.HTMLCanvasElement)) return null;
    canvas.width = backingWidth;
    canvas.height = backingHeight;
    let gl;
    let program;
    let triangle;
    let field;
    let turbulence;
    let ready = false;
    let lost = false;
    let lastDraw = 0;
    let slowFrames = 0;
    const onLost = () => {
      lost = true;
    };
    const available = () => ready && !lost && !gl.isContextLost();
    const dispose = () => {
      ready = false;
      canvas.removeEventListener("webglcontextlost", onLost);
      try {
        if (gl && !gl.isContextLost()) {
          if (field) gl.deleteTexture(field);
          if (turbulence) gl.deleteTexture(turbulence);
          if (triangle) gl.deleteBuffer(triangle);
          if (program) gl.deleteProgram(program);
          gl.getExtension("WEBGL_lose_context")?.loseContext();
        }
      } finally {
        gl = null;
        canvas.width = canvas.height = 0;
      }
    };
    try {
      const candidate = canvas.getContext(version, ATTRIBUTES);
      if (typeof candidate?.FRAGMENT_SHADER !== "number") {
        dispose();
        continue;
      }
      gl = candidate;
      if (gl.isContextLost()) {
        dispose();
        continue;
      }
      canvas.addEventListener("webglcontextlost", onLost);
      program = link(gl);
      const position = gl.getAttribLocation(program, "position");
      const fieldMap = gl.getUniformLocation(program, "fieldMap");
      const noiseMap = gl.getUniformLocation(program, "noiseMap");
      const shape = gl.getUniformLocation(program, "shape");
      const stage = gl.getUniformLocation(program, "stage");
      const clock = gl.getUniformLocation(program, "clock");
      if (position < 0 || [fieldMap, noiseMap, shape, stage, clock].some((value) => value === null))
        throw new Error("MAX fire shader inputs unavailable");
      triangle = gl.createBuffer();
      field = gl.createTexture();
      turbulence = gl.createTexture();
      if (!triangle || !field || !turbulence) throw new Error("MAX fire buffers unavailable");
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, triangle);
      gl.bufferData(gl.ARRAY_BUFFER, TRIANGLE, gl.STATIC_DRAW);
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
      gl.enableVertexAttribArray(position);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      bindTexture(gl, field, gl.TEXTURE0, gl.CLAMP_TO_EDGE);
      bindTexture(gl, turbulence, gl.TEXTURE1, gl.REPEAT);
      noise ??= buildNoiseTable();
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        NOISE_SIZE,
        NOISE_SIZE,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        noise,
      );
      gl.uniform1i(fieldMap, 0);
      gl.uniform1i(noiseMap, 1);
      gl.viewport(0, 0, backingWidth, backingHeight);
      if (gl.getError() !== gl.NO_ERROR) throw new Error("MAX fire setup failed");

      return {
        available,
        register(body, at, cols, rows, core, floorY) {
          ready = false;
          try {
            const fieldImage = buildMaxFireField(body, at, cols, rows);
            gl.activeTexture(gl.TEXTURE0);
            gl.texImage2D(
              gl.TEXTURE_2D,
              0,
              gl.RGBA,
              fieldImage.width,
              fieldImage.height,
              0,
              gl.RGBA,
              gl.UNSIGNED_BYTE,
              fieldImage.data,
            );
            gl.uniform4f(shape, core[0] / width, core[1] / height, floorY / height, height / width);
            // Force the first draw while preparing the suit. A driver can
            // reject it without throwing. Never poll getError mid-animation.
            gl.uniform4f(stage, 0, 0, 0, 0);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            ready = gl.getError() === gl.NO_ERROR && !lost && !gl.isContextLost();
          } catch {
            // The existing CPU fire handles an unavailable field texture.
          }
          return ready;
        },
        draw(ctx, progress, seconds, floorLit, swell, roar, bounds) {
          if (!available()) return false;
          try {
            // Keep the full resolution on both phone and desktop. If even
            // 30 fps is out of reach for several frames, drop one tier once.
            // Measure the actual cadence, not a seekable animation clock.
            if (canvas.width === backingWidth) {
              const now = doc.defaultView.performance?.now() ?? 0;
              const elapsed = now - lastDraw;
              lastDraw = now;
              if (elapsed > 180 || elapsed < 1) slowFrames = 0;
              else slowFrames = Math.max(0, slowFrames + (elapsed > 35 ? 1 : -1));
              if (slowFrames >= 8) {
                canvas.width = coarse ? 192 : 288;
                canvas.height = Math.round((canvas.width * spanY) / spanX);
                gl.viewport(0, 0, canvas.width, canvas.height);
              }
            }
            gl.uniform4f(stage, progress, floorLit, swell, roar);
            gl.uniform1f(clock, seconds % 100);
            // One oversized triangle replaces the whole surface including air.
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            if (!available()) return false;
            ctx.save();
            try {
              if (bounds) {
                ctx.beginPath();
                ctx.rect(bounds[0], bounds[1], bounds[2] - bounds[0], bounds[3] - bounds[1]);
                ctx.clip();
              }
              ctx.globalCompositeOperation = "source-over";
              ctx.globalAlpha = 1;
              ctx.drawImage(canvas, left, top, spanX, spanY);
            } finally {
              ctx.restore();
            }
            return true;
          } catch {
            ready = false;
            return false;
          }
        },
        dispose,
      };
    } catch {
      dispose();
    }
  }
  return null;
}
