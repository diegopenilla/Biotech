let can: boolean | undefined;

/**
 * Whether this browser can draw the specimen: three.js needs WebGL 2. Some school computers
 * block it by policy, and old graphics drivers or a disabled GPU have none; the page then
 * shows the entry's ink drawings instead (codex/InkPlate.tsx). Asked once per session.
 */
export function canDrawWebGL(): boolean {
  if (can === undefined) {
    try {
      const gl = document.createElement("canvas").getContext("webgl2");
      can = gl !== null;
      gl?.getExtension("WEBGL_lose_context")?.loseContext(); // give the probe's context back at once
    } catch {
      can = false;
    }
  }
  return can;
}
