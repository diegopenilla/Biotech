import { ShaderMaterial, Vector3, Vector4 } from "three";
import fragmentShader from "./impostor.frag.glsl?raw";
import vertexShader from "./impostor.vert.glsl?raw";

export interface ImpostorStyle {
  palette: [number, number, number][];
  outline: [number, number, number];
  background: [number, number, number];
  haloPx: number;
  haloDepth: number; // Å
  aoStrength: number;
  shade: number;
  interfaceDarken: number;
  fogStrength: number;
}

export const DISABLED_CLIP = new Vector4(0, 1, 0, 1e9);

export function createSphereImpostorMaterial(style: ImpostorStyle): ShaderMaterial {
  const palette = Array.from({ length: 16 }, (_, i) => new Vector3(...(style.palette[i] ?? [1, 0, 1])));
  const mat = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      uPalette: { value: palette },
      uOutline: { value: new Vector3(...style.outline) },
      uBackground: { value: new Vector3(...style.background) },
      uViewportHeight: { value: 1 },
      uHaloPx: { value: style.haloPx },
      uHaloDepth: { value: style.haloDepth },
      uClip: { value: DISABLED_CLIP.clone() },
      uCullBuried: { value: 1 },
      uInterfaceDarken: { value: style.interfaceDarken },
      uAOStrength: { value: style.aoStrength },
      uShade: { value: style.shade },
      uFogNear: { value: 0 },
      uFogFar: { value: 1 },
      uFogStrength: { value: style.fogStrength },
    },
  });
  mat.alphaToCoverage = true; // smooth discard edges with MSAA; no post-process AA exists in XR
  return mat;
}
