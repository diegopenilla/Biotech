/** Decoder for .spk sphere packs (format documented in pipeline/atlas_pipeline/spk.py). */

export const FLAG_BURIED = 1;
export const FLAG_INTERFACE = 2;
export const FLAG_HETERO = 4;

export interface SpherePack {
  count: number;
  /** xyz + radius in Ångström, canonical frame. */
  xyzr: Float32Array;
  /** role index, ambient occlusion (255 = open), flags, leaf part index. */
  attr: Uint8Array;
  chain: Uint16Array;
}

export function decodeSpherePack(buf: ArrayBuffer): SpherePack {
  const view = new DataView(buf);
  const magic = String.fromCharCode(...new Uint8Array(buf, 0, 4));
  const version = view.getUint32(4, true);
  if (magic !== "SPK1" || (version !== 1 && version !== 2)) throw new Error(`not an SPK file (${magic} v${version})`);
  const count = view.getUint32(8, true);
  let off = 16;
  const xyzr = new Float32Array(buf, off, count * 4);
  off += count * 16;
  let attr = new Uint8Array(buf, off, count * 4);
  if (version === 1) {
    attr = attr.slice(); // v1 left attr[3] unused: everything is part 0
    for (let i = 3; i < attr.length; i += 4) attr[i] = 0;
  }
  off += count * 4;
  const chain = new Uint16Array(buf, off, count);
  return { count, xyzr, attr, chain };
}

export async function loadSpherePack(url: string): Promise<SpherePack> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return decodeSpherePack(await res.arrayBuffer());
}
