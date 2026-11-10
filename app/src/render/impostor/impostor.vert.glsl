// Ray-cast sphere impostors — one camera-facing quad per sphere.
// All math in view space (camera at origin), so it is correct per eye in WebXR.

attribute vec4 aSphere; // xyz + radius, Ångström (model space)
attribute vec4 aAttr;   // role index, ambient occlusion (0..255), flags, leaf part index
attribute float aTint;  // 0, or 1 + a column of uTable's row 0: another colour for this sphere while uTint is on
attribute float aMark;  // 1: one of the spheres singled out (a residue picked in the gene reader)

uniform sampler2D uTable;      // row 0: role colours; row 1: part state (r = dim, g = highlight)
uniform float uViewportHeight; // px of the current viewport (per eye in XR)
uniform float uHaloPx;         // outline width in px
uniform float uHaloDepth;      // Å: outline sits this far behind its sphere
uniform vec4 uClip;            // model space: spheres with dot(xyz, uClip.xyz) > uClip.w are removed
uniform float uCullBuried;     // 1: skip atoms with no solvent-accessible surface
uniform float uTint;           // 1: spheres with aTint take that colour (the bases of a duplex, by letter)
uniform float uMark;           // 1: some spheres are marked: they are lit, everything else dims
uniform float uInterfaceDarken;
uniform float uAOStrength;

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

void hide() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // outside the clip volume
}

void main() {
  int flags = int(aAttr.z + 0.5);
  bool buried = (flags & 1) != 0;
  bool seam = (flags & 2) != 0;
  // A marked sphere is drawn even when buried: it shows through the dimmed model (impostor.frag).
  bool marked = uMark > 0.5 && aMark > 0.5;
  if ((uCullBuried > 0.5 && buried && !marked) || dot(aSphere.xyz, uClip.xyz) > uClip.w) {
    hide();
    return;
  }

  vec4 state = texelFetch(uTable, ivec2(int(aAttr.w + 0.5), 1), 0);
  vDim = state.r;
  vHighlight = state.g;
  vMark = marked ? 1.0 : 0.0;
  if (uMark > 0.5) { // the marked residue takes the light from whatever part was lit
    vDim = marked ? 0.0 : 1.0;
    vHighlight = vMark;
  }

  bool ortho = projectionMatrix[3][3] == 1.0;
  float scale = length(modelViewMatrix[0].xyz); // uniform scale assumed
  vec3 c = (modelViewMatrix * vec4(aSphere.xyz, 1.0)).xyz;
  float r = aSphere.w * scale;
  float d = length(c);

  // Size of one pixel (view units) at the sphere's depth.
  float pix = ortho ? 2.0 / (projectionMatrix[1][1] * uViewportHeight)
                    : 2.0 * max(-c.z, 1e-6) / (projectionMatrix[1][1] * uViewportHeight);
  // Highlighted parts get a heavier outline (never a change of hue).
  float R = r + uHaloPx * (1.0 + 0.8 * vHighlight + 1.2 * vMark) * pix;

  if (!ortho && d <= R * 1.001) { // eye inside the sphere
    hide();
    return;
  }

  // Quad through the centre, perpendicular to the view ray; sized to the tangent cone.
  vec3 f = ortho ? vec3(0.0, 0.0, -1.0) : c / d;
  vec3 upRef = abs(f.y) > 0.99 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  vec3 u = normalize(cross(f, upRef));
  vec3 v = cross(u, f);
  float s = (ortho ? R : R * d / sqrt(d * d - R * R)) + pix;
  vec3 p = c + (u * position.x + v * position.y) * s;

  vCenter = c;
  vQuad = p;
  vRadius = r;
  vHaloRadius = R;
  vHaloDepth = uHaloDepth * scale;
  vPixel = pix;

  // Buried atoms are only ever seen on a cut face, which is drawn flat (no AO).
  float ao = buried ? 1.0 : mix(1.0, aAttr.y / 255.0, uAOStrength);
  bool tinted = uTint > 0.5 && aTint > 0.5;
  int column = tinted ? int(aTint + 0.5) - 1 : int(aAttr.x + 0.5);
  vec3 base = texelFetch(uTable, ivec2(column, 0), 0).rgb;
  // Tinted spheres sit deep in a groove, where baked shadow would drown their colour: it is eased.
  if (tinted) ao = mix(1.0, ao, 0.35);
  vColor = base * ao * (seam ? 1.0 - uInterfaceDarken : 1.0);

  gl_Position = projectionMatrix * vec4(p, 1.0);
}
