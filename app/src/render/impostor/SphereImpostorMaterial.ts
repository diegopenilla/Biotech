import { ShaderMaterial, Vector3, Vector4, type DataTexture } from "three";
import dither from "./dither.glsl?raw";
import impostorFragment from "./impostor.frag.glsl?raw";
import vertexShader from "./impostor.vert.glsl?raw";

const fragmentShader = `${dither}\n${impostorFragment}`;

export interface ImpostorStyle {
  outline: [number, number, number];
  accent: [number, number, number];
  background: [number, number, number];
  haloPx: number;
  haloDepth: number; // Å
  aoStrength: number;
  shade: number;
  interfaceDarken: number;
  fogStrength: number;
}

export const DISABLED_CLIP = new Vector4(0, 1, 0, 1e9);

export function createSphereImpostorMaterial(style: ImpostorStyle, table: DataTexture): ShaderMaterial {
  const mat = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      uTable: { value: table },
      uOutline: { value: new Vector3(...style.outline) },
      uAccent: { value: new Vector3(...style.accent) },
      uBackground: { value: new Vector3(...style.background) },
      uViewportHeight: { value: 1 },
      uHaloPx: { value: style.haloPx },
      uHaloDepth: { value: style.haloDepth },
      uClip: { value: DISABLED_CLIP.clone() },
      uCullBuried: { value: 1 },
      uMark: { value: 0 },
      uTint: { value: 0 },
      uInterfaceDarken: { value: style.interfaceDarken },
      uAOStrength: { value: style.aoStrength },
      uShade: { value: style.shade },
      uFogNear: { value: 0 },
      uFogFar: { value: 1 },
      uFogStrength: { value: style.fogStrength },
      uFade: { value: 1 },
      uFadeOut: { value: 0 },
    },
  });
  mat.alphaToCoverage = true; // smooth discard edges with MSAA; no post-process AA exists in XR
  return mat;
}
