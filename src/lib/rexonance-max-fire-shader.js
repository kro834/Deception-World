import { RAMP_SOOTY } from "./rexonance-fire/fire-tuning.js";

// Register the two suits once, with air around them. For every texel, keep
// the cost of rising from the nearest fuel and that source's ignition time.
// Heat climbs more readily than it spreads sideways. The last two channels
// retain the local front and silhouette for the layer touching the armour.
export function buildMaxFireField(body, at, cols, rows) {
  const pad = Math.ceil(cols * 0.185);
  const head = Math.ceil(rows * 0.095);
  const width = cols + 2 * pad;
  const height = head + rows + Math.ceil(rows * 0.025);
  const data = new Uint8Array(width * height * 4);
  const cost = new Float32Array(width);
  const source = new Float32Array(width);
  cost.fill(cols);
  for (let y = height - 1; y >= 0; y--) {
    const row = y - head;
    for (let x = 0; x < width; x++) {
      const col = x - pad;
      const i = row * cols + col;
      if (row >= 0 && row < rows && col >= 0 && col < cols && body[i]) {
        cost[x] = 0;
        source[x] = at[i];
      } else {
        cost[x]++;
        if (x > 0 && cost[x - 1] + 2.6 < cost[x]) {
          cost[x] = cost[x - 1] + 2.6;
          source[x] = source[x - 1];
        }
      }
    }
    for (let x = width - 1; x >= 0; x--) {
      if (x + 1 < width && cost[x + 1] + 2.6 < cost[x]) {
        cost[x] = cost[x + 1] + 2.6;
        source[x] = source[x + 1];
      }
      const i =
        Math.max(0, Math.min(rows - 1, row)) * cols + Math.max(0, Math.min(cols - 1, x - pad));
      const o = (y * width + x) * 4;
      data[o] = Math.round(255 * Math.min(1, cost[x] / cols));
      data[o + 1] = Math.round(510 * source[x]);
      data[o + 2] = Math.round(510 * at[i]);
      data[o + 3] = cost[x] === 0 ? 255 : 0;
    }
  }
  return { width, height, data };
}

// Use the same forest ramp as the CPU. The pale stop is reserved for the
// narrowest folds at the base of a flame and the reactor's white heat.
const colour = (i) =>
  `vec3(${RAMP_SOOTY[i]
    .slice(1)
    .map((n) => n.toFixed(3))
    .join(",")})`;

export const MAX_FIRE_FRAGMENT = `
precision highp float;
varying highp vec2 uv;
uniform sampler2D fieldMap;
uniform sampler2D noiseMap;
uniform vec4 shape; // reactor xy, floor y, height / width
uniform vec4 stage; // playhead, floor strength, swell, roar
uniform float clock;
const float TALL = 1040.0 / 571.0;

vec3 forest(float t) {
  vec3 c = mix(${colour(0)}, ${colour(1)}, smoothstep(0.0, 0.3, t));
  c = mix(c, ${colour(2)}, smoothstep(0.3, 0.60, t));
  c = mix(c, ${colour(3)}, smoothstep(0.6, 0.85, t));
  return mix(c, ${colour(4)}, smoothstep(0.85, 1.0, t));
}

void main() {
  // Work in the first suit's widths, with positive y towards the feet: the
  // figure's height sets the flames' size, however wide its painting is.
  // The wall clock moves only the texture. Seeking never needs a previous
  // frame.
  float wide = TALL / shape.w;
  float u = stage.x;
  // Before the blast the reactor draws the whole fire in (MAX_BLAST.draw):
  // every point shows the fire from further and further out, so it falls
  // into the chest from the hands and the feet, faster and faster.
  float pull = u < 0.58 ? smoothstep(0.44, 0.575, u) : 0.0;
  vec2 p = uv * vec2(1.37, 1.12) - vec2(0.185, 0.095);
  p = shape.xy + (p - shape.xy) * (1.0 + 7.5 * pull * pull * pull);
  vec2 st = (p + vec2(0.185, 0.095)) / vec2(1.37, 1.12);
  vec2 pos = p * vec2(wide, TALL);
  vec2 delta = (p - shape.xy) * vec2(wide, TALL);
  // The blast throws it out again (MAX_BLAST.burst): one ragged front from
  // the reactor, fast and slowing, its folds opening out with it.
  float since = clamp((u - 0.58) / 0.17, 0.0, 1.0);
  float thrown = 1.0 - pow(1.0 - since, 2.3);
  float far = length(delta);
  pos -= delta * 0.4 * thrown;
  float fade = 1.0 - smoothstep(0.66, 0.95, u);
  float surge = stage.z * 0.52 + stage.w * 0.43;
  float bloom = smoothstep(0.07, 0.24, u) * (1.0 - smoothstep(0.26, 0.44, u));
  float fan = (bloom + 0.84 * surge) * (1.0 - smoothstep(0.13, 0.65, abs(delta.y)));
  float side = clamp(delta.x * 4.0, -1.0, 1.0);

  vec2 size = vec2(0.095, 0.155);
  if (u < 0.35) {
    size.x += 0.34 * smoothstep(0.015, 0.188, u);
    size.y += 0.57 * smoothstep(0.0, 0.18, u);
  }
  // Until the front opens, only the envelope and the reactor can burn.
  // With noise in [-0.5, 0.5], the widest fold reaches <2.17 radii
  // sideways and the tip <1.72 radii up. Keep the heart below the base.
  if (u <= 0.19) {
    float reach = 3.1 * u + 0.021;
    if (abs(delta.x) > max(reach, 2.17 * size.x) ||
        delta.y > max(reach / 0.76, max(0.115, 0.43 * size.y)) ||
        delta.y < -max(reach / 0.76, 1.72 * size.y)) {
      gl_FragColor = vec4(0.0);
      return;
    }
  }

  // Slow rolling billows bend the path of the hot gas. Smaller, faster
  // folds travel through them, splitting and curling as they rise.
  vec4 roll = texture2D(noiseMap, pos * vec2(0.86, 0.62) + vec2(0.0, clock * 0.27)) - 0.5;
  vec4 eddy = texture2D(noiseMap, pos * vec2(1.24, 0.77) + vec2(0.18 * roll.g, clock * 0.37)) - 0.5;
  float curl = roll.r + 0.53 * roll.g + 0.29 * eddy.b;
  float plume = roll.g * 0.76 + roll.r + eddy.r * 0.51;
  vec2 bend = vec2(curl * 0.31 + eddy.g * 0.10, 0.16 * plume + eddy.b * 0.052);
  vec4 threads = texture2D(noiseMap, pos * vec2(2.1, 0.68) + bend + vec2(0.0, clock * 0.49)) - 0.5;
  float twist = dot(threads, vec4(1.0, 0.63, 0.36, 0.18));
  float fine = eddy.a * 0.12 + roll.b * 0.19;

  // Push a broad wave out from the chest as the armour catches. Read the
  // field both on the surface and upstream so the roots stay attached.
  vec4 surface = texture2D(fieldMap, st) * vec4(wide, 1.0, 1.0, 1.0);
  float distanceUp = smoothstep(0.0, 0.35, surface.r);
  vec2 offset = vec2(0.21 * curl + 0.055 * twist - side * fan * 0.17,
                     0.09 * plume + 0.06 * twist + 0.075 * fan) / vec2(wide, TALL);
  vec4 lifted = texture2D(fieldMap, st + offset * (0.18 + 0.82 * distanceUp) * fade)
              * vec4(wide, 1.0, 1.0, 1.0);
  float age = u - 0.025 - surface.b * 0.5;
  float caught = smoothstep(0.0, 0.10, age);
  // Give the front time to reach the shoulders before a crest can
  // break away. At full burn the lift is free to spread into the air.
  float travel = max(lifted.r, surface.r * 0.45) * (1.0 - smoothstep(0.22, 0.43, u));
  float feed = smoothstep(0.025, 0.125, u - lifted.g * 0.5 - 0.32 * travel);
  float edge = 1.0 - smoothstep(0.075, 0.18, age);
  float reach = (0.31 + surge * 0.31 + 0.08 * bloom + 0.2 * plume) * (0.35 + 0.65 * fade);
  float air = feed * (1.0 - smoothstep(0.0, max(0.07, reach), lifted.r));
  float skin = caught * surface.a;
  float heat = max(air, skin * 0.9) * (0.69 + 0.13 * edge + 0.14 * surge + 0.12 * plume);

  // A close, hot fold of fire rises straight out of the reactor. Its
  // texture grows with it, then rolls over the shoulders into the main
  // sheet. The root stays attached even at a trough in the turbulence.
  float root = 0.0;
  if (u < 0.35) {
    // Keep stray crests inside the advancing front until it opens out.
    float envelope = length(delta * vec2(1.04, 0.76));
    heat *= 1.0 - smoothstep(1.8 * u, 3.1 * u + 0.02, envelope)
                  * (1.0 - smoothstep(0.19, 0.31, u));
    float kindling = smoothstep(0.0, 0.036, u) * (1.0 - smoothstep(0.19, 0.35, u));
    vec2 flame = vec2(delta.x, -delta.y) / size;
    vec4 lick = texture2D(noiseMap, flame * vec2(0.33, -0.21)
                       + vec2(0.13 * curl, clock * 0.58)) - 0.5;
    float lift = clamp(flame.y, 0.0, 1.0);
    float fold = lick.r + 0.52 * lick.g + 0.27 * lick.b;
    float across = abs(flame.x + (0.13 + 0.52 * lift) * (fold + curl * 0.61));
    float crest = flame.y + 0.4 * across - 0.55 * fold - 0.16 * twist;
    float crown = 1.0 - smoothstep(0.39, 1.04, crest);
    float wings = 1.0 - smoothstep(0.25, 1.0, across - lift * 0.21);
    float base = smoothstep(-0.36, 0.04, flame.y - 0.16 * across + 0.07 * fold);
    float heart = 1.0 - smoothstep(0.0, 1.0, length(delta / vec2(0.093, 0.113)));
    float tongue = (1.0 - smoothstep(0.08, 0.53, across + 0.23 * lift - 0.18 * lick.b))
                 * (1.0 - smoothstep(0.22, 0.76, crest)) * base;
    root = kindling * max(heart, tongue * 0.88);
    float jet = kindling * wings * crown * base;
    heat = max(heat, max(root * 1.05, jet * (1.02 + 0.22 * fold)));
    twist = mix(twist, 0.8 * fold + 0.48 * twist, min(1.0, 1.8 * jet));
  }

  // The floor spreads from the soles, lifting into the very same flow.
  float above = (shape.z - p.y) * TALL;
  float foot = abs(delta.x + above * curl * 0.42);
  float soles = abs(foot - 0.26);
  float floorFire = stage.y * (1.0 - smoothstep(0.21 * stage.y, 0.29 + 0.2 * stage.y, foot));
  floorFire *= smoothstep(0.32, 0.44, u) * (1.0 - smoothstep(0.055, 0.24, soles)
               * (1.0 - smoothstep(0.39, 0.48, u)));
  floorFire *= 1.0 - smoothstep(0.0, max(0.06, 0.23 + 0.17 * plume + 0.13 * surge), above);
  heat = max(heat, floorFire * 0.78);

  // After the blast MAX stands clear of it: what the front has passed burns
  // on behind him and off his outline, never over him, and nothing burns
  // where the front has not been yet. The front itself is the hottest.
  if (u >= 0.58) {
    float front = 0.06 + 1.75 * thrown;
    float edgeOf = far + 0.2 * curl + 0.07 * twist;
    float inside = 1.0 - smoothstep(front - 0.09, front + 0.03, edgeOf);
    float shell = inside * smoothstep(front - 0.46, front - 0.05, edgeOf)
                * (1.0 - smoothstep(0.4, 1.0, since));
    heat *= inside * (1.0 - 0.96 * surface.a) * (1.0 + 0.34 * stage.w);
    heat = max(heat, shell * (1.12 - 0.5 * surface.a * since));
    // It burns out in tongues well before the sheet ends, rounded above: its
    // outline is the flames', never the sheet's.
    vec2 room = vec2(min(uv.x, 1.0 - uv.x) * 1.37 * wide, uv.y * 1.12 * TALL);
    vec2 near = max(vec2(0.0), 1.0 - room / vec2(mix(0.40, 0.36, uv.y), 0.42));
    float border = length(near) + 0.95 * plume * near.x + 0.55 * curl - 0.45 * twist;
    heat *= 1.0 - smoothstep(0.24, 0.90, border);
  }

  float density = max(1.11 * root, heat + 0.76 * twist + fine + 0.22 * plume);
  float ridge = 1.0 - smoothstep(0.0, 0.17, abs(twist - 0.17 - 0.22 * (1.0 - heat) + fine));
  float hot = smoothstep(0.48, 1.0, density);
  float reactor = 1.0 - smoothstep(0.0, 0.42, length(delta));
  float temp = 0.045 + 0.42 * density + 0.07 * hot + 0.26 * ridge
             + (0.02 + 0.17 * reactor) * stage.z * heat + 0.13 * root;
  // Retain the green striations until the actual white-hot swell.
  temp -= 0.12 * smoothstep(0.78, 1.06, temp) * (1.0 - smoothstep(0.27, 0.46, u));
  float opacity = smoothstep(0.16, 0.70, density) * (0.52 + 0.16 * hot + 0.29 * ridge);
  opacity = max(opacity, 0.88 * root);
  // (Drawn in, the fire's own edges come with it: ragged, and nothing from
  // beyond the field.)
  float sole = above + pull * (0.5 * curl - 0.12);
  float margin = smoothstep(0.0, 0.105, min(uv.x, 1.0 - uv.x)) *
                 smoothstep(0.0, 0.075, min(uv.y, st.y)) *
                 smoothstep(-0.04 - 0.2 * pull, 0.0, sole) *
                 smoothstep(0.0, 0.04, min(st.x, 1.0 - st.x));
  float alpha = (opacity + 0.05 * skin) * smoothstep(0.0, 0.24, heat) * fade * margin;
  gl_FragColor = vec4(forest(temp) * alpha, alpha);
}
`;
