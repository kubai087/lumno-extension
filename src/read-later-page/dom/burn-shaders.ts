// The shaders of a burning row. They draw only what the fire adds: the row
// itself stays in the page, unchanged, and what has burnt is covered in the
// page's background colour.
//
// One field tells when the fire reaches each point: the distance from where it
// started, bent by noise. Everything else is a function of how far a point is
// from the front. The noise comes from a small texture, so a pixel costs a
// few texture reads.

// How far the front moves: from before the row's first point to past its last.
const LEVEL_FROM = -0.14;
const LEVEL_TO = 1.2;

const HEAD = `#version 300 es
precision highp float;
uniform sampler2D uNoise;  // r: layered noise, g: one layer
uniform vec2 uSize;        // the canvas, in CSS pixels
uniform vec2 uRow;         // the row, at the canvas's bottom
uniform vec2 uOrigin;      // where the fire starts, in the row
uniform float uReach;      // to the row's farthest corner
uniform float uTime;       // seconds
uniform vec2 uSeed;

float broadField(vec2 p) {
  return length((p - uOrigin) * vec2(1.0, 1.15)) / uReach
    + (textureLod(uNoise, p * 0.0036 + uSeed, 0.0).r - 0.5) * 0.34;
}

float burnField(vec2 p) {
  return broadField(p) + (textureLod(uNoise, p * 0.017 + uSeed, 0.0).r - 0.5) * 0.07;
}
`;

const FIRE_VERTEX = `${HEAD}
out vec2 vPoint;
void main() {
  vec2 corner = vec2(gl_VertexID == 1 ? 2.0 : 0.0, gl_VertexID == 2 ? 2.0 : 0.0);
  vPoint = corner * uSize - vec2(0.0, uSize.y - uRow.y);
  gl_Position = vec4(corner.x * 2.0 - 1.0, 1.0 - corner.y * 2.0, 0.0, 1.0);
}`;

const FIRE_FRAGMENT = `${HEAD}
uniform float uLevel;
uniform vec3 uPage;
in vec2 vPoint;
out vec4 color;

float roundBox(vec2 p) {
  vec2 q = abs(p - uRow * 0.5) - uRow * 0.5 + 8.0;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 8.0;
}

// Lays a colour over what is there.
void lay(vec3 tint, float amount) {
  color = mix(color, vec4(tint, 1.0), amount);
}

void main() {
  vec2 p = vPoint;
  float box = roundBox(p);
  // A little past the edge, where the row's own smoothed corner ends.
  float onRow = clamp(1.5 - box, 0.0, 1.0);
  float d = burnField(p) - uLevel;  // above 0: not reached yet
  float ending = 1.0 - smoothstep(1.06, 1.18, uLevel);
  color = vec4(0.0);

  if (onRow > 0.0) {
    // The row yellows ahead of the front, browns, then blackens at it.
    lay(vec3(0.97, 0.76, 0.4), smoothstep(0.17, 0.05, d) * 0.55);
    lay(vec3(0.42, 0.2, 0.07), smoothstep(0.06, 0.008, d));
    lay(vec3(0.05, 0.035, 0.03), smoothstep(0.012, -0.006, d));

    // Behind it a narrow band of char, closed by a fine line of pale ash.
    float charred = d + (texture(uNoise, p * 0.006 + uSeed).g - 0.5) * 0.014;
    float band = clamp(-charred / 0.05, 0.0, 1.0);
    lay(mix(vec3(0.05, 0.035, 0.03), vec3(0.17, 0.12, 0.1), band), smoothstep(0.0, -0.006, d));
    lay(vec3(0.74, 0.7, 0.66), smoothstep(0.005, 0.0, abs(charred + 0.05)) * 0.85);
    lay(uPage, smoothstep(-0.049, -0.055, charred));

    // Heat, mostly on the side not burnt yet, narrowing to a line near white.
    float breath = 0.72 + 0.28 * texture(uNoise, vec2(p.x * 0.002, p.y * 0.002 + uTime * 0.1)).g;
    float wide = d > 0.0 ? d / 0.05 : d / 0.012;
    lay(vec3(1.0, 0.44, 0.05), exp(-wide * wide) * 0.92 * breath);
    float hot = d > 0.0 ? d / 0.024 : d / 0.006;
    lay(vec3(1.0, 0.8, 0.26), exp(-hot * hot) * 0.95 * breath);
    float rim = d / 0.008;
    lay(vec3(1.0, 0.98, 0.84), exp(-rim * rim) * breath);
    color *= onRow;
  }

  // Warm light around the front.
  float near = box < 0.0 ? 1.0 : exp(-box / 10.0);
  float glow = exp(-abs(d) / 0.07) * near * 0.3 * ending;
  color = vec4(vec3(1.0, 0.62, 0.22) * glow, glow) * (1.0 - color.a) + color;

  // Flames rise from the front: look down the page for a burning edge, and
  // let moving columns of noise decide how tall each one is.
  float column = texture(uNoise, vec2(p.x * 0.0046 + uTime * 0.05, p.y * 0.002 + uTime * 0.42) + uSeed).g;
  float lick = texture(uNoise, vec2(p.x * 0.011 + 0.3, p.y * 0.005 + uTime * 0.64) + uSeed).g;
  float tall = 9.0 + 34.0 * smoothstep(0.32, 0.8, column);
  float flame = 0.0;
  for (int k = 0; k < 4; k++) {
    float s = float(k) / 3.0 * tall;
    vec2 below = p + vec2(0.0, s);
    if (below.y < 0.0 || below.y > uRow.y) continue;
    float g = (broadField(below) - uLevel) / 0.045;
    flame += exp(-g * g) * (1.0 - smoothstep(0.0, tall, s)) * 0.6;
  }
  flame = min(flame, 1.0) * smoothstep(0.2, 0.62, column * 0.7 + lick * 0.3) * ending;
  vec3 flameColor = mix(vec3(1.0, 0.42, 0.07), vec3(1.0, 0.76, 0.2), smoothstep(0.2, 0.55, flame));
  lay(mix(flameColor, vec3(1.0, 0.98, 0.84), smoothstep(0.55, 0.9, flame)), smoothstep(0.03, 0.62, flame) * 0.95);
}`;

// Sparks, and a few flakes of ash, that leave where the front passes.
const SPARK_VERTEX = `${HEAD}
uniform float uSweep;
out vec2 vSpot;
out vec4 vTint;

vec4 random(float n) {
  return fract(sin(vec4(12.9898, 78.233, 37.719, 4.581) * (n + 1.0 + uSeed.x * 50.0)) * 43758.5453);
}

void main() {
  vec4 a = random(float(gl_InstanceID));
  vec4 b = random(float(gl_InstanceID) + 71.0);
  vec2 rest = a.xy * uRow;
  float start = (burnField(rest) - ${LEVEL_FROM.toFixed(2)}) / ${(LEVEL_TO - LEVEL_FROM).toFixed(2)} * uSweep;
  float age = (uTime - start) / (0.16 + a.z * 0.16);
  bool ash = a.w > 0.8;
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) - 0.5;
  vec2 p = rest + corner * (ash ? 3.5 : 2.5 + b.x * 1.5);
  p.x += sin(age * 6.0 + b.y * 6.28) * 5.0 * age + (b.z - 0.5) * 22.0 * age;
  p.y -= (14.0 + b.w * 40.0) * age * (ash ? 0.7 : 1.0);
  p.y += uSize.y - uRow.y;
  bool shown = age > 0.0 && age < 1.0;
  gl_Position = shown ? vec4(p.x / uSize.x * 2.0 - 1.0, 1.0 - p.y / uSize.y * 2.0, 0.0, 1.0) : vec4(2.0, 2.0, 0.0, 1.0);
  vSpot = corner * 2.0;
  vTint = vec4(ash ? vec3(0.6, 0.56, 0.52) : vec3(1.0, 0.7, 0.24), (ash ? 0.6 : 1.0) * (1.0 - smoothstep(0.45, 1.0, age)));
}`;

const SPARK_FRAGMENT = `#version 300 es
precision mediump float;
in vec2 vSpot;
in vec4 vTint;
out vec4 color;
void main() {
  float a = smoothstep(1.0, 0.2, length(vSpot)) * vTint.a;
  color = vec4(vTint.rgb * a, a);
}`;

export { FIRE_FRAGMENT, FIRE_VERTEX, LEVEL_FROM, LEVEL_TO, SPARK_FRAGMENT, SPARK_VERTEX };
