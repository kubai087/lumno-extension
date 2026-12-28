// The shaders of a row that is peeled off like a sticker. The sheet is a grid
// bent over a small cylinder whose line travels across the row: what lies
// ahead of the line is still stuck down, and is the row in the page itself;
// what lies behind it is drawn here, and the place it left is covered in the
// page's background colour.

// The grid's cells, in CSS pixels.
const CELL = 5;
// The tight bend at the line, and the wide one the loose part keeps.
const BEND_RADIUS = 9;
const WIDE_RADIUS = 300;

const PART_COVER = 0;
const PART_SHADOW = 1;
const PART_SHEET = 2;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uSize;     // the canvas, in CSS pixels
uniform vec4 uRow;      // the row on the canvas: left, top, width, height
uniform vec2 uStart;    // the corner the peel starts from, in the row
uniform vec2 uDir;      // the way the bend travels
uniform float uFold;    // how far it has travelled
uniform float uBend;    // the angle at which the sheet leaves the tight bend
uniform int uPart;
const float R = ${BEND_RADIUS.toFixed(1)};
const float WIDE = ${WIDE_RADIUS.toFixed(1)};
`;

const PEEL_VERTEX = `${HEAD}
uniform ivec2 uGrid;    // columns and rows of cells
uniform vec2 uPivot;    // the sheet's centre when it lets go, from the row's
uniform vec3 uShift;    // how far it has moved since
uniform float uTurn;    // how far it has turned since
out vec2 vLocal;
out float vHeight;

void main() {
  int cell = gl_VertexID / 6;
  int corner = gl_VertexID % 6;
  vec2 step = vec2(corner == 1 || corner == 4 || corner == 5, corner == 2 || corner == 3 || corner == 5);
  vec2 local = (vec2(cell % uGrid.x, cell / uGrid.x) + step) / vec2(uGrid) * (uRow.zw + 2.0) - 1.0;
  float s = dot(local - uStart, uDir);
  float e = uFold - s;
  float along = s;
  float height = 0.0;
  if (e > 0.0 && uPart != ${PART_COVER}) {
    float arc = R * uBend;
    if (e < arc) {
      along = uFold - R * sin(e / R);
      height = R * (1.0 - cos(e / R));
    } else {
      float b = uBend + (e - arc) / WIDE;
      along = uFold - R * sin(uBend) - WIDE * (sin(b) - sin(uBend));
      height = R * (1.0 - cos(uBend)) + WIDE * (cos(uBend) - cos(b));
    }
  }
  vec2 middle = uRow.zw * 0.5;
  vec2 q = local + uDir * (along - s) - middle;
  if (uPart != ${PART_COVER}) {
    q -= uPivot;
    q = vec2(cos(uTurn) * q.x - sin(uTurn) * q.y, sin(uTurn) * q.x + cos(uTurn) * q.y);
    q += uPivot + uShift.xy;
    height += uShift.z;
  }
  vec2 p = uRow.xy + middle + q;
  if (uPart == ${PART_SHADOW}) {
    // It lies on the page: the light moves it, perspective does not.
    p += vec2(0.12, 0.2) * height;
  } else if (uPart == ${PART_SHEET}) {
    vec2 eye = uRow.xy + middle;
    p = eye + (p - eye) * 1100.0 / (1100.0 - min(height, 700.0));
  }
  vLocal = local;
  vHeight = height;
  gl_Position = vec4(p.x / uSize.x * 2.0 - 1.0, 1.0 - p.y / uSize.y * 2.0, -clamp(height / 1000.0, -0.9, 0.9), 1.0);
}`;

const PEEL_FRAGMENT = `${HEAD}
uniform sampler2D uPicture;
uniform vec3 uPage;
uniform vec3 uBack;     // the colour of the sheet's back
uniform float uFade;
in vec2 vLocal;
in float vHeight;
out vec4 color;

float roundBox(vec2 p) {
  vec2 q = abs(p - uRow.zw * 0.5) - uRow.zw * 0.5 + 8.0;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 8.0;
}

void main() {
  float box = roundBox(vLocal);
  float e = uFold - dot(vLocal - uStart, uDir);

  if (uPart == ${PART_COVER}) {
    // A little past the edge, where the row's own smoothed corner ends.
    float onRow = clamp(1.5 - box, 0.0, 1.0);
    // Less light reaches the crease where the sheet leaves the page.
    float shade = e > 0.0 ? 0.0 : exp(e / (R * 0.8)) * 0.16 * step(0.001, uFold);
    color = mix(vec4(0.0, 0.0, 0.0, shade), vec4(uPage, 1.0), smoothstep(-0.5, 0.5, e)) * onRow;
    return;
  }

  if (e <= 0.0) discard;
  if (uPart == ${PART_SHADOW}) {
    // The higher the sheet, the softer and fainter what it casts.
    float inner = smoothstep(0.0, 6.0 + vHeight * 0.16, -box);
    float a = inner * smoothstep(0.0, 10.0, vHeight) * 0.3 / (1.0 + vHeight / 110.0) * uFade;
    color = vec4(0.0, 0.0, 0.0, a);
    return;
  }

  float onSheet = clamp(0.5 - box, 0.0, 1.0);
  if (onSheet <= 0.0) discard;
  float arc = R * uBend;
  float bend = e < arc ? e / R : uBend + (e - arc) / WIDE;
  bool front = cos(bend) > 0.0;
  vec3 normal = vec3(uDir * sin(bend), cos(bend)) * (front ? 1.0 : -1.0);
  vec3 light = normalize(vec3(-0.35, -0.55, 0.76));
  float lit = 0.74 + 0.26 * max(dot(normal, light), 0.0) / light.z;
  // The back is in the site's colour, inside a white cut edge.
  vec3 back = mix(uBack, vec3(1.0), smoothstep(-3.2, -2.4, box));
  vec4 picture = texture(uPicture, clamp(vLocal / uRow.zw, 0.0, 1.0));
  vec3 face = (front ? picture.rgb : back) * lit;
  // A soft highlight towards the light, and a bright rim where the sheet is seen edge-on.
  float gloss = pow(max(dot(normal, normalize(light + vec3(0.0, 0.0, 1.0))), 0.0), 24.0) * smoothstep(0.0, 0.5, bend);
  float rim = pow(1.0 - abs(normal.z), 5.0);
  color = vec4(min(face + 0.14 * gloss + 0.4 * rim, 1.0), 1.0) * onSheet * uFade;
}`;

export { BEND_RADIUS, CELL, PART_COVER, PART_SHADOW, PART_SHEET, PEEL_FRAGMENT, PEEL_VERTEX, WIDE_RADIUS };
