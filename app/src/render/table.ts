import { DataTexture, NearestFilter, RGBAFormat, UnsignedByteType } from "three";
import { specimenColor } from "../content/style";

/**
 * Lookup table the impostor shader reads with texelFetch:
 *   row 0: colour of each pack-local role
 *   row 1: state of each leaf part (r = dim, g = highlight), 0..255
 * One texel per index, so packs can use up to 256 roles and parts.
 */
export const TABLE_WIDTH = 256;
const ROWS = 2;

export function createTable(): DataTexture {
  const tex = new DataTexture(new Uint8Array(TABLE_WIDTH * ROWS * 4), TABLE_WIDTH, ROWS, RGBAFormat, UnsignedByteType);
  tex.minFilter = tex.magFilter = NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export function writeRoleColors(tex: DataTexture, roles: string[], colors: Record<string, string>) {
  const data = tex.image.data as Uint8Array;
  roles.forEach((role, i) => {
    const rgb = specimenColor(colors[role] ?? "#ff00ff");
    data.set([Math.round(rgb[0] * 255), Math.round(rgb[1] * 255), Math.round(rgb[2] * 255), 255], i * 4);
  });
  tex.needsUpdate = true;
}

/** dim / highlight are 0..1 per part index. */
export function writePartStates(tex: DataTexture, dim: Float32Array, highlight: Float32Array) {
  const data = tex.image.data as Uint8Array;
  const row = TABLE_WIDTH * 4;
  for (let i = 0; i < Math.min(dim.length, TABLE_WIDTH); i++) {
    data[row + i * 4] = Math.round(dim[i] * 255);
    data[row + i * 4 + 1] = Math.round(highlight[i] * 255);
  }
  tex.needsUpdate = true;
}
