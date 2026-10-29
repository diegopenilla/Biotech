// Screen-door cross-dissolve: a 4×4 Bayer threshold per pixel decides which of two layers
// draws there. The incoming layer keeps the pixels whose threshold is below uFade; the
// outgoing one keeps exactly the rest, so every pixel is drawn once (no blending, no depth
// fight) and the swap works the same with or without MSAA, at any pixel ratio.

uniform float uFade;    // coverage of the incoming layer, 0..1 (1: a layer that is not fading)
uniform float uFadeOut; // 1: this is the outgoing layer, which keeps the complement

const float BAYER4[16] = float[16](
   0.0,  8.0,  2.0, 10.0,
  12.0,  4.0, 14.0,  6.0,
   3.0, 11.0,  1.0,  9.0,
  15.0,  7.0, 13.0,  5.0
);

void screenDoor() {
  if (uFade >= 1.0 && uFadeOut < 0.5) return;
  ivec2 p = ivec2(mod(floor(gl_FragCoord.xy), 4.0));
  float threshold = (BAYER4[p.y * 4 + p.x] + 0.5) / 16.0;
  if ((threshold < uFade) == (uFadeOut > 0.5)) discard;
}
