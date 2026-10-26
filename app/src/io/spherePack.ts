/** Decoder for .spk sphere packs (format documented in pipeline/atlas_pipeline/spk.py). */

export const FLAG_BURIED = 1;
export const FLAG_INTERFACE = 2;
export const FLAG_HETERO = 4;

export interface SpherePack {
  count: number;
  /** xyz + radius in Ångström, canonical frame. */
  xyzr: Float32Array;
  /** palette index, ambient occlusion (255 = open), flags, unused. */
  attr: Uint8Array;
  chain: Uint16Array;
}

export function decodeSpherePack(buf: ArrayBuffer): SpherePack {
  const view = new DataView(buf);
  const magic = String.fromCharCode(...new Uint8Array(buf, 0, 4));
  const version = view.getUint32(4, true);
  if (magic !== "SPK1" || version !== 1) throw new Error(`not an SPK1 file (${magic} v${version})`);
  const count = view.getUint32(8, true);
  let off = 16;
  const xyzr = new Float32Array(buf, off, count * 4);
  off += count * 16;
  const attr = new Uint8Array(buf, off, count * 4);
  off += count * 4;
  const chain = new Uint16Array(buf, off, count);
  return { count, xyzr, attr, chain };
}

export async function loadSpherePack(url: string): Promise<SpherePack> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return decodeSpherePack(await res.arrayBuffer());
}
