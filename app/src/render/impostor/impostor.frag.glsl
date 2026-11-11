// Illustrative shading: flat colour, baked AO, depth-aware outline halo, depth fog.
// The halo is pushed back in depth, so it is hidden where neighbours sit at similar
// depth and only shows at silhouettes and depth jumps — outlines without post-processing.
// Dimmed parts fade towards the paper; highlighted parts get a sanguine outline.

uniform mat4 projectionMatrix; // not in three's default fragment prefix
uniform vec3 uOutline;
uniform vec3 uAccent;
uniform vec3 uBackground;
uniform float uShade;
uniform float uFogNear;
uniform float uFogFar;
uniform float uFogStrength;

varying vec3 vCenter;
varying vec3 vQuad;
varying float vRadius;
varying float vHaloRadius;
varying float vHaloDepth;
varying float vPixel;
varying vec3 vColor;
varying float vDim;
varying float vHighlight;
varying float vMark;

const float DIM_FILL = 0.72;
const float DIM_INK = 0.6;
const float MARK_DEPTH = 0.02;

void main() {
  screenDoor(); // dither.glsl, prepended: drops this layer's share of a cross-dissolve
  bool ortho = projectionMatrix[3][3] == 1.0;
  vec3 ro = ortho ? vec3(vQuad.xy, 0.0) : vec3(0.0);
  vec3 rd = ortho ? vec3(0.0, 0.0, -1.0) : normalize(vQuad);

  vec3 oc = vCenter - ro;
  float tc = dot(oc, rd);
  float d2 = max(dot(oc, oc) - tc * tc, 0.0);
  float dist = sqrt(d2);

  vec3 color;
  vec3 hit;
  float alpha = 1.0;
  if (dist <= vRadius) {
    float t = tc - sqrt(vRadius * vRadius - d2);
    hit = ro + t * rd;
    vec3 n = (hit - vCenter) / vRadius;
    float facing = clamp(dot(n, -rd), 0.0, 1.0);
    color = vColor * mix(1.0, 0.72 + 0.28 * facing, uShade);
    color = mix(color, uBackground, DIM_FILL * vDim);
    if (vHaloRadius - vRadius < 0.5 * vPixel) { // no halo: antialias the sphere edge itself
      alpha = clamp((vRadius - dist) / vPixel + 0.5, 0.0, 1.0);
    }
  } else if (dist <= vHaloRadius) {
    hit = ro + (tc + vHaloDepth) * rd;
    color = mix(mix(uOutline, uAccent, vHighlight), uBackground, DIM_INK * vDim);
    alpha = clamp((vHaloRadius - dist) / vPixel + 0.5, 0.0, 1.0);
  } else {
    discard;
  }

  vec4 clip = projectionMatrix * vec4(hit, 1.0);
  gl_FragDepth = 0.5 * (clip.z / clip.w) + 0.5;
  // Marked spheres keep their order among themselves but sit in front of everything else, so a
  // residue inside the fold shows through the dimmed model around it.
  if (vMark > 0.5) gl_FragDepth *= MARK_DEPTH;

  float fog = smoothstep(uFogNear, uFogFar, -hit.z) * uFogStrength;
  gl_FragColor = vec4(mix(color, uBackground, fog), alpha);
}
